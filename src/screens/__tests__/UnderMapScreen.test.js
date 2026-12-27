import React from 'react';
import { Modal, Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';

jest.mock('expo-image', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return {
    Image: (props) => ReactLib.createElement(RNView, { ...props, testID: props.testID || 'expo-image' }),
  };
});

jest.mock('expo-linear-gradient', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return {
    LinearGradient: (props) => ReactLib.createElement(RNView, { ...props, testID: props.testID || 'linear-gradient' }),
  };
});

jest.mock('react-native-svg', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  const makeStub = (name) => (props) => ReactLib.createElement(RNView, { ...props, testID: props.testID || `svg-${name}` });
  const Svg = makeStub('root');
  return {
    __esModule: true,
    default: Svg,
    Svg,
    Path: makeStub('path'),
    Line: makeStub('line'),
    Circle: makeStub('circle'),
    Rect: makeStub('rect'),
    Ellipse: makeStub('ellipse'),
    Defs: makeStub('defs'),
    LinearGradient: makeStub('gradient'),
    Stop: makeStub('stop'),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return function MockMaterialCommunityIcons({ name, color, size }) {
    return ReactLib.createElement(RNView, {
      testID: 'mci-icon',
      accessibilityLabel: `${name}:${color}:${size}`,
    });
  };
});

jest.mock('../../utils/haptics', () => ({
  triggerLight: jest.fn(),
  triggerMedium: jest.fn(),
  triggerHeavy: jest.fn(),
  triggerSuccess: jest.fn(),
  triggerWarning: jest.fn(),
  triggerSelection: jest.fn(),
}));

jest.mock('../../services/AnalyticsService', () => ({
  analytics: {
    logEvent: jest.fn(),
  },
}));

const mockAudio = {
  playSelect: jest.fn(),
  playSubmit: jest.fn(),
  playReveal: jest.fn(),
  playVictory: jest.fn(),
  playFailure: jest.fn(),
  playPageFlip: jest.fn(),
};
jest.mock('../../context/AudioContext', () => ({
  useAudio: () => mockAudio,
  useAudioOptional: () => mockAudio,
}));

