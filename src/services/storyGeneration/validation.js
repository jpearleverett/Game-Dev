import { llmService } from '../LLMService';
import { formatCaseNumber } from '../../data/storyContent';
import {
  ABSOLUTE_FACTS,
  GENERATION_CONFIG,
  REVEAL_TIMING,
  SETUP_PAYOFF_REGISTRY,
} from '../../data/storyBible';
import { normalizeVisualBeat } from '../../data/visualBible';
import { TASK_THINKING_LEVELS } from '../../constants/gemini';
import { saveStoryContext } from '../../storage/generatedStoryStorage';
import {
  DECISION_CONTENT_LAYER1_SCHEMA,
  DECISION_CONTENT_SCHEMA,
  STORY_CONTENT_LAYER1_SCHEMA,
  STORY_CONTENT_SCHEMA,
} from './schemas';
import { isLayer1Partial } from './lazyBranching';
import { DECISION_SUBCHAPTER, MIN_WORDS_PER_SUBCHAPTER, TRUNCATE_VALIDATION } from './constants';
import { formatSubchapterLabel } from './helpers';

class ValidationMethods {
  /**
   * Create a consistency checkpoint after generation
   */
  async _createConsistencyCheckpoint(chapter, pathKey, storyEntry, choiceHistory = []) {
    const checkpointKey = `checkpoint_${chapter}_${pathKey}`;

    const checkpoint = {
      chapter,
      pathKey,
      timestamp: new Date().toISOString(),
      accumulatedFacts: [],
      characterStates: {},
      narrativeThreads: [],
      decisionHistory: [],
    };

    // Gather all facts from this and previous chapters
    for (let ch = 2; ch <= chapter; ch++) {
      for (let sub = 1; sub <= 3; sub++) {
        const caseNum = formatCaseNumber(ch, sub);
        // Use cumulative branch keys for each chapter so we read the correct historical branch.
        const chPathKey = this._getPathKeyForChapter(ch, choiceHistory);
        const entry = this.getGeneratedEntry(caseNum, chPathKey);
        if (entry?.consistencyFacts) {
          checkpoint.accumulatedFacts.push(...entry.consistencyFacts);
        }
      }
    }

    // Deduplicate facts
    checkpoint.accumulatedFacts = [...new Set(checkpoint.accumulatedFacts)];

    // Track character relationship states based on path personality
    if (this.pathPersonality) {
      checkpoint.characterStates = {
        protagonistPersonality: this.pathPersonality.narrativeStyle,
        jackPersonality: this.pathPersonality.narrativeStyle,
        riskTolerance: this.pathPersonality.riskTolerance,
        scores: this.pathPersonality.scores,
      };
    }

    this.consistencyCheckpoints.set(checkpointKey, checkpoint);

    // Validate checkpoint for anomalies every 3 chapters
    if (chapter % 3 === 0) {
      await this._validateCheckpoint(checkpoint);
    }

    return checkpoint;
  }

  /**
   * Validate a consistency checkpoint for anomalies
   */
  async _validateCheckpoint(checkpoint) {
    const issues = [];

    // Check for contradictory facts
    const factText = checkpoint.accumulatedFacts.join(' ').toLowerCase();

    // Avoid hardcoding noir-era timeline assertions here. Canon is enforced via
    // ABSOLUTE_FACTS + CONSISTENCY_RULES in the prompt and by downstream validators.

    // Character state contradictions
    if (checkpoint.characterStates.protagonistPersonality || checkpoint.characterStates.jackPersonality) {
      const isMethodical = checkpoint.characterStates.riskTolerance === 'low';
      const hasRecklessAction = /\b(?:ray|coyle)\s+(?:charged|rushed|stormed)\b/i.test(factText);
      if (isMethodical && hasRecklessAction) {
        issues.push('Character behavior contradiction: Methodical Ray acting recklessly');
      }
    }

    if (issues.length > 0) {
      console.warn('[StoryGenerationService] Checkpoint validation issues:', issues);
      // Store issues for potential auto-correction in future generations
      checkpoint.validationIssues = issues;
    }

    return issues;
  }
  // `requestUnderMap` is this request's own map. It has to be threaded in rather
  // than read off the service, because two generations run concurrently and each
  // overwrites `this.currentUnderMap`: the belief-chapter snap below could
  // otherwise correct one request's verdict against the other request's beliefs.
  _parseGeneratedContent(content, isDecisionPoint, requestUnderMap = null) {
    try {
      // Parse JSON response (guaranteed valid by Gemini's structured output)
      const parsed = typeof content === 'string' ? JSON.parse(content) : content;

      // Map JSON fields to internal format
      const result = {
        title: parsed.title || 'Untitled',
        bridgeText: parsed.bridge || '',
        previously: parsed.previously || '', // Recap of previous events
        narrative: this._cleanNarrative(parsed.narrative || ''),
        // BRANCHING NARRATIVE: The interactive story structure with 9 paths
        // Contains: opening, firstChoice, secondChoices (each with options array)
        branchingNarrative: this._normalizeBranchingNarrative(parsed.branchingNarrative || null),
        chapterSummary: parsed.chapterSummary || '', // High-quality summary
        puzzleCandidates: parsed.puzzleCandidates || [], // LLM suggested puzzle words
        briefing: parsed.briefing || { summary: '', objectives: [] },
        // Retired: not in the schemas any more, so always []. Read only by the
        // legacy path-keyed ledger, which old saves may still carry.
        consistencyFacts: Array.isArray(parsed.consistencyFacts) ? parsed.consistencyFacts : [],
        // NOTE: storyDay, jackActionStyle, jackRiskLevel, jackBehaviorDeclaration removed from schema
        // These are now handled via <scene_requirements> in the system prompt (Gemini 3 thinking)
        // Kept for backward compatibility with old saved data
        storyDay: parsed.storyDay,
        jackActionStyle: parsed.jackActionStyle,
        jackRiskLevel: parsed.jackRiskLevel,
        jackBehaviorDeclaration: parsed.jackBehaviorDeclaration,
        narrativeThreads: Array.isArray(parsed.narrativeThreads) ? parsed.narrativeThreads : [],
        // UNDER-MAP: fragments the player can examine/collect, and how they
        // connect to reveal the hidden world.
        fragments: this._normalizeFragments(parsed.fragments),
        relations: this._normalizeRelations(parsed.relations),
        // UNDER-MAP ECHO: callbacks to truths the player already revealed (newest-first when available).
        echoes: this._normalizeEchoes(parsed.echoes, requestUnderMap),
        // BELIEF RESOLUTION: did a sealed belief bear out here? (drives Clarity)
        beliefResolution: this._normalizeBeliefResolution(parsed.beliefResolution, requestUnderMap),
        // THE OTHER READER: the name the model gave the foil, if any.
        foilName: this._normalizeFoilName(parsed.foilName),
        // OPTIONAL DETECTIVE DEDUCTION BEAT: grounded 1-tap inference before Under-Map
        // with entity-introduction guard (never naming unintroduced Margot Perrin / Sal Petrosian).
        deduction: null,
        pathDecisions: null,
      };
      result.deduction = this._normalizeDeduction(parsed.deduction, {
        previously: result.previously,
        narrative: result.narrative,
        branchingNarrative: result.branchingNarrative,
        requestUnderMap,
      });

      // EXAMINE robustness: the model reliably fills branching `details` but often
      // omits top-level `fragments`. Derive collectable fragments from the prose
      // details and merge, so the Under-Map always populates from generated scenes.
      const derivedFragments = this._deriveFragmentsFromBranching(result.branchingNarrative);
      if (derivedFragments.length) {
        result.fragments = this._normalizeFragments([...(result.fragments || []), ...derivedFragments]);
      }

      // CONNECT GUARANTEE: a CONNECT beat (A/B) must always have 4 bespoke probeable pairs
      // grounded strictly in this scene's valid fragments (prioritizing shared-opening clues)
      // plus held fragments, never unseen branch-only phantoms or generic placeholders.
      if (!isDecisionPoint) {
        result.relations = this._ensureConnectableRelations(result.fragments, result.relations, 4, {
          title: result.title,
          heldFragments: requestUnderMap?.fragments || [],
          branchingNarrative: result.branchingNarrative,
          deduction: result.deduction,
        });
      }

      // Convert decision format if present
      if (isDecisionPoint) {
        if (parsed.pathDecisions) {
          // Support both array format (new) and object format (legacy)
          let pathDecisionsObj;
          if (Array.isArray(parsed.pathDecisions)) {
            // New array format: convert to object keyed by pathKey
            console.log(`[StoryGenerationService] Raw pathDecisions from LLM: ${parsed.pathDecisions.length} paths (array format)`);
            pathDecisionsObj = {};
            for (const decision of parsed.pathDecisions) {
              if (decision.pathKey) {
                pathDecisionsObj[decision.pathKey] = decision;
              }
            }
          } else {
            // Legacy object format
            pathDecisionsObj = parsed.pathDecisions;
            console.log(`[StoryGenerationService] Raw pathDecisions from LLM: ${Object.keys(pathDecisionsObj).length} paths (object format)`);
          }

          // Convert each of the 9 path-specific decisions to internal format
          result.pathDecisions = {};
          for (const pathKey of Object.keys(pathDecisionsObj)) {
            const rawDecision = pathDecisionsObj[pathKey];
            if (rawDecision) {
              result.pathDecisions[pathKey] = this._convertDecisionFormat(rawDecision);
            }
          }

          // Validate that we got all 9 paths
          const expectedPaths = ['1A-2A', '1A-2B', '1A-2C', '1B-2A', '1B-2B', '1B-2C', '1C-2A', '1C-2B', '1C-2C'];
          const missingPaths = expectedPaths.filter(p => !result.pathDecisions[p]);
          if (missingPaths.length > 0) {
            console.warn(`[StoryGenerationService] PATH DECISIONS INCOMPLETE - missing paths: ${missingPaths.join(', ')}`);
          }

          // Validate sample decision has proper structure
          const sampleDecision = result.pathDecisions['1A-2A'];
          if (!sampleDecision?.options?.[0]?.title || !sampleDecision?.options?.[1]?.title) {
            console.error('[StoryGenerationService] PATH DECISION PARSING FAILED - sample (1A-2A) missing titles:', {
              rawSample: pathDecisionsObj['1A-2A'],
              convertedSample: sampleDecision,
            });
          }
        } else if (parsed.decision) {
          // Simple single decision format (TEMPORARY for testing)
          console.log(`[StoryGenerationService] Using simple decision format (single decision)`);
          result.decision = this._convertDecisionFormat(parsed.decision);
        }
      }

      return result;
    } catch (error) {
      // This can happen with truncated responses - try to extract what we can
      console.error('[StoryGenerationService] JSON parse error:', error);
      console.log('[StoryGenerationService] Attempting to extract content from malformed JSON...');

      // Try to extract partial content using regex
      const extracted = this._extractPartialContent(content, isDecisionPoint);
      if (extracted.narrative && extracted.narrative.length > 100) {
        console.log('[StoryGenerationService] Successfully extracted partial content');
        return extracted;
      }

      // Last resort: raw content as narrative, MARKED. Unmarked, this shape
      // reached the entry assembly and was stored as a real chapter: no
      // branching narrative, no fragments, no decision — a scene with nothing to
      // examine and no way forward, permanently cached under its path key.
      console.warn('[StoryGenerationService] Falling back to raw content as narrative');
      return {
        title: 'Untitled',
        bridgeText: '',
        previously: '',
        narrative: typeof content === 'string' ? this._cleanNarrative(this._extractNarrativeFromRaw(content)) : '',
        chapterSummary: '',
        puzzleCandidates: [],
        briefing: { summary: '', objectives: [] },
        consistencyFacts: [],
        decision: null,
        isFallback: true,
        fallbackReason: 'json-parse-failure',
      };
    }
  }

