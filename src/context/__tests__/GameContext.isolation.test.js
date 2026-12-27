/**
 * Integration tests for GameContext, StoryContext, useNavigationActions, and llmTrace:
 * - [P0] Daily Evidence Board vs Story Campaign isolation (mode === 'daily' NEVER hijacks storyCampaign)
 * - [P0] hasFullUnlock(progress) + handleRestorePremium setting storyCampaign.fullUnlock & clearing timers
 * - [P1] completeLogicPuzzle resolving omitted caseId via getCaseByNumber
 * - [P1] clearUnderMapBlockedPairs & settleUnderMapDailyStir (clean board only)
 * - [P1] Freeform resolveUnderMapReading does NOT prefetch unread subchapter
 * - [P1] markCampaignComplete recording Chapter 12 choice into choiceHistory
 * - [P1] enterStoryCampaign({ reset: true }) & clearProgress resetting reducer/refs & preserving NG+ streaks
 * - [P1] handleChapterSelect passing checkpoint choiceHistory and bailing on !ensured.ok
 * - [P1] GameDispatchContext / StoryContext memoization & llmTrace console.log gating
 */

const mockResetGeneratedContent = jest.fn(async () => true);
const mockClearComicPanelCache = jest.fn(async () => true);
const mockRestorePurchases = jest.fn(async () => ({ entitlements: { active: {} } }));
const mockGenerateSubchapter = jest.fn(async () => null);
const mockGenerateSecondChoiceResponses = jest.fn(async () => ({ responses: {} }));
const mockIsConfigured = jest.fn(() => false);

jest.mock('../../services/StoryGenerationService', () => ({
  __esModule: true,
  default: {
    init: jest.fn(async () => {}),
    resetGeneratedContent: (...args) => mockResetGeneratedContent(...args),
    setFullPromptLoggingEnabled: jest.fn(),
    generateSubchapter: (...args) => mockGenerateSubchapter(...args),
    generateSecondChoiceResponses: (...args) => mockGenerateSecondChoiceResponses(...args),
  },
  storyGenerationService: {
    init: jest.fn(async () => {}),
    resetGeneratedContent: (...args) => mockResetGeneratedContent(...args),
    setFullPromptLoggingEnabled: jest.fn(),
    generateSubchapter: (...args) => mockGenerateSubchapter(...args),
    generateSecondChoiceResponses: (...args) => mockGenerateSecondChoiceResponses(...args),
  },
}));

jest.mock('../../services/ComicPanelService', () => ({
  clearComicPanelCache: (...args) => mockClearComicPanelCache(...args),
  comicPanelService: { clearCache: (...args) => mockClearComicPanelCache(...args) },
}));

jest.mock('../../storage/generatedStoryStorage', () => ({
  saveGeneratedChapter: jest.fn(async () => true),
  flushPendingWrites: jest.fn(async () => true),
  clearGeneratedStory: jest.fn(async () => true),
  loadGeneratedStory: jest.fn(async () => null),
  getGeneratedEntry: jest.fn(async () => null),
  getGeneratedChapter: jest.fn(async () => null),
}));

jest.mock('../../services/LLMService', () => ({
  __esModule: true,
  default: {
    init: jest.fn(async () => {}),
    isConfigured: (...args) => mockIsConfigured(...args),
    setApiKey: jest.fn(),
    setConfig: jest.fn(async () => {}),
  },
  llmService: {
    init: jest.fn(async () => {}),
    isConfigured: (...args) => mockIsConfigured(...args),
    setApiKey: jest.fn(),
    setConfig: jest.fn(async () => {}),
  },
}));

jest.mock('../../services/PurchaseService', () => {
  const actual = jest.requireActual('../../services/PurchaseService');
  return {
    ...actual,
    purchaseService: {
      ...actual.purchaseService,
      restorePurchases: (...args) => mockRestorePurchases(...args),
    },
  };
});

jest.mock('../../services/dailyStirNotifications', () => ({
  scheduleDailyStirReminder: jest.fn(async () => true),
  cancelDailyStirReminder: jest.fn(async () => {}),
  scheduleUnlockNotification: jest.fn(async () => true),
  cancelUnlockNotification: jest.fn(async () => {}),
  installNotificationOpenListener: jest.fn(() => () => {}),
}));

