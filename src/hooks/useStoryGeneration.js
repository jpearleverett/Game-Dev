/**
 * useStoryGeneration Hook
 *
 * React hook for managing dynamic story generation.
 * Handles triggering generation, tracking progress, and error states.
 */

import { GEMINI_MODEL, TASK_THINKING_LEVELS } from '../constants/gemini';
import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { AppState } from 'react-native';
import { storyGenerationService } from '../services/StoryGenerationService';
import { llmService } from '../services/LLMService';
import { createTraceId, llmTrace, log } from '../utils/llmTrace';
import { compactUnderMapSignature, underMapGenerationSignature, UNDER_MAP_EMPTY_SIGNATURE } from '../utils/underMapGeneration';
import {
  isDynamicChapter,
  hasStoryContent,
  getStoryEntryAsync,
  updateGeneratedCache,
  parseCaseNumber,
  formatCaseNumber,
  computeBranchPathKey,
} from '../data/storyContent';
import { saveGeneratedChapter } from '../storage/generatedStoryStorage';
import { secondChoiceResponsesNeeded, mergeSecondChoiceResponses } from '../services/storyGeneration/lazyBranching';

// Generation states
export const GENERATION_STATUS = {
  IDLE: 'idle',
  CHECKING: 'checking',
  GENERATING: 'generating',
  COMPLETE: 'complete',
  ERROR: 'error',
  NOT_CONFIGURED: 'not_configured',
};

// Generation types - distinguishes immediate needs vs background pre-loading
export const GENERATION_TYPE = {
  IMMEDIATE: 'immediate',  // Generating content the player needs right now
  PRELOAD: 'preload',      // Pre-loading upcoming content in background
};

// Cache miss tracking - when player picks unexpected path
export const CACHE_MISS_TYPE = {
  NONE: 'none',            // Content was pre-loaded (expected path)
  UNEXPECTED: 'unexpected', // Player chose unpredicted path, content not ready
};

const UNDER_MAP_PREFETCH_DEBOUNCE_MS = 1200;

/**
 * Hook for managing story generation
 */
