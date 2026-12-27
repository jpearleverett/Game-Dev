import React, { createContext, useContext, useEffect, useCallback, useState, useMemo, useRef } from 'react';
import { SEASON_ONE_CASES } from '../data/cases';
import { STATUS, getCaseByNumber, formatCaseNumber, normalizeStoryCampaignShape, hasFullUnlock } from '../utils/gameLogic';
import { resolveStoryPathKey, ROOT_PATH_KEY, isDynamicChapter, computeBranchPathKey } from '../data/storyContent';
import { advanceWithDecision, advanceSubchapter, caseOrder } from '../utils/storyAdvance';
import storyGenerationService from '../services/StoryGenerationService';
import {
  addClue as boardAddClue,
  addClues as boardAddClues,
} from '../data/caseBoard';
import {
  makeFragment as umMakeFragment,
  addFragments as umAddFragments,
  addRelations as umAddRelations,
  connectFragments as umConnect,
  senseConnection as umSense,
  resolveReading as umResolveReading,
  recordDescent as umRecordDescent,
  recordTheory as umRecordTheory,
  removeTheory as umRemoveTheory,
  resolveTheory as umResolveTheory,
  nameFoil as umNameFoil,
  drawDailyStir as umDrawStir,
  resolveDailyStir as umResolveStir,
  settleDailyStir as umSettleDailyStir,
  updateDescentState as umUpdateDescentState,
  clearBlockedPairs as umClearBlockedPairs,
  descentStateFor as umDescentStateFor,
  touchUnderMap as umTouch,
  claimByFoil as umClaimByFoil,
  claimRelationByFoil as umClaimRelationByFoil,
  seedNewGamePlus as umSeedNewGamePlus,
  clarity as umClarity,
  undiscoveredRelationCount,
  motifCount,
  keystoneCount,
  mapDepth,
  foilPresence,
  bestFlawlessStreak,
} from '../data/underMap';
import { useGameLogic } from '../hooks/useGameLogic';
import { notificationHaptic, impactHaptic, Haptics } from '../utils/haptics';
import { analytics } from '../services/AnalyticsService';
import { createTraceId, llmTrace, log } from '../utils/llmTrace';
import { purchaseService, hasFullUnlockEntitlement, isBribePurchaseVerified } from '../services/PurchaseService';
import {
  scheduleDailyStirReminder,
  cancelDailyStirReminder,
  scheduleUnlockNotification,
  cancelUnlockNotification,
  installNotificationOpenListener,
} from '../services/dailyStirNotifications';
import { ACHIEVEMENTS } from '../data/achievementsData';
import { useAudio } from './AudioContext';
import { useStory } from './StoryContext';

const GameStateContext = createContext(null);
const GameDispatchContext = createContext(null);

export { STATUS };
export const GAME_STATUS = STATUS;