jest.mock('../../services/AnalyticsService', () => ({
  analytics: {
    init: jest.fn(),
    logEvent: jest.fn(),
    logLevelStart: jest.fn(),
    logLevelComplete: jest.fn(),
  },
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AudioProvider } from '../AudioContext';
import { StoryProvider } from '../StoryContext';
import { GameProvider, useGame, useGameDispatch } from '../GameContext';
import { usePersistence } from '../../hooks/usePersistence';
import { useNavigationActions } from '../../hooks/useNavigationActions';
import { STATUS, hasFullUnlock } from '../../utils/gameLogic';
import { FRAGMENT_KIND, fragmentId, drawDailyStir } from '../../data/underMap';
import { llmTrace, log, setVerboseMode } from '../../utils/llmTrace';

const mockAudio = {
  playSelect: jest.fn(),
  playSubmit: jest.fn(),
  playVictory: jest.fn(),
  playReveal: jest.fn(),
  playFailure: jest.fn(),
  playPageFlip: jest.fn(),
  stopAll: jest.fn(),
};

let capturedGame = null;
let capturedDispatch = null;
let capturedNav = null;
let capturedPersistence = null;
const mockNavigation = {
  navigate: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
  goBack: jest.fn(),
};

function Consumer() {
  capturedGame = useGame();
  capturedDispatch = useGameDispatch();
  capturedNav = useNavigationActions(mockNavigation, capturedGame, mockAudio);
  return null;
}

function Harness() {
  const persistence = usePersistence();
  capturedPersistence = persistence;
  return React.createElement(
    AudioProvider,
    { controller: mockAudio, settings: persistence.progress.settings },
    React.createElement(
      StoryProvider,
      { progress: persistence.progress, updateProgress: persistence.updateProgress },
      React.createElement(
        GameProvider,
        persistence,
        React.createElement(Consumer),
      ),
    ),
  );
}

async function mountApp() {
  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(React.createElement(Harness));
  });
  await act(async () => {
    await Promise.resolve();
  });
  return renderer;
}

