import React from 'react';
import { Text, View } from 'react-native';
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

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return (props) => ReactLib.createElement(RNView, { testID: `icon-${props.name}` });
});

jest.mock('react-native-svg', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  const Stub = (props) => ReactLib.createElement(RNView, props);
  return {
    __esModule: true,
    default: Stub,
    Svg: Stub,
    Line: Stub,
    Circle: Stub,
    Path: Stub,
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

jest.mock('react-native-confetti-cannon', () => () => null);

jest.mock('../../utils/haptics', () => ({
  triggerLight: jest.fn(),
  triggerMedium: jest.fn(),
  triggerHeavy: jest.fn(),
  triggerSuccess: jest.fn(),
  triggerWarning: jest.fn(),
  triggerSelection: jest.fn(),
  selectionHaptic: jest.fn(),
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

import TheoryScreen from '../TheoryScreen';

const BELIEF_OPTIONS = [
  {
    key: 'A',
    title: 'Marden is drafting letters in Ray’s hand',
    focus: 'The city uses Ray’s own pen to summon witnesses.',
    grounded: true,
    evidence: [
      'The silver ink leans toward an unseen light at Fulton Exchange',
      'A ledger buried beneath Canal Lock Seven',
    ],
  },
  {
    key: 'B',
    title: 'Margot Perrin staged the envelope to test him',
    focus: 'A living archivist is feeding him curated anomalies.',
    grounded: false,
    evidence: ['The 1952 clipping shows Margot Perrin unaged'],
  },
];

function makeGame(overrides = {}) {
  const storyOverrides = overrides.storyCampaign || {};
  const underMapOverrides = storyOverrides.underMap || {};
  const progressOverrides = overrides.progress || {};
  const settingsOverrides = progressOverrides.settings || {};

  const progress = {
    seenLessons: { echoes: true },
    ...progressOverrides,
    settings: {
      reducedMotion: true,
      ...settingsOverrides,
    },
    storyCampaign: {
      chapter: 1,
      subchapter: 3,
      activeCaseNumber: '001C',
      currentPathKey: 'ROOT',
      pathHistory: { 1: 'ROOT' },
      choiceHistory: [],
      branchingChoices: [],
      preDecision: null,
      underMap: {
        fragments: [
          { id: 'frag_symbol_ink', label: 'Silver Ink', kind: 'symbol', detail: 'Leans away from the lamp.', seen: 1 },
        ],
        nodes: [
          {
            id: 'node_1',
            revelation: 'The silver ink leans toward an unseen light at Fulton Exchange.',
            unresolvedReading: false,
            foilClaimed: false,
          },
          {
            id: 'node_blurred',
            revelation: 'A ledger buried beneath Canal Lock Seven.',
            unresolvedReading: true,
            foilClaimed: false,
          },
        ],
        theories: [],
        foil: { belief: 'Existing foil creed', presence: 1, name: null },
        ...underMapOverrides,
      },
      ...storyOverrides,
    },
  };

  return {
    progress,
    activeCase: null,
    recordUnderMapTheory: jest.fn(),
    retractUnderMapTheory: jest.fn(),
    completeLogicPuzzle: jest.fn(),
    selectDecisionBeforePuzzle: jest.fn(),
    prefetchTheoryBranches: jest.fn(),
    ensureStoryContent: jest.fn(async () => ({ ok: true })),
    unlockEnding: jest.fn(),
    markCampaignComplete: jest.fn(),
    markLessonSeen: jest.fn(),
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

function mountTheory({ gameOverrides = {}, routeParams = {} } = {}) {
  mockGame = makeGame(gameOverrides);
  const navigation = {
    goBack: jest.fn(),
    replace: jest.fn(),
    reset: jest.fn(),
  };
  let tree;
  act(() => {
    tree = renderer.create(
      <TheoryScreen
        navigation={navigation}
        route={{
          params: {
            caseNumber: '001C',
            decisionOptions: BELIEF_OPTIONS,
            decisionIntro: 'Rain hammers the glass at Fulton Exchange. Decide what the ink means.',
            ...routeParams,
          },
        }}
      />,
    );
  });
  return { tree, navigation, game: mockGame };
}

describe('TheoryScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders decision intro and distinguishes surfaced (◆) vs unsurfaced (◇) evidence echoes', () => {
    const { tree } = mountTheory();
    const initialTexts = getAllText(tree);

    expect(initialTexts).toContain(
      'Rain hammers the glass at Fulton Exchange. Decide what the ink means.',
    );
    // Surfaced confirmed node appears in WHAT THE MAP HAS REVEALED, while blurred node does not
    expect(initialTexts).toContain(
      'The silver ink leans toward an unseen light at Fulton Exchange.',
    );
    expect(initialTexts).not.toContain('A ledger buried beneath Canal Lock Seven.');

    // Select belief A to inspect its evidence echoes
    const beliefABtn = findButton(tree, 'Marden is drafting letters in Ray’s hand');
    act(() => {
      beliefABtn.props.onPress();
    });

    const texts = getAllText(tree);
    expect(texts).toContain('WHAT THIS READING LEANS ON');
    // First evidence matches confirmed node -> ◆ and NO "(not yet surfaced)"
    expect(texts).toContain('The silver ink leans toward an unseen light at Fulton Exchange');
    // Second evidence matches only a blurred node -> ◇ and "(not yet surfaced)"
    expect(texts).toContain('A ledger buried beneath Canal Lock Seven (not yet surfaced)');

    // Check ◆ vs ◇ markers inside the evidence block
    const evidenceMarks = tree.root
      .findAllByType(Text)
      .filter((t) => t.props.children === '◆' || t.props.children === '◇')
      .map((t) => t.props.children);
    expect(evidenceMarks).toContain('◆');
    expect(evidenceMarks).toContain('◇');

    act(() => tree.unmount());
  });

  test('allows 0-fragment sealing, plays playReveal() (never playVictory()), and lossless Reconsider calls retractUnderMapTheory', () => {
    const { tree, game } = mountTheory({
      gameOverrides: {
        storyCampaign: {
          underMap: {
            fragments: [],
            nodes: [],
            theories: [],
          },
        },
      },
    });

    expect(getAllText(tree)).toContain(
      'No clues pinned yet. You can still commit a reading above.',
    );

    // Select belief A and seal with 0 fragments
    act(() => {
      findButton(tree, 'Marden is drafting letters in Ray’s hand').props.onPress();
    });
    act(() => {
      findButton(tree, 'Seal your theory').props.onPress();
    });

    expect(game.selectDecisionBeforePuzzle).toHaveBeenCalledWith(
      'A',
      {
        title: 'Marden is drafting letters in Ray’s hand',
        focus: 'The city uses Ray’s own pen to summon witnesses.',
      },
      '001C',
      expect.objectContaining({ underMap: expect.any(Object) }),
    );
    expect(game.recordUnderMapTheory).toHaveBeenCalledWith({
      chapter: 1,
      fragmentIds: [],
      interpretation: 'Marden is drafting letters in Ray’s hand',
      rejected: ['Margot Perrin staged the envelope to test him'],
      grounded: true,
    });
    expect(mockAudio.playReveal).toHaveBeenCalledTimes(1);
    expect(mockAudio.playVictory).not.toHaveBeenCalled();
    expect(getAllText(tree)).toContain('THEORY SEALED');

    // Lossless Reconsider calls retractUnderMapTheory(chapter) and unseals
    act(() => {
      findButton(tree, 'Reconsider').props.onPress();
    });
    expect(game.retractUnderMapTheory).toHaveBeenCalledWith(1);
    expect(getAllText(tree)).not.toContain('THEORY SEALED');
    expect(getAllText(tree)).toContain('Seal your theory');

    act(() => tree.unmount());
  });

  test('re-mounting with existing storyCampaign.preDecision hydrates sealed = true without corrupting foil or firing prefetches', () => {
    const existingPre = {
      caseNumber: '001C',
      optionKey: 'A',
      optionTitle: 'Marden is drafting letters in Ray’s hand',
      optionFocus: 'The city uses Ray’s own pen to summon witnesses.',
    };
    const { tree, game } = mountTheory({
      gameOverrides: {
        storyCampaign: {
          preDecision: existingPre,
          underMap: {
            fragments: [],
            nodes: [],
            theories: [{ chapter: 1, interpretation: 'Marden is drafting letters in Ray’s hand' }],
            foil: { belief: 'Existing foil creed', presence: 1, name: null },
          },
        },
      },
    });

    const texts = getAllText(tree);
    expect(texts).toContain('THEORY SEALED');
    expect(texts).toContain('Cross the threshold');
    expect(texts).toContain('Reconsider');
    expect(game.recordUnderMapTheory).not.toHaveBeenCalled();
    expect(game.selectDecisionBeforePuzzle).not.toHaveBeenCalled();
    expect(game.prefetchTheoryBranches).not.toHaveBeenCalled();
    expect(game.progress.storyCampaign.underMap.foil).toEqual({
      belief: 'Existing foil creed',
      presence: 1,
      name: null,
    });

    act(() => tree.unmount());
  });

  test('crossThreshold resolves fallback caseId via getCaseByNumber when omitted in route params', async () => {
    const existingPre = {
      caseNumber: '001C',
      optionKey: 'A',
      optionTitle: 'Marden is drafting letters in Ray’s hand',
      optionFocus: 'The city uses Ray’s own pen to summon witnesses.',
    };
    const { tree, navigation, game } = mountTheory({
      gameOverrides: {
        activeCase: null,
        storyCampaign: {
          chapter: 1,
          subchapter: 3,
          activeCaseNumber: '001C',
          preDecision: existingPre,
        },
      },
      routeParams: {
        caseNumber: '001C',
        // caseId intentionally omitted
      },
    });

    const crossBtn = findButton(tree, 'Cross the threshold');
    await act(async () => {
      await crossBtn.props.onPress();
    });

    expect(game.ensureStoryContent).toHaveBeenCalledWith(
      '002A',
      expect.any(String),
      expect.arrayContaining([
        expect.objectContaining({ caseNumber: '001C', optionKey: 'A' }),
      ]),
      null,
      expect.objectContaining({ requireFreshUnderMap: true }),
    );
    // Fallback caseId for '001C' is 3 from SEASON_ONE_CASES
    expect(game.completeLogicPuzzle).toHaveBeenCalledWith({
      caseId: 3,
      caseNumber: '001C',
      mistakes: 0,
    });
    expect(navigation.replace).toHaveBeenCalledWith('Sealed', {
      beliefTitle: 'Marden is drafting letters in Ray’s hand',
      chapter: 1,
      nextCaseNumber: '002A',
    });

    act(() => tree.unmount());
  });

  test('crossThreshold surfaces retry error and does not advance when ensureStoryContent fails', async () => {
    const existingPre = {
      caseNumber: '001C',
      optionKey: 'A',
      optionTitle: 'Marden is drafting letters in Ray’s hand',
      optionFocus: 'The city uses Ray’s own pen to summon witnesses.',
    };
    const { tree, navigation, game } = mountTheory({
      gameOverrides: {
        ensureStoryContent: jest.fn(async () => ({ ok: false })),
        storyCampaign: {
          preDecision: existingPre,
        },
      },
    });

    await act(async () => {
      await findButton(tree, 'Cross the threshold').props.onPress();
    });

    expect(getAllText(tree)).toContain('The next chapter would not take shape. Tap to try again.');
    expect(getAllText(tree)).toContain('Retry');
    expect(game.completeLogicPuzzle).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();

    act(() => tree.unmount());
  });

  test('uses clean radio circles (radiobox-blank / radiobox-marked) for theory selection so diamonds mean ONLY evidence state', () => {
    const { tree } = mountTheory();

    const radioA = tree.root.findByProps({ testID: 'theory-radio-A' });
    expect(radioA.props.name).toBe('radiobox-blank');

    const optA = findButton(tree, 'Marden is drafting letters in Ray’s hand');
    act(() => {
      optA.props.onPress();
    });

    const radioAAfter = tree.root.findByProps({ testID: 'theory-radio-A' });
    expect(radioAAfter.props.name).toBe('radiobox-marked');

    act(() => tree.unmount());
  });
});
