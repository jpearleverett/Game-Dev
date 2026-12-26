import { llmService } from '../LLMService';
import { llmTrace, createTraceId } from '../../utils/llmTrace';
import { formatCaseNumber } from '../../data/storyContent';
import {
  buildMasterSystemPrompt,
  buildPathDecisionsSystemPrompt,
  CURATED_STYLE_EXEMPLARS,
  PATHDECISIONS_PROMPT_TEMPLATE,
} from './prompts';
import { fillTemplate } from './helpers';
import {
  DECISION_CONTENT_SCHEMA,
  DECISION_CONTENT_LAYER1_SCHEMA,
  PATHDECISIONS_ONLY_SCHEMA,
  STORY_CONTENT_SCHEMA,
  STORY_CONTENT_LAYER1_SCHEMA,
  SECOND_CHOICE_RESPONSES_SCHEMA,
} from './schemas';
import { TASK_THINKING_LEVELS } from '../../constants/gemini';
import {
  DECISION_SUBCHAPTER,
  MAX_RETRIES,
  MIN_WORDS_PER_SUBCHAPTER,
  SUBCHAPTERS_PER_CHAPTER,
  TOTAL_CHAPTERS,
} from './constants';
import { ABSOLUTE_FACTS, BANNED_AI_NAMES, GENERATION_CONFIG, STORY_STRUCTURE } from '../../data/storyBible';
import { normalizeVisualBeat } from '../../data/visualBible';
import { saveGeneratedChapter } from '../../storage/generatedStoryStorage';
import { underMapGenerationSignature } from '../../utils/underMapGeneration';

// ==========================================================================
// TWO-PASS DECISION GENERATION
// ==========================================================================

const normalizeBranchingChoice = (choice) => {
  if (!choice || typeof choice !== 'object') return null;

  let firstChoice = String(choice.firstChoice || '').trim().toUpperCase();
  let secondChoice = String(choice.secondChoice || choice.path || '').trim().toUpperCase();

  if (!firstChoice && /^1[ABC]-2[ABC]$/.test(secondChoice)) {
    [firstChoice] = secondChoice.split('-');
  }

  if (/^2[ABC]$/.test(secondChoice) && /^1[ABC]$/.test(firstChoice)) {
    secondChoice = `${firstChoice}-${secondChoice}`;
  }

  const dupMatch = secondChoice.match(/^(1[ABC])-(1[ABC]-2[ABC])$/);
  if (dupMatch) {
    secondChoice = dupMatch[2];
  }

  if (!/^1[ABC]$/.test(firstChoice) && /^1[ABC]-2[ABC]$/.test(secondChoice)) {
    [firstChoice] = secondChoice.split('-');
  }

  if (!/^1[ABC]$/.test(firstChoice) || !/^1[ABC]-2[ABC]$/.test(secondChoice)) {
    return null;
  }

  return {
    ...choice,
    firstChoice,
    secondChoice,
  };
};

/**
 * Synthesizes the canonical read-through (opening + 1A + 1A-2A) that validation,
 * word counts, prior-chapter context and the stored entry all read.
 */
const ensureCanonicalNarrative = (content) => {
  if (!content) return content;
  const hasNarrative = typeof content.narrative === 'string' && content.narrative.trim().length > 0;
  if (hasNarrative || !content.branchingNarrative) return content;

  const bn = content.branchingNarrative;
  const parts = [];
  if (bn.opening?.text) parts.push(bn.opening.text);
  const firstOption = bn.firstChoice?.options?.find(o => o.key === '1A')
    || bn.firstChoice?.options?.[0];
  if (firstOption?.response) parts.push(firstOption.response);
  const firstKey = String(firstOption?.key || '1A').toUpperCase();
  const secondGroup = bn.secondChoices?.find(sc => String(sc.afterChoice || '').toUpperCase() === firstKey)
    || bn.secondChoices?.find(sc => String(sc.afterChoice || '').toUpperCase() === '1A')
    || bn.secondChoices?.[0];
  const secondOption = secondGroup?.options?.find(o => String(o.key || '').toUpperCase() === `${firstKey}-2A`)
    || secondGroup?.options?.find(o => String(o.key || '').toUpperCase() === '2A')
    || secondGroup?.options?.[0];
  if (secondOption?.response) parts.push(secondOption.response);
  content.narrative = parts.join('\n\n');
  return content;
};

const normalizeBranchingChoices = (choices = []) => {
  if (!Array.isArray(choices)) return [];
  return choices
    .map(normalizeBranchingChoice)
    .filter(Boolean);
};

// ==========================================================================
// GENERATION CONCURRENCY CONTROL
// ==========================================================================

async function _waitForGenerationSlot(generationKey, isUserFacing = false) {
  return new Promise((resolve, reject) => {
    this.generationWaitQueue.push({ resolve, reject, key: generationKey, isUserFacing });
    console.log(`[StoryGenerationService] Generation ${generationKey} queued${isUserFacing ? ' (USER-FACING)' : ''} (${this.generationWaitQueue.length} waiting, ${this.activeGenerationCount}/${this.maxConcurrentGenerations} active)`);
  });
}

async function _acquireGenerationSlot(generationKey, isUserFacing = false) {
  const MAX_QUEUE_SIZE = 6;
  if (this.generationWaitQueue.length >= MAX_QUEUE_SIZE) {
    if (isUserFacing) {
      // Never reject a player waiting on a live screen: evict the oldest speculative background waiter instead.
      const bgIdx = this.generationWaitQueue.findIndex((w) => !w.isUserFacing);
      if (bgIdx >= 0) {
        const [evicted] = this.generationWaitQueue.splice(bgIdx, 1);
        console.warn(`[StoryGenerationService] Evicting background waiter ${evicted.key} to make room for user-facing ${generationKey}`);
        evicted.reject(new Error('Generation queue full - evicted by user-facing request'));
      }
    } else {
      console.warn(`[StoryGenerationService] Queue full (${this.generationWaitQueue.length} waiting), rejecting background ${generationKey}`);
      throw new Error('Generation queue full - try again later');
    }
  }

  if (this.activeGenerationCount < this.maxConcurrentGenerations) {
    this.activeGenerationCount++;
    console.log(`[StoryGenerationService] Acquired slot for ${generationKey} (${this.activeGenerationCount}/${this.maxConcurrentGenerations} active)`);
    return;
  }

  await this._waitForGenerationSlot(generationKey, isUserFacing);
  this.activeGenerationCount++;
  console.log(`[StoryGenerationService] Acquired slot after wait for ${generationKey} (${this.activeGenerationCount}/${this.maxConcurrentGenerations} active)`);
}

function _releaseGenerationSlot(generationKey) {
  this.activeGenerationCount = Math.max(0, this.activeGenerationCount - 1);
  console.log(`[StoryGenerationService] Released slot for ${generationKey} (${this.activeGenerationCount}/${this.maxConcurrentGenerations} active, ${this.generationWaitQueue.length} waiting)`);

  if (this.generationWaitQueue.length > 0) {
    let nextIndex = this.generationWaitQueue.findIndex((w) => w.isUserFacing);
    if (nextIndex < 0) nextIndex = 0;
    const [next] = this.generationWaitQueue.splice(nextIndex, 1);
    console.log(`[StoryGenerationService] Unblocking queued generation: ${next.key}${next.isUserFacing ? ' (USER-FACING)' : ''}`);
    next.resolve();
  }
}

// ==========================================================================
// GENERATION AND VALIDATION
// ==========================================================================

/**
 * Generate a single subchapter with validation
 * Now integrates Story Arc Planning and Chapter Outlines for 100% consistency
 * Decision points use two-pass generation to ensure complete, contextual choices
 */