let mockGame = null;
jest.mock('../../context/GameContext', () => ({
  useGame: () => mockGame,
  useGameStateOptional: () => mockGame,
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import UnderMapScreen from '../UnderMapScreen';
import {
  CELL,
  buildUnderMapPuzzle,
  serializePuzzleState,
} from '../../utils/underMapGrid';
import { normalizeUnderMap } from '../../data/underMap';

const FRAG_A = {
  id: 'frag_symbol_wax-seal',
  label: 'Wax Seal',
  kind: 'symbol',
  detail: 'Cold compass-and-eye seal pressed in red wax.',
  phrase: 'cold red wax',
  anomalous: true,
  seen: 1,
};

const FRAG_B = {
  id: 'frag_place_fulton-exchange',
  label: 'Fulton Exchange',
  kind: 'place',
  detail: 'Soaped windows past the canneries.',
  phrase: 'Fulton Exchange',
  anomalous: true,
  seen: 1,
};

const FRAG_C = {
  id: 'frag_person_margot',
  label: 'Margot Perrin',
  kind: 'person',
  detail: 'Unaged in the 1952 photograph.',
  phrase: 'Margot Perrin',
  anomalous: true,
  seen: 1,
};

const FRAG_D = {
  id: 'frag_phenomenon_wrong-rain',
  label: 'Wrong Rain',
  kind: 'phenomenon',
  detail: 'Rain drifting upward past the dock lights.',
  phrase: 'wrong rain',
  anomalous: true,
  seen: 1,
};

function makeGame(overrides = {}) {
  const storyOverrides = overrides.storyCampaign || {};
  const underMapOverrides = storyOverrides.underMap || {};
  const progressOverrides = overrides.progress || {};
  const settingsOverrides = progressOverrides.settings || {};
  const seenLessonsOverrides = progressOverrides.seenLessons || {};

  const progress = {
    ...progressOverrides,
    seenLessons: {
      whisper: true,
      sense: true,
      latent: true,
      incursion: true,
      dailyThread: true,
      underMapBriefing: true,
      ...seenLessonsOverrides,
    },
    settings: {
      reducedMotion: true,
      ...settingsOverrides,
    },
    storyCampaign: {
      chapter: 1,
      subchapter: 1,
      activeCaseNumber: '001A',
      currentPathKey: 'ROOT',
      underMap: {
        fragments: [FRAG_A, FRAG_B, FRAG_C, FRAG_D],
        relations: [
          {
            a: FRAG_A.id,
            b: FRAG_B.id,
            revelation: 'The seal came from Fulton Exchange.',
          },
          {
            a: FRAG_C.id,
            b: FRAG_D.id,
            revelation: 'Margot remembers the storm before it fell.',
          },
        ],
        connections: [],
        nodes: [],
        descents: {},
        ...underMapOverrides,
      },
      ...storyOverrides,
    },
  };

  return {
    progress,
    activeCase: { id: 1, caseNumber: '001A' },
    senseUnderMap: jest.fn(() => ({ valid: false })),
    resolveUnderMapReading: jest.fn(() => ({ correctReading: true, node: { revelation: 'Truth' } })),
    recordUnderMapRivalClaim: jest.fn(),
    recordUnderMapDescent: jest.fn(),
    updateUnderMapDescent: jest.fn(),
    touchUnderMap: jest.fn(),
    drawUnderMapDailyStir: jest.fn(),
    settleUnderMapDailyStir: jest.fn(() => true),
    prefetchAfterUnderMapReveal: jest.fn(),
    claimUnderMapByFoil: jest.fn(() => false),
    ensureStoryContent: jest.fn(async () => ({ ok: true })),
    completeLogicPuzzle: jest.fn(),
    markLessonSeen: jest.fn(),
    checkNightReaderAchievement: jest.fn(),
    ...overrides,
    progress,
  };
}

function getAllText(tree) {
  return tree.root.findAllByType(Text).map((node) => {
    const ch = node.props.children;
    if (Array.isArray(ch)) {
      return ch.filter((c) => c !== null && c !== undefined && c !== false).join('');
    }
    return ch == null ? '' : String(ch);
  });
}

function findButton(tree, label) {
  return tree.root.find(
    (node) =>
      node.props?.accessibilityRole === 'button' &&
      node.props?.accessibilityLabel === label &&
      typeof node.props?.onPress === 'function',
  );
}

function findCell(tree, r, c) {
  return tree.root.findByProps({ testID: `grid-cell-${r}-${c}` });
}

function tapPath(tree, path) {
  path.forEach((pt) => {
    act(() => {
      findCell(tree, pt.r, pt.c).props.onPress();
    });
  });
}

function mountUnderMap({ gameOverrides = {}, routeParams = {} } = {}) {
  mockGame = makeGame(gameOverrides);
  const navigation = {
    goBack: jest.fn(),
    replace: jest.fn(),
    reset: jest.fn(),
  };
  let tree;
  act(() => {
    tree = renderer.create(
      <UnderMapScreen
        navigation={navigation}
        route={{ params: { asPuzzle: true, caseNumber: '001A', ...routeParams } }}
      />,
    );
  });
  return { tree, navigation, game: mockGame };
}

describe('UnderMapScreen — Marden Ley-Line Cartography', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  test('renders blueprint grid, row/col coords, numbered 1/2 telegraph arrows, honest Rival badge, and 4 Clue Tools', () => {
    const { tree, game } = mountUnderMap();
    expect(game.touchUnderMap).toHaveBeenCalledTimes(1);

    const texts = getAllText(tree);
    expect(texts).toContain('The Under-Map');
    expect(texts).toContain('001·A');
    expect(texts).toContain('BRIDGE');
    expect(texts).toContain('CLEAR');
    expect(texts).toContain('FREEZE');
    expect(texts).toContain('PURGE');
    expect(texts).toContain('0/3');

    // Left-rail row numbers (1..5) and top column ticks (A..E) exist
    expect(texts).toContain('A');
    expect(texts).toContain('E');
    expect(texts).toContain('1');
    expect(texts).toContain('5');

    // Honest Rival badge never renders confusing "SURGE IN"
    expect(texts.some((t) => t.startsWith('SURGE IN'))).toBe(false);
    expect(texts.some((t) => /^(2\/LOCK · \d+ AWAY|ANCHOR IN RANGE)$/.test(t))).toBe(true);

    // Numbered crimson telegraph step 1 badge renders on the board
    expect(tree.root.findByProps({ testID: 'telegraph-step-1' })).toBeTruthy();

    // Chapter 1 renders a 5x5 blueprint grid (25 cells)
    expect(findCell(tree, 0, 0)).toBeTruthy();
    expect(findCell(tree, 4, 4)).toBeTruthy();
  });

  test('shows first-time 1-card Tactical Primer overlay and marks underMapBriefing seen on Start Mapping', () => {
    const { tree, game } = mountUnderMap({
      gameOverrides: {
        progress: { seenLessons: { underMapBriefing: false } },
      },
    });

    expect(tree.root.findByProps({ testID: 'undermap-primer-overlay' })).toBeTruthy();
    const texts = getAllText(tree);
    expect(texts).toContain('Trace Lines');
    expect(texts).toContain('Crimson Threat');
    expect(texts).toContain('Clue Tools');
    expect(texts).toContain('Start Mapping →');

    act(() => {
      tree.root.findByProps({ testID: 'undermap-primer-start' }).props.onPress();
    });

    expect(game.markLessonSeen).toHaveBeenCalledWith('underMapBriefing');
    expect(tree.root.findAllByProps({ testID: 'undermap-primer-overlay' })).toHaveLength(0);
  });

  test('opens compact Tactical Legend modal from header ? button with all symbols and 4 Clue Tools', () => {
    const { tree } = mountUnderMap();

    act(() => {
      tree.root.findByProps({ testID: 'undermap-legend-btn' }).props.onPress();
    });

    const texts = getAllText(tree);
    expect(texts).toContain('TACTICAL LEGEND');
    expect(texts).toContain('Crimson Breach');
    expect(texts).toContain('Numbered 1→2 Threat Arrows');
    expect(texts).toContain('Barricade');
    expect(texts).toContain('Signal Relay (+1 Clue Tool)');
    expect(texts).toContain('Bridge Overpass');
    expect(texts).toContain('BRIDGE');
    expect(texts).toContain('CLEAR');
    expect(texts).toContain('FREEZE');
    expect(texts).toContain('PURGE');

    act(() => {
      findButton(tree, 'Close tactical legend').props.onPress();
    });
    expect(getAllText(tree)).not.toContain('TACTICAL LEGEND');
  });

  test('activates FREEZE immediately with RIVAL FROZEN badge + feed flash, arms CLEAR, and flashes tap-routing hint on non-adjacent tap', () => {
    const { tree, game } = mountUnderMap();
    const expectedPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });

    const freezeBtn = tree.root.findByProps({ testID: 'tool-btn-freeze' });
    act(() => {
      freezeBtn.props.onPress();
    });
    const afterFreeze = getAllText(tree);
    expect(afterFreeze).toContain('RIVAL FROZEN');
    expect(afterFreeze.some((t) => t.includes('skip their next surge'))).toBe(true);

    const clearBtn = tree.root.findByProps({ testID: 'tool-btn-clear' });
    act(() => {
      clearBtn.props.onPress();
    });
    expect(getAllText(tree).some((t) => t.includes('CLEAR ARMED'))).toBe(true);
    // Disarm CLEAR by tapping it again
    act(() => {
      clearBtn.props.onPress();
    });

    // Start tap-routing from Pair A endpoint a, then tap a far non-adjacent open street
    const firstPair = expectedPuzzle.pairs[0];
    act(() => {
      findCell(tree, firstPair.a.r, firstPair.a.c).props.onPress();
    });
    let farOpen = null;
    for (let r = 0; r < expectedPuzzle.size && !farOpen; r += 1) {
      for (let c = 0; c < expectedPuzzle.size && !farOpen; c += 1) {
        const dist = Math.abs(r - firstPair.a.r) + Math.abs(c - firstPair.a.c);
        const isAnchor = expectedPuzzle.pairs.some(
          (p) => (p.a.r === r && p.a.c === c) || (p.b.r === r && p.b.c === c),
        );
        if (dist >= 2 && expectedPuzzle.cells[r][c] === CELL.OPEN && !isAnchor) {
          farOpen = { r, c };
        }
      }
    }
    expect(farOpen).toBeTruthy();
    act(() => {
      findCell(tree, farOpen.r, farOpen.c).props.onPress();
    });
    expect(getAllText(tree)).toContain('Tap an adjacent street or drag from the glowing tip.');
  });

  test('routing all pairs reveals truths, holds 650ms celebration beat before summary, sets Replay Grid a11yLabel, and continues story', async () => {
    const { tree, game, navigation } = mountUnderMap({
      gameOverrides: {
        progress: { settings: { reducedMotion: false } },
      },
    });
    const expectedPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });

    // Freeze first and prioritize any threatened pair so all 3 carved routes lock with Clean Mastery
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.onPress();
    });

    const firstPair = expectedPuzzle.pairs[0];
    act(() => {
      findCell(tree, firstPair.a.r, firstPair.a.c).props.onPressIn();
    });
    expect(getAllText(tree).some((t) => t.includes(firstPair.aLabel))).toBe(true);

    // Complete Pair 1 -> commits story truth with settlesDailyStir: false
    tapPath(tree, firstPair.solutionRoute);
    expect(game.resolveUnderMapReading).toHaveBeenCalledWith(
      firstPair.aId,
      firstPair.bId,
      null,
      { settlesDailyStir: false },
    );
    expect(getAllText(tree).some((t) => t.includes(firstPair.revelation))).toBe(true);

    // Tap Truth Strip to expand reader modal, then dismiss
    act(() => {
      findButton(tree, 'Read surfaced truth in full').props.onPress();
    });
    expect(getAllText(tree)).toContain('Back to Board');
    act(() => {
      findButton(tree, 'Back to board').props.onPress();
    });

    // Lock remaining pairs (lock whichever pair the breach threatens first!)
    const remaining = expectedPuzzle.pairs.slice(1);
    const threatId = expectedPuzzle.telegraph?.threatenedPairId;
    remaining.sort((x, y) => Number(y.pairId === threatId) - Number(x.pairId === threatId));
    remaining.forEach((p) => {
      tapPath(tree, p.solutionRoute);
    });

    // Immediately after final lock: celebration beat banner is visible BEFORE 650ms Summary opens
    expect(tree.root.findByProps({ testID: 'undermap-finish-banner' })).toBeTruthy();
    expect(getAllText(tree)).not.toContain('Continue Story →');

    // Advance 650ms for Descent Complete Summary modal
    act(() => {
      jest.advanceTimersByTime(650);
    });

    const summaryTexts = getAllText(tree);
    expect(summaryTexts).toContain('CLEAN MASTERY');
    expect(summaryTexts).toContain('Continue Story →');
    expect(summaryTexts).toContain('Replay Grid');
    expect(summaryTexts).toContain('Scroll for all truths');
    // Replay Grid accessibilityLabel matches 'Replay Grid' on mastery
    expect(findButton(tree, 'Replay Grid')).toBeTruthy();

    // Continue Story clears persisted board and transitions cleanly to CaseFile 001B
    await act(async () => {
      await findButton(tree, 'Continue Story').props.onPress();
    });
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('undermap_active_story_001A');
    expect(game.ensureStoryContent).toHaveBeenCalled();
    expect(game.recordUnderMapDescent).toHaveBeenCalledWith(
      expect.objectContaining({ caseNumber: '001A', hadMisstep: false, used: true }),
    );
    expect(game.completeLogicPuzzle).toHaveBeenCalledWith(
      expect.objectContaining({ caseNumber: '001A', mistakes: 0 }),
    );
    expect(navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '001B' });
  });

  test('RETRY uses smooth 2-tap CONFIRM? protection when >= 1 circuit is locked and stays 1-tap instant at 0 locked', () => {
    const { tree, game } = mountUnderMap();
    const expectedPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });

    // At 0 locked: 1-tap RETRY stays instant without showing CONFIRM?
    act(() => {
      tree.root.findByProps({ testID: 'header-retry-btn' }).props.onPress();
    });
    expect(getAllText(tree)).toContain('RETRY');
    expect(getAllText(tree)).not.toContain('CONFIRM?');

    // Lock first circuit -> 1st RETRY tap arms CONFIRM? without resetting progress
    const firstPair = expectedPuzzle.pairs[0];
    tapPath(tree, firstPair.solutionRoute);
    expect(getAllText(tree).some((t) => t.startsWith('1/'))).toBe(true);

    act(() => {
      findButton(tree, 'Retry board').props.onPress();
    });
    expect(getAllText(tree)).toContain('CONFIRM?');
    expect(getAllText(tree).some((t) => t.startsWith('1/'))).toBe(true);

    // 2nd tap confirms and resets cleanly to 0/3 without committing rival claims
    act(() => {
      findButton(tree, 'Confirm retry board').props.onPress();
    });
    expect(getAllText(tree).some((t) => t.startsWith('0/'))).toBe(true);
    expect(getAllText(tree)).toContain('RETRY');
    expect(game.recordUnderMapRivalClaim).not.toHaveBeenCalled();
  });

  test('Desk mode renders 6x6 Daily grid, Layer-3 Signal Relay badge + tap explanation, and 6x6 STD / 7x7 HARD toggle', () => {
    const { tree, game } = mountUnderMap({
      routeParams: { asPuzzle: false, caseNumber: '001A' },
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [FRAG_A, FRAG_B, FRAG_C, FRAG_D],
            relations: [
              { a: FRAG_A.id, b: FRAG_B.id, revelation: 'The seal came from Fulton Exchange.' },
            ],
            dailyStir: { dayKey: '2026-12-27', fragmentId: FRAG_A.id, resolved: false },
          },
        },
      },
    });

    // 6x6 grid exists (cell 5,5) with 4 pairs (A..D)
    expect(findCell(tree, 5, 5)).toBeTruthy();
    expect(getAllText(tree)).toContain('0/4');

    // Find the Signal Relay tile on the 6x6 board, verify Layer-3 badge & tap explanation
    const todayKey = new Date().toISOString().slice(0, 10);
    const dailyPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: todayKey,
      mode: 'daily',
      seedSalt: 0,
      dailyBonus: 0,
    });
    let relayPos = null;
    for (let r = 0; r < dailyPuzzle.size && !relayPos; r += 1) {
      for (let c = 0; c < dailyPuzzle.size && !relayPos; c += 1) {
        if (dailyPuzzle.cells[r][c] === CELL.RELAY) relayPos = { r, c };
      }
    }
    expect(relayPos).toBeTruthy();
    expect(tree.root.findByProps({ testID: `relay-badge-${relayPos.r}-${relayPos.c}` })).toBeTruthy();

    act(() => {
      findCell(tree, relayPos.r, relayPos.c).props.onPress();
    });
    expect(getAllText(tree)).toContain('⚡ SIGNAL RELAY · Route any line through this tile to recharge +1 Clue Tool.');

    // Toggle to 7x7 HARD -> renders 7x7 grid (cell 6,6) with 5 pairs (A..E)
    act(() => {
      tree.root.findByProps({ testID: 'difficulty-hard' }).props.onPress();
    });
    expect(findCell(tree, 6, 6)).toBeTruthy();
    expect(getAllText(tree)).toContain('0/5');
    expect(getAllText(tree)).toContain('E');
    expect(getAllText(tree)).toContain('7');

    // Toggle back to 6x6 STD and test NEW practice grid button
    act(() => {
      tree.root.findByProps({ testID: 'difficulty-standard' }).props.onPress();
    });
    expect(getAllText(tree)).toContain('0/4');

    const newBtn = findButton(tree, 'New practice grid');
    expect(newBtn).toBeTruthy();
    act(() => {
      newBtn.props.onPress();
    });
    expect(getAllText(tree)).toContain('PRACTICE GRID');
    expect(game.recordUnderMapRivalClaim).not.toHaveBeenCalled();
  });

  test('Daily/Practice Rival-Claimed summary shows SCARRED badge and Retry for Clean Mastery alongside New Practice Grid & Return to Desk', async () => {
    // Seed a saved in-progress Daily board where 1 pair is already claimed by rival and 1 pair remains open
    const dailyMap = normalizeUnderMap(makeGame({
      storyCampaign: {
        underMap: {
          fragments: [FRAG_A, FRAG_B, FRAG_C, FRAG_D],
          relations: [],
          pendingProbeBonus: 1,
          dailyStir: { dayKey: '2026-12-27', fragmentId: FRAG_A.id, resolved: false },
        },
      },
    }).progress.storyCampaign.underMap);
    const baseDaily = buildUnderMapPuzzle({
      map: dailyMap,
      chapter: 1,
      caseNumber: new Date().toISOString().slice(0, 10),
      mode: 'daily',
      seedSalt: 0,
      dailyBonus: 0,
    });
    const claimedPair = baseDaily.pairs[0];
    const finalPair = baseDaily.pairs[baseDaily.pairs.length - 1];
    const preLocked = {};
    baseDaily.pairs.slice(1, -1).forEach((p) => {
      preLocked[p.pairId] = p.solutionRoute;
    });
    const scarredMidState = {
      ...baseDaily,
      lockedPaths: preLocked,
      claimedByRival: { [claimedPair.pairId]: true },
      status: 'playing',
    };
    const serialized = serializePuzzleState(scarredMidState);
    await AsyncStorage.setItem('undermap_active_daily_001A', JSON.stringify(serialized));

    const { tree } = mountUnderMap({
      routeParams: { asPuzzle: false, caseNumber: '001A' },
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [FRAG_A, FRAG_B, FRAG_C, FRAG_D],
            relations: [],
            pendingProbeBonus: 1,
            dailyStir: { dayKey: '2026-12-27', fragmentId: FRAG_A.id, resolved: false },
          },
        },
      },
    });

    // Wait for AsyncStorage hydration effect
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Complete final remaining pair -> finishes board with 1 rival claim!
    tapPath(tree, finalPair.solutionRoute);
    act(() => {
      jest.advanceTimersByTime(200);
    });

    const texts = getAllText(tree);
    expect(texts).toContain('SCARRED · 1 LOST');
    expect(texts).not.toContain('RIVAL CONTAINED');
    expect(texts).toContain('DAILY DRIFT SETTLED · +1 BRIDGE BANKED');
    expect(findButton(tree, 'Retry for Clean Mastery')).toBeTruthy();
    expect(findButton(tree, 'Play another grid')).toBeTruthy();
    expect(findButton(tree, 'Return to Desk')).toBeTruthy();
  });

  test('persists active mid-board state across reloads and restores exact locked paths, crimson spread, and tools', async () => {
    const first = mountUnderMap();
    const expectedPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(first.game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });

    // Use FREEZE and lock Circuit 1 -> persisted under undermap_active_story_001A
    act(() => {
      first.tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.onPress();
    });
    tapPath(first.tree, expectedPuzzle.pairs[0].solutionRoute);
    expect(getAllText(first.tree)).toContain('1/3');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      'undermap_active_story_001A',
      expect.any(String),
    );

    // Unmount and remount cleanly (simulating reload after locking 1/3!)
    act(() => {
      first.tree.unmount();
    });

    const reloaded = mountUnderMap();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Restores exact 1/3 progress & surfaced truth instead of shrinking or resetting to 0/3
    const restoredTexts = getAllText(reloaded.tree);
    expect(restoredTexts).toContain('1/3');
    expect(restoredTexts.some((t) => t.includes(expectedPuzzle.pairs[0].revelation))).toBe(true);
  });
});
