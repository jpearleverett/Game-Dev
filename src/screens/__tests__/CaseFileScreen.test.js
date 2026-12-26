import React from 'react';
import { Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { NavigationContext } from '@react-navigation/native';

const mockCreateAudioPlayer = jest.fn(() => ({
  play: jest.fn(),
  pause: jest.fn(),
  release: jest.fn(),
  remove: jest.fn(),
}));
jest.mock('expo-audio', () => ({
  createAudioPlayer: (...args) => mockCreateAudioPlayer(...args),
  setAudioModeAsync: jest.fn(async () => {}),
}));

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
    Circle: Stub,
    Line: Stub,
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
  impactHaptic: jest.fn(),
  notificationHaptic: jest.fn(),
  selectionHaptic: jest.fn(),
}));

jest.mock('../../services/ComicPanelService', () => ({
  comicPanelService: {
    getInstantPanel: jest.fn(() => ({ source: 1, caption: 'Mock panel', isBundled: true, isLive: true })),
    getOrGeneratePanel: jest.fn(async () => ({ source: 1, isBundled: true, isLive: true })),
  },
}));

jest.mock('../../context/AudioContext', () => ({
  useAudioOptional: () => ({
    playSelect: jest.fn(),
    playPageFlip: jest.fn(),
    playReveal: jest.fn(),
    playVictory: jest.fn(),
    playFailure: jest.fn(),
  }),
}));

const mockClearUnderMapBlockedPairs = jest.fn();
const mockMarkLessonSeen = jest.fn();
let mockGameContext = null;
jest.mock('../../context/GameContext', () => ({
  useGame: () => mockGameContext,
  useGameStateOptional: () => mockGameContext,
}));

// Keep BranchingNarrativeReader lightweight so CaseFileScreen state/CTA tests focus cleanly
// on CaseFileScreen behavior without FlatList/layout noise.
jest.mock('../../components/BranchingNarrativeReader', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return function MockBranchingNarrativeReader(props) {
    return ReactLib.createElement(RNView, {
      testID: 'branching-reader',
      ...props,
    });
  };
});

jest.mock('../../data/storyContent', () => {
  const actual = jest.requireActual('../../data/storyContent');
  return {
    ...actual,
    getStoryEntry: jest.fn(() => null),
    getStoryEntryAsync: jest.fn(async (cn) => ({
      caseNumber: cn,
      title: `Entry ${cn}`,
      narrative: `Earlier scene prose for ${cn}.`,
    })),
  };
});

import CaseFileScreen from '../CaseFileScreen';

const SAMPLE_BRANCHING = {
  opening: { text: 'A black envelope waits on Ray Coyle’s desk at 4:47 PM.' },
  firstChoice: {
    prompt: 'What does Ray inspect first?',
    options: [
      { key: '1A', title: 'Break the wax seal', response: 'The wax feels ice-cold.' },
      { key: '1B', title: 'Hold it to the lamp', response: 'Silver ink shifts away from the bulb.' },
    ],
  },
  secondChoices: [
    {
      afterChoice: '1A',
      prompt: 'Where next?',
      options: [
        { key: '1A-2A', title: 'Head to Fulton Exchange', response: 'Rain sheets off the canneries.' },
      ],
    },
  ],
};

function makeCase(overrides = {}) {
  return {
    id: 1,
    caseNumber: '001A',
    title: 'The Letter He Never Wrote',
    storyMeta: {
      caseNumber: '001A',
      chapter: 1,
      subchapter: 1,
      branchingNarrative: SAMPLE_BRANCHING,
      fragments: [],
      relations: [],
    },
    ...overrides,
  };
}