async function generateSubchapter(chapter, subchapter, pathKey, choiceHistory = [], options = {}) {
  if (!llmService.isConfigured()) {
    throw new Error('LLM Service not configured. Please set an API key in settings.');
  }

  // Only Chapter 1A is static; 1B and 1C are dynamically generated like all other B/C subchapters
  if (chapter === 1 && subchapter === 1) {
    throw new Error('Chapter 1A uses static content and should not be generated.');
  }

  const caseNumber = formatCaseNumber(chapter, subchapter);

  // IMPORTANT: Use the cumulative branch key for this chapter, derived from choiceHistory.
  // The incoming pathKey may be a legacy "A"/"B" token; we do not trust it for storage keys.
  const effectivePathKey = this._getPathKeyForChapter(chapter, choiceHistory);
  const refreshKey = options?.refreshKey ? String(options.refreshKey).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) : '';
  const generationKey = refreshKey
    ? `${caseNumber}_${effectivePathKey}_refresh_${refreshKey}`
    : `${caseNumber}_${effectivePathKey}`;
  const traceId = options?.traceId || createTraceId(`sg_${caseNumber}_${pathKey}`);
  const reason = options?.reason || 'unspecified';

  // CRITICAL: Distinguish between user-facing and background generation
  // User-facing = player is actively waiting (clicked Continue)
  // Background = prefetching for future use
  // If user-facing, we NEVER show fallback - we throw errors and let UI handle retry
  // Already threaded through by callers; until now it only affected logging and
  // never the slot queue, so a player at a gate still waited behind speculation.
  const isUserFacing = options?.isUserFacing || false;

  // TRUE INFINITE BRANCHING: Get player's actual choices within subchapters
  // This tracks which path the player took through branching narratives (e.g., "1B" -> "1B-2C")
  // Used to build the "realized narrative" for context - what the player actually experienced
  const branchingChoices = normalizeBranchingChoices(options?.branchingChoices || []);
  const requestUnderMap = options?.underMap || null;
  const forceRegenerate = !!options?.forceRegenerate;
  // What the CALLER actually needs, as opposed to the blunt "regenerate anyway":
  // an entry written against at least this Under-Map state. Supplied by the
  // freshness-gated call sites (the CONNECT gate and the THEORY cross).
  const requiredUnderMapSignature = options?.requiredUnderMapSignature || null;

  // Deduplication: return the in-flight promise for this exact content.
  // A pending generation is only stale once it has actually settled without
  // being cleaned up, or has outlived the hard generation timeout. The previous
  // 3-minute age cut discarded live generations (LLMService alone allows 300s
  // per attempt), and the next request for that key started a SECOND real
  // generation of the same scene, consuming the other slot.
  const MAX_PENDING_AGE_MS = 11 * 60 * 1000; // matches GENERATION_TIMEOUT_MS
  if (this.pendingGenerations.has(generationKey)) {
    const cachedPromise = this.pendingGenerations.get(generationKey);
    const promiseAge = Date.now() - (cachedPromise._createdAt || 0);

    if (cachedPromise._settled || promiseAge > MAX_PENDING_AGE_MS) {
      // Promise is stale - likely hung or failed silently. Remove it and create a new one.
      console.warn(`[StoryGenerationService] Pending generation for ${generationKey} is stale (${Math.round(promiseAge / 1000)}s old). Discarding and retrying.`);
      llmTrace('StoryGenerationService', traceId, 'generation.dedupe.stale', {
        generationKey,
        caseNumber,
        pathKey,
        ageMs: promiseAge,
        reason
      }, 'warn');
      this.pendingGenerations.delete(generationKey);
      // Fall through to create a new generation
    } else {
      // Promise is still fresh - reuse it
      console.log(`[StoryGenerationService] Reusing pending generation for ${generationKey}`);
      llmTrace('StoryGenerationService', traceId, 'generation.dedupe.hit', { generationKey, caseNumber, pathKey, reason }, 'debug');
      return cachedPromise;
    }
  }

  // Whether this call actually holds a slot, so the outer finally releases
  // exactly the slots it took. _releaseGenerationSlot is not idempotent: it
  // decrements the active count and unblocks a queued generation, so releasing
  // one that was never acquired lets more than maxConcurrentGenerations run.
  let holdsSlot = false;

  const generationPromise = (async () => {
    // Acquire a generation slot (waits if at capacity)
    await this._acquireGenerationSlot(generationKey, isUserFacing);
    holdsSlot = true;

    // Now that we have the slot, another request may have produced this content
    // while we waited. `forceRegenerate` used to skip this check outright, which
    // is how a player waiting at a gate was handed a fresh 25s generation two
    // milliseconds after an equivalent scene landed in the cache. What the gate
    // actually requires is not "regenerate no matter what" but "an entry written
    // against at least this Under-Map state", so ask that question instead.
    const satisfiesRequirement = (candidate) => {
      if (!candidate) return false;
      if (!requiredUnderMapSignature) return !forceRegenerate;
      return candidate.underMapSignature === requiredUnderMapSignature;
    };
    const candidateAfterWait = await this.getGeneratedEntryAsync(caseNumber, effectivePathKey);
    const existingAfterWait = satisfiesRequirement(candidateAfterWait) ? candidateAfterWait : null;
    if (existingAfterWait) {
      console.log(`[StoryGenerationService] Content already exists after wait for ${generationKey}, skipping generation`);
      llmTrace('StoryGenerationService', traceId, 'generation.skip.existsAfterWait', {
        generationKey,
        caseNumber,
        pathKey: effectivePathKey,
      }, 'info');
      return existingAfterWait;
    }

    const isDecisionPoint = subchapter === DECISION_SUBCHAPTER;
    // Kept only as a fallback for prompt-assembly callers that have no context.
    // The authoritative per-request copies live on `context` (see below), because
    // two generations run concurrently and would overwrite these.
    this.currentBranchingChoices = branchingChoices;
    this.currentUnderMap = requestUnderMap;
    llmTrace('StoryGenerationService', traceId, 'generation.start', {
      generationKey,
      caseNumber,
      chapter,
      subchapter,
      isDecisionPoint,
      pathKey,
      choiceHistoryLength: choiceHistory?.length || 0,
      forceRegenerate,
      reason,
    }, 'info');

    // ========== NEW: Story Arc Planning Integration ==========
    // Ensure we have the global story arc for narrative consistency
    await this.ensureStoryArc(choiceHistory);

    // Periodic cleanup of in-memory Maps to prevent leaks in long sessions
    // Run at the start of each chapter (subchapter A) to avoid overhead
    if (subchapter === 1) {
      this.pruneInMemoryMaps(effectivePathKey, chapter);
    }

    // Ensure we have the chapter outline for seamless subchapter flow
    const chapterOutline = await this.ensureChapterOutline(chapter, choiceHistory);

    // ========== NEW: Dynamic Consequence Generation ==========
    // If this follows a decision, ensure we have generated consequences
    if (choiceHistory.length > 0) {
      // Keep gameplay fast: hydrate consequences without extra LLM calls.
      this._ensureDecisionConsequencesFast(choiceHistory);
      if (GENERATION_CONFIG.qualitySettings?.enableLLMDecisionConsequences) {
        // Optional, expensive improvement. Never block core narrative generation.
        this._ensureDecisionConsequences(choiceHistory).catch((e) => {
          console.warn('[StoryGenerationService] Background consequence generation failed:', e?.message);
        });
      }
    }

    // Build comprehensive context (now includes story arc and chapter outline)
    // TRUE INFINITE BRANCHING: Pass branchingChoices to build realized narrative from player's actual path
    const branchingChoicesForContext = branchingChoices || [];
    console.log(`[StoryGenerationService] 📖 Building context for ${caseNumber}:`, {
      pathKey: effectivePathKey,
      branchingChoicesCount: branchingChoicesForContext.length,
      branchingChoices: branchingChoicesForContext.map(bc => `${bc.caseNumber}:${bc.firstChoice}->${bc.secondChoice}`).join(', ') || '(none)',
    });
    const context = await this.buildStoryContext(chapter, subchapter, effectivePathKey, choiceHistory, branchingChoices);

    // Apply thread normalization, capping, and archival to prevent state explosion
    if (context.narrativeThreads) {
      context.narrativeThreads = this._deduplicateThreads(context.narrativeThreads);
      context.narrativeThreads = this._capActiveThreads(context.narrativeThreads, 20);
      // Archive resolved threads to reduce memory while preserving callback potential
      context.narrativeThreads = this._archiveResolvedThreads(context.narrativeThreads, chapter);
    }

    // Add story arc and chapter outline to context
    context.storyArc = this.storyArc;
    context.chapterOutline = chapterOutline;

    // Per-request Under-Map and realized branch history live on the CONTEXT, not
    // on the service. Prompt assembly reads them across many awaits, and with two
    // concurrent generation slots (the C-beat prefetches both candidate beliefs
    // in parallel) a singleton field is overwritten by whichever request runs
    // last — so a scene could be written for the other belief's map. The
    // singletons below are kept only as a fallback for callers without a context.
    context.underMap = requestUnderMap;
    context.branchingChoices = branchingChoices;

    this.isGenerating = true;
    try {
      let generatedContent;

      // ========== SINGLE-PASS GENERATION WITH CONTEXT CACHING ==========
      // Decision schema has decision field BEFORE narrative, so decision is generated first
      // This eliminates the need for two-pass generation while ensuring complete decisions

      // LAZY BRANCHING (opt-in): generate only opening + firstChoice + second-
      // choice labels now; the 3 response bodies are filled on demand
      // (generateSecondChoiceResponses) when the player picks a first choice.
      // Applies to A/B and C subchapters (C keeps its decision + pathDecisions).
      const _baseQ = GENERATION_CONFIG?.qualitySettings || {};
      const _overrideQ = options?.qualitySettingsOverride || {};
      const lazyBranchGeneration = typeof _overrideQ.lazyBranchGeneration === 'boolean'
        ? _overrideQ.lazyBranchGeneration
        : (typeof _baseQ.lazyBranchGeneration === 'boolean' ? _baseQ.lazyBranchGeneration : false);
      const useLazyBranching = lazyBranchGeneration;

      // The task section states how much prose this call is actually asking for.
      // Under lazy branching the model writes the opening plus the three
      // first-choice responses and only LABELS for the second choices, so a
      // prompt that quotes the full 13-segment budget contradicts the schema it
      // is handed. Stamp the effective mode onto the context the prompt reads.
      context.lazyBranchGeneration = useLazyBranching;

      const schema = isDecisionPoint
        ? (useLazyBranching ? DECISION_CONTENT_LAYER1_SCHEMA : DECISION_CONTENT_SCHEMA)
        : (useLazyBranching ? STORY_CONTENT_LAYER1_SCHEMA : STORY_CONTENT_SCHEMA);

      // ========== GEMINI 4 HELIUM UNIFIED GENERATION ==========
      // Prefix-stable prompt leverages Helium's automatic durable implicit prefix cache
      // (95% read discount on prefixes >= 4,096 tokens, zero explicit cache API calls).
      const prompt = this.buildHeliumPrompt(context, chapter, subchapter, isDecisionPoint, {
        lazyLayer1: useLazyBranching,
      });
      const messages = [{ role: 'user', content: prompt }];

      llmTrace('StoryGenerationService', traceId, 'prompt.built', {
        caseNumber,
        pathKey: effectivePathKey,
        chapter,
        subchapter,
        isDecisionPoint,
        cachingMode: 'helium-implicit-prefix',
        promptLength: prompt?.length || 0,
        schema: isDecisionPoint
          ? (useLazyBranching ? 'DECISION_CONTENT_LAYER1_SCHEMA' : 'DECISION_CONTENT_SCHEMA')
          : (useLazyBranching ? 'STORY_CONTENT_LAYER1_SCHEMA' : 'STORY_CONTENT_SCHEMA'),
        contextSummary: {
          previousChapters: context?.previousChapters?.length || 0,
          establishedFacts: context?.establishedFacts?.length || 0,
          playerChoices: context?.playerChoices?.length || 0,
          narrativeThreads: context?.narrativeThreads?.length || 0,
        },
        reason,
      }, 'debug');

      if (this.fullPromptLoggingEnabled && typeof this._logCompletePrompt === 'function') {
        this._logCompletePrompt({
          caseNumber,
          chapter,
          subchapter,
          fullPrompt: prompt,
          isCached: false,
        });
      }

      const response = await llmService.complete(
        messages,
        {
          systemPrompt: buildMasterSystemPrompt(),
          maxTokens: GENERATION_CONFIG.maxTokens.subchapter,
          responseSchema: schema,
          thinkingLevel: options?.thinkingLevel || TASK_THINKING_LEVELS.narrative || 'medium',
          traceId,
          requestContext: {
            caseNumber,
            chapter,
            subchapter,
            pathKey: effectivePathKey,
            isDecisionPoint,
            reason,
          },
        }
      );

      // Capture the thought signature for telemetry/debug only (not replayed).
      const firstCallThoughtSignature = response?.thoughtSignature || null;

      if (response?.candidates?.[0]?.content?.parts) {
        response.candidates[0].content.parts.forEach(part => {
          if (part.thought) {
            llmTrace('StoryGenerationService', traceId, 'model.reasoning', {
              thought: part.text,
              chapter,
              subchapter,
              thoughtType: 'narrative_planning'
            }, 'debug');
          }
        });
      }

      llmTrace('StoryGenerationService', traceId, 'llm.response.received', {
        model: response?.model,
        finishReason: response?.finishReason,
        isTruncated: response?.isTruncated,
        contentLength: response?.content?.length || 0,
        usage: response?.usage || null,
        hasThoughtSignature: !!firstCallThoughtSignature,
      }, 'debug');

      this._trackTokenUsage(response?.usage, `Chapter ${chapter}.${subchapter} (main content)`);

      if (response?.isTruncated || response?.finishReason === 'MAX_TOKENS' || response?.finishReason === 'LENGTH') {
        llmTrace('StoryGenerationService', traceId, 'llm.response.truncated', {
          finishReason: response?.finishReason,
          contentLength: response?.content?.length || 0,
          chapter,
          subchapter,
        }, 'warn');
        const truncErr = new Error(`Generation truncated at the output ceiling (${response?.finishReason || 'MAX_TOKENS'})`);
        truncErr.retryable = true;
        throw truncErr;
      }

      generatedContent = this._parseGeneratedContent(response.content, isDecisionPoint, requestUnderMap);
      llmTrace('StoryGenerationService', traceId, 'llm.response.parsed', {
        hasTitle: !!generatedContent?.title,
        narrativeLength: generatedContent?.narrative?.length || 0,
        hasBranchingNarrative: !!generatedContent?.branchingNarrative?.opening?.text,
        hasPathDecisions: !!generatedContent?.pathDecisions,
        hasSimpleDecision: !!generatedContent?.decision,
        hasBridgeText: !!generatedContent?.bridgeText,
        hasPreviously: !!generatedContent?.previously,
        hasPuzzleCandidates: Array.isArray(generatedContent?.puzzleCandidates),
        fragments: Array.isArray(generatedContent?.fragments) ? generatedContent.fragments.length : 0,
        relations: Array.isArray(generatedContent?.relations) ? generatedContent.relations.length : 0,
      }, 'debug');

      // ========== SECOND CALL: Generate path-specific decisions ==========
      if (isDecisionPoint && generatedContent.decision && !generatedContent.pathDecisions) {
        console.log('[StoryGenerationService] 🔄 Making second API call for pathDecisions...');
        llmTrace('StoryGenerationService', traceId, 'pathDecisions.secondCall.starting', {
          simpleDecisionIntro: generatedContent.decision?.intro?.slice(0, 100),
          optionATitle: generatedContent.decision?.optionA?.title,
          optionBTitle: generatedContent.decision?.optionB?.title,
        }, 'debug');

        try {
          const bn = generatedContent.branchingNarrative || {};
          const firstChoiceOpts = bn.firstChoice?.options || [];
          const secondChoices = bn.secondChoices || [];

          const inferTone = (label) => {
            const lower = (label || '').toLowerCase();
            if (lower.includes('confront') || lower.includes('demand') || lower.includes('force') || lower.includes('direct')) return 'aggressive/direct approach';
            if (lower.includes('investigate') || lower.includes('gather') || lower.includes('wait') || lower.includes('careful')) return 'cautious/methodical approach';
            return 'balanced approach';
          };

          const pathSummaryMap = {};
          const pathSummaries = secondChoices.map((sc, scIdx) => {
            const afterChoice = sc.afterChoice || `1${String.fromCharCode(65 + scIdx)}`;
            const opts = sc.options || [];
            return opts.map((opt, optIdx) => {
              const pathKey = `${afterChoice}-2${String.fromCharCode(65 + optIdx)}`;
              const summary = opt.summary || `Player chose "${opt.label || 'an option'}"`;
              pathSummaryMap[pathKey] = summary;
              return `- ${pathKey}: ${summary}`;
            }).join('\n');
          }).join('\n');

          const extractKeywords = (text, max = 10) => {
            const STOP = new Set([
              'the','a','an','and','or','to','of','in','on','for','with','at','from','into','over','under','before','after',
              'he','she','they','him','her','them','his','their','its','this','that','these','those','as','is','be','been','being',
              'ray','coyle','now','then',
            ]);
            const tokens = String(text || '')
              .toLowerCase()
              .split(/[^a-z0-9]+/g)
              .map((t) => t.trim())
              .filter((t) => t && t.length >= 4 && !STOP.has(t));
            const uniq = [];
            for (const t of tokens) {
              if (!uniq.includes(t)) uniq.push(t);
              if (uniq.length >= max) break;
            }
            return uniq;
          };

          const getEvidenceCards = (details) => {
            const cards = [];
            const arr = Array.isArray(details) ? details : [];
            for (const d of arr) {
              const label = String(d?.evidenceCard || '').trim();
              if (label && !cards.includes(label)) cards.push(label);
            }
            return cards;
          };

          const firstChoiceByKey = {};
          for (const opt of firstChoiceOpts) {
            if (opt?.key) firstChoiceByKey[String(opt.key).toUpperCase()] = opt;
          }

          const pathStructuredNotes = secondChoices.map((sc) => {
            const afterChoice = String(sc.afterChoice || '').toUpperCase();
            const first = firstChoiceByKey[afterChoice] || null;
            const opts = Array.isArray(sc.options) ? sc.options : [];
            return opts.map((endOpt) => {
              const rawKey = String(endOpt?.key || '').toUpperCase();
              const normalizedKey = /^2[ABC]$/.test(rawKey) && /^1[ABC]$/.test(afterChoice) ? `${afterChoice}-${rawKey}` : rawKey;
              const evidenceCards = [
                ...getEvidenceCards(bn?.opening?.details),
                ...getEvidenceCards(first?.details),
                ...getEvidenceCards(endOpt?.details),
              ].slice(0, 6);
              const combinedText = [
                first?.label,
                first?.summary,
                endOpt?.label,
                endOpt?.summary,
                evidenceCards.join(' '),
              ].filter(Boolean).join(' | ');
              const keywords = extractKeywords(combinedText, 10);
              return [
                `- ${normalizedKey}:`,
                `  - firstChoiceLabel: "${first?.label || '?'}"`,
                `  - firstChoiceSummary: "${first?.summary || inferTone(first?.label)}"`,
                `  - endingLabel: "${endOpt?.label || '?'}"`,
                `  - endingSummary: "${endOpt?.summary || pathSummaryMap[normalizedKey] || ''}"`,
                `  - evidenceCards: [${evidenceCards.map((c) => `"${c}"`).join(', ')}]`,
                `  - keywords: [${keywords.map((k) => `"${k}"`).join(', ')}]`,
              ].join('\n');
            }).join('\n');
          }).join('\n');

          const isFinale = chapter >= TOTAL_CHAPTERS;
          const finaleClause = isFinale
            ? 'SEASON FINALE (CHAPTER 12): Frame both options as Ray Coyle\'s final decisive judgment on Marden\'s Under-Map and Margot Perrin, a permanent stance that closes the 12-day investigation rather than opening a next chapter.'
            : `CHAPTER ${chapter} BELIEF SEAL: Frame both options as rival declarative beliefs about what the hidden city beneath Marden actually is and demands; the chosen belief steers Chapter ${chapter + 1}.`;

          const pathDecisionsPrompt = fillTemplate(
            PATHDECISIONS_PROMPT_TEMPLATE,
            {
              caseNumber: caseNumber || `${chapter}.${subchapter}`,
              chapter: String(chapter),
              subchapter: String(subchapter),
              finaleClause,
              firstChoice1ALabel: firstChoiceOpts[0]?.label || 'Option 1A',
              firstChoice1ASummary: firstChoiceOpts[0]?.summary || inferTone(firstChoiceOpts[0]?.label),
              firstChoice1BLabel: firstChoiceOpts[1]?.label || 'Option 1B',
              firstChoice1BSummary: firstChoiceOpts[1]?.summary || inferTone(firstChoiceOpts[1]?.label),
              firstChoice1CLabel: firstChoiceOpts[2]?.label || 'Option 1C',
              firstChoice1CSummary: firstChoiceOpts[2]?.summary || inferTone(firstChoiceOpts[2]?.label),
              pathSummaries: pathSummaries || 'Not available',
              pathStructuredNotes: pathStructuredNotes || 'Not available',
              optionATitle: generatedContent.decision?.optionA?.title || 'Option A',
              optionAFocus: generatedContent.decision?.optionA?.focus || 'Not specified',
              optionBTitle: generatedContent.decision?.optionB?.title || 'Option B',
              optionBFocus: generatedContent.decision?.optionB?.focus || 'Not specified',
            },
            { label: 'PATHDECISIONS_PROMPT_TEMPLATE' }
          );

          const pdContext = [];
          const pdTheory = this._buildPlayerTheorySection?.(requestUnderMap, chapter, { mode: 'decisions' });
          if (pdTheory) {
            pdContext.push(
              pdTheory.includes('<under_map_state>')
                ? pdTheory
                : `<under_map_state>\n${pdTheory}\n</under_map_state>`,
            );
          }
          const pdFoil = this._buildOtherReaderSection?.(requestUnderMap);
          if (pdFoil) {
            pdContext.push(
              pdFoil.includes('<the_other_reader>')
                ? pdFoil
                : `<the_other_reader>\n${pdFoil}\n</the_other_reader>`,
            );
          }
          const pdAnchors = this._buildContinuityAnchorSection?.({ ...context, underMap: requestUnderMap }, chapter);
          if (pdAnchors) {
            pdContext.push(
              pdAnchors.includes('<continuity_anchors>')
                ? pdAnchors
                : `<continuity_anchors>\n${pdAnchors}\n</continuity_anchors>`,
            );
          }

          let basePathPrompt = pathDecisionsPrompt;
          if (pdContext.length) {
            const block = pdContext.join('\n\n');
            const askMarker = '<output_requirements>';
            const askAt = basePathPrompt.lastIndexOf(askMarker);
            basePathPrompt = askAt >= 0
              ? `${basePathPrompt.slice(0, askAt)}${block}\n\n${basePathPrompt.slice(askAt)}`
              : `${basePathPrompt}\n\n${block}`;
          }

          const pdMessages = [{ role: 'user', content: basePathPrompt }];
          const pathDecisionsStartTime = Date.now();

          let pathDecisionsResponse = null;
          let retryAttempt = 0;
          const MAX_PATHDECISIONS_RETRIES = 2;

          while (retryAttempt < MAX_PATHDECISIONS_RETRIES) {
            pathDecisionsResponse = await llmService.complete(
              pdMessages,
              {
                systemPrompt: buildPathDecisionsSystemPrompt(),
                maxTokens: GENERATION_CONFIG.maxTokens.pathDecisions,
                responseSchema: PATHDECISIONS_ONLY_SCHEMA,
                thinkingLevel: TASK_THINKING_LEVELS.pathDecisions || 'medium',
                traceId: traceId + '-pathDecisions' + (retryAttempt > 0 ? `-retry${retryAttempt}` : ''),
                requestContext: {
                  caseNumber,
                  chapter,
                  subchapter,
                  pathKey: effectivePathKey,
                  secondCallFor: 'pathDecisions',
                  attempt: retryAttempt + 1,
                },
              }
            );

            const emptyOrBlocked = !pathDecisionsResponse?.content
              || pathDecisionsResponse?.finishReason === 'RECITATION'
              || pathDecisionsResponse?.finishReason === 'SAFETY';
            if (emptyOrBlocked) {
              retryAttempt++;
              console.warn(`[StoryGenerationService] ⚠️ pathDecisions retry (${pathDecisionsResponse?.finishReason || 'empty'}, attempt ${retryAttempt}/${MAX_PATHDECISIONS_RETRIES})`);
              if (retryAttempt < MAX_PATHDECISIONS_RETRIES) {
                pdMessages[0].content = basePathPrompt + `\n\nIMPORTANT: Generate ORIGINAL decision variants with fresh phrasing for all 9 paths. Attempt ${retryAttempt + 1}.`;
                await new Promise(r => setTimeout(r, 1000));
              }
            } else {
              break;
            }
          }

          const pathDecisionsElapsed = Date.now() - pathDecisionsStartTime;
          console.log(`[StoryGenerationService] ⏱️ pathDecisions second call completed in ${(pathDecisionsElapsed / 1000).toFixed(1)}s${retryAttempt > 0 ? ` (${retryAttempt} retries)` : ''}`);

          llmTrace('StoryGenerationService', traceId, 'pathDecisions.secondCall.received', {
            contentLength: pathDecisionsResponse?.content?.length || 0,
            finishReason: pathDecisionsResponse?.finishReason,
            elapsedMs: pathDecisionsElapsed,
            usage: pathDecisionsResponse?.usage || null,
            retryAttempts: retryAttempt,
          }, 'debug');

          this._trackTokenUsage(pathDecisionsResponse?.usage, `Chapter ${chapter}.${subchapter} (pathDecisions)`);

          let pathDecisionsParsed;
          try {
            const rawContent = pathDecisionsResponse?.content;
            pathDecisionsParsed = rawContent ? (typeof rawContent === 'string' ? JSON.parse(rawContent) : rawContent) : null;
          } catch (parseErr) {
            console.warn('[StoryGenerationService] ⚠️ Failed to parse pathDecisions JSON:', parseErr.message);
            pathDecisionsParsed = null;
          }

          if (pathDecisionsParsed?.pathDecisions && Array.isArray(pathDecisionsParsed.pathDecisions)) {
            const pathDecisionsObj = {};
            for (const pd of pathDecisionsParsed.pathDecisions) {
              if (pd.pathKey) {
                pathDecisionsObj[pd.pathKey] = this._convertDecisionFormat(pd);
              }
            }
            generatedContent.pathDecisions = pathDecisionsObj;

            console.log(`[StoryGenerationService] ✅ pathDecisions merged: ${Object.keys(pathDecisionsObj).length} paths`);
            llmTrace('StoryGenerationService', traceId, 'pathDecisions.secondCall.merged', {
              pathCount: Object.keys(pathDecisionsObj).length,
              paths: Object.keys(pathDecisionsObj),
            }, 'debug');
          } else {
            console.warn('[StoryGenerationService] ⚠️ Second call did not return valid pathDecisions');
          }
        } catch (secondCallError) {
          console.warn('[StoryGenerationService] ⚠️ Second call for pathDecisions failed:', secondCallError.message);
          llmTrace('StoryGenerationService', traceId, 'pathDecisions.secondCall.failed', {
            error: secondCallError.message,
          }, 'error');
          const err = new Error(`Failed to generate pathDecisions: ${secondCallError.message}`);
          err.retryable = true;
          err.isPathDecisionsFailure = true;
          throw err;
        }
      }

      if (isDecisionPoint && !generatedContent.pathDecisions) {
        const err = new Error('Decision subchapter missing pathDecisions');
        err.retryable = true;
        err.isPathDecisionsFailure = true;
        throw err;
      }

      if (isDecisionPoint && generatedContent.pathDecisions) {
        const pathKeys = Object.keys(generatedContent.pathDecisions);
        const sampleDecision = generatedContent.pathDecisions['1A-2A'] || generatedContent.pathDecisions[pathKeys[0]];
        console.log(`[StoryGenerationService] Path-specific decisions generated: ${pathKeys.length} paths, sample: "${sampleDecision?.optionA?.title}" vs "${sampleDecision?.optionB?.title}"`);
      }

      if (generatedContent?.isFallback) {
        const parseErr = new Error(
          `Generation produced no usable structure (${generatedContent.fallbackReason || 'parse failure'})`,
        );
        parseErr.retryable = true;
        throw parseErr;
      }

      ensureCanonicalNarrative(generatedContent);

      const wordCount = generatedContent.narrative?.split(/\s+/).length || 0;
      if (wordCount < MIN_WORDS_PER_SUBCHAPTER) {
        console.log(`[StoryGenerationService] Word count ${wordCount} below minimum ${MIN_WORDS_PER_SUBCHAPTER}, proceeding without expansion`);
      }

      generatedContent = this._fixTyposLocally(generatedContent);

      let validationResult = this._validateConsistency(generatedContent, context);
      const underMapPlayabilityIssues = this._validateUnderMapPlayability(generatedContent, requestUnderMap);
      if (underMapPlayabilityIssues.length > 0) {
        validationResult = {
          ...validationResult,
          valid: false,
          issues: [...(validationResult.issues || []), ...underMapPlayabilityIssues],
        };
      }
      const baseQualitySettings = GENERATION_CONFIG?.qualitySettings || {};
      const overrideQualitySettings = options?.qualitySettingsOverride || {};
      const resolveQualityFlag = (key, fallback = true) => {
        if (typeof overrideQualitySettings[key] === 'boolean') return overrideQualitySettings[key];
        if (typeof baseQualitySettings[key] === 'boolean') return baseQualitySettings[key];
        return fallback;
      };
      const enableProseQualityValidation = resolveQualityFlag('enableProseQualityValidation');
      const enableSentenceVarietyValidation = resolveQualityFlag('enableSentenceVarietyValidation');
      const enableLLMValidation = resolveQualityFlag('enableLLMValidation', false);

      this._trackSetups(generatedContent.narrative, chapter, subchapter);

      if (enableProseQualityValidation) {
        const proseQuality = this._validateProseQuality(generatedContent.narrative);
        if (proseQuality.warnings.length > 0) {
          validationResult.warnings = [...(validationResult.warnings || []), ...proseQuality.warnings];
        }
        if (proseQuality.issues.length > 0) {
          validationResult.warnings = [...(validationResult.warnings || []), ...proseQuality.issues.map(i => `[Style] ${i}`)];
        }
        console.log(`[A+Quality] Prose quality score: ${proseQuality.score}/100`);
      }

      if (enableSentenceVarietyValidation) {
        const sentenceVariety = this._validateSentenceVariety(generatedContent.narrative);
        if (sentenceVariety.warnings.length > 0) {
          validationResult.warnings = [...(validationResult.warnings || []), ...sentenceVariety.warnings];
        }
        if (sentenceVariety.issues.length > 0) {
          validationResult.warnings = [...(validationResult.warnings || []), ...sentenceVariety.issues.map(i => `[Variety] ${i}`)];
        }
      }

      const characterVoice = this._validateCharacterVoices(generatedContent.narrative);
      if (characterVoice.warnings.length > 0) {
        validationResult.warnings = [...(validationResult.warnings || []), ...characterVoice.warnings];
      }
      if (characterVoice.issues.length > 0) {
        validationResult.warnings = [...(validationResult.warnings || []), ...characterVoice.issues.map(i => `[Voice] ${i}`)];
      }

      const setupPayoff = this._validateSetupPayoff(chapter, generatedContent.narrative);
      if (setupPayoff.warnings.length > 0) {
        validationResult.warnings = [...(validationResult.warnings || []), ...setupPayoff.warnings];
      }
      if (setupPayoff.issues.length > 0) {
        validationResult.warnings = [...(validationResult.warnings || []), ...setupPayoff.issues.map(i => `[Setup] ${i}`)];
      }

      const arcClosure = this._validateArcClosure(chapter, context);
      if (arcClosure.warnings.length > 0) {
        validationResult.warnings = [...(validationResult.warnings || []), ...arcClosure.warnings];
      }
      if (arcClosure.issues.length > 0) {
        validationResult.warnings = [...(validationResult.warnings || []), ...arcClosure.issues.map(i => `[Arc] ${i}`)];
      }

      if (enableLLMValidation && validationResult.issues.length === 0) {
        try {
          const llmValidation = await this._validateWithLLM(generatedContent, context);
          if (llmValidation.validated && llmValidation.issues.length > 0) {
            validationResult.issues = [...validationResult.issues, ...llmValidation.issues.map(i => `[LLM] ${i}`)];
            console.log(`[StoryGen] LLM validation found ${llmValidation.issues.length} issues that regex missed`);
          }
        } catch (llmValError) {
          console.warn('[StoryGen] LLM validation skipped due to error:', llmValError.message);
        }
      }

      if (validationResult.warnings?.length > 0) {
        console.log(`[A+Quality] ${validationResult.warnings.length} style warnings (non-blocking):`,
          validationResult.warnings.slice(0, 5));
      }

      const allIssues = Array.isArray(validationResult.issues) ? validationResult.issues : [];
      const hardIssuesBeforeRetry = allIssues.filter((i) => this._isContinuityCriticalIssue(i));

      if (!validationResult.valid && hardIssuesBeforeRetry.length === 0) {
        console.log(`[StoryGenerationService] ${allIssues.length} soft issues converted to warnings (no retry needed):`,
          allIssues.slice(0, 3));
        validationResult.warnings = [...(validationResult.warnings || []), ...allIssues.map(i => `[Soft] ${i}`)];
        validationResult.issues = [];
        validationResult.valid = true;
      }

      let retries = 0;

      const preservedAcrossRepair = {
        pathDecisions: generatedContent.pathDecisions,
        fragments: generatedContent.fragments,
        relations: generatedContent.relations,
        echoes: generatedContent.echoes,
        beliefResolution: generatedContent.beliefResolution,
        foilName: generatedContent.foilName,
        briefing: generatedContent.briefing,
        narrativeThreads: generatedContent.narrativeThreads,
      };
      const originalBranchingNarrative = generatedContent.branchingNarrative;
      const REPAIR_FIELD_ISSUE_PATTERNS = {
        pathDecisions: /pathDecision/i,
        fragments: /\bfragment/i,
        relations: /\brelation/i,
        echoes: /\becho/i,
        beliefResolution: /beliefResolution|\bbelief\b/i,
        foilName: /foilName|\bfoil\b/i,
        briefing: /\bbriefing\b/i,
        narrativeThreads: /\bthread/i,
      };
      const isNonEmptyField = (field, val) => {
        if (val == null) return false;
        if (Array.isArray(val)) return val.length > 0;
        if (field === 'briefing') return Boolean(val.summary || (Array.isArray(val.objectives) && val.objectives.length > 0));
        return true;
      };

      while (!validationResult.valid && retries < MAX_RETRIES) {
        const issuesForRepair = Array.isArray(validationResult.issues) ? validationResult.issues : [];
        console.warn(`Consistency check failed (Attempt ${retries + 1}/${MAX_RETRIES}). Issues:`, issuesForRepair);

        try {
          generatedContent = await this._fixContent(generatedContent, issuesForRepair, context, isDecisionPoint);

          for (const [field, value] of Object.entries(preservedAcrossRepair)) {
            if (!isNonEmptyField(field, value)) continue;
            const pattern = REPAIR_FIELD_ISSUE_PATTERNS[field];
            const flaggedByValidation = pattern ? issuesForRepair.some((i) => pattern.test(String(i))) : false;
            const repairedEmpty = !isNonEmptyField(field, generatedContent[field]);
            if (!flaggedByValidation || repairedEmpty) {
              generatedContent[field] = value;
            }
          }
          if (generatedContent.branchingNarrative && originalBranchingNarrative && typeof this._mergePreservedVisualBeats === 'function') {
            generatedContent.branchingNarrative = this._mergePreservedVisualBeats(
              generatedContent.branchingNarrative,
              originalBranchingNarrative,
            );
          }
          ensureCanonicalNarrative(generatedContent);

          validationResult = this._validateConsistency(generatedContent, context);
          const repairedUnderMapIssues = this._validateUnderMapPlayability(generatedContent, requestUnderMap);
          if (repairedUnderMapIssues.length > 0) {
            validationResult = {
              ...validationResult,
              valid: false,
              issues: [...(validationResult.issues || []), ...repairedUnderMapIssues],
            };
          }
          retries++;
        } catch (error) {
          console.error('Error during content regeneration:', error);
          break;
        }
      }

      if (!validationResult.valid) {
        const allIssuesAfter = Array.isArray(validationResult.issues) ? validationResult.issues : [];
        const hardIssues = allIssuesAfter.filter((i) => this._isContinuityCriticalIssue(i));

        if (hardIssues.length > 0) {
          console.error('[StoryGenerationService] Hard validation failure after retries:', hardIssues);
          llmTrace('StoryGenerationService', traceId, 'validation.hard_fail.error', {
            caseNumber,
            pathKey: effectivePathKey,
            chapter,
            subchapter,
            isDecisionPoint,
            hardIssues: hardIssues.slice(0, 10),
            reason,
          }, 'error');

          const error = new Error(`Story generation failed validation: ${hardIssues.slice(0, 2).join('; ')}`);
          error.isValidationFailure = true;
          error.hardIssues = hardIssues;
          error.chapter = chapter;
          error.subchapter = subchapter;
          error.retryable = true;
          throw error;
        }

        console.warn('Consistency warning (Unresolved):', allIssuesAfter);
      }

      const shouldGenerateBoard = isDecisionPoint;
      const storyEntry = {
        chapter,
        subchapter,
        pathKey: effectivePathKey,
        caseNumber,
        title: generatedContent.title,
        narrative: generatedContent.narrative || null,
        branchingNarrative: generatedContent.branchingNarrative || null,
        bridgeText: generatedContent.bridgeText,
        previously: generatedContent.previously || '',
        briefing: generatedContent.briefing || { summary: '', objectives: [] },
        pathDecisions: isDecisionPoint ? generatedContent.pathDecisions : null,
        decision: isDecisionPoint ? generatedContent.decision : null,
        fragments: Array.isArray(generatedContent.fragments) ? generatedContent.fragments : [],
        relations: Array.isArray(generatedContent.relations) ? generatedContent.relations : [],
        echoes: Array.isArray(generatedContent.echoes) ? generatedContent.echoes : [],
        beliefResolution: generatedContent.beliefResolution || null,
        foilName: generatedContent.foilName || null,
        board: shouldGenerateBoard
          ? this._generateBoardData(isDecisionPoint, generatedContent.pathDecisions || generatedContent.decision)
          : null,
        narrativeThreads: Array.isArray(generatedContent.narrativeThreads) ? generatedContent.narrativeThreads : [],
        underMapSignature: requestUnderMap ? underMapGenerationSignature(requestUnderMap) : null,
        generatedAt: new Date().toISOString(),
        wordCount: generatedContent.narrative?.split(/\s+/).length || 0,
      };

      await saveGeneratedChapter(caseNumber, effectivePathKey, storyEntry);
      llmTrace('StoryGenerationService', traceId, 'storage.saved', {
        caseNumber,
        pathKey: effectivePathKey,
        wordCount: storyEntry.wordCount,
        hasBranchingNarrative: !!storyEntry.branchingNarrative?.opening?.text,
        generatedAt: storyEntry.generatedAt,
        hasPathDecisions: !!storyEntry.pathDecisions,
      }, 'debug');

      if (!this.generatedStory) {
        this.generatedStory = { chapters: {} };
      }
      this.generatedStory.chapters[`${caseNumber}_${effectivePathKey}`] = storyEntry;

      await this._updateStoryContext(storyEntry);
      llmTrace('StoryGenerationService', traceId, 'context.updated', {
        caseNumber,
        pathKey: effectivePathKey,
        chapter,
        subchapter,
      }, 'debug');

      if (subchapter === 3) {
        await this._createConsistencyCheckpoint(chapter, effectivePathKey, storyEntry, choiceHistory);
        llmTrace('StoryGenerationService', traceId, 'checkpoint.created', { chapter, pathKey: effectivePathKey, caseNumber }, 'debug');
      }

      this.isGenerating = false;
      llmTrace('StoryGenerationService', traceId, 'generation.complete', {
        generationKey,
        caseNumber,
        pathKey: effectivePathKey,
        chapter,
        subchapter,
        isDecisionPoint,
        wordCount: storyEntry.wordCount,
        isFallback: false,
        reason,
      }, 'info');
      return storyEntry;
    } catch (error) {
      this.isGenerating = false;

      console.error(`[StoryGenerationService] Generation failed for ${caseNumber}_${effectivePathKey}:`, error.message);
      llmTrace('StoryGenerationService', traceId, 'generation.error', {
        generationKey,
        caseNumber,
        pathKey: effectivePathKey,
        chapter,
        subchapter,
        isDecisionPoint,
        error: error?.message,
        name: error?.name,
        reason,
      }, 'error');

      const attemptKey = `${caseNumber}_${effectivePathKey}`;
      const attempts = (this.generationAttempts.get(attemptKey) || 0) + 1;
      this.generationAttempts.set(attemptKey, attempts);

      if (attempts >= this.maxGenerationAttempts) {
        console.error(`[StoryGenerationService] Generation failed for ${caseNumber} after ${attempts} attempts - no fallback`);
        llmTrace('StoryGenerationService', traceId, 'generation.exhausted.error', {
          caseNumber,
          pathKey: effectivePathKey,
          chapter,
          subchapter,
          attempts,
          originalError: error.message,
          reason,
        }, 'error');

        this.generationAttempts.delete(attemptKey);

        const retryError = new Error(`Story generation failed after ${attempts} attempts: ${error.message}`);
        retryError.isGenerationFailure = true;
        retryError.attempts = attempts;
        retryError.chapter = chapter;
        retryError.subchapter = subchapter;
        retryError.retryable = true;
        throw retryError;
      }

      throw error;
    }
  })();

  generationPromise._createdAt = Date.now();
  generationPromise._settled = false;
  generationPromise.then(
    () => { generationPromise._settled = true; },
    () => { generationPromise._settled = true; },
  );
  this.pendingGenerations.set(generationKey, generationPromise);

  const GENERATION_TIMEOUT_MS = 11 * 60 * 1000;
  let timeoutHandle = null;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(new Error(`Generation timeout after ${GENERATION_TIMEOUT_MS / 1000}s for ${generationKey}`));
    }, GENERATION_TIMEOUT_MS);
  });
  timeoutPromise.catch(() => {});

  try {
    const result = await Promise.race([generationPromise, timeoutPromise]);
    this.pendingGenerations.delete(generationKey);
    return result;
  } catch (e) {
    this.pendingGenerations.delete(generationKey);

    if (isUserFacing) {
      console.error(`[StoryGenerationService] User-facing generation failed for ${generationKey}: ${e.message}`);
      llmTrace('StoryGenerationService', traceId, 'generation.userFacing.failed', {
        generationKey,
        caseNumber,
        pathKey: effectivePathKey,
        error: e.message,
        reason
      }, 'error');
      throw e;
    }

    console.error(`[StoryGenerationService] Background generation failure for ${generationKey}: ${e.message}`);
    llmTrace('StoryGenerationService', traceId, 'generation.background.failed', {
      generationKey,
      caseNumber,
      pathKey: effectivePathKey,
      error: e.message,
      reason,
    }, 'error');

    throw e;
  } finally {
    if (timeoutHandle) { clearTimeout(timeoutHandle); timeoutHandle = null; }
    if (holdsSlot) {
      holdsSlot = false;
      this._releaseGenerationSlot(generationKey);
    }
  }
}

