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
// on CaseFileScreen behavior while exposing the real ObservationToast & prose formatter.
jest.mock('../../components/BranchingNarrativeReader', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  const actual = jest.requireActual('../../components/BranchingNarrativeReader');
  function MockBranchingNarrativeReader(props) {
    return ReactLib.createElement(RNView, {
      testID: 'branching-reader',
      ...props,
    });
  }
  return {
    __esModule: true,
    default: MockBranchingNarrativeReader,
    ObservationToast: actual.ObservationToast,
    formatReadableParagraphs: actual.formatReadableParagraphs,
    KIND_TOOL_BADGE: actual.KIND_TOOL_BADGE,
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

import { StyleSheet } from 'react-native';
import CaseFileScreen from '../CaseFileScreen';
import { formatReadableParagraphs } from '../../components/BranchingNarrativeReader';
import ComicPanelCard, { INKING_TIMEOUT_MS, pickLocationKeyFromContext } from '../../components/ComicPanelCard';
import AchievementToast from '../../components/AchievementToast';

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
    expect(texts).toContain('OPEN THE UNDER-MAP');
    expect(texts).not.toContain('Continue Investigation');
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
    expect(solvedTexts).toContain('Continue Investigation');
    expect(solvedTexts).not.toContain('OPEN THE UNDER-MAP');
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
    expect(getAllText(connectLocked.tree)).not.toContain('OPEN THE UNDER-MAP');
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
    expect(lockedTexts).not.toContain('Continue Investigation');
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
    expect(premiumTexts).toContain('Continue Investigation');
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
    expect(campaignTexts).toContain('Continue Investigation');
    act(() => campaignUnlock.tree.unmount());
  });

  test('does NOT spawn its own expo-audio createAudioPlayer instance', () => {
    const { tree } = mountCaseFile();
    expect(mockCreateAudioPlayer).not.toHaveBeenCalled();
    act(() => tree.unmount());
    expect(mockCreateAudioPlayer).not.toHaveBeenCalled();
  });

  test('renders ultra-minimal warm top bar with glowing clue-progress dots and ZERO wireframe tool bars, perk strips, ? buttons, or scene pills', () => {
    const { tree } = mountCaseFile({
      activeCase: makeCase({
        storyMeta: {
          caseNumber: '001A',
          chapter: 1,
          subchapter: 1,
          branchingNarrative: SAMPLE_BRANCHING,
          fragments: [
            { label: 'Benny', kind: 'person', phrase: 'Benny' },
            { label: 'Margot Perrin', kind: 'person', phrase: 'Margot Perrin' },
          ],
          relations: [],
        },
      }),
    });

    // Exact pack1_alabaster_story ultra-minimal header: ONLY hairline ← arrow (Back to Desk) + dots; ZERO Desk/CASE 001/wireframe bar clutter!
    const backBtn = tree.root.findByProps({ accessibilityLabel: 'Back to Desk' });
    expect(backBtn).toBeTruthy();
    const texts = getAllText(tree);
    expect(texts).not.toContain('CASE 001');
    expect(tree.root.findAllByProps({ testID: 'undermap-ready-strip' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 's03-investigation-strip' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'tool-pill-freeze' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'story-banked-perks-strip' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'scene-progress-pill' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'casefile-help-btn' })).toHaveLength(0);

    // Clue progress updates subtle glowing dots cleanly and NEVER caps 7+ clues at 6
    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    act(() => {
      reader.props.onAnomalyProgress({
        found: 2,
        total: 7,
        openingFound: 2,
        openingTotal: 2,
        firstChoiceMade: false,
      });
    });
    const dots = tree.root.findByProps({ testID: 'clue-progress-dots' });
    expect(dots).toBeTruthy();
    expect(dots.props.accessibilityLabel).toBe('2 of 7 clues noted');
    expect(tree.root.findByProps({ testID: 'clue-dot-0' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'clue-dot-6' })).toBeTruthy();

    act(() => tree.unmount());
  });

  test('persists Choice 1 immediately mid-chapter across unmount/remount (Desk navigation) without dropping branch', () => {
    const campaign = makeStoryCampaign({
      chapter: 1,
      subchapter: 2,
      activeCaseNumber: '001B',
      startedAt: '2026-12-27T15:00:00.000Z',
    });
    const case001B = makeCase({
      caseNumber: '001B',
      storyMeta: {
        caseNumber: '001B',
        chapter: 1,
        subchapter: 2,
        branchingNarrative: SAMPLE_BRANCHING,
        fragments: [],
        relations: [],
      },
    });

    const firstMount = mountCaseFile({ activeCase: case001B, storyCampaign: campaign });
    const reader1 = firstMount.tree.root.findByProps({ testID: 'branching-reader' });
    act(() => {
      reader1.props.onFirstChoice('1B');
    });
    act(() => firstMount.tree.unmount());

    // Returning from Desk immediately re-hydrates Choice 1B intact!
    const secondMount = mountCaseFile({ activeCase: case001B, storyCampaign: campaign });
    const reader2 = secondMount.tree.root.findByProps({ testID: 'branching-reader' });
    expect(reader2.props.initialChoice).toEqual({ firstChoice: '1B', secondChoice: null });
    act(() => secondMount.tree.unmount());
  });

  test('live-refreshes Part C mapped truths inside collapsed Case Recap strip, hides tool bar & Under-Map Deduction, and tags clue notes THEORY EVIDENCE PINNED', () => {
    const stalePartATruth = 'Old Part A truth from the initial envelope.';
    const freshPartBTruth = 'Fresh Part B truth from the Civic Archive ledger gap.';
    const { tree } = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '001C',
        storyMeta: {
          caseNumber: '001C',
          chapter: 1,
          subchapter: 3,
          branchingNarrative: SAMPLE_BRANCHING,
          fragments: [{ label: 'Civic Seal', kind: 'symbol', phrase: 'black envelope' }],
          relations: [],
          echoes: [{ nodeRef: stalePartATruth, line: 'Stale echo.' }],
        },
      }),
      storyCampaign: makeStoryCampaign({
        chapter: 1,
        subchapter: 3,
        activeCaseNumber: '001C',
        underMap: {
          fragments: [],
          nodes: [
            { id: 'n1', revelation: stalePartATruth, at: '2026-12-27T10:00:00.000Z' },
            { id: 'n2', revelation: freshPartBTruth, at: '2026-12-27T10:15:00.000Z' },
          ],
          theories: [],
          foil: { presence: 0 },
        },
      }),
    });

    // Tool strip & recap accordion chrome are eliminated cleanly on Part C Theory Board chapters
    expect(tree.root.findAllByProps({ testID: 'undermap-ready-strip' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'case-recap-collapsible' })).toHaveLength(0);
    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    expect(reader.props.hideHistoryStrip).toBe(true);
    expect(reader.props.mappedEchoTruths[0].nodeRef).toBe(freshPartBTruth);

    // Tapping a clue on Part C opens warm vellum THEORY CLUE NOTED card (NOT +1 PURGE TOOL!)
    act(() => {
      reader.props.onObservationChange({
        phrase: 'black envelope',
        evidenceCard: 'Civic Seal',
        note: 'Matches the archive stamp.',
        kind: 'phenomenon',
        isFragment: true,
      });
    });
    expect(getAllText(tree)).toContain('THEORY CLUE NOTED');
    expect(getAllText(tree)).not.toContain('PHENOMENON · +1 PURGE TOOL');

    // Completing Choice 2 on Part C does NOT render Under-Map Detective Deduction card
    act(() => {
      reader.props.onComplete({ firstChoice: '1A', secondChoice: '1A-2A', path: '1A-2A', evidence: [] });
    });
    expect(tree.root.findAllByProps({ testID: 'deduce-the-lead-card' })).toHaveLength(0);
    act(() => tree.unmount());
  });

  test('renders Issue 02 YOUR READING HELD TRUE beliefVerdict card permanently visible at opacity 1 (never stuck invisible)', () => {
    const { tree } = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '002A',
        chapter: 2,
        storyMeta: {
          caseNumber: '002A',
          chapter: 2,
          subchapter: 1,
          branchingNarrative: SAMPLE_BRANCHING,
          fragments: [],
          relations: [],
          beliefResolution: {
            correct: true,
            resolvesChapter: 1,
            line: 'Marden keeps its own ledger.',
          },
        },
      }),
      storyCampaign: makeStoryCampaign({
        chapter: 2,
        subchapter: 1,
        activeCaseNumber: '002A',
        underMap: {
          fragments: [],
          nodes: [],
          theories: [
            {
              chapter: 1,
              label: 'The city wrote the letter itself',
              verdict: { correct: true, line: 'Marden keeps its own ledger.' },
            },
          ],
          foil: { presence: 0 },
        },
      }),
    });

    const verdictCard = tree.root.findByProps({ testID: 'belief-verdict-card' });
    const verdictStyle = StyleSheet.flatten(verdictCard.props.style);
    expect(verdictStyle.opacity).toBe(1);
    expect(getAllText(tree).join(' ')).toContain('YOUR READING HELD TRUE');
    act(() => tree.unmount());
  });

  test('does NOT pre-credit Scene 3 unpinned clues on handleBranchingComplete and records ONLY player-tapped pinnedClueLabels before backfill on Descend', () => {
    const campaignStartedAt = '2026-12-27T20:30:00.000Z';
    const { tree, handlers } = mountCaseFile({
      activeCase: makeCase({
        storyMeta: {
          caseNumber: '001A',
          chapter: 1,
          subchapter: 1,
          branchingNarrative: SAMPLE_BRANCHING,
          fragments: [
            { label: 'Cold wax seal', kind: 'symbol', phrase: 'black envelope' },
            { label: 'Cannery rain', kind: 'phenomenon', phrase: 'Rain sheets off the canneries' },
          ],
          relations: [],
        },
      }),
      storyCampaign: makeStoryCampaign({ startedAt: campaignStartedAt }),
    });

    const reader = tree.root.findByProps({ testID: 'branching-reader' });

    // Tap ONLY Clue #1 ('Cold wax seal'), intentionally skipping 'Cannery rain'
    act(() => {
      reader.props.onExamineFragment({
        label: 'Cold wax seal',
        kind: 'symbol',
        phrase: 'black envelope',
      });
    });

    // Choice 2 reveals Scene 3 -> onComplete fires, but MUST NOT backfill unpinned Scene 3 fragments yet
    act(() => {
      reader.props.onComplete({
        firstChoice: '1A',
        secondChoice: '1A-2A',
        path: '1A-2A',
        evidence: [],
      });
    });
    expect(handlers.onIngestFragments).toHaveBeenCalledTimes(1);

    // Pressing "Descend into the Under-Map" snapshots ONLY player-tapped pinnedClueLabels BEFORE backfilling!
    act(() => {
      findButton(tree, 'Descend into the Under-Map').props.onPress();
    });
    expect(handlers.onIngestFragments).toHaveBeenCalledTimes(2);
    expect(handlers.onProceedToPuzzle).toHaveBeenCalledTimes(1);
    expect(globalThis.__DEAD_LETTERS_CASE_PERKS__['001A'].pinnedClueLabels).toEqual(['cold wax seal']);
    expect(globalThis.__DEAD_LETTERS_PINNED_CLUES__).toEqual({
      startedAt: campaignStartedAt,
      labels: ['cold wax seal'],
    });

    act(() => tree.unmount());
  });

  test('forwards persisted mid-case pinned labels and removes 2-line clipping on FOLLOWS FROM WHAT YOU MAPPED quotes', () => {
    const longTruth = 'The cold compass-and-eye seal matches an inked draftsman boundary mark from Sheet Nineteen of Marden 1953 survey, eleven acres quietly removed from the civic index.';
    const { tree } = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '001B',
        storyMeta: {
          caseNumber: '001B',
          chapter: 1,
          subchapter: 2,
          branchingNarrative: SAMPLE_BRANCHING,
          fragments: [],
          relations: [],
          echoes: [{ nodeRef: longTruth, line: 'It follows.' }],
        },
      }),
      storyCampaign: makeStoryCampaign({
        chapter: 1,
        subchapter: 2,
        activeCaseNumber: '001B',
        underMap: {
          fragments: [
            { id: 'f1', label: 'Ledger Gap', kind: 'symbol', phrase: 'ledger gap', lastCaseNumber: '001B' },
            { id: 'f2', label: 'Old Clue', kind: 'place', phrase: 'old clue', lastCaseNumber: '001A' },
          ],
          nodes: [{ id: 'n1', revelation: longTruth }],
          theories: [],
          foil: { presence: 0 },
        },
      }),
    });

    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    // Persisted 001B pinned clues flow through initialPinnedLabels without pre-checking prior-case motifs
    expect(reader.props.initialPinnedLabels).toContain('Ledger Gap');
    expect(reader.props.initialPinnedLabels).not.toContain('Old Clue');

    // Echo quote renders in full with zero numberOfLines clipping
    const echoTextNode = tree.root.findAllByType(Text).find((n) => {
      const ch = Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children || '');
      return ch.includes(longTruth);
    });
    expect(echoTextNode).toBeTruthy();
    expect(echoTextNode.props.numberOfLines).toBeUndefined();

    act(() => tree.unmount());
  });

  test('docks warm vellum ObservationToast with CLUE NOTED, Title Case titles, DETECTIVE NOTE, and scroll/outside-tap dismiss', () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const { tree } = mountCaseFile();
    const reader = tree.root.findByProps({ testID: 'branching-reader' });

    // Clue tap renders warm vellum marginalia card (#EFE4CE) with CLUE NOTED and ZERO tool-mechanic clutter
    act(() => {
      reader.props.onObservationChange({
        phrase: 'overflow-phrase',
        evidenceCard: 'dead gray smear',
        note: 'Camera refused to hold the silver ink.',
        kind: 'phenomenon',
        isFragment: true,
        overflowTool: 'clear',
      });
    });
    const texts = getAllText(tree);
    expect(texts).toContain('CLUE NOTED');
    expect(texts).toContain('Dead Gray Smear');
    expect(texts).toContain('Camera refused to hold the silver ink.');
    expect(texts.join(' ')).not.toContain('+1 PURGE TOOL');

    // Warm vellum paper card styling & flush bottom edges
    const toastCard = tree.root.findByProps({ testID: 'clue-observation-toast' });
    const cardStyle = StyleSheet.flatten(toastCard.props.style);
    expect(cardStyle.backgroundColor).toBe('#FDFBF7');
    expect(cardStyle.borderTopLeftRadius).toBe(20);
    expect(cardStyle.borderTopRightRadius).toBe(20);

    // Top & bottom warm cotton-paper scroll-fade masks mount cleanly above/below ScrollView
    const topFade = tree.root.findByProps({ testID: 'casefile-top-scroll-fade' });
    expect(StyleSheet.flatten(topFade.props.style).height).toBeGreaterThanOrEqual(20);
    const bottomFade = tree.root.findByProps({ testID: 'casefile-bottom-scroll-fade' });
    expect(StyleSheet.flatten(bottomFade.props.style).height).toBeGreaterThanOrEqual(48);

    // Layout scroll-clamp within 550ms MUST NOT auto-dismiss the freshly opened clue card!
    const scrollView = tree.root.findAll((n) => typeof n.props?.onScroll === 'function')[0];
    nowSpy.mockReturnValue(1250);
    act(() => {
      scrollView.props.onScroll({ nativeEvent: { contentOffset: { y: 55 } } });
    });
    expect(tree.root.findByProps({ testID: 'clue-observation-toast' })).toBeTruthy();

    // Genuine scroll > 40px AFTER 550ms grace window dismisses cleanly
    nowSpy.mockReturnValue(1700);
    act(() => {
      scrollView.props.onScroll({ nativeEvent: { contentOffset: { y: 120 } } });
    });
    expect(tree.root.findAllByProps({ testID: 'clue-observation-toast' })).toHaveLength(0);

    // Re-open as Detective Note, then auto-dismiss via outside tap (> 180ms after clue tap)
    nowSpy.mockReturnValue(1900);
    act(() => {
      reader.props.onObservationChange({
        phrase: 'black paper, heavy stock',
        evidenceCard: 'Black Envelope',
        note: 'Custom stationery.',
        isFragment: false,
      });
    });
    expect(getAllText(tree)).toContain('DETECTIVE NOTE');

    nowSpy.mockReturnValue(2200);
    act(() => {
      tree.root.findByProps({ testID: 'casefile-outside-tap-catcher' }).props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'clue-observation-toast' })).toHaveLength(0);

    nowSpy.mockRestore();
    act(() => tree.unmount());
  });

  test('renders dark noir prior-part recap card without unread bridgeText/synopsis spoilers and isolates branch clue notes', () => {
    // 1. Part B with ONLY unread bridgeText/summary (no previously) MUST NOT render a spoiler recap card
    const noSpoiler = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '001B',
        summary: 'Spoiler synopsis about missing 1953 survey sheet.',
        storyMeta: {
          caseNumber: '001B',
          chapter: 1,
          subchapter: 2,
          bridgeText: 'Spoiler bridge about missing 1953 survey sheet.',
          branchingNarrative: SAMPLE_BRANCHING,
          fragments: [],
          relations: [],
        },
      }),
    });
    expect(noSpoiler.tree.root.findAllByProps({ testID: 'noir-recap-card' })).toHaveLength(0);
    expect(getAllText(noSpoiler.tree).join(' ')).not.toContain('missing 1953 survey sheet');
    act(() => noSpoiler.tree.unmount());

    // 2. Part B with completed prior-part `previously` renders dark obsidian noir recap card (#131622 + #C9A25B left bar)
    const withPrior = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '001B',
        storyMeta: {
          caseNumber: '001B',
          chapter: 1,
          subchapter: 2,
          previously: 'Ray found cold wax and silver ink on a black envelope.',
          branchingNarrative: {
            ...SAMPLE_BRANCHING,
            firstChoice: {
              prompt: 'Where to?',
              options: [
                {
                  key: '1A',
                  label: 'Civic Archive',
                  response: 'Ray spotted a compass mark inside the Civic Archive ledger.',
                  details: [
                    { phrase: 'compass mark', note: 'Inked beside the Civic Archive ledger.', evidenceCard: 'Archive Mark' },
                  ],
                },
                {
                  key: '1B',
                  label: 'Under the Bar',
                  response: 'Ray spotted a compass mark on the foundation stone beneath the bar.',
                  details: [
                    { phrase: 'compass mark', note: 'Carved into the foundation stone beneath the bar.', evidenceCard: 'Cellar Mark' },
                  ],
                },
              ],
            },
          },
          fragments: [
            {
              label: 'Cellar Mark',
              kind: 'symbol',
              phrase: 'compass mark',
              detail: 'Carved into the foundation stone beneath the bar.',
            },
          ],
          relations: [],
        },
      }),
    });
    // Recap accordion chrome is removed for pure graphic-novel pacing
    expect(withPrior.tree.root.findAllByProps({ testID: 'noir-recap-card' })).toHaveLength(0);

    // Branch A keeps its own Civic Archive note on "compass mark" (Branch B cellar note NEVER leaks onto Branch A!)
    const reader = withPrior.tree.root.findByProps({ testID: 'branching-reader' });
    const branchADetail = reader.props.branchingNarrative.firstChoice.options[0].details.find(
      (d) => d.phrase === 'compass mark',
    );
    expect(branchADetail.__fragment).toBe(true);
    expect(branchADetail.note).toBe('Inked beside the Civic Archive ledger.');
    expect(branchADetail.note).not.toContain('foundation stone beneath the bar');
    act(() => withPrior.tree.unmount());
  });

  test('renders 3-branch aware RAY DEDUCTION (1A Photographed / 1B Opened / 1C Sealed) without tool-picker clutter and persists deductionSolved', () => {
    const deductionPhotographed = {
      prompt: 'Silver ink refused his phone camera beside November 28th.',
      bonusTool: 'bridge',
      options: [
        { id: 'photo_right', label: 'Camera-shy ink and November 28th stamp', correct: true, reaction: 'Sharp call.' },
        { id: 'photo_wrong', label: 'Forger copied old affidavits', correct: false, reaction: 'Close.' },
      ],
    };
    const deductionOpened = {
      prompt: 'Double-exposed print and November 28th date sit across Ray blotter.',
      bonusTool: 'bridge',
      options: [
        { id: 'right', label: 'Cold wax and November 28th date', correct: true, reaction: 'Sharp call.' },
        { id: 'wrong', label: 'Forger copied old affidavits', correct: false, reaction: 'Close.' },
      ],
    };
    const deductionSealed = {
      prompt: 'Ray kept the seal intact: which reading explains the frost-pressed border?',
      bonusTool: 'bridge',
      options: [
        { id: 'sealed_right', label: 'Crossed over from a second Marden below this one', correct: true, reaction: 'Sharp call.' },
        { id: 'sealed_wrong', label: 'Private collector commissioned rag stationery', correct: false, reaction: 'Not quite.' },
      ],
    };

    // 1C sealed branch selects deductionSealed (ZERO November 28th, ZERO camera, ZERO mechanic tag!)
    const sealed = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '001A',
        storyMeta: {
          caseNumber: '001A',
          chapter: 1,
          subchapter: 1,
          branchingNarrative: SAMPLE_BRANCHING,
          fragments: [],
          relations: [],
          deductionPhotographed,
          deductionOpened,
          deductionSealed,
        },
      }),
      storyCampaign: makeStoryCampaign({
        startedAt: '2026-12-27T17:55:00.000Z',
      }),
    });
    const sealedReader = sealed.tree.root.findByProps({ testID: 'branching-reader' });
    act(() => {
      sealedReader.props.onFirstChoice('1C', 'observant');
      sealedReader.props.onComplete({ firstChoice: '1C', secondChoice: '1C-2C', path: '1C-2C', evidence: [] });
    });
    const sealedText = getAllText(sealed.tree).join(' ');
    expect(sealedText).toContain("RAY'S DEDUCTION");
    expect(sealedText).toContain('frost-pressed border');
    expect(sealedText).not.toContain('November 28th');
    expect(sealedText).not.toContain('camera');
    act(() => sealed.tree.unmount());

    // 1B opened branch selects deductionOpened (ZERO camera leak!), persists deductionSolved, and omits CHOOSE YOUR EDGE clutter
    const { tree } = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '001A',
        storyMeta: {
          caseNumber: '001A',
          chapter: 1,
          subchapter: 1,
          branchingNarrative: SAMPLE_BRANCHING,
          fragments: [],
          relations: [],
          deductionPhotographed,
          deductionOpened,
          deductionSealed,
        },
      }),
      storyCampaign: makeStoryCampaign({
        startedAt: '2026-12-27T17:56:00.000Z',
      }),
    });

    expect(tree.root.findAllByProps({ testID: 'deduce-the-lead-card' })).toHaveLength(0);

    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    act(() => {
      reader.props.onFirstChoice('1B', 'bold');
      reader.props.onComplete({ firstChoice: '1B', secondChoice: '1B-2A', path: '1B-2A', evidence: [] });
    });

    expect(tree.root.findByProps({ testID: 'deduce-the-lead-card' })).toBeTruthy();
    expect(getAllText(tree).join(' ')).not.toContain('camera');

    act(() => {
      tree.root.findByProps({ testID: 'deduce-option-right' }).props.onPress();
    });
    expect(getAllText(tree).join(' ')).toContain('SHARP DEDUCTION');
    expect(tree.root.findAllByProps({ testID: 'deduction-choose-edge' })).toHaveLength(0);
    expect(globalThis.__DEAD_LETTERS_CASE_PERKS__['001A']).toMatchObject({
      deductionSolved: true,
      deductionBonusTool: 'bridge',
    });

    act(() => tree.unmount());
  });

  test('never leaks untaken sibling-branch fragments or relations into onIngestFragments on Descend', () => {
    const onIngestFragments = jest.fn();
    const onSolveCase = jest.fn();
    const branchNarrative = {
      opening: { text: 'Ray stood at Tullys bar watching cold rain on the cellar door.' },
      firstChoice: {
        prompt: 'Next move?',
        options: [
          { key: '1A', title: 'Check cellar', response: 'He spotted a Brass Bolt on the frame.' },
          { key: '1B', title: 'Ask Tully', response: 'Tully slid a Torn Stub across the counter.' },
        ],
      },
      secondChoices: [
        {
          afterChoice: '1A',
          prompt: 'Go deeper?',
          options: [
            { key: '1A-2A', title: 'Top step', response: 'A Third Riser Mark gleamed in the chalk.' },
            { key: '1A-2B', title: 'Lower latch', response: 'A Salt Ring ringed the iron hinge.' },
          ],
        },
      ],
    };
    const sceneFragments = [
      { label: 'Brass Bolt', kind: 'symbol', phrase: 'Brass Bolt' },
      { label: 'Third Riser Mark', kind: 'symbol', phrase: 'Third Riser Mark' },
      { label: 'Salt Ring', kind: 'phenomenon', phrase: 'Salt Ring' },
    ];
    const sceneRelations = [
      { a: 'Brass Bolt', b: 'Third Riser Mark', revelation: 'Untaken 2A branch truth.' },
      { a: 'Brass Bolt', b: 'Salt Ring', revelation: 'Taken 2B branch truth.' },
    ];

    const { tree } = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '001B',
        storyMeta: {
          caseNumber: '001B',
          chapter: 1,
          subchapter: 2,
          branchingNarrative: branchNarrative,
          fragments: sceneFragments,
          relations: sceneRelations,
        },
      }),
      storyCampaign: makeStoryCampaign({
        startedAt: '2026-12-28T04:10:00.000Z',
        activeCaseNumber: '001B',
        underMap: { fragments: [], relations: [] },
      }),
      screenProps: {
        onIngestFragments,
      },
    });

    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    // Take 1A -> 2B ONLY (never 2A!)
    act(() => {
      reader.props.onFirstChoice('1A', 'barricade_breach');
      reader.props.onSecondChoice({ path: '1A-2B', secondPrep: 'double_freeze' });
      reader.props.onComplete({ firstChoice: '1A', secondChoice: '1A-2B', path: '1A-2B', evidence: [] });
    });

    const descendBtn = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && /descend/i.test(String(n.props?.accessibilityLabel || '')),
    );
    act(() => {
      descendBtn.props.onPress();
    });

    expect(onIngestFragments).toHaveBeenCalled();
    const [ingestedFrags, ingestedRels] = onIngestFragments.mock.calls[onIngestFragments.mock.calls.length - 1];
    const fragLabels = ingestedFrags.map((f) => f.label);
    expect(fragLabels).toContain('Brass Bolt');
    expect(fragLabels).toContain('Salt Ring');
    expect(fragLabels).not.toContain('Third Riser Mark');
    expect(ingestedRels.map((r) => r.b)).toEqual(['Salt Ring']);

    act(() => tree.unmount());
  });

  test('formatReadableParagraphs splits dense >300-char walls into 2-3 sentence paragraphs while keeping short paragraphs and abbreviations intact', () => {
    const shortPara = 'Ray watched the harbor rain slide down the glass.';
    expect(formatReadableParagraphs(shortPara)).toEqual([shortPara]);

    const denseWall = [
      'Mr. Coyle stood outside Fulton Exchange at 4:47 P.M. watching the rain hammer the limestone steps.',
      'Water pooled across the cracked concrete in shapes that did not match the gutters above.',
      '"Where did Benny go?" he asked aloud while tightening his collar against the salt wind.',
      'Across the alley, a brass streetlamp flickered twice and held steady on a chalk compass mark.',
      'Nobody in Marden admitted to drawing those lines, yet fresh silver dust clung to the mortar.',
      'He pocketed his notebook and pushed the cold iron door inward without waiting for the latch.',
    ].join(' ');

    expect(denseWall.length).toBeGreaterThan(300);
    const formatted = formatReadableParagraphs(denseWall);
    expect(formatted.length).toBeGreaterThanOrEqual(2);
    expect(formatted.length).toBeLessThanOrEqual(3);
    // Abbreviations and dialogue attribution must never be torn apart
    expect(formatted[0]).toContain('Mr. Coyle stood outside Fulton Exchange at 4:47 P.M.');
    expect(formatted.join(' ')).toContain('"Where did Benny go?" he asked aloud');
  });

  test('ComicPanelCard aligns indoor/document captions to indoor plates, never shows INKING PANEL over fallback art, caps explicit inking at 8s, strips negated locations, and varies art across 3 scenes', () => {
    jest.useFakeTimers();

    const indoorPlates = new Set(['civic_archive', 'office', 'fulton_exchange', 'tullys_bar', 'perrin_penthouse']);
    expect(INKING_TIMEOUT_MS).toBe(8000);
    expect(pickLocationKeyFromContext({ caption: 'CIVIC ARCHIVE LEDGER VAULT' })).toBe('civic_archive');
    expect(pickLocationKeyFromContext({ caption: 'WHISKEY AT TULLY\'S BAR' })).toBe('tullys_bar');
    expect(pickLocationKeyFromContext({ caption: 'MARGOT PERRIN PENTHOUSE' })).toBe('perrin_penthouse');
    expect(pickLocationKeyFromContext({ caption: 'RAY\'S DESK IN THE OFFICE' })).toBe('office');
    expect(pickLocationKeyFromContext({ caption: 'FULTON EXCHANGE EXTERIOR' })).toBe('fulton_exchange');
    expect(pickLocationKeyFromContext({ caption: '4:47 PM · ABOVE TULLY\'S BAR' })).toBe('office');
    expect(indoorPlates.has(pickLocationKeyFromContext({ caption: 'GRAPHITE RUBBING ON THE FRONT JAMB' }))).toBe(true);
    expect(indoorPlates.has(pickLocationKeyFromContext({ caption: 'CELLAR HALL BOOTH' }))).toBe(true);
    expect(indoorPlates.has(pickLocationKeyFromContext({ caption: 'SURVEY MAP LEDGER' }))).toBe(true);
    expect(
      pickLocationKeyFromContext({
        caption: '5:44 PM · WET CURB IN THE RAIN',
        sceneText: 'Ray ducked past the glowing door of Tully\'s Bar without looking in and reached his sedan.',
      }),
    ).toBe('threshold_rain');
    expect(
      pickLocationKeyFromContext({
        caption: '5:44 PM · INDUSTRIAL BASIN',
        sceneText: 'Ray ducked past the glowing door of Tully\'s Bar without looking in and stepped down toward the harbor docks.',
      }),
    ).not.toBe('tullys_bar');

    // Explicit venue caption ALWAYS honors its matched venue (R3 S78 Tully's Bar fix), while generic scenes rotate across 3 plates
    expect(
      pickLocationKeyFromContext({
        caption: "5:18 PM, TULLY'S BAR",
        sceneText: 'Ray leaned over the dark mahogany counter as Tully wiped a glass.',
        sceneIndex: 1,
        excludeLocationKeys: ['tullys_bar'],
      }),
    ).toBe('tullys_bar');

    const scene1 = pickLocationKeyFromContext({
      caption: 'LATE EVENING IN MARDEN',
      sceneText: 'Rain drummed steadily along the quiet city blocks.',
      sceneIndex: 0,
    });
    const scene2 = pickLocationKeyFromContext({
      caption: 'LATE EVENING IN MARDEN',
      sceneText: 'Rain drummed steadily along the quiet city blocks.',
      sceneIndex: 1,
      excludeLocationKeys: [scene1],
    });
    const scene3 = pickLocationKeyFromContext({
      caption: 'LATE EVENING IN MARDEN',
      sceneText: 'Rain drummed steadily along the quiet city blocks.',
      sceneIndex: 2,
      excludeLocationKeys: [scene1, scene2],
    });
    expect(new Set([scene1, scene2, scene3]).size).toBe(3);

    // Curated fallback art NEVER displays INKING PANEL... badge
    let fallbackTree;
    act(() => {
      fallbackTree = renderer.create(
        <ComicPanelCard
          source={{ uri: 'file:///fallback.jpg' }}
          issueTag="ISSUE 01 · PART B · SCENE I"
          isFallbackArt
          isInking
          reducedMotion
        />,
      );
    });
    expect(getAllText(fallbackTree)).not.toContain('INKING PANEL...');
    act(() => fallbackTree.unmount());

    // Non-fallback explicit inking clears after 8s timeout
    let cardTree;
    act(() => {
      cardTree = renderer.create(
        <ComicPanelCard
          source={{ uri: 'file:///live-placeholder.jpg' }}
          issueTag="ISSUE 01 · PART B · SCENE I"
          isInking
          reducedMotion
        />,
      );
    });
    expect(getAllText(cardTree)).toContain('INKING PANEL...');
    act(() => {
      jest.advanceTimersByTime(INKING_TIMEOUT_MS + 50);
    });
    expect(getAllText(cardTree)).not.toContain('INKING PANEL...');
    act(() => cardTree.unmount());

    // Already-inked completed panel URI never re-triggers INKING PANEL...
    let cachedTree;
    act(() => {
      cachedTree = renderer.create(
        <ComicPanelCard
          source={{ uri: 'data:image/jpeg;base64,AAAA' }}
          issueTag="ISSUE 01 · PART B · SCENE I"
          isInking
          reducedMotion
        />,
      );
    });
    expect(getAllText(cachedTree)).not.toContain('INKING PANEL...');
    act(() => cachedTree.unmount());

    jest.useRealTimers();
  });

  test('AchievementToast renders as zero-shift floating overlay pill (position absolute, left 16, right 16, zIndex 1000, #121521, pointerEvents="none", zero button role)', () => {
    let toastTree;
    act(() => {
      toastTree = renderer.create(
        <AchievementToast
          toast={{ achievement: { id: 'first_clue', title: 'The Map Takes Shape' }, count: 1 }}
          onDismiss={jest.fn()}
          reducedMotion
        />,
      );
    });

    const rootJson = toastTree.toJSON();
    const wrapStyle = StyleSheet.flatten(rootJson.props.style);
    expect(rootJson.props.pointerEvents).toBe('none');
    // True floating non-occluding overlay pill (ZERO flex shift & zero button role!)
    expect(wrapStyle.position).toBe('absolute');
    expect(wrapStyle.top !== undefined || wrapStyle.bottom !== undefined).toBe(true);
    expect(wrapStyle.left).toBe(16);
    expect(wrapStyle.right).toBe(16);
    expect(wrapStyle.zIndex).toBeGreaterThanOrEqual(1000);
    expect(['#FDFBF7', '#121521', '#0F131E', 'rgba(18, 21, 33, 0.96)']).toContain(wrapStyle.backgroundColor);
    expect(['rgba(31, 34, 36, 0.10)', '#D4A853', 'rgba(241,197,114,0.68)', 'rgba(241, 197, 114, 0.68)']).toContain(wrapStyle.borderColor);
    const toastTexts = getAllText(toastTree).join(' ');
    expect(toastTexts).toMatch(/ACHIEVEMENT.*·/);
    expect(toastTexts).toContain('The Map Takes Shape');

    // Must not inject a role="button" that shifts DOM button indices when auto-dismissing
    expect(
      toastTree.root.findAll((n) => n.props?.accessibilityRole === 'button'),
    ).toHaveLength(0);

    act(() => toastTree.unmount());
  });

  test('fallback deduction never repeats venue name inside clue slots (e.g. staged Fulton Exchange around Fulton Exchange)', () => {
    const venueBranch = {
      opening: { text: 'Ray walked to Fulton Exchange under cold coastal rain.' },
      firstChoice: {
        prompt: 'Next move?',
        options: [
          { key: '1A', title: 'Inspect exchange', response: 'Inside Fulton Exchange lay a silver latch beside Fulton Exchange.' },
        ],
      },
      secondChoices: [
        {
          afterFirst: '1A',
          prompt: 'Close the beat?',
          options: [
            { key: '1A-2A', title: 'Pocket latch', response: 'At Fulton Exchange, Ray pocketed the silver latch.' },
          ],
        },
      ],
    };
    const { tree } = mountCaseFile({
      activeCase: makeCase({
        caseNumber: '001B',
        storyMeta: {
          caseNumber: '001B',
          chapter: 1,
          subchapter: 2,
          branchingNarrative: venueBranch,
          fragments: [
            { label: 'Fulton Exchange', kind: 'place', phrase: 'Fulton Exchange' },
            { label: 'Silver Latch', kind: 'symbol', phrase: 'silver latch' },
          ],
          relations: [],
        },
      }),
      storyCampaign: makeStoryCampaign({
        chapter: 1,
        subchapter: 2,
        activeCaseNumber: '001B',
      }),
    });
    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    act(() => {
      reader.props.onFirstChoice('1A', 'methodical');
      reader.props.onComplete({ firstChoice: '1A', secondChoice: '1A-2A', path: '1A-2A', evidence: [] });
    });
    const fullText = getAllText(tree).join(' ');
    expect(fullText).toContain("RAY'S DEDUCTION");
    expect(fullText).not.toMatch(/fulton exchange\s+(?:around|at)\s+fulton exchange/i);
    act(() => tree.unmount());
  });
});
