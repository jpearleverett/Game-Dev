import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import {
  createBlankProgress,
  createBlankStoryCampaign,
  createBlankEndingsState,
  createBlankAchievementsState,
  createBlankChapterCheckpoints,
  createBlankGameplayStats,
  loadStoredProgress,
  saveStoredProgress,
  migrateProgress,
} from '../storage/progressStorage';
import storyGenerationService from '../services/StoryGenerationService';
import { normalizeStoryCampaignShape } from '../utils/gameLogic';
import { SEASON_ONE_CASES, SEASON_ONE_CASE_COUNT } from '../data/cases';
import { getCaseByNumber } from '../utils/gameLogic';

// Debounce delay for auto-save (ms) - prevents excessive writes during rapid state changes
const SAVE_DEBOUNCE_MS = 500;

export function usePersistence() {
  const [progress, setProgress] = useState(createBlankProgress());
  const [hydrationComplete, setHydrationComplete] = useState(false);
  const saveTimerRef = useRef(null);

  // Hydrate on mount
  useEffect(() => {
    const hydrate = async () => {
      let stored = null;
      const blank = createBlankProgress();
      try {
        stored = await loadStoredProgress();

        if (!stored) {
          stored = blank;
        } else {
          // Migrate old progress to new format
          stored = migrateProgress(stored) || stored;
        
          // Merge settings
          stored.settings = { ...blank.settings, ...(stored.settings || {}) };

          // The counters the Stats screen and submitGuess read. Only
          // unlockedCaseIds was ever repaired, so a save written before these
          // existed (or corrupted to a non-array) threw on the first .length or
          // .includes and took hydration down with it.
          if (!Array.isArray(stored.solvedCaseIds)) stored.solvedCaseIds = [];
          if (!Array.isArray(stored.failedCaseIds)) stored.failedCaseIds = [];
          if (!Array.isArray(stored.unlockedCaseIds)) stored.unlockedCaseIds = [...blank.unlockedCaseIds];
          if (!stored.attemptsDistribution || typeof stored.attemptsDistribution !== 'object') {
            stored.attemptsDistribution = { ...blank.attemptsDistribution };
          }
          if (!stored.seenLessons || typeof stored.seenLessons !== 'object') stored.seenLessons = {};
        
          // Type checks
          if (typeof stored.seenPrologue !== 'boolean') stored.seenPrologue = false;
          if (typeof stored.premiumUnlocked !== 'boolean') stored.premiumUnlocked = false;
        
          // Normalize story
          if (!stored.storyCampaign) {
            stored.storyCampaign = createBlankStoryCampaign();
          } else {
            stored.storyCampaign = normalizeStoryCampaignShape(stored.storyCampaign);
          }

          // Ensure briefings object
          if (!stored.seenBriefings || typeof stored.seenBriefings !== 'object') {
            stored.seenBriefings = {};
          }
        
          // Ensure new state objects exist
          if (!stored.endings) stored.endings = createBlankEndingsState();
          if (!stored.achievements) stored.achievements = createBlankAchievementsState();
          if (!stored.chapterCheckpoints) stored.chapterCheckpoints = createBlankChapterCheckpoints();
          if (!stored.gameplayStats) stored.gameplayStats = createBlankGameplayStats();
        }

        // Ensure valid current case ID
        const storyCase = getCaseByNumber(stored.storyCampaign.activeCaseNumber) || null;
        const fallbackCase =
          storyCase ||
          SEASON_ONE_CASES.find((c) => c.id === stored.currentCaseId) ||
          SEASON_ONE_CASES[0];
      
        // Ensure unlockedCaseIds is an array before using it
        if (!Array.isArray(stored.unlockedCaseIds)) {
          stored.unlockedCaseIds = [1];
        }

        if (fallbackCase?.id) {
          stored.currentCaseId = fallbackCase.id;
          if (!stored.unlockedCaseIds.includes(fallbackCase.id)) {
            stored.unlockedCaseIds = Array.from(
              new Set([...stored.unlockedCaseIds, fallbackCase.id]),
            );
          }
        }

        // Check timer unlocks
        if (stored.nextUnlockAt) {
          const nowIso = new Date().toISOString();
          if (nowIso >= stored.nextUnlockAt) {
            const unlockedCount = stored.unlockedCaseIds.length;
            if (unlockedCount < SEASON_ONE_CASE_COUNT) {
              stored.unlockedCaseIds = Array.from(
                new Set([...stored.unlockedCaseIds, unlockedCount + 1]),
              );
            }
            stored.nextUnlockAt = null;
          }
        }

      } catch (e) {
        // Every step above walks arbitrary persisted data (migrateProgress,
        // normalizeStoryCampaignShape and its board/Under-Map normalizers, date
        // arithmetic). A single throw left hydrationComplete false forever, and
        // the app sat on its loading state with no error and no way forward.
        // A corrupt save should cost the save, not the app.
        console.warn('[Persistence] hydrate failed, starting fresh:', e?.message);
        stored = blank;
      } finally {
        setProgress(stored || blank);
        setHydrationComplete(true);
      }
    };

    hydrate();
  }, []);

  // Latest progress & hydration flags, readable from flushes outside the debounce effect.
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const hydrationCompleteRef = useRef(hydrationComplete);
  hydrationCompleteRef.current = hydrationComplete;
  // Serialized write queue so overlapping saveStoredProgress calls never race out of order.
  const writeQueueRef = useRef(Promise.resolve());

  const enqueueSave = useCallback((snapshot) => {
    writeQueueRef.current = writeQueueRef.current
      .catch(() => {})
      .then(() => saveStoredProgress(snapshot));
    return writeQueueRef.current;
  }, []);

  const flushProgressNow = useCallback(() => {
    if (!hydrationCompleteRef.current) return Promise.resolve();
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    return enqueueSave(progressRef.current);
  }, [enqueueSave]);

  // Auto-save on change with debouncing to prevent excessive writes.
  // Cleanup intentionally does NOT flush here (doing so wrote on every state
  // change, defeating the 500ms debounce); unmount flushing lives in its own
  // unmount-only effect below.
  useEffect(() => {
    if (!hydrationComplete) return undefined;

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      enqueueSave(progressRef.current);
    }, SAVE_DEBOUNCE_MS);

    return undefined;
  }, [progress, hydrationComplete, enqueueSave]);

  // Dedicated unmount-only flush so a pending debounced write is never lost
  // when leaving the app, without double-writing on every state transition.
  useEffect(() => () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (hydrationCompleteRef.current) {
        enqueueSave(progressRef.current);
      }
    }
  }, [enqueueSave]);

  // Backgrounding is the other way the debounced write was lost: the OS suspends
  // the JS thread before a 500ms timer fires, so a belief sealed and then
  // immediately backgrounded never reached storage and the player replayed the
  // beat (regenerating a scene that no longer matched their map).
  useEffect(() => {
    if (!hydrationComplete) return undefined;
    let sub = null;
    try {
      sub = AppState.addEventListener('change', (next) => {
        if (next === 'inactive' || next === 'background') flushProgressNow();
      });
    } catch (e) {
      // No AppState on this platform (or in a test renderer). The debounced save
      // and the unmount flush still cover the common cases.
      console.warn('[usePersistence] AppState unavailable; skipping background flush:', e?.message);
    }
    return () => {
      try { sub?.remove?.(); } catch (_e) { /* nothing to remove */ }
    };
  }, [hydrationComplete, flushProgressNow]);

  const updateProgress = useCallback((updatesOrFn) => {
    setProgress((prev) => {
      // Support a functional updater so callers can read the LATEST state and
      // avoid clobbering concurrent writes (e.g. a story advance happening at the
      // same time as a Case Board write).
      const updates = typeof updatesOrFn === 'function' ? updatesOrFn(prev) : updatesOrFn;
      if (!updates) return prev;
      return { ...prev, ...updates };
    });
  }, []);

  const updateSettings = useCallback((partialSettings) => {
    setProgress((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...partialSettings,
      },
    }));
  }, []);

  const markPrologueSeen = useCallback(() => {
    setProgress((prev) => {
        if (prev.seenPrologue) return prev;
        return { ...prev, seenPrologue: true };
    });
  }, []);

  const markTutorialComplete = useCallback(() => {
    setProgress((prev) => {
        if (prev.tutorialCompleted) return prev;
        return { ...prev, tutorialCompleted: true };
    });
  }, []);

  const setPremiumUnlocked = useCallback((value = true) => {
    setProgress((prev) => {
      const currentStory = normalizeStoryCampaignShape(prev.storyCampaign);
      const alreadySynced = prev.premiumUnlocked === value
        && (!value || (currentStory.fullUnlock === true && !currentStory.nextStoryUnlockAt && !prev.nextUnlockAt));
      if (alreadySynced) return prev;
      if (value) {
        return {
          ...prev,
          premiumUnlocked: true,
          nextUnlockAt: null,
          storyCampaign: {
            ...currentStory,
            fullUnlock: true,
            nextStoryUnlockAt: null,
          },
        };
      }
      return {
        ...prev,
        premiumUnlocked: false,
        storyCampaign: {
          ...currentStory,
          fullUnlock: false,
        },
      };
    });
  }, []);

  const markCaseBriefingSeen = useCallback((caseId) => {
    if (!caseId) return;
    setProgress((prev) => {
        const existing = prev.seenBriefings || {};
        if (existing[caseId]) return prev;
        return {
            ...prev,
            seenBriefings: { ...existing, [caseId]: true },
        };
    });
  }, []);

  const clearProgress = useCallback(async () => {
    // Cancel any pending debounced save so stale progress cannot overwrite the reset 500ms later.
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const blank = createBlankProgress();
    progressRef.current = blank;
    await enqueueSave(blank);
    await storyGenerationService.resetGeneratedContent();
    try {
      // Lazy-require so Node-only tests without expo-file-system stay cleanly isolated.
      // eslint-disable-next-line global-require
      const { clearComicPanelCache } = require('../services/ComicPanelService');
      await clearComicPanelCache?.();
    } catch (_e) { /* ComicPanelService optional during pure tests */ }
    setProgress(blank);
    return blank;
  }, [enqueueSave]);

  return {
    progress,
    hydrationComplete,
    flushProgressNow,
    updateProgress,
    updateSettings,
    markPrologueSeen,
    markTutorialComplete,
    setPremiumUnlocked,
    markCaseBriefingSeen,
    clearProgress,
  };
}