describe('GameContext & Story/Daily isolation + Wave 1 fixes', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    capturedGame = null;
    capturedDispatch = null;
    capturedNav = null;
    capturedPersistence = null;
  });

  test('[P0] solving active story C-case in daily mode pays daily stats + dailyStir WITHOUT hijacking storyCampaign', async () => {
    const renderer = await mountApp();

    // Seed campaign at 001C with an unresolved daily stir on a collected fragment
    const today = new Date().toISOString();
    await act(async () => {
      capturedPersistence.updateProgress((prev) => {
        let um = {
          ...prev.storyCampaign.underMap,
          fragments: [{ id: 'frag_symbol_seal', label: 'The Seal', kind: 'symbol', seen: 1 }],
        };
        um = drawDailyStir(um, today, () => 0);
        return {
          storyCampaign: {
            ...prev.storyCampaign,
            chapter: 1,
            subchapter: 3,
            activeCaseNumber: '001C',
            completedCaseNumbers: ['001A', '001B'],
            awaitingDecision: false,
            underMap: um,
          },
        };
      });
    });

    // Switch to case 3 (001C) while staying in DAILY mode
    await act(async () => {
      capturedGame.advanceToCase(3);
    });
    expect(capturedGame.mode).toBe('daily');
    expect(capturedGame.activeCase.caseNumber).toBe('001C');

    // Select all outlier words on the Daily Evidence Board and submit
    const outliers = capturedGame.activeCase.board.outlierWords;
    await act(async () => {
      outliers.forEach((w) => capturedGame.toggleWordSelection(w));
    });
    await act(async () => {
      capturedGame.submitGuess();
    });

    // Daily stats and Daily Stir MUST be paid
    expect(capturedGame.progress.solvedCaseIds).toContain(3);
    expect(capturedGame.progress.streak).toBe(1);
    expect(capturedGame.progress.storyCampaign.underMap.dailyStir.resolved).toBe(true);
    expect(capturedGame.progress.storyCampaign.underMap.pendingProbeBonus).toBe(1);

    // Story campaign MUST NOT be hijacked or deadlocked!
    expect(capturedGame.progress.storyCampaign.completedCaseNumbers).not.toContain('001C');
    expect(capturedGame.progress.storyCampaign.awaitingDecision).toBe(false);

    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P0] hasFullUnlock checks all entitlement flags and handleRestorePremium syncs storyCampaign.fullUnlock & timers', async () => {
    expect(hasFullUnlock(null)).toBe(false);
    expect(hasFullUnlock({ premiumUnlocked: true })).toBe(true);
    expect(hasFullUnlock({ storyCampaign: { fullUnlock: true } })).toBe(true);
    expect(hasFullUnlock({ fullUnlock: true })).toBe(true);

    const renderer = await mountApp();
    const futureIso = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
    await act(async () => {
      capturedPersistence.updateProgress((prev) => ({
        nextUnlockAt: futureIso,
        storyCampaign: {
          ...prev.storyCampaign,
          nextStoryUnlockAt: futureIso,
          fullUnlock: false,
        },
      }));
    });

    mockRestorePurchases.mockResolvedValueOnce({
      entitlements: { active: { full_unlock: { isActive: true } } },
    });

    let restored;
    await act(async () => {
      restored = await capturedNav.handleRestorePremium();
    });
    expect(restored).toBe(true);
    expect(hasFullUnlock(capturedGame.progress)).toBe(true);
    expect(capturedGame.progress.premiumUnlocked).toBe(true);
    expect(capturedGame.progress.storyCampaign.fullUnlock).toBe(true);
    expect(capturedGame.progress.storyCampaign.nextStoryUnlockAt).toBeNull();
    expect(capturedGame.progress.nextUnlockAt).toBeNull();

    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P1] completeLogicPuzzle resolves omitted caseId via getCaseByNumber and uses playReveal instead of playVictory', async () => {
    const renderer = await mountApp();

    await act(async () => {
      capturedGame.completeLogicPuzzle({ caseNumber: '001A', mistakes: 1 });
    });

    expect(capturedGame.progress.storyCampaign.activeCaseNumber).toBe('001B');
    expect(capturedGame.progress.storyCampaign.completedCaseNumbers).toContain('001A');
    expect(mockAudio.playReveal).toHaveBeenCalledTimes(1);
    expect(mockAudio.playVictory).not.toHaveBeenCalled();

    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P1] clearUnderMapBlockedPairs and settleUnderMapDailyStir behave cleanly on GameContext', async () => {
    const renderer = await mountApp();

    // Seed fragments + 1 relation + blocked pair
    await act(async () => {
      capturedGame.ingestSceneFragments(
        [
          { label: 'Wax Seal', kind: FRAGMENT_KIND.SYMBOL },
          { label: 'Pier Four', kind: FRAGMENT_KIND.PLACE },
        ],
        [{ aLabel: 'Wax Seal', bLabel: 'Pier Four', revelation: 'The seal came from Pier Four.' }],
        { caseNumber: '001A', chapter: 1 },
      );
      capturedGame.updateUnderMapDescent('001A', {
        probesUsed: 1,
        probeBudget: 3,
        blockedPairs: ['frag_place_pier-four::frag_symbol_wax-seal'],
      });
      capturedGame.drawUnderMapDailyStir();
    });

    // Clear blocked pairs for 001A -> probes preserved, blockedPairs cleared
    await act(async () => {
      capturedGame.clearUnderMapBlockedPairs('001A');
    });
    expect(capturedGame.progress.storyCampaign.underMap.descents['001A'].blockedPairs).toEqual([]);
    expect(capturedGame.progress.storyCampaign.underMap.descents['001A'].probesUsed).toBe(1);

    // While remaining > 0, settleUnderMapDailyStir must return false
    let settledBeforeClean;
    await act(async () => {
      settledBeforeClean = capturedGame.settleUnderMapDailyStir();
    });
    expect(settledBeforeClean).toBe(false);

    // Connect the only relation -> remaining === 0
    const a = fragmentId(FRAGMENT_KIND.SYMBOL, 'Wax Seal');
    const b = fragmentId(FRAGMENT_KIND.PLACE, 'Pier Four');
    await act(async () => {
      capturedGame.connectUnderMap(a, b);
    });

    // Now settleUnderMapDailyStir settles today's stir (+1 probe & streak)
    const stirredId = capturedGame.progress.storyCampaign.underMap.dailyStir.fragmentId;
    let settledAfterClean;
    await act(async () => {
      settledAfterClean = capturedGame.settleUnderMapDailyStir(stirredId);
    });
    expect(settledAfterClean).toBe(true);
    expect(capturedGame.progress.storyCampaign.underMap.dailyStir.resolved).toBe(true);
    expect(capturedGame.progress.storyCampaign.underMap.pendingProbeBonus).toBe(1);

    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P1] markCampaignComplete records Chapter 12 final choice in choiceHistory', async () => {
    const renderer = await mountApp();

    await act(async () => {
      capturedPersistence.updateProgress((prev) => ({
        storyCampaign: {
          ...prev.storyCampaign,
          chapter: 12,
          subchapter: 3,
          activeCaseNumber: '012C',
          choiceHistory: [{ caseNumber: '001C', optionKey: 'A', optionTitle: 'Ch 1' }],
          preDecision: {
            caseNumber: '012C',
            optionKey: 'B',
            optionTitle: 'The city writes back',
            optionFocus: 'truth',
            timestamp: '2026-12-26T10:00:00.000Z',
          },
        },
      }));
    });

    await act(async () => {
      capturedGame.markCampaignComplete({ caseNumber: '012C', endingId: 'ending_clear' });
    });

    const sc = capturedGame.progress.storyCampaign;
    expect(sc.completed).toBe(true);
    expect(sc.endingId).toBe('ending_clear');
    expect(sc.choiceHistory).toHaveLength(2);
    expect(sc.choiceHistory[1]).toMatchObject({
      caseNumber: '012C',
      optionKey: 'B',
      optionTitle: 'The city writes back',
    });

    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P1] enterStoryCampaign({ reset: true }) resets reducer, awaits content+comic clear, preserves NG+ streaks on mid-run restart, and saves Ch 1 checkpoint', async () => {
    const renderer = await mountApp();

    await act(async () => {
      capturedPersistence.updateProgress((prev) => ({
        currentCaseId: 10,
        storyCampaign: {
          ...prev.storyCampaign,
          chapter: 4,
          subchapter: 1,
          activeCaseNumber: '004A',
          ngPlus: 2,
          completed: false,
          underMap: {
            ...prev.storyCampaign.underMap,
            dailyStreak: 5,
            bestDailyStreak: 9,
            bestFlawlessStreak: 4,
            foil: { belief: 'Carried rival creed', fromChapter: null, presence: 2, name: 'Vesper' },
          },
        },
      }));
      capturedGame.advanceToCase(10);
    });
    expect(capturedGame.activeCaseId).toBe(10);

    await act(async () => {
      await capturedGame.enterStoryCampaign({ reset: true });
    });

    expect(mockResetGeneratedContent).toHaveBeenCalledTimes(1);
    expect(mockClearComicPanelCache).toHaveBeenCalledTimes(1);
    expect(capturedGame.activeCaseId).toBe(1);
    expect(capturedGame.status).toBe(STATUS.IN_PROGRESS);
    expect(capturedGame.progress.storyCampaign.activeCaseNumber).toBe('001A');
    expect(capturedGame.progress.storyCampaign.ngPlus).toBe(2);
    expect(capturedGame.progress.storyCampaign.underMap.dailyStreak).toBe(5);
    expect(capturedGame.progress.storyCampaign.underMap.bestDailyStreak).toBe(9);
    expect(capturedGame.progress.storyCampaign.underMap.bestFlawlessStreak).toBe(4);
    expect(capturedGame.progress.storyCampaign.underMap.foil.name).toBe('Vesper');
    // Ch 1 checkpoint auto-saved!
    expect(capturedGame.progress.chapterCheckpoints.checkpoints.some((cp) => cp.chapter === 1)).toBe(true);

    // clearProgress also resets reducer back to Case 1 / IN_PROGRESS
    await act(async () => {
      capturedGame.advanceToCase(5);
    });
    expect(capturedGame.activeCaseId).toBe(5);
    await act(async () => {
      await capturedGame.clearProgress();
    });
    expect(capturedGame.activeCaseId).toBe(1);
    expect(capturedGame.status).toBe(STATUS.IN_PROGRESS);

    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P1] handleChapterSelect passes checkpoint choiceHistory to ensureStoryContent and bails if !ensured.ok', async () => {
    const renderer = await mountApp();

    const ch3History = [
      { caseNumber: '001C', optionKey: 'A' },
      { caseNumber: '002C', optionKey: 'B' },
    ];
    const ch3Checkpoint = {
      id: '3-1-AB',
      chapter: 3,
      subchapter: 1,
      pathKey: 'AB',
      savedAt: '2026-12-26T00:00:00.000Z',
      storyCampaignSnapshot: {
        chapter: 3,
        subchapter: 1,
        activeCaseNumber: '003A',
        currentPathKey: 'AB',
        choiceHistory: ch3History,
        branchingChoices: [{ caseNumber: '002C', firstChoice: '1A', secondChoice: '1A-2B', isComplete: true }],
      },
    };

    const ensureStoryContentMock = jest.fn(async () => ({ ok: false, reason: 'generation-failed' }));
    const startFromChapterMock = jest.fn(() => true);
    const localNav = { navigate: jest.fn(), replace: jest.fn(), reset: jest.fn() };
    let navActions;
    function NavHarness() {
      navActions = useNavigationActions(localNav, {
        ...capturedGame,
        progress: {
          ...capturedGame.progress,
          chapterCheckpoints: { unlocked: true, checkpoints: [ch3Checkpoint] },
        },
        ensureStoryContent: ensureStoryContentMock,
        startFromChapter: startFromChapterMock,
      }, mockAudio);
      return null;
    }

    let navRenderer;
    await act(async () => {
      navRenderer = TestRenderer.create(React.createElement(NavHarness));
    });

    // When ensureStoryContent fails, handleChapterSelect passes checkpoint choiceHistory, bails, and does NOT navigate
    let ok;
    await act(async () => {
      ok = await navActions.handleChapterSelect(3);
    });
    expect(ok).toBe(false);
    expect(ensureStoryContentMock).toHaveBeenCalledWith(
      '003A',
      'AB',
      ch3History,
      ch3Checkpoint.storyCampaignSnapshot.branchingChoices,
    );
    expect(startFromChapterMock).not.toHaveBeenCalled();
    expect(localNav.navigate).not.toHaveBeenCalled();

    // When ensureStoryContent succeeds, it starts from chapter and navigates to CaseFile
    ensureStoryContentMock.mockResolvedValueOnce({ ok: true });
    await act(async () => {
      ok = await navActions.handleChapterSelect(3);
    });
    expect(ok).toBe(true);
    expect(startFromChapterMock).toHaveBeenCalledWith(ch3Checkpoint);
    expect(localNav.navigate).toHaveBeenCalledWith('CaseFile', { caseNumber: '003A' });

    await act(async () => {
      navRenderer.unmount();
      renderer.unmount();
    });
  });

  test('[P1] GameDispatchContext remains stable across unrelated progress updates', async () => {
    const renderer = await mountApp();
    const initialDispatch = capturedDispatch;

    await act(async () => {
      capturedGame.updateSettings({ musicVolume: 0.3 });
    });
    await act(async () => {
      capturedGame.markCaseBriefingSeen(1);
    });
    await act(async () => {
      capturedGame.touchUnderMap();
    });

    // Dispatch context object reference should NOT churn on settings/briefing/touch updates
    expect(capturedDispatch).toBe(initialDispatch);

    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P2] llmTrace and log.info suppress console.log spam when __DEV__ is false and verboseMode is false', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const origDev = global.__DEV__;
    global.__DEV__ = false;
    setVerboseMode(false);

    llmTrace('TestScope', 'tid1', 'test.info', { big: 'json' }, 'info');
    llmTrace('TestScope', 'tid1', 'test.debug', { big: 'json' }, 'debug');
    log.info('TestScope', 'hello', { a: 1 });
    expect(logSpy).not.toHaveBeenCalled();

    // Warnings still log
    llmTrace('TestScope', 'tid1', 'test.warn', { code: 429 }, 'warn');
    expect(warnSpy).toHaveBeenCalledTimes(1);

    // Verbose mode enables console.log again
    setVerboseMode(true);
    llmTrace('TestScope', 'tid2', 'test.info', { ok: true }, 'info');
    expect(logSpy).toHaveBeenCalledTimes(1);

    setVerboseMode(false);
    global.__DEV__ = origDev;
    logSpy.mockRestore();
    warnSpy.mockRestore();
  });

  test('[P1] Freeform resolveUnderMapReading settles daily stir WITHOUT triggering subchapter prefetch', async () => {
    jest.useFakeTimers();
    mockIsConfigured.mockReturnValue(true);
    const renderer = await mountApp();

    await act(async () => {
      capturedGame.ingestSceneFragments(
        [
          { label: 'Rain Ledger', kind: FRAGMENT_KIND.SYMBOL },
          { label: 'Canal Lock', kind: FRAGMENT_KIND.PLACE },
        ],
        [{ aLabel: 'Rain Ledger', bLabel: 'Canal Lock', revelation: 'Same surveyor signed both.' }],
        { caseNumber: '001A', chapter: 1 },
      );
      capturedGame.drawUnderMapDailyStir();
    });

    const a = fragmentId(FRAGMENT_KIND.SYMBOL, 'Rain Ledger');
    const b = fragmentId(FRAGMENT_KIND.PLACE, 'Canal Lock');

    await act(async () => {
      capturedGame.resolveUnderMapReading(a, b, 'Same surveyor signed both.', { settlesDailyStir: true });
    });

    // Advance past UNDER_MAP_PREFETCH_DEBOUNCE_MS (1200ms)
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });

    expect(capturedGame.progress.storyCampaign.underMap.dailyStir.resolved).toBe(true);
    expect(mockGenerateSubchapter).not.toHaveBeenCalled();

    mockIsConfigured.mockReturnValue(false);
    await act(async () => {
      renderer.unmount();
    });
    jest.useRealTimers();
  });

  test('[P1] ensureSecondChoiceResponses deduplicates concurrent Layer-2 calls and forwards current underMap', async () => {
    mockIsConfigured.mockReturnValue(true);
    let resolvePayload;
    mockGenerateSecondChoiceResponses.mockImplementationOnce(() => new Promise((resolve) => {
      resolvePayload = resolve;
    }));

    const renderer = await mountApp();
    await act(async () => {
      capturedGame.ingestSceneFragments(
        [{ label: 'Crimson Wax', kind: FRAGMENT_KIND.SYMBOL }],
        [],
        { caseNumber: '001B', chapter: 1 },
      );
    });

    const lazyBn = {
      opening: { text: 'Rain over Marden.' },
      firstChoice: { options: [{ key: '1A', title: 'Check the seal', response: 'Red wax.' }] },
      secondChoices: [{
        afterChoice: '1A',
        options: [
          { key: '1A-2A', title: 'Open it', response: '' },
          { key: '1A-2B', title: 'Pocket it', response: '' },
          { key: '1A-2C', title: 'Burn it', response: '' },
        ],
      }],
    };

    let p1;
    let p2;
    let results;
    await act(async () => {
      p1 = capturedGame.ensureSecondChoiceResponses('001B', 'ROOT', '1A', lazyBn);
      p2 = capturedGame.ensureSecondChoiceResponses('001B', 'ROOT', '1A', lazyBn);
      expect(mockGenerateSecondChoiceResponses).toHaveBeenCalledTimes(1);
      expect(mockGenerateSecondChoiceResponses).toHaveBeenCalledWith(
        '1A',
        lazyBn,
        expect.objectContaining({
          requestContext: { caseNumber: '001B', pathKey: 'ROOT' },
          underMap: expect.objectContaining({
            fragments: expect.arrayContaining([
              expect.objectContaining({ label: 'Crimson Wax' }),
            ]),
          }),
        }),
      );
      resolvePayload({
        responses: {
          '1A-2A': { response: 'Opened cleanly.' },
          '1A-2B': { response: 'Tucked away.' },
          '1A-2C': { response: 'Ash on the desk.' },
        },
      });
      results = await Promise.all([p1, p2]);
    });

    const [r1, r2] = results;
    expect(r1).toBe(r2);
    expect(mockGenerateSecondChoiceResponses).toHaveBeenCalledTimes(1);

    mockIsConfigured.mockReturnValue(false);
    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P2] useGameLogic.resetGameState() never dispatches progress: undefined on no-arg call', async () => {
    const { useGameLogic } = require('../../hooks/useGameLogic');
    const { SEASON_ONE_CASES } = require('../../data/cases');
    const { createBlankProgress } = require('../../storage/progressStorage');

    const initialProgress = createBlankProgress();
    let logicApi = null;
    function LogicHarness() {
      logicApi = useGameLogic(SEASON_ONE_CASES, initialProgress, jest.fn());
      return null;
    }

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(LogicHarness));
    });
    await act(async () => {
      logicApi.resetGameState();
    });

    expect(logicApi.gameState.activeCaseId).toBe(1);
    expect(logicApi.gameState.status).toBe(STATUS.IN_PROGRESS);
    expect(logicApi.gameState.progress).toBeDefined();
    expect(logicApi.gameState.progress.storyCampaign.activeCaseNumber).toBe('001A');

    await act(async () => {
      renderer.unmount();
    });
  });

  test('[P1] StoryContext cancels tracked retry timers on unmount', async () => {
    jest.useFakeTimers();
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockIsConfigured.mockReturnValue(true);
    mockGenerateSubchapter.mockResolvedValue(null); // forces failure -> retry scheduled

    const renderer = await mountApp();

    await act(async () => {
      capturedPersistence.updateProgress((prev) => ({
        storyCampaign: {
          ...prev.storyCampaign,
          chapter: 1,
          subchapter: 3,
          activeCaseNumber: '001C',
          awaitingDecision: true,
          pendingDecisionCase: '001C',
          pendingDecisionOptions: { A: { title: 'Follow the seal' }, B: { title: 'Burn it' } },
        },
      }));
    });

    await act(async () => {
      capturedGame.selectStoryDecision('A');
      await Promise.resolve();
      await Promise.resolve();
    });

    // Wait for first attempt to fail and schedule retry timer
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const callsBeforeUnmount = mockGenerateSubchapter.mock.calls.length;

    // Unmount BEFORE retry timer fires -> retry MUST be cancelled!
    await act(async () => {
      renderer.unmount();
    });

    await act(async () => {
      jest.advanceTimersByTime(30000);
      await Promise.resolve();
    });

    expect(mockGenerateSubchapter.mock.calls.length).toBe(callsBeforeUnmount);

    mockIsConfigured.mockReturnValue(false);
    errSpy.mockRestore();
    warnSpy.mockRestore();
    jest.useRealTimers();
  });

  test('[Wave 2] saveBranchingChoice(isComplete: true) triggers early background prefetch for next subchapter even without explicit underMapSnapshot', async () => {
    const { clearGeneratedCache } = require('../../data/storyContent');
    clearGeneratedCache();
    mockIsConfigured.mockReturnValue(true);
    mockGenerateSubchapter.mockResolvedValue({
      caseNumber: '001B',
      pathKey: 'ROOT',
      title: 'The Ledger at Fulton',
      narrative: 'Ray walked to the archive.',
    });

    const renderer = await mountApp();

    await act(async () => {
      capturedGame.saveBranchingChoice('001A', '1A', '1A-2A', { isComplete: true });
      await new Promise((resolve) => setTimeout(resolve, 25));
    });

    expect(mockGenerateSubchapter).toHaveBeenCalledWith(
      1,
      2,
      'ROOT',
      expect.any(Array),
      expect.objectContaining({
        branchingChoices: expect.arrayContaining([
          expect.objectContaining({ caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A' }),
        ]),
      }),
    );

    mockIsConfigured.mockReturnValue(false);
    await act(async () => {
      renderer.unmount();
    });
    clearGeneratedCache();
  });
});
