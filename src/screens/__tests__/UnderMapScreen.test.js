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
    delete globalThis.__DEAD_LETTERS_CASE_PERKS__;
    delete globalThis.__DEAD_LETTERS_DAILY_DATES__;
    delete globalThis.__DEAD_LETTERS_DAILY_CONSUMED__;
    delete globalThis.__DEAD_LETTERS_STORY_TRUTHS__;
    delete globalThis.__DEAD_LETTERS_CASE_MASTERY__;
    await AsyncStorage.clear();
  });

  afterEach(() => {
    delete globalThis.__DEAD_LETTERS_CASE_PERKS__;
    delete globalThis.__DEAD_LETTERS_DAILY_DATES__;
    delete globalThis.__DEAD_LETTERS_DAILY_CONSUMED__;
    delete globalThis.__DEAD_LETTERS_STORY_TRUTHS__;
    delete globalThis.__DEAD_LETTERS_CASE_MASTERY__;
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  test('renders 001A 5x5 grid with entrance wrapper, relay, numeric 01..05 col headers, numbered telegraph arrows, 2/LOCK badge, and 4 Clue Tools', () => {
    const { tree, game } = mountUnderMap();
    expect(game.touchUnderMap).toHaveBeenCalledTimes(1);
    expect(tree.root.findByProps({ testID: 'undermap-entrance-wrap' })).toBeTruthy();

    const texts = getAllText(tree);
    expect(texts).toContain('The Under-Map');
    expect(texts).toContain('001·A');
    expect(texts).toContain('BRIDGE');
    expect(texts).toContain('CLEAR');
    expect(texts).toContain('FREEZE');
    expect(texts).toContain('PURGE');
    expect(texts).toContain('0/3');

    // Left-rail row numbers (1..5) and numeric top column headers (01..05, zero A-E collision!)
    expect(texts).toContain('01');
    expect(texts).toContain('05');
    expect(texts).toContain('1');
    expect(texts).toContain('5');
    expect(texts).not.toContain('E');

    // Unified vocabulary: Turn 0 ALWAYS explicitly shows 2/LOCK (even when a landmark is in range!)
    expect(texts.some((t) => t.startsWith('SURGE IN'))).toBe(false);
    expect(texts).not.toContain('ANCHOR IN RANGE');
    expect(texts.some((t) => /^2\/LOCK · (\d+ AWAY|IN RANGE)$/.test(t))).toBe(true);

    // Numbered crimson telegraph step 1 badge renders on the board
    expect(tree.root.findByProps({ testID: 'telegraph-step-1' })).toBeTruthy();

    // Case 001A includes 1 Signal Relay on its 5x5 grid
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

  test('escalates Case 001B to a 6x6 dual-breach 4-pair grid with 4/LOCK alert, split ★ GOLD & PAR 0/2 tooltips, and Part B chips', () => {
    const { tree } = mountUnderMap({
      routeParams: { asPuzzle: true, caseNumber: '001B' },
      gameOverrides: {
        storyCampaign: {
          branchingChoices: [{ caseNumber: '001B', firstChoice: '1A', secondChoice: '2A' }],
        },
      },
    });

    expect(findCell(tree, 5, 5)).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'board-cartography-underlay' })).toBeTruthy();
    const texts = getAllText(tree);
    expect(texts).toContain('001·B');
    expect(texts.some((t) => /^4\/LOCK · (IN RANGE|2 BREACHES)$/.test(t))).toBe(true);
    const goldPill = tree.root.findByProps({ testID: 'hud-gold-pill' });
    const parTracker = tree.root.findByProps({ testID: 'hud-par-tracker' });
    expect(goldPill).toBeTruthy();
    expect(parTracker).toBeTruthy();
    expect(texts).toContain('★ GOLD');
    expect(texts).toContain('TOOLS 0/2 PAR');
    // Tapping ★ GOLD shows Gold Mastery tooltip; tapping PAR 0/2 shows Under Par tooltip; grid tap auto-dismisses!
    act(() => {
      goldPill.props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'gold-par-tooltip' })).toBeTruthy();
    expect(getAllText(tree)).toContain('GOLD MASTERY: 0 Landmark Claims · 0 Undos');
    act(() => {
      parTracker.props.onPress();
    });
    expect(getAllText(tree)).toContain('UNDER PAR MEDAL: Clear using ≤ 2 tools');
    act(() => {
      findCell(tree, 0, 0).props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'gold-par-tooltip' })).toHaveLength(0);
    expect(texts).toContain('0/4');
    expect(texts).toContain('06');
    // Part B Choice 1A -> BREACH CUT + Choice 2A -> RELAY SURGE rendered cleanly!
    expect(tree.root.findByProps({ testID: 'story-edge-ribbon' })).toBeTruthy();
    expect(texts).toContain('BREACH CUT · -2 BARRICADES · +1 CLEAR');
    expect(texts).toContain('RELAY SURGE (+2 CHARGES)');
    // 001B dual-breach telegraphs BOTH breaches!
    const step1Badges = tree.root.findAllByProps({ testID: 'telegraph-step-1' });
    expect(step1Badges.length).toBeGreaterThanOrEqual(2);
  });

  test('wires OBSERVANT projected thaw arrows, compact +N PERKS strip, FULL DOSSIER · +1 BONUS RELAY, Daily Drift redemption, and dims consumed chip after Lock #1', () => {
    const todayKey = new Date().toISOString().slice(0, 10);
    globalThis.__DEAD_LETTERS_DAILY_DATES__ = [todayKey];
    globalThis.__DEAD_LETTERS_CASE_PERKS__ = {
      '001A': {
        firstApproach: 'observant',
        secondPrep: 'clear',
        deductionBonusTool: 'bridge',
        deductionSolved: true,
        allCluesFound: true,
      },
    };
    const extraFrag = { id: 'f_5', kind: 'symbol', label: 'Stamped wax ridge', discoveredInCases: ['001A'] };
    const { tree, game } = mountUnderMap({
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [
              { ...FRAG_A, discoveredInCases: ['001A'] },
              { ...FRAG_B, discoveredInCases: ['001A'] },
              { ...FRAG_C, discoveredInCases: ['001A'] },
              { ...FRAG_D, discoveredInCases: ['001A'] },
              extraFrag,
            ],
            relations: [
              { a: FRAG_A.id, b: FRAG_B.id, revelation: 'The seal came from Fulton Exchange.' },
              { a: FRAG_C.id, b: FRAG_D.id, revelation: 'Benny carried the inkless envelope up the stairs.' },
            ],
            pendingProbeBonus: 0, // Redeemed directly via undermap_daily_completed_dates_v1!
          },
        },
      },
    });
    const initTexts = getAllText(tree);
    expect(initTexts).toContain('BREACH DELAYED · 1 LOCK');
    // Translucent projected thaw arrows render while Turn-0 breach is frozen!
    const thawMarkers = tree.root.findAll(
      (n) => typeof n.props?.testID === 'string' && n.props.testID.startsWith('projected-thaw-step-'),
    );
    expect(thawMarkers.length).toBeGreaterThanOrEqual(1);

    // >2 perks collapse into 1 tidy row with +4 PERKS ▾ toggle!
    expect(tree.root.findByProps({ testID: 'story-edge-ribbon' })).toBeTruthy();
    expect(initTexts).toContain('OBSERVANT · BREACH DELAYED (1 LOCK)');
    expect(tree.root.findByProps({ testID: 'expand-perks-chip' })).toBeTruthy();
    act(() => {
      tree.root.findByProps({ testID: 'expand-perks-chip' }).props.onPress();
    });
    const expandedTexts = getAllText(tree);
    expect(expandedTexts).toContain('+1 CLEAR');
    expect(expandedTexts).toContain('DEDUCTION +1 BRIDGE');
    expect(tree.root.findByProps({ testID: 'full-dossier-bonus-chip' })).toBeTruthy();
    expect(expandedTexts).toContain('FULL DOSSIER · +1 BONUS RELAY');
    expect(tree.root.findByProps({ testID: 'daily-bonus-applied-chip' })).toBeTruthy();

    // Lock Pair 0 -> consumes the 1-lock Observant delay -> chip dims cleanly to BREACH DELAYED · USED AND persists story truth!
    const expectedPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 1,
      storyEdge: 'observant',
      storyPrep: 'clear',
      deductionBonusTool: 'bridge',
      allCluesFound: true,
    });
    tapPath(tree, expectedPuzzle.pairs[0].solutionRoute);
    const afterLockTexts = getAllText(tree);
    expect(afterLockTexts).toContain('BREACH DELAYED · USED');
    expect(afterLockTexts).not.toContain('OBSERVANT · BREACH DELAYED (1 LOCK)');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('dead_letters_story_truths_v1', expect.any(String));

    // Firing FREEZE on Turn 2 must NOT un-dim the already-consumed Turn-1 Observant chip!
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.onPress();
    });
    const afterFreezeTexts = getAllText(tree);
    expect(afterFreezeTexts).toContain('BREACH DELAYED · USED');
    expect(afterFreezeTexts).not.toContain('OBSERVANT · BREACH DELAYED (1 LOCK)');
  });

  test('passes pinnedClueLabels from dead_letters_case_perks_v1 so backfilled clues never inflate tool charges or grant false +1 CLUE RELAY', () => {
    globalThis.__DEAD_LETTERS_CASE_PERKS__ = {
      '001A': {
        pinnedClueLabels: [FRAG_A.label.toLowerCase(), FRAG_C.label.toLowerCase()],
      },
    };
    const extraFrag = { id: 'f_5', kind: 'phenomenon', label: 'A frost-bitten envelope seam', discoveredInCases: ['001A'] };
    const { tree } = mountUnderMap({
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [
              { ...FRAG_A, discoveredInCases: ['001A'] }, // symbol -> BRIDGE (pinned)
              { ...FRAG_B, discoveredInCases: ['001A'] }, // place -> CLEAR (backfilled only!)
              { ...FRAG_C, discoveredInCases: ['001A'] }, // person -> FREEZE (pinned)
              { ...FRAG_D, discoveredInCases: ['001A'] }, // phenomenon -> PURGE (backfilled only!)
              extraFrag, // phenomenon -> backfilled only!
            ],
            relations: [
              { a: FRAG_A.id, b: FRAG_B.id, revelation: 'The seal came from Fulton Exchange.' },
              { a: FRAG_C.id, b: FRAG_D.id, revelation: 'Benny carried the inkless envelope up the stairs.' },
            ],
          },
        },
      },
    });
    expect(tree.root.findByProps({ testID: 'tool-btn-bridge' }).props.disabled).toBe(false);
    expect(tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.disabled).toBe(false);
    expect(tree.root.findByProps({ testID: 'tool-btn-clear' }).props.disabled).toBe(true);
    expect(tree.root.findByProps({ testID: 'tool-btn-purge' }).props.disabled).toBe(true);
    expect(tree.root.findAllByProps({ testID: 'bonus-clue-relay-chip' })).toHaveLength(0);
  });

  test('shows first-time 1-card Tactical Primer overlay with explicit 2 tiles per lock Crimson Drift rule and Signal Relay row', () => {
    const { tree, game } = mountUnderMap({
      gameOverrides: {
        progress: { seenLessons: { underMapBriefing: false } },
      },
    });

    expect(tree.root.findByProps({ testID: 'undermap-primer-overlay' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'primer-gold-criteria' })).toBeTruthy();
    const texts = getAllText(tree);
    expect(texts).toContain('★ GOLD: 0 claims · 0 undos');
    expect(texts).toContain('✦ PAR: ≤ 1 tool');
    expect(texts).toContain('◆ PURIST: 0 tools');
    expect(texts).toContain('Crimson reaches a landmark = Claim · 1+ pair advances story');
    expect(texts).toContain('Trace Lines');
    expect(texts).toContain('Crimson Drift');
    expect(
      texts.some((t) => t.includes('Crimson Drift claims 2 tiles per lock along the red 1→2 arrows. Locking a line walls it off and makes arrows pivot immediately.')),
    ).toBe(true);
    expect(texts).toContain('Clue Tools');
    expect(texts).toContain('Signal Relay');
    expect(texts.some((t) => t.includes('Route any line through ⚡ to recharge +1 Clue Tool.'))).toBe(true);
    expect(texts).toContain('Start Mapping →');
    expect(texts.some((t) => t.includes('The Other Reader'))).toBe(false);

    act(() => {
      tree.root.findByProps({ testID: 'undermap-primer-start' }).props.onPress();
    });

    expect(game.markLessonSeen).toHaveBeenCalledWith('underMapBriefing');
    expect(tree.root.findAllByProps({ testID: 'undermap-primer-overlay' })).toHaveLength(0);
  });

  test('opens spacious 2-tab Tactical Legend modal (BOARD & RULES | TOOLS & MEDALS) with FREEZE/PURGE cooldowns and ★ Gold Mastery & Tool Caps', () => {
    const { tree } = mountUnderMap();

    act(() => {
      tree.root.findByProps({ testID: 'undermap-legend-btn' }).props.onPress();
    });

    const boardTexts = getAllText(tree);
    expect(boardTexts).toContain('TACTICAL LEGEND');
    const boardTab = tree.root.findByProps({ testID: 'legend-tab-board' });
    const toolsTab = tree.root.findByProps({ testID: 'legend-tab-tools' });
    expect(boardTab.props.accessibilityRole).toBe('button');
    expect(toolsTab.props.accessibilityRole).toBe('button');
    expect(boardTab.props.accessibilityState).toEqual({ selected: true });
    expect(toolsTab.props.accessibilityState).toEqual({ selected: false });
    expect(boardTexts).toContain('BOARD & RULES');
    expect(boardTexts).toContain('TOOLS & MEDALS');
    expect(boardTexts).toContain('Crimson Breach');
    expect(boardTexts.some((t) => t.includes('Crimson Drift (an unseen rival)'))).toBe(true);
    expect(boardTexts.some((t) => t.includes('The Other Reader'))).toBe(false);
    expect(boardTexts).toContain('Numbered 1→2 Threat Arrows');
    expect(
      boardTexts.some((t) => t.includes('Blocking a target makes Crimson pivot immediately. Watch the live amber preview while dragging.')),
    ).toBe(true);
    expect(tree.root.findByProps({ testID: 'legend-stunned-preview-row' })).toBeTruthy();
    expect(boardTexts).toContain('Stunned / Frozen Dashed (1) Preview');
    expect(tree.root.findByProps({ testID: 'legend-red-outline-row' })).toBeTruthy();
    expect(boardTexts).toContain('Red Square Outline');
    expect(boardTexts).toContain('Claimed on next lock if unblocked!');
    expect(tree.root.findByProps({ testID: 'legend-danger-halo-row' })).toBeTruthy();
    expect(boardTexts).toContain('Dashed Amber Ring');
    expect(boardTexts).toContain('Within 2 steps of Crimson. Defend soon!');
    expect(boardTexts).toContain('Barricade');
    expect(boardTexts).toContain('Signal Relay (+1 Clue Tool)');
    expect(
      boardTexts.some((t) => t.includes('Route through a Relay to recharge your lowest tool')),
    ).toBe(true);
    expect(boardTexts).toContain('Bridge Overpass');

    // Switch to spacious TOOLS & MEDALS tab!
    act(() => {
      tree.root.findByProps({ testID: 'legend-tab-tools' }).props.onPress();
    });
    const toolsTexts = getAllText(tree);
    expect(
      toolsTexts.some((t) => t.includes('1-lock cooldown, incl. Breach Delayed')),
    ).toBe(true);
    expect(
      toolsTexts.some((t) => t.includes('1-lock stun cooldown')),
    ).toBe(true);
    expect(tree.root.findByProps({ testID: 'legend-gold-caps-row' })).toBeTruthy();
    expect(toolsTexts).toContain('★ Gold Mastery & Tool Caps');
    expect(
      toolsTexts.some((t) => t.includes('0 Landmark Claims and 0 Undos') && t.includes('≤ Par tools') && t.includes('max 3 charges/tool')),
    ).toBe(true);
    expect(toolsTexts).toContain('BRIDGE');
    expect(toolsTexts).toContain('CLEAR');
    expect(toolsTexts).toContain('FREEZE');
    expect(toolsTexts).toContain('PURGE');
    expect([...boardTexts, ...toolsTexts].some((t) => /\bconduits?\b/i.test(t))).toBe(false);

    act(() => {
      findButton(tree, 'Close tactical legend').props.onPress();
    });
    expect(getAllText(tree)).not.toContain('TACTICAL LEGEND');
  });

  test('activates FREEZE with 700ms multi-ring impact burst, arms CLEAR, stuns breach via PURGE, and flashes tap-routing hint', () => {
    const { tree, game } = mountUnderMap({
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

    const freezeBtn = tree.root.findByProps({ testID: 'tool-btn-freeze' });
    act(() => {
      freezeBtn.props.onPress();
    });
    // 400ms frost-cyan full-board border shimmer + multi-ring radial burst stays visible at 350ms!
    expect(tree.root.findByProps({ testID: 'freeze-board-shimmer' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'tool-impact-ring' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'tool-impact-secondary' })).toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(350);
    });
    expect(tree.root.findByProps({ testID: 'tool-impact-ring' })).toBeTruthy();
    const afterFreeze = getAllText(tree);
    expect(afterFreeze).toContain('RIVAL FROZEN · 1 LOCK');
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

    // PURGE stuns an active breach for 1 lock and renders violet stun badge + multi-ring burst
    const breach = expectedPuzzle.breaches[0];
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-purge' }).props.onPress();
    });
    act(() => {
      findCell(tree, breach.r, breach.c).props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'tool-impact-ring' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'tool-impact-secondary' })).toBeTruthy();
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

  test('holds 900ms mastery win beat with gold board highlight, shows TACTICAL MASTERY count, opens DescentHold immediately on Continue Story', async () => {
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

    // Stun the breach for 1 lock via PURGE, then lock threatened pair first so all 3 lock cleanly!
    const breach = expectedPuzzle.breaches[0];
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-purge' }).props.onPress();
    });
    act(() => {
      findCell(tree, breach.r, breach.c).props.onPress();
    });
    expect(getAllText(tree)).toContain('BREACH STUNNED (1)');

    // Lock Pair 0 first (breach stunned on Turn 1 -> skips surge), then lock threatened remaining pair next
    const firstPair = expectedPuzzle.pairs[0];
    act(() => {
      findCell(tree, firstPair.a.r, firstPair.a.c).props.onPressIn();
    });
    expect(getAllText(tree).some((t) => t.includes(firstPair.aLabel))).toBe(true);

    tapPath(tree, firstPair.solutionRoute);
    expect(game.resolveUnderMapReading).toHaveBeenCalledWith(
      firstPair.aId,
      firstPair.bId,
      null,
      { settlesDailyStir: false },
    );
    expect(getAllText(tree).some((t) => t.includes(firstPair.revelation))).toBe(true);

    // Freeze before Turn 2 lock so Turn 2 and Turn 3 both resolve cleanly with Clean Mastery (2 tools, 0 undos!)
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.onPress();
    });
    expectedPuzzle.pairs.slice(1).forEach((p) => {
      tapPath(tree, p.solutionRoute);
    });

    // Immediately after final lock: 320ms circuit-lock gold burst + 900ms mastery win beat
    const lastPairId = expectedPuzzle.pairs[expectedPuzzle.pairs.length - 1].pairId;
    expect(tree.root.findByProps({ testID: `lock-pulse-${lastPairId}-a` })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'board-victory-banner' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'board-mastery-glow' })).toBeTruthy();
    expect(getAllText(tree)).toContain('✦ ALL THREADS SEALED');
    expect(getAllText(tree)).not.toContain('Continue Story →');

    // Still holding at 1100ms (motion clips capture solved glowing board!), opens cleanly at 1400ms
    act(() => {
      jest.advanceTimersByTime(1100);
    });
    expect(getAllText(tree)).not.toContain('Continue Story →');
    act(() => {
      jest.advanceTimersByTime(300);
    });

    // 2-tool 0-claim 0-undo run awards ★ GOLD MASTERY with split ★ GOLD & TOOLS 2/1 PAR pills and strict pairId binding!
    const summaryTexts = getAllText(tree);
    expect(summaryTexts).toContain('★ GOLD');
    expect(summaryTexts).toContain('TOOLS 2/1 PAR');
    expect(summaryTexts).toContain('★ GOLD MASTERY');
    expect(summaryTexts).toContain('0 LANDMARK CLAIMS · 0 UNDOS · 2 TOOLS');
    expect(tree.root.findByProps({ testID: 'descent-summary-card' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'summary-truth-pair-A' })).toBeTruthy();
    expect(summaryTexts.some((t) => t.includes('✦ ✦'))).toBe(false);
    expect(summaryTexts).toContain('↓ Scroll for all truths');
    expect(summaryTexts).toContain('Continue Story →');
    expect(summaryTexts).toContain('Replay Grid');
    expect(findButton(tree, 'Replay Grid')).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'summary-story-bridge' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'summary-return-desk-btn' })).toBeTruthy();

    // Auto-hide "↓ Scroll for all truths" once scrolled to bottom!
    const truthScroll = tree.root.findByProps({ testID: 'summary-truth-scroll' });
    act(() => {
      truthScroll.props.onLayout({ nativeEvent: { layout: { height: 240 } } });
      truthScroll.props.onContentSizeChange(340, 420);
    });
    expect(tree.root.findAllByProps({ testID: 'summary-scroll-hint' }).length).toBeGreaterThan(0);
    act(() => {
      truthScroll.props.onScroll({
        nativeEvent: {
          contentOffset: { y: 175 },
          layoutMeasurement: { height: 240 },
          contentSize: { height: 420 },
        },
      });
    });
    expect(tree.root.findAllByProps({ testID: 'summary-scroll-hint' })).toHaveLength(0);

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
      expect.objectContaining({ caseNumber: '001A', goldMastery: true, hadMisstep: false, used: true }),
    );
    expect(navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '001B' });
  });

  test('shows "Skip remaining ›" with inline confirmation strip once >= 1 pair is locked, and DescentHold Return to Desk navigates cleanly', async () => {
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

    // At 0 locked: Skip remaining stays hidden
    expect(getAllText(tree)).not.toContain('Skip remaining ›');

    // Freeze + lock Pair 0 (1/3 locked) -> live HUD shows ★ GOLD · PAR 1/1 AND "Skip remaining ›" appears!
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.onPress();
    });
    tapPath(tree, expectedPuzzle.pairs[0].solutionRoute);
    const midTexts = getAllText(tree);
    expect(midTexts).toContain('★ GOLD');
    expect(midTexts).toContain('TOOLS 1/1 PAR');
    expect(midTexts).toContain('Skip remaining ›');

    // Tapping Skip remaining opens inline confirmation strip first (Cancel keeps playing!)
    act(() => {
      tree.root.findByProps({ testID: 'skip-remaining-btn' }).props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'skip-confirm-bar' })).toBeTruthy();
    expect(getAllText(tree)).toContain("Skip remaining pairs? Unlinked pairs won't surface truths or Gold Mastery.");
    act(() => {
      findButton(tree, 'Cancel skip remaining').props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'skip-confirm-bar' })).toHaveLength(0);

    // Re-open and confirm Skip Now -> DescentHold opens!
    act(() => {
      tree.root.findByProps({ testID: 'skip-remaining-btn' }).props.onPress();
    });
    act(() => {
      tree.root.findByProps({ testID: 'confirm-skip-remaining-btn' }).props.onPress();
    });

    expect(tree.root.findByProps({ testID: 'descent-hold-overlay' })).toBeTruthy();
    act(() => {
      tree.root.findByProps({ testID: 'hold-return-desk-btn' }).props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('Desk');
    expect(tree.root.findAllByProps({ testID: 'descent-hold-overlay' })).toHaveLength(0);
  });

  test('awards ★ GOLD MASTERY + NO-TOOL PURIST bonus on 0-tool 0-undo run and persists GOLD, PURIST & streak counters', async () => {
    const storyBase = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });
    const preLocked = {
      [storyBase.pairs[0].pairId]: storyBase.pairs[0].solutionRoute,
      [storyBase.pairs[1].pairId]: storyBase.pairs[1].solutionRoute,
    };
    const finalPair = storyBase.pairs[2];
    const cellsCopy = storyBase.cells.map((row) => [...row]);
    const finalKeys = new Set(finalPair.solutionRoute.map((pt) => `${pt.r},${pt.c}`));
    let crimsonSpot = null;
    for (let r = 0; r < storyBase.size && !crimsonSpot; r += 1) {
      for (let c = 0; c < storyBase.size && !crimsonSpot; c += 1) {
        const d = Math.abs(r - finalPair.a.r) + Math.abs(c - finalPair.a.c);
        const isAnchor = storyBase.pairs.some(
          (p) => (p.a.r === r && p.a.c === c) || (p.b.r === r && p.b.c === c),
        );
        if (d === 1 && !finalKeys.has(`${r},${c}`) && !isAnchor && cellsCopy[r][c] === CELL.OPEN) {
          crimsonSpot = { r, c };
        }
      }
    }
    if (crimsonSpot) {
      cellsCopy[crimsonSpot.r][crimsonSpot.c] = CELL.CRIMSON;
    }
    const flawlessReady = {
      ...storyBase,
      cells: cellsCopy,
      lockedPaths: preLocked,
      toolsUsed: 0,
      undosUsed: 0,
      status: 'playing',
    };
    await AsyncStorage.setItem('undermap_active_story_001A', JSON.stringify(serializePuzzleState(flawlessReady)));

    const { tree } = mountUnderMap();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Lock final pair cleanly with 0 tools & 0 undos -> 260ms reducedMotion beat opens Summary!
    tapPath(tree, finalPair.solutionRoute);
    act(() => {
      jest.advanceTimersByTime(260);
    });

    const summaryTexts = getAllText(tree);
    expect(summaryTexts).toContain('★ GOLD MASTERY');
    expect(summaryTexts).toContain('0 LANDMARK CLAIMS · 0 UNDOS · 0 TOOLS');
    expect(tree.root.findByProps({ testID: 'purist-bonus-pill' })).toBeTruthy();
    expect(summaryTexts).toContain('NO-TOOL PURIST · 0 CLUE TOOLS USED');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('undermap_pure_mastery_count_v1', '1');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('undermap_flawless_mastery_count_v1', '1');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('undermap_best_streak_v1', expect.any(String));
  });

  test('UNDO rewinds last move, RETRY shows non-expiring confirm bar and preserves canonical story pairs', () => {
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

    // Lock first circuit -> first UNDO while Gold is live opens calm inline guard bar!
    const firstPair = expectedPuzzle.pairs[0];
    tapPath(tree, firstPair.solutionRoute);
    expect(getAllText(tree)).toContain('1/3');
    expect(tree.root.findByProps({ testID: 'header-undo-btn' }).props.disabled).toBe(false);

    act(() => {
      tree.root.findByProps({ testID: 'header-undo-btn' }).props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'undo-gold-confirm' })).toBeTruthy();
    expect(getAllText(tree)).toContain('Undo forfeits ★ Gold Mastery for this board. Undo anyway?');

    // Keep Gold keeps Gold & 1/3 intact
    act(() => {
      findButton(tree, 'Keep Gold').props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'undo-gold-confirm' })).toHaveLength(0);
    expect(getAllText(tree)).toContain('1/3');

    // Reopen and confirm Undo Move -> rewinds cleanly to 0/3 (subsequent Undos stay 1-tap instant!)
    act(() => {
      tree.root.findByProps({ testID: 'header-undo-btn' }).props.onPress();
    });
    act(() => {
      findButton(tree, 'Confirm undo move').props.onPress();
    });
    expect(getAllText(tree)).toContain('0/3');

    // Lock again -> subsequent UNDO is 1-tap instant because Gold was already ended by Undo #1!
    tapPath(tree, firstPair.solutionRoute);
    expect(getAllText(tree)).toContain('1/3');
    act(() => {
      tree.root.findByProps({ testID: 'header-undo-btn' }).props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'undo-gold-confirm' })).toHaveLength(0);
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
    expect(tree.root.findByProps({ testID: 'retry-confirm-bar' })).toBeTruthy();

    // Cancel closes bar without resetting progress
    act(() => {
      findButton(tree, 'Cancel board reset').props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'retry-confirm-bar' })).toHaveLength(0);
    expect(getAllText(tree)).toContain('1/3');

    // Reopen and confirm Reset Board -> resets cleanly to 0/3 preserving exact canonical Pair 0 label!
    act(() => {
      tree.root.findByProps({ testID: 'header-retry-btn' }).props.onPress();
    });
    act(() => {
      findButton(tree, 'Reset Board').props.onPress();
    });
    expect(getAllText(tree)).toContain('0/3');
    expect(tree.root.findAllByProps({ testID: 'retry-confirm-bar' })).toHaveLength(0);
    act(() => {
      findCell(tree, firstPair.a.r, firstPair.a.c).props.onPressIn();
    });
    expect(getAllText(tree).some((t) => t.includes(firstPair.aLabel))).toBe(true);
    // Tapping bottom landmark card expands full landmark lore modal!
    act(() => {
      tree.root.findByProps({ testID: 'inspected-anchor-card' }).props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'expanded-anchor-modal' })).toBeTruthy();
    expect(game.recordUnderMapRivalClaim).not.toHaveBeenCalled();
  });

  test('live threat preview lists ALL multi-breach threatened pairs on tap-to-route and drag-to-route', async () => {
    const baseStory = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });
    const draftPair = baseStory.pairs[0];
    const targetB = baseStory.pairs[1];
    const targetC = baseStory.pairs[2];
    const cellsCopy = baseStory.cells.map((row) => [...row]);
    // Clear existing breaches and place 2 distinct breaches adjacent to Pair B and Pair C!
    for (let r = 0; r < baseStory.size; r += 1) {
      for (let c = 0; c < baseStory.size; c += 1) {
        if (cellsCopy[r][c] === CELL.BREACH) cellsCopy[r][c] = CELL.OPEN;
      }
    }
    const lockKeys = new Set(draftPair.solutionRoute.map((pt) => `${pt.r},${pt.c}`));
    const anchorKeys = new Set();
    baseStory.pairs.forEach((p) => {
      anchorKeys.add(`${p.a.r},${p.a.c}`);
      anchorKeys.add(`${p.b.r},${p.b.c}`);
    });
    const findAdj = (pt, excludeKey) => {
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of dirs) {
        const nr = pt.r + dr;
        const nc = pt.c + dc;
        const k = `${nr},${nc}`;
        if (
          nr >= 0 && nr < baseStory.size && nc >= 0 && nc < baseStory.size
          && !lockKeys.has(k) && !anchorKeys.has(k) && k !== excludeKey
        ) {
          return { r: nr, c: nc };
        }
      }
      return null;
    };
    const b1 = findAdj(targetB.a, null) || findAdj(targetB.b, null);
    const b2 = findAdj(targetC.a, b1 ? `${b1.r},${b1.c}` : null) || findAdj(targetC.b, b1 ? `${b1.r},${b1.c}` : null);
    expect(b1).toBeTruthy();
    expect(b2).toBeTruthy();
    cellsCopy[b1.r][b1.c] = CELL.BREACH;
    cellsCopy[b2.r][b2.c] = CELL.BREACH;
    const primed = { ...baseStory, cells: cellsCopy, breaches: [b1, b2] };
    await AsyncStorage.setItem('undermap_active_story_001A', JSON.stringify(serializePuzzleState(primed)));

    const { tree } = mountUnderMap();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Tap first 2 cells of draftPair.solutionRoute -> warns about BOTH Pair B & Pair C!
    act(() => {
      findCell(tree, draftPair.solutionRoute[0].r, draftPair.solutionRoute[0].c).props.onPress();
    });
    act(() => {
      findCell(tree, draftPair.solutionRoute[1].r, draftPair.solutionRoute[1].c).props.onPress();
    });

    expect(tree.root.findByProps({ testID: 'undermap-preview-warning' })).toBeTruthy();
    expect(getAllText(tree)).toContain(
      `IF LOCKED HERE · Crimson claims Pair ${targetB.glyph} & Pair ${targetC.glyph}!`,
    );
  });

  test('Desk mode supports 6x6 STD and 7x7 HARD Daily Drift with dual-breach telegraphs, honest X/Y pairs footer, and 7x7 HARD mastery badge', async () => {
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

    // Tapping an unclaimed Signal Relay previews the exact tool it will recharge next via getNextRelayToolId!
    act(() => {
      findCell(tree, relayPos.r, relayPos.c).props.onPress();
    });
    expect(
      getAllText(tree).some((t) => /^✦ SIGNAL RELAY · Route any line through this tile to recharge \+1 (BRIDGE|CLEAR|FREEZE|PURGE)\.$/.test(t)),
    ).toBe(true);

    // Toggle to 7x7 HARD while staying in DAILY DRIFT mode -> renders 7x7 5-pair dual-breach grid!
    act(() => {
      tree.root.findByProps({ testID: 'difficulty-hard' }).props.onPress();
    });
    expect(findCell(tree, 6, 6)).toBeTruthy();
    const hardTexts = getAllText(tree);
    expect(hardTexts).toContain('DAILY DRIFT · 7×7 HARD');
    expect(hardTexts).toContain('0/5');
    expect(hardTexts).toContain('‹ Back to Desk · 0/5 pairs');
    expect(hardTexts).toContain('07');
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

  test('PURGE rescues a rival-claimed landmark without duplicate headline, and deadlock alert renders ROUTE BLOCKED card', async () => {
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

    // Arm PURGE and pressIn + tap the rival-claimed landmark endpoint -> LANDMARK RESCUED stays visible (zero fall-through!)
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-purge' }).props.onPress();
    });
    act(() => {
      const cell = findCell(tree, claimedPair.a.r, claimedPair.a.c);
      cell.props.onPressIn();
      cell.props.onPress();
    });

    const afterRescue = getAllText(tree);
    expect(afterRescue).toContain(`✦ LANDMARK RESCUED · PAIR ${claimedPair.glyph} BACK IN PLAY`);
    expect(afterRescue).toContain(`Pair ${claimedPair.glyph} is open again! Link it before Crimson returns.`);

    // Automatic deadlock warning card renders ROUTE BLOCKED with 44px UNDO/RETRY row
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
    expect(
      getAllText(dl.tree).some((t) => /^PAIR [A-E]( & [A-E])* CUT OFF · (Tap UNDO, use (BRIDGE|CLEAR|PURGE)(\/(BRIDGE|CLEAR|PURGE))*, or RETRY|No tool can break through\. Tap UNDO or RETRY)$/.test(t)),
    ).toBe(true);
    const deadlockHalos = dl.tree.root.findAll(
      (n) => typeof n.props?.testID === 'string' && n.props.testID.startsWith('deadlock-anchor-halo-'),
    );
    expect(deadlockHalos.length).toBeGreaterThanOrEqual(1);
  });

  test('Last-Chance PURGE rescue window updates HUD badge to LAST CHANCE · PURGE RESCUE and Finish Scarred opens SCARRED CLEAR summary', async () => {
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
      tools: { ...baseDaily.tools, purge: 1 },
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

    // Daily Drift displays rotating TODAY'S DRIFT modifier ribbon!
    expect(tree.root.findByProps({ testID: 'daily-modifier-ribbon' })).toBeTruthy();

    // Locking final unclaimed pair while PURGE > 0 opens LAST CHANCE rescue window AND hides Skip remaining ›!
    tapPath(tree, finalPair.solutionRoute);
    expect(tree.root.findByProps({ testID: 'undermap-rescue-window' })).toBeTruthy();
    const rescueTexts = getAllText(tree);
    expect(rescueTexts).toContain('LAST CHANCE · PURGE RESCUE');
    expect(rescueTexts).toContain('LAST CHANCE · Tap PURGE to rescue a red ✕ landmark, or Finish Scarred');
    expect(rescueTexts).not.toContain('Skip remaining ›');

    // Tapping Finish Scarred shows CASE SEALED · SCARRED beat before opening Summary after 260ms (reducedMotion)!
    act(() => {
      tree.root.findByProps({ testID: 'finish-scarred-btn' }).props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'board-victory-banner' })).toBeTruthy();
    expect(getAllText(tree)).toContain('CASE SEALED · SCARRED');
    act(() => {
      jest.advanceTimersByTime(260);
    });

    const texts = getAllText(tree);
    expect(texts).toContain('SCARRED CLEAR');
    expect(texts).toContain('SCARRED · 1 LOST');
    expect(texts).not.toContain('RIVAL CONTAINED');
    expect(texts.some((t) => t.includes('The Other Reader'))).toBe(false);
    expect(texts).toContain('+1 BRIDGE BANKED FOR NEXT CASE');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('undermap_daily_completed_dates_v1', expect.any(String));
    expect(findButton(tree, 'Retry for Clean Mastery')).toBeTruthy();
    expect(findButton(tree, 'Play another grid')).toBeTruthy();
    expect(findButton(tree, 'Return to Desk')).toBeTruthy();
  });

  test('delays "Their Ink on Your Map" Field Note by 1000ms crimson-claim settle beat and shows PURGE rescue guidance', async () => {
    const baseStory = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });
    const targetPair = baseStory.pairs[2];
    const lockPair = baseStory.pairs[0];
    const cellsCopy = baseStory.cells.map((row) => [...row]);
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
        progress: {
          seenLessons: { incursion: false },
          settings: { reducedMotion: false },
        },
      },
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Lock Pair 0 -> breach claims targetPair -> fires Crimson Surge FX & holds 650ms fracture beat before Field Note opens!
    tapPath(tree, lockPair.solutionRoute);
    expect(tree.root.findByProps({ testID: 'crimson-surge-fx' })).toBeTruthy();
    expect(game.markLessonSeen).not.toHaveBeenCalledWith('incursion');

    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(game.markLessonSeen).not.toHaveBeenCalledWith('incursion');

    act(() => {
      jest.advanceTimersByTime(50);
    });
    expect(game.markLessonSeen).toHaveBeenCalledWith('incursion');
    const noteTexts = getAllText(tree);
    expect(noteTexts).toContain('Their Ink on Your Map');
    expect(
      noteTexts.some((t) => t.includes('Tap PURGE on any red ✕ landmark to rescue the pair & its truth (saves the run; tap RETRY for ★ Gold Mastery).')),
    ).toBe(true);
  });

  test('BRIDGE builds overpass with callout, tap-to-trace shows halo & neighbor dots, and Fast-Seal Final Pair seals cleanly for ★ GOLD MASTERY + UNDER PAR', () => {
    const { tree } = mountUnderMap();
    // Start tap-to-trace on Wave 13 signature Pair A (1,1) -> glowing anchor halo & valid neighbor step dot (1,2) appear!
    act(() => {
      findCell(tree, 1, 1).props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'draft-anchor-halo' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'valid-neighbor-dot-1-2' })).toBeTruthy();
    // Complete Pair A cleanly: (1,1)->(1,2)->(1,3)->(2,3)
    tapPath(tree, [
      { r: 1, c: 2 },
      { r: 1, c: 3 },
      { r: 2, c: 3 },
    ]);
    // Spend 1 BRIDGE on Pair A's glowing (1,2) Relay tile -> ✦ OVERPASS BUILT!
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-bridge' }).props.onPress();
    });
    act(() => {
      findCell(tree, 1, 2).props.onPress();
    });
    expect(getAllText(tree)).toContain('✦ OVERPASS BUILT');

    // Lock Pair B 6-tile overpass across bridged (1,2) to seal Breach (3,1) 100%!
    tapPath(tree, [
      { r: 0, c: 2 },
      { r: 1, c: 2 },
      { r: 2, c: 2 },
      { r: 3, c: 2 },
      { r: 3, c: 3 },
      { r: 4, c: 3 },
    ]);

    // Rival is now 100% contained with 1 pair (Pair C) remaining -> optional Fast-Seal Final Pair chip appears!
    const fastSealBtn = tree.root.findByProps({ testID: 'fast-seal-final-btn' });
    expect(fastSealBtn).toBeTruthy();
    expect(getAllText(tree)).toContain('Fast-Seal Final Pair');

    act(() => {
      fastSealBtn.props.onPress();
    });
    // Still choreographing ✦ ALL THREADS SEALED climax beat before Summary opens!
    expect(getAllText(tree)).toContain('✦ ALL THREADS SEALED');
    act(() => {
      jest.advanceTimersByTime(180);
    });
    const summaryTexts = getAllText(tree);
    expect(summaryTexts).toContain('★ GOLD MASTERY');
    expect(summaryTexts).toContain('0 LANDMARK CLAIMS · 0 UNDOS · 1 TOOL');
    expect(tree.root.findByProps({ testID: 'under-par-bonus-pill' })).toBeTruthy();
    expect(summaryTexts).toContain('✦ UNDER PAR · 1/1 TOOL');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('dead_letters_case_mastery_v1', expect.any(String));
  });

  test('renders Noir Daily Drift Dispatch Card with geometric pips, working COPY DISPATCH button, and strict A->E summary ordering', async () => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const baseDaily = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: todayKey,
      mode: 'daily',
      seedSalt: 0,
      dailyBonus: 0,
    });
    // Reverse pairs order deliberately in saved board to verify Descent Summary sorts strictly A -> B -> C -> D!
    const reversedPairs = [...baseDaily.pairs].reverse();
    const lastPair = baseDaily.pairs[baseDaily.pairs.length - 1];
    const preLocked = {};
    baseDaily.pairs.slice(0, -1).forEach((p) => {
      preLocked[p.pairId] = p.solutionRoute;
    });
    const almostDoneDaily = {
      ...baseDaily,
      pairs: reversedPairs,
      lockedPaths: preLocked,
      rivalFrozenTurns: 2,
      status: 'playing',
    };
    await AsyncStorage.setItem('undermap_active_daily_001A', JSON.stringify(serializePuzzleState(almostDoneDaily)));

    const { tree } = mountUnderMap({
      routeParams: { asPuzzle: false, caseNumber: '001A' },
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [FRAG_A, FRAG_B, FRAG_C, FRAG_D],
            relations: [
              { a: FRAG_A.id, b: FRAG_B.id, revelation: 'The seal came from Fulton Exchange.' },
            ],
            dailyStir: { dayKey: todayKey, fragmentId: FRAG_A.id, resolved: false },
          },
        },
      },
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    tapPath(tree, lastPair.solutionRoute);
    act(() => {
      jest.advanceTimersByTime(260);
    });

    expect(tree.root.findByProps({ testID: 'daily-dispatch-card' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'daily-dispatch-pips' })).toBeTruthy();
    expect(getAllText(tree).some((t) => t.startsWith('DAILY DISPATCH · '))).toBe(true);
    expect(getAllText(tree)).toContain('COPY');

    // Verify Descent Summary cards are sorted strictly A -> B -> C -> D even when input pairs were reversed!
    const summaryCards = tree.root.findAll(
      (n) => typeof n.type === 'string' && typeof n.props?.testID === 'string' && n.props.testID.startsWith('summary-truth-pair-'),
    );
    expect(summaryCards.map((n) => n.props.testID)).toEqual([
      'summary-truth-pair-A',
      'summary-truth-pair-B',
      'summary-truth-pair-C',
      'summary-truth-pair-D',
    ]);

    // Tapping COPY updates pill cleanly to COPIED (paired with Material check icon)!
    await act(async () => {
      await tree.root.findByProps({ testID: 'copy-daily-dispatch-btn' }).props.onPress();
    });
    expect(getAllText(tree)).toContain('COPIED');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('undermap_daily_completed_sizes_v1', expect.stringContaining('"6x6":true'));
  });

  test('shows FREEZE 1-lock cooldown pill + tooltip, awards independent UNDER PAR after Undo, and frames majority loss as RIVAL TAKES DISTRICT', async () => {
    const baseStory = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });
    // Seed a state with FREEZE on 1-lock cooldown + 1 Undo used + 2 pairs locked + 1 tool used (= Par 1)
    const cooledState = {
      ...baseStory,
      lockedPaths: {
        [baseStory.pairs[0].pairId]: baseStory.pairs[0].solutionRoute,
        [baseStory.pairs[1].pairId]: baseStory.pairs[1].solutionRoute,
      },
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
      toolsUsed: 1,
      undosUsed: 1,
      freezeCooldownLocks: 1,
      rivalFrozenTurns: 1,
      status: 'playing',
    };
    await AsyncStorage.setItem('undermap_active_story_001A', JSON.stringify(serializePuzzleState(cooledState)));

    const { tree, game: firstGame, navigation: firstNav } = mountUnderMap();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // FREEZE button displays compact 1L badge (0px overflow!) and tapping it shows clear cooldown explanation!
    expect(getAllText(tree)).toContain('1L');
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.onPress();
    });
    expect(getAllText(tree)).toContain('FREEZE COOLDOWN · 1 LOCK');

    // Lock final pair -> Undo forfeited Gold (✓ CASE SEALED), yet 1/1 tool STILL earns independent ✦ UNDER PAR!
    tapPath(tree, baseStory.pairs[2].solutionRoute);
    act(() => {
      jest.advanceTimersByTime(260);
    });
    const nonGoldTexts = getAllText(tree);
    expect(nonGoldTexts).toContain('✓ CASE SEALED');
    expect(tree.root.findByProps({ testID: 'under-par-bonus-pill' })).toBeTruthy();
    expect(nonGoldTexts).toContain('✦ UNDER PAR · 1/1 TOOL');

    // Tapping Return to Desk on Story Summary MUST commit completeLogicPuzzle & recordUnderMapDescent before navigating to Desk!
    await act(async () => {
      await tree.root.findByProps({ testID: 'summary-return-desk-btn' }).props.onPress();
    });
    expect(firstGame.completeLogicPuzzle).toHaveBeenCalledWith(
      expect.objectContaining({ caseNumber: '001A', mistakes: 0 }),
    );
    expect(firstNav.navigate).toHaveBeenCalledWith('Desk');

    // Now verify majority-loss framing (2/3 pairs claimed on 5x5 -> RIVAL TAKES DISTRICT + Retry District!)
    const majorityScarred = {
      ...baseStory,
      lockedPaths: { [baseStory.pairs[0].pairId]: baseStory.pairs[0].solutionRoute },
      claimedByRival: {
        [baseStory.pairs[1].pairId]: true,
        [baseStory.pairs[2].pairId]: true,
      },
      awaitingRescueDecision: true,
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 1 },
      status: 'playing',
    };
    await AsyncStorage.setItem('undermap_active_story_001A', JSON.stringify(serializePuzzleState(majorityScarred)));

    const second = mountUnderMap();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      second.tree.root.findByProps({ testID: 'finish-scarred-btn' }).props.onPress();
    });
    act(() => {
      jest.advanceTimersByTime(260);
    });
    const majTexts = getAllText(second.tree);
    expect(majTexts).toContain('RIVAL TAKES DISTRICT');
    expect(majTexts).toContain("Crimson claimed the majority of Marden's grid.");
    expect(findButton(second.tree, 'Retry District')).toBeTruthy();
  });

  test('persists active mid-board state AND UNDO history across reloads', async () => {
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

    // Restores exact 1/3 progress, surfaced truth, AND active UNDO history!
    const restoredTexts = getAllText(reloaded.tree);
    expect(restoredTexts).toContain('1/3');
    expect(restoredTexts.some((t) => t.includes(expectedPuzzle.pairs[0].revelation))).toBe(true);
    const undoBtn = reloaded.tree.root.findByProps({ testID: 'header-undo-btn' });
    expect(undoBtn.props.disabled).toBe(false);
    act(() => {
      undoBtn.props.onPress();
    });
    expect(reloaded.tree.root.findByProps({ testID: 'undo-gold-confirm' })).toBeTruthy();
    act(() => {
      findButton(reloaded.tree, 'Confirm undo move').props.onPress();
    });
    expect(getAllText(reloaded.tree)).toContain('0/3');
  });
});