/**
 * Generate an entire chapter (all 3 subchapters)
 */
async function generateChapter(chapter, pathKey, choiceHistory = []) {
  const results = [];

  for (let sub = 1; sub <= SUBCHAPTERS_PER_CHAPTER; sub++) {
    const entry = await this.generateSubchapter(chapter, sub, pathKey, choiceHistory);
    results.push(entry);
  }

  return results;
}

/**
 * LAZY BRANCHING - Layer 2: generate the three second-choice response bodies
 * AND visualBeat panel specs for one firstChoice, given a Layer-1 branching narrative.
 * Runs with user-facing slot priority so the live reader never stalls behind prefetches.
 */
async function generateSecondChoiceResponses(afterChoice, branchingNarrative, options = {}) {
  const norm = (v) => String(v || '').trim().toUpperCase();
  const target = norm(afterChoice);
  if (!branchingNarrative || !Array.isArray(branchingNarrative.secondChoices)) {
    throw new Error('generateSecondChoiceResponses: missing branchingNarrative');
  }
  const group = branchingNarrative.secondChoices.find((g) => norm(g?.afterChoice) === target);
  if (!group || !Array.isArray(group.options) || group.options.length === 0) {
    throw new Error(`generateSecondChoiceResponses: no second-choice group for ${target}`);
  }

  // Dedupe concurrent in-flight Layer-2 requests for the exact same (caseNumber, pathKey, afterChoice)
  const reqCase = options?.requestContext?.caseNumber;
  const reqPath = options?.requestContext?.pathKey || 'ROOT';
  const dedupeKey = reqCase ? `${reqCase}_${reqPath}_${target}` : null;
  if (dedupeKey) {
    if (!this.pendingLayer2Generations) {
      this.pendingLayer2Generations = new Map();
    }
    if (this.pendingLayer2Generations.has(dedupeKey)) {
      return this.pendingLayer2Generations.get(dedupeKey);
    }
  }

  const runLayer2 = async () => {
    const firstOpt = (branchingNarrative.firstChoice?.options || []).find((o) => norm(o?.key) === target);
    const opening = branchingNarrative.opening?.text || '';
    const firstResponse = firstOpt?.response || '';
    const endings = group.options
      .map((o) => `- ${o.key}: "${o.label}"${o.summary ? `: ${o.summary}` : ''}`)
      .join('\n');

    const allBannedNames = Array.isArray(BANNED_AI_NAMES)
      ? BANNED_AI_NAMES
      : [
          ...(BANNED_AI_NAMES?.firstNames || []),
          ...(BANNED_AI_NAMES?.surnames || []),
          ...(BANNED_AI_NAMES?.places || []),
        ];
    const bannedSample = allBannedNames.slice(0, 30).join(', ');

    const underMap = options?.underMap || this.currentUnderMap || null;
    const rawChapter = options?.chapter
      ?? options?.requestContext?.chapter
      ?? (reqCase && typeof this._extractChapterFromCase === 'function'
        ? this._extractChapterFromCase(reqCase)
        : null);
    const chapterNum = Number.isFinite(Number(rawChapter)) && Number(rawChapter) > 0
      ? Number(rawChapter)
      : null;

    // Share the stable Helium static prefix (<world_canon> + <style_exemplars>)
    // with Layer-1 so Helium's implicit prefix cache (>= 4,096 tok) hits cleanly.
    const promptSections = [];
    const worldCanon = this._buildWorldCanonSection?.();
    if (worldCanon) promptSections.push(worldCanon);
    if (CURATED_STYLE_EXEMPLARS) promptSections.push(CURATED_STYLE_EXEMPLARS);

    promptSections.push(
      ['<scene_so_far>', opening, '', firstResponse, '</scene_so_far>'].join('\n'),
    );

    const underMapSection = this._buildPlayerTheorySection?.(underMap, chapterNum);
    if (underMapSection) promptSections.push(underMapSection);

    const otherReaderSection = this._buildOtherReaderSection?.(underMap);
    if (otherReaderSection) promptSections.push(otherReaderSection);

    const continuityAnchors = this._buildContinuityAnchorSection?.(
      { ...(options?.context || {}), underMap },
      chapterNum,
    );
    if (continuityAnchors) promptSections.push(continuityAnchors);

    promptSections.push(
      [
        '<endings_to_write>',
        'Write exactly one ending per option below, matched by its key. Stay consistent with the scene above and all established Marden canon.',
        endings,
        'Each ending carries 1-2 tappable `details` (verbatim phrase, one-line note, 2-4 word evidenceCard, kind) AND a `visualBeat` comic panel spec (locationKey, camera, subject, action, lighting, anomalyLevel, characters, caption <= 80 chars, no text inside image).',
        '</endings_to_write>',
      ].join('\n'),
    );

    promptSections.push(
      [
        '<task>',
        `Write the THREE ending segments for path ${target} of this Marden scene (third-person limited close on Ray Coyle, past tense, ZERO em dashes). Each runs 380-420 words (never below 320) and concludes that branch with momentum. Do not use AI-cliché names (${bannedSample}, etc.).`,
        '</task>',
        '<output_contract>',
        `Return ONLY JSON matching the schema for afterChoice "${target}" with exactly 3 responses. No commentary, no markdown.`,
        '</output_contract>',
      ].join('\n'),
    );

    const userPrompt = promptSections.filter(Boolean).join('\n\n');

    const slotKey = `l2_${target}_${options.traceId || 'anon'}`;
    // CRITICAL: Layer-2 fires while the player is actively reading this scene; treat as user-facing.
    await this._acquireGenerationSlot(slotKey, true);
    let response;
    try {
      response = await llmService.complete(
        [{ role: 'user', content: userPrompt }],
        {
          systemPrompt: buildMasterSystemPrompt(),
          responseSchema: SECOND_CHOICE_RESPONSES_SCHEMA,
          maxTokens: 16000,
          thinkingLevel: TASK_THINKING_LEVELS.layer2 || 'low',
          traceId: options.traceId || createTraceId(`scResp_${target}`),
          requestContext: { secondChoiceResponsesFor: target, ...(options.requestContext || {}) },
        },
      );
    } finally {
      this._releaseGenerationSlot(slotKey);
    }

    this._trackTokenUsage?.(response?.usage, `Layer-2 ${reqCase || 'scene'} (${target})`);

    let parsed;
    try {
      parsed = typeof response.content === 'string' ? JSON.parse(response.content) : response.content;
    } catch (e) {
      throw new Error(`generateSecondChoiceResponses: failed to parse response: ${e.message}`);
    }
    const rawResponses = Array.isArray(parsed?.responses) ? parsed.responses : [];
    const cleanText = (t) => (typeof this._cleanBranchingProse === 'function' ? this._cleanBranchingProse(t) : t);

    let responses = rawResponses.map((r) => ({
      key: r?.key,
      response: typeof r?.response === 'string' ? cleanText(r.response) : '',
      ...(Array.isArray(r?.details)
        ? {
          details: r.details.map((d) => (
            d && typeof d.phrase === 'string'
              ? { ...d, phrase: cleanText(d.phrase) }
              : d
          )),
        }
        : {}),
      ...(r?.visualBeat && typeof r.visualBeat === 'object'
        ? { visualBeat: normalizeVisualBeat(r.visualBeat) }
        : {}),
    }));

    // Run local canonical-name typo fixes across Layer-2 prose
    if (typeof this._fixTyposLocally === 'function') {
      const fixedWrapper = this._fixTyposLocally({
        branchingNarrative: {
          secondChoices: [{ afterChoice: target, options: responses }],
        },
      });
      const fixedOptions = fixedWrapper?.branchingNarrative?.secondChoices?.[0]?.options;
      if (Array.isArray(fixedOptions) && fixedOptions.length === responses.length) {
        responses = fixedOptions;
      }
    }

    // Validate/repair Layer-2 detail & fragment phrases against their exact Layer-2 prose
    if (typeof this._validateUnderMapPlayability === 'function') {
      responses.forEach((opt) => {
        if (!Array.isArray(opt.details) || opt.details.length === 0) return;
        const fragmentBindings = opt.details
          .filter((d) => d && typeof d.phrase === 'string' && d.phrase.trim())
          .map((d) => ({
            detail: d,
            fragment: {
              label: d.evidenceCard || d.phrase,
              kind: d.kind || 'phenomenon',
              phrase: d.phrase,
            },
          }));
        if (fragmentBindings.length === 0) return;
        this._validateUnderMapPlayability(
          {
            narrative: opt.response || '',
            branchingNarrative: {
              secondChoices: [{ afterChoice: target, options: [opt] }],
            },
            fragments: fragmentBindings.map((b) => b.fragment),
            relations: [],
          },
          underMap,
        );
        fragmentBindings.forEach(({ detail, fragment }) => {
          detail.phrase = fragment.phrase;
        });
      });
    }

    return { afterChoice: target, responses };
  };

  const promise = runLayer2();
  if (dedupeKey) {
    this.pendingLayer2Generations.set(dedupeKey, promise);
    promise.finally(() => {
      if (this.pendingLayer2Generations?.get(dedupeKey) === promise) {
        this.pendingLayer2Generations.delete(dedupeKey);
      }
    });
  }
  return promise;
}

export const generationMethods = {
  _waitForGenerationSlot,
  _acquireGenerationSlot,
  _releaseGenerationSlot,
  generateSubchapter,
  generateChapter,
  generateSecondChoiceResponses,
};