export function useStoryGeneration(storyCampaign, settings = {}) {
  const [status, setStatus] = useState(GENERATION_STATUS.IDLE);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [error, setError] = useState(null);
  const [isConfigured, setIsConfigured] = useState(() => {
    try {
      return Boolean(llmService?.isConfigured?.());
    } catch (_e) {
      return false;
    }
  });
  const [generationType, setGenerationType] = useState(GENERATION_TYPE.IMMEDIATE);
  const [isCacheMiss, setIsCacheMiss] = useState(false); // Track unexpected path choices
  const generationRef = useRef(null);
  const lastPredictionRef = useRef(null); // Track what we predicted
  const branchPrefetchInFlightRef = useRef(new Set()); // Prevent duplicate dual-path / chain prefetch bursts
  const underMapPrefetchJobsRef = useRef(new Map()); // key -> latest requested Under-Map refresh job
  const generatedUnderMapSignaturesRef = useRef(new Map()); // key -> signature known to be cached
  const secondChoiceInFlightRef = useRef(new Map()); // dedupe Layer-2 requests per (caseNumber, pathKey, afterChoice)
  const branchingChoicesRef = useRef([]); // TRUE INFINITE BRANCHING: Track player's path through branching narratives
  const underMapRef = useRef(null);  // UNDER-MAP: player's collected fragments, revealed nodes, sealed theories for prompt context
  const statusRef = useRef(status);
  statusRef.current = status;

  // Background resilience: Track app state to handle generation during backgrounding
  const appStateRef = useRef(AppState?.currentState || 'active');
  const wasBackgroundedDuringGenerationRef = useRef(false);
  const generationStartTimeRef = useRef(null);
  const pendingGenerationRef = useRef(null); // Store params for auto-retry on foreground return
  const [shouldAutoRetry, setShouldAutoRetry] = useState(false); // Signal UI to auto-retry

  const qualitySettingsOverride = useMemo(() => {
    const override = {};
    if (typeof settings?.enableProseQualityValidation === 'boolean') {
      override.enableProseQualityValidation = settings.enableProseQualityValidation;
    }
    if (typeof settings?.enableSentenceVarietyValidation === 'boolean') {
      override.enableSentenceVarietyValidation = settings.enableSentenceVarietyValidation;
    }
    if (typeof settings?.enableLLMValidation === 'boolean') {
      override.enableLLMValidation = settings.enableLLMValidation;
    }
    if (typeof settings?.lazyBranchGeneration === 'boolean') {
      override.lazyBranchGeneration = settings.lazyBranchGeneration;
    }
    return override;
  }, [
    settings?.enableProseQualityValidation,
    settings?.enableSentenceVarietyValidation,
    settings?.enableLLMValidation,
    settings?.lazyBranchGeneration,
  ]);

  useEffect(() => {
    if (typeof storyGenerationService.setFullPromptLoggingEnabled === 'function') {
      storyGenerationService.setFullPromptLoggingEnabled(!!settings?.logFullPrompts);
    } else {
      storyGenerationService.fullPromptLoggingEnabled = !!settings?.logFullPrompts;
    }
  }, [settings?.logFullPrompts]);

  const withQualitySettings = useCallback(
    (options = {}) => ({
      ...options,
      qualitySettingsOverride,
    }),
    [qualitySettingsOverride]
  );

  // Keep branchingChoicesRef in sync to avoid stale closures
  useEffect(() => {
    branchingChoicesRef.current = storyCampaign?.branchingChoices || [];
  }, [storyCampaign?.branchingChoices]);


  useEffect(() => {
    underMapRef.current = storyCampaign?.underMap || null;
  }, [storyCampaign?.underMap]);

  // AppState listener for background resilience (stable single subscription via statusRef)
  useEffect(() => {
    const handleAppStateChange = (nextAppState) => {
      if (typeof nextAppState !== 'string') return;
      const wasActive = appStateRef.current === 'active';
      const isNowBackground = /inactive|background/.test(nextAppState);
      const isNowActive = nextAppState === 'active';
      const currentStatus = statusRef.current;

      // Went to background while generating
      if (wasActive && isNowBackground && currentStatus === GENERATION_STATUS.GENERATING) {
        log.debug('useStoryGeneration', 'App backgrounded during generation - tracking for resilience');
        wasBackgroundedDuringGenerationRef.current = true;
      }

      // Returned to foreground
      if (!wasActive && isNowActive) {
        if (wasBackgroundedDuringGenerationRef.current) {
          const elapsed = generationStartTimeRef.current
            ? Math.round((Date.now() - generationStartTimeRef.current) / 1000)
            : 0;
          log.debug('useStoryGeneration', `App returned to foreground after ${elapsed}s - status: ${currentStatus}`);

          // If we have an error and pending generation params, signal auto-retry
          // This handles the case where Android killed the network when we switched apps
          if (currentStatus === GENERATION_STATUS.ERROR && pendingGenerationRef.current) {
            console.log('[useStoryGeneration] Auto-retry after app backgrounded with error');
            setShouldAutoRetry(true);
          }

          wasBackgroundedDuringGenerationRef.current = false;
        }
      }

      appStateRef.current = nextAppState;
    };

    let subscription = null;
    try {
      if (AppState && typeof AppState.addEventListener === 'function') {
        subscription = AppState.addEventListener('change', handleAppStateChange);
      }
    } catch (e) {
      console.warn('[useStoryGeneration] AppState unavailable; skipping background resilience listener:', e?.message);
    }
    return () => {
      try { subscription?.remove?.(); } catch (_e) { /* noop */ }
    };
  }, []);

  // Auto-retry helper: get pending generation params for UI to use
  const getPendingGeneration = useCallback(() => pendingGenerationRef.current, []);

  // Clear auto-retry flag (call after handling the retry)
  const clearAutoRetry = useCallback(() => {
    setShouldAutoRetry(false);
  }, []);

  // Track mounted state and background depth BEFORE any callback references them (avoids TDZ crash)
  const isMountedRef = useRef(true);
  const backgroundDepthRef = useRef(0);
  const userFacingActiveRef = useRef(false);
  const pendingTimeoutsRef = useRef(new Set());

  const beginBackgroundGeneration = useCallback(() => {
    backgroundDepthRef.current += 1;
    if (userFacingActiveRef.current || !isMountedRef.current) return;
    setStatus(GENERATION_STATUS.GENERATING);
    setGenerationType(GENERATION_TYPE.PRELOAD);
  }, []);

  const endBackgroundGeneration = useCallback(() => {
    backgroundDepthRef.current = Math.max(0, backgroundDepthRef.current - 1);
    if (backgroundDepthRef.current > 0 || userFacingActiveRef.current || !isMountedRef.current) return;
    setStatus(GENERATION_STATUS.IDLE);
  }, []);

  /**
   * Prefetch next chapter (Subchapter A) for BOTH possible decision branches.
   * Triggered as soon as Subchapter C is generated so the eventual player choice is seamless.
   */
  const prefetchNextChapterBranchesAfterC = useCallback(async (currentChapter, choiceHistory = [], source = 'unknown', branchingChoices = [], options = {}) => {
    if (!isConfigured) return;
    if (!currentChapter || currentChapter >= 12) return;

    const decisionCaseNumber = formatCaseNumber(currentChapter, 3);
    const nextChapter = currentChapter + 1;
    const nextCaseNumber = formatCaseNumber(nextChapter, 1);

    const traceId = createTraceId(`prefetch_${decisionCaseNumber}`);
    llmTrace('useStoryGeneration', traceId, 'prefetch.branches.requested', {
      source,
      currentChapter,
      decisionCaseNumber,
      nextChapter,
      nextCaseNumber,
      choiceHistoryLength: choiceHistory?.length || 0,
    }, 'info');

    const decisionPathKey = computeBranchPathKey(choiceHistory, currentChapter) || 'ROOT';
    let decisionEntry = null;
    try {
      decisionEntry = await getStoryEntryAsync(decisionCaseNumber, decisionPathKey);
    } catch (e) {
      decisionEntry = null;
    }

    const getOptionDetails = (optionKey) => {
      let d = null;
      if (decisionEntry?.pathDecisions) {
        const branchingChoice = branchingChoices?.find(
          bc => bc.caseNumber === decisionCaseNumber
        );
        const pathKey = branchingChoice?.secondChoice || '1A-2A';
        d = decisionEntry.pathDecisions[pathKey] || decisionEntry.pathDecisions['1A-2A'];
      } else {
        d = decisionEntry?.decision;
      }

      if (!d) return { optionTitle: null, optionFocus: null };

      if (optionKey === 'A' && d.optionA) {
        return { optionTitle: d.optionA.title || null, optionFocus: d.optionA.focus || null };
      }
      if (optionKey === 'B' && d.optionB) {
        return { optionTitle: d.optionB.title || null, optionFocus: d.optionB.focus || null };
      }

      if (Array.isArray(d.options)) {
        const opt = d.options.find((o) => o?.key === optionKey);
        return { optionTitle: opt?.title || null, optionFocus: opt?.focus || null };
      }

      return { optionTitle: null, optionFocus: null };
    };

    const startOne = async (optionKey) => {
      const { optionTitle, optionFocus } = getOptionDetails(optionKey);
      const optimisticHistory = [
        ...(choiceHistory || []),
        {
          caseNumber: decisionCaseNumber,
          optionKey,
          optionTitle,
          optionFocus,
          timestamp: new Date().toISOString(),
        },
      ];

      const nextPathKey = computeBranchPathKey(optimisticHistory, nextChapter);
      const key = `${nextCaseNumber}_${nextPathKey}`;
      if (branchPrefetchInFlightRef.current.has(key)) {
        llmTrace('useStoryGeneration', traceId, 'prefetch.branches.skip.inflight', { key }, 'debug');
        return;
      }

      const underMapForOption = options?.underMapByOption?.[optionKey] || underMapRef.current;
      const underMapSignature = underMapForOption ? underMapGenerationSignature(underMapForOption) : null;
      const existingEntry = await getStoryEntryAsync(nextCaseNumber, nextPathKey);
      if (existingEntry && (!underMapSignature || existingEntry.underMapSignature === underMapSignature)) {
        llmTrace('useStoryGeneration', traceId, 'prefetch.branches.skip.cached', { key }, 'debug');
        return;
      }

      branchPrefetchInFlightRef.current.add(key);

      llmTrace('useStoryGeneration', traceId, 'prefetch.branch.start', {
        key,
        nextCaseNumber,
        optionKey,
        nextPathKey,
        optimisticHistoryLength: optimisticHistory.length,
      }, 'info');

      beginBackgroundGeneration();
      try {
        const entry = await storyGenerationService.generateSubchapter(
          nextChapter,
          1,
          nextPathKey,
          optimisticHistory,
          withQualitySettings({
            traceId: createTraceId(`sg_${nextCaseNumber}_${nextPathKey}`),
            reason: `prefetch-next-chapter-branches:${source}`,
            branchingChoices,
            underMap: underMapForOption,
            refreshKey: underMapSignature ? compactUnderMapSignature(underMapSignature) : null,
          })
        );

        if (entry && isMountedRef.current) {
          updateGeneratedCache(nextCaseNumber, entry.pathKey || nextPathKey, entry);
          if (underMapSignature) {
            generatedUnderMapSignaturesRef.current.set(`${nextCaseNumber}_${entry.pathKey || nextPathKey}`, underMapSignature);
          }
        }
        llmTrace('useStoryGeneration', traceId, 'prefetch.branch.complete', {
          key,
          ok: !!entry,
          isFallback: !!(entry?.isFallback || entry?.isEmergencyFallback),
          wordCount: entry?.wordCount,
        }, 'info');
      } catch (err) {
        llmTrace('useStoryGeneration', traceId, 'prefetch.branch.error', {
          key,
          error: err?.message,
        }, 'warn');
        throw err;
      } finally {
        branchPrefetchInFlightRef.current.delete(key);
        endBackgroundGeneration();
      }
    };

    await Promise.allSettled([
      startOne('A').catch((e) => llmTrace('useStoryGeneration', traceId, 'prefetch.branch.A.failed', { error: e?.message }, 'warn')),
      startOne('B').catch((e) => llmTrace('useStoryGeneration', traceId, 'prefetch.branch.B.failed', { error: e?.message }, 'warn')),
    ]);
  }, [isConfigured, withQualitySettings, beginBackgroundGeneration, endBackgroundGeneration]);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      pendingTimeoutsRef.current.forEach(timeoutId => clearTimeout(timeoutId));
      pendingTimeoutsRef.current.clear();
      underMapPrefetchJobsRef.current.forEach((job) => {
        if (job?.timeoutId) clearTimeout(job.timeoutId);
      });
      underMapPrefetchJobsRef.current.clear();
      branchPrefetchInFlightRef.current.clear();
      secondChoiceInFlightRef.current.clear();
      generationRef.current = null;
      lastPredictionRef.current = null;
    };
  }, []);

  // Check if LLM is configured on mount
  useEffect(() => {
    const checkConfig = async () => {
      await llmService.init();
      if (isMountedRef.current) {
        setIsConfigured(Boolean(llmService.isConfigured()));
      }
    };
    checkConfig();
  }, []);

  // Initialize story generation service
  useEffect(() => {
    storyGenerationService.init();
  }, []);

  /**
   * Configure the LLM service with API key
   */
  const configureLLM = useCallback(async (apiKey, _provider = 'gemini', model = null) => {
    llmService.setApiKey(apiKey);
    const safeModel = typeof model === 'string' && model.toLowerCase().includes('gemini')
      ? model
      : GEMINI_MODEL;
    await llmService.setConfig({ provider: 'gemini', model: safeModel });
    setIsConfigured(true);
    setError(null);
  }, []);

  /**
   * Check if a specific case needs generation
   */
  const needsGeneration = useCallback(async (caseNumber, pathKey) => {
    if (!isDynamicChapter(caseNumber)) {
      return false;
    }
    const hasContent = await hasStoryContent(caseNumber, pathKey);
    return !hasContent;
  }, []);

  /**
   * Generate content for a specific case
   */
  const generateForCase = useCallback(async (caseNumber, pathKey, choiceHistory = [], branchingChoices = null, generationOptions = {}) => {
    const genId = `gen_${Date.now().toString(36)}`;
    const startTime = Date.now();
    const isBackground = !!generationOptions?.background;

    log.debug('useStoryGeneration', `[${genId}] generateForCase called: case=${caseNumber}, path=${pathKey}${isBackground ? ' (background)' : ''}`);
    const traceId = createTraceId(`case_${caseNumber}_${pathKey}`);
    llmTrace('useStoryGeneration', traceId, 'generateForCase.called', {
      caseNumber,
      pathKey,
      choiceHistoryLength: choiceHistory?.length || 0,
      isBackground,
    }, 'info');

    let configuredNow = isConfigured;
    if (!configuredNow) {
      try {
        await llmService.init?.();
        configuredNow = Boolean(llmService.isConfigured?.());
        if (configuredNow && isMountedRef.current) {
          setIsConfigured(true);
        }
      } catch (_e) {
        configuredNow = false;
      }
    }

    if (!configuredNow) {
      console.warn(`[useStoryGeneration] [${genId}] LLM not configured`);
      if (!isBackground) {
        setStatus(GENERATION_STATUS.NOT_CONFIGURED);
        setError('LLM not configured. Please set an API key in settings.');
      }
      return null;
    }

    const { chapter, subchapter } = parseCaseNumber(caseNumber);
    const canonicalPathKey = computeBranchPathKey(choiceHistory, chapter) || pathKey;
    const contentKey = `${caseNumber}_${canonicalPathKey}`;
    const rawRequiredSignature = generationOptions.requireFreshUnderMap && generationOptions.underMap
      ? underMapGenerationSignature(generationOptions.underMap)
      : generationOptions.requireFreshUnderMap
        ? generationOptions.requiredUnderMapSignature || null
        : null;
    const requiredUnderMapSignature = rawRequiredSignature && rawRequiredSignature !== UNDER_MAP_EMPTY_SIGNATURE
      ? rawRequiredSignature
      : null;

    if (!isDynamicChapter(caseNumber)) {
      log.debug('useStoryGeneration', `[${genId}] Skipping - not a dynamic chapter`);
      return null;
    }

    // Check if already generated (consulting BOTH in-memory signature map AND persisted entry.underMapSignature)
    const existingEntry = await getStoryEntryAsync(caseNumber, canonicalPathKey);
    const cachedUnderMapSignature = generatedUnderMapSignaturesRef.current.get(contentKey)
      || existingEntry?.underMapSignature
      || null;
    const cacheSatisfiesUnderMap = !requiredUnderMapSignature || cachedUnderMapSignature === requiredUnderMapSignature;
    if (existingEntry && cacheSatisfiesUnderMap) {
      log.debug('useStoryGeneration', `[${genId}] Content already exists in cache`);
      if (cachedUnderMapSignature) {
        generatedUnderMapSignaturesRef.current.set(contentKey, cachedUnderMapSignature);
      }
      if (!isBackground) setIsCacheMiss(false);
      llmTrace('useStoryGeneration', traceId, 'generateForCase.cache.hit', {
        caseNumber,
        pathKey,
        canonicalPathKey,
      }, 'debug');
      return existingEntry;
    }
    if (existingEntry && requiredUnderMapSignature) {
      log.debug('useStoryGeneration', `[${genId}] Cached content is older than required Under-Map snapshot; refreshing`);
    }

    const priorDecision = Array.isArray(choiceHistory)
      ? [...choiceHistory].reverse().find((c) => parseCaseNumber(c?.caseNumber).chapter === chapter - 1)
      : null;
    const actualOptionKey = priorDecision?.optionKey || null;
    const wasCacheMiss = !!(
      lastPredictionRef.current &&
      actualOptionKey &&
      lastPredictionRef.current.primary !== actualOptionKey &&
      lastPredictionRef.current.confidence >= 0.70
    );

    if (wasCacheMiss && !isBackground) {
      log.debug('useStoryGeneration', `[${genId}] CACHE MISS: predicted=${lastPredictionRef.current.primary}, actual=${pathKey}`);
    }

    if (isBackground) {
      beginBackgroundGeneration();
    } else {
      userFacingActiveRef.current = true;
      setStatus(GENERATION_STATUS.GENERATING);
      setGenerationType(GENERATION_TYPE.IMMEDIATE);
      setIsCacheMiss(wasCacheMiss);
      setError(null);
      setProgress({ current: 0, total: 1 });
      generationStartTimeRef.current = Date.now();
      pendingGenerationRef.current = { caseNumber, chapter, subchapter, pathKey: canonicalPathKey, choiceHistory, branchingChoices };
    }

    log.debug('useStoryGeneration', `[${genId}] Starting generation for Chapter ${chapter}.${subchapter} (path ${canonicalPathKey})...`);

    try {
      if (!isBackground) generationRef.current = true;

      const effectiveBranchingChoices = branchingChoices || branchingChoicesRef.current;
      const entry = await storyGenerationService.generateSubchapter(
        chapter,
        subchapter,
        canonicalPathKey,
        choiceHistory,
        withQualitySettings({
          traceId,
          reason: isBackground ? 'background-generateForCase' : 'immediate-generateForCase',
          isUserFacing: !isBackground,
          branchingChoices: effectiveBranchingChoices,
          underMap: generationOptions.underMap || underMapRef.current,
          forceRegenerate: !!requiredUnderMapSignature,
          refreshKey: requiredUnderMapSignature ? compactUnderMapSignature(requiredUnderMapSignature) : null,
          requiredUnderMapSignature,
        })
      );

      const duration = Date.now() - startTime;

      if (!isBackground && !generationRef.current) {
        log.debug('useStoryGeneration', `[${genId}] Generation cancelled after ${duration}ms, but caching entry`);
        if (entry) {
          updateGeneratedCache(caseNumber, entry?.pathKey || canonicalPathKey, entry);
          if (requiredUnderMapSignature || entry?.underMapSignature) {
            generatedUnderMapSignaturesRef.current.set(
              `${caseNumber}_${entry?.pathKey || canonicalPathKey}`,
              requiredUnderMapSignature || entry.underMapSignature,
            );
          }
        }
        return entry;
      }

      updateGeneratedCache(caseNumber, entry?.pathKey || canonicalPathKey, entry);
      if (requiredUnderMapSignature || entry?.underMapSignature) {
        generatedUnderMapSignaturesRef.current.set(
          `${caseNumber}_${entry?.pathKey || canonicalPathKey}`,
          requiredUnderMapSignature || entry.underMapSignature,
        );
      }
      llmTrace('useStoryGeneration', traceId, 'generateForCase.cache.write', {
        caseNumber,
        pathKey: entry?.pathKey || canonicalPathKey,
        ok: !!entry,
        isFallback: !!(entry?.isFallback || entry?.isEmergencyFallback),
        wordCount: entry?.wordCount,
      }, 'debug');

      if (!isBackground) {
        setProgress({ current: 1, total: 1 });
        pendingGenerationRef.current = null;
        if (entry?.isFallback || entry?.isEmergencyFallback) {
          console.warn(`[useStoryGeneration] [${genId}] Completed with FALLBACK in ${duration}ms: ${entry.fallbackReason || 'unknown reason'}`);
          setStatus(GENERATION_STATUS.COMPLETE);
          setError(entry.fallbackReason || 'Using backup story content');
        } else {
          console.log(`[useStoryGeneration] [${genId}] SUCCESS with AI content in ${duration}ms. Title: "${entry?.title}", wordCount: ${entry?.wordCount || 'unknown'}`);
          setStatus(GENERATION_STATUS.COMPLETE);
        }
      }

      return entry;
    } catch (err) {
      const duration = Date.now() - startTime;
      console.error(`[useStoryGeneration] [${genId}] ERROR after ${duration}ms: ${err.message}`);
      if (!isBackground) {
        setStatus(GENERATION_STATUS.ERROR);
        setError(err.message);
      }
      return null;
    } finally {
      if (isBackground) {
        endBackgroundGeneration();
      } else {
        generationRef.current = false;
        userFacingActiveRef.current = false;
      }
    }
  }, [isConfigured, withQualitySettings, beginBackgroundGeneration, endBackgroundGeneration]);

  /**
   * Generate all subchapters for a chapter
   * @param {number} chapter - Chapter number to generate
   * @param {string} pathKey - Path key (A or B)
   * @param {Array} choiceHistory - Player's choice history
   * @param {Object} options - Optional settings
   * @param {boolean} options.silent - If true, skip progress/status updates (for background preloading)
   */
  const generateChapter = useCallback(async (chapter, pathKey, choiceHistory = [], options = {}) => {
    const canonicalPathKey = computeBranchPathKey(choiceHistory, chapter) || pathKey;
    const { silent = false } = options;

    let configuredNow = isConfigured;
    if (!configuredNow) {
      try {
        await llmService.init?.();
        configuredNow = Boolean(llmService.isConfigured?.());
        if (configuredNow && isMountedRef.current) {
          setIsConfigured(true);
        }
      } catch (_e) {
        configuredNow = false;
      }
    }

    if (!configuredNow) {
      if (!silent && isMountedRef.current) {
        setStatus(GENERATION_STATUS.NOT_CONFIGURED);
        setError('LLM not configured. Please set an API key in settings.');
      }
      return null;
    }

    // Chapter 1A is static, but 1B and 1C are dynamic
    // For generateChapter, we generate all 3 subchapters, so skip only if entirely static
    if (chapter < 1) {
      return null; // Invalid chapter
    }

    // Only update status/progress for non-silent (user-facing) generations.
    // Silent runs track background depth without overwriting an active user-facing overlay.
    if (silent) {
      beginBackgroundGeneration();
    } else {
      userFacingActiveRef.current = true;
      setStatus(GENERATION_STATUS.GENERATING);
      setGenerationType(GENERATION_TYPE.IMMEDIATE);
      setError(null);
      setProgress({ current: 0, total: 3 });
      generationRef.current = true;
    }

    try {
      const results = [];
      for (let sub = 1; sub <= 3; sub++) {
        // Only check cancellation for non-silent (user-facing) generations
        // Silent background generations should run to completion
        if (!silent && !generationRef.current) {
          // Generation was cancelled
          return results;
        }

        // Check if component unmounted (applies to all generations)
        if (!isMountedRef.current) {
          return results;
        }

        const caseNumber = `${String(chapter).padStart(3, '0')}${['A', 'B', 'C'][sub - 1]}`;

        // Skip if already generated
        const hasContent = await hasStoryContent(caseNumber, canonicalPathKey);
        if (hasContent) {
          if (!silent && isMountedRef.current) {
            setProgress({ current: sub, total: 3 });
          }
          continue;
        }

        const entry = await storyGenerationService.generateSubchapter(
          chapter,
          sub,
          canonicalPathKey,
          choiceHistory,
          withQualitySettings({
            traceId: createTraceId(`case_${caseNumber}_${canonicalPathKey}`),
            reason: silent ? 'preload-generateChapter' : 'immediate-generateChapter',
            isUserFacing: !silent,
          })
        );

        updateGeneratedCache(caseNumber, entry?.pathKey || canonicalPathKey, entry);
        results.push(entry);
        if (!silent && isMountedRef.current) {
          setProgress({ current: sub, total: 3 });
        }
      }

      if (!silent && isMountedRef.current) {
        setStatus(GENERATION_STATUS.COMPLETE);
      }
      return results;
    } catch (err) {
      if (!silent && isMountedRef.current) {
        setStatus(GENERATION_STATUS.ERROR);
        setError(err.message);
      } else {
        console.warn(`[useStoryGeneration] Silent generation failed for chapter ${chapter}:`, err.message);
      }
      return null;
    } finally {
      if (silent) {
        endBackgroundGeneration();
      } else {
        generationRef.current = false;
        userFacingActiveRef.current = false;
      }
    }
  }, [isConfigured, withQualitySettings, beginBackgroundGeneration, endBackgroundGeneration]);

  /**
   * Pre-generate the remaining subchapters of the current chapter (B and C)
   * Called when player enters subchapter A to ensure B and C are ready
   * when they finish reading and solving the puzzle for A
   */
  const pregenerateCurrentChapterSiblings = useCallback(async (chapter, pathKey, choiceHistory = []) => {
    if (!isConfigured || chapter < 1) {
      return;
    }

    // For Chapter 1, we generate 1B and 1C when player enters 1A (which is static but has branching)
    // For all other chapters, this generates the B and C subchapters when entering A

    // Capture parameters at call time to prevent stale closure issues
    // Even though JS block scoping handles this, being explicit improves readability
    const targetChapter = chapter;
    const targetPath = pathKey;
    const history = [...choiceHistory]; // Create a copy to prevent mutation issues

    // Generate subchapters B and C SEQUENTIALLY.
    // Each subchapter depends on the previous one for proper context.
    // Running in parallel causes "Missing chapter X.Y" warnings and poor narrative continuity.
    const subchaptersToGenerate = ['B', 'C'];

    // Set status once at the start, not in the loop (prevents thrashing)
    let anyNeedsGen = false;

    for (const subLetter of subchaptersToGenerate) {
      const caseNumber = `${String(targetChapter).padStart(3, '0')}${subLetter}`;
      const needsGen = await needsGeneration(caseNumber, targetPath);

      if (needsGen && isMountedRef.current) {
        if (!anyNeedsGen) {
          // Only claim the status once when we first find something to generate
          beginBackgroundGeneration();
          anyNeedsGen = true;
        }

        const subIndex = { 'B': 2, 'C': 3 }[subLetter];

        try {
          // SEQUENTIAL: Await each subchapter before starting the next.
          // This ensures proper context and prevents mobile network overload.
          const entry = await storyGenerationService.generateSubchapter(
            targetChapter,
            subIndex,
            targetPath,
            history,
            withQualitySettings()
          );

          // Guard against state updates on unmounted component
          if (entry && isMountedRef.current) {
            updateGeneratedCache(caseNumber, targetPath, entry);
          }

          // NOTE: We do NOT prefetch next chapter when C completes.
          // Wait for player to make their decision, then generate the chosen path.
        } catch (err) {
          console.warn(`[useStoryGeneration] Background generation failed for ${caseNumber}:`, err.message);
          // Continue to next subchapter even if this one fails
        }
      }
    }
    if (anyNeedsGen) endBackgroundGeneration();
  }, [isConfigured, needsGeneration, prefetchNextChapterBranchesAfterC, withQualitySettings, beginBackgroundGeneration, endBackgroundGeneration]);

  /**
   * TRUE INFINITE BRANCHING: Generate next subchapter AFTER player completes branching narrative.
   *
   * This is called when saveBranchingChoice() completes (player made their second choice).
   * At this point, we have the player's actual path through the branching narrative,
   * so we generate the next subchapter with proper context (realized narrative).
   *
   * This is the ONLY place where next subchapter generation is triggered - we no longer
   * prefetch eagerly after subchapter generation because that would generate content
   * without the player's branching choices, which is wasteful.
   *
   * @param {string} caseNumber - The case that was just completed (e.g., "002A")
   * @param {string} pathKey - The path key for this case
   * @param {Array} choiceHistory - Chapter-level decision history
   * @param {Array} branchingChoices - Intra-subchapter branching choices
   */
  const triggerPrefetchAfterBranchingComplete = useCallback(async (caseNumber, pathKey, choiceHistory = [], branchingChoices = [], options = {}) => {
    if (!isConfigured) {
      return;
    }

    const { chapter, subchapter } = parseCaseNumber(caseNumber);

    // SUBCHAPTER C FLOW: Do NOT generate next chapter here.
    // Wait for the player to make their chapter-level decision,
    // then generate ONLY the chosen path (via selectStoryDecision in StoryContext).
    if (subchapter === 3) {
      log.debug('useStoryGeneration', 'Subchapter C branching complete - waiting for player decision');
      return;
    }

    // For Chapter 1: subchapter A is static, but B and C are dynamic
    // After completing 1A, we need to generate 1B
    // After completing 1B, we need to generate 1C
    // (Subchapter C case handled above)

    // Generate the NEXT subchapter now that we have branching context
    const nextSubLetter = subchapter === 1 ? 'B' : 'C';
    const nextSubIndex = subchapter === 1 ? 2 : 3;
    const nextCaseNumber = `${String(chapter).padStart(3, '0')}${nextSubLetter}`;

    console.log(`[useStoryGeneration] 🔗 CHAIN: ${caseNumber} → ${nextCaseNumber}`);
    log.debug('useStoryGeneration', `Branching context: ${branchingChoices?.map(bc => `${bc.caseNumber}:${bc.firstChoice}->${bc.secondChoice}`).join(', ') || '(none)'}`);

    // Flush storage to ensure current content is available for context
    try {
      const { flushPendingWrites } = await import('../storage/generatedStoryStorage');
      await flushPendingWrites();
    } catch (err) {
      console.warn('[useStoryGeneration] Failed to flush before generation:', err);
    }

    // Check if generation is needed (should be true since we don't prefetch anymore)
    const underMapSnapshot = options?.underMapSnapshot || null;
    // This prefetch used to pass `underMap` but NO refreshKey, and never recorded
    // the resulting signature. Both halves of that were fatal to its own purpose:
    // the generation key stayed the bare `NNNX_PATH`, so a later signed prefetch
    // for the same scene could not dedupe onto it; and because nothing wrote to
    // generatedUnderMapSignaturesRef, the gate that consumes this scene could
    // never accept it (the freshness check compares a RECORDED signature). So
    // every A->B and B->C burned a full ~25s generation whose output was
    // structurally unusable, while occupying one of only two slots — the slot
    // the player's own request then queued behind.
    const chainUnderMap = underMapSnapshot || underMapRef.current;
    const chainSignature = chainUnderMap ? underMapGenerationSignature(chainUnderMap) : null;
    const canonicalPathKey = computeBranchPathKey(choiceHistory, chapter) || pathKey;
    const contentKey = `${nextCaseNumber}_${canonicalPathKey}`;
    const existingEntry = await getStoryEntryAsync(nextCaseNumber, canonicalPathKey);
    const cachedSignature = generatedUnderMapSignaturesRef.current.get(contentKey)
      || existingEntry?.underMapSignature
      || null;
    const signatureChanged = Boolean(
      chainSignature
      && chainSignature !== UNDER_MAP_EMPTY_SIGNATURE
      && cachedSignature !== chainSignature
    );
    const needsGen = !existingEntry || signatureChanged;
    const inFlightKey = `chain:${contentKey}:${chainSignature ? compactUnderMapSignature(chainSignature) : 'none'}`;

    if (needsGen && branchPrefetchInFlightRef.current.has(inFlightKey)) {
      log.debug('useStoryGeneration', `⏭️ ${nextCaseNumber} chain prefetch already in-flight (${inFlightKey})`);
      return;
    }

    if (needsGen && isMountedRef.current) {
      const genStartTime = Date.now();
      branchPrefetchInFlightRef.current.add(inFlightKey);
      beginBackgroundGeneration();
      try {
        // Pass branchingChoices so the context includes realized narrative
        const entry = await storyGenerationService.generateSubchapter(
          chapter,
          nextSubIndex,
          canonicalPathKey,
          choiceHistory,
          withQualitySettings({
            branchingChoices,
            underMap: chainUnderMap, // UNDER-MAP: steer next scene by collected fragments + sealed theory
            refreshKey: chainSignature ? compactUnderMapSignature(chainSignature) : null,
            forceRegenerate: signatureChanged,
            requiredUnderMapSignature: signatureChanged ? chainSignature : null,
            reason: underMapSnapshot
              ? 'triggerPrefetchAfterBranchingComplete:post-backfill-under-map'
              : 'triggerPrefetchAfterBranchingComplete:with-branching-context',
            // A/B preloads are latency-critical; if they are still running when
            // the player continues, the app waits on this same request.
            thinkingLevel: TASK_THINKING_LEVELS.narrative,
          })
        );

        const genDuration = Date.now() - genStartTime;
        if (entry && isMountedRef.current) {
          const cachedPath = entry.pathKey || canonicalPathKey;
          updateGeneratedCache(nextCaseNumber, cachedPath, entry);
          if (chainSignature) {
            // Without this the scene is generated and stored but can never be
            // ACCEPTED by a freshness-gated read.
            generatedUnderMapSignaturesRef.current.set(`${nextCaseNumber}_${cachedPath}`, chainSignature);
          }
          console.log(`[useStoryGeneration] ✅ CHAIN COMPLETE: ${nextCaseNumber} generated in ${(genDuration/1000).toFixed(1)}s`);
        }
      } catch (err) {
        const genDuration = Date.now() - genStartTime;
        console.warn(`[useStoryGeneration] ❌ Generation failed for ${nextCaseNumber} after ${(genDuration/1000).toFixed(1)}s:`, err.message);
      } finally {
        branchPrefetchInFlightRef.current.delete(inFlightKey);
        endBackgroundGeneration();
      }
    } else if (!needsGen) {
      log.debug('useStoryGeneration', `⏭️ ${nextCaseNumber} already exists with matching signature, skipping generation`);
    }
  }, [isConfigured, withQualitySettings, beginBackgroundGeneration, endBackgroundGeneration]);

  const runUnderMapPrefetchJob = useCallback(async (key) => {
    const job = underMapPrefetchJobsRef.current.get(key);
    if (!job || job.inFlight || !job.latestArgs) return;

    const args = job.latestArgs;
    const targetSignature = job.desiredSignature;
    job.inFlight = true;
    job.timeoutId = null;
    underMapPrefetchJobsRef.current.set(key, job);

    const { chapter, subchapter } = parseCaseNumber(args.caseNumber);
    const nextSubIndex = subchapter + 1;
    const nextCaseNumber = formatCaseNumber(chapter, nextSubIndex);
    const refreshKey = compactUnderMapSignature(targetSignature);
    const traceId = createTraceId(`um_prefetch_${nextCaseNumber}_${refreshKey}`);

    beginBackgroundGeneration();
    try {
      const entry = await storyGenerationService.generateSubchapter(
        chapter,
        nextSubIndex,
        args.pathKey,
        args.choiceHistory,
        withQualitySettings({
          traceId,
          reason: 'under-map-reveal-prefetch',
          branchingChoices: args.branchingChoices,
          underMap: args.underMap,
          // The signature belongs in the generation key, or the descent's own
          // ensureStoryContent (which passes it) runs under a different key and
          // opens a SECOND generation instead of deduping onto this one.
          refreshKey,
        }),
      );

      if (entry && isMountedRef.current) {
        const cachedPathKey = entry.pathKey || args.pathKey;
        updateGeneratedCache(nextCaseNumber, cachedPathKey, entry);
        // Record what this prefetch is signed for. Without it the freshness
        // guard could never be satisfied by a prefetch, so every warmed scene
        // was regenerated at the gate anyway.
        generatedUnderMapSignaturesRef.current.set(`${nextCaseNumber}_${cachedPathKey}`, targetSignature);
        log.debug('useStoryGeneration', `Under-Map prefetch cached ${nextCaseNumber} (${refreshKey})`);
      }
    } catch (err) {
      console.warn(`[useStoryGeneration] Under-Map prefetch failed for ${nextCaseNumber}:`, err.message);
    } finally {
      endBackgroundGeneration();
      const current = underMapPrefetchJobsRef.current.get(key);
      if (current) {
        current.inFlight = false;
        if (current.desiredSignature && current.desiredSignature !== targetSignature && isMountedRef.current) {
          current.timeoutId = setTimeout(() => runUnderMapPrefetchJob(key), 0);
          underMapPrefetchJobsRef.current.set(key, current);
        } else {
          underMapPrefetchJobsRef.current.set(key, current);
        }
      }
    }
  }, [withQualitySettings, beginBackgroundGeneration, endBackgroundGeneration]);

  const prefetchNextSubchapterWithUnderMap = useCallback((caseNumber, pathKey, choiceHistory = [], branchingChoices = [], underMapSnapshot = null) => {
    if (!isConfigured || !caseNumber || !underMapSnapshot) return;
    const { chapter, subchapter } = parseCaseNumber(caseNumber);
    if (subchapter >= 3) return;

    const nextCaseNumber = formatCaseNumber(chapter, subchapter + 1);
    const key = `${nextCaseNumber}_${pathKey || 'ROOT'}`;
    const signature = underMapGenerationSignature(underMapSnapshot);
    if (generatedUnderMapSignaturesRef.current.get(key) === signature) return;

    const current = underMapPrefetchJobsRef.current.get(key) || {};
    if (current.timeoutId) clearTimeout(current.timeoutId);
    const nextJob = {
      ...current,
      desiredSignature: signature,
      latestArgs: {
        caseNumber,
        pathKey,
        choiceHistory,
        branchingChoices,
        underMap: underMapSnapshot,
      },
    };
    nextJob.timeoutId = setTimeout(() => runUnderMapPrefetchJob(key), UNDER_MAP_PREFETCH_DEBOUNCE_MS);
    underMapPrefetchJobsRef.current.set(key, nextJob);
  }, [isConfigured, runUnderMapPrefetchJob]);

  /**
   * TRUE INFINITE BRANCHING: Speculative prefetch after first choice is made.
   *
   * When the player makes their first choice in a subchapter (e.g., "1B"), we know
   * they'll end up on one of 3 possible second-choice endings (1B-2A, 1B-2B, 1B-2C).
   *
   * This function generates 3 versions of the NEXT subchapter, one for each possible
   * second choice the player might make. This happens while the player is still reading
   * their first choice response and making their second choice - typically 30-60+ seconds.
   *
   * Result: By the time the player completes the subchapter, the next subchapter
   * is already generated and ready, creating a seamless experience.
   *
   * @param {string} caseNumber - Current case (e.g., "002A")
   * @param {string} firstChoiceKey - The first choice made (e.g., "1B")
   * @param {string} pathKey - The path key for this case
   * @param {Array} choiceHistory - Chapter-level decision history
   * @param {Array} existingBranchingChoices - Previously made branching choices
   */
  const speculativePrefetchForFirstChoice = useCallback(async (
    caseNumber,
    firstChoiceKey,
    pathKey,
    choiceHistory = [],
    existingBranchingChoices = []
  ) => {
    if (!isConfigured) {
      return;
    }

    const { chapter, subchapter } = parseCaseNumber(caseNumber);

    // Chapter 1A is static but has branching, so speculative prefetch should work for 1B generation
    // Skip invalid chapters
    if (chapter < 1) {
      return;
    }

    // Only for subchapters A (1) and B (2) - subchapter C is the decision point
    if (subchapter >= 3) {
      return;
    }

    log.debug('useStoryGeneration', `Speculative prefetch: player chose ${firstChoiceKey} in ${caseNumber}, generating 3 versions`);

    // Determine the next subchapter
    const nextSubchapter = subchapter + 1;
    const nextSubLetter = { 2: 'B', 3: 'C' }[nextSubchapter];
    const nextCaseNumber = `${String(chapter).padStart(3, '0')}${nextSubLetter}`;

    // The 3 possible second choices based on first choice
    // If firstChoiceKey is "1B", second choices are "1B-2A", "1B-2B", "1B-2C"
    const secondChoiceOptions = ['2A', '2B', '2C'];

    // Flush storage first
    try {
      const { flushPendingWrites } = await import('../storage/generatedStoryStorage');
      await flushPendingWrites();
    } catch (err) {
      console.warn('[useStoryGeneration] Failed to flush before speculative prefetch:', err);
    }

    // Generate 3 versions SEQUENTIALLY (avoid timeout issues on mobile)
    for (const secondSuffix of secondChoiceOptions) {
      const speculativeSecondChoice = `${firstChoiceKey}-${secondSuffix}`;

      // Build the speculative branchingChoices as if player made this second choice
      const speculativeBranchingChoices = [
        ...existingBranchingChoices,
        {
          caseNumber,
          firstChoice: firstChoiceKey,
          secondChoice: speculativeSecondChoice,
          completedAt: new Date().toISOString(),
          isSpeculative: true, // Mark as speculative for debugging
        },
      ];

      log.debug('useStoryGeneration', `Generating ${nextCaseNumber} for path ${speculativeSecondChoice}...`);

      beginBackgroundGeneration();
      try {
        // Generate with the speculative branching choices context
        const entry = await storyGenerationService.generateSubchapter(
          chapter,
          nextSubchapter,
          pathKey,
          choiceHistory,
          withQualitySettings({
            branchingChoices: speculativeBranchingChoices,
            reason: 'speculativePrefetchForFirstChoice',
            speculativeSecondChoice, // Pass this for potential cache keying
          })
        );

        if (entry && isMountedRef.current) {
          // Store with the speculative branching path so we can retrieve it later
          // The cache key will be: ${nextCaseNumber}_${pathKey}_${speculativeSecondChoice}
          updateGeneratedCache(nextCaseNumber, pathKey, entry, speculativeSecondChoice);
          log.debug('useStoryGeneration', `✅ Cached ${nextCaseNumber} for ${speculativeSecondChoice}`);
        }
      } catch (err) {
        console.warn(`[useStoryGeneration] Speculative prefetch failed for ${speculativeSecondChoice}:`, err.message);
        // Continue with other branches even if one fails
      } finally {
        endBackgroundGeneration();
      }
    }

    log.debug('useStoryGeneration', `Speculative prefetch complete: 3 versions of ${nextCaseNumber} ready`);
  }, [isConfigured, withQualitySettings, beginBackgroundGeneration, endBackgroundGeneration]);

  /**
   * Analyze choice history to predict most likely next path
   * Returns the path (A or B) that the player is more likely to choose
   *
   * Enhanced with DECISION FRAMING ANALYSIS:
   * - Analyzes the upcoming decision text to detect aggressive vs cautious framing
   * - If player's personality aligns with a framed option, increases confidence
   *
   * @param {Array} choiceHistory - Array of previous choices
   * @param {Object} upcomingDecision - Optional: the decision object for the upcoming choice
   */
  const predictNextPath = useCallback((choiceHistory, upcomingDecision = null) => {
    if (!choiceHistory || choiceHistory.length === 0) {
      // No history - default to A (slightly more common first choice)
      // Increased base confidence from 0.55 to 0.60 to reduce cache misses
      return { primary: 'A', secondary: 'B', confidence: 0.60 };
    }

    // Count A vs B choices with weighted recency
    const counts = { A: 0, B: 0 };
    // Weight recent choices MORE heavily (exponential instead of linear)
    choiceHistory.forEach((choice, index) => {
      // Exponential weighting: later choices count more
      const weight = Math.pow(1.5, index);
      counts[choice.optionKey] = (counts[choice.optionKey] || 0) + weight;
    });

    const total = counts.A + counts.B;
    const aRatio = counts.A / total;

    // Determine player personality from choice patterns
    let playerPersonality = 'balanced';
    if (aRatio > 0.65) {
      // In this game, Option A is generally framed as the more methodical/evidence-first choice.
      playerPersonality = 'methodical';
    } else if (aRatio < 0.35) {
      // Option B is generally framed as the more aggressive/direct choice.
      playerPersonality = 'aggressive';
    }

    // ========== DECISION PERSONALITY ALIGNMENT ANALYSIS ==========
    // Uses LLM-generated personalityAlignment when available, falls back to regex framing analysis
    let framingBonus = 0;
    let framingPrediction = null;
    let alignmentSource = null;

    if (upcomingDecision?.optionA && upcomingDecision?.optionB) {
      // PRIORITY 1: Use LLM-generated personalityAlignment if available (most accurate)
      const normalizeAlignment = (value) => {
        const normalized = typeof value === 'string' ? value.toLowerCase() : '';
        if (!normalized) return null;
        if (normalized === 'cautious') return 'methodical';
        if (normalized === 'neutral') return 'balanced';
        return normalized;
      };

      const optionAAlignment = normalizeAlignment(upcomingDecision.optionA.personalityAlignment);
      const optionBAlignment = normalizeAlignment(upcomingDecision.optionB.personalityAlignment);

      if (optionAAlignment || optionBAlignment) {
        alignmentSource = 'llm';

        // Match player personality to option alignment
        if (playerPersonality === 'aggressive') {
          if (optionAAlignment === 'aggressive' && optionBAlignment !== 'aggressive') {
            framingBonus = 0.15; // Higher bonus for explicit LLM alignment
            framingPrediction = 'A';
          } else if (optionBAlignment === 'aggressive' && optionAAlignment !== 'aggressive') {
            framingBonus = 0.15;
            framingPrediction = 'B';
          }
        } else if (playerPersonality === 'methodical') {
          if (optionAAlignment === 'methodical' && optionBAlignment !== 'methodical') {
            framingBonus = 0.15;
            framingPrediction = 'A';
          } else if (optionBAlignment === 'methodical' && optionAAlignment !== 'methodical') {
            framingBonus = 0.15;
            framingPrediction = 'B';
          }
        }

        // For balanced players, prefer balanced options if available
        if (playerPersonality === 'balanced') {
          if (optionAAlignment === 'balanced' && optionBAlignment !== 'balanced') {
            framingBonus = 0.08;
            framingPrediction = 'A';
          } else if (optionBAlignment === 'balanced' && optionAAlignment !== 'balanced') {
            framingBonus = 0.08;
            framingPrediction = 'B';
          }
        }
      }

      // PRIORITY 2: Fall back to regex-based framing analysis if no LLM alignment
      if (!framingPrediction) {
        alignmentSource = 'regex';
        const optionATitle = (upcomingDecision.optionA.title || '').toLowerCase();
        const optionBTitle = (upcomingDecision.optionB.title || '').toLowerCase();
        const optionAFocus = (upcomingDecision.optionA.focus || '').toLowerCase();
        const optionBFocus = (upcomingDecision.optionB.focus || '').toLowerCase();

        // Aggressive/Direct keywords
        const aggressivePatterns = /\b(confront|direct|demand|force|now|immediately|attack|charge|push|challenge|expose|reveal|accuse)\b/i;

        // Cautious/Methodical keywords
        const cautiousPatterns = /\b(gather|wait|investigate|careful|evidence|plan|prepare|observe|patience|consider|analyze|research|surveillance)\b/i;

        const optionAIsAggressive = aggressivePatterns.test(optionATitle) || aggressivePatterns.test(optionAFocus);
        const optionBIsCautious = cautiousPatterns.test(optionBTitle) || cautiousPatterns.test(optionBFocus);
        const optionBIsAggressive = aggressivePatterns.test(optionBTitle) || aggressivePatterns.test(optionBFocus);
        const optionAIsCautious = cautiousPatterns.test(optionATitle) || cautiousPatterns.test(optionAFocus);

        // If player personality aligns with option framing, boost confidence
        if (playerPersonality === 'aggressive' && optionAIsAggressive && !optionBIsAggressive) {
          framingBonus = 0.10;
          framingPrediction = 'A';
        } else if (playerPersonality === 'aggressive' && optionBIsAggressive && !optionAIsAggressive) {
          framingBonus = 0.10;
          framingPrediction = 'B';
        } else if (playerPersonality === 'methodical' && optionBIsCautious && !optionAIsCautious) {
          framingBonus = 0.10;
          framingPrediction = 'B';
        } else if (playerPersonality === 'methodical' && optionAIsCautious && !optionBIsCautious) {
          framingBonus = 0.10;
          framingPrediction = 'A';
        }
      }
    }

    // ========== FINAL PREDICTION ==========
    let primary, secondary, confidence;

    // If player has shown strong preference, predict that path
    if (aRatio > 0.65) {
      primary = 'A';
      secondary = 'B';
      confidence = Math.min(0.85, aRatio + framingBonus); // Cap at 85%
    } else if (aRatio < 0.35) {
      primary = 'B';
      secondary = 'A';
      confidence = Math.min(0.85, (1 - aRatio) + framingBonus);
    } else {
      // Balanced player - use framing prediction if available, else recent choice
      if (framingPrediction) {
        primary = framingPrediction;
        secondary = framingPrediction === 'A' ? 'B' : 'A';
        confidence = 0.60 + framingBonus;
      } else {
        // Use most recent choice as tiebreaker
        const lastChoice = choiceHistory[choiceHistory.length - 1]?.optionKey || 'A';
        primary = lastChoice;
        secondary = lastChoice === 'A' ? 'B' : 'A';
        confidence = 0.55;
      }
    }

    return { primary, secondary, confidence, playerPersonality, framingUsed: !!framingPrediction, alignmentSource };
  }, []);

  /**
   * Pre-generate upcoming content with MULTI-TIER lookahead strategy
   * Uses player's choice history to prioritize likely paths
   * Now generates up to 2 chapters ahead for seamless gameplay
   *
   * BALANCED PLAYER OPTIMIZATION: For players with balanced/unpredictable patterns,
   * both paths are generated in TRUE parallel to eliminate cache miss latency.
   */
  const pregenerate = useCallback(async (currentChapter, pathKey, choiceHistory = []) => {
    // Every other background path brackets itself with begin/endBackgroundGeneration,
    // which restores the status on a depth counter. This one wrote
    // setStatus(GENERATING) directly and never cleared it, so once a speculative
    // pre-generation ran, the app reported "generating" for the rest of the
    // session: the Desk's spinner never stopped and the overlay logic that keys
    // off it could not tell a real wait from a finished one.
    if (!isConfigured || currentChapter >= 12) {
      return;
    }
    beginBackgroundGeneration();
    try {

      // ========== TIER 1: Immediate next chapter (highest priority) ==========
      const nextChapter = currentChapter + 1;
      const firstCaseOfNextChapter = `${String(nextChapter).padStart(3, '0')}A`;

      // Predict which path player is more likely to choose
      const prediction = predictNextPath(choiceHistory);

      // Store prediction for cache miss detection
      lastPredictionRef.current = prediction;

      // ========== BALANCED PLAYER DETECTION ==========
      // For balanced players (low confidence OR explicitly balanced personality),
      // generate BOTH paths immediately in true parallel to eliminate wait times
      const isBalancedPlayer = prediction.playerPersonality === 'balanced' ||
                               prediction.confidence < 0.70;

      // Check what needs generation upfront (parallel async checks)
      const speculativeHistoryPrimary = [
        ...choiceHistory,
        {
          caseNumber: formatCaseNumber(currentChapter, 3),
          optionKey: prediction.primary,
          timestamp: new Date().toISOString()
        }
      ];

      const speculativeHistorySecondary = [
        ...choiceHistory,
        {
          caseNumber: formatCaseNumber(currentChapter, 3),
          optionKey: prediction.secondary,
          timestamp: new Date().toISOString()
        }
      ];

      // Compute cumulative branch keys for next chapter for each speculative decision.
      const primaryNextPathKey = computeBranchPathKey(speculativeHistoryPrimary, nextChapter);
      const secondaryNextPathKey = computeBranchPathKey(speculativeHistorySecondary, nextChapter);

      const [needsPrimaryGen, needsSecondaryGen] = await Promise.all([
        needsGeneration(firstCaseOfNextChapter, primaryNextPathKey),
        needsGeneration(firstCaseOfNextChapter, secondaryNextPathKey),
      ]);

      // ========== SEQUENTIAL GENERATION FOR BALANCED PLAYERS ==========
      // Mobile networks struggle with concurrent long-running requests, so we run them one at a time.
      if (isBalancedPlayer) {
        log.debug('useStoryGeneration', `Balanced player detected (confidence: ${prediction.confidence.toFixed(2)}). Generating both paths.`);


        // Generate primary path first, then secondary
        if (needsPrimaryGen) {
          await generateChapter(nextChapter, primaryNextPathKey, speculativeHistoryPrimary, { silent: true });
        }
        if (needsSecondaryGen) {
          await generateChapter(nextChapter, secondaryNextPathKey, speculativeHistorySecondary, { silent: true });
        }
      } else {
        // ========== CONFIDENT PREDICTION: Prioritize primary path ==========
        // Sequential generation to avoid overwhelming mobile networks
        if (needsPrimaryGen) {
          await generateChapter(nextChapter, primaryNextPathKey, speculativeHistoryPrimary, { silent: true });
        }

        // Generate secondary path if:
        // 1. Primary is already generated, OR
        // 2. Player has made many choices (has shown varied behavior)
        const shouldGenerateSecondary = !needsPrimaryGen || choiceHistory.length >= 3;

        if (shouldGenerateSecondary && needsSecondaryGen) {
          await generateChapter(nextChapter, secondaryNextPathKey, speculativeHistorySecondary, { silent: true });
        }
      }

      // ========== TIER 2: Two chapters ahead (lower priority, speculative) ==========
      // Only generate if next chapter is already mostly ready and we're past early game
      if (currentChapter >= 3 && nextChapter < 12 && !needsPrimaryGen) {
        const twoAheadChapter = currentChapter + 2;
        const firstCaseTwoAhead = `${String(twoAheadChapter).padStart(3, '0')}A`;

        // Build speculative history for two chapters ahead (assume primary path for both)
        const speculativeHistoryTier2 = [
          ...choiceHistory,
          {
            caseNumber: formatCaseNumber(currentChapter, 3),
            optionKey: prediction.primary,
            timestamp: new Date().toISOString()
          },
          {
            caseNumber: formatCaseNumber(nextChapter, 3),
            optionKey: prediction.primary, // Assume same pattern continues
            timestamp: new Date().toISOString()
          }
        ];

        const tier2PathKey = computeBranchPathKey(speculativeHistoryTier2, twoAheadChapter);
        const needsTier2Gen = await needsGeneration(firstCaseTwoAhead, tier2PathKey);

        if (needsTier2Gen) {
          // Use a slight delay to prioritize Tier 1 completion
          // Track timeout for cleanup on unmount
          const timeoutId = setTimeout(async () => {
            pendingTimeoutsRef.current.delete(timeoutId);

            // Guard against unmounted component
            if (!isMountedRef.current) return;

            beginBackgroundGeneration();
            // Only generate first subchapter of Tier 2 to save resources
            const tier2CaseNumber = firstCaseTwoAhead;
            const { chapter: tier2Chapter, subchapter: tier2Sub } = parseCaseNumber(tier2CaseNumber);
            try {
              await storyGenerationService.generateSubchapter(
                tier2Chapter,
                tier2Sub,
                tier2PathKey,
                speculativeHistoryTier2,
                withQualitySettings()
              );
            } catch (err) {
              console.warn('[useStoryGeneration] Tier 2 pre-load failed:', err.message);
            } finally {
              endBackgroundGeneration();
            }
          }, 5000); // 5 second delay to prioritize Tier 1

          pendingTimeoutsRef.current.add(timeoutId);
        }
      }
    } finally {
      endBackgroundGeneration();
    }
  }, [isConfigured, needsGeneration, generateChapter, predictNextPath, withQualitySettings, beginBackgroundGeneration, endBackgroundGeneration]);

  /**
   * Cancel ongoing generation
   */
  const cancelGeneration = useCallback(() => {
    generationRef.current = false;
    userFacingActiveRef.current = false;
    setStatus(GENERATION_STATUS.IDLE);
  }, []);

  /**
   * Reset error state
   */
  const clearError = useCallback(() => {
    setError(null);
    setStatus(GENERATION_STATUS.IDLE);
  }, []);

  /**
   * Clear all in-memory signature caches, prefetch jobs, pending timers, and
   * in-flight tracking maps during full progress wipe or campaign restart/NG+.
   */
  const resetGenerationTracking = useCallback(() => {
    generationRef.current = false;
    userFacingActiveRef.current = false;
    backgroundDepthRef.current = 0;
    lastPredictionRef.current = null;
    pendingGenerationRef.current = null;
    wasBackgroundedDuringGenerationRef.current = false;
    branchPrefetchInFlightRef.current.clear();
    generatedUnderMapSignaturesRef.current.clear();
    secondChoiceInFlightRef.current.clear();
    pendingTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    pendingTimeoutsRef.current.clear();
    underMapPrefetchJobsRef.current.forEach((job) => {
      if (job?.timeoutId) clearTimeout(job.timeoutId);
    });
    underMapPrefetchJobsRef.current.clear();
    if (isMountedRef.current) {
      setShouldAutoRetry(false);
      setIsCacheMiss(false);
      setError(null);
      setStatus(GENERATION_STATUS.IDLE);
    }
  }, []);

  // LAZY BRANCHING (Layer 2): fill in the 3 second-choice response bodies for the
  // firstChoice the player just picked, then persist + return the merged entry.
  // Deduplicated per (caseNumber, pathKey, afterChoice) while in-flight.
  // No-op when the content is already complete (full-tree / flag off).
  const ensureSecondChoiceResponses = useCallback(async (caseNumber, pathKey, afterChoice, knownBranchingNarrative = null) => {
    if (!caseNumber || !afterChoice) return knownBranchingNarrative || null;
    let entry = null;
    let bn = knownBranchingNarrative;
    if (!bn) {
      entry = await getStoryEntryAsync(caseNumber, pathKey);
      bn = entry?.branchingNarrative || null;
    }
    if (!bn) return null;
    if (!secondChoiceResponsesNeeded(bn, afterChoice)) return bn;

    const normalizedChoice = String(afterChoice).trim().toUpperCase();
    const dedupeKey = `${caseNumber}_${pathKey || 'ROOT'}_${normalizedChoice}`;
    const existingInFlight = secondChoiceInFlightRef.current.get(dedupeKey);
    if (existingInFlight) {
      log.debug('useStoryGeneration', `Deduping in-flight Layer-2 generation for ${dedupeKey}`);
      return existingInFlight;
    }

    const work = (async () => {
      try {
        const payload = await storyGenerationService.generateSecondChoiceResponses(
          afterChoice,
          bn,
          { requestContext: { caseNumber, pathKey }, underMap: underMapRef.current },
        );
        const mergedBN = mergeSecondChoiceResponses(bn, afterChoice, payload);
        try {
          const baseEntry = entry || (await getStoryEntryAsync(caseNumber, pathKey)) || { branchingNarrative: bn };
          const effectivePathKey = baseEntry.pathKey || pathKey;
          let mergedFragments = Array.isArray(baseEntry.fragments) ? baseEntry.fragments : [];
          try {
            const derived = storyGenerationService._deriveFragmentsFromBranching?.(mergedBN) || [];
            if (derived.length) {
              mergedFragments = storyGenerationService._normalizeFragments?.([...mergedFragments, ...derived]) || mergedFragments;
            }
          } catch (_deriveErr) { /* merged prose is still usable without new fragments */ }

          // Keep canonical narrative populated with the newly materialized ending if missing
          let nextNarrative = baseEntry.narrative || '';
          if (!nextNarrative && mergedBN.opening?.text) {
            const firstOpt = (mergedBN.firstChoice?.options || []).find((o) => String(o?.key || '').toUpperCase() === normalizedChoice)
              || mergedBN.firstChoice?.options?.[0];
            const secGroup = (mergedBN.secondChoices || []).find((sc) => String(sc?.afterChoice || '').toUpperCase() === normalizedChoice);
            const secOpt = secGroup?.options?.find((o) => o?.response) || secGroup?.options?.[0];
            nextNarrative = [mergedBN.opening?.text, firstOpt?.response, secOpt?.response].filter(Boolean).join('\n\n');
          }

          // CRITICAL: Bump generatedAt so saveGeneratedChapter's existingDate >= newDate guard
          // persists Layer-2 responses instead of silently dropping them!
          const updatedEntry = {
            ...baseEntry,
            branchingNarrative: mergedBN,
            fragments: mergedFragments,
            narrative: nextNarrative || baseEntry.narrative,
            generatedAt: new Date().toISOString(),
          };
          updateGeneratedCache(caseNumber, effectivePathKey, updatedEntry);
          if (!storyGenerationService.generatedStory) {
            storyGenerationService.generatedStory = { chapters: {} };
          }
          storyGenerationService.generatedStory.chapters[`${caseNumber}_${effectivePathKey}`] = updatedEntry;
          await saveGeneratedChapter(caseNumber, effectivePathKey, updatedEntry);
        } catch (_persistErr) { /* live screen still receives mergedBN */ }
        return mergedBN;
      } catch (e) {
        log.debug('useStoryGeneration', `Layer-2 generation failed for ${caseNumber} ${afterChoice}: ${e.message}`);
        throw e;
      } finally {
        secondChoiceInFlightRef.current.delete(dedupeKey);
      }
    })();

    secondChoiceInFlightRef.current.set(dedupeKey, work);
    return work;
  }, []);

  return {
    // State
    status,
    progress,
    error,
    isConfigured,
    ensureSecondChoiceResponses,
    isGenerating: status === GENERATION_STATUS.GENERATING,
    generationType,
    isPreloading: status === GENERATION_STATUS.GENERATING && generationType === GENERATION_TYPE.PRELOAD,
    isCacheMiss, // True when player chose an unexpected path and content wasn't pre-loaded

    // Background resilience: auto-retry when returning from background after network failure
    shouldAutoRetry, // True when app returned from background with failed generation
    getPendingGeneration, // Get { chapter, subchapter, pathKey, choiceHistory, branchingChoices } for retry
    clearAutoRetry, // Clear the auto-retry flag after handling

    // Actions
    configureLLM,
    needsGeneration,
    generateForCase,
    generateChapter,
    pregenerate,
    pregenerateCurrentChapterSiblings,
    prefetchNextChapterBranchesAfterC, // Prefetch both decision paths when entering subchapter C
    triggerPrefetchAfterBranchingComplete, // TRUE INFINITE BRANCHING: Prefetch siblings after branching choice is made
    prefetchNextSubchapterWithUnderMap, // UNDER-MAP: refresh next scene when revealed truths change
    speculativePrefetchForFirstChoice, // TRUE INFINITE BRANCHING: Prefetch 3 second-choice paths after first choice
    cancelGeneration,
    clearError,
    resetGenerationTracking,
  };
}

export default useStoryGeneration;
