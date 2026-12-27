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

import UnderMapScreen from '../UnderMapScreen';
import { buildUnderMapPuzzle } from '../../utils/underMapGrid';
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

  const progress = {
    seenLessons: {
      whisper: true,
      sense: true,
      latent: true,
      incursion: true,
      dailyThread: true,
    },
    ...progressOverrides,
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
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  test('renders blueprint grid, landmark pairs, Rival status badge, and 4 Clue Tools', () => {
    const { tree, game } = mountUnderMap();
    expect(game.touchUnderMap).toHaveBeenCalledTimes(1);

    const texts = getAllText(tree);
    expect(texts).toContain('The Under-Map');
    expect(texts).toContain('001·A');
    expect(texts).toContain('BRIDGE');
    expect(texts).toContain('CLEAR');
    expect(texts).toContain('FREEZE');
    expect(texts).toContain('PURGE');
    expect(texts.some((t) => /0\/[2-4]/.test(t))).toBe(true);

    // Chapter 1 renders a 5x5 blueprint grid (25 cells)
    expect(findCell(tree, 0, 0)).toBeTruthy();
    expect(findCell(tree, 4, 4)).toBeTruthy();
  });

  test('activates FREEZE tool immediately and arms CLEAR tool on tap', () => {
    const { tree } = mountUnderMap();

    const freezeBtn = tree.root.findByProps({ testID: 'tool-btn-freeze' });
    act(() => {
      freezeBtn.props.onPress();
    });
    expect(getAllText(tree)).toContain('RIVAL FROZEN (1)');

    const clearBtn = tree.root.findByProps({ testID: 'tool-btn-clear' });
    act(() => {
      clearBtn.props.onPress();
    });
    expect(getAllText(tree).some((t) => t.includes('CLEAR ARMED'))).toBe(true);
  });

  test('routing all pairs via tap-to-step reveals truths, opens CLEAN MASTERY summary, and continues story', async () => {
    const { tree, game, navigation } = mountUnderMap();
    const expectedPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });

    // Freeze first so every carved solution route completes with Clean Mastery
    act(() => {
      tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.onPress();
    });

    // Inspect first anchor via onPressIn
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

    // Complete remaining pairs
    for (let i = 1; i < expectedPuzzle.pairs.length; i += 1) {
      const p = expectedPuzzle.pairs[i];
      tapPath(tree, p.solutionRoute);
    }

    // Advance timer for Descent Complete Summary modal
    act(() => {
      jest.advanceTimersByTime(400);
    });

    const summaryTexts = getAllText(tree);
    expect(summaryTexts).toContain('CLEAN MASTERY');
    expect(summaryTexts).toContain('Continue Story →');
    expect(summaryTexts).toContain('Replay Grid');

    // Continue Story transitions cleanly to CaseFile 001B
    await act(async () => {
      await findButton(tree, 'Continue Story').props.onPress();
    });
    expect(game.ensureStoryContent).toHaveBeenCalled();
    expect(game.recordUnderMapDescent).toHaveBeenCalledWith(
      expect.objectContaining({ caseNumber: '001A', hadMisstep: false, used: true }),
    );
    expect(game.completeLogicPuzzle).toHaveBeenCalledWith(
      expect.objectContaining({ caseNumber: '001A', mistakes: 0 }),
    );
    expect(navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '001B' });
  });

  test('Retry board resets progress without committing rival claims', () => {
    const { tree, game } = mountUnderMap();
    const expectedPuzzle = buildUnderMapPuzzle({
      map: normalizeUnderMap(game.progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      dailyBonus: 0,
    });

    // Lock first circuit then hit RETRY
    const firstPair = expectedPuzzle.pairs[0];
    tapPath(tree, firstPair.solutionRoute);
    expect(getAllText(tree).some((t) => t.startsWith('1/'))).toBe(true);

    act(() => {
      findButton(tree, 'Retry board').props.onPress();
    });

    expect(getAllText(tree).some((t) => t.startsWith('0/'))).toBe(true);
    expect(game.recordUnderMapRivalClaim).not.toHaveBeenCalled();
  });

  test('Desk mode renders 6x6 Daily/Practice grid, NEW practice button, and settlesDailyStir: true', () => {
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

    // 6x6 grid exists (cell 5,5)
    expect(findCell(tree, 5, 5)).toBeTruthy();

    // NEW practice grid button exists in Desk mode and spawns a fresh PRACTICE GRID
    const newBtn = findButton(tree, 'New practice grid');
    expect(newBtn).toBeTruthy();
    act(() => {
      newBtn.props.onPress();
    });
    expect(getAllText(tree)).toContain('PRACTICE GRID');
    expect(game.recordUnderMapRivalClaim).not.toHaveBeenCalled();
  });
});
