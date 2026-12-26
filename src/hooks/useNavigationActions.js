import { useCallback } from 'react';
import { getPuzzleMode, getPuzzleRouteName } from '../utils/puzzleMode';
import { Share } from 'react-native';
import { purchaseService, hasFullUnlockEntitlement } from '../services/PurchaseService';
import { isDynamicChapter, resolveStoryPathKey } from '../data/storyContent';
import { STATUS, hasFullUnlock, normalizeStoryCampaignShape } from '../utils/gameLogic';

// The Under-Map (CONNECT beat) gates advancing to the next scene, so it must be
// entered with puzzle params. Other puzzle routes take no params.
function puzzleNavParams(routeName, caseNumber, caseId) {
  if (routeName === 'UnderMap') return { asPuzzle: true, caseNumber, caseId };
  if (routeName === 'Theory') return { caseNumber, caseId };
  return undefined;
}

export function useNavigationActions(navigation, game, audio) {
  const {
    status,
    activeCase,
    cases,
    progress,
    resetBoardForCase,
    advanceToCase,
    submitGuess,
    toggleWordSelection,
    updateSettings,
    clearProgress,
    setPremiumUnlocked,
    markPrologueSeen,
    markTutorialComplete,
    markCaseBriefingSeen,
    enterStoryCampaign,
    continueStoryCampaign,
    pickUpTrailNow,
    openStoryCase,
    exitStoryCampaign,
    ensureDailyStoryCase,
    ensureStoryContent,
    selectStoryDecision,
    saveChapterCheckpoint,
    startFromChapter,
    purchaseFullUnlock,
  } = game;

  const isStoryMode = game.mode === 'story';
  const storyCampaign = progress.storyCampaign || {};

  // NARRATIVE-FIRST FLOW: Check if we need to show narrative before puzzle.
  // Requires `bc.isComplete !== false` so closing mid-ending returns to finish reading.
  const needsNarrativeFirst = useCallback((caseNumber) => {
    if (!caseNumber) return false;

    const chapterStr = caseNumber.slice(0, 3);
    const chapter = parseInt(chapterStr, 10);
    if (isNaN(chapter)) return false;

    const completedCaseNumbers = storyCampaign?.completedCaseNumbers || [];
    if (completedCaseNumbers.includes(caseNumber)) return false;

    const branchingChoices = storyCampaign?.branchingChoices || [];
    const hasCompletedBranching = branchingChoices.some(
      (bc) => bc.caseNumber === caseNumber && bc.isComplete !== false,
    );

    return !hasCompletedBranching;
  }, [storyCampaign?.branchingChoices, storyCampaign?.completedCaseNumbers]);
  const activeCaseNumber = activeCase?.caseNumber;
  const storyActiveCaseNumber = storyCampaign?.activeCaseNumber;
  
  const pendingDailyStoryAdvance =
    !isStoryMode &&
    Boolean(
      storyActiveCaseNumber &&
      activeCaseNumber &&
      storyActiveCaseNumber !== activeCaseNumber &&
      !storyCampaign.awaitingDecision,
    );

  const handlePrologueComplete = useCallback(() => {
    markPrologueSeen();
    markTutorialComplete();
    const curCheckpoints = progress?.chapterCheckpoints?.checkpoints || [];
    if (!curCheckpoints.some((cp) => cp?.chapter === 1)) {
      saveChapterCheckpoint?.(1, 1, 'ROOT');
    }
    navigation.reset({
      index: 1,
      routes: [
        { name: 'Desk' },
        { name: 'CaseFile', params: { caseNumber: '001A' } },
      ],
    });
  }, [markPrologueSeen, markTutorialComplete, progress?.chapterCheckpoints?.checkpoints, saveChapterCheckpoint, navigation]);

  const handleTutorialComplete = useCallback(() => {
    markTutorialComplete();
    navigation.replace('Desk');
  }, [markTutorialComplete, navigation]);

  const handleSplashContinue = useCallback(() => {
    if (!progress.seenPrologue) {
      navigation.replace('Prologue');
    } else {
      navigation.replace('Desk');
    }
  }, [progress.seenPrologue, navigation]);

  const handleStartCase = useCallback(async () => {
    const bypassCompletedGuard = pendingDailyStoryAdvance;
    const hasStoryProgress = storyCampaign?.chapter != null && storyCampaign?.activeCaseNumber;
    const effectivelyStoryMode = isStoryMode || hasStoryProgress;

    if (!effectivelyStoryMode && !bypassCompletedGuard) {
      if (status === STATUS.SOLVED) {
        navigation.navigate('CaseFile');
        return;
      }
      if (status === STATUS.FAILED) {
        navigation.navigate('Solved');
        return;
      }
    }

    if (!effectivelyStoryMode) {
      const ensureResult = await ensureDailyStoryCase?.();
      if (!ensureResult || !ensureResult.ok) {
        navigation.navigate('CaseFile');
        return;
      }
      const targetCaseId = ensureResult.caseId ?? activeCase?.id;
      if (targetCaseId) {
        resetBoardForCase(targetCaseId);
      }
      navigation.navigate('Board');
    } else {
      const targetCaseNumber = storyCampaign?.activeCaseNumber || activeCase?.caseNumber;
      const targetCaseObj = cases?.find((c) => c.caseNumber === targetCaseNumber) || activeCase;

      // Ensure Chapter 1 has a saved starting checkpoint when entering 001A directly from Desk
      if (targetCaseNumber === '001A') {
        const curCheckpoints = progress?.chapterCheckpoints?.checkpoints || [];
        if (!curCheckpoints.some((cp) => cp?.chapter === 1)) {
          saveChapterCheckpoint?.(1, 1, 'ROOT');
        }
      }

      // CRITICAL: Hydrate dynamic chapters (001B..012C) from AsyncStorage/LLM BEFORE opening CaseFile
      // so cold-resuming on a dynamic chapter never shows a blank screen.
      if (targetCaseNumber && isDynamicChapter(targetCaseNumber) && ensureStoryContent) {
        const pathKey = resolveStoryPathKey(targetCaseNumber, storyCampaign);
        const ensured = await ensureStoryContent(targetCaseNumber, pathKey);
        if (ensured && !ensured.ok) {
          return ensured;
        }
      }

      if (needsNarrativeFirst(targetCaseNumber)) {
        navigation.navigate('CaseFile', targetCaseNumber ? { caseNumber: targetCaseNumber } : undefined);
      } else {
        const puzzleMode = getPuzzleMode(targetCaseNumber, effectivelyStoryMode);
        const routeName = getPuzzleRouteName(puzzleMode);
        if (routeName === 'Board' && targetCaseObj?.id) {
          resetBoardForCase(targetCaseObj.id);
        }
        navigation.navigate(routeName, puzzleNavParams(routeName, targetCaseNumber, targetCaseObj?.id));
      }
      return { ok: true, caseNumber: targetCaseNumber };
    }
  }, [
    pendingDailyStoryAdvance,
    status,
    isStoryMode,
    storyCampaign,
    progress?.chapterCheckpoints?.checkpoints,
    saveChapterCheckpoint,
    cases,
    ensureDailyStoryCase,
    ensureStoryContent,
    activeCase,
    resetBoardForCase,
    navigation,
    needsNarrativeFirst,
  ]);

  const handleSelectArchiveCase = useCallback((caseId) => {
    advanceToCase(caseId);
    navigation.navigate('Board');
  }, [advanceToCase, navigation]);

  const handleChapterSelect = useCallback(async (chapter) => {
    const checkpoints = progress.chapterCheckpoints?.checkpoints || [];
    const chapterNumber = typeof chapter === 'number' ? chapter : chapter?.chapter;
    const checkpoint = checkpoints
      .filter((cp) => cp?.chapter === chapterNumber)
      .sort((a, b) => new Date(b.savedAt || 0).getTime() - new Date(a.savedAt || 0).getTime())[0];
    if (!checkpoint) return false;
    const snapshot = checkpoint.storyCampaignSnapshot;
    const targetCase = snapshot?.activeCaseNumber;
    if (targetCase && isDynamicChapter(targetCase) && ensureStoryContent) {
      const pathKey = resolveStoryPathKey(targetCase, snapshot);
      const ensured = await ensureStoryContent(
        targetCase,
        pathKey,
        snapshot?.choiceHistory || [],
        snapshot?.branchingChoices || [],
      );
      if (ensured && !ensured.ok) {
        console.warn('[Navigation] handleChapterSelect failed to load chapter content:', ensured.reason || ensured.error);
        return false;
      }
    }
    const ok = startFromChapter?.(checkpoint);
    if (!ok) return false;
    navigation.navigate('CaseFile', { caseNumber: targetCase });
    return true;
  }, [navigation, progress.chapterCheckpoints?.checkpoints, startFromChapter, ensureStoryContent]);

  const handleToggleWord = useCallback((word) => {
    audio?.playSelect();
    toggleWordSelection(word);
  }, [toggleWordSelection, audio]);

  const handleSubmit = useCallback(() => {
    submitGuess();
  }, [submitGuess]);

  const handleShareResults = useCallback(async (message) => {
    try {
      await Share.share({ message });
    } catch (error) {
      console.warn('Share failed', error);
    }
  }, []);

  const handleSettingsUpdate = useCallback((partial) => {
    updateSettings(partial);
  }, [updateSettings]);

  const handleResetProgress = useCallback(async () => {
    await clearProgress();
    navigation.reset({
      index: 0,
      routes: [{ name: 'Prologue' }],
    });
  }, [clearProgress, navigation]);

  const handlePurchasePremium = useCallback(async () => {
    try {
      if (hasFullUnlock(progress)) return true;
      return await purchaseFullUnlock?.();
    } catch (e) {
      console.warn('[Purchase] Full unlock failed:', e?.message || e);
      return false;
    }
  }, [purchaseFullUnlock, progress]);

  const handleRestorePremium = useCallback(async () => {
    try {
      const customerInfo = await purchaseService.restorePurchases();
      const active = hasFullUnlockEntitlement(customerInfo);
      if (active) {
        // Sets premiumUnlocked, storyCampaign.fullUnlock = true, and clears nextStoryUnlockAt / nextUnlockAt
        setPremiumUnlocked(true);
        if (typeof game.updateProgress === 'function') {
          game.updateProgress((prev) => ({
            premiumUnlocked: true,
            nextUnlockAt: null,
            storyCampaign: {
              ...normalizeStoryCampaignShape(prev?.storyCampaign),
              fullUnlock: true,
              nextStoryUnlockAt: null,
            },
          }));
        }
      }
      return active;
    } catch (e) {
      console.warn('[Purchase] Restore failed:', e?.message || e);
      return false;
    }
  }, [setPremiumUnlocked, game]);

  const handleReplayTutorial = useCallback(() => {
    navigation.navigate('Tutorial');
  }, [navigation]);

  const handleOpenStoryHub = useCallback(() => {
    navigation.navigate('Story');
  }, [navigation]);

  const handleStoryStart = useCallback(async (reset = false) => {
    if (reset) {
      await enterStoryCampaign({ reset: true });
      navigation.replace('CaseFile', { caseNumber: '001A' });
      return;
    }
    const result = await enterStoryCampaign({});
    if (result?.ok) {
      const targetCaseNumber = result.caseNumber || storyCampaign?.activeCaseNumber;
      if (needsNarrativeFirst(targetCaseNumber)) {
        navigation.navigate('CaseFile', targetCaseNumber ? { caseNumber: targetCaseNumber } : undefined);
      } else {
        const puzzleMode = getPuzzleMode(targetCaseNumber, true);
        const routeName = getPuzzleRouteName(puzzleMode);
        navigation.navigate(routeName, puzzleNavParams(routeName, targetCaseNumber, activeCase?.id));
      }
    }
  }, [enterStoryCampaign, navigation, storyCampaign?.activeCaseNumber, needsNarrativeFirst, activeCase?.id]);

  const handleStoryRestart = useCallback(() => {
    return handleStoryStart(true);
  }, [handleStoryStart]);

  // Free "pick up the trail now" — bypass the soft daily cadence and continue.
  const handlePickUpTrailNow = useCallback(async () => {
    try {
      const result = await pickUpTrailNow();
      // Only move if the chapter actually exists. Navigating on ok:false dropped
      // the player into a case file with no narrative, no error and no retry:
      // the placeholder title, an empty page, and nothing to tap.
      if (result && result.ok === false) {
        console.warn('[Navigation] pickUpTrailNow failed; staying put:', result.reason);
        return result;
      }
      const targetCaseNumber = result?.caseNumber;
      navigation.replace('CaseFile', targetCaseNumber ? { caseNumber: targetCaseNumber } : undefined);
      return result;
    } catch (error) {
      console.warn('[Navigation] pickUpTrailNow threw:', error?.message || error);
      return { ok: false, reason: 'threw', error: error?.message || String(error) };
    }
  }, [pickUpTrailNow, navigation]);

  const handleStoryContinue = useCallback(async () => {
    try {
      // `continueStoryCampaign()` ultimately calls `activateStoryCase({ mode: 'story' })`,
      // which *awaits* story generation for dynamic chapters (including 001B).
      // If it returns ok=true, the LLM narrative is already cached and ready to render.
      const result = await continueStoryCampaign();

      console.log('[Navigation] handleStoryContinue result:', {
        ok: result?.ok,
        caseNumber: result?.caseNumber,
        reason: result?.reason,
      });

      // A failed generation must NOT be navigated into. It used to be: the
      // player landed on a case file with the placeholder title, an empty page,
      // and no error or retry anywhere, because the retry CTA is gated on a
      // solved/pending-advance state this path never reaches.
      if (result && result.ok === false) {
        console.warn('[Navigation] continueStoryCampaign failed; staying put:', result.reason);
        return result;
      }

      const targetCaseNumber = result?.caseNumber;

      // Pass the target case number to avoid any transient "stale activeCase"
      // frame during async state updates.
      navigation.replace('CaseFile', targetCaseNumber ? { caseNumber: targetCaseNumber } : undefined);
      return result;
    } catch (error) {
      console.warn('[Navigation] continueStoryCampaign threw:', error?.message || error);
      return { ok: false, reason: 'threw', error: error?.message || String(error) };
    }
  }, [continueStoryCampaign, navigation]);

  const handleStorySelectCase = useCallback(async (caseId) => {
    const opened = await openStoryCase(caseId);
    if (opened) {
      const targetCaseNumber = cases?.find((c) => c.id === caseId)?.caseNumber;
      const puzzleMode = getPuzzleMode(targetCaseNumber, true);
      const routeName = getPuzzleRouteName(puzzleMode);
      navigation.navigate(routeName, puzzleNavParams(routeName, targetCaseNumber, caseId));
    }
  }, [openStoryCase, navigation, cases]);

  const handleExitStory = useCallback(() => {
    exitStoryCampaign();
    navigation.navigate('Desk');
  }, [exitStoryCampaign, navigation]);

  const handleBoardBack = useCallback(() => {
    navigation.navigate(isStoryMode ? 'Story' : 'Desk');
  }, [isStoryMode, navigation]);

  const handleReturnHome = useCallback(() => {
    navigation.navigate('Desk');
  }, [navigation]);

  return {
    handlePrologueComplete,
    handleTutorialComplete,
    handlePickUpTrailNow,
    handleSplashContinue,
    handleStartCase,
    handleSelectArchiveCase,
    handleChapterSelect,
    handleToggleWord,
    handleSubmit,
    handleShareResults,
    handleSettingsUpdate,
    handleResetProgress,
    handlePurchasePremium,
    handleRestorePremium,
    handleReplayTutorial,
    handleOpenStoryHub,
    handleStoryStart,
    handleStoryRestart,
    handleStoryContinue,
    handleStorySelectCase,
    handleExitStory,
    handleBoardBack,
    handleReturnHome,
    markCaseBriefingSeen,
    selectStoryDecision,
  };
}
