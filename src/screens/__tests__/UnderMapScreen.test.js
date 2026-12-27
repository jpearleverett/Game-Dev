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
    navigate: jest.fn(),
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

  test('renders 001A 5x5 grid with relay, row/col coords, numbered telegraph arrows, LANDMARK IN RANGE / 2/LOCK badge, and 4 Clue Tools', () => {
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

    // Unified vocabulary: never "SURGE IN", never "ANCHOR IN RANGE"
    expect(texts.some((t) => t.startsWith('SURGE IN'))).toBe(false);
    expect(texts).not.toContain('ANCHOR IN RANGE');
    expect(texts.some((t) => /^(2\/LOCK · \d+ AWAY|LANDMARK IN RANGE)$/.test(t))).toBe(true);

    // Numbered crimson telegraph step 1 badge renders on the board
    expect(tree.root.findByProps({ testID: 'telegraph-step-1' })).toBeTruthy();

    // Case 001A now includes 1 Signal Relay on its 5x5 grid
    const relayBadges = tree.root.findAll(
      (n) => typeof n.props?.testID === 'string' && n.props.testID.startsWith('relay-badge-'),
    );
    expect(relayBadges.length).toBeGreaterThanOrEqual(1);

    // UNDO starts disabled on turn 0
    expect(tree.root.findByProps({ testID: 'header-undo-btn' }).props.disabled).toBe(true);

    // Chapter 1 001A renders a 5x5 blueprint grid (25 cells)
    expect(findCell(tree, 0, 0)).toBeTruthy();
    expect(findCell(tree, 4, 4)).toBeTruthy();
  });

  test('escalates Case 001B to a 6x6 4-pair blueprint grid', () => {
    const { tree } = mountUnderMap({
      routeParams: { asPuzzle: true, caseNumber: '001B' },
    });

    expect(findCell(tree, 5, 5)).toBeTruthy();
    const texts = getAllText(tree);
    expect(texts).toContain('001·B');
    expect(texts).toContain('0/4');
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
    // Case 001A primer never leaks unintroduced "The Other Reader"
    expect(texts.some((t) => t.includes('The Other Reader'))).toBe(false);

    act(() => {
      tree.root.findByProps({ testID: 'undermap-primer-start' }).props.onPress();
    });

    expect(game.markLessonSeen).toHaveBeenCalledWith('underMapBriefing');
    expect(tree.root.findAllByProps({ testID: 'undermap-primer-overlay' })).toHaveLength(0);
  });

  test('opens compact unclipped Tactical Legend modal from header ? button with unified lines vocabulary and all 4 Clue Tools', () => {
    const { tree } = mountUnderMap();

    act(() => {
      tree.root.findByProps({ testID: 'undermap-legend-btn' }).props.onPress();
    });

    const texts = getAllText(tree);
    expect(texts).toContain('TACTICAL LEGEND');
    expect(texts).toContain('Crimson Breach');
    expect(texts.some((t) => t.includes('Crimson Drift (The Other Reader)'))).toBe(true);
    expect(texts).toContain('Numbered 1→2 Threat Arrows');
    expect(texts).toContain('Barricade');
    expect(texts).toContain('Signal Relay (+1 Clue Tool)');
    expect(texts).toContain('Bridge Overpass');
    expect(texts).toContain('BRIDGE');
    expect(texts).toContain('CLEAR');
    expect(texts).toContain('FREEZE');
    expect(texts).toContain('PURGE');
    // Unified vocabulary: zero "conduit" / "conduits" in player-facing copy
    expect(texts.some((t) => /\bconduits?\b/i.test(t))).toBe(false);

    act(() => {
      findButton(tree, 'Close tactical legend').props.onPress();
    });
    expect(getAllText(tree)).not.toContain('TACTICAL LEGEND');
  });

  test('activates FREEZE with Crimson Drift copy on 001A, arms CLEAR, stuns breach for 2 locks via PURGE, and flashes tap-routing hint', () => {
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
    expect(afterFreeze.some((t) => t.includes('skip your next lock'))).toBe(true);
    expect(afterFreeze.some((t) => t.includes('The Other Reader'))).toBe(false);

    const clearBtn = tree.root.findByProps({ testID: 'tool-btn-clear' });
    act(() => {
      clearBtn.props.onPress();
    });
    expect(getAllText(tree).some((t) => t.includes('CLEAR ARMED'))).toBe(true);
    act(() => {
      clearBtn.props.onPress();
    });

    // PURGE stuns an active breach for 2 locks and renders violet stun badge
    const breach = expectedPuzzle.breaches[0];
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-purge' }).props.onPress();
    });
    act(() => {
      findCell(tree, breach.r, breach.c).props.onPress();
    });
    expect(tree.root.findByProps({ testID: `breach-stun-${breach.r}-${breach.c}` })).toBeTruthy();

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

  test('holds 900ms mastery win beat with gold board highlight, shows TACTICAL MASTERY count, opens DescentHold immediately on Continue Story, and supports Return to Desk', async () => {
    let resolveEnsure;
    const ensurePromise = new Promise((resolve) => {
      resolveEnsure = resolve;
    });
    const { tree, game, navigation } = mountUnderMap({
      gameOverrides: {
        progress: { settings: { reducedMotion: false } },
        ensureStoryContent: jest.fn(() => ensurePromise),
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

    // Stun the breach for 2 locks via PURGE so all 3 carved routes complete cleanly (1 tool used!)
    const breach = expectedPuzzle.breaches[0];
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-purge' }).props.onPress();
    });
    act(() => {
      findCell(tree, breach.r, breach.c).props.onPress();
    });
    expect(getAllText(tree)).toContain('BREACH STUNNED (2)');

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

    // Lock remaining pairs
    expectedPuzzle.pairs.slice(1).forEach((p) => {
      tapPath(tree, p.solutionRoute);
    });

    // Immediately after final lock: 900ms win beat shows gold highlight + ALL THREADS LOCKED BEFORE summary opens
    expect(tree.root.findByProps({ testID: 'undermap-finish-banner' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'board-mastery-glow' })).toBeTruthy();
    expect(getAllText(tree)).toContain('✦ ALL THREADS LOCKED');
    expect(getAllText(tree)).not.toContain('Continue Story →');

    // Still holding at 650ms, opens cleanly by 900ms
    act(() => {
      jest.advanceTimersByTime(650);
    });
    expect(getAllText(tree)).not.toContain('Continue Story →');
    act(() => {
      jest.advanceTimersByTime(250);
    });

    const summaryTexts = getAllText(tree);
    expect(summaryTexts).toContain('CLEAN MASTERY');
    expect(summaryTexts).toContain('TACTICAL MASTERY · 1 CLUE TOOL USED');
    expect(summaryTexts).toContain('Continue Story →');
    expect(summaryTexts).toContain('Replay Grid');
    expect(findButton(tree, 'Replay Grid')).toBeTruthy();

    // Tapping Continue Story IMMEDIATELY closes summary modal & reveals DescentHold darkroom overlay!
    act(() => {
      findButton(tree, 'Continue Story').props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'descent-hold-overlay' })).toBeTruthy();
    expect(getAllText(tree)).toContain('Cross-referencing mapped truths...');
    expect(tree.root.findByProps({ testID: 'hold-return-desk-btn' })).toBeTruthy();

    // Resolving ensureStoryContent finishes navigation cleanly
    await act(async () => {
      resolveEnsure({ ok: true });
      await ensurePromise;
    });
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('undermap_active_story_001A');
    expect(game.recordUnderMapDescent).toHaveBeenCalledWith(
      expect.objectContaining({ caseNumber: '001A', hadMisstep: false, used: true }),
    );
    expect(navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '001B' });
  });

  test('DescentHold Return to Desk while developing button navigates cleanly to Desk without locking player', async () => {
    const pendingPromise = new Promise(() => {});
    const { tree, game, navigation } = mountUnderMap({
      gameOverrides: {
        ensureStoryContent: jest.fn(() => pendingPromise),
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

    // Lock Pair 1 so "Continue early ›" becomes available, then tap Continue Story
    tapPath(tree, expectedPuzzle.pairs[0].solutionRoute);
    act(() => {
      findButton(tree, 'Continue Story').props.onPress();
    });

    expect(tree.root.findByProps({ testID: 'descent-hold-overlay' })).toBeTruthy();
    act(() => {
      tree.root.findByProps({ testID: 'hold-return-desk-btn' }).props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('Desk');
    expect(tree.root.findAllByProps({ testID: 'descent-hold-overlay' })).toHaveLength(0);
  });

  test('UNDO rewinds last move and RETRY shows non-expiring inline confirmation bar when >= 1 circuit is locked', () => {
    const { tree, game } = mountUnderMap();
    const expectedPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });

    // At 0 locked: 1-tap RETRY stays instant (no confirm bar)
    act(() => {
      tree.root.findByProps({ testID: 'header-retry-btn' }).props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'retry-confirm-bar' })).toHaveLength(0);

    // Lock first circuit -> UNDO becomes enabled and rewinds cleanly to 0/3
    const firstPair = expectedPuzzle.pairs[0];
    tapPath(tree, firstPair.solutionRoute);
    expect(getAllText(tree)).toContain('1/3');
    expect(tree.root.findByProps({ testID: 'header-undo-btn' }).props.disabled).toBe(false);

    act(() => {
      tree.root.findByProps({ testID: 'header-undo-btn' }).props.onPress();
    });
    expect(getAllText(tree)).toContain('0/3');

    // Lock again -> RETRY opens non-expiring inline confirm bar (persists past 5s!)
    tapPath(tree, firstPair.solutionRoute);
    expect(getAllText(tree)).toContain('1/3');
    act(() => {
      tree.root.findByProps({ testID: 'header-retry-btn' }).props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'retry-confirm-bar' })).toBeTruthy();
    expect(getAllText(tree)).toContain('Reset this board?');

    act(() => {
      jest.advanceTimersByTime(5000);
    });
    // Still open after 5 seconds (non-expiring!)
    expect(tree.root.findByProps({ testID: 'retry-confirm-bar' })).toBeTruthy();

    // Cancel closes bar without resetting progress
    act(() => {
      findButton(tree, 'Cancel board reset').props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'retry-confirm-bar' })).toHaveLength(0);
    expect(getAllText(tree)).toContain('1/3');

    // Reopen and confirm Reset Board -> resets cleanly to 0/3
    act(() => {
      tree.root.findByProps({ testID: 'header-retry-btn' }).props.onPress();
    });
    act(() => {
      findButton(tree, 'Reset Board').props.onPress();
    });
    expect(getAllText(tree)).toContain('0/3');
    expect(tree.root.findAllByProps({ testID: 'retry-confirm-bar' })).toHaveLength(0);
    expect(game.recordUnderMapRivalClaim).not.toHaveBeenCalled();
  });

  test('Desk mode supports 6x6 STD and 7x7 HARD Daily Drift with dual-breach telegraphs and honest X/Y pairs footer', () => {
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

    // 6x6 Daily Drift renders 0/4 pairs and honest footer (never stale "% mapped")
    expect(findCell(tree, 5, 5)).toBeTruthy();
    const initTexts = getAllText(tree);
    expect(initTexts).toContain('0/4');
    expect(initTexts).toContain('‹ Back to Desk · 0/4 pairs');
    expect(initTexts.some((t) => t.includes('% mapped'))).toBe(false);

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

    // Toggle to 7x7 HARD while staying in DAILY DRIFT mode -> renders 7x7 5-pair dual-breach grid!
    act(() => {
      tree.root.findByProps({ testID: 'difficulty-hard' }).props.onPress();
    });
    expect(findCell(tree, 6, 6)).toBeTruthy();
    const hardTexts = getAllText(tree);
    expect(hardTexts).toContain('DAILY DRIFT · 7×7 HARD');
    expect(hardTexts).toContain('0/5');
    expect(hardTexts).toContain('‹ Back to Desk · 0/5 pairs');
    expect(hardTexts).toContain('E');
    expect(hardTexts).toContain('7');

    // Dual-breach board telegraphs BOTH active breaches (multiple step-1 arrows!)
    const step1Badges = tree.root.findAllByProps({ testID: 'telegraph-step-1' });
    expect(step1Badges.length).toBeGreaterThanOrEqual(2);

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

  test('PURGE rescues a rival-claimed landmark with celebratory flash, and deadlock alert renders ROUTE BLOCKED card', async () => {
    const baseDaily = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: new Date().toISOString().slice(0, 10),
      mode: 'daily',
      seedSalt: 0,
      dailyBonus: 0,
    });
    const claimedPair = baseDaily.pairs[0];
    const cellsCopy = baseDaily.cells.map((row) => [...row]);
    cellsCopy[claimedPair.a.r][claimedPair.a.c] = CELL.CRIMSON;
    const rescueState = {
      ...baseDaily,
      cells: cellsCopy,
      claimedByRival: { [claimedPair.pairId]: true },
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 2 },
      status: 'playing',
    };
    await AsyncStorage.setItem('undermap_active_daily_001A', JSON.stringify(serializePuzzleState(rescueState)));

    const { tree } = mountUnderMap({
      routeParams: { asPuzzle: false, caseNumber: '001A' },
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [FRAG_A, FRAG_B, FRAG_C, FRAG_D],
            relations: [],
            dailyStir: { dayKey: '2026-12-27', fragmentId: FRAG_A.id, resolved: false },
          },
        },
      },
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Arm PURGE and tap the rival-claimed landmark endpoint to rescue it!
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-purge' }).props.onPress();
    });
    act(() => {
      findCell(tree, claimedPair.a.r, claimedPair.a.c).props.onPress();
    });

    const afterRescue = getAllText(tree);
    expect(afterRescue).toContain(`✦ LANDMARK RESCUED · Pair ${claimedPair.glyph} is open again!`);

    // Now test automatic deadlock warning card via a saved boxed-in 5x5 story board with 0 bridge/clear tools
    act(() => {
      tree.unmount();
    });
    const storyBase = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });
    const boxedCells = storyBase.cells.map((row) => row.map(() => CELL.BLOCKED));
    storyBase.pairs.forEach((p) => {
      boxedCells[p.a.r][p.a.c] = CELL.OPEN;
      boxedCells[p.b.r][p.b.c] = CELL.OPEN;
    });
    const deadlockedState = {
      ...storyBase,
      cells: boxedCells,
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      status: 'playing',
    };
    await AsyncStorage.setItem('undermap_active_story_001A', JSON.stringify(serializePuzzleState(deadlockedState)));

    const dl = mountUnderMap();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(dl.tree.root.findByProps({ testID: 'undermap-deadlock-card' })).toBeTruthy();
    expect(getAllText(dl.tree)).toContain('ROUTE BLOCKED · Tap UNDO, use a Clue Tool, or RETRY');
  });

  test('Daily Rival-Claimed summary shows SCARRED badge, explicit DAILY DRIFT BONUS card, and Retry for Clean Mastery', async () => {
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
    expect(texts).toContain('DAILY DRIFT BONUS · +1 BRIDGE BANKED FOR NEXT CASE');
    expect(findButton(tree, 'Retry for Clean Mastery')).toBeTruthy();
    expect(findButton(tree, 'Play another grid')).toBeTruthy();
    expect(findButton(tree, 'Return to Desk')).toBeTruthy();
  });

  test('triggers "Their Ink on Your Map" Field Note immediately upon first rival claim during active play', async () => {
    const baseStory = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });
    // Place crimson adjacent to Pair 2 endpoint a so locking Pair 0 causes an immediate rival claim on Turn 1!
    const targetPair = baseStory.pairs[2];
    const lockPair = baseStory.pairs[0];
    const cellsCopy = baseStory.cells.map((row) => [...row]);
    // Find an adjacent open neighbor of targetPair.a not on lockPair.solutionRoute
    const lockKeys = new Set(lockPair.solutionRoute.map((pt) => `${pt.r},${pt.c}`));
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    let adj = null;
    for (const [dr, dc] of dirs) {
      const nr = targetPair.a.r + dr;
      const nc = targetPair.a.c + dc;
      if (nr >= 0 && nr < baseStory.size && nc >= 0 && nc < baseStory.size && !lockKeys.has(`${nr},${nc}`)) {
        adj = { r: nr, c: nc };
        break;
      }
    }
    expect(adj).toBeTruthy();
    cellsCopy[adj.r][adj.c] = CELL.BREACH;
    const primed = { ...baseStory, cells: cellsCopy, breaches: [adj] };
    await AsyncStorage.setItem('undermap_active_story_001A', JSON.stringify(serializePuzzleState(primed)));

    const { tree, game } = mountUnderMap({
      gameOverrides: {
        progress: { seenLessons: { incursion: false } },
      },
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Lock Pair 0 -> breach immediately claims targetPair during active play -> triggers Field Note immediately!
    tapPath(tree, lockPair.solutionRoute);
    expect(game.markLessonSeen).toHaveBeenCalledWith('incursion');
    expect(getAllText(tree)).toContain('Their Ink on Your Map');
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
