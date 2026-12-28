import React from 'react';
import { Pressable, Text, View } from 'react-native';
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

jest.mock('../../context/GameContext', () => ({
  useGameStateOptional: () => ({ progress: { settings: { reducedMotion: true } } }),
}));

jest.mock('../../context/AudioContext', () => ({
  useAudioOptional: () => ({ playSelect: jest.fn() }),
}));

import DeskScreen from '../DeskScreen';

const CASE_001A = {
  id: 1,
  caseNumber: '001A',
  title: 'The Letter He Never Wrote',
};

function makeProgress(overrides = {}) {
  const storyOverrides = overrides.storyCampaign || {};
  const settingsOverrides = overrides.settings || {};
  const underMapOverrides = storyOverrides.underMap || {};
  return {
    premiumUnlocked: false,
    solvedCaseIds: [],
    ...overrides,
    settings: {
      reducedMotion: true,
      dailyPacingEnabled: false,
      ...settingsOverrides,
    },
    storyCampaign: {
      chapter: 1,
      subchapter: 1,
      activeCaseNumber: '001A',
      completedCaseNumbers: [],
      branchingChoices: [],
      completed: false,
      fullUnlock: false,
      nextStoryUnlockAt: null,
      underMap: {
        fragments: [
          { id: 'frag_symbol_wax', label: 'Wax Seal', kind: 'symbol', seen: 1 },
          { id: 'frag_place_fulton', label: 'Fulton Exchange', kind: 'place', seen: 1 },
        ],
        relations: [{ a: 'frag_symbol_wax', b: 'frag_place_fulton', revelation: 'Same seal.' }],
        nodes: [],
        theories: [],
        ...underMapOverrides,
      },
      ...storyOverrides,
    },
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

function findPressableWithText(tree, snippet) {
  const candidates = tree.root.findAll((node) => typeof node.props?.onPress === 'function');
  return candidates.find((node) => {
    const texts = node.findAllByType(Text).map((t) => {
      const ch = t.props.children;
      return Array.isArray(ch) ? ch.filter((c) => c != null && c !== false).join('') : String(ch ?? '');
    });
    return texts.some((txt) => txt.includes(snippet));
  });
}

function mountDesk(props = {}) {
  const handlers = {
    onStartCase: jest.fn(async () => ({ ok: true })),
    onOpenArchive: jest.fn(),
    onOpenStats: jest.fn(),
    onOpenSettings: jest.fn(),
    onOpenMenu: jest.fn(),
    onOpenStoryCampaign: jest.fn(),
    onOpenChapterSelect: jest.fn(),
    onOpenCaseBoard: jest.fn(),
    onOpenCodex: jest.fn(),
    onPickUpTrail: jest.fn(),
    onBribe: jest.fn(),
    onDrawDailyStir: jest.fn(),
    onViewEnding: jest.fn(),
    ...props,
  };
  let tree;
  act(() => {
    tree = renderer.create(
      <DeskScreen
        activeCase={CASE_001A}
        progress={makeProgress()}
        {...handlers}
      />,
    );
  });
  return { tree, handlers };
}

describe('DeskScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders active dossier 001A "The Letter He Never Wrote" as OPEN and draws daily stir on mount', () => {
    const { tree, handlers } = mountDesk();
    const texts = getAllText(tree);

    expect(texts).toContain('CASE 001 · A');
    expect(texts).toContain('The Letter He Never Wrote');
    expect(texts).toContain('OPEN');
    expect(texts).not.toContain('CLOSED');
    expect(texts).toContain('Open case file');
    expect(handlers.onDrawDailyStir).toHaveBeenCalledTimes(1);

    act(() => tree.unmount());
  });

  test('Story dossier does NOT show CLOSED when Daily solvedCaseIds contains [1]', () => {
    const progress = makeProgress({
      solvedCaseIds: [1],
      storyCampaign: {
        activeCaseNumber: '001A',
        completedCaseNumbers: [],
      },
    });
    const { tree } = mountDesk({ progress });
    const texts = getAllText(tree);

    expect(texts).toContain('OPEN');
    expect(texts).not.toContain('CLOSED');
    expect(texts).toContain('Open case file');
    expect(texts).not.toContain('Review the case file');

    act(() => tree.unmount());
  });

  test('shows countdown and bribe when locked by daily pacing, and hides both for premiumUnlocked and storyCampaign.fullUnlock', () => {
    const futureIso = new Date(Date.now() + 5 * 3600 * 1000).toISOString();

    // Locked state: no full unlock
    const lockedProgress = makeProgress({
      premiumUnlocked: false,
      settings: { dailyPacingEnabled: true },
      storyCampaign: {
        fullUnlock: false,
        nextStoryUnlockAt: futureIso,
      },
    });
    const locked = mountDesk({ progress: lockedProgress });
    const lockedTexts = getAllText(locked.tree);
    expect(lockedTexts.some((t) => t.includes('Next chapter unlocks in'))).toBe(true);
    expect(lockedTexts.some((t) => t.includes('Bribe the clerk to rush it'))).toBe(true);
    expect(lockedTexts).toContain('Pick up the trail');
    act(() => locked.tree.unmount());

    // Unlocked via premiumUnlocked
    const premiumProgress = makeProgress({
      premiumUnlocked: true,
      settings: { dailyPacingEnabled: true },
      storyCampaign: {
        fullUnlock: false,
        nextStoryUnlockAt: futureIso,
      },
    });
    const prem = mountDesk({ progress: premiumProgress });
    const premTexts = getAllText(prem.tree);
    expect(premTexts.some((t) => t.includes('Next chapter unlocks in'))).toBe(false);
    expect(premTexts.some((t) => t.includes('Bribe the clerk to rush it'))).toBe(false);
    expect(premTexts).toContain('Open case file');
    act(() => prem.tree.unmount());

    // Unlocked via storyCampaign.fullUnlock
    const campaignUnlockProgress = makeProgress({
      premiumUnlocked: false,
      settings: { dailyPacingEnabled: true },
      storyCampaign: {
        fullUnlock: true,
        nextStoryUnlockAt: futureIso,
      },
    });
    const camp = mountDesk({ progress: campaignUnlockProgress });
    const campTexts = getAllText(camp.tree);
    expect(campTexts.some((t) => t.includes('Next chapter unlocks in'))).toBe(false);
    expect(campTexts.some((t) => t.includes('Bribe the clerk to rush it'))).toBe(false);
    expect(campTexts).toContain('Open case file');
    act(() => camp.tree.unmount());
  });

  test('tapping CLUES opens Codex (onOpenCodex), BRANCH ARCHIVE opens Archive, and CHAPTERS opens ChapterSelect / StoryCampaign', () => {
    const { tree, handlers } = mountDesk();

    const cluesBtn = tree.root.findByProps({
      accessibilityRole: 'button',
      accessibilityLabel: '2 clues collected. Open Codex',
    });
    act(() => {
      cluesBtn.props.onPress();
    });
    expect(handlers.onOpenCodex).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenCaseBoard).not.toHaveBeenCalled();

    const branchArchiveBtn = tree.root.findByProps({ testID: 'desk-branch-archive-btn' });
    act(() => {
      branchArchiveBtn.props.onPress();
    });
    expect(handlers.onOpenArchive).toHaveBeenCalledTimes(1);

    const chapterBtn = tree.root.findByProps({
      accessibilityRole: 'button',
      accessibilityLabel: 'Chapter 1. Open campaign progress',
    });
    act(() => {
      chapterBtn.props.onPress();
    });
    expect(handlers.onOpenChapterSelect).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenStoryCampaign).not.toHaveBeenCalled();

    act(() => tree.unmount());

    // Fallback: when onOpenChapterSelect is absent, CHAPTERS opens StoryCampaign
    const fallback = mountDesk({ onOpenChapterSelect: undefined });
    const fallbackChapterBtn = fallback.tree.root.findByProps({
      accessibilityRole: 'button',
      accessibilityLabel: 'Chapter 1. Open campaign progress',
    });
    act(() => {
      fallbackChapterBtn.props.onPress();
    });
    expect(fallback.handlers.onOpenStoryCampaign).toHaveBeenCalledTimes(1);
    act(() => fallback.tree.unmount());
  });

  test('post-game CLOSED state renders "Revisit the ending" and invokes onViewEnding', async () => {
    const completedProgress = makeProgress({
      storyCampaign: {
        chapter: 12,
        subchapter: 3,
        activeCaseNumber: '012C',
        completed: true,
        completedCaseNumbers: ['012C'],
      },
    });
    const { tree, handlers } = mountDesk({
      activeCase: { id: 36, caseNumber: '012C', title: 'The Last Letter' },
      progress: completedProgress,
    });
    const texts = getAllText(tree);

    expect(texts).toContain('CLOSED');
    expect(texts).toContain('Revisit the ending');

    const cta = findPressableWithText(tree, 'Revisit the ending');
    expect(cta).toBeTruthy();
    await act(async () => {
      await cta.props.onPress();
    });
    expect(handlers.onViewEnding).toHaveBeenCalledTimes(1);
    expect(handlers.onStartCase).not.toHaveBeenCalled();

    act(() => tree.unmount());
  });

  test('generation error renders visible retry banner and retrying clears the error on recovery', async () => {
    const onStartCase = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'Proxy timed out generating 001B.' })
      .mockResolvedValueOnce({ ok: true });

    const { tree } = mountDesk({ onStartCase });
    const primaryBtn = findPressableWithText(tree, 'Open case file');
    expect(primaryBtn).toBeTruthy();

    await act(async () => {
      await primaryBtn.props.onPress();
    });

    const errorTexts = getAllText(tree);
    expect(errorTexts).toContain('Proxy timed out generating 001B.');
    expect(errorTexts).toContain('RETRY');

    const retryBtn = tree.root.findByProps({
      accessibilityRole: 'button',
      accessibilityLabel: 'Retry opening case file',
    });
    await act(async () => {
      await retryBtn.props.onPress();
    });

    expect(onStartCase).toHaveBeenCalledTimes(2);
    expect(getAllText(tree)).not.toContain('Proxy timed out generating 001B.');

    act(() => tree.unmount());
  });

  test('renders native-only desk-native-build-badge on native and omits it completely on Web', () => {
    const { Platform } = require('react-native');
    const prevOS = Platform.OS;
    try {
      Platform.OS = 'android';
      const nativeMount = mountDesk();
      const badge = nativeMount.tree.root.findByProps({ testID: 'desk-native-build-badge' });
      expect(String(badge.props.children)).toMatch(/^BUILD B19/);
      act(() => nativeMount.tree.unmount());

      Platform.OS = 'web';
      const webMount = mountDesk();
      expect(webMount.tree.root.findAllByProps({ testID: 'desk-native-build-badge' })).toHaveLength(0);
      act(() => webMount.tree.unmount());
    } finally {
      Platform.OS = prevOS;
    }
  });
});