  _normalizeBranchingNarrative(branchingNarrative) {
    if (!branchingNarrative || typeof branchingNarrative !== 'object') return branchingNarrative;

    const FIRST_KEYS = ['1A', '1B', '1C'];
    const SECOND_KEYS = ['2A', '2B', '2C'];

    const normalizeFirstKey = (key, idx = 0) => {
      const raw = String(key || '').trim().toUpperCase();
      if (/^1[ABC]$/.test(raw)) return raw;
      return FIRST_KEYS[idx] || '1A';
    };

    const normalizeSecondKey = (firstKey, key, idx = 0) => {
      const fk = normalizeFirstKey(firstKey, 0);
      const raw = String(key || '').trim().toUpperCase();
      if (/^1[ABC]-2[ABC]$/.test(raw)) return raw;
      if (/^2[ABC]$/.test(raw)) return `${fk}-${raw}`;
      const fallback = SECOND_KEYS[idx] || '2A';
      return `${fk}-${fallback}`;
    };

    const cleanPhrase = (t) => this._cleanBranchingProse(t, { ensureTerminalPunctuation: false });
    const TRAILING_DANGLING_RE = /\b(?:a|an|the|and|or|but|nor|yet|so|very|quite|too|still|just|almost|tiny|small|old|new|thin|cold|warm|dark|wet|pale|red|black|white|gray|fresh|dry|heavy|empty|narrow|broken|torn|missing|faint|sharp|loose|single|double|brass|iron|steel|silver|copper|bronze|chalk|wax|ink|stone|glass|paper|wooden|brick|leather|beside|near|from|with|into|onto|of|on|in|at|by|for|to|their|his|her)$/i;
    const CONJUNCTION_OR_MOD_END_RE = /\b(?:and|or|but|nor|yet|so|very|quite|too|a|an|the|beside|near|from|with|into|onto|of|on|in|at|by|for|to|their|his|her)$/i;
    const snapDetailPhrase = (phrase, proseText) => {
      const raw = String(phrase || '').trim();
      if (!raw || typeof proseText !== 'string' || !proseText) return raw;
      if (!TRAILING_DANGLING_RE.test(raw)) return raw;
      // Locate verbatim in prose and extend smoothly onto the complete following adjective/noun
      const idx = proseText.toLowerCase().indexOf(raw.toLowerCase());
      if (idx >= 0) {
        const after = proseText.slice(idx + raw.length);
        const extMatch = after.match(/^(\s+[a-zA-Z0-9'-]+(?:\s+[a-zA-Z0-9'-]+)?(?:\s+[a-zA-Z0-9'-]+)?)/);
        if (extMatch) {
          const words = extMatch[1].trim().split(/\s+/);
          let acc = proseText.slice(idx, idx + raw.length);
          const endsWithConj = CONJUNCTION_OR_MOD_END_RE.test(raw);
          for (let i = 0; i < words.length && acc.split(/\s+/).length < 7; i += 1) {
            const wClean = words[i].replace(/[.,;:!?]+$/, '');
            if (!wClean) break;
            acc = `${acc} ${wClean}`;
            // After a conjunction like "fresh and" + adjective "wet" (at clause end or before preposition), stop cleanly!
            const nextW = words[i + 1] ? words[i + 1].replace(/[.,;:!?]+$/, '') : '';
            if (endsWithConj && i === 0 && (!nextW || /^(?:along|across|in|on|at|from|near|under|over|by|for|to|with|that|which|where|when)$/i.test(nextW))) {
              break;
            }
            if (!TRAILING_DANGLING_RE.test(acc)) break;
          }
          const candidate = acc.replace(/[.,;:!?]+$/, '').trim();
          if (candidate.split(/\s+/).length <= 7 && !CONJUNCTION_OR_MOD_END_RE.test(candidate)) {
            return candidate;
          }
        }
      }
      // Fallback: trim dangling trailing modifiers/conjunctions back to the preceding complete word
      const trimmedWords = raw.split(/\s+/);
      while (trimmedWords.length > 2 && TRAILING_DANGLING_RE.test(trimmedWords[trimmedWords.length - 1])) {
        trimmedWords.pop();
      }
      return trimmedWords.join(' ');
    };

    const SEMANTIC_STOP = new Set([
      'the', 'and', 'for', 'from', 'with', 'into', 'onto', 'that', 'this', 'near', 'over', 'under',
      'was', 'were', 'his', 'her', 'its', 'out', 'off', 'not', 'but', 'one', 'two', 'three', 'new',
      'old', 'dark', 'pale', 'faint', 'small', 'tiny', 'heavy', 'thin', 'along', 'beside', 'across',
    ]);
    const contentStems = (text) => {
      const words = String(text || '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !SEMANTIC_STOP.has(w))
        .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
      return new Set(words);
    };
    const sharesSemanticClue = (stemsA, stemsB) => {
      if (!stemsA.size || !stemsB.size) return false;
      let shared = 0;
      stemsA.forEach((s) => { if (stemsB.has(s)) shared += 1; });
      return shared >= 2;
    };

    // Deterministic conciseness guard: trims bloated generated scenes (> 125 words)
    // cleanly at sentence boundaries (and drops excess 4th+ non-clue fluff paragraphs)
    // while preserving 100% of inline clue phrases, crisp multi-speaker dialogue, & dramatic beats.
    const trimVerboseSceneProse = (text, details = [], maxWords = 125) => {
      if (typeof text !== 'string' || !text.trim()) return text;
      const countWords = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);
      if (countWords(text) <= maxWords) return text;
      const rawParas = text.trim().split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

      const cluePhrases = (Array.isArray(details) ? details : [])
        .map((d) => String(d?.phrase || '').trim().toLowerCase())
        .filter(Boolean);
      const hasClue = (str) => {
        const low = str.toLowerCase();
        return cluePhrases.some((p) => low.includes(p));
      };
      const splitSentences = (para) => {
        const matches = para.match(/[^.!?]+(?:[.!?]+["'\u201D\u2019]?|$)/g);
        return (matches || [para]).map((s) => s.trim()).filter(Boolean);
      };

      const paraSentences = rawParas.map((p) => splitSentences(p));
      // 1. If > 3 paragraphs, drop non-clue middle/tail paragraphs (keeping paragraph 0 & clue paragraphs)
      while (paraSentences.length > 3) {
        let dropIdx = -1;
        for (let i = paraSentences.length - 1; i >= 1; i -= 1) {
          if (!hasClue(paraSentences[i].join(' '))) {
            dropIdx = i;
            break;
          }
        }
        if (dropIdx === -1) break;
        paraSentences.splice(dropIdx, 1);
      }

      // 2. While total word count exceeds maxWords, trim trailing non-clue sentences from the longest paragraph
      const totalWords = () => paraSentences.reduce((sum, sents) => sum + countWords(sents.join(' ')), 0);
      let guard = 0;
      while (totalWords() > maxWords && guard < 40) {
        guard += 1;
        let removed = false;
        // Prefer trimming non-clue sentences from paragraphs with >= 2 sentences (never dropping opening sentence 0,0)
        const order = paraSentences
          .map((sents, idx) => ({ idx, words: countWords(sents.join(' ')), len: sents.length }))
          .sort((a, b) => b.words - a.words);
        for (const item of order) {
          const sents = paraSentences[item.idx];
          if (sents.length <= 1) continue;
          // Scan from back to front for a non-clue sentence (protecting index 0 of paragraph 0)
          for (let sIdx = sents.length - 1; sIdx >= (item.idx === 0 ? 1 : 0); sIdx -= 1) {
            if (!hasClue(sents[sIdx])) {
              sents.splice(sIdx, 1);
              removed = true;
              break;
            }
          }
          if (removed) break;
        }
        if (!removed) break;
      }

      const trimmed = paraSentences
        .map((sents) => sents.join(' ').trim())
        .filter(Boolean)
        .join('\n\n');
      // Safety verification: every clue phrase must still appear verbatim
      const trimmedLow = trimmed.toLowerCase();
      if (cluePhrases.some((p) => !trimmedLow.includes(p))) return text;
      return trimmed || text;
    };

    // A detail's `phrase` is looked up verbatim in the cleaned prose, so it has
    // to be cleaned identically (without forcing a trailing period), snapped to a
    // complete noun phrase, and strictly deduplicated both within-scene AND cross-scene.
    const cleanDetails = (details, segmentProse = '', priorClueMeta = []) => {
      if (!Array.isArray(details)) return details;
      const seenPhrases = new Set(priorClueMeta.map((m) => m.phraseKey).filter(Boolean));
      const seenCards = new Set(priorClueMeta.map((m) => m.cardKey).filter(Boolean));
      const seenStemSets = priorClueMeta.map((m) => m.stems).filter((s) => s && s.size > 0);
      const out = [];
      for (const d of details) {
        if (!d || typeof d !== 'object') continue;
        const cleanedPhrase = typeof d.phrase === 'string' ? cleanPhrase(d.phrase) : d.phrase;
        const snappedPhrase = typeof cleanedPhrase === 'string'
          ? snapDetailPhrase(cleanedPhrase, segmentProse)
          : cleanedPhrase;
        const nextCard = typeof d.evidenceCard === 'string' && d.evidenceCard.trim()
          ? this._titleCaseIfLowercase(d.evidenceCard)
          : d.evidenceCard;
        const phraseKey = String(snappedPhrase || '').trim().toLowerCase();
        const cardKey = String(nextCard || '').trim().toLowerCase();
        const stems = contentStems(`${nextCard || ''} ${snappedPhrase || ''}`);
        if (phraseKey && seenPhrases.has(phraseKey)) continue;
        if (cardKey && seenCards.has(cardKey)) continue;
        if (stems.size >= 2 && seenStemSets.some((prev) => sharesSemanticClue(stems, prev))) continue;
        if (phraseKey) seenPhrases.add(phraseKey);
        if (cardKey) seenCards.add(cardKey);
        if (stems.size >= 2) seenStemSets.push(stems);
        const nextNote = typeof d.note === 'string' && d.note.trim()
          ? d.note
            .replace(/\bmy\b/g, 'his')
            .replace(/\bMy\b/g, 'His')
            .replace(/\bme\b/g, 'him')
          : d.note;
        out.push({
          ...d,
          phrase: snappedPhrase,
          ...(nextNote !== undefined ? { note: nextNote } : {}),
          ...(nextCard !== undefined ? { evidenceCard: nextCard } : {}),
        });
      }
      return out;
    };
    const toClueMeta = (details) => (Array.isArray(details) ? details : []).map((d) => ({
      phraseKey: String(d?.phrase || '').trim().toLowerCase(),
      cardKey: String(d?.evidenceCard || '').trim().toLowerCase(),
      stems: contentStems(`${d?.evidenceCard || ''} ${d?.phrase || ''}`),
    }));

    const cleanSegment = (t, cleanedDetails) => {
      const base = this._cleanBranchingProse(t, { ensureTerminalPunctuation: true });
      return this._repairClueSpanBoundaries(base, cleanedDetails);
    };
    const cleanBeat = (vb, prose) => (
      vb && typeof vb === 'object'
        ? this._alignVisualBeatWithProse(normalizeVisualBeat(vb), prose)
        : undefined
    );

    // Clean the shared opening prose (preserving paragraph structure) and visualBeat.
    const openingBase = this._cleanBranchingProse(branchingNarrative.opening?.text, { ensureTerminalPunctuation: true });
    const openingDetails = cleanDetails(branchingNarrative.opening?.details, openingBase, []);
    const openingMeta = toClueMeta(openingDetails);
    const firstChoiceLabels = Array.isArray(branchingNarrative.firstChoice?.options)
      ? branchingNarrative.firstChoice.options.map((o) => ({ phrase: o?.label || '' }))
      : [];
    const openingText = this._trimRunawaySegment(
      cleanSegment(branchingNarrative.opening?.text, openingDetails),
      [...(Array.isArray(openingDetails) ? openingDetails : []), ...firstChoiceLabels],
      150,
    );
    const openingBeat = cleanBeat(branchingNarrative.opening?.visualBeat, openingText);
    const opening = branchingNarrative.opening && typeof branchingNarrative.opening === 'object'
      ? {
        ...branchingNarrative.opening,
        text: openingText,
        details: openingDetails,
        ...(openingBeat ? { visualBeat: openingBeat } : {}),
      }
      : branchingNarrative.opening;

    const enforceTravelConsistency = (choiceLabel, responseText) => {
      if (typeof responseText !== 'string' || !responseText) return responseText;
      const lbl = String(choiceLabel || '');
      const choseWalk = /\b(?:walk|on\s+foot|stroll|hike|cut\s+across\s+on\s+foot|head\s+down\s+on\s+foot)\b/i.test(lbl)
        && !/\b(?:drive|drove|car|cab|taxi)\b/i.test(lbl);
      if (!choseWalk) return responseText;
      return responseText
        .replace(/\b(?:stepped|climbed|got)\s+out\s+of\s+(?:the\s+|his\s+)?(?:car|cab|taxi|sedan)\b/gi, 'stopped at the wet curb')
        .replace(/\bpulled\s+up\s+in\s+(?:his\s+|the\s+)?(?:car|cab|sedan)\b/gi, 'arrived on foot')
        .replace(/\bdrove\b/gi, 'walked')
        .replace(/\bdriving\b/gi, 'walking')
        .replace(/\bhis\s+car\s+door\b/gi, 'his coat collar');
    };

    const firstChoice = branchingNarrative.firstChoice || {};
    const firstOptions = Array.isArray(firstChoice.options) ? firstChoice.options : [];
    const firstMetaByKey = new Map();
    const normalizedFirstOptions = firstOptions.map((opt, idx) => {
      const key = normalizeFirstKey(opt?.key, idx);
      const rawResp = typeof opt?.response === 'string'
        ? enforceTravelConsistency(opt?.label, opt.response)
        : undefined;
      const respBase = typeof rawResp === 'string'
        ? this._cleanBranchingProse(rawResp, { ensureTerminalPunctuation: true })
        : '';
      const optDetails = Array.isArray(opt?.details) ? cleanDetails(opt.details, respBase, openingMeta) : undefined;
      firstMetaByKey.set(key, [...openingMeta, ...toClueMeta(optDetails)]);
      const cleanedResp = typeof rawResp === 'string'
        ? this._trimRunawaySegment(cleanSegment(rawResp, optDetails), optDetails, 115)
        : undefined;
      const optBeat = cleanBeat(opt?.visualBeat, cleanedResp);
      return this._sanitizeChoiceInsight({
        ...opt,
        key,
        ...(cleanedResp !== undefined ? { response: cleanedResp } : {}),
        ...(optDetails !== undefined ? { details: optDetails } : {}),
        ...(optBeat ? { visualBeat: optBeat } : {}),
      });
    });

    const secondChoices = Array.isArray(branchingNarrative.secondChoices) ? branchingNarrative.secondChoices : [];
    const normalizedSecondChoices = secondChoices.map((sc, scIdx) => {
      const afterChoice = normalizeFirstKey(sc?.afterChoice, scIdx);
      const parentMeta = firstMetaByKey.get(afterChoice) || openingMeta;
      const options = Array.isArray(sc?.options) ? sc.options : [];
      const normalizedOptions = options.map((opt, optIdx) => {
        const rawResp = typeof opt?.response === 'string'
          ? enforceTravelConsistency(opt?.label, opt.response)
          : undefined;
        const respBase = typeof rawResp === 'string'
          ? this._cleanBranchingProse(rawResp, { ensureTerminalPunctuation: true })
          : '';
        const optDetails = Array.isArray(opt?.details) ? cleanDetails(opt.details, respBase, parentMeta) : undefined;
        const cleanedResp = typeof rawResp === 'string'
          ? this._trimRunawaySegment(cleanSegment(rawResp, optDetails), optDetails, 115)
          : undefined;
        const optBeat = cleanBeat(opt?.visualBeat, cleanedResp);
        return this._sanitizeChoiceInsight({
          ...opt,
          key: normalizeSecondKey(afterChoice, opt?.key, optIdx),
          ...(cleanedResp !== undefined ? { response: cleanedResp } : {}),
          ...(optDetails !== undefined ? { details: optDetails } : {}),
          ...(optBeat ? { visualBeat: optBeat } : {}),
        });
      });
      return {
        ...sc,
        afterChoice,
        options: normalizedOptions,
      };
    });

    return this._enforceMonotonicTimestamps({
      ...branchingNarrative,
      opening,
      firstChoice: {
        ...firstChoice,
        options: normalizedFirstOptions,
      },
      secondChoices: normalizedSecondChoices,
    });
  }


  /**
   * UNDER-MAP / EXAMINE: derive collectable fragments from the branching narrative's
   * tappable details. The model fills `details` (phrase/note/evidenceCard, optional
   * kind) far more reliably than the separate top-level `fragments` array, so any
   * detail that is tagged with a `kind` (or carries an evidenceCard label) becomes a
   * fragment the player can tap-collect in the prose. Returns raw fragment shapes
   * (label/kind/detail/phrase/anomalous) to be merged + normalized by the caller.
   */
  _deriveFragmentsFromBranching(bn) {
    if (!bn || typeof bn !== 'object') return [];
    const KINDS = new Set(['symbol', 'place', 'person', 'phenomenon']);
    const out = [];
    const seen = new Set();
    let detailCount = 0;
    const pushDetail = (d) => {
      if (!d || typeof d !== 'object') return;
      const phrase = typeof d.phrase === 'string' ? d.phrase.trim() : '';
      if (!phrase) return;
      detailCount += 1;
      const kindTagged = KINDS.has(d.kind);
      const card = typeof d.evidenceCard === 'string' ? d.evidenceCard.trim() : '';
      // Every tappable prose detail is an examinable Under-Map fragment. The model
      // fills `details` (phrase/note) reliably but rarely fills the optional kind /
      // evidenceCard, so we no longer gate on those — otherwise generated scenes
      // produce no collectable fragments at all (the reported bug).
      const label = card || this._shortFragmentLabel(phrase);
      if (!label) return;
      const key = label.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        label,
        kind: kindTagged ? d.kind : 'phenomenon',
        detail: typeof d.note === 'string' ? d.note.trim() : '',
        phrase,
        anomalous: true,
      });
    };
    const scanDetails = (details) => {
      if (Array.isArray(details)) details.forEach(pushDetail);
    };
    scanDetails(bn.opening?.details);
    (Array.isArray(bn.firstChoice?.options) ? bn.firstChoice.options : []).forEach((o) => scanDetails(o?.details));
    (Array.isArray(bn.secondChoices) ? bn.secondChoices : []).forEach((sc) => {
      (Array.isArray(sc?.options) ? sc.options : []).forEach((o) => scanDetails(o?.details));
    });
    this._lastDetailScanCount = detailCount;
    return out;
  }

  /**
   * Condense a prose phrase into a fragment LABEL.
   *
   * A fragment's label is its identity: it becomes the id (frag_<kind>_<slug>),
   * it is the caption on the Under-Map board, and it is the string the model is
   * told to reuse verbatim so a motif recurs instead of spawning a duplicate.
   * When a detail carries no evidenceCard the label used to be the whole prose
   * clause, which no later scene ever reproduces exactly — so every such
   * fragment was a one-off that could never recur or resolve a latent thread.
   */
  _shortFragmentLabel(text) {
    const cleaned = String(text || '')
      .replace(/[""'']/g, '')
      .replace(/[^\p{L}\p{N}\s'-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return '';
    let words = cleaned.split(' ');
    // Drop a leading article only when enough of the phrase survives it.
    if (words.length > 2 && /^(the|a|an)$/i.test(words[0])) words = words.slice(1);
    return words.slice(0, 4).join(' ');
  }

  _titleCaseIfLowercase(raw) {
    const str = String(raw || '').trim();
    if (!str) return '';
    if (str !== str.toLowerCase()) return str;
    const SMALL = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'by', 'for', 'and', 'or', 'from', 'with']);
    return str
      .split(/\s+/)
      .map((word, idx) => {
        if (idx > 0 && SMALL.has(word)) return word;
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }

  /** UNDER-MAP: normalize the scene's collectable fragments (dedup, clamp, defaults). */
  _normalizeFragments(raw) {
    if (!Array.isArray(raw)) return [];
    const KINDS = new Set(['symbol', 'place', 'person', 'phenomenon']);
    const seen = new Set();
    const out = [];
    for (const f of raw) {
      if (!f || !f.label) continue;
      const rawLabel = String(f.label).trim();
      // A label long enough to be a sentence is a prose clause that leaked in;
      // condense it so the id stays stable and the board caption stays readable.
      const condensed = rawLabel.length > 40 ? this._shortFragmentLabel(rawLabel) : rawLabel;
      const label = this._titleCaseIfLowercase(condensed);
      if (!label) continue;
      const kind = KINDS.has(f.kind) ? f.kind : 'phenomenon';
      const key = `${kind}:${label.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        label,
        kind,
        detail: f.detail ? String(f.detail).trim() : '',
        // EXAMINE: verbatim prose substring the player taps to collect this
        // fragment. It has to go through the SAME transform the prose does
        // (em dash -> comma, whitespace collapsed) — otherwise a phrase the
        // model wrote with an em dash stops matching the cleaned prose and the
        // anomaly becomes uncollectable, with nothing reporting it.
        phrase: f.phrase ? this._cleanBranchingProse(String(f.phrase)).trim() : '',
        anomalous: f.anomalous != null ? !!f.anomalous : true,
      });
      if (out.length >= 12) break;
    }
    return out;
  }

  /** UNDER-MAP: normalize the scene's relations (the discoverable connection truth). */
  _normalizeRelations(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const r of raw) {
      if (!r) continue;
      const aLabel = String(r.aLabel || '').trim();
      const bLabel = String(r.bLabel || '').trim();
      const revelation = String(r.revelation || '').trim();
      if (!aLabel || !bLabel || !revelation) continue;
      if (aLabel.toLowerCase() === bLabel.toLowerCase()) continue;
      // Carry the choose-the-truth decoys: two tempting-but-false readings of
      // this same pair (dropped here previously, so the deduction had no decoys).
      const falseReadings = Array.isArray(r.falseReadings)
        ? r.falseReadings.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 2)
        : [];
      // 'arc' relations reveal a series-level truth (keystone payoff); default chapter.
      const scope = r.scope === 'arc' ? 'arc' : 'chapter';
      out.push({ aLabel, bLabel, revelation, falseReadings, scope });
      if (out.length >= 8) break;
    }
    return out;
  }

  _collectBranchingText(bn) {
    if (!bn || typeof bn !== 'object') return '';
    const parts = [];
    if (bn.opening?.text) parts.push(bn.opening.text);
    (Array.isArray(bn.firstChoice?.options) ? bn.firstChoice.options : []).forEach((o) => {
      if (o?.response) parts.push(o.response);
    });
    (Array.isArray(bn.secondChoices) ? bn.secondChoices : []).forEach((sc) => {
      (Array.isArray(sc?.options) ? sc.options : []).forEach((o) => {
        if (o?.response) parts.push(o.response);
      });
    });
    return parts.join('\n\n');
  }

  /**
   * EXAMINE depends on a fragment's `phrase` appearing verbatim in the rendered
   * prose. This REPAIRS that where it can, and only reports what it cannot fix.
   *
   * The previous version reported every mismatch as a hard-critical issue, which
   * bought a full ~70s scene rewrite by a repair prompt that is not even told
   * about the Under-Map — so the usual outcome was a long wait and the same
   * mismatch. Repairing in place (case, whitespace, trailing punctuation) fixes
   * the overwhelmingly common causes; a phrase that still cannot be located is
   * dropped, which costs one tappable anomaly rather than the whole scene.
   *
   * Mutates `content.fragments[].phrase`; returns the issues worth acting on.
   */
  _validateUnderMapPlayability(content, requestUnderMap = null) {
    const issues = [];
    if (!content || typeof content !== 'object') return issues;

    const prose = [
      content.narrative || '',
      this._collectBranchingText(content.branchingNarrative),
    ].join('\n\n');
    const proseLower = prose.toLowerCase();
    // Whitespace-insensitive view, with a map back to offsets in the real prose.
    const flatChars = [];
    const flatToReal = [];
    for (let i = 0; i < proseLower.length; i++) {
      const c = proseLower[i];
      if (/\s/.test(c)) {
        if (flatChars.length && flatChars[flatChars.length - 1] !== ' ') {
          flatChars.push(' ');
          flatToReal.push(i);
        }
        continue;
      }
      flatChars.push(c);
      flatToReal.push(i);
    }
    const flatProse = flatChars.join('');

    (Array.isArray(content.fragments) ? content.fragments : []).forEach((f) => {
      const phrase = String(f?.phrase || '').trim();
      if (!phrase) return;
      if (proseLower.includes(phrase.toLowerCase())) return;

      // Try again ignoring case, whitespace runs and trailing punctuation, and
      // rewrite the phrase to the exact substring the prose actually contains.
      const needle = phrase.toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:!?'"]+$/, '').trim();
      const at = needle ? flatProse.indexOf(needle) : -1;
      if (at >= 0) {
        const start = flatToReal[at];
        const end = flatToReal[Math.min(at + needle.length - 1, flatToReal.length - 1)];
        const located = prose.slice(start, end + 1).trim();
        // The reader searches inside a paginated LINE, and pagination splits on
        // newlines and trims each one, so a phrase that straddles a line break
        // can never be found however faithfully it was repaired. Better to drop
        // the tap target than to store one that cannot match.
        if (!/[\r\n]/.test(located)) {
          f.phrase = located;
          return;
        }
      }

      // Unlocatable: keep the fragment, lose the tap. Warned, not fatal.
      console.warn(`[StoryGen] fragment phrase not found in prose, dropping the tap target: "${phrase}"`);
      f.phrase = '';
    });

    const activeMap = requestUnderMap || this.currentUnderMap;
    const heldLabels = new Set(
      (Array.isArray(activeMap?.fragments) ? activeMap.fragments : [])
        .map((f) => String(f?.label || '').trim().toLowerCase())
        .filter(Boolean),
    );
    const sceneRelations = Array.isArray(content.relations) ? content.relations : [];
    if (heldLabels.size > 0 && sceneRelations.length > 0) {
      const linksHeldFragment = sceneRelations.some((r) => {
        const a = String(r?.aLabel || r?.a || '').trim().toLowerCase();
        const b = String(r?.bLabel || r?.b || '').trim().toLowerCase();
        return heldLabels.has(a) || heldLabels.has(b);
      });
      if (!linksHeldFragment) {
        // Not fatal: addRelations holds an unresolved endpoint as a latent
        // relation and promotes it when the fragment arrives, so a missed weave
        // is deferred rather than lost. Failing the scene for it bought a slow
        // rewrite that could not target the problem.
        console.warn('[StoryGen] no relation links a new fragment to one the player already holds; the weave is deferred to a latent thread');
      }
    }

    return issues;
  }

  /**
   * Strip any accidental meta chapter-title leak (e.g. `in "Below the Boards"` or
   * `in The Ledger at Fulton`) AND rewrite mechanical templated truths like
   * `"X is what wakes Y"` so every surfaced truth reads like authentic noir.
   */
  _stripMetaChapterTitleFromRevelation(revelation, chapterTitle = '', fa = null, fb = null) {
    const normalizeLeadingArticle = (str) => {
      // Never drop "The " before capitalized date/month/place-modified common nouns ("November 28th future date..."),
      // and NEVER prepend a double determiner before possessives or leading determiners ("the Tully's", "the another bar").
      return String(str || '')
        .replace(
          /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?\s+(future\s+date|date|postmark|entry|letter|note|stamp|ledger|sheet|mark|seal)\b/i,
          'The $&',
        )
        .replace(/\b(?:The|the|A|a|An|an)\s+([A-Za-z]+(?:'s|\u2019s))\b/g, '$1')
        .replace(/\b(?:The|the|A|a|An|an)\s+(another|this|that|these|those|his|her|its|their|my|our|some|no|every|each)\b/gi, (_, det) => det);
    };

    const raw = normalizeLeadingArticle(String(revelation || '').trim());
    if (!raw) return raw;

    // Rewrite banned mechanical formula truths ("X is what wakes Y" / "is what sets ... loose")
    if (fa && fb && /\b(?:is\s+what\s+wakes|is\s+what\s+sets\s+.+\s+loose)\b/i.test(raw)) {
      return this._deriveBondRelation(fa, fb).revelation;
    }

    const cleanTitle = typeof chapterTitle === 'string' && chapterTitle.trim() && chapterTitle.trim() !== 'Untitled'
      ? chapterTitle.trim()
      : '';
    if (!cleanTitle || cleanTitle.length < 4) return raw;

    const escaped = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const inTitleRe = new RegExp(`\\s*(?:in|from|during|of)\\s+["'\u201C\u2018]?${escaped}["'\u201D\u2019]?`, 'gi');
    const bareQuotedRe = new RegExp(`\\s*["'\u201C\u2018]${escaped}["'\u201D\u2019]`, 'gi');
    const bareTitleRe = new RegExp(`\\b${escaped}\\b`, 'gi');

    if (!inTitleRe.test(raw) && !bareTitleRe.test(raw)) return raw;

    let cleaned = raw
      .replace(inTitleRe, '')
      .replace(bareQuotedRe, '')
      .replace(/\s+([.,;:!?])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (bareTitleRe.test(cleaned) || cleaned.length < 18) {
      if (fa && fb) {
        return this._deriveBondRelation(fa, fb).revelation;
      }
      cleaned = cleaned.replace(bareTitleRe, '').replace(/\s+([.,;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
    }
    return normalizeLeadingArticle(cleaned);
  }

  /**
   * Integrate a clue label naturally inside a sentence: lowercases EVERY non-proper
   * word (including hyphenated terms like "Wall-Bound Horn Note" -> "wall-bound horn note"
   * and "Draft From Mortar" -> "draft from mortar") while preserving ONLY genuine
   * Marden proper nouns (Ray, Coyle, Margot, Perrin, Benny, Tully, Sal, Petrosian,
   * Marden, Fulton Exchange, Civic Archive, Acheron Avenue, Pier Four, November, Sheet Nineteen).
   */
  _naturalCluePhrase(label, { kind = null, atStart = false } = {}) {
    const clean = String(label || '').trim();
    if (!clean) return clean;
    const PROPER_SINGLE_RE = /^(?:ray|coyle|margot|perrin|benny|tully|tully's|tully\u2019s|sal|petrosian|marden|fulton|acheron|january|february|march|april|may|june|july|august|september|october|november|december|doreen|ondrej|renata|novak|mona|prine|corliss|pell|cutler|callow|grafton)$/i;
    const PROPER_MULTI_FOLLOW = new Set(['exchange', 'avenue', 'archive', 'market', 'penthouse', 'bar', 'pier', 'nineteen', 'four', 'hall', 'row']);
    const ROLE_NOUNS = new Set(['clerk', 'man', 'woman', 'kid', 'boy', 'girl', 'guard', 'watcher', 'driver', 'porter', 'figure', 'stranger', 'courier', 'agent', 'reader', 'hand', 'voice', 'shadow', 'officer', 'harbor', 'desk', 'front', 'night', 'old', 'tall', 'pale', 'thin', 'quiet', 'hooded', 'visitor', 'bartender', 'guest', 'patron', 'caller', 'witness', 'tenant', 'keeper', 'owner', 'sender', 'unremembered', 'unnamed', 'missing', 'unseen', 'forgotten']);

    const tokens = clean.split(/\s+/);
    const isProperPersonName = kind === 'person'
      && tokens.length >= 1
      && tokens.length <= 3
      && !/(?:'s|\u2019s)$/i.test(tokens[0])
      && tokens.every((t) => {
        const bare = t.replace(/[^a-z']/gi, '').toLowerCase();
        return bare.length >= 2 && !ROLE_NOUNS.has(bare) && !/^(?:the|a|an|of|from|at|in|on|by)$/.test(bare);
      });

    const phrased = isProperPersonName
      ? clean
      : tokens
        .map((token, idx) => {
          const prevBare = idx > 0 ? tokens[idx - 1].replace(/[^a-z0-9']/gi, '').toLowerCase() : '';
          const nextBare = idx + 1 < tokens.length ? tokens[idx + 1].replace(/[^a-z0-9']/gi, '').toLowerCase() : '';
          const bare = token.replace(/[^a-z0-9']/gi, '').toLowerCase();

          // Preserve multi-word proper compounds ("Sheet Nineteen", "Civic Archive", "Fulton Exchange", "Pier Four")
          if (bare === 'sheet' && /^(?:nineteen|\d+)$/.test(nextBare)) return token;
          if (bare === 'civic' && nextBare === 'archive') return token;
          if (bare === 'pier' && /^(?:four|one|two|three|five|six|seven|eight|nine|\d+)$/.test(nextBare)) return token;
          if (bare === 'city' && nextBare === 'hall') return token;
          if (PROPER_MULTI_FOLLOW.has(bare) && (PROPER_SINGLE_RE.test(prevBare) || prevBare === 'civic' || prevBare === 'underbridge' || prevBare === 'sheet' || prevBare === 'pier' || prevBare === 'city' || prevBare === 'tanner')) {
            return token;
          }
          if (PROPER_SINGLE_RE.test(bare)) return token;
          return token.toLowerCase();
        })
        .join(' ');

    if (atStart) {
      return phrased.charAt(0).toUpperCase() + phrased.slice(1);
    }
    return phrased;
  }

  /**
   * Determine if a formatted clue phrase is a standalone proper name/title that takes NO
   * leading article (e.g. "Margot Perrin", "Fulton Exchange", "Sheet Nineteen", "Pier Four"),
   * vs a proper-modified common noun that DOES need "the" ("The November 28th future date",
   * "the Marden salt draft", "the Fulton cellar latch").
   */
  _isStandaloneProperEntity(text, kind = null) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    // Leading determiners, numerals, or possessive proper nouns NEVER take a prepended "the "
    if (/^(?:the|a|an|another|this|that|these|those|his|her|its|their|my|our|some|no|every|each|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|first|second|third|\d+)\b/i.test(clean)) return true;
    // Possessive proper nouns NEVER take a leading "the " ("Tully's unremembered visitor", "Ray's coat")
    if (/^[A-Za-z]+(?:'s|\u2019s)\b/.test(clean)) return true;
    const STANDALONE_PROPER_RE = /^(?:marden|fulton\s+exchange|tully(?:'s|\u2019s)?(?:\s+bar)?|civic\s+archive|marden\s+civic\s+archive|underbridge\s+market|acheron\s+avenue|pier\s+(?:four|\d+)|city\s+hall|sheet\s+(?:nineteen|\d+)|perrin(?:'s|\u2019s)?\s+penthouse|margot(?:'s|\u2019s)?\s+penthouse|ray(?:'s|\u2019s)?\s+office)$/i;
    if (STANDALONE_PROPER_RE.test(clean)) return true;
    // Standalone person name (every word capitalized, e.g. "Margot Perrin", "Benny", "Sal Petrosian")
    if (kind === 'person' && clean.split(/\s+/).every((w) => /^[A-Z]/.test(w))) return true;
    // Standalone calendar date only ("November 28th", NOT "November 28th future date")
    if (/^(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?$/i.test(clean)) return true;
    return false;
  }

  /**
   * Check whether a relation's revelation is actually grounded to its two linked endpoints
   * (referencing at least one meaningful keyword from fa or fb, or both when neither is generic).
   */
  _relationMatchesEndpoints(revelation, fa, fb) {
    const rev = String(revelation || '').toLowerCase();
    if (!rev || !fa?.label || !fb?.label) return true;
    const STOP = new Set(['the', 'and', 'from', 'with', 'into', 'that', 'this', 'near', 'under', 'over', 'below', 'above', 'never', 'once', 'cold', 'warm', 'dark', 'old', 'new']);
    const keywords = (label) => String(label || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !STOP.has(w));
    const kwA = keywords(fa.label);
    const kwB = keywords(fb.label);
    if (!kwA.length && !kwB.length) return true;
    const hitA = kwA.length === 0 || kwA.some((w) => rev.includes(w));
    const hitB = kwB.length === 0 || kwB.some((w) => rev.includes(w));
    return hitA || hitB;
  }

  /**
   * CONNECT GUARANTEE: clean, clue-kind-aware noir truths between two real scene
   * fragments with proper leading articles, zero doubled determiners before possessives
   * or determiners ("the Tully's", "the another bar"), zero Mad-Libs physicality bugs
   * (no invented "fresh ink of...", "chill of...", "same steady hand on both margins",
   * or "cold chisel work"), zero templated "X is what wakes Y", zero meta titles, zero em dashes.
   */
  _deriveBondRelation(fa, fb, options = {}) {
    const pairKey = [fa.kind, fb.kind].sort().join('|');
    const byKindObj = (k) => (fa.kind === k ? fa : fb);
    const seedStr = `${fa.label}::${fb.label}`;
    let hash = 0;
    for (let i = 0; i < seedStr.length; i += 1) {
      hash = ((hash * 31) + seedStr.charCodeAt(i)) >>> 0;
    }
    const pick = (pool) => pool[hash % pool.length];
    const fmt = (frag, atStart = false) => this._naturalCluePhrase(frag.label, { kind: frag.kind, atStart });
    const LEADING_DET_OR_NUM_RE = /^(?:the|a|an|another|this|that|these|those|his|her|its|their|my|our|some|no|every|each|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|first|second|third|\d+)\b/i;
    const stripLeadingArticle = (text) => String(text || '')
      .replace(/^(?:the|a|an)\s+(?=[A-Za-z]+(?:'s|\u2019s)\b)/i, '')
      .replace(/^(?:the|a|an)\s+(?=(?:another|this|that|these|those|his|her|its|their|my|our|some|no|every|each)\b)/i, '');
    const withArt = (frag, atStart = false) => {
      const text = stripLeadingArticle(fmt(frag, false));
      const isPossessiveProper = /^[A-Za-z]+(?:'s|\u2019s)\b/.test(text);
      const hasLeadingDet = LEADING_DET_OR_NUM_RE.test(text);
      const omitArt = isPossessiveProper || hasLeadingDet || this._isStandaloneProperEntity(text, frag.kind);
      const out = omitArt ? text : `the ${text}`;
      return atStart ? out.charAt(0).toUpperCase() + out.slice(1) : out;
    };
    const venueRaw = String(options?.venue || '').trim();
    const venuePhrase = venueRaw || 'this corner of Marden';

    let revelation;
    let falseReadings;
    switch (pairKey) {
      case 'place|symbol': {
        const sym = byKindObj('symbol');
        const place = byKindObj('place');
        revelation = pick([
          `${withArt(sym, true)} marks ${withArt(place)} as a deliberate waypoint rather than a stray detail.`,
          `Whoever left ${withArt(sym)} chose ${withArt(place)} to sign the route without filing a single record.`,
          `${withArt(sym, true)} ties straight back to ${withArt(place)}; both were placed along the same circuit.`,
        ]);
        falseReadings = [
          `${withArt(sym, true)} was left near ${withArt(place)} by routine neighborhood traffic.`,
          `${withArt(place, true)} and ${withArt(sym)} crossed paths by ordinary coincidence.`,
        ];
        break;
      }
      case 'person|phenomenon': {
        const per = byKindObj('person');
        const phe = byKindObj('phenomenon');
        revelation = pick([
          `Wherever ${withArt(per)} turned up tonight, ${withArt(phe)} followed within minutes.`,
          `${withArt(phe, true)} tracks ${withArt(per)} from block to block along the same quiet route.`,
          `Whenever ${withArt(per)} crosses Marden after dark, ${withArt(phe)} surfaces right behind them.`,
        ]);
        falseReadings = [
          `${withArt(per, true)} simply passed through while ${withArt(phe)} was already underway.`,
          `${withArt(phe, true)} has an ordinary coastal cause unrelated to ${withArt(per)}.`,
        ];
        break;
      }
      case 'person|place': {
        const per = byKindObj('person');
        const place = byKindObj('place');
        revelation = pick([
          `${withArt(per, true)} passed through ${withArt(place)} off the books before Ray arrived.`,
          `${withArt(place, true)} keeps quiet proof of ${withArt(per)}'s visit, even where every ledger stays blank.`,
          `Every trail left by ${withArt(per)} circles back to ${withArt(place)} before midnight.`,
        ]);
        falseReadings = [
          `${withArt(per, true)} never had any business around ${withArt(place)}.`,
          `Linking ${withArt(per)} to ${withArt(place)} is only a routine filing mix-up.`,
        ];
        break;
      }
      case 'phenomenon|symbol': {
        const sym = byKindObj('symbol');
        const phe = byKindObj('phenomenon');
        revelation = pick([
          `${withArt(sym, true)} and ${withArt(phe)} belong to the same staged handoff at ${venuePhrase}.`,
          `Whenever ${withArt(sym)} appears on a route, ${withArt(phe)} registers at the exact same hour.`,
          `Putting ${withArt(sym)} beside ${withArt(phe)} confirms neither anomaly occurred by accident.`,
        ]);
        falseReadings = [
          `${withArt(phe, true)} would have happened here with or without ${withArt(sym)}.`,
          `${withArt(sym, true)} is incidental; ${withArt(phe)} has an ordinary explanation.`,
        ];
        break;
      }
      default: {
        revelation = pick([
          `At ${venuePhrase}, ${withArt(fa)} and ${withArt(fb)} belong to the same unfiled handoff tonight.`,
          `Put ${withArt(fa)} beside ${withArt(fb)} at ${venuePhrase} and the official timeline stops holding together.`,
          `Both ${withArt(fa)} and ${withArt(fb)} anchor the same concealed circuit around ${venuePhrase}.`,
        ]);
        falseReadings = [
          `${withArt(fa, true)} and ${withArt(fb)} are unrelated details left around ${venuePhrase}.`,
          `One explains the other through ordinary coastal wear at ${venuePhrase}.`,
        ];
      }
    }
    const cleanDoubleDet = (s) => String(s || '')
      .replace(/\b(?:The|the|A|a|An|an)\s+([A-Za-z]+(?:'s|\u2019s))\b/g, '$1')
      .replace(/\b(?:The|the|A|a|An|an)\s+(another|this|that|these|those|his|her|its|their|my|our|some|no|every|each)\b/gi, (_, det) => det);
    return {
      aLabel: fa.label,
      bLabel: fb.label,
      revelation: cleanDoubleDet(revelation),
      falseReadings: falseReadings.map(cleanDoubleDet),
      scope: 'chapter',
    };
  }

  /**
   * Semantic/stem duplicate detector for Under-Map clue labels.
   * Rejects near-duplicate phrasings of the exact same fact (e.g. "Thirteen counted steps"
   * vs "Thirteenth Stair Count") using numeral/ordinal + noun/stem normalization (>= 50% overlap
   * or identical numeral + shared noun stem).
   */
  _areLabelsNearDuplicate(labelA, labelB) {
    const aRaw = String(labelA || '').trim().toLowerCase();
    const bRaw = String(labelB || '').trim().toLowerCase();
    if (!aRaw || !bRaw) return false;
    if (aRaw === bRaw) return true;

    const NUM_MAP = {
      one: '1', first: '1', two: '2', second: '2', three: '3', third: '3',
      four: '4', fourth: '4', five: '5', fifth: '5', six: '6', sixth: '6',
      seven: '7', seventh: '7', eight: '8', eighth: '8', nine: '9', ninth: '9',
      ten: '10', tenth: '10', eleven: '11', eleventh: '11', twelve: '12', twelfth: '12',
      thirteen: '13', thirteenth: '13', fourteen: '14', fourteenth: '14', fifteen: '15', fifteenth: '15',
      sixteen: '16', sixteenth: '16', seventeen: '17', seventeenth: '17', eighteen: '18', eighteenth: '18',
      nineteen: '19', nineteenth: '19', twenty: '20', twentieth: '20',
    };
    const SYN_MAP = {
      step: 'stair', steps: 'stair', stair: 'stair', stairs: 'stair', riser: 'stair', risers: 'stair', tread: 'stair', treads: 'stair',
      counted: 'count', count: 'count', counts: 'count', counting: 'count',
      sealed: 'seal', seal: 'seal', seals: 'seal',
      stamped: 'stamp', stamp: 'stamp', stamps: 'stamp',
      marked: 'mark', mark: 'mark', marks: 'mark',
      inked: 'ink', ink: 'ink', inks: 'ink',
      rubbed: 'rubbing', rubbing: 'rubbing',
    };
    const STOP = new Set(['the', 'and', 'for', 'from', 'with', 'into', 'onto', 'that', 'this', 'near', 'over', 'under', 'of', 'in', 'on', 'at', 'by', 'to', 'a', 'an']);

    const extract = (str) => {
      const tokens = str.split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
      const stems = new Set();
      const nums = new Set();
      for (const t of tokens) {
        const ordStripped = t.replace(/^(\d+)(?:st|nd|rd|th)$/, '$1');
        if (NUM_MAP[ordStripped]) {
          stems.add(NUM_MAP[ordStripped]);
          nums.add(NUM_MAP[ordStripped]);
          continue;
        }
        if (/^\d+$/.test(ordStripped)) {
          stems.add(ordStripped);
          nums.add(ordStripped);
          continue;
        }
        if (SYN_MAP[t]) {
          stems.add(SYN_MAP[t]);
          continue;
        }
        let s = t;
        if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
        else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
        else if (s.length > 4 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
        if (SYN_MAP[s]) s = SYN_MAP[s];
        if (s.length >= 3) stems.add(s);
      }
      return { stems, nums };
    };

    const ea = extract(aRaw);
    const eb = extract(bRaw);
    if (!ea.stems.size || !eb.stems.size) return false;
    let shared = 0;
    let sharedNonNum = 0;
    let sharedNum = false;
    ea.stems.forEach((s) => {
      if (eb.stems.has(s)) {
        shared += 1;
        if (ea.nums.has(s) && eb.nums.has(s)) sharedNum = true;
        else sharedNonNum += 1;
      }
    });
    const minSize = Math.min(ea.stems.size, eb.stems.size);
    if (shared / minSize >= 0.5 && (shared >= 2 || minSize === 1)) return true;
    if (sharedNum && sharedNonNum >= 1) return true;
    return false;
  }

  /**
   * Ensure bespoke chapter relations resolve strictly among THIS scene's valid fragments
   * (prioritizing shared-opening fragments) and held Under-Map fragments, with:
   * - 0 phantom/unseen branch-only or boilerplate endpoints
   * - 0 near-duplicate pairs (e.g. "Thirteen counted steps" <-> "Thirteenth Stair Count")
   * - 0 meta chapter-title leaks or Mad-Libs physicality templates in revelations
   * - every revelation grounded to its own two linked endpoints and distinct from deduction replies
   * - strictly unique endpoints across pairs whenever >= 4 distinct fragments exist
   */
  _ensureConnectableRelations(fragments, relations, minCount = 4, options = {}) {
    const frags = (Array.isArray(fragments) ? fragments : []).filter((f) => f && f.label);
    const rawRels = Array.isArray(relations) ? [...relations] : [];
    if (frags.length < 2) return rawRels;

    const lc = (v) => String(v || '').trim().toLowerCase();
    const normSentence = (v) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const BOILERPLATE_RE = /^(?:field cable|vault index|catalog slip|dossier match)$/i;
    const GENERIC_TRUTH_RE = /\baltered municipal record beneath marden\b|\bpoint to the same altered municipal record\b|\bfresh ink of\b|\bchill of\b|\bsame steady hand appears on both margins\b/i;
    const chapterTitle = options?.title || '';

    // Infer the chapter's actual venue from opening visualBeat caption or opening prose
    const rawOpeningCaption = String(options?.branchingNarrative?.opening?.visualBeat?.caption || '').trim();
    const captionVenue = rawOpeningCaption.replace(/^\d{1,2}:\d{2}\s*(?:AM|PM)\s*,\s*/i, '').trim();
    const venueHint = (() => {
      if (/\bfulton(?:\s+exchange)?\b/i.test(captionVenue)) return 'Fulton Exchange';
      if (/\btully(?:'s|\u2019s)?\s+cellar\b/i.test(captionVenue)) return "Tully's cellar";
      if (/\btully(?:'s|\u2019s)?\b/i.test(captionVenue)) return "Tully's Bar";
      if (/\bcivic\s+archive|records\s+annex\b/i.test(captionVenue)) return 'the Civic Archive';
      if (/\bcallow\s+street\b/i.test(captionVenue)) return 'Callow Street';
      if (/\boffice\b/i.test(captionVenue)) return "Ray's third-floor office";
      const openingProbe = String(options?.branchingNarrative?.opening?.text || '').slice(0, 260);
      if (/\bfulton\s+exchange\b/i.test(openingProbe)) return 'Fulton Exchange';
      if (/\bcallow\s+street\b/i.test(openingProbe)) return 'Callow Street';
      if (/\btully(?:'s|\u2019s)?\b/i.test(openingProbe)) return "Tully's Bar";
      if (/\bcivic\s+archive\b/i.test(openingProbe)) return 'the Civic Archive';
      return '';
    })();

    const deductionReactions = new Set(
      (Array.isArray(options?.deduction?.options) ? options.deduction.options : [])
        .map((o) => normSentence(o?.reaction))
        .filter((s) => s.length >= 16),
    );
    const finalizeRevelation = (rawRev, fa, fb) => {
      const cleaned = this._stripMetaChapterTitleFromRevelation(rawRev, chapterTitle, fa, fb);
      const normCleaned = normSentence(cleaned);
      const duplicatesDeduction = Boolean(normCleaned && deductionReactions.has(normCleaned));
      const grounded = this._relationMatchesEndpoints(cleaned, fa, fb);
      const isGenericBoilerplate = GENERIC_TRUTH_RE.test(cleaned);
      if (duplicatesDeduction || !grounded || isGenericBoilerplate) {
        return this._deriveBondRelation(fa, fb, { venue: venueHint }).revelation;
      }
      return cleaned;
    };

    const heldList = Array.isArray(options?.heldFragments) ? options.heldFragments : [];
    const unintroducedNames = (Array.isArray(options?.unintroducedNames) ? options.unintroducedNames : [])
      .map((n) => String(n || '').trim().toLowerCase())
      .filter((n) => n.length >= 3);
    const mentionsUnintroduced = (label) => {
      if (!unintroducedNames.length) return false;
      const low = lc(label);
      return unintroducedNames.some((name) => {
        const first = name.split(/\s+/)[0];
        return new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(low);
      });
    };
    const filteredFrags = unintroducedNames.length
      ? frags.filter((f) => !mentionsUnintroduced(f.label))
      : frags;
    const activeFrags = filteredFrags.length >= 2 ? filteredFrags : frags;
    const filteredHeld = unintroducedNames.length
      ? heldList.filter((f) => f?.label && !mentionsUnintroduced(f.label))
      : heldList;
    const sceneFragByNorm = new Map(activeFrags.map((f) => [lc(f.label), f]));
    const heldFragByNorm = new Map(filteredHeld.filter((f) => f?.label).map((f) => [lc(f.label), f]));
    const sceneLabels = new Set(sceneFragByNorm.keys());
    const heldLabels = new Set(heldFragByNorm.keys());
    const validLabels = new Set([...sceneLabels, ...heldLabels]);

    // Identify labels that appear in the shared opening (seen by 100% of branches).
    const openingTextLower = String(options?.branchingNarrative?.opening?.text || '').toLowerCase();
    const openingDetailLabels = new Set(
      (Array.isArray(options?.branchingNarrative?.opening?.details) ? options.branchingNarrative.opening.details : [])
        .map((d) => lc(d?.evidenceCard))
        .filter(Boolean),
    );
    const isOpeningFragment = (f) => {
      if (!f) return false;
      if (openingDetailLabels.has(lc(f.label))) return true;
      const p = lc(f.phrase);
      return Boolean(p && openingTextLower && openingTextLower.includes(p));
    };

    const BOND = new Set(['place|symbol', 'person|phenomenon', 'person|place', 'phenomenon|symbol']);
    const isBond = (a, b) => Boolean(a && b && BOND.has([a.kind, b.kind].sort().join('|')));
    const pairKey = (a, b) => [lc(a), lc(b)].sort().join('::');

    const pickUnusedPartner = (anchorFrag, usedSet) => {
      const candidates = activeFrags.filter(
        (f) => !usedSet.has(lc(f.label))
          && lc(f.label) !== lc(anchorFrag.label)
          && !this._areLabelsNearDuplicate(anchorFrag.label, f.label),
      );
      if (!candidates.length) return null;
      candidates.sort((a, b) => {
        const score = (f) => (isOpeningFragment(f) ? 20 : 0) + (isBond(anchorFrag, f) ? 5 : 0);
        return score(b) - score(a);
      });
      return candidates[0];
    };

    // Pass 1: filter phantom/boilerplate endpoints, reject near-duplicate pairs, strip meta chapter-title leaks,
    // verify endpoint grounding & zero deduction duplication, and enforce strictly unique endpoints.
    const seenPairs = new Set();
    const usedEndpoints = new Set();
    const rels = [];

    for (const r of rawRels) {
      if (!r || !r.aLabel || !r.bLabel) continue;
      if (BOILERPLATE_RE.test(String(r.aLabel).trim()) || BOILERPLATE_RE.test(String(r.bLabel).trim())) {
        continue;
      }
      const aNorm = lc(r.aLabel);
      const bNorm = lc(r.bLabel);
      if (aNorm === bNorm) continue;
      if (this._areLabelsNearDuplicate(r.aLabel, r.bLabel)) continue;
      const bothValid = validLabels.has(aNorm) && validLabels.has(bNorm);
      if (!bothValid && r.scope !== 'arc') continue;

      const fa = sceneFragByNorm.get(aNorm) || heldFragByNorm.get(aNorm) || { label: r.aLabel, kind: 'phenomenon' };
      const fb = sceneFragByNorm.get(bNorm) || heldFragByNorm.get(bNorm) || { label: r.bLabel, kind: 'phenomenon' };

      if (r.scope === 'arc') {
        const pk = pairKey(r.aLabel, r.bLabel);
        if (!seenPairs.has(pk)) {
          seenPairs.add(pk);
          rels.push({
            ...r,
            revelation: finalizeRevelation(r.revelation, fa, fb),
          });
        }
        continue;
      }

      const aUsed = usedEndpoints.has(aNorm);
      const bUsed = usedEndpoints.has(bNorm);

      if (!aUsed && !bUsed) {
        const pk = pairKey(r.aLabel, r.bLabel);
        if (!seenPairs.has(pk)) {
          seenPairs.add(pk);
          usedEndpoints.add(aNorm);
          usedEndpoints.add(bNorm);
          rels.push({
            ...r,
            revelation: finalizeRevelation(r.revelation, fa, fb),
          });
        }
      } else if (aUsed !== bUsed) {
        // One endpoint was repeated from an earlier pair: swap the duplicated endpoint to
        // an unused valid fragment from this chapter so landmarks stay 100% unique.
        const freshAnchor = aUsed ? fb : fa;
        const swapPartner = pickUnusedPartner(freshAnchor, usedEndpoints);
        if (swapPartner) {
          const pk = pairKey(freshAnchor.label, swapPartner.label);
          if (!seenPairs.has(pk)) {
            seenPairs.add(pk);
            usedEndpoints.add(lc(freshAnchor.label));
            usedEndpoints.add(lc(swapPartner.label));
            rels.push(this._deriveBondRelation(freshAnchor, swapPartner, { venue: venueHint }));
          }
        }
      }
    }

    const resolvableInScene = (r) =>
      sceneLabels.has(lc(r.aLabel)) && sceneLabels.has(lc(r.bLabel)) && lc(r.aLabel) !== lc(r.bLabel);
    const have = new Set(rels.filter(resolvableInScene).map((r) => pairKey(r.aLabel, r.bLabel)));

    // Strictly unique endpoint pairing whenever >= 4 distinct fragments exist;
    // keep the 2-pair CONNECT floor for tiny 3-fragment fixtures.
    const maxDisjointPairs = Math.floor(activeFrags.length / 2);
    const targetDisjointCount = Math.min(minCount, maxDisjointPairs);

    const pairs = [];
    for (let i = 0; i < activeFrags.length; i += 1) {
      for (let j = i + 1; j < activeFrags.length; j += 1) {
        if (!this._areLabelsNearDuplicate(activeFrags[i].label, activeFrags[j].label)) {
          pairs.push([activeFrags[i], activeFrags[j]]);
        }
      }
    }
    const pairScore = ([a, b]) => {
      const openingScore = (isOpeningFragment(a) ? 2 : 0) + (isOpeningFragment(b) ? 2 : 0);
      const bondScore = isBond(a, b) ? 1 : 0;
      return openingScore * 10 + bondScore;
    };
    pairs.sort((p, q) => pairScore(q) - pairScore(p));

    // Pass 2: add strictly disjoint unused-endpoint pairs up to targetDisjointCount.
    let count = have.size;
    for (const [a, b] of pairs) {
      if (count >= targetDisjointCount) break;
      const aNorm = lc(a.label);
      const bNorm = lc(b.label);
      if (usedEndpoints.has(aNorm) || usedEndpoints.has(bNorm)) continue;
      const key = pairKey(a.label, b.label);
      if (have.has(key)) continue;
      have.add(key);
      seenPairs.add(key);
      usedEndpoints.add(aNorm);
      usedEndpoints.add(bNorm);
      rels.push(this._deriveBondRelation(a, b, { venue: venueHint }));
      count += 1;
    }

    // Fallback floor ONLY for tiny 3-fragment fixtures where disjoint pairs <= 1.
    const minFloor = Math.min(2, pairs.length);
    if (count < minFloor) {
      for (const [a, b] of pairs) {
        if (count >= minFloor) break;
        const key = pairKey(a.label, b.label);
        if (have.has(key)) continue;
        have.add(key);
        seenPairs.add(key);
        rels.push(this._deriveBondRelation(a, b));
        count += 1;
      }
    }

    return rels;
  }

  /** UNDER-MAP ECHO: normalize callbacks to truths the player already revealed. */
  _normalizeEchoes(raw, requestUnderMap = null) {
    if (!Array.isArray(raw)) return [];
    const candidates = [];
    for (const e of raw) {
      if (!e) continue;
      const line = String(e.line || '').trim();
      if (!line) continue;
      const nodeRef = String(e.nodeRef || '').trim();
      if (!nodeRef) {
        // CaseFileScreen filters echoes without a nodeRef, so one stored here is
        // a payoff the player is promised and never shown.
        console.warn(`[StoryGen] echo dropped — no nodeRef to anchor it: "${line.slice(0, 60)}"`);
        continue;
      }
      candidates.push({ nodeRef, line });
    }

    if (candidates.length > 1 && requestUnderMap && Array.isArray(requestUnderMap.nodes)) {
      const confirmed = requestUnderMap.nodes.filter(
        (n) => n && (n.revelation || n.label) && !n.unresolvedReading && !n.foilClaimed,
      );
      if (confirmed.length > 0) {
        const fragments = Array.isArray(requestUnderMap.fragments) ? requestUnderMap.fragments : [];
        const connections = Array.isArray(requestUnderMap.connections) ? requestUnderMap.connections : [];
        const fragById = new Map(fragments.map((f) => [f.id, f]));
        const connByNodeId = new Map();
        connections.forEach((c) => {
          if (c?.relationId && !connByNodeId.has(`node_${c.relationId}`)) {
            connByNodeId.set(`node_${c.relationId}`, c);
          }
        });
        const caseScore = (cn) => {
          if (!cn) return 0;
          const s = String(cn).trim().toUpperCase();
          return (parseInt(s.slice(0, 3), 10) || 0) * 10 + (({ A: 1, B: 2, C: 3 }[s.slice(3, 4)]) || 0);
        };
        const rankedNodes = confirmed
          .map((n, idx) => {
            const conn = connByNodeId.get(n.id);
            const fa = conn?.a ? fragById.get(conn.a) : null;
            const fb = conn?.b ? fragById.get(conn.b) : null;
            return {
              text: String(n.revelation || n.label).trim().toLowerCase(),
              cs: Math.max(caseScore(n.caseNumber), caseScore(fa?.lastCaseNumber || fa?.caseNumber), caseScore(fb?.lastCaseNumber || fb?.caseNumber)),
              ts: Date.parse(n.at || conn?.at || '') || 0,
              idx,
            };
          })
          .sort((a, b) => (b.cs - a.cs) || (b.ts - a.ts) || (a.idx - b.idx));

        const rankOfRef = (ref) => {
          const norm = String(ref || '').trim().toLowerCase();
          const i = rankedNodes.findIndex(
            (rn) => rn.text === norm || rn.text.includes(norm) || norm.includes(rn.text),
          );
          return i >= 0 ? i : rankedNodes.length + 1;
        };

        candidates.sort((a, b) => rankOfRef(a.nodeRef) - rankOfRef(b.nodeRef));
      }
    }

    return candidates.slice(0, 2);
  }

  /** BELIEF RESOLUTION: normalize the signal that a sealed belief was borne out. */
  _normalizeBeliefResolution(raw, requestUnderMap = null) {
    if (!raw || typeof raw !== 'object') return null;
    const resolvesChapter = Number(raw.resolvesChapter);
    if (!Number.isFinite(resolvesChapter)) return null;
    if (typeof raw.correct !== 'boolean') return null;
    const line = String(raw.line || '').trim();

    // resolveTheory matches on `theory.chapter === resolvesChapter && correct == null`.
    // The prompt asks for the chapter the belief was SEALED in while every other
    // number in that prompt is the current chapter, so an off-by-one is easy and
    // its cost is total: the verdict silently resolves nothing. Snap it to the
    // unresolved belief it can only have meant.
    // Only correctable when a map is actually loaded; with no theories to check
    // against, the value passes through untouched rather than being second-guessed.
    const activeMap = requestUnderMap || this.currentUnderMap;
    const unresolved = (Array.isArray(activeMap?.theories) ? activeMap.theories : [])
      .filter((t) => t && t.correct == null && Number.isFinite(t.chapter));
    if (unresolved.length > 0 && !unresolved.some((t) => t.chapter === resolvesChapter)) {
      // Snap ONLY when there is one candidate, so the correction is a certainty
      // rather than a guess. With two beliefs outstanding this took
      // unresolved[0] — the newest — so a scene that answered the OVERDUE one
      // (which the prompt now explicitly asks for, oldest first) had its verdict
      // stamped onto the wrong reading: a belief the player got right recorded
      // as wrong, permanently, in the record that decides their ending. Losing
      // one verdict banner is the cheaper failure.
      if (unresolved.length === 1) {
        const snapped = unresolved[0].chapter;
        console.warn(`[StoryGen] beliefResolution named chapter ${resolvesChapter}, which has no unresolved belief; snapping to the only one outstanding (${snapped})`);
        return { resolvesChapter: snapped, correct: raw.correct, line };
      }
      console.warn(`[StoryGen] beliefResolution named chapter ${resolvesChapter}, which has no unresolved belief, and ${unresolved.length} are outstanding (${unresolved.map((t) => t.chapter).join(', ')}); dropping it rather than resolving the wrong reading`);
      return null;
    }
    return { resolvesChapter, correct: raw.correct, line };
  }

  // THE OTHER READER: the name the model gave the foil (presence >= 2), captured
  // once so it stays fixed across chapters. Trimmed + length-capped; null if absent.
  _normalizeFoilName(raw) {
    const name = String(raw || '').trim();
    if (!name || name.length > 80) return null;
    return name;
  }

  /**
   * OPTIONAL DETECTIVE DEDUCTION BEAT: normalize 1-tap inference prompt & 3 options
   * grounded in this scene's clues so CaseFileScreen can render it seamlessly.
   */
  _normalizeDeduction(raw, context = null) {
    if (!raw || typeof raw !== 'object') return null;

    // Entity-Introduction Guard: if realized prose / recap / Under-Map never introduced
    // Margot Perrin or Sal Petrosian, rewrite them into grounded anonymous figures.
    let realizedCorpus = '';
    if (context && typeof context === 'object') {
      const chunks = [];
      if (typeof context.previously === 'string') chunks.push(context.previously);
      if (typeof context.narrative === 'string') chunks.push(context.narrative);
      const bn = context.branchingNarrative;
      if (bn && typeof bn === 'object') {
        if (typeof bn.opening?.text === 'string') chunks.push(bn.opening.text);
        (Array.isArray(bn.firstChoice?.options) ? bn.firstChoice.options : []).forEach((o) => {
          if (typeof o?.response === 'string') chunks.push(o.response);
        });
        (Array.isArray(bn.secondChoices) ? bn.secondChoices : []).forEach((sc) => {
          (Array.isArray(sc?.options) ? sc.options : []).forEach((o) => {
            if (typeof o?.response === 'string') chunks.push(o.response);
          });
        });
      }
      const um = context.requestUnderMap;
      if (um && typeof um === 'object') {
        (Array.isArray(um.fragments) ? um.fragments : []).forEach((f) => {
          if (f?.label) chunks.push(String(f.label));
        });
        (Array.isArray(um.nodes) ? um.nodes : []).forEach((n) => {
          if (n?.revelation) chunks.push(String(n.revelation));
        });
      }
      realizedCorpus = chunks.join('\n');
    }

    const hasMargot = !context || /\b(?:margot|perrin)\b/i.test(realizedCorpus);
    const hasSal = !context || /\b(?:sal\s+petrosian|petrosian)\b/i.test(realizedCorpus);

    const openingCaption = String(context?.branchingNarrative?.opening?.visualBeat?.caption || '');
    const openingLocKey = String(context?.branchingNarrative?.opening?.visualBeat?.locationKey || '').toLowerCase();
    const activeVenue = (() => {
      if (openingLocKey === 'civic_archive' || /\bcivic\s+archive|records\s+annex\b/i.test(openingCaption)) return 'Marden Civic Archive';
      if (openingLocKey === 'fulton_exchange' || /\bfulton(?:\s+exchange)?\b/i.test(openingCaption)) return 'Fulton Exchange';
      if (openingLocKey === 'perrin_penthouse' || /\bpenthouse\b/i.test(openingCaption)) return "Perrin's Penthouse";
      if (openingLocKey === 'office' || /\boffice\b/i.test(openingCaption)) return "Ray's office";
      return null;
    })();
    const hasTullyInProse = !context || /\btully(?:'s|\u2019s)?\b/i.test(realizedCorpus);

    const scrubUnintroducedEntities = (str) => {
      let out = String(str || '').replace(/\s*\u2014\s*/g, ', ').trim();
      if (!out) return out;
      if (!hasMargot) {
        out = out
          .replace(/\bMargot\s+Perrin(?:'s|\u2019s)\b/gi, "an unnamed clerk's")
          .replace(/\bMargot\s+Perrin\b/gi, "an unnamed clerk at Marden's records office")
          .replace(/\bPerrin(?:'s|\u2019s)\b/gi, "an unnamed clerk's")
          .replace(/\b(?:Margot|Perrin)\b/gi, 'the unnamed clerk');
      }
      if (!hasSal) {
        out = out
          .replace(/\bSal\s+Petrosian(?:'s|\u2019s)\b/gi, "a quiet harbor intermediary's")
          .replace(/\bSal\s+Petrosian\b/gi, 'a quiet intermediary along the harbor')
          .replace(/\bPetrosian(?:'s|\u2019s)\b/gi, "a quiet harbor intermediary's")
          .replace(/\bPetrosian\b/gi, 'the quiet harbor intermediary');
      }
      // Never leave a hardcoded/stale "at Tully's Bar" in deductions when the chapter is at Civic Archive / Fulton Exchange
      if (activeVenue && !hasTullyInProse) {
        out = out.replace(/\bat\s+Tully(?:'s|\u2019s)?\s+Bar\b/gi, `at ${activeVenue}`);
      }
      // Normalize accidental mid-phrase capitalizations ("survey Sheet" -> "survey sheet", "ledger Entry" -> "ledger entry")
      out = out.replace(
        /\b(survey|ledger|plat|index|record|filing|property|tax|margin|cellar|mortar)\s+(Sheet|Entry|Ledger|Note|Stamp|Drawer|Folder|Mark|Seam|Latch|Hatch)\b(?!\s+(?:Nineteen|\d+))/g,
        (_, w1, w2) => `${w1} ${w2.toLowerCase()}`,
      );
      // Clean any doubled articles produced by entity replacement, possessives, or leading determiners
      return out
        .replace(/\b(?:the|a|an)\s+(an\s+unnamed\s+clerk|a\s+quiet\s+intermediary)/gi, '$1')
        .replace(/\b(?:a|an)\s+(the\s+unnamed\s+clerk|the\s+quiet\s+harbor\s+intermediary)/gi, '$1')
        .replace(/\b(?:The|the|A|a|An|an)\s+([A-Za-z]+(?:'s|\u2019s))\b/g, '$1')
        .replace(/\b(?:The|the|A|a|An|an)\s+(another|this|that|these|those|his|her|its|their|my|our|some|no|every|each)\b/gi, (_, det) => det)
        .replace(/\s{2,}/g, ' ')
        .trim();
    };

    const prompt = scrubUnintroducedEntities(raw.prompt || raw.question || '');
    const rawOptions = Array.isArray(raw.options) ? raw.options : [];
    if (!prompt || rawOptions.length < 2) return null;
    const options = rawOptions
      .slice(0, 3)
      .map((opt, idx) => {
        if (!opt || typeof opt !== 'object') return null;
        const label = scrubUnintroducedEntities(opt.label || '');
        if (!label) return null;
        const id = String(opt.id || ['a', 'b', 'c'][idx] || `opt_${idx}`).trim();
        const reaction = scrubUnintroducedEntities(opt.reaction || '');
        return {
          id,
          label,
          correct: Boolean(opt.correct),
          reaction,
        };
      })
      .filter(Boolean);
    if (options.length < 2 || !options.some((o) => o.correct)) return null;
    return { prompt, options };
  }

  /**
   * Extract partial content from malformed JSON using regex patterns
   */
  _extractPartialContent(content, isDecisionPoint) {
    const result = {
      title: 'Untitled',
      bridgeText: '',
      previously: '',
      narrative: '',
      branchingNarrative: null, // Include in fallback parsing
      chapterSummary: '',
      puzzleCandidates: [],
      briefing: { summary: '', objectives: [] },
      pathDecisions: null, // Path-specific decisions for C subchapters
    };

    if (typeof content !== 'string') {
      return result;
    }

    // Try to extract title
    const titleMatch = content.match(/"title"\s*:\s*"([^"]+)"/);
    if (titleMatch) {
      result.title = titleMatch[1];
    }

    // Try to extract bridge text
    const bridgeMatch = content.match(/"bridge"\s*:\s*"([^"]+)"/);
    if (bridgeMatch) {
      result.bridgeText = bridgeMatch[1];
    }

    // Try to extract previously
    const previouslyMatch = content.match(/"previously"\s*:\s*"([^"]+)"/);
    if (previouslyMatch) {
      result.previously = previouslyMatch[1];
    }

    // Recover the opening prose.
    //
    // This used to look for a top-level "narrative" field, which no schema has
    // emitted since the branching rewrite — so every truncated response fell
    // through to "use the raw content as narrative" and the player was shown
    // mangled JSON. The prose actually lives at branchingNarrative.opening.text.
    const unescape = (text) => text
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
    const truncateToLastSentence = (text) => {
      const lastSentenceEnd = Math.max(text.lastIndexOf('.'), text.lastIndexOf('!'), text.lastIndexOf('?'));
      return lastSentenceEnd > text.length * 0.5 ? text.substring(0, lastSentenceEnd + 1) : text;
    };

    const openingIdx = content.indexOf('"opening"');
    if (openingIdx >= 0) {
      const after = content.slice(openingIdx);
      // A complete opening.text, or whatever of it survived the cut.
      const complete = after.match(/"text"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      const partial = complete ? null : after.match(/"text"\s*:\s*"((?:[^"\\]|\\.){100,})/);
      const raw = complete ? complete[1] : (partial ? truncateToLastSentence(partial[1]) : '');
      if (raw) {
        const text = this._cleanNarrative(unescape(raw));
        result.narrative = text;
        // Give the reader a minimal but well-formed branching narrative so the
        // scene opens instead of rendering an empty page.
        result.branchingNarrative = {
          opening: { text, details: [] },
          firstChoice: { prompt: '', options: [] },
          secondChoices: [],
        };
      }
    }

    // Try to extract briefing summary
    const briefingSummaryMatch = content.match(/"summary"\s*:\s*"([^"]+)"/);
    if (briefingSummaryMatch) {
      result.briefing.summary = briefingSummaryMatch[1];
    }

    // Try to extract briefing objectives
    const objectivesMatch = content.match(/"objectives"\s*:\s*\[([\s\S]*?)\]/);
    if (objectivesMatch) {
      const objectivesStr = objectivesMatch[1];
      const objectives = objectivesStr.match(/"([^"]+)"/g);
      if (objectives) {
        result.briefing.objectives = objectives.map(o => o.replace(/"/g, ''));
      }
    }

    // Try to extract decision for decision points
    if (isDecisionPoint) {
      const introMatch = content.match(/"intro"\s*:\s*"([^"]+)"/);
      const optionATitleMatch = content.match(/"optionA"[\s\S]*?"title"\s*:\s*"([^"]+)"/);
      const optionAFocusMatch = content.match(/"optionA"[\s\S]*?"focus"\s*:\s*"([^"]+)"/);
      const optionBTitleMatch = content.match(/"optionB"[\s\S]*?"title"\s*:\s*"([^"]+)"/);
      const optionBFocusMatch = content.match(/"optionB"[\s\S]*?"focus"\s*:\s*"([^"]+)"/);

      if (introMatch && optionATitleMatch) {
        result.decision = {
          intro: [introMatch[1]],
          options: [
            {
              key: 'A',
              title: optionATitleMatch[1],
              focus: optionAFocusMatch ? optionAFocusMatch[1] : '',
              consequence: null,
              stats: null,
              outcome: null,
              nextChapter: null,
              nextPathKey: 'A',
              details: [],
            },
            {
              key: 'B',
              title: optionBTitleMatch ? optionBTitleMatch[1] : 'Option B',
              focus: optionBFocusMatch ? optionBFocusMatch[1] : '',
              consequence: null,
              stats: null,
              outcome: null,
              nextChapter: null,
              nextPathKey: 'B',
              details: [],
            },
          ],
        };
      }
    }

    return result;
  }

  /**
   * Extract narrative content from raw text when JSON parsing completely fails
   */
  _extractNarrativeFromRaw(content) {
    if (typeof content !== 'string') return '';

    // Remove JSON structure artifacts
    let text = content;

    // If it looks like it starts with JSON, try to extract the narrative value
    if (text.includes('"narrative"')) {
      const narrativeStart = text.indexOf('"narrative"');
      const valueStart = text.indexOf('"', narrativeStart + 11) + 1;
      if (valueStart > narrativeStart) {
        text = text.substring(valueStart);
        // Try to find the end of the narrative
        const valueEnd = text.lastIndexOf('"');
        if (valueEnd > 100) {
          text = text.substring(0, valueEnd);
        }
      }
    }

    // Clean up escaped characters
    text = text.replace(/\\n/g, '\n')
               .replace(/\\"/g, '"')
               .replace(/\\\\/g, '\\')
               .replace(/^\{[\s\S]*?"narrative"\s*:\s*"/m, '')
               .replace(/",[\s\S]*$/m, '');

    // Find the last complete sentence to avoid cut-off text
    const lastSentenceEnd = Math.max(
      text.lastIndexOf('.'),
      text.lastIndexOf('!'),
      text.lastIndexOf('?')
    );

    if (lastSentenceEnd > text.length * 0.3) {
      text = text.substring(0, lastSentenceEnd + 1);
    }

    return text.trim();
  }

  /**
   * Convert JSON decision format to internal game format
   */
  _convertDecisionFormat(decision) {
    // Build option objects once
    const normalizeAlignment = (value) => {
      const normalized = typeof value === 'string' ? value.toLowerCase() : '';
      if (!normalized) return 'balanced';
      if (normalized === 'cautious') return 'methodical';
      if (normalized === 'neutral') return 'balanced';
      return normalized;
    };

    // EVIDENCE-GROUNDED BELIEFS: short references to revealed truths each reading
    // leans on (surfaced on the Theory screen so mapping buys clarity).
    const cleanEvidence = (arr) =>
      (Array.isArray(arr) ? arr : [])
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 2);

    const optionAObj = {
      // Authoritative, not model-supplied. The schema only DESCRIBED this as
      // 'Always "A"', so a model that emitted "1A" (or the path key) had it
      // written straight into choiceHistory as optionKey — where
      // computeBranchPathKey silently drops anything that is not A or B, so
      // every later chapter resolved to a path missing that decision and the
      // branch the player chose stopped being reflected.
      key: 'A',
      title: decision.optionA?.title || 'Option A',
      focus: decision.optionA?.focus || '',
      personalityAlignment: normalizeAlignment(decision.optionA?.personalityAlignment),
      evidence: cleanEvidence(decision.optionA?.evidence),
      consequence: null,
      stats: null,
      outcome: null,
      nextChapter: null, // Will be set by game logic
      nextPathKey: decision.optionA?.key || 'A',
      details: [],
    };
    const optionBObj = {
      key: 'B',
      title: decision.optionB?.title || 'Option B',
      focus: decision.optionB?.focus || '',
      personalityAlignment: normalizeAlignment(decision.optionB?.personalityAlignment),
      evidence: cleanEvidence(decision.optionB?.evidence),
      consequence: null,
      stats: null,
      outcome: null,
      nextChapter: null, // Will be set by game logic
      nextPathKey: decision.optionB?.key || 'B',
      details: [],
    };

    return {
      intro: [decision.intro || ''],
      // Keep both formats for compatibility:
      // - options[] array for iteration
      // - optionA/optionB for direct access
      options: [optionAObj, optionBObj],
      optionA: optionAObj,
      optionB: optionBObj,
      // Which reading the player's revealed truths better support ('A' | 'B' | null).
      // Drives theory.grounded at seal time, which steers beliefResolution.
      groundedKey: decision.groundedKey === 'A' || decision.groundedKey === 'B' ? decision.groundedKey : null,
    };
  }

  /**
   * Clean narrative text - minimal cleanup since structured output is clean
   */
  _cleanNarrative(text) {
    if (!text) return '';
    return text
      // Fix double spaces
      .replace(/\s{2,}/g, ' ')
      // Remove em dashes (replace with comma)
      .replace(/\s*—\s*/g, ', ')
      .trim();
  }

  /**
   * Paragraph-safe prose cleaner for the branching narrative the player reads.
   * Unlike _cleanNarrative, this preserves paragraph breaks (blank lines) so
   * multi-paragraph subchapter responses stay readable, while stripping em dashes,
   * repairing broken clue-span sentence boundaries, normalizing dialogue quotes,
   * and splitting merged multi-speaker dialogue onto separate paragraphs.
   */
  _cleanBranchingProse(text, { ensureTerminalPunctuation = false } = {}) {
    if (typeof text !== 'string' || !text) return text;

    let cleaned = text
      // Em dashes -> comma (Story Bible forbids em dashes in narrative).
      // Restrict to horizontal whitespace so paragraph breaks are never consumed.
      .replace(/[^\S\n]*—[^\S\n]*/g, ', ')
      // Normalize curly double quotes to standard straight dialogue quotes.
      .replace(/[\u201C\u201D]/g, '"')
      // Collapse runs of spaces/tabs but keep newlines intact.
      .replace(/[^\S\n]{2,}/g, ' ')
      // Tidy whitespace hugging line breaks.
      .replace(/[^\S\n]+\n/g, '\n')
      .replace(/\n[^\S\n]+/g, '\n');

    // Convert single-quoted spoken dialogue lines (e.g. 'Stay back,' she said.) to standard double quotes.
    const speechVerbs = 'said|asked|replied|answered|muttered|whispered|snapped|called|told|added|murmured|grunted|growled|sighed|warned|offered|admitted|insisted';
    cleaned = cleaned.replace(
      new RegExp(`(^|\\n\\n)['\u2018]([^'\\n]{2,180}[.,?!])['\u2019](?=\\s+(?:he|she|they|[A-Z][a-z]+|the\\s+[a-z]+)\\s+(?:${speechVerbs})\\b|\\s*$|\\n)`, 'gm'),
      '$1"$2"',
    );

    // Repair unmistakably unquoted spoken dialogue lines at paragraph starts
    // (e.g. "you swallowed a bad subpoena, Tully said." -> "\"You swallowed a bad subpoena,\" Tully said.").
    cleaned = cleaned.replace(
      new RegExp(`(^|\\n\\n)([^"\\n]{3,140}?)([,?])(\\s+(?:he|she|they|[A-Z][a-z]+|the\\s+[a-z]+)\\s+(?:${speechVerbs})\\b)`, 'gm'),
      (full, lead, spoken, punct, tag) => {
        const trimmed = spoken.trim();
        // Guard against narrative clauses containing periods/narration ("Ray paused, he said" or multi-sentence)
        if (!trimmed || /[.!;"]/.test(trimmed)) return full;
        if (/^(?:Ray|He|She|They|Tully|Benny|Margot|Sal|The)\s+(?:walked|stepped|turned|looked|leaned|checked|stood|sat|paused|nodded|shook|pulled|pushed|reached|opened|closed|held|stared|watched|moved|heard|felt|saw|knew|found|read)\b/i.test(trimmed)) {
          return full;
        }
        const capSpoken = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
        return `${lead}"${capSpoken}${punct}"${tag}`;
      },
    );

    // Scrub raw metadata clue-label strings if accidentally pasted into dialogue/margin notes
    cleaned = cleaned.replace(/\bNovember 28th future date\b/gi, 'November 28th');

    // Fix double-determiner possessives ("the Tully's unremembered visitor" -> "Tully's unremembered visitor")
    cleaned = cleaned.replace(/\b(?:the|a|an)\s+([A-Z][a-z]+(?:'s|\u2019s))\b/g, '$1');

    // Fix morphological & consecutive duplicate-word stutters ("beveled bevel" -> "beveled edge", "cold cold" -> "cold")
    cleaned = cleaned
      .replace(/\b(bevel)(?:ed|led)?\s+\1(?:ed|led)?\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Beveled edge' : 'beveled edge'))
      .replace(/\b([a-z]{3,})\s+\1\b/gi, '$1');

    // Repair impossible double-metal contradictions (e.g. "brass latch cast in heavy iron" -> "heavy latch cast in dark iron")
    cleaned = cleaned
      .replace(/\b(brass|bronze|copper)(\s+[a-z-]{2,18}(?:\s+[a-z-]{2,18})?\s+cast\s+in\s+(?:heavy\s+|dark\s+|cold\s+)?)(iron|steel)\b/gi, (_, _m1, mid, m2) => `${m2}${mid}${m2}`)
      .replace(/\b(iron|steel)(\s+[a-z-]{2,18}(?:\s+[a-z-]{2,18})?\s+cast\s+in\s+(?:heavy\s+|dark\s+|cold\s+)?)(brass|bronze|copper)\b/gi, (_, _m1, mid, m2) => `${m2}${mid}${m2}`);

    // Lowercase mid-sentence title-cased common hyphenated clue phrases (e.g. "the Frost-pressed edge script" -> "the frost-pressed edge script")
    // while strictly preserving Marden proper nouns and sentence-initial capitals.
    const HYPHEN_PROPER_PREFIX_RE = /^(?:Marden|Ray|Coyle|Tully|Benny|Margot|Perrin|Sal|Petrosian|Fulton|Callow|Acheron|Tanner|Harbor|North|South|East|West|Mid|Pre|Post|Non)$/i;
    cleaned = cleaned.replace(
      /\b(the|a|an|this|that|his|her|their|its|with|of|into|onto|from|near|along|across|beneath|under|on|in)\s+([A-Z][a-z]{2,}-[a-z]{2,})\b/g,
      (full, lead, hyph) => {
        const firstPart = hyph.split('-')[0];
        if (HYPHEN_PROPER_PREFIX_RE.test(firstPart)) return full;
        return `${lead} ${hyph.charAt(0).toLowerCase()}${hyph.slice(1)}`;
      },
    );

    // Repair missing sentence-ending period before unambiguous capitalized sentence starters
    // (e.g. "The missing 1953 survey sheet In its slot..." or "warm chalk chevron Three...").
    const nonSentenceEndWords = new Set([
      'a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'from', 'with', 'without',
      'and', 'or', 'but', 'nor', 'as', 'if', 'so', 'yet', 'than', 'that', 'this', 'these', 'those',
      'is', 'was', 'were', 'be', 'been', 'being', 'are', 'am', 'had', 'has', 'have',
      'into', 'onto', 'over', 'under', 'through', 'near', 'past', 'above', 'below', 'between', 'across', 'behind', 'beside', 'around', 'toward', 'towards', 'against', 'within', 'beyond',
      'called', 'named', 'read', 'reads', 'said', 'says', 'wrote', 'marked', 'labeled', 'titled', 'signed', 'stamped', 'printed',
      'check', 'checked', 'checks', 'checking', 'sign', 'signed', 'log', 'logged', 'walk', 'walked', 'step', 'stepped', 'look', 'looked', 'came', 'come', 'went', 'go', 'sat', 'sit', 'stand', 'stood', 'fell', 'fall', 'turn', 'turned', 'lean', 'leaned', 'pull', 'pulled', 'push', 'pushed', 'break', 'broke', 'fill', 'filled', 'sink', 'sank', 'let', 'get', 'got', 'set',
      'mr', 'mrs', 'ms', 'dr', 'st', 'jr', 'sr', 'no', 'sgt', 'det', 'lt', 'capt', 'prof', 'ave', 'rd', 'blvd', 'de', 'la', 'van', 'von',
    ]);
    cleaned = cleaned.replace(
      /\b([a-z]{2,}|\d{4}) (In|He|She|They|It|There|Then|Here|Outside|Inside|Beneath|Behind|Across|Along|While|Three|Nobody|Nothing|Someone|Already|Instead|Slowly|Quietly) ([a-z]{2,})\b/g,
      (full, prev, starter, nextWord) => {
        if (nonSentenceEndWords.has(prev.toLowerCase())) return full;
        return `${prev}. ${starter} ${nextWord}`;
      },
    );

    // Split merged multi-speaker dialogue onto separate paragraphs.
    // 1) Direct back-to-back closing quote followed by opening quote with no beat between them.
    cleaned = cleaned.replace(/([.?!]") +("[A-Z])/g, '$1\n\n$2');

    // 2) Question with speaker tag immediately followed by another speaker's quoted reply.
    cleaned = cleaned.replace(
      new RegExp(`(\\?") +((?:[A-Z][a-z]+|he|she|they|the\\s+[a-z]+)\\s+(?:${speechVerbs})[^"\\n]{0,80}[.?!]) +("[A-Z])`, 'g'),
      '$1 $2\n\n$3',
    );

    // 3) Two distinct attributed speakers merged inside the same paragraph.
    cleaned = cleaned.replace(
      new RegExp(
        `("[^"\\n]+") +((?:[A-Z][a-z]+|he|she|they|the\\s+[a-z]+)) +((?:${speechVerbs})[^"\\n]{0,80}[.?!]) +("[^"\\n]+") +((?:[A-Z][a-z]+|he|she|they|the\\s+[a-z]+)) +((?:${speechVerbs})\\b)`,
        'g',
      ),
      (full, q1, sp1, rest1, q2, sp2, v2) => {
        if (sp1.toLowerCase() === sp2.toLowerCase()) return full;
        return `${q1} ${sp1} ${rest1}\n\n${q2} ${sp2} ${v2}`;
      },
    );

    // Repair present-tense narrator slips outside quoted dialogue (e.g. "Ray skips" -> "Ray skipped").
    cleaned = this._repairNarratorPresentTense(cleaned);

    cleaned = cleaned
      // Normalize 3+ blank lines down to a single paragraph break.
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (ensureTerminalPunctuation) {
      cleaned = this._ensureParagraphTerminalPunctuation(cleaned);
    }

    return cleaned;
  }

  /**
   * Guarantee every prose paragraph ends cleanly with terminal punctuation
   * (`.`, `?`, `!`, `"`, `'`, or `…`), repairing truncated or dangling trailing commas.
   */
  _ensureParagraphTerminalPunctuation(prose) {
    if (typeof prose !== 'string' || !prose.trim()) return prose;
    return prose
      .split(/\n\n/)
      .map((para) => {
        const trimmed = para.trim();
        if (!trimmed) return '';
        // Skip tiny synthetic test stubs or short uppercase sluglines
        if (trimmed.length < 15 || !/[a-z]/.test(trimmed) || !/\s/.test(trimmed)) {
          return trimmed;
        }
        if (/[.?!\u2026"'\u201D\u2019)]$/.test(trimmed)) {
          return trimmed;
        }
        if (/[,;:]$/.test(trimmed)) {
          return `${trimmed.slice(0, -1)}.`;
        }
        return `${trimmed}.`;
      })
      .filter(Boolean)
      .join('\n\n');
  }

  /**
   * Repair missing sentence boundaries directly after inline clue phrases
   * (e.g. "missing 1953 survey sheet He brushed" -> "missing 1953 survey sheet. He brushed")
   * while guaranteeing existing post-chip periods ("missing 1953 survey sheet. He brushed")
   * are NEVER dropped and every detail phrase stays 100% verbatim for highlighting.
   */
  _repairClueSpanBoundaries(prose, details) {
    if (typeof prose !== 'string' || !prose || !Array.isArray(details) || !details.length) {
      return prose;
    }
    const skipTrailingWords = new Set([
      'a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'from', 'with', 'and', 'or', 'but',
      'into', 'onto', 'over', 'under', 'through', 'near', 'past', 'above', 'below', 'between',
      'is', 'was', 'were', 'had', 'has', 'have', 'said', 'asked', 'told', 'called', 'named',
    ]);
    const actionVerbs = 'brushed|pinched|stepped|turned|pulled|checked|stared|slid|reached|opened|folded|tucked|dropped|lifted|set|held|kept|pressed|wiped|tapped|shook|nodded|leaned|watched|listened|whispered|muttered|said|asked|pushed|grabbed|walked|crossed|stopped|glanced|paused|counted';
    let out = prose;
    for (const d of details) {
      const rawPhrase = String(d?.phrase || '').trim();
      const phrase = rawPhrase.replace(/[.?!]+$/, '').trim();
      if (phrase.length < 4 || /[,;:"'\u201D]$/.test(phrase)) continue;
      const lastWord = phrase.split(/\s+/).pop()?.toLowerCase() || '';
      if (skipTrailingWords.has(lastWord)) continue;
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // 1. Missing period before sentence starters (preserves existing punctuation if present)
      const boundaryRe = new RegExp(
        `(${escaped}) +(He|She|They|It|Ray|Coyle|Margot|Benny|Tully|Sal|His|Her|Their|The|There|Then|In|On|At|Outside|Inside|Beneath|Behind|Across|Along|Above|Below|Nobody|Nothing|Someone|After|Before|When|Where|While|Three|Two|Four|Five|Still|Even|Only|Now|Yet|Already|Instead|Slowly|Quietly|A|An) +([a-z]{2,})\\b`,
        'g',
      );
      out = out.replace(boundaryRe, '$1. $2 $3');
      // 2. Missing period before a capitalized character subject + past-tense action verb
      const actorRe = new RegExp(
        `(${escaped}) +([A-Z][a-z]{2,}) +(${actionVerbs})\\b`,
        'g',
      );
      out = out.replace(actorRe, '$1. $2 $3');
      // 3. Tidy accidental double periods ("..") without ever dropping a single period
      out = out.replace(new RegExp(`(${escaped})\\.\\.`, 'g'), '$1.');
    }
    return out;
  }

  /**
   * Repair common third-person present-tense narrator slips ("Ray skips" -> "Ray skipped")
   * strictly outside quoted dialogue so spoken lines stay untouched.
   */
  _repairNarratorPresentTense(text) {
    if (typeof text !== 'string' || !text) return text;
    const PRESENT_TO_PAST = {
      skips: 'skipped',
      steps: 'stepped',
      reaches: 'reached',
      pulls: 'pulled',
      turns: 'turned',
      opens: 'opened',
      checks: 'checked',
      walks: 'walked',
      ducks: 'ducked',
      stops: 'stopped',
      stares: 'stared',
      glances: 'glanced',
      slips: 'slipped',
      pushes: 'pushed',
      drops: 'dropped',
      leans: 'leaned',
      watches: 'watched',
      listens: 'listened',
      counts: 'counted',
    };
    const verbAlternation = Object.keys(PRESENT_TO_PAST).join('|');
    const directRe = new RegExp(`\\b(Ray(?:\\s+Coyle)?|Coyle)\\s+(${verbAlternation})\\b`, 'g');
    const chainedRe = new RegExp(
      `\\b(Ray(?:\\s+Coyle)?|Coyle)\\s+([a-z]+ed\\b[^.\\n?!]{0,90}\\band\\s+)(${verbAlternation})\\b`,
      'g',
    );
    const commaChainedRe = new RegExp(
      `\\b(Ray(?:\\s+Coyle)?|Coyle)\\s+([a-z]+ed\\b[^.\\n?!]{0,90},\\s+)(${verbAlternation})\\b`,
      'g',
    );

    const fixNarrationChunk = (chunk) => {
      let out = chunk.replace(directRe, (_, subj, verb) => `${subj} ${PRESENT_TO_PAST[verb] || verb}`);
      // Handle compound predicates ("Ray stepped inside, reaches for the handle, and walks out")
      for (let pass = 0; pass < 3; pass += 1) {
        const next = out
          .replace(commaChainedRe, (_, subj, mid, verb) => `${subj} ${mid}${PRESENT_TO_PAST[verb] || verb}`)
          .replace(chainedRe, (_, subj, mid, verb) => `${subj} ${mid}${PRESENT_TO_PAST[verb] || verb}`);
        if (next === out) break;
        out = next;
      }
      return out;
    };

    // Split on straight double-quoted spans so spoken dialogue is never modified.
    const parts = text.split(/("[^"\n]*")/g);
    for (let i = 0; i < parts.length; i += 2) {
      parts[i] = fixNarrationChunk(parts[i]);
    }
    return parts.join('');
  }

  /**
   * Align a segment's visualBeat locationKey and caption header (e.g. "8:14 PM, FULTON EXCHANGE")
   * with the physical setting established in that segment's opening paragraph so mismatched
   * location headers cannot ship. Strips negated/bypassed/relative references first so
   * "ducked past Tully's Bar without looking in" or "third floor above Tully's Bar" never
   * misclassifies the active setting.
   */
  _alignVisualBeatWithProse(visualBeat, prose) {
    if (!visualBeat || typeof visualBeat !== 'object') return visualBeat;
    if (typeof prose !== 'string' || !prose.trim()) return visualBeat;

    const rawOpening = prose.trim().split(/\n\s*\n/).slice(0, 2).join(' ').slice(0, 560);
    if (!rawOpening) return visualBeat;

    // Strip negated, bypassed, departed, origin, or relative-reference location mentions before matching.
    const placeNames = `(?:ray(?:'s|\u2019s)?\\s+|his\\s+)?(?:third-floor\\s+)?(?:marden\\s+)?(?:tully(?:'s|\u2019s)?(?:\\s+bar|\\s+cellar)?|civic\\s+archive|records\\s+annex|records\\s+office|archive\\s+vault|archive|fulton\\s+exchange|underbridge\\s+market|perrin(?:'s|\u2019s)?\\s+penthouse|margot(?:'s|\u2019s)?\\s+penthouse|penthouse|office)`;
    const negatedPlaceRe = new RegExp(
      `\\b(?:(?:the\\s+)?stairs\\s+down\\s+from|(?:coming|came|stepped|walked)\\s+down\\s+from|past|beyond|away\\s+from|leaving|left|exited|departed|drove\\s+from|walked\\s+out\\s+of|stepped\\s+out\\s+of|skipped|skips|bypassed|avoided|avoiding|outside\\s+of|across\\s+from|down\\s+the\\s+street\\s+from|blocks?\\s+from|above|below|beneath|under|beside|next\\s+to|opposite|near|from|pulled\\s+from|recalled\\s+from|remembered\\s+from|worked\\s+(?:five\\s+years\\s+)?at|years\\s+at|headed\\s+(?:toward|for)|heading\\s+(?:toward|for)|driving\\s+(?:toward|for)|bound\\s+for)\\s+(?:the\\s+)?(?:glowing\\s+|lit\\s+|dark\\s+|wet\\s+|old\\s+|shut\\s+|padlocked\\s+)?(?:doors?\\s+of\\s+|steps\\s+of\\s+|windows?\\s+of\\s+|sign\\s+of\\s+)?${placeNames}(?:\\s+without\\s+(?:looking|going|stepping|entering)[^.,;\\n]{0,24})?`,
      'gi',
    );
    const withoutEnteringRe = new RegExp(
      `[^.,;\\n]{0,50}${placeNames}[^.,;\\n]{0,40}\\b(?:without\\s+(?:looking|going|stepping|entering)|didn't\\s+(?:go|step|look)\\s+in|did\\s+not\\s+(?:go|step|look)\\s+in|never\\s+went\\s+in)\\b[^.,;\\n]{0,20}`,
      'gi',
    );

    const openingSlice = rawOpening
      .replace(withoutEnteringRe, ' ')
      .replace(negatedPlaceRe, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (!openingSlice) return visualBeat;

    const SETTING_SPECS = [
      {
        key: 'civic_archive',
        display: 'MARDEN CIVIC ARCHIVE',
        proseRe: /\b(?:marden\s+)?(?:civic\s+archive|records\s+annex|records\s+office|archive\s+vault|microfilm\s+room|plat\s+room|survey\s+drawer|municipal\s+archive)\b/i,
        captionRe: /\b(?:marden\s+)?(?:civic\s+archive|records\s+annex|records\s+office|archive(?:\s+vault)?)\b/i,
      },
      {
        key: 'tullys_bar',
        display: "TULLY'S BAR",
        proseRe: /\b(?:inside\s+tully(?:'s|\u2019s)?|tully(?:'s|\u2019s)?\s+(?:bar|cellar|hatch)|cellar\s+hatch|barstool\s+at\s+tully|downstairs\s+at\s+tully|behind\s+the\s+bar\s+at\s+tully|tully\s+poured|tully\s+wiped)\b/i,
        captionRe: /\b(?:tully(?:'s|\u2019s)?(?:\s+bar|\s+cellar)?|cellar\s+hatch)\b/i,
      },
      {
        key: 'office',
        display: "RAY'S OFFICE",
        proseRe: /\b(?:inside\s+ray(?:'s|\u2019s)?\s+office|at\s+his\s+scarred\s+desk|desk\s+lamp\s+in\s+his\s+office|sat\s+in\s+his\s+office|back\s+in\s+his\s+office|his\s+third-floor\s+office)\b/i,
        captionRe: /\b(?:ray(?:'s|\u2019s)?\s+office|coyle(?:'s|\u2019s)?\s+office|third-floor\s+office|office\s+above\s+tully(?:'s|\u2019s)?(?:\s+bar)?)\b/i,
      },
      {
        key: 'underbridge_market',
        display: 'UNDERBRIDGE MARKET',
        proseRe: /\b(?:underbridge\s+market|beneath\s+the\s+elevated\s+tracks|stalls\s+under\s+the\s+tracks|night\s+market\s+under\s+the\s+viaduct)\b/i,
        captionRe: /\bunderbridge(?:\s+market)?\b/i,
      },
      {
        key: 'perrin_penthouse',
        display: "PERRIN'S PENTHOUSE",
        proseRe: /\b(?:perrin(?:'s|\u2019s)?\s+penthouse|margot(?:'s|\u2019s)?\s+penthouse|harbor\s+penthouse|glass-and-steel\s+penthouse|twelfth-floor\s+suite)\b/i,
        captionRe: /\b(?:perrin(?:'s|\u2019s)?\s+)?penthouse\b/i,
      },
      {
        key: 'fulton_exchange',
        display: 'FULTON EXCHANGE',
        proseRe: /\b(?:at\s+fulton\s+exchange|inside\s+fulton\s+exchange|outside\s+fulton\s+exchange|beneath\s+fulton\s+exchange|behind\s+fulton\s+exchange|steps\s+of\s+fulton\s+exchange|cellar\s+stairs\s+of\s+fulton\s+exchange|padlocked\s+doors\s+of\s+fulton\s+exchange|front\s+of\s+fulton\s+exchange|arrived\s+at\s+fulton\s+exchange|reached\s+fulton\s+exchange|entered\s+fulton\s+exchange|fulton\s+exchange(?:'s|\u2019s)?\s+(?:doors?|lobby|steps|stairs|cellar|stoop|alley|lot|gate|windows?|brick|limestone|archway|threshold))\b/i,
        captionRe: /\bfulton(?:\s+exchange)?\b/i,
      },
    ];

    const caption = String(visualBeat.caption || '').trim();
    const captionWithoutRelative = caption.replace(
      new RegExp(`\\b(?:above|past|near|outside|across\\s+from|below|leaving)\\s+${placeNames}`, 'gi'),
      ' ',
    );
    const captionMatchedSpec = SETTING_SPECS.find((s) => s.captionRe.test(captionWithoutRelative)) || null;
    const captionIsExteriorStreet = /\b(?:street|alley|stoop|gate|curb|dock|pier|lot|rain)\b/i.test(captionWithoutRelative);

    // If paragraph 1 places Ray on a named exterior street (e.g. Callow Street) without entering
    // Civic Archive, never leave a stale MARDEN CIVIC ARCHIVE caption attached to the scene.
    const namedStreetMatch = openingSlice.match(/\b((?:Callow|Tanner|Acheron|Grafton|Cutler|Pell|Corliss|Mercer|Harbor|Canal|Foundry|Station)\s+(?:Street|Avenue|Row|Lane|Road|Way|Wharf))\b/);
    const explicitArchiveEntry = /\b(?:entered|stepped\s+into|inside|reading\s+room\s+of|basement\s+of)\s+(?:the\s+)?(?:marden\s+)?(?:civic\s+archive|records\s+annex|records\s+office)\b/i.test(openingSlice);
    if (
      namedStreetMatch
      && !explicitArchiveEntry
      && (visualBeat.locationKey === 'civic_archive' || captionMatchedSpec?.key === 'civic_archive')
    ) {
      const streetUpper = namedStreetMatch[1].toUpperCase();
      const tsPrefixMatch = caption.match(/^(\d{1,2}:\d{2}\s*(?:AM|PM)\s*,\s*)/i);
      const nextCaption = captionMatchedSpec
        ? (tsPrefixMatch ? `${tsPrefixMatch[1]}${streetUpper}` : caption.replace(captionMatchedSpec.captionRe, streetUpper))
        : caption;
      return {
        ...visualBeat,
        locationKey: 'threshold_rain',
        caption: nextCaption,
      };
    }

    const matchedProseSpecs = SETTING_SPECS.filter((s) => s.proseRe.test(openingSlice));
    if (matchedProseSpecs.length !== 1) return visualBeat;

    const actualSetting = matchedProseSpecs[0];

    // Never let RAY'S OFFICE or MARDEN CIVIC ARCHIVE overwrite an explicit street/cellar/bar/Fulton caption
    // unless the opening prose explicitly states Ray stepped inside that room.
    if (
      (actualSetting.key === 'office' || actualSetting.key === 'civic_archive')
      && (captionIsExteriorStreet || (captionMatchedSpec && captionMatchedSpec.key !== actualSetting.key && captionMatchedSpec.key !== 'civic_archive' && captionMatchedSpec.key !== 'office'))
    ) {
      const explicitEntry = actualSetting.key === 'office'
        ? /\b(?:entered|stepped\s+into|back\s+inside|at\s+his\s+scarred\s+desk\s+in)\s+(?:ray(?:'s|\u2019s)?\s+|his\s+)?(?:third-floor\s+)?office\b/i.test(openingSlice)
        : /\b(?:entered|stepped\s+into|inside|reading\s+room\s+of|basement\s+of)\s+(?:the\s+)?(?:marden\s+)?(?:civic\s+archive|records\s+annex|records\s+office)\b/i.test(openingSlice);
      if (!explicitEntry) {
        return captionMatchedSpec && visualBeat.locationKey !== captionMatchedSpec.key
          ? { ...visualBeat, locationKey: captionMatchedSpec.key }
          : visualBeat;
      }
    }

    // Never rebrand cellar stairs, cellar hatch, stoop, alley, empty lot, or iron gate threshold scenes
    // as MARDEN CIVIC ARCHIVE unless the opening explicitly states Ray entered the archive.
    if (
      actualSetting.key === 'civic_archive'
      && /\b(?:cellar\s+stairs|cellar\s+hatch|front\s+stoop|back\s+alley|empty\s+lot|iron\s+gate|rain-slick|threshold|barstool)\b/i.test(openingSlice)
      && !/\b(?:entered|stepped\s+into|inside|reading\s+room\s+of|basement\s+of)\s+(?:the\s+)?(?:marden\s+)?(?:civic\s+archive|records\s+annex|records\s+office)\b/i.test(openingSlice)
    ) {
      return visualBeat;
    }

    const locationMismatched = visualBeat.locationKey && visualBeat.locationKey !== actualSetting.key;
    const captionMismatched = captionMatchedSpec && captionMatchedSpec.key !== actualSetting.key;

    if (!locationMismatched && !captionMismatched) return visualBeat;

    let nextCaption = caption;
    if (captionMismatched && captionMatchedSpec) {
      const tsPrefixMatch = caption.match(/^(\d{1,2}:\d{2}\s*(?:AM|PM)\s*,\s*)/i);
      if (tsPrefixMatch) {
        nextCaption = `${tsPrefixMatch[1]}${actualSetting.display}`;
      } else {
        nextCaption = caption.replace(captionMatchedSpec.captionRe, actualSetting.display);
      }
    }

    return {
      ...visualBeat,
      locationKey: actualSetting.key,
      caption: nextCaption,
    };
  }

  /**
   * Enforce strictly monotonic forward clock timestamps (H:MM AM/PM) across
   * Scene 1 (opening) -> Scene 2 (firstChoice options) -> Scene 3 (secondChoices endings).
   * Any backward or identical timestamp (e.g. 5:54 PM -> 6:14 PM -> 6:02 PM, or
   * 12:28 AM -> 11:42 PM) is advanced cleanly by +14 minutes from the preceding scene.
   */
  _enforceMonotonicTimestamps(branchingNarrative, previousSceneTimestamp = null) {
    if (!branchingNarrative || typeof branchingNarrative !== 'object') return branchingNarrative;

    const TIME_RE = /\b(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)\b/i;

    const parseClockMinutes = (str) => {
      if (typeof str !== 'string' || !str) return null;
      const m = str.match(TIME_RE);
      if (!m) return null;
      const h12 = parseInt(m[1], 10);
      const mins = parseInt(m[2], 10);
      const period = m[3].toUpperCase();
      const h24 = (h12 % 12) + (period === 'PM' ? 12 : 0);
      return { totalMinutes: h24 * 60 + mins, raw: m[0] };
    };

    const formatClockMinutes = (totalMinutes) => {
      const mDay = ((totalMinutes % 1440) + 1440) % 1440;
      const h24 = Math.floor(mDay / 60);
      const mins = mDay % 60;
      const period = h24 >= 12 ? 'PM' : 'AM';
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
    };

    const extractSegmentTime = (seg) => {
      const fromCaption = parseClockMinutes(seg?.visualBeat?.caption);
      if (fromCaption) return fromCaption;
      const body = typeof seg?.text === 'string' ? seg.text : typeof seg?.response === 'string' ? seg.response : '';
      return parseClockMinutes(body.slice(0, 180));
    };

    const advanceIfBackward = (seg, prevMinutes, stepMins = 10) => {
      if (!seg || typeof seg !== 'object' || prevMinutes == null) {
        return { segment: seg, minutes: extractSegmentTime(seg)?.totalMinutes ?? prevMinutes };
      }
      const parsed = extractSegmentTime(seg);
      if (!parsed) {
        return { segment: seg, minutes: prevMinutes };
      }
      const forwardDelta = (parsed.totalMinutes - prevMinutes + 1440) % 1440;
      // Backward drift (> 12h modulo 24h) or zero delta: advance cleanly by stepMins (+8 to +12 min).
      if (forwardDelta === 0 || forwardDelta > 720) {
        const fixedMinutes = (prevMinutes + stepMins) % 1440;
        const fixedLabel = formatClockMinutes(fixedMinutes);
        const nextSeg = { ...seg };
        if (nextSeg.visualBeat && typeof nextSeg.visualBeat.caption === 'string' && TIME_RE.test(nextSeg.visualBeat.caption)) {
          nextSeg.visualBeat = {
            ...nextSeg.visualBeat,
            caption: nextSeg.visualBeat.caption.replace(TIME_RE, fixedLabel),
          };
        }
        const bodyKey = typeof nextSeg.text === 'string' ? 'text' : typeof nextSeg.response === 'string' ? 'response' : null;
        if (bodyKey) {
          const head = nextSeg[bodyKey].slice(0, 180);
          if (head.includes(parsed.raw)) {
            nextSeg[bodyKey] = head.replace(parsed.raw, fixedLabel) + nextSeg[bodyKey].slice(180);
          }
        }
        return { segment: nextSeg, minutes: fixedMinutes };
      }
      return { segment: seg, minutes: parsed.totalMinutes };
    };

    const prevChapterMinutes = parseClockMinutes(previousSceneTimestamp)?.totalMinutes ?? null;
    const openingRes = advanceIfBackward(branchingNarrative.opening, prevChapterMinutes, 10);
    const nextOpening = openingRes.segment;
    const openingMinutes = openingRes.minutes;
    const firstChoiceMinutes = new Map();

    const firstOptions = Array.isArray(branchingNarrative.firstChoice?.options)
      ? branchingNarrative.firstChoice.options.map((opt) => {
        const { segment, minutes } = advanceIfBackward(opt, openingMinutes, 14);
        if (segment?.key) {
          firstChoiceMinutes.set(String(segment.key).toUpperCase(), minutes);
        }
        return segment;
      })
      : branchingNarrative.firstChoice?.options;

    const secondChoices = Array.isArray(branchingNarrative.secondChoices)
      ? branchingNarrative.secondChoices.map((sc) => {
        const parentKey = String(sc?.afterChoice || '').toUpperCase();
        const anchorMinutes = firstChoiceMinutes.has(parentKey)
          ? firstChoiceMinutes.get(parentKey)
          : openingMinutes;
        const options = Array.isArray(sc?.options)
          ? sc.options.map((opt) => advanceIfBackward(opt, anchorMinutes, 14).segment)
          : sc?.options;
        return { ...sc, options };
      })
      : branchingNarrative.secondChoices;

    return {
      ...branchingNarrative,
      ...(nextOpening !== undefined ? { opening: nextOpening } : {}),
      ...(branchingNarrative.firstChoice
        ? { firstChoice: { ...branchingNarrative.firstChoice, options: firstOptions } }
        : {}),
      ...(Array.isArray(secondChoices) ? { secondChoices } : {}),
    };
  }

  /**
   * Deterministic runaway-length prose trimmer keeping generated Part B/C segments brisk
   * (<= 6,400px total across 3 scenes) while NEVER trimming a sentence that holds any
   * tappable `details[].phrase` string.
   */
  _trimRunawaySegment(text, details = [], maxWords = 88) {
    if (typeof text !== 'string' || !text.trim()) return text;
    const words = text.trim().split(/\s+/);
    if (words.length <= maxWords) return text;

    const phrases = (Array.isArray(details) ? details : [])
      .map((d) => String(d?.phrase || '').trim().toLowerCase())
      .filter((p) => p.length >= 2);
    const hasRequiredPhrase = (chunk) => {
      const str = String(chunk || '');
      if (/"[^"]{3,}"/.test(str)) return true;
      const low = str.toLowerCase();
      return phrases.some((p) => {
        if (low.includes(p)) return true;
        // Also protect sentences holding 2+ significant words of a choice label
        const wordsP = p.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
        if (wordsP.length >= 2) {
          let hits = 0;
          wordsP.forEach((w) => { if (low.includes(w)) hits += 1; });
          if (hits >= 2) return true;
        }
        return false;
      });
    };

    // Trim excess non-clue middle sentences while preserving Paragraph 1 and the final beat sentence
    const trimParagraphPreservingEnds = (para, budgetWords) => {
      const sentences = para.match(/[^.!?]+[.!?]+(?:"|”)?/g) || [para];
      if (sentences.length <= 2) return para;
      const kept = [...sentences];
      for (let i = kept.length - 2; i >= 1; i -= 1) {
        if (kept.join(' ').split(/\s+/).length <= budgetWords) break;
        if (!hasRequiredPhrase(kept[i])) {
          kept.splice(i, 1);
        }
      }
      return kept.join(' ').trim();
    };

    const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    if (paragraphs.length > 2) {
      const kept = [...paragraphs];
      for (let i = kept.length - 2; i >= 1; i -= 1) {
        if (kept.join('\n\n').split(/\s+/).length <= maxWords) break;
        if (!hasRequiredPhrase(kept[i])) {
          kept.splice(i, 1);
        }
      }
      if (kept.join('\n\n').split(/\s+/).length > maxWords) {
        const lastIdx = kept.length - 1;
        const otherWords = kept.slice(0, lastIdx).join('\n\n').split(/\s+/).length;
        kept[lastIdx] = trimParagraphPreservingEnds(kept[lastIdx], Math.max(20, maxWords - otherWords));
      }
      return kept.join('\n\n');
    }

    const lastIdx = paragraphs.length - 1;
    const otherWords = lastIdx > 0 ? paragraphs.slice(0, lastIdx).join('\n\n').split(/\s+/).length : 0;
    paragraphs[lastIdx] = trimParagraphPreservingEnds(paragraphs[lastIdx], Math.max(20, maxWords - otherWords));
    return paragraphs.join('\n\n');
  }

  /**
   * Reject/rewrite near-duplicate generated chapter titles sharing >= 50% content words
   * with any prior subchapter title (e.g., "Below the Boards" after "Beneath the Boards").
   */
  _dedupeNearDuplicateTitle(title, forbiddenTitles = [], caseNumber = '') {
    const clean = String(title || '').trim();
    if (!clean) return clean;
    const STOP = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'by', 'for', 'from', 'and', 'or', 'under', 'beneath', 'below', 'above', 'over', 'into', 'past']);
    const tokens = (s) => new Set(
      String(s || '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !STOP.has(w)),
    );
    const cur = tokens(clean);
    if (cur.size === 0) return clean;

    const forbidden = (Array.isArray(forbiddenTitles) ? forbiddenTitles : []).filter(Boolean);
    const collides = (candidate) => {
      const ct = tokens(candidate);
      if (!ct.size) return false;
      return forbidden.some((prev) => {
        if (String(prev).trim().toLowerCase() === String(candidate).trim().toLowerCase()) return true;
        const pt = tokens(prev);
        if (!pt.size) return false;
        let overlap = 0;
        ct.forEach((w) => { if (pt.has(w)) overlap += 1; });
        return overlap / Math.min(ct.size, pt.size) >= 0.5;
      });
    };

    if (!collides(clean)) return clean;

    const FALLBACK_TITLES = [
      'The Unfiled Margin',
      'Salt on the Ledger',
      'The Quiet Countermark',
      'Ink Before Midnight',
      'The Second Postmark',
      'The Dry Masonry',
      'A Name Off the Roll',
      'The Missing Plat',
    ];
    let hash = 0;
    const seed = `${clean}::${caseNumber}`;
    for (let i = 0; i < seed.length; i += 1) hash = ((hash * 31) + seed.charCodeAt(i)) >>> 0;
    for (let offset = 0; offset < FALLBACK_TITLES.length; offset += 1) {
      const candidate = FALLBACK_TITLES[(hash + offset) % FALLBACK_TITLES.length];
      if (!collides(candidate)) return candidate;
    }
    return clean;
  }

  /**
   * Replace generic recycled Part C choice insight subtitles ("CLUE INSIGHT") with
   * a concrete action-tied insight derived from the option's label/approach.
   */
  _sanitizeChoiceInsight(opt) {
    if (!opt || typeof opt !== 'object') return opt;
    const rawFocus = String(opt.focus || opt.insight || '').trim();
    const isGeneric = !rawFocus || /^(?:clue\s+insight|investigate\s+further|follow\s+the\s+lead)$/i.test(rawFocus);
    if (!isGeneric) return opt;
    const label = String(opt.label || '').trim().replace(/[.?!]+$/, '');
    if (!label) return opt;
    const clipped = label.length > 56 ? `${label.slice(0, 53).trim()}...` : label;
    const nextInsight = `Press this angle: ${clipped.charAt(0).toLowerCase()}${clipped.slice(1)}.`;
    return {
      ...opt,
      ...(opt.focus !== undefined ? { focus: nextInsight } : {}),
      ...(opt.insight !== undefined ? { insight: nextInsight } : {}),
    };
  }

  /**
   * Return canonical name misspellings based on story bible facts.
   */
  _getCanonicalNameMisspellings() {
    const misspellings = [];
    const protagonistName = ABSOLUTE_FACTS?.protagonist?.fullName || '';
    const antagonistName = ABSOLUTE_FACTS?.antagonist?.trueName || '';
    const protagonistLast = protagonistName.trim().split(/\s+/).slice(-1)[0];
    const antagonistLast = antagonistName.trim().split(/\s+/).slice(-1)[0];
    const cityName = String(ABSOLUTE_FACTS?.setting?.city || '').trim();

    const add = (correct, wrong) => {
      if (!correct || !Array.isArray(wrong) || wrong.length === 0) return;
      misspellings.push({ correct, wrong });
    };

    // Only include known variants for canonical characters to avoid drift.
    if (protagonistLast && /^coyle$/i.test(protagonistLast)) {
      add(protagonistLast, ['coyel', 'coile', 'koyle']);
    } else if (protagonistLast && /^halloway$/i.test(protagonistLast)) {
      add(protagonistLast, ['hallaway', 'holloway', 'haloway', 'hallo way']);
    }
    if (antagonistLast && /^perrin$/i.test(antagonistLast)) {
      add(antagonistLast, ['perin', 'perren', 'perrinne']);
    } else if (antagonistLast && /^blackwell$/i.test(antagonistLast)) {
      add(antagonistLast, ['blackwood', 'blackwel', 'black well']);
    }
    if (cityName && /^marden$/i.test(cityName)) {
      add(cityName, ['mardin', 'mardden']);
    }

    return misspellings;
  }

  /**
   * Fix common typos locally without calling the LLM.
   * Applies across both canonical narrative AND every branchingNarrative segment.
   */
  _fixTyposLocally(content) {
    if (!content || (!content.narrative && !content.branchingNarrative)) return content;

    let fixCount = 0;

    const typoFixes = [];
    const nameMisspellings = this._getCanonicalNameMisspellings();
    for (const entry of nameMisspellings) {
      for (const misspelling of entry.wrong) {
        const trimmed = String(misspelling || '').trim();
        if (!trimmed) continue;
        const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const patternStr = escaped.replace(/\s+/g, '\\s+');
        typoFixes.push({
          pattern: new RegExp(`\\b${patternStr}\\b`, 'gi'),
          replacement: entry.correct,
        });
      }
    }

    const cityName = String(ABSOLUTE_FACTS?.setting?.city || '').trim();
    const cityLower = cityName.toLowerCase();
    if (cityLower === 'marden') {
      typoFixes.push({ pattern: /\bmardin's\b/gi, replacement: `${cityName}'s` });
      typoFixes.push({ pattern: /\bmardden's\b/gi, replacement: `${cityName}'s` });
    } else if (cityLower === 'ashport') {
      const cityPossessive = cityName.endsWith('s') ? `${cityName}'` : `${cityName}'s`;
      typoFixes.push({ pattern: /\bashport's\b/gi, replacement: cityPossessive });
      typoFixes.push({ pattern: /\bash port\b/gi, replacement: cityName });
    }

    // Enforce US English noir spelling locally without burning an LLM repair pass.
    const preserveCase = (match, usWord) => {
      if (match === match.toUpperCase()) return usWord.toUpperCase();
      if (match[0] === match[0].toUpperCase()) {
        return usWord[0].toUpperCase() + usWord.slice(1);
      }
      return usWord;
    };
    const usSpellingFixes = [
      { pattern: /\btyres\b/gi, usWord: 'tires' },
      { pattern: /\btyre\b/gi, usWord: 'tire' },
      { pattern: /\bcolours\b/gi, usWord: 'colors' },
      { pattern: /\bcolour\b/gi, usWord: 'color' },
      { pattern: /\bcoloured\b/gi, usWord: 'colored' },
      { pattern: /\bgrey\b/gi, usWord: 'gray' },
      { pattern: /\bgreys\b/gi, usWord: 'grays' },
      { pattern: /\bgreyish\b/gi, usWord: 'grayish' },
    ];

    const applyFixes = (text) => {
      if (typeof text !== 'string' || !text) return text;
      let updated = text;
      for (const { pattern, replacement } of typoFixes) {
        const before = updated;
        updated = updated.replace(pattern, replacement);
        if (before !== updated) {
          fixCount++;
        }
      }
      for (const { pattern, usWord } of usSpellingFixes) {
        const before = updated;
        updated = updated.replace(pattern, (m) => preserveCase(m, usWord));
        if (before !== updated) {
          fixCount++;
        }
      }
      return updated;
    };

    const fixDetails = (details) => (Array.isArray(details)
      ? details.map((d) => (d && typeof d.phrase === 'string'
        ? { ...d, phrase: applyFixes(d.phrase), ...(typeof d.note === 'string' ? { note: applyFixes(d.note) } : {}) }
        : d))
      : details);

    const narrative = typeof content.narrative === 'string' ? applyFixes(content.narrative) : content.narrative;
    let branchingNarrative = content.branchingNarrative;
    if (branchingNarrative && typeof branchingNarrative === 'object') {
      branchingNarrative = {
        ...branchingNarrative,
        ...(branchingNarrative.opening
          ? {
            opening: {
              ...branchingNarrative.opening,
              text: applyFixes(branchingNarrative.opening.text),
              ...(Array.isArray(branchingNarrative.opening.details)
                ? { details: fixDetails(branchingNarrative.opening.details) }
                : {}),
            },
          }
          : {}),
        ...(branchingNarrative.firstChoice
          ? {
            firstChoice: {
              ...branchingNarrative.firstChoice,
              options: (branchingNarrative.firstChoice.options || []).map((opt) => (
                opt
                  ? {
                    ...opt,
                    ...(typeof opt.response === 'string' ? { response: applyFixes(opt.response) } : {}),
                    ...(Array.isArray(opt.details) ? { details: fixDetails(opt.details) } : {}),
                  }
                  : opt
              )),
            },
          }
          : {}),
        ...(Array.isArray(branchingNarrative.secondChoices)
          ? {
            secondChoices: branchingNarrative.secondChoices.map((sc) => ({
              ...sc,
              options: (sc?.options || []).map((opt) => (
                opt
                  ? {
                    ...opt,
                    ...(typeof opt.response === 'string' ? { response: applyFixes(opt.response) } : {}),
                    ...(Array.isArray(opt.details) ? { details: fixDetails(opt.details) } : {}),
                  }
                  : opt
              )),
            })),
          }
          : {}),
      };
    }

    const fragments = Array.isArray(content.fragments)
      ? content.fragments.map((f) => (f && typeof f === 'object'
        ? {
          ...f,
          ...(typeof f.phrase === 'string' ? { phrase: applyFixes(f.phrase) } : {}),
          ...(typeof f.detail === 'string' ? { detail: applyFixes(f.detail) } : {}),
        }
        : f))
      : content.fragments;

    if (fixCount > 0) {
      console.log(`[StoryGenerationService] Fixed ${fixCount} typos locally (no LLM call needed)`);
    }

    return {
      ...content,
      narrative,
      branchingNarrative,
      ...(Array.isArray(fragments) ? { fragments } : {}),
    };
  }

  /**
   * Validate content against established facts - COMPREHENSIVE VERSION
   * Checks for: name spelling, timeline, setting, character behavior, relationship states,
   * plot continuity, and path personality consistency across ALL branching prose.
   */
  _validateConsistency(content, context) {
    const issues = [];
    const warnings = []; // Non-blocking issues
    const canonicalNarrative = content.narrative || '';
    const allBranchingText = this._collectBranchingText(content.branchingNarrative);
    const narrativeOriginal = allBranchingText || canonicalNarrative;
    const narrative = narrativeOriginal.toLowerCase();

    // =========================================================================
    // CATEGORY 1: NAME AND SPELLING CONSISTENCY
    // These should rarely trigger now since _fixTyposLocally runs first
    // =========================================================================
    const nameChecks = this._getCanonicalNameMisspellings();

    nameChecks.forEach(({ wrong, correct }) => {
      wrong.forEach(misspelling => {
        const trimmedMisspelling = misspelling.trim();
        const escapedMisspelling = trimmedMisspelling.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const patternStr = escapedMisspelling.replace(/\s+/g, '\\s+');
        const pattern = new RegExp(`\\b${patternStr}\\b`, 'i');
        if (pattern.test(narrative)) {
          issues.push(`Name misspelled: found "${trimmedMisspelling}", should be "${correct}"`);
        }
      });
    });

    // =========================================================================
    // CATEGORY 2: STORY DAY CONSISTENCY
    // =========================================================================
    // NOTE: storyDay field was removed from schema - now handled via <scene_requirements> in the system prompt.
    // Only Ray Coyle and Margot Perrin are canonical; supporting characters are generated freely.

    // Check for relative time references that could cause drift
    const relativeTimePatterns = [
      { pattern: /(?:nearly|almost|about|roughly)\s+(?:a\s+)?decade/i, issue: 'Avoid vague time references like "nearly a decade" - use exact durations' },
      { pattern: /(?:many|several|countless)\s+years\s+(?:ago|since)/i, issue: 'Avoid vague "many/several years" - use exact durations from ABSOLUTE_FACTS' },
    ];

    relativeTimePatterns.forEach(({ pattern, issue }) => {
      if (pattern.test(narrativeOriginal)) {
        warnings.push(issue); // Warning, not error, for vague references
      }
    });

    // =========================================================================
    // CATEGORY 2.75: CHOICE CAUSALITY (Respect the most recent player decision)
    // =========================================================================
    if (
      context?.currentPosition?.subchapter === 1 &&
      context?.currentPosition?.chapter > 1 &&
      context?.lastDecision &&
      context?.lastDecision?.chapter === context.currentPosition.chapter - 1
    ) {
      const prefix = (canonicalNarrative || narrativeOriginal)
        .split(/\s+/)
        .slice(0, 200)
        .join(' ')
        .toLowerCase();

      const stop = new Set([
        'ray', 'coyle', 'marden', 'margot', 'perrin',
        'said', 'the', 'and', 'that', 'with', 'from', 'into', 'then', 'over', 'under',
        'were', 'was', 'had', 'have', 'this', 'there', 'their', 'they', 'them', 'what',
        'when', 'where', 'which', 'while', 'because', 'before', 'after', 'could', 'would',
        'should', 'about', 'again', 'still', 'truth', 'pattern', 'glyph', 'threshold', 'map',
        'investigation', 'city', 'street', 'streets', 'office', 'night', 'days', 'years',
        'choice', 'chose', 'decided', 'decision', 'option', 'path', 'plan',
      ]);
      const seedText = `${context.lastDecision.immediate || ''} ${context.lastDecision.chosenTitle || ''} ${context.lastDecision.chosenFocus || ''}`;
      const keywords = [...new Set(
        seedText
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(w => w.length >= 4 && !stop.has(w))
      )].slice(0, 10);

      const prefixWords = prefix.match(/\b\w+\b/g) || [];
      const hitCount = keywords.reduce((acc, k) => {
        const found = prefixWords.some(pw => {
          if (k.length < 4 || pw.length < 4) return k === pw;
          return k.startsWith(pw) || pw.startsWith(k);
        });
        return acc + (found ? 1 : 0);
      }, 0);
      if (hitCount === 0 && keywords.length > 0) {
        warnings.push(
          `[Keyword check] No literal keyword matches in first 200 words for decision "${context.lastDecision.optionKey}". Keywords checked: [${keywords.slice(0, 5).join(', ')}]. This is usually fine - LLM likely used synonyms.`
        );
      }
    }

    // =========================================================================
    // CATEGORY 3: SETTING CONSISTENCY
    // =========================================================================
    const settingViolations = [
      { pattern: /\b(?:elf|elves|dwarf|dwarves|orc|orcs|goblin|goblins)\b/i, issue: 'Forbidden Tolkien-style fantasy element detected' },
      { pattern: /\b(?:kingdom|castle|feudal|knight|sword\s+and\s+sorcery)\b/i, issue: 'Forbidden medieval-fantasy setting drift detected' },
    ];

    settingViolations.forEach(({ pattern, issue }) => {
      if (pattern.test(narrativeOriginal)) {
        issues.push(issue);
      }
    });

    // =========================================================================
    // CATEGORY 4: CHARACTER BEHAVIOR CONSISTENCY (Based on path personality)
    // =========================================================================
    if (context.pathPersonality) {
      const personality = context.pathPersonality;

      if (personality.riskTolerance === 'low') {
        const recklessBehavior = /\b(?:i|ray|coyle)\s+(?:rushed|stormed|lunged|burst|barreled)\s+(?:in|into|through|forward)\b/i;
        const chargedAction = /\b(?:i|ray|coyle)\s+charged\s+(?:in|into|through|forward|at)\b/i;

        if (recklessBehavior.test(narrativeOriginal) || chargedAction.test(narrativeOriginal)) {
          warnings.push('Methodical Ray is acting recklessly (rushed/charged/stormed). Verify this fits the scene context.');
        }

        const impulsiveActions = /\bwithout\s+(?:thinking|hesitation|a\s+second\s+thought)\b|\b(?:i|ray|coyle)\s+(?:grabbed|lunged|dove|leapt)\s+(?:at|for|toward)\b/i;
        if (impulsiveActions.test(narrativeOriginal)) {
          warnings.push('Methodical Ray is acting impulsively. Verify this fits the scene context.');
        }
      } else if (personality.riskTolerance === 'high') {
        const overlyPrudent = /\b(?:i|ray|coyle)\s+(?:hesitated\s+for\s+(?:a\s+)?long|wavered|second-guessed|held\s+back|waited\s+patiently|decided\s+to\s+wait)\b/i;
        if (overlyPrudent.test(narrativeOriginal)) {
          warnings.push('Aggressive Ray is showing cautious behavior (hesitated/wavered). Consider if this fits the scene context.');
        }

        const excessiveDeliberation = /\b(?:i|ray|coyle)\s+(?:carefully\s+considered|weighed\s+(?:my|the|his)\s+options|took\s+(?:my|his)\s+time\s+(?:to|before))\b/i;
        if (excessiveDeliberation.test(narrativeOriginal)) {
          warnings.push('Aggressive Ray is deliberating excessively. Consider if this fits the scene context.');
        }
      }
    }

    // =========================================================================
    // CATEGORY 5: PLOT CONTINUITY - Check narrative threads - STRICTLY ENFORCED
    // =========================================================================
    if (context.narrativeThreads && context.narrativeThreads.length > 0) {
      // Get critical threads that MUST be addressed (appointments and promises)
      const criticalThreads = context.narrativeThreads.filter(t =>
        t.status === 'active' &&
        (t.type === 'appointment' || t.type === 'promise' || t.type === 'threat' || t.urgency === 'critical')
      );

      if (criticalThreads.length > 0 && context.currentPosition.chapter > 2) {
        // NOTE: the thread-acknowledgment machinery that lived here has been
        // removed. It read `content.previousThreadsAddressed`, a field deleted
        // from the schemas, so the model could not emit it and the count was
        // always zero — every generation from chapter 3 onward raised a
        // guaranteed-false THREAD CONTINUITY VIOLATION, forcing validation to
        // fail and burning repair passes on a phantom. Threads are enforced by
        // the prompt's <thread_accounting_rule> and by the narrative-text checks
        // in Category 10, which read prose the model actually produces.
      }

      // Check for dangling appointments more than 2 chapters old - NOW ERROR
      const oldAppointments = context.narrativeThreads.filter(t =>
        t.status === 'active' &&
        t.type === 'appointment' &&
        t.chapter && (context.currentPosition.chapter - t.chapter) >= 2
      );

      if (oldAppointments.length > 0) {
        issues.push(`OVERDUE APPOINTMENTS: ${oldAppointments.length} appointment(s) from 2+ chapters ago still unresolved. These MUST be addressed: ${oldAppointments.slice(0, 2).map(t => t.description).join('; ')}`);
      }

      // Check for old promises - NOW ERROR after 3 chapters
      const oldPromises = context.narrativeThreads.filter(t =>
        t.status === 'active' &&
        t.type === 'promise' &&
        t.chapter && (context.currentPosition.chapter - t.chapter) >= 3
      );

      if (oldPromises.length > 0) {
        issues.push(`OVERDUE PROMISES: ${oldPromises.length} promise(s) from 3+ chapters ago still unresolved. These MUST be resolved or failed: ${oldPromises.slice(0, 2).map(t => t.description).join('; ')}`);
      }
    }

    // =========================================================================
    // CATEGORY 6: DECISION CONSEQUENCE CARRYOVER
    // =========================================================================
    // Check that narrative mentions or reflects consequences of player's choices
    if (context.playerChoices && context.playerChoices.length > 0 && context.currentPosition.subchapter === 1) {
      const lastChoice = context.playerChoices[context.playerChoices.length - 1];
      const lastChoiceChapter = this._extractChapterFromCase(lastChoice.caseNumber);

      // If this is the first subchapter after a decision, narrative should acknowledge it
      if (lastChoiceChapter === context.currentPosition.chapter - 1) {
        // Look for any indication the choice is being addressed
        const hasChoiceReference = /(?:choice|decision|chose|decided|opted|path|went with|took the)/i.test(narrativeOriginal);
        if (!hasChoiceReference) {
          warnings.push('Opening of new chapter should acknowledge/reflect the player\'s previous decision');
        }
      }
    }

    // =========================================================================
    // CATEGORY 7: FORBIDDEN WRITING PATTERNS
    // =========================================================================
    const forbiddenPatterns = [
      { pattern: /—/g, issue: 'Em dashes (—) found - use commas, periods, or semicolons instead', count: true },
      // "Not just X; it's Y" AI patterns - extremely common LLM output
      { pattern: /\bis not just\b.*\bit'?s\b/i, issue: 'Forbidden pattern: "X is not just Y, it\'s Z"' },
      { pattern: /\bwasn'?t just\b.*;\s*it was\b/i, issue: 'Forbidden AI pattern: "It wasn\'t just X; it was Y"' },
      { pattern: /\bdidn'?t just\b.*;\s*it\b/i, issue: 'Forbidden AI pattern: "It didn\'t just X; it Y"' },
      { pattern: /\bnot just\b.*\bbut\b/i, issue: 'Forbidden pattern: "not just...but" construction' },
      { pattern: /\bmore than just\b/i, issue: 'Forbidden pattern: "more than just"' },
      { pattern: /\bin a world where\b/i, issue: 'Forbidden phrase: "In a world where..."' },
      { pattern: /\blittle did (?:he|she|they|i|we) know\b/i, issue: 'Forbidden phrase: "Little did [anyone] know..."' },
      { pattern: /\bi couldn'?t help but\b/i, issue: 'Forbidden phrase: "I couldn\'t help but..."' },
      { pattern: /\bi found myself\b/i, issue: 'Forbidden phrase: "I found myself..."' },
      { pattern: /\bseemingly\b|\binterestingly\b|\bnotably\b|\bcertainly\b|\bundoubtedly\b/i, issue: 'Forbidden flowery adverbs detected' },
      { pattern: /\bundeniably\b|\bprofoundly\b|\bunmistakably\b|\binherently\b/i, issue: 'Forbidden AI-ism adverbs detected (undeniably, profoundly, unmistakably, inherently)' },
      { pattern: /\bdelve\b|\bunravel\b|\btapestry\b|\bmyriad\b/i, issue: 'Forbidden words detected (delve, unravel, tapestry, myriad)' },
      { pattern: /\bin the realm of\b|\bintricate\b|\bnuanced\b/i, issue: 'Forbidden AI-ism phrases detected (in the realm of, intricate, nuanced)' },
      { pattern: /\bpivotal\b|\bcrucial\b/i, issue: 'Overused emphasis words detected (pivotal, crucial) - consider stronger alternatives' },
      { pattern: /\ba testament to\b|\bserves as a reminder\b/i, issue: 'Forbidden cliche phrase detected' },
      // Removed: "weight of/gravity of" - these are legitimate phrases in noir fiction
      { pattern: /\bmoreover\b|\bfurthermore\b|\bin essence\b|\bconsequently\b|\badditionally\b/i, issue: 'Forbidden academic connectors detected' },
      { pattern: /\bthis moment\b|\bthis realization\b|\bthis truth\b/i, issue: 'Forbidden meta-commentary detected ("this moment/realization/truth")' },
      { pattern: /\bin that moment\b|\bat that instant\b|\bin the blink of an eye\b/i, issue: 'Forbidden time transition cliche detected' },
      { pattern: /\bit'?s (?:important|worth) (?:to note|noting)\b/i, issue: 'Forbidden meta-phrase detected ("it\'s important/worth noting")' },
    ];

    // Forbidden patterns are now WARNINGS, not errors
    // Stylistic preferences should not trigger expensive LLM retries
    forbiddenPatterns.forEach(({ pattern, issue, count }) => {
      if (count) {
        const matches = narrativeOriginal.match(pattern);
        if (matches && matches.length > 0) {
          warnings.push(`${issue} (found ${matches.length} instances)`);
        }
      } else if (pattern.test(narrativeOriginal)) {
        warnings.push(issue);
      }
    });

    // =========================================================================
    // CATEGORY 8: WORD COUNT VALIDATION (WARNINGS ONLY)
    // Expansion was causing text corruption so short narratives are now accepted
    // =========================================================================
    const wordCount = (canonicalNarrative || narrativeOriginal).split(/\s+/).filter(w => w.length > 0).length;
    const targetWords = GENERATION_CONFIG?.wordCount?.target || MIN_WORDS_PER_SUBCHAPTER;
    if (wordCount < MIN_WORDS_PER_SUBCHAPTER) {
      warnings.push(`Narrative shorter than minimum: ${wordCount} words (minimum ${MIN_WORDS_PER_SUBCHAPTER})`);
    } else if (wordCount < targetWords * 0.85) {
      warnings.push(`Narrative shorter than target: ${wordCount} words (target ${targetWords})`);
    }
    const maxWords = GENERATION_CONFIG?.wordCount?.maximum;
    if (typeof maxWords === 'number' && wordCount > maxWords) {
      warnings.push(`Narrative longer than maximum: ${wordCount} words (max ${maxWords}). Consider tightening for pacing/latency.`);
    }

    // =========================================================================
    // CATEGORY 8.1: BRANCHING NARRATIVE WORD COUNT VALIDATION (WARNINGS ONLY)
    // Each player path should meet the target word count (~1200 words, 900 floor)
    // Structure: opening + firstChoice response + secondChoice response (380-420 target each, 300 floor)
    // NOTE: These are warnings, not errors - schema instructs correct lengths, retries are wasteful
    // =========================================================================
    const bn = content.branchingNarrative;
    // Skip per-segment word-count checks for Layer-1 lazy partials: their
    // second-choice response bodies are intentionally generated on demand.
    if (bn && bn.opening && bn.firstChoice && bn.secondChoices && !isLayer1Partial(bn)) {
      const countWords = (text) => (text || '').split(/\s+/).filter(w => w.length > 0).length;
      const MIN_SEGMENT_WORDS = 85;  // Warning floor per segment (target is 95-130 words for crisp mobile noir pacing).
      const MIN_PATH_WORDS = MIN_WORDS_PER_SUBCHAPTER;  // Each complete path should meet subchapter minimum

      // Validate opening
      const openingWords = countWords(bn.opening.text);
      if (openingWords < MIN_SEGMENT_WORDS) {
        warnings.push(`Branching narrative opening too short: ${openingWords} words (minimum ${MIN_SEGMENT_WORDS})`);
      }

      // Validate first choice options (3 branches)
      const firstChoiceOptions = bn.firstChoice?.options || [];
      firstChoiceOptions.forEach((opt, idx) => {
        const optWords = countWords(opt.response);
        if (optWords < MIN_SEGMENT_WORDS) {
          warnings.push(`First choice "${opt.key || idx}" response too short: ${optWords} words (minimum ${MIN_SEGMENT_WORDS})`);
        }
      });

      // Validate second choice options (9 branches) and complete paths
      const secondChoices = bn.secondChoices || [];
      secondChoices.forEach((sc, scIdx) => {
        const parentOpt = firstChoiceOptions[scIdx];
        const parentWords = countWords(parentOpt?.response);

        (sc.options || []).forEach((opt, optIdx) => {
          const optWords = countWords(opt.response);
          if (optWords < MIN_SEGMENT_WORDS) {
            warnings.push(`Second choice "${opt.key || `${scIdx}-${optIdx}`}" response too short: ${optWords} words (minimum ${MIN_SEGMENT_WORDS})`);
          }

          // Validate complete path word count (opening + first choice + second choice)
          const pathWords = openingWords + parentWords + optWords;
          if (pathWords < MIN_PATH_WORDS) {
            const pathKey = opt.key || `${scIdx + 1}${String.fromCharCode(65 + optIdx)}`;
            warnings.push(`Path "${pathKey}" total too short: ${pathWords} words (minimum ${MIN_PATH_WORDS})`);
          } else if (pathWords < targetWords * 0.85) {
            const pathKey = opt.key || `${scIdx + 1}${String.fromCharCode(65 + optIdx)}`;
            warnings.push(`Path "${pathKey}" below target: ${pathWords} words (target ${targetWords})`);
          }
        });
      });

      // Summary stats for logging
      const totalBranchingWords = openingWords +
        firstChoiceOptions.reduce((sum, opt) => sum + countWords(opt.response), 0) +
        secondChoices.reduce((sum, sc) => sum + (sc.options || []).reduce((s, opt) => s + countWords(opt.response), 0), 0);

      if (totalBranchingWords < 3500) {
        warnings.push(`Total branching narrative content is thin: ${totalBranchingWords} words (expected ~4000+ for full coverage)`);
      }
    } else if (content.branchingNarrative && !isLayer1Partial(content.branchingNarrative)) {
      // branchingNarrative exists but is malformed (a Layer-1 lazy partial is
      // intentionally missing second-choice response bodies, so don't flag it).
      warnings.push('Branching narrative structure incomplete: missing opening, firstChoice, or secondChoices');
    }

    // =========================================================================
    // CATEGORY 8.5: STRUCTURED FIELDS QUALITY (Bridge/Previously/Summary/Puzzle words)
    // =========================================================================
    // Bridge: hook sentence should be short.
    if (typeof content.bridgeText === 'string') {
      const bridgeWords = content.bridgeText.split(/\s+/).filter(Boolean).length;
      if (bridgeWords > 18) warnings.push(`Bridge text is long (${bridgeWords} words). Aim for <= 15 words for a punchy hook.`);
    }

    // Previously: 1-2 sentences, <= 40 words.
    if (typeof content.previously === 'string') {
      const prevWords = content.previously.split(/\s+/).filter(Boolean).length;
      if (prevWords > 60) {
        warnings.push(`"previously" is too long (${prevWords} words). Must be 1-2 sentences and <= 40 words.`);
      } else if (prevWords > 40) {
        warnings.push(`"previously" exceeds 40-word target (${prevWords}). Consider tightening.`);
      }
    }

    // NOTE: chapterSummary validation removed - field no longer in schema
    // NOTE: puzzleCandidates validation removed - user preference

    // =========================================================================
    // CATEGORY 9: PERSPECTIVE/TENSE CONSISTENCY
    // =========================================================================
    // This game is THIRD-PERSON LIMITED (close on Jack), past tense.
    // Reject first-person narration pronouns to prevent POV drift,
    // but allow first-person INSIDE dialogue.
    const containsPronounOutsideQuotes = (text, pronounRegex) => {
      if (!text) return false;
      let quoteType = null; // null = not in quote, 'single' or 'double'
      let buf = '';
      const flush = () => {
        if (!buf) return false;
        const hit = pronounRegex.test(buf);
        buf = '';
        return hit;
      };

      // Handle all common quote types, tracking single vs double separately
      // to prevent apostrophes from closing double-quoted dialogue
      // - ASCII double quote: "
      // - Left/right curly double quotes: " " (U+201C, U+201D)
      // - ASCII single quote: ' (mostly apostrophes; legacy dialogue in old content)
      // - Left curly single quote: ' (U+2018) - legacy dialogue / stylized punctuation
      // - Right curly single quote: ' (U+2019) - dialogue AND apostrophes
      // NOTE: We detect apostrophes vs dialogue for robustness.
      const isOpeningDouble = (ch) => ch === '"' || ch === '\u201C';
      const isClosingDouble = (ch) => ch === '"' || ch === '\u201D';
      const isOpeningSingle = (ch) => ch === "'" || ch === '\u2018'; // ASCII or curly quote
      const isClosingSingle = (ch) => ch === "'" || ch === '\u2019'; // ASCII or curly quote

      for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        // Handle double quotes
        if (quoteType === null && isOpeningDouble(ch)) {
          if (flush()) return true;
          quoteType = 'double';
          continue;
        }
        if (quoteType === 'double' && isClosingDouble(ch)) {
          buf = '';
          quoteType = null;
          continue;
        }

        // Handle single quotes (detect apostrophes vs dialogue)
        if (quoteType === null && isOpeningSingle(ch)) {
          // Check if this looks like an apostrophe (letter on both sides) vs dialogue opening
          const nextChar = i + 1 < text.length ? text[i + 1] : '';
          const prevChar = i > 0 ? text[i - 1] : '';
          const isLikelyApostrophe = /[a-z]/i.test(prevChar) && /[a-z]/i.test(nextChar);

          if (!isLikelyApostrophe) {
            if (flush()) return true;
            quoteType = 'single';
            continue;
          }
        }
        if (quoteType === 'single' && isClosingSingle(ch)) {
          // Check if this closes dialogue (preceded by letter/punctuation, followed by space/punctuation)
          const prevChar = i > 0 ? text[i - 1] : '';
          const nextChar = i + 1 < text.length ? text[i + 1] : '';
          const isLikelyApostrophe = /[a-z]/i.test(prevChar) && /[a-z]/i.test(nextChar);

          if (!isLikelyApostrophe) {
            buf = '';
            quoteType = null;
            continue;
          }
        }

        // Only accumulate narration segments (outside quotes)
        if (quoteType === null) {
          buf += ch;
        }
      }
      return flush();
    };

    const firstPersonPronouns = /\b(?:i|me|my|mine|we|us|our|ours)\b/i;
    if (containsPronounOutsideQuotes(narrativeOriginal, firstPersonPronouns)) {
      issues.push('POV VIOLATION: First-person pronouns detected in narration. Narrative must be third-person limited past tense (dialogue may be first-person).');
    }

    // Discourage second-person narration as well (outside dialogue).
    const secondPersonPronouns = /\b(?:you|your|yours|yourself)\b/i;
    if (containsPronounOutsideQuotes(narrativeOriginal, secondPersonPronouns)) {
      warnings.push('Possible second-person phrasing detected in narration ("you/your"). Narrative should remain third-person limited.');
    }

    // =========================================================================
    // CATEGORY 10: NARRATIVE THREAD RESOLUTION ENFORCEMENT
    // =========================================================================
    // Verify that critical threads from previous chapters are addressed
    // Now uses urgency field for prioritization
    if (context.narrativeThreads && context.narrativeThreads.length > 0) {
      // Filter for threads that need resolution: critical urgency OR critical types with active status
      const criticalThreadTypes = ['appointment', 'promise', 'threat'];
      const threadsToCheck = context.narrativeThreads.filter(t => {
        if (t.status !== 'active') return false;
        // Critical urgency threads must always be addressed
        if (t.urgency === 'critical') return true;
        // Critical types should also be addressed
        if (criticalThreadTypes.includes(t.type)) return true;
        return false;
      });

      for (const thread of threadsToCheck) {
        // Check if this thread was addressed in the generated content
        const threadDescription = (thread.description || thread.excerpt || '').toLowerCase();
        const threadKeywords = threadDescription.split(/\s+/).filter(w => w.length > 4).slice(0, 5);

        // Helper: prefix matching to allow word variations (promise/promised, meet/meeting)
        // but prevent false matches (case/showcase, rain/train)
        const wordMatchesInText = (keyword, text) => {
          // Find all words in text and check if any is a prefix match with keyword
          const words = text.match(/\b\w+\b/g) || [];
          return words.some(w => {
            if (keyword.length < 4 || w.length < 4) return keyword === w;
            return keyword.startsWith(w) || w.startsWith(keyword);
          });
        };

        // Whether the thread shows up in the prose the model actually wrote.
        // (The old self-report check read a schema field that no longer exists.)
        const narrativeLower = narrative.toLowerCase();
        const mentionedInNarrative = threadKeywords.some(kw => wordMatchesInText(kw, narrativeLower));

        if (!mentionedInNarrative) {
          const threadChapter = thread.chapter || 0;
          const currentChapter = context.currentPosition?.chapter || 12;
          const chapterDistance = currentChapter - threadChapter;

          // Check if thread has explicit dueChapter and we've passed it
          const isOverdue = thread.dueChapter && currentChapter > thread.dueChapter;

          // Critical urgency threads are always issues if not addressed
          if (thread.urgency === 'critical' || isOverdue) {
            const deadlineInfo = thread.dueChapter
              ? `dueChapter: ${thread.dueChapter}, current: ${currentChapter}`
              : (thread.deadline || 'immediate');
            issues.push(`CRITICAL ${thread.type} thread not addressed: "${threadDescription.slice(0, 60)}..." (${deadlineInfo})`);
          } else if (chapterDistance <= 2) {
            // Recent threads of critical types are also issues
            issues.push(`Critical ${thread.type} thread not addressed: "${threadDescription.slice(0, 60)}..."`);
          } else {
            // Older threads become warnings
            warnings.push(`Older ${thread.type} thread may need resolution: "${threadDescription.slice(0, 40)}..."`);
          }
        }
      }

      // Also check for normal urgency threads that are getting stale (3+ chapters old)
      const staleNormalThreads = context.narrativeThreads.filter(t =>
        t.status === 'active' &&
        t.urgency === 'normal' &&
        (context.currentPosition?.chapter || 12) - (t.chapter || 0) >= 3
      );

      for (const thread of staleNormalThreads) {
        const threadDescription = (thread.description || thread.excerpt || '').toLowerCase();
        warnings.push(`Normal-urgency thread becoming stale (3+ chapters): "${threadDescription.slice(0, 50)}..."`);
      }
    }

    // =========================================================================
    // CATEGORY 11: PATH PERSONALITY BEHAVIOR CONSISTENCY
    // =========================================================================
    // Ensure Jack's actions match the established path personality
    // Note: Category 4 handles detailed checks; this is a broader safety net
    if (context.pathPersonality) {
      const personality = context.pathPersonality;
      // NOTE: jackBehaviorDeclaration removed from schema - now in <scene_requirements>
      // Legacy validation kept for old data but won't run on new generations

      // Check for reckless behavior when player has been methodical
      if (personality.riskTolerance === 'low' || personality.narrativeStyle?.includes('cautiously')) {
        // Improved patterns: exclude standalone words that could be false positives
        const recklessPatterns = /\b(?:rushed\s+(?:in|into|forward)|stormed\s+(?:in|into|out)|burst\s+(?:in|into|through)|leapt\s+without|didn't\s+wait|threw\s+caution)\b/i;
        if (recklessPatterns.test(narrativeOriginal)) {
          warnings.push('Narrative shows reckless behavior that may conflict with methodical path personality');
        }
      }

      // Check for overly passive behavior when player has been aggressive
      if (personality.riskTolerance === 'high' || personality.narrativeStyle?.includes('decisively')) {
        const passivePatterns = /\b(?:hesitated\s+for\s+a\s+long|couldn't\s+bring\s+myself|waited\s+patiently|decided\s+to\s+observe|held\s+back\s+from)\b/i;
        if (passivePatterns.test(narrativeOriginal)) {
          warnings.push('Narrative shows passive behavior that may conflict with aggressive path personality');
        }
      }

      // NOTE: jackActionStyle field validation removed - field no longer in schema
    }

    // =========================================================================
    // CATEGORY 12: DRIFT PREVENTION (TIME LANGUAGE)
    // =========================================================================
    // Avoid vague magnitude phrasing that invites canon drift for key relationships.
    const fuzzyTimeline = [
      { pattern: /\bthree\s+decades?\b/i, warning: 'Avoid vague magnitude phrasing ("three decades"). Use exact canonical durations when referring to key relationships.' },
      { pattern: /\bdecades?\b/i, warning: 'Avoid vague magnitude phrasing ("decades"). Use exact canonical durations for key relationships.' },
      { pattern: /\b(?:years?\s+and\s+years?|for\s+years)\b/i, warning: 'Avoid vague time spans ("for years"). Use exact canonical durations when referring to key relationships.' },
    ];
    for (const { pattern, warning } of fuzzyTimeline) {
      if (pattern.test(narrativeOriginal)) warnings.push(warning);
    }

    // =========================================================================
    // CATEGORY 13: REVEAL TIMING (UNDER-MAP)
    // =========================================================================
    const currentChapter = context?.currentPosition?.chapter || 2;
    const currentSubchapter = context?.currentPosition?.subchapter || 1;
    const revealChapter = REVEAL_TIMING?.underMap?.firstUndeniable?.chapter || 1;
    const revealSubchapter = REVEAL_TIMING?.underMap?.firstUndeniable?.subchapter || DECISION_SUBCHAPTER;
    const revealLabel = REVEAL_TIMING?.underMap?.firstUndeniable?.label || `${revealChapter}${formatSubchapterLabel(revealSubchapter)}`;
    const isBeforeReveal = currentChapter < revealChapter ||
      (currentChapter === revealChapter && currentSubchapter < revealSubchapter);
    const isRevealSubchapter = currentChapter === revealChapter && currentSubchapter === revealSubchapter;

    const underMapExplicit = /\b(?:under-?map|threshold\s+(?:opened|gaped|unlatched)|the\s+city\s+rewrote\s+itself|map\s+that\s+wasn['']t\s+a\s+map)\b/i;
    // Before the reveal point, explicit Under-Map references are premature
    if (isBeforeReveal && underMapExplicit.test(narrativeOriginal)) {
      issues.push(`PREMATURE REVELATION: The Under-Map must remain plausibly deniable before the end of Chapter ${revealLabel}.`);
    }
    // In the reveal subchapter itself, only the ending should have the undeniable reveal
    if (isRevealSubchapter && underMapExplicit.test(narrativeOriginal)) {
      warnings.push(`Reveal timing note: Under-Map appears explicit in ${revealLabel}. Ensure this is at the END of the subchapter, not the beginning.`);
    }

    // Log warnings but don't block on them
    if (warnings.length > 0) {
      console.log('[ConsistencyValidator] Warnings:', warnings);
    }

    return {
      valid: issues.length === 0,
      issues,
      warnings,
    };
  }

  /**
   * Determine whether a validation issue is continuity-critical (player-facing story break)
   * and therefore must be enforced as a hard failure (fallback / regeneration), not just warned.
   *
   * PHILOSOPHY: Be VERY conservative here. Only truly story-breaking issues should cause
   * hard failures. The goal is successful generation with good-enough quality, not perfection.
   * Minor inconsistencies are acceptable - players are forgiving of small details.
   *
   * NOTE: Most issues are now treated as warnings to ensure generation succeeds.
   */
  _isContinuityCriticalIssue(issue) {
    const s = String(issue || '');
    if (!s) return false;

    // --- TIER 1: IDENTITY, POV & WORLD FACTS ---
    // Critical name misspellings that would confuse the player
    if (s.startsWith('Name misspelled:')) return true;
    // Third-person limited POV violation in narration breaks immersion across branches
    if (s.startsWith('POV VIOLATION:')) return true;

    // --- TIER 2: PLAYER AGENCY (Critical for branching narrative) ---
    if (s.includes('contradicts player choice')) return true;
    if (s.includes('ignores chosen path')) return true;

    // --- TIER 3: LOGICAL IMPOSSIBILITIES ---
    if (s.includes('character is dead') && s.includes('appears alive')) return true;
    if (s.includes('deceased character speaking')) return true;
    if (s.includes('already revealed') && s.includes('re-discovers')) return true;

    // --- TIER 4: STORY DAY & PLAYABILITY CONSISTENCY ---
    if (s.startsWith('STORY DAY MISMATCH:')) return true;
    if (s.startsWith('UNDERMAP PLAYABILITY:')) return true;

    // --- TIER 6: PREMATURE REVELATIONS ---
    if (s.startsWith('PREMATURE REVELATION:')) return true;

    return false;
  }

  // ==========================================================================
  // A+ QUALITY VALIDATORS - Advanced prose and narrative quality checks
  // ==========================================================================

  /**
   * Validate prose quality - checks for metaphor variety, sentence diversity, and atmosphere/voice
   * Returns quality score (0-100) and specific feedback
   */
  _validateProseQuality(narrative) {
    const issues = [];
    const warnings = [];
    let qualityScore = 100;

    // ========== 1. METAPHOR DETECTION ==========
    // Noir prose should have evocative metaphors, not generic descriptions
    const noirMetaphorPatterns = [
      /rain\s+(?:fell|poured|drummed|hammered|beat|washed|slicked|dripped)/i,
      /shadow[s]?\s+(?:stretched|crawled|pooled|swallowed|embraced|clung)/i,
      /neon\s+(?:bled|reflected|flickered|buzzed|hummed|painted|spilled)/i,
      /city\s+(?:breathed|slept|whispered|groaned|stretched|waited)/i,
      /silence\s+(?:hung|pressed|settled|wrapped|stretched|fell)/i,
      /guilt\s+(?:weighed|gnawed|clawed|settled|wrapped|clung)/i,
      /memory\s+(?:surfaced|lurked|haunted|clawed|whispered|echoed)/i,
      /truth\s+(?:cut|burned|stung|waited|lurked|surfaced)/i,
      /(?:voice|words?)\s+(?:cut|sliced|dripped|hung|fell|echoed)/i,
      /eyes\s+(?:burned|bored|searched|narrowed|softened|hardened)/i,
    ];

    const metaphorCount = noirMetaphorPatterns.reduce((count, pattern) => {
      return count + (narrative.match(pattern)?.length || 0);
    }, 0);

    const wordCount = narrative.split(/\s+/).length;
    const expectedMetaphors = Math.max(2, Math.floor(wordCount / 200)); // Expect 1 per 200 words, minimum 2

    if (metaphorCount < expectedMetaphors) {
      warnings.push(`Prose lacks atmospheric texture: only ${metaphorCount} evocative metaphors found (expected ${expectedMetaphors}+). Add sensory/setting grounding.`);
      qualityScore -= 10;
    }

    // ========== 2. SENSORY DETAIL CHECK ==========
    // Strong prose engages multiple senses
    const sensoryPatterns = {
      visual: /\b(?:saw|watched|looked|glanced|neon|shadow|dark|light|glow|flicker|gleam|shine)\b/gi,
      auditory: /\b(?:heard|sound|noise|whisper|echo|creak|hum|buzz|silence|quiet|jukebox|rain\s+(?:drummed|hammered|pattered))\b/gi,
      tactile: /\b(?:felt|cold|warm|wet|damp|rough|smooth|grip|touch|chill|sting|burn)\b/gi,
      olfactory: /\b(?:smell|scent|odor|stink|perfume|smoke|whiskey|rain|musk|sweat)\b/gi,
      taste: /\b(?:taste|bitter|sweet|sour|whiskey|bourbon|coffee|blood)\b/gi,
    };

    const sensoryHits = {};
    let totalSensory = 0;
    for (const [sense, pattern] of Object.entries(sensoryPatterns)) {
      const matches = narrative.match(pattern) || [];
      sensoryHits[sense] = matches.length;
      totalSensory += matches.length;
    }

    const sensesCovered = Object.values(sensoryHits).filter(v => v > 0).length;
    if (sensesCovered < 3) {
      warnings.push(`Limited sensory engagement: only ${sensesCovered}/5 senses used. Add ${['visual', 'auditory', 'tactile', 'olfactory', 'taste'].filter(s => !sensoryHits[s]).join(', ')} details.`);
      qualityScore -= 5;
    }

    // ========== 3. DIALOGUE QUALITY CHECK ==========
    // Extract dialogue and check for quality
    // Support both ASCII quotes (") and curly/smart quotes (" ")
    const dialogueMatches = narrative.match(/[""\u201C][^""\u201C\u201D]+[""\u201D]/g) || [];
    if (dialogueMatches.length > 0) {
      // Check for weak dialogue tags
      const weakTags = /(?:he|she|i)\s+(?:said|asked|replied)\s+(?:quietly|loudly|softly|quickly|slowly)/gi;
      if (weakTags.test(narrative)) {
        warnings.push('Weak dialogue tags with adverbs detected. Show emotion through action beats instead.');
        qualityScore -= 3;
      }

      // Check for talking heads (no action beats between dialogue)
      // Support both ASCII and curly quotes
      const consecutiveDialogue = narrative.match(/[""\u201C][^""\u201C\u201D]+[""\u201D]\s*\n*\s*[""\u201C][^""\u201C\u201D]+[""\u201D]\s*\n*\s*[""\u201C][^""\u201C\u201D]+[""\u201D]\s*\n*\s*[""\u201C][^""\u201C\u201D]+[""\u201D]/g);
      if (consecutiveDialogue && consecutiveDialogue.length > 0) {
        warnings.push('Dialogue passages lack action beats. Break up long exchanges with physical actions or observations.');
        qualityScore -= 5;
      }
    }

    // ========== 4. PARAGRAPH VARIETY CHECK ==========
    const paragraphs = narrative.split(/\n\n+/).filter(p => p.trim().length > 0);
    if (paragraphs.length > 0) {
      const paragraphLengths = paragraphs.map(p => p.split(/\s+/).length);
      const avgLength = paragraphLengths.reduce((a, b) => a + b, 0) / paragraphLengths.length;
      const variance = paragraphLengths.reduce((sum, len) => sum + Math.pow(len - avgLength, 2), 0) / paragraphLengths.length;

      // Low variance means monotonous paragraph structure
      if (variance < 100 && paragraphs.length > 3) {
        warnings.push(`Monotonous paragraph structure: variance ${Math.round(variance)}. Vary paragraph lengths for better pacing.`);
        qualityScore -= 5;
      }
    }

    // ========== 5. OPENING QUALITY CHECK ==========
    const firstParagraph = paragraphs[0] || '';
    const hasAtmosphericOpening = noirMetaphorPatterns.some(p => p.test(firstParagraph)) ||
                                   /\b(?:rain|shadow|night|dark|neon|city|street)\b/i.test(firstParagraph);

    if (!hasAtmosphericOpening && wordCount > 200) {
      warnings.push('Opening lacks atmospheric grounding. Start with sensory scene-setting.');
      qualityScore -= 5;
    }

    // ========== 6. ATMOSPHERE DENSITY CHECK (Positive requirement) ==========
    // Noir prose REQUIRES atmospheric elements - not just absence of forbidden ones
    const atmospherePatterns = {
      weather: /\b(?:rain|drizzle|downpour|storm|mist|fog|damp|wet|puddle|umbrella|overcast|cloud|grey|gray)\b/gi,
      lighting: /\b(?:neon|shadow|dark|dim|glow|flicker|lamp|streetlight|moonlight|fluorescent|bulb)\b/gi,
      urbanTexture: /\b(?:concrete|brick|alley|street|gutter|pavement|curb|sidewalk|corner|building)\b/gi,
      noirMood: /\b(?:smoke|cigarette|whiskey|bourbon|glass|bottle|bar|jukebox|mirror|booth)\b/gi,
      timeOfDay: /\b(?:night|midnight|dawn|dusk|evening|late|early|hour|clock|morning)\b/gi,
    };

    const atmosphereHits = {};
    let totalAtmosphere = 0;
    for (const [category, pattern] of Object.entries(atmospherePatterns)) {
      const matches = narrative.match(pattern) || [];
      atmosphereHits[category] = matches.length;
      totalAtmosphere += matches.length;
    }

    // Require minimum atmosphere density (at least 3 categories represented)
    const categoriesCovered = Object.values(atmosphereHits).filter(v => v > 0).length;
    if (categoriesCovered < 3) {
      warnings.push(`Thin atmosphere: only ${categoriesCovered}/5 atmosphere categories present (weather, lighting, urban texture, mood, time). Add more environmental grounding.`);
      qualityScore -= 5;
    }

    // Check density relative to word count (expect ~1 atmospheric element per 50 words)
    const expectedAtmosphere = Math.floor(wordCount / 50);
    if (totalAtmosphere < expectedAtmosphere * 0.5) {
      warnings.push(`Low atmosphere density: ${totalAtmosphere} elements in ${wordCount} words (expected ${expectedAtmosphere}+). Scene feels sterile - add rain, neon, shadows, smoke.`);
      qualityScore -= 5;
    }

    // ========== 7. GENERIC PHRASE DETECTION ==========
    // Detect phrases that feel AI-generated or generic
    const genericPatterns = [
      { pattern: /\bthe air\s+(?:was|felt)\s+(?:thick|heavy|tense)\b/i, issue: 'Generic atmosphere: "the air was thick/heavy"' },
      { pattern: /\bmy\s+(?:heart|pulse)\s+(?:raced|pounded|quickened)\b/i, issue: 'Generic tension: heart racing/pounding' },
      { pattern: /\ba\s+(?:chill|shiver)\s+(?:ran|went)\s+down\s+(?:my|his|her)\s+spine\b/i, issue: 'Cliché: chill down spine' },
      { pattern: /\btime\s+(?:seemed\s+to\s+)?(?:stood|stopped|froze|slowed)\b/i, issue: 'Cliché: time stopped/froze' },
      { pattern: /\beverything\s+(?:changed|happened)\s+(?:so\s+)?fast\b/i, issue: 'Generic pacing: everything happened fast' },
    ];

    for (const { pattern, issue } of genericPatterns) {
      if (pattern.test(narrative)) {
        warnings.push(`${issue} - rewrite with more specific imagery`);
        qualityScore -= 3;
      }
    }

    return {
      score: Math.max(0, qualityScore),
      issues,
      warnings,
      details: {
        metaphorCount,
        sensoryHits,
        atmosphereHits,
        atmosphereDensity: totalAtmosphere,
        dialogueCount: dialogueMatches.length,
        paragraphCount: paragraphs.length,
        hasAtmosphericOpening,
      },
    };
  }

  /**
   * Validate character voice consistency in dialogue
   * Ensures Margot Perrin sounds distinct and matches her established voice
   * NOTE: Only Ray Coyle and Margot Perrin are canonical characters - LLM has freedom for others
   */
  _validateCharacterVoices(narrative) {
    const issues = [];
    const warnings = [];

    // Margot Perrin should never sound casual or use slang
    const antagonistDialogue = narrative.match(/(?:margot|perrin)\s+(?:said|spoke|replied|whispered)[^""\u201C\u201D]*[""\u201C]([^""\u201C\u201D]+)[""\u201D]/gi) || [];
    for (const match of antagonistDialogue) {
      const text = match.match(/[""\u201C]([^""\u201C\u201D]+)[""\u201D]/)?.[1] || '';
      if (/\b(?:gonna|gotta|ain't|ya|hey|buddy|pal|like,?\s+you\s+know|whatever)\b/i.test(text)) {
        issues.push('Margot Perrin uses overly casual language - should be poised and precise');
      }
    }

    return { issues, warnings };
  }

  // ==========================================================================
  // PROMPT DIAGNOSTICS - Verify all components are being included
  // ==========================================================================

  // ==========================================================================
  // LLM-BASED VALIDATION - Semantic understanding of rule violations
  // ==========================================================================

  /**
   * Validate content using LLM for semantic understanding
   * This catches violations that regex can't detect (e.g., wrong years, contradictions)
   * Uses a fast, cheap LLM call with minimal thinking
   * @param {Object} content - Generated content to validate
   * @param {Object} context - Story context
   * @returns {Promise<Object>} Validation result with issues and suggestions
   */
  async _validateWithLLM(content, context) {
    const { protagonist, antagonist, setting } = ABSOLUTE_FACTS;
    const narrative = content.narrative || '';
    const revealLabel = REVEAL_TIMING?.underMap?.firstUndeniable?.label || `1${formatSubchapterLabel(DECISION_SUBCHAPTER)}`;

    // Skip for very short content
    if (narrative.length < 200) {
      return { issues: [], suggestions: [], validated: false, reason: 'content too short' };
    }

    console.log(`[StoryGen] 🔍 Running LLM validation on ${narrative.length} chars...`);

    // ========== CRITICAL THREAD CHECKING ==========
    // Extract critical/overdue threads that MUST be addressed
    const currentChapter = context.currentPosition?.chapter || 1;
    const criticalThreads = (context.narrativeThreads || [])
      .filter(t => t.status === 'active')
      .filter(t => {
        const isOverdue = t.dueChapter && currentChapter > t.dueChapter;
        const isCritical = t.urgency === 'critical';
        const isUrgentType = ['appointment', 'promise', 'threat'].includes(t.type);
        return isOverdue || isCritical || isUrgentType;
      })
      .slice(0, 5); // Top 5 most critical threads

    const threadSection = criticalThreads.length > 0 ? `
## CRITICAL THREADS (Must be addressed in narrative):
${criticalThreads.map((t, i) => `${i + 1}. [${t.type}] ${t.description}${t.dueChapter ? ` (Due: Ch${t.dueChapter})` : ''}`).join('\n')}

Check if each critical thread above is addressed through dialogue or action (not just thoughts).
` : '';

    try {
      const validationPrompt = `You are a strict continuity editor for a modern mystery thriller with a hidden fantasy layer (the Under-Map). Check this narrative excerpt for FACTUAL ERRORS and THREAD VIOLATIONS.

## ABSOLUTE FACTS (Cannot be contradicted):
- ${protagonist.fullName}: ${protagonist.age} years old; ${protagonist.formerTitle.toLowerCase()}; ${protagonist.currentStatus.toLowerCase()}; initially does NOT know the Under-Map is real
- ${antagonist.trueName}: sends dead letters with ${antagonist.communication.ink.toLowerCase()}; guides Ray via rules and routes
- Setting: modern ${setting.city}; hidden layer threaded through infrastructure; no Tolkien-style medieval fantasy
- Reveal timing: first undeniable "the world is not what it seems" reveal occurs at the END of ${revealLabel}, not earlier
- Other characters: The LLM has creative freedom to generate supporting characters as needed
${threadSection}
## NARRATIVE TO CHECK:
${narrative.slice(0, TRUNCATE_VALIDATION)}${narrative.length > 3000 ? '\n[truncated]' : ''}

## INSTRUCTIONS:
1. Look for ANY factual contradictions (wrong years, wrong relationships, wrong names)
2. Check timeline references ("X years ago" must match the facts above)
3. Check character relationships (who knows who, how long)
4. Check setting details (city name, locations)
${criticalThreads.length > 0 ? '5. Verify each CRITICAL THREAD is addressed (through dialogue/action, not just thought)' : ''}

Respond with JSON:
{
  "hasIssues": true/false,
  "issues": ["specific issue 1", "specific issue 2"],
  "suggestions": ["how to fix issue 1", "how to fix issue 2"],
  "unaddressedThreads": ["thread description if not addressed"],
  "confidence": "high"/"medium"/"low"
}

If no issues found, return: { "hasIssues": false, "issues": [], "suggestions": [], "unaddressedThreads": [], "confidence": "high" }`;

      const response = await llmService.complete(
        [{ role: 'user', content: validationPrompt }],
        {
          systemPrompt: 'You are a meticulous continuity editor. Find factual errors and unaddressed plot threads. Be specific. No false positives.',
          maxTokens: GENERATION_CONFIG.maxTokens.llmValidation,
          responseSchema: {
            type: 'object',
            properties: {
              hasIssues: { type: 'boolean' },
              issues: { type: 'array', items: { type: 'string' } },
              suggestions: { type: 'array', items: { type: 'string' } },
              unaddressedThreads: { type: 'array', items: { type: 'string' } },
              confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
            },
            required: ['hasIssues', 'issues', 'suggestions', 'unaddressedThreads', 'confidence'],
          },
          traceId: `validation-${Date.now()}`,
          thinkingLevel: TASK_THINKING_LEVELS.validation || 'minimal',
        }
      );

      // Track token usage
      this._trackTokenUsage(response?.usage, 'LLM Validation');

      // Check for truncation
      if (response.isTruncated || response.finishReason === 'MAX_TOKENS') {
        console.warn('[StoryGen] ⚠️ LLM validation response truncated (hit maxTokens). Validation skipped.');
        return { issues: [], suggestions: [], validated: false, reason: 'truncated response' };
      }

      // Parse response
      let result;
      try {
        result = typeof response.content === 'string'
          ? JSON.parse(response.content)
          : response.content;
      } catch (parseErr) {
        console.warn('[StoryGen] ⚠️ Failed to parse LLM validation response:', parseErr.message);
        return { issues: [], suggestions: [], validated: false, reason: 'parse error' };
      }

      // Combine regular issues with unaddressed thread issues
      const allIssues = [...(result.issues || [])];
      const unaddressedThreads = result.unaddressedThreads || [];

      // Add unaddressed threads as issues
      if (unaddressedThreads.length > 0) {
        unaddressedThreads.forEach(thread => {
          allIssues.push(`[THREAD] Unaddressed critical thread: ${thread}`);
        });
        console.log(`[StoryGen] ⚠️ ${unaddressedThreads.length} critical threads not addressed in narrative`);
      }

      if (allIssues.length > 0) {
        console.log(`[StoryGen] ❌ LLM validation found ${allIssues.length} issues:`);
        allIssues.forEach((issue, i) => {
          console.log(`  ${i + 1}. ${issue}`);
          // Safe access: check if suggestions array exists and has this index
          if (result.suggestions && result.suggestions[i]) {
            console.log(`     → Fix: ${result.suggestions[i]}`);
          }
        });
      } else {
        console.log(`[StoryGen] ✅ LLM validation passed (confidence: ${result.confidence || 'unknown'})`);
      }

      return {
        issues: allIssues,
        suggestions: result.suggestions || [],
        unaddressedThreads,
        confidence: result.confidence || 'medium',
        validated: true,
      };

    } catch (error) {
      console.warn(`[StoryGen] ⚠️ LLM validation failed:`, error.message);
      return { issues: [], suggestions: [], validated: false, reason: error.message };
    }
  }

  /**
   * Validate sentence variety to prevent monotonous prose
   * Checks for I-stacking, sentence length variety, and opener diversity
   */
  _validateSentenceVariety(narrative) {
    const issues = [];
    const warnings = [];

    const sentences = narrative.match(/[^.!?]+[.!?]+/g) || [];
    if (sentences.length < 5) {
      return { issues, warnings }; // Not enough sentences to validate
    }

    // ========== 1. I-STACKING DETECTION ==========
    // Count sentences starting with "I"
    let consecutiveIStarts = 0;
    let maxConsecutiveI = 0;
    let totalIStarts = 0;

    for (const sentence of sentences) {
      const trimmed = sentence.trim();
      if (/^I\s+(?!didn't|don't|won't|can't|couldn't|wouldn't|shouldn't)/i.test(trimmed)) {
        consecutiveIStarts++;
        totalIStarts++;
        maxConsecutiveI = Math.max(maxConsecutiveI, consecutiveIStarts);
      } else {
        consecutiveIStarts = 0;
      }
    }

    // I-stacking is now a WARNING, not an error - stylistic issue shouldn't trigger retries
    if (maxConsecutiveI >= 4) {
      warnings.push(`I-stacking detected: ${maxConsecutiveI} consecutive sentences start with "I". Vary sentence openers.`);
    } else if (maxConsecutiveI >= 3) {
      warnings.push(`Minor I-stacking: ${maxConsecutiveI} consecutive "I" sentences. Consider varying openers.`);
    }

    const iPercentage = (totalIStarts / sentences.length) * 100;
    if (iPercentage > 50) {
      warnings.push(`${Math.round(iPercentage)}% of sentences start with "I". Aim for under 40%.`);
    }

    // ========== 2. SENTENCE LENGTH VARIETY ==========
    const sentenceLengths = sentences.map(s => s.trim().split(/\s+/).length);
    const avgLength = sentenceLengths.reduce((a, b) => a + b, 0) / sentenceLengths.length;

    // Check for monotonous length (all sentences within 5 words of average)
    const nearAverage = sentenceLengths.filter(len => Math.abs(len - avgLength) < 5).length;
    const monotonyRatio = nearAverage / sentenceLengths.length;

    if (monotonyRatio > 0.8) {
      warnings.push(`Monotonous sentence length: ${Math.round(monotonyRatio * 100)}% near average (${Math.round(avgLength)} words). Mix short punchy sentences with longer ones.`);
    }

    // Check for at least some short sentences (under 8 words) for punch
    const shortSentences = sentenceLengths.filter(len => len < 8).length;
    if (shortSentences < sentences.length * 0.1) {
      warnings.push('Few short sentences for impact. Add punchy 3-7 word sentences for rhythm.');
    }

    // ========== 3. OPENER VARIETY ==========
    // Check first words of sentences for variety
    const openers = sentences.map(s => s.trim().split(/\s+/)[0]?.toLowerCase()).filter(Boolean);
    const openerCounts = {};
    for (const opener of openers) {
      openerCounts[opener] = (openerCounts[opener] || 0) + 1;
    }

    // Any opener used more than 25% of the time is overused
    for (const [opener, count] of Object.entries(openerCounts)) {
      const percentage = (count / openers.length) * 100;
      if (percentage > 25 && count >= 4) {
        warnings.push(`Opener "${opener}" overused: ${Math.round(percentage)}% of sentences. Vary your sentence starts.`);
      }
    }

    // ========== 4. PARAGRAPH OPENER VARIETY ==========
    const paragraphs = narrative.split(/\n\n+/).filter(p => p.trim());
    const paragraphOpeners = paragraphs.map(p => p.trim().split(/\s+/).slice(0, 3).join(' ').toLowerCase());

    // Check for repeated paragraph openers (e.g., "The rain..." "The city...")
    const paraOpenerCounts = {};
    for (const opener of paragraphOpeners) {
      // Check first 2 words
      const key = opener.split(/\s+/).slice(0, 2).join(' ');
      paraOpenerCounts[key] = (paraOpenerCounts[key] || 0) + 1;
    }

    for (const [opener, count] of Object.entries(paraOpenerCounts)) {
      if (count >= 3) {
        warnings.push(`Paragraph opener pattern "${opener}..." used ${count} times. Vary paragraph beginnings.`);
      }
    }

    return { issues, warnings };
  }

  /**
   * Setup/Payoff Registry - Track story setups that require payoffs
   * Critical for maintaining narrative promises across chapters
   */
  _setupPayoffRegistry = new Map();

  /**
   * Initialize setup/payoff tracking for major story revelations
   * Called once at the start of story generation
   */
  _initializeSetupPayoffRegistry() {
    const registry = Array.isArray(SETUP_PAYOFF_REGISTRY) ? SETUP_PAYOFF_REGISTRY : [];
    if (!this._setupPayoffRegistry) {
      this._setupPayoffRegistry = new Map();
    }
    this._setupPayoffRegistry.clear();

    for (const revelation of registry) {
      if (!revelation?.id) continue;
      this._setupPayoffRegistry.set(revelation.id, {
        ...revelation,
        setupsFound: [],
        payoffDelivered: false,
        payoffChapter: null,
      });
    }
  }

  /**
   * Track setups found in generated content
   */
  _trackSetups(narrative, chapter, subchapter) {
    const narrativeLower = narrative.toLowerCase();

    for (const [id, revelation] of this._setupPayoffRegistry.entries()) {
      if (revelation.payoffDelivered) continue;

      // Check for setups
      for (const setup of revelation.requiredSetups) {
        const setupPatterns = this._generateSetupPatterns(setup);
        for (const pattern of setupPatterns) {
          if (pattern.test(narrativeLower)) {
            if (!revelation.setupsFound.includes(setup)) {
              revelation.setupsFound.push(setup);
              console.log(`[SetupPayoff] Found setup for ${id}: "${setup}" in Chapter ${chapter}.${subchapter}`);
            }
            break;
          }
        }
      }
    }
  }

  /**
   * Generate regex patterns for setup detection
   */
  _generateSetupPatterns(setup) {
    const setupLower = setup.toLowerCase();
    const patterns = [];

    // Direct keyword matching
    const keywords = setupLower.match(/\b\w{4,}\b/g) || [];
    if (keywords.length >= 2) {
      // Pattern: at least 2 keywords within 100 characters
      patterns.push(new RegExp(keywords.slice(0, 2).join('.*').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\.\\\*/g, '.{0,100}'), 'i'));
    }

    // Only Margot Perrin is a canonical antagonist with predefined patterns
    // Other characters are LLM-generated and don't need specific detection patterns
    if (/\b(?:margot|perrin)\b/i.test(setupLower)) {
      patterns.push(/margot.*(?:know|knew|knows|watch|watched|map|mapped|cartograph)/i, /perrin.*(?:secret|rules?|map|cartograph|glyph)/i);
    }

    return patterns;
  }

  /**
   * Validate setup/payoff balance before major revelations
   */
  _validateSetupPayoff(chapter, narrative) {
    const issues = [];
    const warnings = [];

    for (const [id, revelation] of this._setupPayoffRegistry.entries()) {
      // Check if this narrative contains the payoff
      const payoffPatterns = Array.isArray(revelation.payoffPatterns)
        ? revelation.payoffPatterns
        : this._generatePayoffPatterns(id);
      const hasPayoff = payoffPatterns.some(p => p.test(narrative.toLowerCase()));

      if (hasPayoff) {
        // Validate sufficient setup before payoff
        if (revelation.setupsFound.length < revelation.minSetupCount) {
          issues.push(`PAYOFF WITHOUT SETUP: "${revelation.payoff}" revealed but only ${revelation.setupsFound.length}/${revelation.minSetupCount} required setups found. Previous setups: ${revelation.setupsFound.join(', ') || 'none'}`);
        }

        // Check timing
        if (chapter < revelation.earliestPayoffChapter) {
          warnings.push(`Early payoff: "${revelation.payoff}" in Chapter ${chapter} (recommended: ${revelation.earliestPayoffChapter}+)`);
        }

        revelation.payoffDelivered = true;
        revelation.payoffChapter = chapter;
      }

      // Warn if approaching latest payoff chapter without sufficient setup
      if (!revelation.payoffDelivered && chapter >= revelation.latestPayoffChapter - 1) {
        if (revelation.setupsFound.length < revelation.minSetupCount) {
          warnings.push(`Approaching deadline for "${revelation.payoff}" (Chapter ${revelation.latestPayoffChapter}) with only ${revelation.setupsFound.length}/${revelation.minSetupCount} setups. Add more foreshadowing.`);
        }
      }
    }

    return { issues, warnings };
  }

  /**
   * Generate patterns to detect payoff delivery
   * NOTE: Prefer data-driven patterns from SETUP_PAYOFF_REGISTRY.
   */
  _generatePayoffPatterns(revelationId) {
    const registryEntry = this._setupPayoffRegistry.get(revelationId);
    if (Array.isArray(registryEntry?.payoffPatterns)) {
      return registryEntry.payoffPatterns;
    }
    return [];
  }

  /**
   * Validate arc closure in final chapters (11-12)
   * Ensures all major threads and revelations are resolved before story ends
   */
  _validateArcClosure(chapter, context) {
    const issues = [];
    const warnings = [];

    // Only enforce arc closure in final chapters
    if (chapter < 11) {
      return { issues, warnings };
    }

    // Check for undelivered revelations
    for (const [id, revelation] of this._setupPayoffRegistry.entries()) {
      if (!revelation.payoffDelivered) {
        if (chapter === 12) {
          // Chapter 12: All major revelations MUST be delivered
          issues.push(`ARC CLOSURE REQUIRED: Major revelation "${revelation.payoff}" has not been delivered. This is the final chapter - all major plot points must resolve.`);
        } else if (chapter === 11) {
          // Chapter 11: Warn about undelivered revelations
          warnings.push(`Approaching finale: "${revelation.payoff}" still undelivered. Ensure this is revealed in chapters 11-12.`);
        }
      }
    }

    // Check for unresolved critical threads
    if (context.narrativeThreads && context.narrativeThreads.length > 0) {
      const unresolvedCritical = context.narrativeThreads.filter(t =>
        t.status === 'active' &&
        (t.urgency === 'critical' || t.type === 'appointment' || t.type === 'promise')
      );

      if (chapter === 12 && unresolvedCritical.length > 0) {
        issues.push(`ARC CLOSURE REQUIRED: ${unresolvedCritical.length} critical thread(s) still unresolved in final chapter: ${unresolvedCritical.slice(0, 3).map(t => t.description?.slice(0, 40)).join('; ')}...`);
      } else if (chapter === 11 && unresolvedCritical.length > 3) {
        warnings.push(`Too many unresolved threads (${unresolvedCritical.length}) entering finale. Prioritize resolution.`);
      }
    }

    // Check that Margot Perrin confrontation happens
    if (chapter === 12) {
      const antagonistThread = context.narrativeThreads?.find(t =>
        t.description?.toLowerCase().includes('margot') ||
        t.description?.toLowerCase().includes('perrin')
      );
      if (!antagonistThread || antagonistThread.status !== 'resolved') {
        warnings.push('Final chapter should include climactic confrontation involving Margot Perrin');
      }
    }

    return { issues, warnings };
  }

  /**
   * Preserve visualBeat metadata across a prose repair pass when the repair omits it.
   */
  _mergePreservedVisualBeats(repairedBn, originalBn) {
    if (!repairedBn || !originalBn) return repairedBn;
    const merged = { ...repairedBn };
    if (merged.opening && !merged.opening.visualBeat && originalBn.opening?.visualBeat) {
      merged.opening = { ...merged.opening, visualBeat: originalBn.opening.visualBeat };
    }
    if (Array.isArray(merged.firstChoice?.options) && Array.isArray(originalBn.firstChoice?.options)) {
      const origFirst = new Map(originalBn.firstChoice.options.map((o) => [String(o?.key || '').toUpperCase(), o]));
      merged.firstChoice = {
        ...merged.firstChoice,
        options: merged.firstChoice.options.map((o) => {
          const prev = origFirst.get(String(o?.key || '').toUpperCase());
          return !o?.visualBeat && prev?.visualBeat ? { ...o, visualBeat: prev.visualBeat } : o;
        }),
      };
    }
    if (Array.isArray(merged.secondChoices) && Array.isArray(originalBn.secondChoices)) {
      const origSecond = new Map();
      originalBn.secondChoices.forEach((sc) => {
        (sc?.options || []).forEach((o) => {
          if (o?.key && o?.visualBeat) origSecond.set(String(o.key).toUpperCase(), o.visualBeat);
        });
      });
      merged.secondChoices = merged.secondChoices.map((sc) => ({
        ...sc,
        options: (sc?.options || []).map((o) => {
          const prevBeat = origSecond.get(String(o?.key || '').toUpperCase());
          return !o?.visualBeat && prevBeat ? { ...o, visualBeat: prevBeat } : o;
        }),
      }));
    }
    return merged;
  }

  /**
   * Attempt to fix content that failed validation
   * NOW INCLUDES A+ QUALITY GUIDANCE for fixing prose issues
   */
  async _fixContent(content, issues, context, isDecisionPoint) {
    // Categorize issues for targeted fixing
    const proseIssues = issues.filter(i =>
      i.includes('metaphor') || i.includes('sensory') || i.includes('I-stacking') ||
      i.includes('sentence') || i.includes('opener') || i.includes('atmosphere') ||
      i.includes('dialogue') || i.includes('monotonous') || i.includes('Generic')
    );
    const consistencyIssues = issues.filter(i => !proseIssues.includes(i));

    // Build quality guidance for prose fixes
    const proseGuidance = proseIssues.length > 0 ? `
## A+ PROSE QUALITY REQUIREMENTS
Your rewrite MUST address these prose quality issues:
${proseIssues.map(i => `- ${i}`).join('\n')}

To fix these:
1. **Metaphors**: Add modern urban-uncanny imagery (reflections misbehaving, signage "almost" shifting, paper/ink that feels alive)
2. **Sensory details**: Engage sight, sound, smell, touch, taste
3. **Sentence variety**: Mix short punchy sentences (3-7 words) with longer flowing ones
4. **Opener diversity**: Vary how sentences and paragraphs begin (not all "He" or "The")
5. **Atmospheric grounding**: Open scenes with weather, lighting, physical setting
6. **Dialogue**: Break up exchanges with action beats (what characters DO while talking)

Example texture to emulate:
"Marden looked ordinary until you stared long enough. Reflections did not match their sources. A street sign held a curve that belonged on paper, not metal. The city kept pretending nothing was happening."
` : '';

    const serializeDecisionForSchema = (dec) => {
      if (!dec || typeof dec !== 'object') return undefined;
      const intro = Array.isArray(dec.intro)
        ? dec.intro.filter(Boolean).join(' ')
        : String(dec.intro || '');
      const optA = dec.optionA || dec.options?.[0];
      const optB = dec.optionB || dec.options?.[1];
      return {
        intro,
        ...(optA ? {
          optionA: {
            key: 'A',
            title: optA.title || '',
            focus: optA.focus || '',
            personalityAlignment: optA.personalityAlignment || 'balanced',
          },
        } : {}),
        ...(optB ? {
          optionB: {
            key: 'B',
            title: optB.title || '',
            focus: optB.focus || '',
            personalityAlignment: optB.personalityAlignment || 'balanced',
          },
        } : {}),
      };
    };

    const contentForPrompt = {
      title: content?.title,
      bridge: content?.bridgeText || content?.bridge,
      previously: content?.previously,
      ...(content?.decision ? { decision: serializeDecisionForSchema(content.decision) } : {}),
      ...(content?.briefing ? { briefing: content.briefing } : {}),
      ...(Array.isArray(content?.narrativeThreads) ? { narrativeThreads: content.narrativeThreads } : {}),
      branchingNarrative: content?.branchingNarrative,
      ...(Array.isArray(content?.fragments) ? { fragments: content.fragments } : {}),
      ...(Array.isArray(content?.relations) ? { relations: content.relations } : {}),
      ...(Array.isArray(content?.echoes) && content.echoes.length ? { echoes: content.echoes } : {}),
      ...(content?.beliefResolution ? { beliefResolution: content.beliefResolution } : {}),
      ...(content?.foilName ? { foilName: content.foilName } : {}),
    };

    const fixPrompt = `The following generated story content contains violations that must be fixed.

## CONSISTENCY ISSUES TO FIX:
${consistencyIssues.length > 0 ? consistencyIssues.map(i => `- ${i}`).join('\n') : '(none)'}
${proseGuidance}

## CRITICAL RULES:
1. Maintain the exact plot and story events
2. Keep all character names spelled correctly (Ray Coyle, Margot Perrin, Marden)
3. Use exact canonical numbers when they matter (do not round or invent durations)
4. Stay in third-person limited past tense (close on Ray Coyle)
5. Never use em dashes or forbidden words: delve, unravel, tapestry, myriad, whilst, realm
6. Preserve every visualBeat object on opening and branch options
7. Preserve existing fragments, relations, echoes, beliefResolution, foilName, briefing, and narrativeThreads verbatim unless a listed issue specifically requires fixing them

## ORIGINAL CONTENT:
${JSON.stringify(contentForPrompt, null, 2)}

Rewrite the narrative to fix ALL issues while maintaining the story's thriller tone and progression.`;

    // Repair against the schema that produced the content. A lazy Layer-1 scene
    // repaired against the full schema would be asked for nine ending bodies it
    // never had.
    const isLayer1 = isLayer1Partial(content?.branchingNarrative);
    const responseSchema = isDecisionPoint
      ? (isLayer1 ? DECISION_CONTENT_LAYER1_SCHEMA : DECISION_CONTENT_SCHEMA)
      : (isLayer1 ? STORY_CONTENT_LAYER1_SCHEMA : STORY_CONTENT_SCHEMA);

    const response = await llmService.complete(
      [{ role: 'user', content: fixPrompt }],
      {
        systemPrompt: 'You are an expert thriller editor. Fix all issues while enhancing atmosphere and clarity. Never change the plot, only improve the writing.',
        maxTokens: GENERATION_CONFIG.maxTokens.subchapter,
        thinkingLevel: TASK_THINKING_LEVELS.repair || 'low',
        responseSchema,
      }
    );

    // A repair that came back empty or was blocked as recitation must not be
    // returned as a hollow "fixed" object: the caller would store it over the
    // original. Throwing lets generation.js keep the content it already has.
    if (response?.finishReason === 'RECITATION' || !response?.content) {
      throw new Error(`Repair pass produced no usable content (${response?.finishReason || 'empty response'})`);
    }

    let repaired = this._parseGeneratedContent(response.content, isDecisionPoint, context?.underMap || null);
    if (repaired?.branchingNarrative && content?.branchingNarrative) {
      repaired.branchingNarrative = this._mergePreservedVisualBeats(repaired.branchingNarrative, content.branchingNarrative);
    }
    repaired = this._fixTyposLocally(repaired);
    this._validateUnderMapPlayability(repaired, context?.underMap || null);
    return repaired;
  }

  // ==========================================================================
  // BOARD GENERATION (Puzzle data)
  // ==========================================================================

  /**
   * Generate board data for the puzzle
   * Now uses static word list (puzzle redesign pending)
   *
   * @param {boolean} isDecisionPoint - Whether this is a decision subchapter
   * @param {object} decision - Decision data for decision points
   */
  _generateBoardData(isDecisionPoint, decision) {
    // Static word list for evidence board puzzle (puzzle redesign pending)
    const staticWords = [
      'SHADOW', 'TRUTH', 'GLYPH', 'SILVER', 'TOKEN', 'ANCHOR',
      'THRESHOLD', 'PATTERN', 'WITNESS', 'CIPHER', 'SIGNAL', 'TRACE',
      'HIDDEN', 'PASSAGE', 'ARCHIVE', 'REFLECT'
    ];

    // Shuffle the static words
    const shuffledWords = this._shuffleArray([...staticWords]);

    // Build 4x4 grid
    const grid = [];
    for (let row = 0; row < 4; row++) {
      grid.push(shuffledWords.slice(row * 4, (row + 1) * 4));
    }

    // First 4 words are "outliers" (placeholder until puzzle redesign)
    const outlierWords = shuffledWords.slice(0, 4);

    const boardResult = {
      outlierWords,
      grid,
      outlierTheme: {
        name: 'INVESTIGATION',
        icon: '\ud83d\udd0e',
        summary: 'Follow the clues...',
      },
    };

    // For decision points, split outliers into two sets
    if (isDecisionPoint && decision?.options?.length >= 2) {
      boardResult.branchingOutlierSets = [
        {
          optionKey: decision.options[0].key || 'A',
          key: decision.options[0].key || 'A',
          label: decision.options[0].key || 'A',
          theme: {
            name: 'PATH A',
            icon: '\ud83d\udd34',
            summary: decision.options[0].focus || 'Option A',
          },
          words: outlierWords.slice(0, 2),
          descriptions: {},
        },
        {
          optionKey: decision.options[1].key || 'B',
          key: decision.options[1].key || 'B',
          label: decision.options[1].key || 'B',
          theme: {
            name: 'PATH B',
            icon: '\ud83d\udd35',
            summary: decision.options[1].focus || 'Option B',
          },
          words: outlierWords.slice(2, 4),
          descriptions: {},
        },
      ];
    }

    return boardResult;
  }

  // ==========================================================================
  // UTILITY METHODS
  // ==========================================================================

  async _updateStoryContext(entry) {
    const context = this.storyContext || {
      characters: {},
      plotPoints: [],
      revelations: [],
      relationships: {},
      // Backward-compat rolling facts (do not use for generation anymore).
      consistencyFacts: [],
      // Preferred: facts keyed by cumulative branch key.
      consistencyFactsByPathKey: {},
    };

    context.lastGeneratedChapter = entry.chapter;
    context.lastGeneratedSubchapter = entry.subchapter;
    context.lastPathKey = entry.pathKey;

    // Store consistency facts
    if (entry.consistencyFacts?.length > 0) {
      const pk = entry.pathKey || 'ROOT';
      if (!context.consistencyFactsByPathKey || typeof context.consistencyFactsByPathKey !== 'object') {
        context.consistencyFactsByPathKey = {};
      }

      const existing = context.consistencyFactsByPathKey[pk];
      const existingFacts = Array.isArray(existing?.facts) ? existing.facts : Array.isArray(existing) ? existing : [];
      const merged = [...existingFacts, ...entry.consistencyFacts].slice(-50); // Keep last 50 per path
      context.consistencyFactsByPathKey[pk] = {
        facts: merged,
        updatedAt: entry.generatedAt || new Date().toISOString(),
      };

      // Keep the legacy rolling array too (for older code paths / debug tooling),
      // but generation should NOT consume it (it causes branch bleed).
      context.consistencyFacts = [
        ...(context.consistencyFacts || []),
        ...entry.consistencyFacts,
      ].slice(-50);

      // Bound total number of stored paths to prevent unbounded growth from prefetching.
      try {
        const keys = Object.keys(context.consistencyFactsByPathKey || {});
        const MAX_PATHS = 24;
        if (keys.length > MAX_PATHS) {
          // Prefer to keep prefixes of the current path (they're always relevant),
          // then keep the most recently updated remaining paths.
          // Always keep ROOT - it contains pre-branch facts from Chapters 1-2.
          const current = String(context.lastPathKey || 'ROOT');
          const keep = new Set(keys.filter((k) => k === 'ROOT' || current.startsWith(k)));
          const rest = keys
            .filter((k) => !keep.has(k))
            .sort((a, b) => {
              const ta = new Date(context.consistencyFactsByPathKey[a]?.updatedAt || 0).getTime();
              const tb = new Date(context.consistencyFactsByPathKey[b]?.updatedAt || 0).getTime();
              return tb - ta; // newest first
            });
          for (const k of rest) {
            if (keep.size >= MAX_PATHS) break;
            keep.add(k);
          }
          for (const k of keys) {
            if (!keep.has(k)) delete context.consistencyFactsByPathKey[k];
          }
        }
      } catch (e) {
        // Never block story saving for pruning issues.
      }
    }

    this.storyContext = context;
    await saveStoryContext(context);
  }

  /**
   * Return persisted consistency facts relevant to a given cumulative pathKey.
   *
   * We only include facts for path keys that are prefixes of the current pathKey,
   * because those represent decisions the player actually made on the way here.
   * This prevents branch bleed from background prefetching alternative paths.
   */
  _getRelevantPersistedConsistencyFacts(pathKey) {
    const pk = String(pathKey || 'ROOT');
    const ctx = this.storyContext || {};
    const map = ctx.consistencyFactsByPathKey;

    // Backward compatibility: old installs only have a single rolling array.
    if (!map || typeof map !== 'object') {
      return Array.isArray(ctx.consistencyFacts) ? ctx.consistencyFacts.slice(-50) : [];
    }

    const facts = [];
    for (const [k, v] of Object.entries(map)) {
      if (!k) continue;
      // Always include ROOT facts (pre-branch content from Chapters 1-2)
      // plus facts from any path that is a prefix of the current path
      if (k !== 'ROOT' && !pk.startsWith(k)) continue;
      if (Array.isArray(v)) {
        facts.push(...v);
      } else if (Array.isArray(v?.facts)) {
        facts.push(...v.facts);
      }
    }
    // Deduplicate while preserving insertion order-ish.
    return [...new Set(facts)].slice(-80);
  }

  /**
   * Compute the cumulative branch key for a chapter from choice history.
   *
   * Decisions are recorded on caseNumbers like "001C", "002C", etc.
   * The decision at chapter N determines the branch identity for chapter N+1.
   * Therefore, the branch key for chapter K is the concatenation of optionKeys for all decision chapters < K.
   *
   * This replaces the old "previous decision only" pathing and prevents branch collisions.
   */
  _getPathKeyForChapter(chapter, choiceHistory) {
    const targetChapter = Number(chapter) || 1;
    const history = Array.isArray(choiceHistory) ? choiceHistory : [];
    if (targetChapter <= 1 || history.length === 0) return 'ROOT';

    const sorted = [...history].sort((a, b) => {
      const ca = this._extractChapterFromCase(a?.caseNumber);
      const cb = this._extractChapterFromCase(b?.caseNumber);
      return ca - cb;
    });

    const letters = [];
    for (const entry of sorted) {
      const decisionChapter = this._extractChapterFromCase(entry?.caseNumber);
      if (decisionChapter > 0 && decisionChapter < targetChapter) {
        const ok = entry?.optionKey === 'A' || entry?.optionKey === 'B';
        if (ok) letters.push(entry.optionKey);
      }
    }

    return letters.join('') || 'ROOT';
  }

  _extractChapterFromCase(caseNumber) {
    if (!caseNumber) return 1;
    const chapterPart = caseNumber.slice(0, 3);
    return parseInt(chapterPart, 10) || 1;
  }

  /**
   * Get the path-specific decision data for a case, using the player's actual branching path.
   *
   * For pathDecisions format: looks up the player's specific path (e.g., "1B-2C") from branchingChoices
   * Falls back to canonical "1A-2A" if no branchingChoice exists, then to legacy decision format.
   *
   * @param {Object} entry - The story entry containing pathDecisions or decision
   * @param {string} caseNumber - The case number to look up (e.g., "001C")
   * @param {Array} branchingChoices - Player's branching choices array
   * @returns {Object|null} The decision data (intro, optionA, optionB, or options array)
   */
  _getPathDecisionData(entry, caseNumber, branchingChoices = []) {
    if (!entry) return null;

    // Legacy format: single decision object
    if (!entry.pathDecisions) {
      return entry.decision || null;
    }

    // New format: 9 path-specific decisions
    // Find the player's branching choice for this case
    const branchingChoice = branchingChoices.find(bc => bc.caseNumber === caseNumber);
    const playerPath = branchingChoice?.secondChoice || null;

    // Support both array format (new) and object format (legacy pathDecisions)
    if (Array.isArray(entry.pathDecisions)) {
      // Array format: find by pathKey property
      if (playerPath) {
        const pathSpecific = entry.pathDecisions.find(d => d.pathKey === playerPath);
        if (pathSpecific) return pathSpecific;
      }
      // Fallback chain: canonical path -> first entry
      return entry.pathDecisions.find(d => d.pathKey === '1A-2A')
        || entry.pathDecisions[0]
        || entry.decision
        || null;
    } else {
      // Object format: lookup by key
      if (playerPath && entry.pathDecisions[playerPath]) {
        return entry.pathDecisions[playerPath];
      }
      return entry.pathDecisions['1A-2A'] || entry.decision || null;
    }
  }

  _shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  /**
   * Log the complete prompt sent to the LLM for debugging.
   * Controlled by Settings' "Log Full LLM Prompts" toggle (`fullPromptLoggingEnabled`).
   *
   * @param {Object} options - Logging options
   * @param {string} options.caseNumber - Case being generated
   * @param {number} options.chapter - Chapter number
   * @param {number} options.subchapter - Subchapter number
   * @param {string} [options.cacheKey] - Cache key if using cached generation
   * @param {string} [options.dynamicPrompt] - Dynamic prompt content
   * @param {string} [options.fullPrompt] - Full prompt for non-cached generation
   * @param {string} [options.systemInstruction] - Optional system instruction
   * @param {boolean} [options.isCached] - Whether using cached generation
   */
  _logCompletePrompt(options = {}) {
    if (!this.fullPromptLoggingEnabled) return;
    const {
      caseNumber,
      chapter,
      subchapter,
      cacheKey = null,
      dynamicPrompt = '',
      fullPrompt = '',
      systemInstruction = '',
      isCached = false,
    } = options || {};
    const label = caseNumber || `Ch${chapter ?? '?'}.${subchapter ?? '?'}`;
    const body = fullPrompt || dynamicPrompt || '';
    const cachedEntry = cacheKey && this.chapterStartCacheContent?.get?.(cacheKey);
    const effectiveSystem = systemInstruction || cachedEntry?.systemInstruction || '';
    const approxTokens = Math.round((effectiveSystem.length + body.length) / 4);

    console.log(
      `[StoryGen][FullPrompt] === ${label} (${isCached ? 'cached' : 'helium-implicit'}, ~${approxTokens} tok, ${body.length} chars) ===`,
    );
    if (effectiveSystem) {
      console.log(`[StoryGen][FullPrompt][System]\n${effectiveSystem}`);
    }
    if (body) {
      console.log(`[StoryGen][FullPrompt][User]\n${body}`);
    }
    console.log(`[StoryGen][FullPrompt] === END ${label} ===`);
  }
}

const validationMethods = {};
Object.getOwnPropertyNames(ValidationMethods.prototype).forEach((name) => {
  if (name === 'constructor') return;
  validationMethods[name] = ValidationMethods.prototype[name];
});

export { validationMethods };
