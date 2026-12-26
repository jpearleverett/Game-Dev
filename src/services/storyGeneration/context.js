import { log } from '../../utils/llmTrace';
import {
  buildRealizedNarrative,
  formatCaseNumber,
  getStoryEntry,
} from '../../data/storyContent';
import {
  ABSOLUTE_FACTS,
  CONSISTENCY_RULES,
  REVEAL_TIMING,
} from '../../data/storyBible';
import { DECISION_CONSEQUENCES, DECISION_SUBCHAPTER, SUBCHAPTERS_PER_CHAPTER } from './constants';
import { formatSubchapterLabel } from './helpers';

// ==========================================================================
// CONTEXT BUILDING - Full story context for 1M token window
// ==========================================================================

/**
 * Build comprehensive story context with FULL story history
 * With 1M token context window, we include ALL previous content without truncation
 * Ensures proper continuation from exactly where the previous subchapter ended
 *
 * @param {number} targetChapter - Chapter to generate
 * @param {number} targetSubchapter - Subchapter to generate
 * @param {string} pathKey - Path key for branching
 * @param {Array} choiceHistory - Chapter-level decision history
 * @param {Array} branchingChoices - Intra-subchapter branching choices for true infinite branching
 */
async function buildStoryContext(targetChapter, targetSubchapter, pathKey, choiceHistory = [], branchingChoices = []) {
  // Ensure service is initialized and has loaded story from storage
  if (!this.generatedStory) {
    console.log('[StoryGenerationService] Service not initialized, loading story from storage...');
    await this.init();
  }

  // Analyze player's path personality for narrative consistency
  // Use dynamic LLM-based classification for richer personality insights
  // Falls back to keyword-based analysis if LLM fails
  // Off the critical path. This awaited a full LLM round trip FIRST, before a
  // single prompt block was assembled, so every cache miss put an extra request
  // in front of the scene the player is waiting on — to choose an adjective. Use
  // whatever classification is already in hand, fall back to the synchronous
  // keyword analyzer, and warm the richer one for next time.
  const pathPersonality = this._cachedPersonalityFor(choiceHistory)
    || this._analyzePathPersonality(choiceHistory);
  this._refreshPersonalityInBackground(choiceHistory);
  this.pathPersonality = pathPersonality;

  // Build cumulative decision consequences
  const decisionConsequences = this._buildDecisionConsequences(choiceHistory);

  const context = {
    foundation: this._buildFoundationContext(),
    previousChapters: [],
    playerChoices: [],
    currentPosition: {
      chapter: targetChapter,
      subchapter: targetSubchapter,
      pathKey,
    },
    establishedFacts: [], // Track facts that must remain consistent
    pathPersonality, // Player's cumulative decision pattern
    decisionConsequences, // Ongoing effects of choices
    narrativeThreads: [], // Active story threads to maintain
  };

  // Branching narrative path formatting helper.
  // Our stored `secondChoice` is expected to be the full key (e.g., "1B-2C").
  // Logging it as `${firstChoice}-${secondChoice}` can produce confusing doubles like "1B-1B-2C".
  const formatBranchingPath = (firstChoice, secondChoice) => {
    const first = String(firstChoice || '').trim();
    const second = String(secondChoice || '').trim();
    if (!first && !second) return null;
    if (first && second && second.startsWith(`${first}-`)) return second;
    return first && second ? `${first}-${second}` : (second || first);
  };

  // Add Chapter 1A content (static) - FULL TEXT
  // Note: Only 1A is static; 1B and 1C are dynamically generated
  const chapter1AEntry = getStoryEntry('001A', 'ROOT');
  if (chapter1AEntry) {
    // Check if we have branching choices for 001A - use REALIZED narrative
    const branchingChoice1A = branchingChoices.find(bc => bc.caseNumber === '001A');
    let narrativeText1A = chapter1AEntry.narrative; // Default to canonical

    if (branchingChoice1A && chapter1AEntry.branchingNarrative) {
      // Build the ACTUAL narrative the player experienced
      narrativeText1A = buildRealizedNarrative(
        chapter1AEntry.branchingNarrative,
        branchingChoice1A.firstChoice,
        branchingChoice1A.secondChoice
      );
      console.log(`[StoryGenerationService] Using realized narrative for 001A: path ${formatBranchingPath(branchingChoice1A.firstChoice, branchingChoice1A.secondChoice)}`);
    }

    context.previousChapters.push({
      chapter: 1,
      subchapter: 1,
      pathKey: 'ROOT',
      title: chapter1AEntry.title || 'Chapter 1.1',
      narrative: narrativeText1A,
      decision: chapter1AEntry.decision || null,
      pathDecisions: chapter1AEntry.pathDecisions || null, // Store path-specific decisions for proper lookup
      chapterSummary: chapter1AEntry.chapterSummary || null,
      narrativeThreads: Array.isArray(chapter1AEntry.narrativeThreads) ? chapter1AEntry.narrativeThreads : [],
      branchingPath: branchingChoice1A ? formatBranchingPath(branchingChoice1A.firstChoice, branchingChoice1A.secondChoice) : null,
      isRecent: true, // Mark as recent to include full text
    });
  }

  // Add Chapter 1B and 1C (dynamically generated) - FULL TEXT
  // These are loaded from generated storage just like chapters 2+
  // IMPORTANT: Only include them when generating chapters AFTER Chapter 1.
  // For Chapter 1 generation, current-chapter logic below handles prior subchapters.
  if (targetChapter > 1) {
    for (let sub = 2; sub <= SUBCHAPTERS_PER_CHAPTER; sub++) {
      const caseNum = formatCaseNumber(1, sub);
      const entry = await this.getGeneratedEntryAsync(caseNum, 'ROOT');
      if (entry) {
        // Check if we have branching choices for this case - use REALIZED narrative
        const branchingChoice = branchingChoices.find(bc => bc.caseNumber === caseNum);
        let narrativeText = entry.narrative; // Default to canonical

        if (branchingChoice && entry.branchingNarrative) {
          narrativeText = buildRealizedNarrative(
            entry.branchingNarrative,
            branchingChoice.firstChoice,
            branchingChoice.secondChoice
          );
          log.debug('StoryGenerationService', `Using realized narrative for ${caseNum}: path ${formatBranchingPath(branchingChoice.firstChoice, branchingChoice.secondChoice)}`);
        } else if (!narrativeText && entry.branchingNarrative) {
          narrativeText = buildRealizedNarrative(entry.branchingNarrative, '1A', '1A-2A');
          console.warn(`[StoryGenerationService] No recorded branch for ${caseNum}; using default path 1A-2A for context.`);
        }

        if (!narrativeText) {
          console.warn(`[StoryGenerationService] ${caseNum} has no usable narrative; it will be missing from the story context.`);
        }
        if (narrativeText) {
          context.previousChapters.push({
            chapter: 1,
            subchapter: sub,
            pathKey: 'ROOT',
            title: entry.title || `Chapter 1.${sub}`,
            narrative: narrativeText,
            decision: entry.decision || null,
            pathDecisions: entry.pathDecisions || null,
            chapterSummary: entry.chapterSummary || null,
            narrativeThreads: Array.isArray(entry.narrativeThreads) ? entry.narrativeThreads : [],
            branchingPath: branchingChoice ? formatBranchingPath(branchingChoice.firstChoice, branchingChoice.secondChoice) : null,
            isRecent: true,
          });
        }
      } else {
        console.warn(`[StoryGenerationService] Missing chapter 1.${sub} (${caseNum}) - may need to be generated`);
      }
    }
  }

  for (let ch = 2; ch < targetChapter; ch++) {
    const chapterPathKey = this._getPathKeyForChapter(ch, choiceHistory);
    for (let sub = 1; sub <= SUBCHAPTERS_PER_CHAPTER; sub++) {
      const caseNum = formatCaseNumber(ch, sub);
      const entry = await this.getGeneratedEntryAsync(caseNum, chapterPathKey);
      if (entry) {
        const branchingChoice = branchingChoices.find(bc => bc.caseNumber === caseNum);
        let narrativeText = entry.narrative;

        if (branchingChoice && entry.branchingNarrative) {
          narrativeText = buildRealizedNarrative(
            entry.branchingNarrative,
            branchingChoice.firstChoice,
            branchingChoice.secondChoice
          );
          log.debug('StoryGenerationService', `Using realized narrative for ${caseNum}: path ${formatBranchingPath(branchingChoice.firstChoice, branchingChoice.secondChoice)}`);
        } else if (!narrativeText && entry.branchingNarrative) {
          narrativeText = buildRealizedNarrative(entry.branchingNarrative, '1A', '1A-2A');
          console.warn(`[StoryGenerationService] No recorded branch for ${caseNum}; using default path 1A-2A for context.`);
        }

        if (!narrativeText) {
          console.warn(`[StoryGenerationService] ${caseNum} has no usable narrative; it will be missing from the story context.`);
        }
        if (narrativeText) {
          context.previousChapters.push({
            chapter: ch,
            subchapter: sub,
            pathKey: chapterPathKey,
            title: entry.title || `Chapter ${ch}.${sub}`,
            narrative: narrativeText,
            chapterSummary: entry.chapterSummary || null,
            narrativeThreads: Array.isArray(entry.narrativeThreads) ? entry.narrativeThreads : [],
            decision: entry.decision || null,
            pathDecisions: entry.pathDecisions || null,
            branchingPath: branchingChoice ? formatBranchingPath(branchingChoice.firstChoice, branchingChoice.secondChoice) : null,
            isRecent: true,
          });
        }
      } else {
        console.warn(`[StoryGenerationService] Missing chapter ${ch}.${sub} (${caseNum}) for path ${chapterPathKey}`);
      }
    }
  }

  if (targetSubchapter > 1) {
    for (let sub = 1; sub < targetSubchapter; sub++) {
      const caseNum = formatCaseNumber(targetChapter, sub);

      if (targetChapter === 1 && sub === 1) {
        continue;
      }
      const entry = await this.getGeneratedEntryAsync(caseNum, pathKey);

      if (entry) {
        const branchingChoice = branchingChoices.find(bc => bc.caseNumber === caseNum);
        let narrativeText = entry.narrative;

        if (branchingChoice && entry.branchingNarrative) {
          narrativeText = buildRealizedNarrative(
            entry.branchingNarrative,
            branchingChoice.firstChoice,
            branchingChoice.secondChoice
          );
          log.debug('StoryGenerationService', `Using realized narrative for ${caseNum}: path ${formatBranchingPath(branchingChoice.firstChoice, branchingChoice.secondChoice)}`);
        } else if (!narrativeText && entry.branchingNarrative) {
          narrativeText = buildRealizedNarrative(entry.branchingNarrative, '1A', '1A-2A');
          console.warn(`[StoryGenerationService] No recorded branch for ${caseNum}; using default path 1A-2A for context.`);
        }

        if (!narrativeText) {
          console.warn(`[StoryGenerationService] ${caseNum} has no usable narrative; it will be missing from the story context.`);
        }
        if (narrativeText) {
          context.previousChapters.push({
            chapter: targetChapter,
            subchapter: sub,
            pathKey,
            title: entry.title || `Chapter ${targetChapter}.${sub}`,
            narrative: narrativeText,
            chapterSummary: entry.chapterSummary || null,
            narrativeThreads: Array.isArray(entry.narrativeThreads) ? entry.narrativeThreads : [],
            decision: entry.decision || null,
            pathDecisions: entry.pathDecisions || null,
            branchingPath: branchingChoice ? formatBranchingPath(branchingChoice.firstChoice, branchingChoice.secondChoice) : null,
            isRecent: true,
          });
        }
      } else {
        console.warn(`[StoryGenerationService] Missing current chapter ${targetChapter}.${sub} (${caseNum})`);
      }
    }
  }

  // Log context size for debugging
  const totalNarrativeChars = context.previousChapters.reduce(
    (sum, ch) => sum + (ch.narrative?.length || 0), 0
  );
  log.debug('StoryGenerationService', `Context built: ${context.previousChapters.length} subchapters, ${totalNarrativeChars} chars`);
  if (context.previousChapters.length === 0) {
    console.warn('[StoryGenerationService] WARNING: No previous chapters found! Story context may be empty.');
  }

  // Add choice history (including title/focus for LLM prompt context)
  context.playerChoices = choiceHistory.map(choice => ({
    chapter: this._extractChapterFromCase(choice.caseNumber),
    optionKey: choice.optionKey,
    optionTitle: choice.optionTitle || null,  // "Go to the wharf and investigate the warehouse"
    optionFocus: choice.optionFocus || null,  // "Prioritizes direct action over caution"
    timestamp: choice.timestamp,
  }));

  // Identify the most recent decision that affects the current chapter (Chapter N decision affects N+1)
  const lastDecision = (() => {
    const last = [...(choiceHistory || [])].reverse().find((c) => {
      const decisionChapter = this._extractChapterFromCase(c?.caseNumber);
      return decisionChapter === targetChapter - 1;
    });
    if (!last) return null;

    const consequence = DECISION_CONSEQUENCES[last.caseNumber]?.[last.optionKey];
    const decisionChapter = this._extractChapterFromCase(last.caseNumber);
    const decisionPathKey = this._getPathKeyForChapter(decisionChapter, choiceHistory);
    const decisionEntry = this.getGeneratedEntry(last.caseNumber, decisionPathKey) || getStoryEntry(last.caseNumber, 'ROOT');
    // Handle both legacy (decision) and new (pathDecisions) formats
    // Use player's actual branching path for path-specific decision lookup
    const decisionData = this._getPathDecisionData(decisionEntry, last.caseNumber, branchingChoices);
    const chosenOption = decisionData?.options?.find((o) => o.key === last.optionKey)
      || (last.optionKey === 'A' ? decisionData?.optionA : decisionData?.optionB)
      || null;
    const otherOption = decisionData?.options?.find((o) => o.key !== last.optionKey)
      || (last.optionKey === 'A' ? decisionData?.optionB : decisionData?.optionA)
      || null;

    // Prefer stored title/focus from choice history (always available after decision),
    // fall back to looking it up from the decision entry
    return {
      caseNumber: last.caseNumber,
      chapter: decisionChapter,
      optionKey: last.optionKey,
      immediate: consequence?.immediate || chosenOption?.focus || last.optionFocus || `Chose option ${last.optionKey}`,
      ongoing: consequence?.ongoing || [],
      chosenTitle: last.optionTitle || chosenOption?.title || null,
      chosenFocus: last.optionFocus || chosenOption?.focus || null,
      chosenStats: chosenOption?.stats || null,
      otherTitle: otherOption?.title || null,
      otherFocus: otherOption?.focus || null,
    };
  })();

  context.lastDecision = lastDecision;

  // Extract established facts from generated content
  context.establishedFacts = this._extractEstablishedFacts(context.previousChapters);

  // RETIRED LEDGER, kept only for saves written before the schema change.
  // `consistencyFacts` was removed from the output schemas, so the model no
  // longer emits any and every branch of this is a no-op on a current save. The
  // consistency spine is the Under-Map now: revealed node truths and sealed
  // beliefs, injected as hard canon by _buildContinuityAnchorSection. Do not
  // re-wire this; extend the anchors instead.
  const persistedFacts = this._getRelevantPersistedConsistencyFacts(pathKey);
  if (persistedFacts.length > 0) {
    context.establishedFacts = [
      ...new Set([...(context.establishedFacts || []), ...persistedFacts]),
    ];
  }

  // Extract active narrative threads that must be maintained
  context.narrativeThreads = this._extractNarrativeThreads(context.previousChapters);

  return context;
}