function makeStoryCampaign(overrides = {}) {
  return {
    chapter: 1,
    subchapter: 1,
    activeCaseNumber: '001A',
    currentPathKey: 'ROOT',
    pathHistory: { 1: 'ROOT' },
    completedCaseNumbers: [],
    branchingChoices: [],
    choiceHistory: [],
    awaitingDecision: false,
    pendingDecisionCase: null,
    nextStoryUnlockAt: null,
    fullUnlock: false,
    underMap: { fragments: [], nodes: [], theories: [], foil: { presence: 0 } },
    ...overrides,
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

function mountCaseFile({
  activeCase = makeCase(),
  storyCampaign = makeStoryCampaign(),
  progressOverrides = {},
  screenProps = {},
  navListeners = {},
} = {}) {
  const unsubscribeFocus = jest.fn();
  const navigation = {
    addListener: jest.fn((event, cb) => {
      navListeners[event] = cb;
      return unsubscribeFocus;
    }),
    navigate: jest.fn(),
    goBack: jest.fn(),
  };

  mockGameContext = {
    progress: {
      premiumUnlocked: false,
      seenLessons: { otherReader: true },
      ...progressOverrides,
      settings: {
        reducedMotion: true,
        dailyPacingEnabled: false,
        ...(progressOverrides.settings || {}),
      },
      storyCampaign,
    },
    markLessonSeen: mockMarkLessonSeen,
    clearUnderMapBlockedPairs: mockClearUnderMapBlockedPairs,
  };

  const handlers = {
    onBack: jest.fn(),
    onProceedToPuzzle: jest.fn(),
    onContinueStory: jest.fn(),
    onReturnHome: jest.fn(),
    onSaveBranchingChoice: jest.fn(),
    onIngestFragments: jest.fn(),
    ...screenProps,
  };

  let tree;
  act(() => {
    tree = renderer.create(
      <NavigationContext.Provider value={navigation}>
        <CaseFileScreen
          activeCase={activeCase}
          storyCampaign={storyCampaign}
          solvedCaseIds={screenProps.solvedCaseIds ?? []}
          isStoryMode={screenProps.isStoryMode ?? true}
          {...handlers}
        />
      </NavigationContext.Provider>,
    );
  });

  return { tree, navigation, unsubscribeFocus, handlers };
}

describe('CaseFileScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Story isCaseSolved ignores Daily solvedCaseIds while honoring storyCampaign.completedCaseNumbers', () => {
    // Daily solvedCaseIds contains [1] (Case 001A), but storyCampaign.completedCaseNumbers is []
    const incompleteInStory = mountCaseFile({
      activeCase: makeCase({ id: 1, caseNumber: '001A' }),
      storyCampaign: makeStoryCampaign({
        activeCaseNumber: '001A',
        completedCaseNumbers: [],
        branchingChoices: [
          { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A', isComplete: true },
        ],
      }),
      screenProps: {
        isStoryMode: true,
        solvedCaseIds: [1],
      },
    });

    const texts = getAllText(incompleteInStory.tree);
    // Story mode sees !isCaseSolved -> shows CONNECT CTA, NOT Continue Investigation
    expect(texts).toContain('The Under-Map Stirs');
    expect(texts).toContain('DESCEND INTO THE UNDER-MAP');
    expect(texts).not.toContain('CONTINUE INVESTIGATION');
    act(() => incompleteInStory.tree.unmount());

    // Once '001A' IS in storyCampaign.completedCaseNumbers, Continue Investigation appears
    const solvedInStory = mountCaseFile({
      activeCase: makeCase({ id: 1, caseNumber: '001A' }),
      storyCampaign: makeStoryCampaign({
        activeCaseNumber: '001B',
        completedCaseNumbers: ['001A'],
        branchingChoices: [
          { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A', isComplete: true },
        ],
      }),
      screenProps: {
        isStoryMode: true,
        solvedCaseIds: [],
      },
    });
    const solvedTexts = getAllText(solvedInStory.tree);
    expect(solvedTexts).toContain('CONTINUE INVESTIGATION');
    expect(solvedTexts).not.toContain('DESCEND INTO THE UNDER-MAP');
    act(() => solvedInStory.tree.unmount());
  });

  test('CONNECT and THEORY CTAs stay locked while branchingChoices entry has isComplete: false and unlock on branchingChoiceComplete', async () => {
    // 1. Subchapter A (CONNECT beat) with isComplete: false -> MUST stay locked
    const connectLocked = mountCaseFile({
      activeCase: makeCase({ id: 1, caseNumber: '001A' }),
      storyCampaign: makeStoryCampaign({
        activeCaseNumber: '001A',
        branchingChoices: [
          { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A', isComplete: false },
        ],
      }),
    });
    expect(getAllText(connectLocked.tree)).not.toContain('The Under-Map Stirs');
    expect(getAllText(connectLocked.tree)).not.toContain('DESCEND INTO THE UNDER-MAP');
    act(() => connectLocked.tree.unmount());

    // 2. Subchapter A (CONNECT beat) with isComplete: true -> unlocks CTA
    const connectUnlocked = mountCaseFile({
      activeCase: makeCase({ id: 1, caseNumber: '001A' }),
      storyCampaign: makeStoryCampaign({
        activeCaseNumber: '001A',
        branchingChoices: [
          { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A', isComplete: true },
        ],
      }),
    });
    expect(getAllText(connectUnlocked.tree)).toContain('The Under-Map Stirs');
    act(() => {
      findButton(connectUnlocked.tree, 'Descend into the Under-Map').props.onPress();
    });
    expect(connectUnlocked.handlers.onProceedToPuzzle).toHaveBeenCalledTimes(1);
    act(() => connectUnlocked.tree.unmount());

    // 3. Subchapter C (THEORY climax) with isComplete: false -> MUST stay locked
    const case001C = makeCase({
      id: 3,
      caseNumber: '001C',
      title: 'The Exchange at Dusk',
      storyMeta: {
        caseNumber: '001C',
        chapter: 1,
        subchapter: 3,
        branchingNarrative: SAMPLE_BRANCHING,
        fragments: [],
        relations: [],
        decision: {
          intro: 'Choose what Marden is hiding.',
          optionA: { title: 'The city remembers', focus: 'truth' },
          optionB: { title: 'Someone is staging it', focus: 'skeptic' },
        },
      },
    });
    const theoryLocked = mountCaseFile({
      activeCase: case001C,
      storyCampaign: makeStoryCampaign({
        chapter: 1,
        subchapter: 3,
        activeCaseNumber: '001C',
        branchingChoices: [
          { caseNumber: '001C', firstChoice: '1A', secondChoice: '1A-2A', isComplete: false },
        ],
      }),
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(getAllText(theoryLocked.tree)).not.toContain('The Threshold');
    expect(getAllText(theoryLocked.tree)).not.toContain('FORM YOUR THEORY');
    act(() => theoryLocked.tree.unmount());

    // 4. Subchapter C (THEORY climax) with isComplete: true -> unlocks CTA and forwards options + intro
    const theoryUnlocked = mountCaseFile({
      activeCase: case001C,
      storyCampaign: makeStoryCampaign({
        chapter: 1,
        subchapter: 3,
        activeCaseNumber: '001C',
        branchingChoices: [
          { caseNumber: '001C', firstChoice: '1A', secondChoice: '1A-2A', isComplete: true },
        ],
      }),
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(getAllText(theoryUnlocked.tree)).toContain('The Threshold');
    act(() => {
      findButton(theoryUnlocked.tree, 'Form your theory').props.onPress();
    });
    expect(theoryUnlocked.handlers.onProceedToPuzzle).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ key: 'A', title: 'The city remembers' }),
        expect.objectContaining({ key: 'B', title: 'Someone is staging it' }),
      ]),
      'Choose what Marden is hiding.',
    );
    act(() => theoryUnlocked.tree.unmount());
  });

  test('invokes clearUnderMapBlockedPairs on mount and on navigation focus, and unsubscribes on unmount', () => {
    const navListeners = {};
    const { tree, navigation, unsubscribeFocus } = mountCaseFile({ navListeners });

    expect(mockClearUnderMapBlockedPairs).toHaveBeenCalledTimes(1);
    expect(navigation.addListener).toHaveBeenCalledWith('focus', expect.any(Function));

    act(() => {
      navListeners.focus();
    });
    expect(mockClearUnderMapBlockedPairs).toHaveBeenCalledTimes(2);

    act(() => tree.unmount());
    expect(unsubscribeFocus).toHaveBeenCalledTimes(1);
  });

  test('hides "NEXT CASE UNLOCKS / At dawn" on unlocked Story chapters, while showing unlock ribbon in Daily mode', () => {
    const storyRun = mountCaseFile({
      screenProps: { isStoryMode: true },
    });
    const storyTexts = getAllText(storyRun.tree);
    expect(storyTexts).not.toContain('NEXT CASE UNLOCKS');
    expect(storyTexts).not.toContain('At dawn');
    act(() => storyRun.tree.unmount());

    const dailyRun = mountCaseFile({
      screenProps: { isStoryMode: false },
    });
    const dailyTexts = getAllText(dailyRun.tree);
    expect(dailyTexts).toContain('NEXT CASE UNLOCKS');
    expect(dailyTexts).toContain('At dawn');
    act(() => dailyRun.tree.unmount());
  });

  test('respects hasFullUnlock (premiumUnlocked and storyCampaign.fullUnlock) when daily pacing timer is active', () => {
    const futureIso = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
    const completedBranching = [
      { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A', isComplete: true },
    ];

    // Locked without full unlock
    const locked = mountCaseFile({
      storyCampaign: makeStoryCampaign({
        activeCaseNumber: '002A',
        completedCaseNumbers: ['001A'],
        branchingChoices: completedBranching,
        nextStoryUnlockAt: futureIso,
        fullUnlock: false,
      }),
      progressOverrides: {
        premiumUnlocked: false,
        settings: { dailyPacingEnabled: true },
      },
    });
    const lockedTexts = getAllText(locked.tree);
    expect(lockedTexts).toContain('NEXT CHAPTER UNLOCKS IN');
    expect(lockedTexts).not.toContain('CONTINUE INVESTIGATION');
    act(() => locked.tree.unmount());

    // Unlocked via premiumUnlocked
    const premium = mountCaseFile({
      storyCampaign: makeStoryCampaign({
        activeCaseNumber: '002A',
        completedCaseNumbers: ['001A'],
        branchingChoices: completedBranching,
        nextStoryUnlockAt: futureIso,
        fullUnlock: false,
      }),
      progressOverrides: {
        premiumUnlocked: true,
        settings: { dailyPacingEnabled: true },
      },
    });
    const premiumTexts = getAllText(premium.tree);
    expect(premiumTexts).not.toContain('NEXT CHAPTER UNLOCKS IN');
    expect(premiumTexts).toContain('CONTINUE INVESTIGATION');
    act(() => premium.tree.unmount());

    // Unlocked via storyCampaign.fullUnlock
    const campaignUnlock = mountCaseFile({
      storyCampaign: makeStoryCampaign({
        activeCaseNumber: '002A',
        completedCaseNumbers: ['001A'],
        branchingChoices: completedBranching,
        nextStoryUnlockAt: futureIso,
        fullUnlock: true,
      }),
      progressOverrides: {
        premiumUnlocked: false,
        settings: { dailyPacingEnabled: true },
      },
    });
    const campaignTexts = getAllText(campaignUnlock.tree);
    expect(campaignTexts).not.toContain('NEXT CHAPTER UNLOCKS IN');
    expect(campaignTexts).toContain('CONTINUE INVESTIGATION');
    act(() => campaignUnlock.tree.unmount());
  });

  test('does NOT spawn its own expo-audio createAudioPlayer instance', () => {
    const { tree } = mountCaseFile();
    expect(mockCreateAudioPlayer).not.toHaveBeenCalled();
    act(() => tree.unmount());
    expect(mockCreateAudioPlayer).not.toHaveBeenCalled();
  });
});