export function GameProvider({
  children,
  progress,
  hydrationComplete,
  updateProgress,
  updateSettings,
  markPrologueSeen,
  markTutorialComplete,
  setPremiumUnlocked,
  markCaseBriefingSeen,
  clearProgress
}) {
  const audio = useAudio();
  const story = useStory();

  // Always-fresh refs so callbacks read latest values without invalidating GameDispatchContext
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const storyRef = useRef(story);
  storyRef.current = story;
  const audioRef = useRef(audio);
  audioRef.current = audio;

  useEffect(() => {
    analytics.init();
  }, []);

  const notificationsEnabled = !!progress?.settings?.notificationsEnabled;
  useEffect(() => {
    if (!hydrationComplete) return;
    if (notificationsEnabled) scheduleDailyStirReminder();
    else cancelDailyStirReminder();
  }, [hydrationComplete, notificationsEnabled]);

  const nextStoryUnlockAtIso = progress?.storyCampaign?.nextStoryUnlockAt || null;
  const latestSealedBelief = progress?.storyCampaign?.underMap?.theories?.[0]?.interpretation || null;
  useEffect(() => {
    if (!hydrationComplete) return;
    if (notificationsEnabled && nextStoryUnlockAtIso) scheduleUnlockNotification(nextStoryUnlockAtIso, latestSealedBelief);
    else cancelUnlockNotification();
  }, [hydrationComplete, notificationsEnabled, nextStoryUnlockAtIso, latestSealedBelief]);

  useEffect(() => installNotificationOpenListener(({ kind }) => {
    analytics.logEvent('notification_open', { kind });
  }), []);

  useEffect(() => {
    try {
      storyGenerationService.installPanelPersistenceBridge?.();
    } catch (_e) {
      // Non-fatal in isolated test environments without ComicPanelService
    }
  }, []);

  const {
    gameState,
    activeCase,
    toggleWordSelection: coreToggleWordSelection,
    submitGuess: coreSubmitGuess,
    resetBoardForCase,
    initializeGame,
    resetGameState,
    setActiveCaseInternal,
    gameDispatch,
  } = useGameLogic(SEASON_ONE_CASES, progress, updateProgress);

  const [mode, setMode] = useState('daily');
  const [achievementToast, setAchievementToast] = useState(null);

  const activeCaseRef = useRef(activeCase);
  activeCaseRef.current = activeCase;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (hydrationComplete && !gameState.hydrationComplete) {
      let initialCaseId = progress.currentCaseId;
      initializeGame(progress, initialCaseId);
    }
  }, [hydrationComplete, gameState.hydrationComplete, progress, initializeGame]);

  const parseCaseNumber = (caseNumber) => {
    if (!caseNumber) return { chapter: 1, subchapter: 1 };
    const chapterSegment = caseNumber.slice(0, 3);
    const letter = caseNumber.slice(3, 4);
    const chapter = parseInt(chapterSegment, 10) || 1;
    const subchapter = { 'A': 1, 'B': 2, 'C': 3 }[letter] || 1;
    return { chapter, subchapter };
  };

  const handleClearProgress = useCallback(async () => {
    storyRef.current?.resetStorySession?.();
    const blank = await clearProgress();
    setMode('daily');
    setAchievementToast(null);
    resetGameState(blank);
    return blank;
  }, [clearProgress, resetGameState]);

  const activateStoryCase = useCallback(
    async ({ skipLock = false, mode: targetMode = 'daily' } = {}) => {
      const currentStoryCtx = storyRef.current;
      if (targetMode === 'story') {
          const traceId = createTraceId('activateStoryCase');
          const result = currentStoryCtx.activateStoryCase({ skipLock });
          llmTrace('GameContext', traceId, 'activateStoryCase.activateStoryCaseResult', {
            ok: !!result?.ok,
            reason: result?.reason,
            skipLock,
            returnedCaseNumber: result?.caseNumber,
            awaitingDecision: !!currentStoryCtx.storyCampaign?.awaitingDecision,
            pendingDecisionCase: currentStoryCtx.storyCampaign?.pendingDecisionCase,
            storyChapter: currentStoryCtx.storyCampaign?.chapter,
            storySubchapter: currentStoryCtx.storyCampaign?.subchapter,
            activeCaseNumber: currentStoryCtx.storyCampaign?.activeCaseNumber,
          }, result?.ok ? 'debug' : 'warn');
          if (!result.ok) return result;

          const caseNumber = result.caseNumber;
          const pathKey = currentStoryCtx.getCurrentPathKey(caseNumber);
          llmTrace('GameContext', traceId, 'activateStoryCase.resolvedTarget', { caseNumber, pathKey }, 'debug');

          if (isDynamicChapter(caseNumber)) {
            log.debug('GameContext', `Ensuring story content for ${caseNumber} (path: ${pathKey})...`);
            const genStartTime = Date.now();
            const genResult = await currentStoryCtx.ensureStoryContent(caseNumber, pathKey);
            const genDuration = Date.now() - genStartTime;
            llmTrace('GameContext', traceId, 'activateStoryCase.ensureStoryContent.result', {
              caseNumber,
              pathKey,
              ok: !!genResult?.ok,
              reason: genResult?.reason,
              generated: !!genResult?.generated,
              isFallback: !!genResult?.isFallback,
              isEmergencyFallback: !!genResult?.isEmergencyFallback,
              durationMs: genDuration,
            }, genResult?.ok ? 'debug' : 'warn');

            if (!genResult.ok) {
              console.error(`[GameContext] Cannot continue - generation failed: ${genResult.reason}`);
              return {
                ok: false,
                reason: genResult.reason,
                error: genResult.error || 'Generation failed. Please try again.',
                caseNumber
              };
            }
          }

          const targetCase = getCaseByNumber(caseNumber);
          if (!targetCase) return { ok: false, reason: 'missing-case-data' };

          setActiveCaseInternal(targetCase.id);
          setMode('story');

          // Ensure Chapter 1 has a saved starting checkpoint so Chapter Select always includes Ch 1.
          const curCheckpoints = progressRef.current?.chapterCheckpoints?.checkpoints || [];
          if (caseNumber === '001A' && !curCheckpoints.some((cp) => cp.chapter === 1)) {
            saveChapterCheckpointRef.current?.(1, 1, 'ROOT');
          }

          analytics.logLevelStart(targetCase.id, 'story', pathKey);

          const { chapter } = parseCaseNumber(caseNumber);
          if (chapter < 12) {
            currentStoryCtx.handleBackgroundGeneration(caseNumber, pathKey);
          }

          return { ok: true, caseId: targetCase.id, caseNumber };
      }

      const targetCaseId = progressRef.current.currentCaseId;
      const targetCase = SEASON_ONE_CASES.find(c => c.id === targetCaseId) || SEASON_ONE_CASES[0];

      setActiveCaseInternal(targetCase.id);
      setMode('daily');
      analytics.logLevelStart(targetCase.id, 'daily');
      return { ok: true, caseId: targetCase.id };
    },
    [setActiveCaseInternal]
  );

  const enterStoryCampaign = useCallback(async ({ reset = false } = {}) => {
    if (reset) {
        storyRef.current?.resetStorySession?.();
        try {
          await storyGenerationService.resetGeneratedContent?.();
        } catch (_e) { /* keep reset resilient */ }
        try {
          // Lazy-require so pure Node tests without expo-file-system stay cleanly isolated.
          // eslint-disable-next-line global-require
          const comicMod = require('../services/ComicPanelService');
          await (comicMod.clearComicPanelCache?.() ?? comicMod.comicPanelService?.clearCache?.());
        } catch (_e) { /* ComicPanelService optional during pure tests */ }

        const prevCampaign = normalizeStoryCampaignShape(progressRef.current?.storyCampaign);
        const willBeNgPlus = prevCampaign.completed ? (prevCampaign.ngPlus || 0) + 1 : null;
        updateProgress((prev) => {
          const old = normalizeStoryCampaignShape(prev.storyCampaign);
          const fresh = normalizeStoryCampaignShape(null);
          if (hasFullUnlock(prev)) {
            fresh.fullUnlock = true;
          }
          if (old.completed) {
            fresh.underMap = umSeedNewGamePlus(old.underMap);
            fresh.ngPlus = (old.ngPlus || 0) + 1;
          } else {
            // Mid-run restart preserves NG+ count, lifetime streaks, and any carried-over NG+ foil.
            const oldUm = old.underMap || {};
            fresh.ngPlus = old.ngPlus || 0;
            fresh.underMap = {
              ...fresh.underMap,
              dailyStreak: oldUm.dailyStreak || 0,
              bestDailyStreak: oldUm.bestDailyStreak || 0,
              lastDailyResolved: oldUm.lastDailyResolved || null,
              bestFlawlessStreak: oldUm.bestFlawlessStreak || 0,
              ...((old.ngPlus || 0) > 0 && oldUm.foil?.belief && oldUm.foil?.fromChapter == null
                ? { foil: { ...oldUm.foil, presence: 1 } }
                : {}),
            };
          }
          return { storyCampaign: fresh, currentCaseId: 1, nextUnlockAt: null };
        });

        resetGameState();
        setMode('story');
        saveChapterCheckpointRef.current?.(1, 1, 'ROOT');
        if (willBeNgPlus != null) analytics.logEvent('ng_plus_start', { run: willBeNgPlus });
        return true;
    }
    return activateStoryCase({ mode: 'story' });
  }, [updateProgress, activateStoryCase, resetGameState]);

  const continueStoryCampaign = useCallback(() => {
    return activateStoryCase({ mode: 'story' });
  }, [activateStoryCase]);

  const pickUpTrailNow = useCallback(() => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      if (!current.nextStoryUnlockAt) return null;
      return {
        storyCampaign: { ...current, nextStoryUnlockAt: null },
        nextUnlockAt: null,
      };
    });
    return activateStoryCase({ mode: 'story', skipLock: true });
  }, [updateProgress, activateStoryCase]);

  const openStoryCase = useCallback((caseId) => {
      const targetCase = SEASON_ONE_CASES.find(c => c.id === caseId);
      if (!targetCase) return false;
      setActiveCaseInternal(targetCase.id);
      setMode('story');
      const pathKey = storyRef.current.getCurrentPathKey(targetCase.caseNumber);
      analytics.logLevelStart(targetCase.id, 'story', pathKey);
      return true;
  }, [setActiveCaseInternal]);

  const exitStoryCampaign = useCallback(() => {
      setMode('daily');
      const dailyCaseId = progressRef.current.currentCaseId;
      setActiveCaseInternal(dailyCaseId);
  }, [setActiveCaseInternal]);

  const ensureDailyStoryCase = useCallback(() => {
      const currentProgress = progressRef.current;
      const currentStory = normalizeStoryCampaignShape(currentProgress.storyCampaign);
      if (currentStory.activeCaseNumber && !currentStory.awaitingDecision) {
          const storyCase = SEASON_ONE_CASES.find(c => c.caseNumber === currentStory.activeCaseNumber);
          if (storyCase && storyCase.id !== currentProgress.currentCaseId) {
              setActiveCaseInternal(storyCase.id);
              setMode('daily');
              updateProgress({ currentCaseId: storyCase.id });
              return { ok: true, caseId: storyCase.id };
          }
      }
      return activateStoryCase({ mode: 'daily' });
  }, [activateStoryCase, setActiveCaseInternal, updateProgress]);

  const purchaseBribe = useCallback(async () => {
      try {
          const offerings = await purchaseService.getOfferings();
          const bribePackage = offerings?.current?.availablePackages?.find(
              p => p.product?.identifier === 'com.deadletters.bribe_clerk'
          );
          if (!bribePackage) throw new Error('Bribe package not found');

          const purchaseResult = await purchaseService.purchasePackage(bribePackage);
          if (!isBribePurchaseVerified(purchaseResult)) {
              return false;
          }

          // Compute caseId deterministically from latest ref BEFORE firing state updater.
          const latestStory = normalizeStoryCampaignShape(progressRef.current?.storyCampaign);
          const nextCase = latestStory.activeCaseNumber
              ? SEASON_ONE_CASES.find((c) => c.caseNumber === latestStory.activeCaseNumber)
              : null;

          updateProgress((prev) => {
              const currentStory = normalizeStoryCampaignShape(prev.storyCampaign);
              const updates = {
                  storyCampaign: { ...currentStory, nextStoryUnlockAt: null },
                  nextUnlockAt: null,
              };
              const target = currentStory.activeCaseNumber
                  ? SEASON_ONE_CASES.find((c) => c.caseNumber === currentStory.activeCaseNumber)
                  : null;
              if (target) {
                  updates.currentCaseId = target.id;
              }
              return updates;
          });
          if (nextCase?.id) setActiveCaseInternal(nextCase.id);
          notificationHaptic(Haptics.NotificationFeedbackType.Success);
          return true;
      } catch (e) {
          if (!e?.userCancelled) {
            console.warn('Bribe purchase failed', e);
          }
          return false;
      }
  }, [updateProgress, setActiveCaseInternal]);

  const purchaseFullUnlock = useCallback(async () => {
       try {
          const offerings = await purchaseService.getOfferings();
          const fullPackage = offerings?.current?.availablePackages?.find(
              p => p.product?.identifier === 'com.deadletters.full_unlock'
          );
          if (!fullPackage) throw new Error('Full unlock package not found');

          const purchaseResult = await purchaseService.purchasePackage(fullPackage);
          if (!purchaseResult || purchaseResult.userCancelled || purchaseResult.unavailable) {
              return false;
          }

          if (hasFullUnlockEntitlement(purchaseResult.customerInfo) || purchaseResult.productIdentifier === 'com.deadletters.full_unlock') {
               updateProgress((prev) => ({
                   premiumUnlocked: true,
                   nextUnlockAt: null,
                   storyCampaign: {
                       ...normalizeStoryCampaignShape(prev.storyCampaign),
                       fullUnlock: true,
                       nextStoryUnlockAt: null,
                   },
               }));
               notificationHaptic(Haptics.NotificationFeedbackType.Success);
               return true;
          }
          return false;
      } catch (e) {
          if (!e?.userCancelled) {
            console.warn('Full unlock purchase failed', e);
          }
          return false;
      }
  }, [updateProgress]);

  const unlockNextCaseIfReady = useCallback(() => {
      const current = progressRef.current;
      if (!current.nextUnlockAt) return;
      const nowIso = new Date().toISOString();
      if (nowIso >= current.nextUnlockAt) {
          const seasonCount = SEASON_ONE_CASES.length;
          updateProgress((prev) => {
              const currentUnlocked = prev.unlockedCaseIds || [];
              if (currentUnlocked.length >= seasonCount) return null;
              const nextId = currentUnlocked.length + 1;
              return {
                  unlockedCaseIds: Array.from(new Set([...currentUnlocked, nextId])),
                  nextUnlockAt: null,
              };
          });
      }
  }, [updateProgress]);

  const advanceToCase = useCallback((caseId) => {
      setActiveCaseInternal(caseId);
      if (modeRef.current === 'daily') {
          updateProgress({ currentCaseId: caseId });
      }
  }, [setActiveCaseInternal, updateProgress]);

  const toggleWordSelection = useCallback((word) => {
    coreToggleWordSelection(word);
  }, [coreToggleWordSelection]);

  const submitGuess = useCallback(() => {
      const result = coreSubmitGuess();
      if (!result) return;

      const { status: nextStatus, attemptsUsed, caseId } = result;
      const latestProgress = progressRef.current;
      const currentMode = modeRef.current;
      const currentActiveCase = activeCaseRef.current;
      const currentStoryCtx = storyRef.current;
      const currentAudio = audioRef.current;

      const pathKey = currentStoryCtx.getCurrentPathKey(currentActiveCase?.caseNumber);
      if (nextStatus === STATUS.SOLVED) {
        analytics.logLevelComplete(caseId, currentMode, attemptsUsed, true, pathKey);
      } else if (nextStatus === STATUS.FAILED) {
        analytics.logLevelComplete(caseId, currentMode, attemptsUsed, false, pathKey);
      }

      if (nextStatus === STATUS.SOLVED) {
          notificationHaptic(Haptics.NotificationFeedbackType.Success);
          currentAudio?.playVictory?.();
      } else if (nextStatus === STATUS.FAILED) {
          notificationHaptic(Haptics.NotificationFeedbackType.Error);
          currentAudio?.playFailure?.();
      } else {
          impactHaptic(Haptics.ImpactFeedbackStyle.Medium);
          currentAudio?.playSubmit?.();
      }

      if (nextStatus === STATUS.SOLVED || nextStatus === STATUS.FAILED) {
          const nowIso = new Date().toISOString();
          const currentStory = normalizeStoryCampaignShape(latestProgress.storyCampaign);
          const isStoryCase = currentActiveCase?.caseNumber === currentStory.activeCaseNumber;

          // Strictly isolate Daily Evidence Board from Story Campaign progression:
          // daily mode must NEVER touch storyCampaign.completedCaseNumbers or awaitingDecision.
          if (isStoryCase && currentMode === 'story') {
              const { chapter, subchapter } = parseCaseNumber(currentActiveCase.caseNumber);
              const isFinalSubchapter = subchapter >= 3;

              if (isFinalSubchapter) {
                  const preDecision = currentStory.preDecision;
                  if (preDecision && preDecision.caseNumber === currentActiveCase.caseNumber) {
                    log.debug('GameContext', `C subchapter solved with pre-decision: applying Option ${preDecision.optionKey}`);
                    currentStoryCtx.applyPreDecision();
                    if (chapter < 12) {
                      const nextCaseObj = getCaseByNumber(formatCaseNumber(chapter + 1, 1));
                      if (nextCaseObj?.id) setActiveCaseInternal(nextCaseObj.id);
                    }
                    return;
                  }
              }

              const pendingDecisionOptions = {};
              if (isFinalSubchapter) {
                  if (currentActiveCase.storyDecision?.optionA) {
                    pendingDecisionOptions.A = {
                      title: currentActiveCase.storyDecision.optionA.title,
                      focus: currentActiveCase.storyDecision.optionA.focus,
                    };
                  }
                  if (currentActiveCase.storyDecision?.optionB) {
                    pendingDecisionOptions.B = {
                      title: currentActiveCase.storyDecision.optionB.title,
                      focus: currentActiveCase.storyDecision.optionB.focus,
                    };
                  }
                  if (!pendingDecisionOptions.A && currentActiveCase.storyDecision?.options?.[0]) {
                    const opt = currentActiveCase.storyDecision.options[0];
                    pendingDecisionOptions[opt.key || 'A'] = { title: opt.title, focus: opt.focus };
                  }
                  if (!pendingDecisionOptions.B && currentActiveCase.storyDecision?.options?.[1]) {
                    const opt = currentActiveCase.storyDecision.options[1];
                    pendingDecisionOptions[opt.key || 'B'] = { title: opt.title, focus: opt.focus };
                  }
              }

              // Derive next case deterministically outside updater (React 19 safe).
              const nextSubCaseNumber = !isFinalSubchapter
                  ? formatCaseNumber(chapter, subchapter + 1)
                  : null;

              updateProgress((prev) => {
                  const latest = normalizeStoryCampaignShape(prev.storyCampaign);
                  const merged = {
                      ...latest,
                      completedCaseNumbers: Array.from(
                          new Set([...(latest.completedCaseNumbers || []), currentActiveCase.caseNumber])
                      ),
                      startedAt: latest.startedAt || nowIso,
                  };
                  const advanced = isFinalSubchapter
                      ? {
                          ...merged,
                          awaitingDecision: true,
                          pendingDecisionCase: currentActiveCase.caseNumber,
                          pendingDecisionOptions,
                          lastDecision: null,
                      }
                      : advanceSubchapter(merged, currentActiveCase.caseNumber, { startedAt: nowIso });
                  return { storyCampaign: advanced, nextUnlockAt: advanced.nextStoryUnlockAt };
              });

              if (nextSubCaseNumber) {
                  const advancedCase = getCaseByNumber(nextSubCaseNumber);
                  if (advancedCase?.id) {
                      setActiveCaseInternal(advancedCase.id);
                  }
              }
          } else {
              const distributionKey = nextStatus === STATUS.SOLVED
                  ? Math.max(1, Math.min(currentActiveCase?.attempts || 4, attemptsUsed))
                  : 'fail';

              updateProgress((prev) => {
                  const prevUnlocked = Array.isArray(prev.unlockedCaseIds) ? prev.unlockedCaseIds : [];
                  const prevSolved = Array.isArray(prev.solvedCaseIds) ? prev.solvedCaseIds : [];
                  const prevFailed = Array.isArray(prev.failedCaseIds) ? prev.failedCaseIds : [];
                  const prevDist = prev.attemptsDistribution || {};
                  const nextStreak = nextStatus === STATUS.SOLVED ? (prev.streak || 0) + 1 : 0;

                  const updates = {
                      streak: nextStreak,
                      bestStreak: nextStatus === STATUS.SOLVED
                          ? Math.max(prev.bestStreak || 0, nextStreak)
                          : (prev.bestStreak || 0),
                      solvedCaseIds: nextStatus === STATUS.SOLVED
                          ? Array.from(new Set([...prevSolved, caseId]))
                          : prevSolved,
                      failedCaseIds: nextStatus === STATUS.FAILED
                          ? Array.from(new Set([...prevFailed, caseId]))
                          : prevFailed,
                      attemptsDistribution: {
                          ...prevDist,
                          [distributionKey]: (prevDist[distributionKey] || 0) + 1,
                      },
                      lastPlayedDate: nowIso,
                      unlockedCaseIds: Array.from(new Set([...prevUnlocked, caseId])),
                  };

                  if (nextStatus === STATUS.SOLVED) {
                      const camp = normalizeStoryCampaignShape(prev.storyCampaign);
                      const before = camp.underMap;
                      const after = umResolveStir(before);
                      if (
                          after?.dailyStir?.resolved !== before?.dailyStir?.resolved
                          || after?.dailyStreak !== before?.dailyStreak
                      ) {
                          updates.storyCampaign = { ...camp, underMap: after };
                      }
                  }

                  return updates;
              });
          }
      }
  }, [coreSubmitGuess, updateProgress, setActiveCaseInternal]);

  const completeLogicPuzzle = useCallback(({ caseId, caseNumber, mistakes: puzzleMistakes = 0 } = {}) => {
      if (!caseNumber) return;
      const resolvedCaseId = caseId ?? getCaseByNumber(caseNumber)?.id ?? null;

      const nowIso = new Date().toISOString();
      const currentStoryCtx = storyRef.current;
      const currentAudio = audioRef.current;
      const currentActiveCase = activeCaseRef.current;
      const currentMode = modeRef.current;
      const pathKey = currentStoryCtx.getCurrentPathKey(caseNumber);

      analytics.logLevelComplete(resolvedCaseId ?? caseNumber, currentMode || 'story', Math.max(1, puzzleMistakes + 1), true, pathKey);
      notificationHaptic(Haptics.NotificationFeedbackType.Success);
      if (currentAudio?.playReveal) currentAudio.playReveal();
      else currentAudio?.playVictory?.();

      const { chapter, subchapter } = parseCaseNumber(caseNumber);
      const isFinalSubchapter = subchapter >= 3;
      const targetOrder = isFinalSubchapter ? (chapter + 1) * 10 + 1 : chapter * 10 + (subchapter + 1);

      const sd = currentActiveCase?.storyDecision;
      const pendingDecisionOptions = {};
      if (sd?.optionA) pendingDecisionOptions.A = { title: sd.optionA.title, focus: sd.optionA.focus };
      if (sd?.optionB) pendingDecisionOptions.B = { title: sd.optionB.title, focus: sd.optionB.focus };
      if (!pendingDecisionOptions.A && sd?.options?.[0]) pendingDecisionOptions[sd.options[0].key || 'A'] = { title: sd.options[0].title, focus: sd.options[0].focus };
      if (!pendingDecisionOptions.B && sd?.options?.[1]) pendingDecisionOptions[sd.options[1].key || 'B'] = { title: sd.options[1].title, focus: sd.options[1].focus };

      // Deterministically compute expected landing state from progressRef BEFORE firing updateProgress
      // so React 19 deferred batching never breaks activeCase switching or chapter checkpoints.
      const snapshotProgress = progressRef.current;
      const snapshotCampaign = normalizeStoryCampaignShape(snapshotProgress?.storyCampaign);
      const snapshotOrder = caseOrder(snapshotCampaign.activeCaseNumber);
      const hasMatchingPre = isFinalSubchapter && snapshotCampaign.preDecision && snapshotCampaign.preDecision.caseNumber === caseNumber;
      const willAdvance = (!isFinalSubchapter || hasMatchingPre) && targetOrder > snapshotOrder && !(isFinalSubchapter && chapter >= 12);
      const targetCaseNumber = isFinalSubchapter
        ? formatCaseNumber(chapter + 1, 1)
        : formatCaseNumber(chapter, subchapter + 1);

      let expectedNextPathKey = snapshotCampaign.currentPathKey || 'ROOT';
      if (hasMatchingPre && chapter < 12) {
        const nextHistory = [
          ...(snapshotCampaign.choiceHistory || []),
          {
            caseNumber,
            optionKey: snapshotCampaign.preDecision.optionKey,
            optionTitle: snapshotCampaign.preDecision.optionTitle || null,
            optionFocus: snapshotCampaign.preDecision.optionFocus || null,
            timestamp: snapshotCampaign.preDecision.timestamp,
          },
        ];
        expectedNextPathKey = computeBranchPathKey(nextHistory, chapter + 1);
      }

      updateProgress((prev) => {
        const current = normalizeStoryCampaignShape(prev.storyCampaign);
        const curOrder = caseOrder(current.activeCaseNumber);
        const dailyPacingEnabled = !!prev.settings?.dailyPacingEnabled;
        const fullUnlock = hasFullUnlock({ ...prev, storyCampaign: current });

        if (isFinalSubchapter) {
          const pre = current.preDecision;
          if (pre && pre.caseNumber === caseNumber) {
            if (targetOrder <= curOrder) return null;
            const updatedStory = advanceWithDecision(current, {
              decisionCase: caseNumber,
              optionKey: pre.optionKey,
              optionTitle: pre.optionTitle,
              optionFocus: pre.optionFocus,
              timestamp: pre.timestamp,
              dailyPacingEnabled,
              fullUnlock,
            });
            return { storyCampaign: updatedStory, nextUnlockAt: updatedStory.nextStoryUnlockAt };
          }
          if (curOrder > caseOrder(caseNumber)) return null;
          return {
            storyCampaign: {
              ...current,
              completedCaseNumbers: Array.from(new Set([...(current.completedCaseNumbers || []), caseNumber])),
              startedAt: current.startedAt || nowIso,
              awaitingDecision: true,
              pendingDecisionCase: caseNumber,
              pendingDecisionOptions,
              lastDecision: null,
            },
          };
        }

        if (targetOrder <= curOrder) return null;
        const updatedStory = advanceSubchapter(current, caseNumber, { startedAt: nowIso });
        return { storyCampaign: updatedStory, nextUnlockAt: updatedStory.nextStoryUnlockAt };
      });

      if (willAdvance) {
        const nextCase = getCaseByNumber(targetCaseNumber);
        if (nextCase?.id) setActiveCaseInternal(nextCase.id);
        const advanced = parseCaseNumber(targetCaseNumber);
        if (advanced.subchapter === 1 && advanced.chapter > 1 && advanced.chapter <= 12) {
          saveChapterCheckpointRef.current?.(advanced.chapter, 1, expectedNextPathKey || 'ROOT');
        }
      }
  }, [updateProgress, setActiveCaseInternal]);

  // ========== CASE BOARD (DEDUCTION) ==========
  const _mutateCaseBoard = useCallback((mutator) => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const nextBoard = mutator(current.caseBoard);
      if (nextBoard === current.caseBoard) return null;
      return { storyCampaign: { ...current, caseBoard: nextBoard } };
    });
  }, [updateProgress]);

  const addCaseClue = useCallback((clue) => _mutateCaseBoard((b) => boardAddClue(b, clue)), [_mutateCaseBoard]);
  const addCaseClues = useCallback((clues) => _mutateCaseBoard((b) => boardAddClues(b, clues)), [_mutateCaseBoard]);

  // ========== UNDER-MAP ==========
  const ingestSceneFragments = useCallback((fragments, relations, meta = {}) => {
    const frags = Array.isArray(fragments) ? fragments : [];
    const rels = Array.isArray(relations) ? relations : [];
    if (!frags.length && !rels.length) return null;
    const currentSnapshot = normalizeStoryCampaignShape(progressRef.current.storyCampaign);
    let snapshotMap = currentSnapshot.underMap;
    if (frags.length) {
      snapshotMap = umAddFragments(snapshotMap, frags.map((f) => umMakeFragment({ ...f, caseNumber: meta.caseNumber, chapter: meta.chapter })));
    }
    if (rels.length) snapshotMap = umAddRelations(snapshotMap, rels, { caseNumber: meta.caseNumber });
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      let um = current.underMap;
      if (frags.length) {
        um = umAddFragments(um, frags.map((f) => umMakeFragment({ ...f, caseNumber: meta.caseNumber, chapter: meta.chapter })));
      }
      if (rels.length) um = umAddRelations(um, rels, { caseNumber: meta.caseNumber });
      if (um === current.underMap) return null;
      return { storyCampaign: { ...current, underMap: um } };
    });
    if (frags.length) {
      analytics.logEvent('examine_fragment', { count: frags.length, caseNumber: meta.caseNumber || null });
    }
    return snapshotMap;
  }, [updateProgress]);

  const connectUnderMap = useCallback((aId, bId) => {
    const current = normalizeStoryCampaignShape(progressRef.current.storyCampaign);
    const result = umConnect(current.underMap, aId, bId);
    if (result.map !== current.underMap) {
      updateProgress((prev) => {
        const c = normalizeStoryCampaignShape(prev.storyCampaign);
        const r = umConnect(c.underMap, aId, bId);
        if (r.map === c.underMap) return null;
        return { storyCampaign: { ...c, underMap: r.map } };
      });
    }
    return result;
  }, [updateProgress]);

  const senseUnderMap = useCallback((aId, bId) => {
    const current = normalizeStoryCampaignShape(progressRef.current.storyCampaign);
    return umSense(current.underMap, aId, bId);
  }, []);

  const resolveUnderMapReading = useCallback((aId, bId, chosenRevelation, { settlesDailyStir = false } = {}) => {
    const current = normalizeStoryCampaignShape(progressRef.current.storyCampaign);
    const result = umResolveReading(current.underMap, aId, bId, chosenRevelation);
    if (result.map !== current.underMap) {
      const mappedTruth = !!(result.correctReading && (result.revealed?.node || result.upgraded));
      const settles = settlesDailyStir && mappedTruth;
      updateProgress((prev) => {
        const c = normalizeStoryCampaignShape(prev.storyCampaign);
        const r = umResolveReading(c.underMap, aId, bId, chosenRevelation);
        if (r.map === c.underMap) return null;
        const um = settles ? umResolveStir(r.map) : r.map;
        return { storyCampaign: { ...c, underMap: um } };
      });
      // Only prefetch the next subchapter during a gated descent. Freeform Desk
      // reveals (`settlesDailyStir: true`) may happen before the current
      // subchapter has been read, which would burn a generation without its choices.
      if (mappedTruth && !settlesDailyStir) {
        storyRef.current.prefetchAfterUnderMapReveal?.(
          current.activeCaseNumber,
          result.map,
        );
      }
    }
    return result;
  }, [updateProgress]);

  const markLessonSeen = useCallback((key) => {
    if (!key) return;
    const alreadySeen = Boolean(progressRef.current?.seenLessons?.[key]);
    if (alreadySeen) return;
    updateProgress((prev) => {
      const seen = prev.seenLessons || {};
      if (seen[key]) return null;
      return { seenLessons: { ...seen, [key]: new Date().toISOString() } };
    });
    analytics.logEvent('field_note_shown', { key });
  }, [updateProgress]);

  const claimUnderMapByFoil = useCallback((chapter) => {
    const current = normalizeStoryCampaignShape(progressRef.current.storyCampaign);
    const probe = umClaimByFoil(current.underMap, { chapter });
    if (!probe.claimed) return null;
    updateProgress((prev) => {
      const c = normalizeStoryCampaignShape(prev.storyCampaign);
      const r = umClaimByFoil(c.underMap, { chapter });
      if (!r.claimed) return null;
      return { storyCampaign: { ...c, underMap: r.map } };
    });
    analytics.logEvent('foil_claim', { chapter });
    return probe.claimed;
  }, [updateProgress]);

  const recordUnderMapRivalClaim = useCallback((aId, bId, chapter = null) => {
    if (!aId || !bId) return null;
    let claimed = null;
    updateProgress((prev) => {
      const c = normalizeStoryCampaignShape(prev.storyCampaign);
      const r = umClaimRelationByFoil(c.underMap, aId, bId, { chapter });
      if (!r.claimed) return null;
      claimed = r.claimed;
      return { storyCampaign: { ...c, underMap: r.map } };
    });
    analytics.logEvent('foil_claim', { chapter, aId, bId });
    return claimed;
  }, [updateProgress]);

  const updateUnderMapDescent = useCallback((caseNumber, patch) => {
    if (!caseNumber || !patch) return;
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const um = umUpdateDescentState(current.underMap, caseNumber, patch);
      if (um === current.underMap) return null;
      return { storyCampaign: { ...current, underMap: um } };
    });
  }, [updateProgress]);

  const clearUnderMapBlockedPairs = useCallback((descentKey = null) => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const um = umClearBlockedPairs(current.underMap, descentKey);
      if (um === current.underMap) return null;
      return { storyCampaign: { ...current, underMap: um } };
    });
  }, [updateProgress]);

  const recordUnderMapDescent = useCallback(({ hadMisstep = false, used = true, caseNumber = null } = {}) => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const um = umRecordDescent(current.underMap, { hadMisstep, used, caseNumber });
      if (um === current.underMap) return null;
      return { storyCampaign: { ...current, underMap: um } };
    });
  }, [updateProgress]);

  const resolveUnderMapBelief = useCallback(({ chapter, correct } = {}) => {
    if (!Number.isFinite(chapter) || typeof correct !== 'boolean') return;
    const snapshotUm = normalizeStoryCampaignShape(progressRef.current?.storyCampaign).underMap;
    const willResolve = Array.isArray(snapshotUm?.theories)
      && snapshotUm.theories.some((t) => t.chapter === chapter && t.correct == null);
    if (!willResolve) return;
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const um = current.underMap;
      const hasUnresolved = Array.isArray(um?.theories)
        && um.theories.some((t) => t.chapter === chapter && t.correct == null);
      if (!hasUnresolved) return null;
      return { storyCampaign: { ...current, underMap: umResolveTheory(um, chapter, correct) } };
    });
    analytics.logEvent('belief_resolved', { chapter, correct });
  }, [updateProgress]);

  const nameUnderMapFoil = useCallback((name) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const f = current.underMap?.foil;
      if (!f || f.name) return null;
      return { storyCampaign: { ...current, underMap: umNameFoil(current.underMap, clean) } };
    });
  }, [updateProgress]);

  const drawUnderMapDailyStir = useCallback(() => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const um = umDrawStir(current.underMap);
      const a = current.underMap?.dailyStir;
      const b = um?.dailyStir;
      const unchanged = (!a && !b)
        || (a && b && a.date === b.date && a.fragmentId === b.fragmentId && a.resolved === b.resolved);
      if (unchanged) return null;
      return { storyCampaign: { ...current, underMap: um } };
    });
  }, [updateProgress]);

  const resolveUnderMapDailyStir = useCallback(() => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const before = current.underMap;
      const um = umResolveStir(before);
      if (um?.dailyStir?.resolved === before?.dailyStir?.resolved && um?.dailyStreak === before?.dailyStreak) {
        return null;
      }
      return { storyCampaign: { ...current, underMap: um } };
    });
  }, [updateProgress]);

  // Settle today's Daily Stir on the Freeform Under-Map when `remaining === 0`
  // (board already mapped clean) and the player inspects today's stirred fragment.
  const settleUnderMapDailyStir = useCallback((arg = null) => {
    const opts = typeof arg === 'string'
      ? { fragmentId: arg }
      : (arg && typeof arg === 'object' ? arg : {});
    const nowOrDayKey = opts.dayKey || new Date().toISOString();
    const expectedFragmentId = opts.fragmentId || null;
    const snapshot = normalizeStoryCampaignShape(progressRef.current?.storyCampaign).underMap;
    if (undiscoveredRelationCount(snapshot) > 0) return false;
    const candidate = umSettleDailyStir(snapshot, nowOrDayKey, {
      requireCleanBoard: true,
      fragmentId: expectedFragmentId,
    });
    const didSettle = Boolean(
      candidate !== snapshot
      && candidate?.dailyStir?.resolved
      && !snapshot?.dailyStir?.resolved
    );
    if (!didSettle) return false;
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const before = current.underMap;
      if (undiscoveredRelationCount(before) > 0) return null;
      const after = umSettleDailyStir(before, nowOrDayKey, {
        requireCleanBoard: true,
        fragmentId: expectedFragmentId,
      });
      if (
        after === before
        || (after?.dailyStir?.resolved === before?.dailyStir?.resolved && after?.dailyStreak === before?.dailyStreak)
      ) {
        return null;
      }
      return { storyCampaign: { ...current, underMap: after } };
    });
    return true;
  }, [updateProgress]);

  const recordUnderMapTheory = useCallback((theory) => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const um = umRecordTheory(current.underMap, theory);
      if (um === current.underMap) return null;
      return { storyCampaign: { ...current, underMap: um } };
    });
    analytics.logEvent('theory_sealed', {
      chapter: theory?.chapter ?? null,
      grounded: theory?.grounded ?? null,
    });
  }, [updateProgress]);

  // Lossless Reconsider on TheoryScreen: retracts an uncommitted chapter belief,
  // restores the prior foil snapshot, and clears preDecision.
  const retractUnderMapTheory = useCallback((chapter) => {
    if (!Number.isFinite(chapter)) return;
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const um = umRemoveTheory(current.underMap, chapter);
      return {
        storyCampaign: {
          ...current,
          underMap: um,
          preDecision: null,
        },
      };
    });
  }, [updateProgress]);

  const touchUnderMap = useCallback(() => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      return { storyCampaign: { ...current, underMap: umTouch(current.underMap) } };
    });
  }, [updateProgress]);

  const markCampaignComplete = useCallback(({
    caseNumber,
    endingId = null,
    optionKey = null,
    optionTitle = null,
    optionFocus = null,
  } = {}) => {
    const nowIso = new Date().toISOString();
    const snapshot = normalizeStoryCampaignShape(progressRef.current?.storyCampaign);
    if (snapshot.completed) return;
    const cl = umClarity(snapshot.underMap);
    const completionEvent = {
      endingId: endingId || null,
      clarityRatio: cl.ratio,
      resolvedBeliefs: cl.resolved,
      ngPlus: snapshot.ngPlus || 0,
    };
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      if (current.completed) return null;

      const existingHistory = Array.isArray(current.choiceHistory) ? current.choiceHistory : [];
      const decisionCase = caseNumber || current.preDecision?.caseNumber || null;
      const pre = current.preDecision && (!decisionCase || current.preDecision.caseNumber === decisionCase)
        ? current.preDecision
        : null;
      const finalChapter = decisionCase ? parseCaseNumber(decisionCase).chapter : (current.chapter || 12);
      const resolvedOptionKey = optionKey || pre?.optionKey || null;
      const resolvedOptionTitle = optionTitle
        || pre?.optionTitle
        || current.underMap?.theories?.find((t) => t?.chapter === finalChapter)?.interpretation
        || null;
      const resolvedOptionFocus = optionFocus || pre?.optionFocus || null;
      const resolvedTimestamp = pre?.timestamp || nowIso;
      const alreadyRecorded = Boolean(
        decisionCase && existingHistory.some((entry) => entry?.caseNumber === decisionCase)
      );
      const nextChoiceHistory = (decisionCase && !alreadyRecorded && (resolvedOptionKey || resolvedOptionTitle))
        ? [
            ...existingHistory,
            {
              caseNumber: decisionCase,
              optionKey: resolvedOptionKey || 'A',
              optionTitle: resolvedOptionTitle,
              optionFocus: resolvedOptionFocus,
              timestamp: resolvedTimestamp,
              nextPathKey: current.currentPathKey || null,
            },
          ]
        : existingHistory;

      return {
        storyCampaign: {
          ...current,
          completedCaseNumbers: Array.from(new Set([
            ...(current.completedCaseNumbers || []),
            ...(caseNumber ? [caseNumber] : []),
          ])),
          choiceHistory: nextChoiceHistory,
          lastDecision: (decisionCase && (resolvedOptionKey || resolvedOptionTitle))
            ? {
                caseNumber: decisionCase,
                selectedAt: resolvedTimestamp,
                optionKey: resolvedOptionKey || 'A',
                nextChapter: null,
                nextPathKey: current.currentPathKey || null,
              }
            : current.lastDecision,
          preDecision: null,
          awaitingDecision: false,
          pendingDecisionCase: null,
          nextStoryUnlockAt: null,
          completed: true,
          completedAt: nowIso,
          endingId: endingId || current.endingId || null,
          endingReachedAt: nowIso,
        },
        nextUnlockAt: null,
      };
    });
    analytics.logEvent('campaign_complete', completionEvent);
  }, [updateProgress]);

  // ========== ENDINGS & ACHIEVEMENTS SYSTEM ==========

  const unlockEnding = useCallback((endingId, playthroughDetails = {}) => {
    const nowIso = new Date().toISOString();
    const alreadyUnlocked = !!(progressRef.current.endings?.unlockedEndingIds || []).includes(endingId);

    updateProgress((prev) => {
      const currentEndings = prev.endings || { unlockedEndingIds: [], endingDetails: {}, totalEndingsReached: 0 };
      const seen = currentEndings.unlockedEndingIds.includes(endingId);
      return {
        endings: {
          ...currentEndings,
          unlockedEndingIds: seen
            ? currentEndings.unlockedEndingIds
            : [...currentEndings.unlockedEndingIds, endingId],
          endingDetails: {
            ...currentEndings.endingDetails,
            [endingId]: {
              unlockedAt: currentEndings.endingDetails[endingId]?.unlockedAt || nowIso,
              lastReachedAt: nowIso,
              reachCount: (currentEndings.endingDetails[endingId]?.reachCount || 0) + 1,
              ...playthroughDetails,
            },
          },
          totalEndingsReached: seen
            ? currentEndings.totalEndingsReached
            : (currentEndings.totalEndingsReached || 0) + 1,
          firstEndingId: currentEndings.firstEndingId || endingId,
          firstEndingAt: currentEndings.firstEndingAt || nowIso,
        },
        chapterCheckpoints: {
          ...(prev.chapterCheckpoints || {}),
          unlocked: true,
        },
      };
    });

    analytics.logEvent?.('ending_unlocked', { endingId, isNew: !alreadyUnlocked });
    return !alreadyUnlocked;
  }, [updateProgress]);

  const dismissAchievementToast = useCallback(() => {
    setAchievementToast(null);
  }, []);

  const unlockAchievement = useCallback((achievementId, context = {}) => {
    const achievement = ACHIEVEMENTS[achievementId];
    if (!achievement) return false;
    const alreadyUnlocked = (progressRef.current?.achievements?.unlockedAchievementIds || []).includes(achievementId);
    if (alreadyUnlocked) return false;
    const nowIso = new Date().toISOString();
    updateProgress((prev) => {
      const currentAchievements = prev.achievements || { unlockedAchievementIds: [], achievementDetails: {}, totalPoints: 0 };
      if (currentAchievements.unlockedAchievementIds.includes(achievementId)) return null;
      return {
        achievements: {
          ...currentAchievements,
          unlockedAchievementIds: [...currentAchievements.unlockedAchievementIds, achievementId],
          achievementDetails: {
            ...currentAchievements.achievementDetails,
            [achievementId]: {
              unlockedAt: nowIso,
              ...context,
            },
          },
          totalPoints: (currentAchievements.totalPoints || 0) + (achievement.points || 0),
          lastCheckedAt: nowIso,
        },
      };
    });
    setAchievementToast({ id: achievementId, achievement, at: nowIso });
    notificationHaptic(Haptics.NotificationFeedbackType.Success);
    analytics.logEvent?.('achievement_unlocked', { achievementId, points: achievement.points || 0 });
    return true;
  }, [updateProgress]);

  // Triggered explicitly when entering UnderMapScreen between midnight and 4 AM (never at app boot).
  const checkNightReaderAchievement = useCallback(() => {
    const hour = new Date().getHours();
    if (hour >= 0 && hour < 4) {
      unlockAchievement('NIGHT_READER', { hour });
    }
  }, [unlockAchievement]);

  const checkAchievements = useCallback(() => {
    const latest = progressRef.current;
    const currentAchievements = latest?.achievements?.unlockedAchievementIds || [];
    const unlocked = new Set(currentAchievements);
    const storyCampaign = normalizeStoryCampaignShape(latest?.storyCampaign);
    const underMap = storyCampaign.underMap;
    const fragments = Array.isArray(underMap.fragments) ? underMap.fragments : [];
    const nodes = (Array.isArray(underMap.nodes) ? underMap.nodes : []).filter(
      (n) => !n.unresolvedReading && !n.foilClaimed,
    );
    const theories = Array.isArray(underMap.theories) ? underMap.theories : [];
    const endings = latest?.endings?.unlockedEndingIds || [];
    const depth = mapDepth(underMap);

    const candidates = [
      ['THE_BEGINNING', latest?.seenPrologue],
      ['FIRST_FRAGMENT', fragments.length >= 1],
      ['FIRST_TRUTH', nodes.length >= 1],
      ['CLEAN_DESCENT', bestFlawlessStreak(underMap) >= 1],
      ['FLAWLESS_THREE', bestFlawlessStreak(underMap) >= 3],
      ['FIRST_BELIEF', theories.length >= 1],
      ['READING_HELD', theories.some((t) => t.correct === true)],
      ['READING_SUBVERTED', theories.some((t) => t.correct === false)],
      ['MOTIF_DEEPENED', motifCount(underMap) >= 1],
      ['KEYSTONE_FOUND', keystoneCount(underMap) >= 1],
      ['MAP_TAKING_SHAPE', depth.total > 0 && depth.ratio >= 0.5],
      ['OTHER_READER_STIRS', foilPresence(underMap) >= 1],
      ['OTHER_READER_MANIFEST', foilPresence(underMap) >= 2],
      ['CHAPTER_THREE', (storyCampaign.chapter || 1) >= 3],
      ['FIRST_ENDING', endings.length >= 1],
      ['CLEAR_EYED', endings.includes('ending_clear')],
      ['HALF_BLIND', endings.includes('ending_half')],
      ['DECEIVED', endings.includes('ending_deceived')],
      ['SEVEN_DAYS_MAPPED', (underMap.bestDailyStreak || underMap.dailyStreak || 0) >= 7],
    ];

    const newUnlocks = candidates
      .filter(([id, ok]) => ok && ACHIEVEMENTS[id] && !unlocked.has(id))
      .map(([id]) => id);
    if (!newUnlocks.length) return [];

    const nowIso = new Date().toISOString();
    updateProgress((prev) => {
      const current = prev.achievements || { unlockedAchievementIds: [], achievementDetails: {}, totalPoints: 0 };
      const existing = new Set(current.unlockedAchievementIds || []);
      const ids = newUnlocks.filter((id) => !existing.has(id));
      if (!ids.length) return null;
      const details = { ...(current.achievementDetails || {}) };
      let points = current.totalPoints || 0;
      ids.forEach((id) => {
        details[id] = { unlockedAt: nowIso };
        points += ACHIEVEMENTS[id]?.points || 0;
      });
      return {
        achievements: {
          ...current,
          unlockedAchievementIds: [...(current.unlockedAchievementIds || []), ...ids],
          achievementDetails: details,
          totalPoints: points,
          lastCheckedAt: nowIso,
        },
      };
    });

    const toastableUnlocks = newUnlocks.filter((id) => id !== 'THE_BEGINNING');
    if (toastableUnlocks.length > 0) {
      const latestId = toastableUnlocks[toastableUnlocks.length - 1];
      setAchievementToast({ id: latestId, achievement: ACHIEVEMENTS[latestId], at: nowIso, count: toastableUnlocks.length });
      notificationHaptic(Haptics.NotificationFeedbackType.Success);
    }
    newUnlocks.forEach((achievementId) => {
      analytics.logEvent?.('achievement_unlocked', { achievementId, points: ACHIEVEMENTS[achievementId]?.points || 0 });
    });
    return newUnlocks;
  }, [updateProgress]);

  const achievementUnderMap = progress.storyCampaign?.underMap;
  useEffect(() => {
    if (!hydrationComplete) return;
    checkAchievements();
  }, [
    hydrationComplete,
    checkAchievements,
    progress.seenPrologue,
    progress.storyCampaign?.chapter,
    achievementUnderMap?.fragments,
    achievementUnderMap?.nodes,
    achievementUnderMap?.connections,
    achievementUnderMap?.relations,
    achievementUnderMap?.theories,
    achievementUnderMap?.foil?.presence,
    achievementUnderMap?.bestFlawlessStreak,
    achievementUnderMap?.bestDailyStreak,
    achievementUnderMap?.dailyStreak,
    progress.endings?.unlockedEndingIds,
  ]);

  const saveChapterCheckpointRef = useRef(null);

  const saveChapterCheckpoint = useCallback((chapter, subchapter, pathKey) => {
    const nowIso = new Date().toISOString();
    updateProgress((prev) => {
      const currentCheckpoints = prev.chapterCheckpoints || { checkpoints: [], unlocked: false };
      const list = Array.isArray(currentCheckpoints.checkpoints) ? currentCheckpoints.checkpoints : [];
      const checkpoint = {
        id: `${chapter}-${subchapter}-${pathKey}`,
        chapter,
        subchapter,
        pathKey,
        savedAt: nowIso,
        storyCampaignSnapshot: { ...normalizeStoryCampaignShape(prev.storyCampaign) },
      };
      const existingIndex = list.findIndex((cp) => cp.chapter === chapter && cp.pathKey === pathKey);
      const updatedCheckpoints = existingIndex >= 0
        ? list.map((cp, i) => (i === existingIndex ? checkpoint : cp))
        : [...list, checkpoint];
      return {
        chapterCheckpoints: { ...currentCheckpoints, checkpoints: updatedCheckpoints },
      };
    });
  }, [updateProgress]);
  saveChapterCheckpointRef.current = saveChapterCheckpoint;

  const startFromChapter = useCallback((checkpoint) => {
    if (!checkpoint?.storyCampaignSnapshot) return false;

    const nowIso = new Date().toISOString();
    const restoredCampaign = {
      ...checkpoint.storyCampaignSnapshot,
      isReplayBranch: true,
      replayStartedAt: nowIso,
      replayFromChapter: checkpoint.chapter,
    };

    updateProgress((prev) => ({
      storyCampaign: restoredCampaign,
      chapterCheckpoints: {
        ...(prev.chapterCheckpoints || {}),
        activeReplayBranch: checkpoint.id,
      },
    }));

    const targetCase = getCaseByNumber(restoredCampaign.activeCaseNumber);
    if (targetCase?.id) {
      setActiveCaseInternal(targetCase.id);
    }
    setMode('story');

    return true;
  }, [updateProgress, setActiveCaseInternal]);

  const updateGameplayStats = useCallback((updates) => {
    updateProgress((prev) => ({
      gameplayStats: {
        ...(prev.gameplayStats || {}),
        ...updates,
      },
    }));
  }, [updateProgress]);

  const stateValue = useMemo(() => ({
    ...gameState,
    progress,
    hydrationComplete,
    activeCase,
    mode,
    cases: SEASON_ONE_CASES,
    storyGeneration: story.generation,
    achievementToast,
  }), [gameState, progress, hydrationComplete, activeCase, mode, story.generation, achievementToast]);

  // Destructure stable story dispatch callbacks so GameDispatchContext is NOT
  // invalidated whenever StoryState (storyCampaign / generation progress) changes.
  const {
    selectStoryDecision: storySelectStoryDecision,
    selectDecisionBeforePuzzle: storySelectDecisionBeforePuzzle,
    prefetchTheoryBranches: storyPrefetchTheoryBranches,
    prefetchAfterUnderMapReveal: storyPrefetchAfterUnderMapReveal,
    saveBranchingChoice: storySaveBranchingChoice,
    configureLLM: storyConfigureLLM,
    ensureStoryContent: storyEnsureStoryContent,
    ensureSecondChoiceResponses: storyEnsureSecondChoiceResponses,
    generateForCase: storyGenerateForCase,
    generateChapter: storyGenerateChapter,
    cancelGeneration: storyCancelGeneration,
    clearGenerationError: storyClearGenerationError,
    clearAutoRetry: storyClearAutoRetry,
  } = story;

  // EARLY BACKGROUND PREFETCH: when Choice 2 records `isComplete: true` during
  // CaseFile reading (even if CaseFile defers fragment backfill until puzzle entry),
  // attach the current Under-Map snapshot so StoryContext triggers background
  // prefetch of the next subchapter (001B / 001C) immediately instead of stalling
  // until the player locks a pair on the Under-Map.
  const saveBranchingChoice = useCallback((caseNumber, firstChoice, secondChoice, options = {}) => {
    const isComplete = options?.isComplete !== false;
    let forwardedOptions = options;
    if (isComplete && !options?.underMapSnapshot) {
      const currentCampaign = normalizeStoryCampaignShape(progressRef.current?.storyCampaign);
      if (currentCampaign?.underMap) {
        forwardedOptions = {
          ...options,
          underMapSnapshot: currentCampaign.underMap,
        };
      }
    }
    return storySaveBranchingChoice?.(caseNumber, firstChoice, secondChoice, forwardedOptions);
  }, [storySaveBranchingChoice]);

  const persistScenePanelImage = useCallback(
    (caseNumber, pathKey, nodeKey, imageUri) =>
      storyGenerationService.persistScenePanelImage?.(caseNumber, pathKey, nodeKey, imageUri),
    [],
  );

  const dispatchValue = useMemo(() => ({
    toggleWordSelection,
    submitGuess,
    resetBoardForCase,
    advanceToCase,
    unlockNextCaseIfReady,
    updateSettings,
    markPrologueSeen,
    markTutorialComplete,
    setPremiumUnlocked,
    clearProgress: handleClearProgress,
    markCaseBriefingSeen,
    enterStoryCampaign,
    continueStoryCampaign,
    pickUpTrailNow,
    openStoryCase,
    exitStoryCampaign,
    ensureDailyStoryCase,
    selectStoryDecision: storySelectStoryDecision,
    selectDecisionBeforePuzzle: storySelectDecisionBeforePuzzle,
    prefetchTheoryBranches: storyPrefetchTheoryBranches,
    prefetchAfterUnderMapReveal: storyPrefetchAfterUnderMapReveal,
    saveBranchingChoice,
    persistScenePanelImage,
    purchaseBribe,
    purchaseFullUnlock,
    configureLLM: storyConfigureLLM,
    ensureStoryContent: storyEnsureStoryContent,
    ensureSecondChoiceResponses: storyEnsureSecondChoiceResponses,
    generateForCase: storyGenerateForCase,
    generateChapter: storyGenerateChapter,
    cancelGeneration: storyCancelGeneration,
    clearGenerationError: storyClearGenerationError,
    clearAutoRetry: storyClearAutoRetry,
    completeLogicPuzzle,
    addCaseClue,
    addCaseClues,
    ingestSceneFragments,
    connectUnderMap,
    senseUnderMap,
    resolveUnderMapReading,
    recordUnderMapDescent,
    updateUnderMapDescent,
    clearUnderMapBlockedPairs,
    claimUnderMapByFoil,
    recordUnderMapRivalClaim,
    markLessonSeen,
    resolveUnderMapBelief,
    nameUnderMapFoil,
    drawUnderMapDailyStir,
    resolveUnderMapDailyStir,
    settleUnderMapDailyStir,
    recordUnderMapTheory,
    retractUnderMapTheory,
    touchUnderMap,
    markCampaignComplete,
    unlockEnding,
    unlockAchievement,
    checkAchievements,
    checkNightReaderAchievement,
    dismissAchievementToast,
    saveChapterCheckpoint,
    startFromChapter,
    updateGameplayStats,
  }), [
    toggleWordSelection,
    submitGuess,
    resetBoardForCase,
    advanceToCase,
    unlockNextCaseIfReady,
    updateSettings,
    markPrologueSeen,
    markTutorialComplete,
    setPremiumUnlocked,
    handleClearProgress,
    markCaseBriefingSeen,
    enterStoryCampaign,
    continueStoryCampaign,
    pickUpTrailNow,
    openStoryCase,
    exitStoryCampaign,
    ensureDailyStoryCase,
    storySelectStoryDecision,
    storySelectDecisionBeforePuzzle,
    storyPrefetchTheoryBranches,
    storyPrefetchAfterUnderMapReveal,
    saveBranchingChoice,
    persistScenePanelImage,
    purchaseBribe,
    purchaseFullUnlock,
    storyConfigureLLM,
    storyEnsureStoryContent,
    storyEnsureSecondChoiceResponses,
    storyGenerateForCase,
    storyGenerateChapter,
    storyCancelGeneration,
    storyClearGenerationError,
    storyClearAutoRetry,
    markCampaignComplete,
    unlockEnding,
    unlockAchievement,
    checkAchievements,
    checkNightReaderAchievement,
    dismissAchievementToast,
    saveChapterCheckpoint,
    startFromChapter,
    updateGameplayStats,
    completeLogicPuzzle,
    addCaseClue,
    addCaseClues,
    ingestSceneFragments,
    connectUnderMap,
    senseUnderMap,
    resolveUnderMapReading,
    recordUnderMapDescent,
    updateUnderMapDescent,
    clearUnderMapBlockedPairs,
    claimUnderMapByFoil,
    recordUnderMapRivalClaim,
    markLessonSeen,
    resolveUnderMapBelief,
    nameUnderMapFoil,
    drawUnderMapDailyStir,
    resolveUnderMapDailyStir,
    settleUnderMapDailyStir,
    recordUnderMapTheory,
    retractUnderMapTheory,
    touchUnderMap,
  ]);

  return (
    <GameDispatchContext.Provider value={dispatchValue}>
      <GameStateContext.Provider value={stateValue}>
        {children}
      </GameStateContext.Provider>
    </GameDispatchContext.Provider>
  );
}

export function useGame() {
  const state = useContext(GameStateContext);
  const dispatch = useContext(GameDispatchContext);

  if (!state || !dispatch) {
    throw new Error('useGame must be used within a GameProvider');
  }

  return useMemo(() => ({ ...state, ...dispatch }), [state, dispatch]);
}

/** Non-throwing state access — returns the state context or null (no provider). */
export function useGameStateOptional() {
  return useContext(GameStateContext);
}

export function useGameState() {
  const context = useContext(GameStateContext);
  if (!context) {
    throw new Error('useGameState must be used within a GameProvider');
  }
  return context;
}

export function useGameDispatch() {
  const context = useContext(GameDispatchContext);
  if (!context) {
    throw new Error('useGameDispatch must be used within a GameProvider');
  }
  return context;
}