/**
 * Build foundation context from story bible
 */
function _buildFoundationContext() {
  return {
    protagonist: ABSOLUTE_FACTS.protagonist,
    antagonist: ABSOLUTE_FACTS.antagonist,
    setting: ABSOLUTE_FACTS.setting,
  };
}

/**
 * Extract key facts from previous chapters for consistency
 */
function _extractEstablishedFacts(chapters) {
  const facts = [];

  // Add base consistency rules
  facts.push(...CONSISTENCY_RULES);

  // Extract facts from generated content
  for (const ch of chapters) {
    if (ch.consistencyFacts) {
      facts.push(...ch.consistencyFacts);
    }
  }

  return [...new Set(facts)]; // Remove duplicates
}

/**
 * Extract scene state from the immediately previous subchapter
 * This gives the LLM a precise snapshot of where we are in the story
 */
function _extractSceneState(previousChapters, currentChapter, currentSubchapter) {
  if (!previousChapters || previousChapters.length === 0) {
    return null;
  }

  // Find the immediately previous subchapter
  let prevChapter, prevSubchapter;
  if (currentSubchapter > 1) {
    prevChapter = currentChapter;
    prevSubchapter = currentSubchapter - 1;
  } else {
    prevChapter = currentChapter - 1;
    prevSubchapter = 3;
  }

  const prevEntry = previousChapters.find(
    ch => ch.chapter === prevChapter && ch.subchapter === prevSubchapter
  );

  if (!prevEntry?.narrative) {
    return null;
  }

  const narrative = prevEntry.narrative;

  // Extract the last 2-3 paragraphs for immediate context
  const paragraphs = narrative.split(/\n\n+/).filter(p => p.trim().length > 50);
  const lastParagraphs = paragraphs.slice(-3).join('\n\n');

  // Extract the very last sentence for exact continuation point
  const sentences = narrative.match(/[^.!?]+[.!?]+/g) || [];
  const lastSentence = sentences.slice(-1)[0]?.trim() || '';

  // Try to infer current location from narrative
  // Fix: Collect ALL matches from ALL patterns, then take the one that appears LAST in the narrative
  const locationPatterns = [
    /(?:at|in|inside|outside|near|entered|stepped into|arrived at|back to|returned to|reached|walked into|drove to|pulled up to|stood (?:in|outside|at)|was (?:in|at)|found himself (?:in|at)|doors of|through the doors of)\s+(?:the\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:'s)?(?:\s+(?:Bar|Office|Diner|House|Building|Station|Prison|Warehouse|Wharf|Docks|Penthouse|Estate|Alley|Street|Exchange|Cafe|Club|Hotel|Motel|Shop|Store|Market|Tavern|Pub|Restaurant|Garage|Lot|Plaza|Tower|Complex|Facility|Archive|Annex|Viaduct))?)/g,
    /(?:the\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:'s)?)\s+(?:Bar|Office|Diner|Warehouse|Wharf|Penthouse|Estate|Cafe|Club|Tavern|Pub|Restaurant|Archive|Exchange)/gi,
    /Tully's Bar/gi,
    /Marden Civic Archive/gi,
    /Civic Archive/gi,
    /Marden Records Annex/gi,
    /Cantwell Viaduct/gi,
    /Underbridge Market/gi,
    /Perrin's Penthouse/gi,
    /Fulton Exchange/gi,
    /(?:the\s+)?(?:old\s+)?warehouse/gi,
  ];

  let currentLocation = 'Unknown location';
  let latestPosition = -1;

  for (const pattern of locationPatterns) {
    const matches = [...narrative.matchAll(pattern)];
    for (const match of matches) {
      if (match.index > latestPosition) {
        latestPosition = match.index;
        currentLocation = match[1] || match[0];
      }
    }
  }

  // Find the LAST time-of-day mention in the scene so closing time wins over opening time.
  const timePatterns = {
    morning: /\b(morning|dawn|sunrise|breakfast|early light)\b/gi,
    afternoon: /\b(afternoon|midday|noon|lunch)\b/gi,
    evening: /\b(evening|dusk|sunset|dinner)\b/gi,
    night: /\b(night|midnight|dark|neon|streetlights|late)\b/gi,
  };

  let timeOfDay = 'night';
  let latestTimeAt = -1;
  for (const [time, pattern] of Object.entries(timePatterns)) {
    for (const m of narrative.matchAll(pattern)) {
      if (m.index > latestTimeAt) {
        latestTimeAt = m.index;
        timeOfDay = time;
      }
    }
  }

  const canonicalCharacters = ['Ray', 'Coyle', 'Margot', 'Perrin'];
  const presentCharacters = canonicalCharacters.filter(name =>
    new RegExp(`\\b${name}\\b`, 'i').test(lastParagraphs)
  );

  const emotionPatterns = {
    angry: /\b(anger|furious|rage|fist|clenched|seething)\b/i,
    tired: /\b(tired|exhausted|weary|drained|heavy)\b/i,
    tense: /\b(tense|nervous|anxious|tight|coiled)\b/i,
    determined: /\b(determined|resolved|focused|steel)\b/i,
    suspicious: /\b(suspicious|wary|distrustful|watching)\b/i,
    shocked: /\b(shocked|stunned|reeling|disbelief)\b/i,
  };

  const protagonistState = [];
  for (const [emotion, pattern] of Object.entries(emotionPatterns)) {
    if (pattern.test(lastParagraphs)) {
      protagonistState.push(emotion);
    }
  }

  return {
    location: currentLocation,
    timeOfDay,
    storyDay: prevChapter,
    presentCharacters,
    jackEmotionalState: protagonistState.length > 0 ? protagonistState : ['focused'],
    lastParagraphs,
    lastSentence,
    previousTitle: prevEntry.title,
  };
}

/**
 * Track what each character knows — prevents premature information leaks in Chapter 1
 * without falsely claiming Ray is ignorant of the Under-Map in Chapters 2-12.
 */
function _buildCharacterKnowledgeTracker(previousChapters, currentChapter = null) {
  const revealChapter = REVEAL_TIMING?.underMap?.firstUndeniable?.chapter || 1;
  const revealSubchapter = REVEAL_TIMING?.underMap?.firstUndeniable?.subchapter || DECISION_SUBCHAPTER;
  const revealLabel = REVEAL_TIMING?.underMap?.firstUndeniable?.label || `${revealChapter}${formatSubchapterLabel(revealSubchapter)}`;
  const effectiveChapter = Number.isFinite(currentChapter)
    ? currentChapter
    : Math.max(1, ...(previousChapters || []).map((c) => Number(c?.chapter) || 1));

  const doesNotKnow = [
    "Margot Perrin's full agenda and constraints",
  ];
  if (effectiveChapter <= revealChapter) {
    doesNotKnow.unshift(`That the Under-Map is undeniably real (first undeniable reveal at end of ${revealLabel})`);
  }

  const knowledge = {
    protagonist: {
      knows: [],
      suspects: [],
      doesNotKnow,
    },
    antagonist: {
      knows: ['Far more about the Under-Map than Ray', "Ray's likely routes and choices"],
      suspects: [],
    },
  };

  const revelationPatterns = [
    { pattern: /(?:Ray|Coyle) (?:learned|discovered|realized|found out|understood) (?:that )?(.+?)[.!]/gi, target: 'protagonist', type: 'knows' },
    { pattern: /(?:Ray|Coyle) (?:suspected|wondered if|began to think|considered) (?:that )?(.+?)[.!]/gi, target: 'protagonist', type: 'suspects' },
    { pattern: /(?:Margot|Perrin) (?:revealed|showed|told|exposed) (?:that )?(.+?)[.!]/gi, target: 'protagonist', type: 'knows' },
    { pattern: /(?:told|revealed to|confessed to|admitted to) (?:Ray|Coyle) (?:that )?(.+?)[.!]/gi, target: 'protagonist', type: 'knows' },
  ];

  for (const ch of previousChapters || []) {
    if (!ch.narrative) continue;
    for (const { pattern, target, type } of revelationPatterns) {
      for (const match of ch.narrative.matchAll(pattern)) {
        if (match[1] && match[1].length < 200) {
          knowledge[target][type].push(`Ch${ch.chapter}.${ch.subchapter}: ${match[1].trim()}`);
        }
      }
    }
  }

  for (const char of Object.keys(knowledge)) {
    knowledge[char].knows = [...new Set(knowledge[char].knows)].slice(-20);
    knowledge[char].suspects = [...new Set(knowledge[char].suspects)].slice(-10);
  }

  // Legacy alias for any test or caller checking knowledge.jack
  knowledge.jack = knowledge.protagonist;
  knowledge.victoria = knowledge.antagonist;
  return knowledge;
}

/**
 * Track evidence and items Ray has collected
 */
function _extractEvidenceInventory(previousChapters) {
  const evidence = [];
  const evidencePatterns = [
    /(?:Ray|Coyle) (?:took|grabbed|pocketed|kept|collected|received|found) (?:the |a )?(.+?(?:dead\s+letter|letter|envelope|photo|document|file|key|card|note|paper|folder|token|map|printout|plat|clipping))/gi,
    /(?:handed|gave|passed) (?:Ray|Coyle) (?:the |a )?(.+?(?:dead\s+letter|letter|envelope|photo|document|file|key|card|note|paper|folder|token|map|printout|plat|clipping))/gi,
    /black envelope/gi,
    /wax seal/gi,
    /silver ink/gi,
    /\bglyph\b/gi,
  ];

  for (const ch of previousChapters || []) {
    if (!ch.narrative) continue;
    for (const pattern of evidencePatterns) {
      for (const match of ch.narrative.matchAll(pattern)) {
        const item = match[1] || match[0];
        if (item && item.length < 100) {
          evidence.push({
            item: item.trim(),
            foundIn: `Chapter ${ch.chapter}.${ch.subchapter}`,
          });
        }
      }
    }
  }

  const seen = new Set();
  return evidence.filter(e => {
    const key = e.item.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(-15);
}

/**
 * Extract character dialogue history for Margot Perrin voice consistency.
 */
function _extractCharacterDialogueHistory(previousChapters) {
  const characterDialogue = {
    'Margot Perrin': { lines: [], patterns: [], count: 0 },
  };

  const speakerPatterns = [
    { name: 'Margot Perrin', patterns: [/(?:Margot|Perrin)\s+said/i, /"[^"]+"\s+Margot/i, /"[^"]+"\s+Perrin/i] },
  ];

  for (const ch of previousChapters || []) {
    if (!ch.narrative) continue;
    for (const match of ch.narrative.matchAll(/"([^"]+)"/g)) {
      const line = match[0];
      const lineContent = match[1];
      const lineIndex = match.index;
      const context = ch.narrative.slice(Math.max(0, lineIndex - 100), Math.min(ch.narrative.length, lineIndex + line.length + 100));

      for (const { name, patterns } of speakerPatterns) {
        if (patterns.some(p => p.test(context)) && lineContent.length > 10 && lineContent.length < 200) {
          characterDialogue[name].lines.push({
            line: lineContent,
            chapter: ch.chapter,
            subchapter: ch.subchapter,
          });
          characterDialogue[name].count++;
          break;
        }
      }
    }
  }

  const margotData = characterDialogue['Margot Perrin'];
  if (margotData.lines.length >= 3) {
    const allLines = margotData.lines.map(l => l.line).join(' ');
    if (/rule|must|cannot|boundary|promise/i.test(allLines)) {
      margotData.patterns.push('References rules and boundaries');
    }
    if (/pattern|map|route|path|line/i.test(allLines)) {
      margotData.patterns.push('Uses mapping/pattern metaphors');
    }
    margotData.lines = margotData.lines.slice(-5);
  }

  return characterDialogue;
}

function _buildDialogueHistorySection(dialogueHistory) {
  if (!dialogueHistory) return '';

  let section = `\n## CHARACTER VOICE HISTORY\n`;
  let hasAny = false;
  for (const [name, data] of Object.entries(dialogueHistory)) {
    if (!data?.lines?.length) continue;
    hasAny = true;
    section += `### ${name}\n`;
    if (data.patterns.length > 0) section += `Patterns: ${data.patterns.join('; ')}\n`;
    data.lines.forEach(l => {
      section += `- Ch${l.chapter}: "${l.line.slice(0, 100)}${l.line.length > 100 ? '...' : ''}"\n`;
    });
  }
  return hasAny ? section : '';
}

function _buildSceneStateSection(context, chapter, subchapter) {
  const sceneState = this._extractSceneState(
    context.previousChapters,
    chapter,
    subchapter
  );

  if (!sceneState) {
    return '';
  }

  let section = `STORY DAY: Day ${sceneState.storyDay} of 12\n`;
  section += `TIME: ${sceneState.timeOfDay}\n`;
  section += `LOCATION: ${sceneState.location}\n`;
  section += `RAY'S STATE: ${sceneState.jackEmotionalState.join(', ')}\n`;

  if (sceneState.presentCharacters.length > 0) {
    section += `CHARACTERS PRESENT: ${sceneState.presentCharacters.join(', ')}\n`;
  }

  section += `\nCONTINUING FROM "${sceneState.previousTitle}":\n`;
  section += `${sceneState.lastParagraphs}\n\n`;
  section += `EXACT LAST SENTENCE: "${sceneState.lastSentence}"\n`;
  section += `Pick up immediately after this sentence without recapping or repeating it.\n`;

  return section;
}

function _buildKnowledgeSection(context, currentChapter = null) {
  const chNum = Number.isFinite(currentChapter)
    ? currentChapter
    : context?.currentPosition?.chapter || null;
  const knowledge = this._buildCharacterKnowledgeTracker(context.previousChapters, chNum);
  const evidence = this._extractEvidenceInventory(context.previousChapters);

  let section = `WHAT RAY KNOWS:\n`;
  if (knowledge.protagonist.knows.length > 0) {
    knowledge.protagonist.knows.slice(-12).forEach(k => {
      section += `- ${k}\n`;
    });
  } else {
    section += `- Investigating the black envelope and Marden's missing records\n`;
  }

  if (knowledge.protagonist.suspects.length > 0) {
    section += `\nWHAT RAY SUSPECTS:\n`;
    knowledge.protagonist.suspects.slice(-8).forEach(k => {
      section += `- ${k}\n`;
    });
  }

  if (knowledge.protagonist.doesNotKnow.length > 0) {
    section += `\nWHAT RAY DOES NOT YET KNOW (do not reveal prematurely):\n`;
    knowledge.protagonist.doesNotKnow.forEach(k => {
      section += `- ${k}\n`;
    });
  }

  if (evidence.length > 0) {
    section += `\nEVIDENCE IN RAY'S POSSESSION:\n`;
    evidence.forEach(e => {
      section += `- ${e.item} (${e.foundIn})\n`;
    });
  }

  return section;
}

function _buildIndexedFacts(chapters) {
  const index = {
    byCharacter: new Map(),
    byChapter: new Map(),
    byType: new Map(),
    critical: [],
    recent: [],
  };

  index.critical.push(...CONSISTENCY_RULES.slice(0, 15));

  (chapters || []).forEach(ch => {
    if (!ch.consistencyFacts) return;

    ch.consistencyFacts.forEach(fact => {
      if (!index.byChapter.has(ch.chapter)) index.byChapter.set(ch.chapter, []);
      index.byChapter.get(ch.chapter).push(fact);

      const canonicalCharacters = ['Ray', 'Coyle', 'Margot', 'Perrin'];
      canonicalCharacters.forEach(char => {
        if (fact.toLowerCase().includes(char.toLowerCase())) {
          if (!index.byCharacter.has(char)) index.byCharacter.set(char, []);
          index.byCharacter.get(char).push(fact);
        }
      });

      // Index by type
      if (/\d+\s*(year|month|day|hour)/i.test(fact)) {
        if (!index.byType.has('timeline')) index.byType.set('timeline', []);
        index.byType.get('timeline').push(fact);
      }
      if (/meet|promise|agree|plan/i.test(fact)) {
        if (!index.byType.has('appointment')) index.byType.set('appointment', []);
        index.byType.get('appointment').push(fact);
      }
      if (/reveal|discover|learn|find out/i.test(fact)) {
        if (!index.byType.has('revelation')) index.byType.set('revelation', []);
        index.byType.get('revelation').push(fact);
      }
    });
  });

  // Track recent facts (last 2 chapters)
  const sortedChapters = [...chapters].sort((a, b) => {
    if (a.chapter !== b.chapter) return b.chapter - a.chapter;
    return b.subchapter - a.subchapter;
  });
  sortedChapters.slice(0, 6).forEach(ch => {
    if (ch.consistencyFacts) {
      index.recent.push(...ch.consistencyFacts);
    }
  });

  return index;
}

/**
 * Get relevant facts for a specific chapter/subchapter
 * Uses smart selection instead of dumping all facts
 */
function _getRelevantFacts(targetChapter, targetSubchapter, indexedFacts, context) {
  const relevantFacts = new Set();

  // Always include critical facts
  indexedFacts.critical.forEach(f => relevantFacts.add(f));

  // Include recent facts (high priority)
  indexedFacts.recent.slice(0, 10).forEach(f => relevantFacts.add(f));

  // Include facts from previous chapter (continuity)
  const prevChapterFacts = indexedFacts.byChapter.get(targetChapter - 1) || [];
  prevChapterFacts.forEach(f => relevantFacts.add(f));

  // Include facts from current chapter's previous subchapters
  if (targetSubchapter > 1) {
    const currChapterFacts = indexedFacts.byChapter.get(targetChapter) || [];
    currChapterFacts.forEach(f => relevantFacts.add(f));
  }

  // Include character-specific facts based on story arc
  const chapterArc = context.storyArc?.chapterArcs?.find(c => c.chapter === targetChapter);
  if (chapterArc?.innocentFeatured) {
    const characterFacts = indexedFacts.byCharacter.get(chapterArc.innocentFeatured) || [];
    characterFacts.forEach(f => relevantFacts.add(f));
  }

  // Include appointment/promise facts (must be tracked)
  const appointmentFacts = indexedFacts.byType.get('appointment') || [];
  appointmentFacts.slice(-5).forEach(f => relevantFacts.add(f));

  return [...relevantFacts].slice(0, 25); // Cap at 25 facts to manage token usage
}

export const contextMethods = {
  buildStoryContext,
  _buildFoundationContext,
  _extractEstablishedFacts,
  _extractSceneState,
  _buildCharacterKnowledgeTracker,
  _extractEvidenceInventory,
  _extractCharacterDialogueHistory,
  _buildDialogueHistorySection,
  _buildSceneStateSection,
  _buildKnowledgeSection,
  _buildIndexedFacts,
  _getRelevantFacts,
};
