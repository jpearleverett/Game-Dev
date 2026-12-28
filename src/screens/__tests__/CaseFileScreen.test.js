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

  test('shows single jargon-free Screen 3 whisper before Clue 1, then renders per-case tools with ZERO phantom PURGE 1, >=40px pills, plain-English pre-map tooltips, smart overflow, and Daily bonus parity', () => {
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

    // Fresh Screen 3 (001A Scene 1 before micro-map): dramatic clean 1-line S03 ribbon (holds back 4 empty boxes at 0 clues!)
    expect(tree.root.findByProps({ testID: 'undermap-ready-strip' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 's03-investigation-strip' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'undermap-starter-hint' })).toBeTruthy();
    expect(getAllText(tree).join(' ')).toContain('INVESTIGATE THE SCENE · TAP UNDERLINED CLUES (0/4)');
    expect(tree.root.findAllByProps({ testID: 's03-inline-clue-dots' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'tool-pill-freeze' })).toHaveLength(0);
    expect(tree.root.findByProps({ testID: 'scene-progress-pill' })).toBeTruthy();
    expect(getAllText(tree)).toContain('SCENE 1/3 · MAP AFTER 3');

    // Header ? Help button opens Tactical Legend modal during prose and dismisses cleanly
    const helpBtn = tree.root.findByProps({ testID: 'casefile-help-btn' });
    expect(helpBtn.props.accessibilityRole).toBe('button');
    act(() => helpBtn.props.onPress());
    expect(tree.root.findByProps({ testID: 'casefile-help-modal' })).toBeTruthy();
    act(() => findButton(tree, 'Got It').props.onPress());
    expect(tree.root.findAllByProps({ testID: 'casefile-help-modal' })).toHaveLength(0);

    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    expect(reader.props.hideInitialCueStrip).toBe(true);

    // Pin Clue #1 (person -> FREEZE) while still in S03 Investigation Strip, then solve 3x3 SealMicroMap ->
    // seamlessly swaps into the 4 charged 48px grid tools with FREEZE 1/1 ONLY (ZERO phantom PURGE 1!)
    act(() => {
      reader.props.onExamineFragment({
        label: 'Benny',
        kind: 'person',
        phrase: 'Benny',
      });
      reader.props.onSealMicroMapComplete();
    });
    expect(tree.root.findAllByProps({ testID: 's03-investigation-strip' })).toHaveLength(0);
    const freezePill = tree.root.findByProps({ testID: 'tool-pill-freeze' });
    const purgePill = tree.root.findByProps({ testID: 'tool-pill-purge' });
    expect(freezePill.props.accessibilityLabel).toBe('FREEZE tool charged (1/1)');
    expect(purgePill.props.accessibilityLabel).toBe('PURGE tool uncharged (0/1)');
    // 3-line pills surface readable labels (BRIDGE/CLEAR/FREEZE/PURGE) AND micro clue categories (SYMBOL/PLACE/PERSON/PHENOM.)
    expect(getAllText(tree)).toContain('BRIDGE');
    expect(getAllText(tree)).toContain('CLEAR');
    expect(getAllText(tree)).toContain('FREEZE');
    expect(getAllText(tree)).toContain('PURGE');
    expect(tree.root.findByProps({ testID: 'tool-pill-cat-bridge' }).props.children).toBe('SYMBOL');
    expect(tree.root.findByProps({ testID: 'tool-pill-cat-clear' }).props.children).toBe('PLACE');
    expect(tree.root.findByProps({ testID: 'tool-pill-cat-freeze' }).props.children).toBe('PERSON');
    expect(tree.root.findByProps({ testID: 'tool-pill-cat-purge' }).props.children).toBe('PHENOM.');

    // Sticky tool bar pills meet mobile-safe >= 44px touch height
    const pillStyle = StyleSheet.flatten(
      typeof freezePill.props.style === 'function'
        ? freezePill.props.style({ pressed: false })
        : freezePill.props.style,
    );
    expect(pillStyle.minHeight).toBeGreaterThanOrEqual(44);

    // Tapping FREEZE pill explicitly states (1-lock cooldown)
    const tooltipNowSpy = jest.spyOn(Date, 'now').mockReturnValue(2000);
    act(() => {
      freezePill.props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'undermap-tool-tooltip' }).props.children).toContain('(1-lock cooldown)');

    // Tapping PURGE pill renders floating absolute popover with 44x44 close button, unified copy, and typographic → arrows
    act(() => {
      purgePill.props.onPress();
    });
    const popoverNode = tree.root.findByProps({ testID: 'undermap-tool-popover' });
    expect(StyleSheet.flatten(popoverNode.props.style).position).toBe('absolute');
    const tooltipNode = tree.root.findByProps({ testID: 'undermap-tool-tooltip' });
    expect(tooltipNode.props.children).toContain('PURGE · Cleanses Crimson Drift or rescues a claimed landmark.');
    expect(StyleSheet.flatten(tooltipNode.props.style).color).toBe('#F4F0FF');
    expect(getAllText(tree).join(' ')).toContain('Symbol → Bridge');
    const closePreviewBtn = findButton(tree, 'Close tool preview');
    const closePreviewStyle = StyleSheet.flatten(
      typeof closePreviewBtn.props.style === 'function'
        ? closePreviewBtn.props.style({ pressed: false })
        : closePreviewBtn.props.style,
    );
    expect(closePreviewStyle.width).toBeGreaterThanOrEqual(44);
    expect(closePreviewStyle.height).toBeGreaterThanOrEqual(44);

    // Floating popover auto-dismisses cleanly on scroll (> 20px), and deep scroll (> 120px) compacts header into 34px strip
    tooltipNowSpy.mockReturnValue(2300);
    const scrollView = tree.root.findAll((n) => typeof n.props?.onScroll === 'function')[0];
    act(() => {
      scrollView.props.onScroll({ nativeEvent: { contentOffset: { y: 35 } } });
    });
    expect(tree.root.findAllByProps({ testID: 'undermap-tool-tooltip' })).toHaveLength(0);
    act(() => {
      scrollView.props.onScroll({ nativeEvent: { contentOffset: { y: 180 } } });
    });
    expect(tree.root.findByProps({ testID: 'compact-tool-strip' })).toBeTruthy();
    // Scrolling back near top expands header cleanly
    act(() => {
      scrollView.props.onScroll({ nativeEvent: { contentOffset: { y: 10 } } });
    });
    expect(tree.root.findAllByProps({ testID: 'compact-tool-strip' })).toHaveLength(0);
    tooltipNowSpy.mockRestore();

    // Smart overflow via getFragmentToolGrant: 2nd person clue overflows cleanly into BRIDGE
    const overflowFb = reader.props.resolveClueToolFeedback({
      isFragment: true,
      isRevealed: false,
      kind: 'person',
      evidenceCard: 'Margot Perrin',
      phrase: 'Margot Perrin',
    });
    expect(overflowFb).toEqual({
      overflowTool: 'bridge',
      toolMaxed: false,
      allClueToolsFull: false,
      bonusRelayFromClues: false,
      isFirstBonusRelayClue: false,
      isFullDossierBonus: false,
      isFinalSceneOpen: false,
      remainingForDossier: 0,
      fullDossierBonusTool: null,
      capForTool: 1,
    });

    // Pinning Scene 1 clues reveals concise Scene 1 teaser
    act(() => {
      reader.props.onAnomalyProgress({
        found: 2,
        total: 2,
        openingFound: 2,
        openingTotal: 2,
        firstChoiceMade: false,
      });
    });
    expect(
      getAllText(tree).some((t) => t.includes('✦ Tools ready for The Under\u2011Map · tap to preview')),
    ).toBe(true);

    // Selecting Choice 1 ('methodical') AND Choice 2 ('relay_surge') + Full Dossier keeps ALL perks visible (never drops RELAY SURGE +2!)
    act(() => {
      reader.props.onFirstChoice('1A', 'methodical');
      reader.props.onSecondChoice({ path: '1A-2A', secondPrep: 'relay_surge' });
      reader.props.onComplete({ firstChoice: '1A', secondChoice: '2A' });
      reader.props.onAnomalyProgress({
        found: 5,
        total: 5,
        openingFound: 2,
        openingTotal: 2,
        firstChoiceMade: true,
      });
    });
    expect(tree.root.findByProps({ testID: 'story-banked-perks-strip' })).toBeTruthy();
    const perksText = getAllText(tree).join(' ');
    expect(perksText).toContain('+1 SIGNAL RELAY');
    expect(perksText).toContain('RELAY SURGE +2');
    expect(perksText).toContain('FULL DOSSIER · +1 RELAY ✓');

    act(() => tree.unmount());

    // Daily Drift banked bonus (+1) reflects 1:1 in preview pills right on CaseFileScreen (1/2 cap + +1D badge)
    const withBonus = mountCaseFile({
      storyCampaign: makeStoryCampaign({
        underMap: {
          fragments: [
            { id: 'f1', label: 'Seal', kind: 'symbol', caseNumber: '001A' },
            { id: 'f2', label: 'Exchange', kind: 'place', caseNumber: '001A' },
          ],
          nodes: [],
          theories: [],
          foil: { presence: 0 },
          pendingProbeBonus: 1,
        },
      }),
    });
    expect(
      withBonus.tree.root.findByProps({ testID: 'tool-pill-purge' }).props.accessibilityLabel,
    ).toContain('PURGE tool charged (1/2)');
    expect(getAllText(withBonus.tree)).toContain('PURGE +1D');
    act(() => withBonus.tree.unmount());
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

    // Under-Map tool strip is hidden cleanly on Part C Theory Board chapters
    expect(tree.root.findAllByProps({ testID: 'undermap-ready-strip' })).toHaveLength(0);

    // Consolidated Case Recap starts collapsed so opening art & prose sit immediately above the fold
    const toggle = tree.root.findByProps({ testID: 'case-recap-collapsible' });
    expect(tree.root.findAllByProps({ testID: 'case-recap-expanded-body' })).toHaveLength(0);
    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    expect(reader.props.hideHistoryStrip).toBe(true);
    expect(reader.props.mappedEchoTruths[0].nodeRef).toBe(freshPartBTruth);

    // Tapping a clue on Part C shows THEORY EVIDENCE PINNED (NOT +1 PURGE TOOL!)
    act(() => {
      reader.props.onObservationChange({
        phrase: 'black envelope',
        evidenceCard: 'Civic Seal',
        note: 'Matches the archive stamp.',
        kind: 'phenomenon',
        isFragment: true,
      });
    });
    expect(getAllText(tree)).toContain('THEORY EVIDENCE PINNED');
    expect(getAllText(tree)).not.toContain('PHENOMENON · +1 PURGE TOOL');

    // Completing Choice 2 on Part C does NOT render Under-Map Detective Deduction card
    act(() => {
      reader.props.onComplete({ firstChoice: '1A', secondChoice: '1A-2A', path: '1A-2A', evidence: [] });
    });
    expect(tree.root.findAllByProps({ testID: 'deduce-the-lead-card' })).toHaveLength(0);

    // Tapping expands and displays newest Part B mapped truth instead of stale Part A echo
    act(() => {
      toggle.props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'case-recap-expanded-body' })).toBeTruthy();
    expect(getAllText(tree).join(' ')).toContain(freshPartBTruth);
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

  test('docks flush bottom ObservationToast with primary, PURGE FULL · +1 CLEAR, ALL 4 TOOLS READY, Title Case titles, and Detective Note badges', () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const { tree } = mountCaseFile();
    const reader = tree.root.findByProps({ testID: 'branching-reader' });

    const kindExpectations = [
      ['symbol', 'SYMBOL · +1 BRIDGE TOOL'],
      ['place', 'PLACE · +1 CLEAR TOOL'],
      ['person', 'PERSON · +1 FREEZE TOOL'],
      ['phenomenon', 'PHENOMENON · +1 PURGE TOOL'],
    ];

    for (const [kind, expectedBadge] of kindExpectations) {
      act(() => {
        reader.props.onObservationChange({
          phrase: `phrase-${kind}`,
          evidenceCard: `Clue ${kind}`,
          note: `Detail for ${kind}.`,
          kind,
          isFragment: true,
          toolMaxed: false,
        });
      });
      expect(getAllText(tree)).toContain(expectedBadge);
    }

    // Overflow pill displays crystal-clear PHENOMENON · PURGE FULL → +1 CLEAR and normalizes all-lowercase titles
    act(() => {
      reader.props.onObservationChange({
        phrase: 'overflow-phrase',
        evidenceCard: 'dead gray smear',
        note: 'Overflows into an uncharged tool.',
        kind: 'phenomenon',
        isFragment: true,
        overflowTool: 'clear',
      });
    });
    expect(getAllText(tree)).toContain('PHENOMENON · PURGE FULL → +1 CLEAR');
    expect(getAllText(tree)).toContain('Dead Gray Smear');

    // Close button enforces >= 44px touch height
    const closeBtn = findButton(tree, 'Close clue note');
    const closeStyle = StyleSheet.flatten(
      typeof closeBtn.props.style === 'function'
        ? closeBtn.props.style({ pressed: false })
        : closeBtn.props.style,
    );
    expect(closeStyle.minHeight).toBeGreaterThanOrEqual(44);

    // Full Dossier final clue displays ✦ FULL DOSSIER · +1 BONUS RELAY; earlier maxed clue displays live countdown
    act(() => {
      reader.props.onObservationChange({
        phrase: 'fifth-clue-phrase',
        evidenceCard: 'Fifth Clue',
        note: 'Unlocks Full Dossier Signal Relay.',
        kind: 'place',
        isFragment: true,
        toolMaxed: true,
        allClueToolsFull: true,
        isFullDossierBonus: true,
        capForTool: 1,
      });
    });
    expect(getAllText(tree)).toContain('✦ FULL DOSSIER · +1 BONUS RELAY');

    // Pre-Scene-3 maxed clue shows truthful ALL 4 TOOLS ARMED framing (never premature countdown!)
    act(() => {
      reader.props.onObservationChange({
        phrase: 'scene2-clue-phrase',
        evidenceCard: 'Scene Two Clue',
        note: 'All four base tools armed.',
        kind: 'symbol',
        isFragment: true,
        toolMaxed: true,
        allClueToolsFull: true,
        isFullDossierBonus: false,
        isFinalSceneOpen: false,
        remainingForDossier: 1,
        capForTool: 1,
      });
    });
    expect(getAllText(tree)).toContain('ALL 4 ARMED · FULL DOSSIER');
    expect(tree.root.findByProps({ testID: 'obs-scroll-hint' }).props.children).toBe('Scroll to read on');

    // Final-scene maxed clue displays exact countdown
    act(() => {
      reader.props.onObservationChange({
        phrase: 'sixth-clue-phrase',
        evidenceCard: 'Sixth Clue',
        note: 'All four tools charged.',
        kind: 'symbol',
        isFragment: true,
        toolMaxed: true,
        allClueToolsFull: true,
        isFullDossierBonus: false,
        isFinalSceneOpen: true,
        remainingForDossier: 2,
        capForTool: 1,
      });
    });
    expect(getAllText(tree)).toContain('CLUE PINNED · 2 MORE FOR +1 BONUS RELAY');

    // Flush bottom drawer anchors at bottom: 0 with zero borderBottomRadius gap
    const toastCard = tree.root.findByProps({ testID: 'clue-observation-toast' });
    const cardStyle = StyleSheet.flatten(toastCard.props.style);
    expect(cardStyle.borderBottomLeftRadius).toBe(0);
    expect(cardStyle.borderBottomRightRadius).toBe(0);

    // Top 20px dark scroll-fade mask mounts below sticky header/tool strip
    const topFade = tree.root.findByProps({ testID: 'casefile-top-scroll-fade' });
    expect(StyleSheet.flatten(topFade.props.style).height).toBe(20);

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
    expect(getAllText(tree)).toContain('DETECTIVE NOTE · OPTIONAL');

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
    const recapCard = withPrior.tree.root.findByProps({ testID: 'noir-recap-card' });
    const recapStyle = StyleSheet.flatten(recapCard.props.style);
    expect(recapStyle.backgroundColor).toBe('#131622');
    expect(recapStyle.borderLeftColor).toBe('#C9A25B');
    expect(getAllText(withPrior.tree).join(' ')).toContain('Ray found cold wax');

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

  test('renders branch-aware 1-tap DETECTIVE DEDUCTION (deductionSealed on 1C never mentions November 28th), awards +1 specialty tool, and persists deductionBonusTool', () => {
    const deductionOpened = {
      prompt: 'Three clues sit on Ray blotter including November 28th.',
      bonusTool: 'bridge',
      options: [
        { id: 'right', label: 'Cold wax and November 28th timestamp', correct: true, reaction: 'Sharp call.' },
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

    // 1C sealed branch selects deductionSealed and NEVER mentions November 28th!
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
    expect(sealedText).toContain('frost-pressed border');
    expect(sealedText).toContain('+1 BONUS TOOL FOR A SHARP READ');
    expect(sealedText).not.toContain('November 28th');
    act(() => sealed.tree.unmount());

    // 1A opened branch selects deductionOpened, awards +1 BRIDGE, and persists deductionBonusTool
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
          deductionOpened,
          deductionSealed,
        },
      }),
      storyCampaign: makeStoryCampaign({
        startedAt: '2026-12-27T17:56:00.000Z',
      }),
    });

    // Not visible before Choice 2 completes
    expect(tree.root.findAllByProps({ testID: 'deduce-the-lead-card' })).toHaveLength(0);

    const reader = tree.root.findByProps({ testID: 'branching-reader' });
    act(() => {
      reader.props.onComplete({ firstChoice: '1A', secondChoice: '1A-2A', path: '1A-2A', evidence: [] });
    });

    expect(tree.root.findByProps({ testID: 'deduce-the-lead-card' })).toBeTruthy();

    act(() => {
      tree.root.findByProps({ testID: 'deduce-option-right' }).props.onPress();
    });
    expect(getAllText(tree).join(' ')).toContain('SHARP DEDUCTION · +1 BRIDGE EARNED');
    expect(tree.root.findByProps({ testID: 'tool-pill-bridge' }).props.accessibilityLabel).toBe('BRIDGE tool charged (1/2)');
    expect(globalThis.__DEAD_LETTERS_CASE_PERKS__['001A']).toMatchObject({
      deductionSolved: true,
      deductionBonusTool: 'bridge',
    });

    // Interactive CHOOSE YOUR EDGE specialist picker renders ALL 4 tools (+1 BRIDGE / +1 CLEAR / +1 FREEZE / +1 PURGE, >=44px)
    expect(tree.root.findByProps({ testID: 'deduction-choose-edge' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'deduction-edge-bridge' })).toBeTruthy();
    const clearEdgeBtn = tree.root.findByProps({ testID: 'deduction-edge-clear' });
    const freezeEdgeBtn = tree.root.findByProps({ testID: 'deduction-edge-freeze' });
    expect(tree.root.findByProps({ testID: 'deduction-edge-purge' })).toBeTruthy();
    const freezeEdgeStyle = StyleSheet.flatten(
      typeof freezeEdgeBtn.props.style === 'function'
        ? freezeEdgeBtn.props.style({ pressed: false })
        : freezeEdgeBtn.props.style,
    );
    expect(freezeEdgeStyle.minHeight).toBeGreaterThanOrEqual(44);
    act(() => {
      freezeEdgeBtn.props.onPress();
    });
    expect(getAllText(tree).join(' ')).toContain('SHARP DEDUCTION · +1 FREEZE EARNED');
    act(() => {
      clearEdgeBtn.props.onPress();
    });
    expect(getAllText(tree).join(' ')).toContain('SHARP DEDUCTION · +1 CLEAR EARNED');
    expect(globalThis.__DEAD_LETTERS_CASE_PERKS__['001A']).toMatchObject({
      deductionSolved: true,
      deductionBonusTool: 'clear',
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
    expect(['#121521', '#0F131E', 'rgba(18, 21, 33, 0.96)']).toContain(wrapStyle.backgroundColor);
    expect(['#D4A853', 'rgba(241,197,114,0.68)', 'rgba(241, 197, 114, 0.68)']).toContain(wrapStyle.borderColor);
    const toastTexts = getAllText(toastTree).join(' ');
    expect(toastTexts).toMatch(/ACHIEVEMENT.*·/);
    expect(toastTexts).toContain('The Map Takes Shape');

    // Must not inject a role="button" that shifts DOM button indices when auto-dismissing
    expect(
      toastTree.root.findAll((n) => n.props?.accessibilityRole === 'button'),
    ).toHaveLength(0);

    act(() => toastTree.unmount());
  });
});
