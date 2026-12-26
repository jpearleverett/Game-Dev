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
    Ellipse: makeStub('ellipse'),
    Defs: makeStub('defs'),
    LinearGradient: makeStub('gradient'),
    Stop: makeStub('stop'),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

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

function makeConnections(count) {
  return Array.from({ length: count }).map((_, i) => ({
    a: `frag_symbol_c${i}a`,
    b: `frag_place_c${i}b`,
    unresolvedReading: false,
    foilClaimed: false,
  }));
}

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
        fragments: [FRAG_A, FRAG_B, FRAG_C],
        relations: [
          {
            a: FRAG_A.id,
            b: FRAG_B.id,
            revelation: 'The seal came from Fulton Exchange.',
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
    activeCase: null,
    senseUnderMap: jest.fn(() => ({ valid: false })),
    resolveUnderMapReading: jest.fn(() => ({ correctReading: true, node: { revelation: 'Truth' } })),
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

function triggerFieldLayout(tree, width = 380, height = 420) {
  const layoutHost = tree.root.find((n) => typeof n.props?.onLayout === 'function');
  act(() => {
    layoutHost.props.onLayout({ nativeEvent: { layout: { width, height } } });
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
  triggerFieldLayout(tree);
  return { tree, navigation, game: mockGame };
}

describe('UnderMapScreen', () => {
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

  test('renders constellation SVG, stars, probe meter, and earned sense tier banner', () => {
    // 8 confirmed connections -> Sense Tier 2 (THE MAP REMEMBERS)
    const { tree } = mountUnderMap({
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [FRAG_A, FRAG_B, FRAG_C],
            relations: [{ a: FRAG_A.id, b: FRAG_B.id, revelation: 'Linked.' }],
            connections: makeConnections(8),
          },
        },
      },
    });

    const texts = getAllText(tree);
    expect(texts).toContain('The Under-Map');
    expect(texts).toContain('001 · A');
    expect(texts).toContain('Wax Seal');
    expect(texts).toContain('Fulton Exchange');
    expect(texts).toContain('Margot Perrin');
    expect(texts.some((t) => t.includes('probes · a wrong link costs one'))).toBe(true);
    expect(texts).toContain('◆◆ SENSE · THE MAP REMEMBERS: a missed probe on a motif costs nothing');
    expect(tree.root.findAllByProps({ testID: 'svg-root' }).length).toBeGreaterThanOrEqual(1);

    act(() => tree.unmount());
  });

  test('calls playReveal() (never playVictory()) on direct node reveal and opens Modal', () => {
    const { tree, game } = mountUnderMap({
      gameOverrides: {
        senseUnderMap: jest.fn(() => ({
          valid: true,
          readings: {
            correct: 'The seal came from Fulton Exchange.',
            options: ['The seal came from Fulton Exchange.'],
          },
        })),
        resolveUnderMapReading: jest.fn(() => ({
          correctReading: true,
          node: { revelation: 'The seal came from Fulton Exchange.', scope: 'chapter' },
          reclaimed: false,
        })),
      },
    });

    act(() => {
      findButton(tree, 'Wax Seal').props.onPress();
    });
    act(() => {
      findButton(tree, 'Fulton Exchange').props.onPress();
    });
    act(() => {
      jest.advanceTimersByTime(300);
    });

    expect(game.resolveUnderMapReading).toHaveBeenCalledWith(
      FRAG_A.id,
      FRAG_B.id,
      'The seal came from Fulton Exchange.',
      { settlesDailyStir: false },
    );
    expect(mockAudio.playReveal).toHaveBeenCalledTimes(1);
    expect(mockAudio.playVictory).not.toHaveBeenCalled();

    // Advance 480ms reveal bloom timer -> node Modal opens
    act(() => {
      jest.advanceTimersByTime(480);
    });
    const modals = tree.root.findAllByType(Modal);
    expect(modals).toHaveLength(2);
    expect(modals[1].props.visible).toBe(true);
    expect(getAllText(tree)).toContain('◆ NODE SURFACED');
    expect(getAllText(tree)).toContain('The seal came from Fulton Exchange.');

    act(() => tree.unmount());
  });

  test('calls playFailure() on probe miss and on blurred reading choice inside Modal', () => {
    // 1. Miss -> playFailure + updateUnderMapDescent
    const missRun = mountUnderMap({
      gameOverrides: {
        senseUnderMap: jest.fn(() => ({ valid: false })),
      },
    });
    act(() => {
      findButton(missRun.tree, 'Wax Seal').props.onPress();
    });
    act(() => {
      findButton(missRun.tree, 'Margot Perrin').props.onPress();
    });
    act(() => {
      jest.advanceTimersByTime(300);
    });
    expect(mockAudio.playFailure).toHaveBeenCalledTimes(1);
    expect(mockAudio.playVictory).not.toHaveBeenCalled();
    expect(missRun.game.updateUnderMapDescent).toHaveBeenCalledWith(
      '001A',
      expect.objectContaining({ probesUsed: 1, hadMisstep: true }),
    );
    act(() => missRun.tree.unmount());

    // 2. Choice modal -> wrong reading blurs and plays playFailure()
    mockAudio.playFailure.mockClear();
    const blurRun = mountUnderMap({
      gameOverrides: {
        senseUnderMap: jest.fn(() => ({
          valid: true,
          readings: {
            correct: 'The seal came from Fulton Exchange.',
            options: [
              'The seal came from Fulton Exchange.',
              'A forgery left by the dockworkers.',
            ],
          },
        })),
        resolveUnderMapReading: jest.fn(() => ({ correctReading: false })),
      },
    });
    act(() => {
      findButton(blurRun.tree, 'Wax Seal').props.onPress();
    });
    act(() => {
      findButton(blurRun.tree, 'Fulton Exchange').props.onPress();
    });
    act(() => {
      jest.advanceTimersByTime(300);
    });
    // Node modal opens in choose mode
    const modals = blurRun.tree.root.findAllByType(Modal);
    expect(modals[1].props.visible).toBe(true);
    expect(getAllText(blurRun.tree)).toContain('◆ A NODE STIRS');

    // Choose wrong reading
    act(() => {
      findButton(blurRun.tree, 'A forgery left by the dockworkers.').props.onPress();
    });
    expect(mockAudio.playFailure).toHaveBeenCalledTimes(1);
    expect(mockAudio.playReveal).not.toHaveBeenCalled();
    expect(getAllText(blurRun.tree)).toContain('◇ THE LINK WON’T SETTLE');
    expect(blurRun.game.updateUnderMapDescent).toHaveBeenCalledWith(
      '001A',
      expect.objectContaining({
        hadMisstep: true,
        blockedPairs: expect.arrayContaining([
          [FRAG_A.id, FRAG_B.id].sort().join('::'),
        ]),
      }),
    );

    act(() => blurRun.tree.unmount());
  });

  test('long-pressing a fragment opens the clue inspector Modal cleanly', () => {
    const { tree } = mountUnderMap();
    const modalsBefore = tree.root.findAllByType(Modal);
    expect(modalsBefore[0].props.visible).toBe(false);

    const starBtn = findButton(tree, 'Wax Seal');
    act(() => {
      starBtn.props.onLongPress();
    });

    const modalsAfter = tree.root.findAllByType(Modal);
    expect(modalsAfter[0].props.visible).toBe(true);
    expect(getAllText(tree)).toContain('Cold compass-and-eye seal pressed in red wax.');
    expect(getAllText(tree)).toContain('Spotted in the scene: “cold red wax”');

    act(() => {
      findButton(tree, 'Close clue inspector').props.onPress();
    });
    expect(tree.root.findAllByType(Modal)[0].props.visible).toBe(false);

    act(() => tree.unmount());
  });

  test('handleContinue runs recordUnderMapDescent ONLY after ensureStoryContent resolves ok: true (never burns descent on failure)', async () => {
    const ensureStoryContent = jest
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });

    // remaining === 0 so Continue button is available
    const { tree, navigation, game } = mountUnderMap({
      gameOverrides: {
        ensureStoryContent,
        storyCampaign: {
          chapter: 1,
          subchapter: 1,
          activeCaseNumber: '001A',
          underMap: {
            fragments: [FRAG_A, FRAG_B],
            relations: [{ a: FRAG_A.id, b: FRAG_B.id, revelation: 'Linked.' }],
            connections: [{ a: FRAG_A.id, b: FRAG_B.id, unresolvedReading: false, foilClaimed: false }],
            nodes: [{ id: 'n1', revelation: 'Linked.', chapter: 1, unresolvedReading: false, foilClaimed: false }],
          },
        },
      },
    });

    // First press: ensureStoryContent returns { ok: false } -> MUST NOT call recordUnderMapDescent
    await act(async () => {
      await findButton(tree, 'Continue the descent').props.onPress();
    });

    expect(ensureStoryContent).toHaveBeenCalledTimes(1);
    expect(game.recordUnderMapDescent).not.toHaveBeenCalled();
    expect(game.completeLogicPuzzle).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(getAllText(tree)).toContain(
      'The descent stalled before the next scene took shape. Tap to try again.',
    );

    // Retry press: ensureStoryContent returns { ok: true } -> records descent & advances
    await act(async () => {
      await findButton(tree, 'Continue the descent').props.onPress();
    });

    expect(ensureStoryContent).toHaveBeenCalledTimes(2);
    expect(game.recordUnderMapDescent).toHaveBeenCalledTimes(1);
    expect(game.recordUnderMapDescent).toHaveBeenCalledWith({
      caseNumber: '001A',
      hadMisstep: false,
      used: true,
    });
    expect(game.completeLogicPuzzle).toHaveBeenCalledWith({
      caseId: 1,
      caseNumber: '001A',
      mistakes: 0,
    });
    expect(navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '001B' });

    act(() => tree.unmount());
  });

  test('clean-board (remaining === 0) Freeform Daily Stir renders Acknowledge Drift CTA and triggers settleUnderMapDailyStir', () => {
    const today = new Date().toISOString().slice(0, 10);
    const { tree, game } = mountUnderMap({
      routeParams: { asPuzzle: false, caseNumber: '001A' },
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [FRAG_A, FRAG_B],
            relations: [{ a: FRAG_A.id, b: FRAG_B.id, revelation: 'Linked.' }],
            connections: [{ a: FRAG_A.id, b: FRAG_B.id, unresolvedReading: false, foilClaimed: false }],
            nodes: [{ id: 'n1', revelation: 'Linked.', unresolvedReading: false, foilClaimed: false }],
            dailyStir: { dayKey: today, fragmentId: FRAG_A.id, resolved: false },
          },
        },
      },
    });

    const texts = getAllText(tree);
    expect(texts).toContain('◆ Acknowledge Drift (+1 Probe)');

    const ackBtn = findButton(tree, "Acknowledge today's drift and bank one probe");
    act(() => {
      ackBtn.props.onPress();
    });

    expect(game.settleUnderMapDailyStir).toHaveBeenCalledTimes(1);
    expect(mockAudio.playReveal).toHaveBeenCalledTimes(1);
    expect(mockAudio.playVictory).not.toHaveBeenCalled();
    expect(getAllText(tree)).toContain('Drift acknowledged. +1 probe banked for your next descent.');

    // Tapping the stirred star directly on a clean board also settles the drift
    game.settleUnderMapDailyStir.mockClear();
    act(() => {
      findButton(tree, 'Wax Seal').props.onPress();
    });
    expect(game.settleUnderMapDailyStir).toHaveBeenCalledTimes(1);

    act(() => tree.unmount());
  });
});
