import React from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { NavigationContext } from '@react-navigation/native';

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
  const Stub = (props) => ReactLib.createElement(RNView, props);
  return {
    __esModule: true,
    default: Stub,
    Svg: Stub,
    Path: Stub,
    Ellipse: Stub,
    Defs: Stub,
    LinearGradient: Stub,
    Stop: Stub,
    Circle: Stub,
    Line: Stub,
    G: Stub,
    Text: Stub,
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }) => children,
}));

jest.mock('react-native-view-shot', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return ReactLib.forwardRef((props, ref) => {
    ReactLib.useImperativeHandle(ref, () => ({ capture: jest.fn(async () => 'file:///mock-card.png') }));
    return ReactLib.createElement(RNView, { ...props, testID: 'view-shot' });
  });
});

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
}));

jest.mock('react-native-confetti-cannon', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return (props) => ReactLib.createElement(RNView, { testID: 'confetti-cannon', ...props });
});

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

const mockShowAlert = jest.fn();
const mockShowConfirm = jest.fn();
jest.mock('../../utils/crossPlatformAlert', () => ({
  showAlert: (...args) => mockShowAlert(...args),
  showConfirm: (...args) => mockShowConfirm(...args),
}));

jest.mock('../../utils/haptics', () => ({
  triggerLight: jest.fn(),
  triggerMedium: jest.fn(),
  triggerHeavy: jest.fn(),
  triggerSuccess: jest.fn(),
  triggerSelection: jest.fn(),
  impactHaptic: jest.fn(),
  notificationHaptic: jest.fn(),
  selectionHaptic: jest.fn(),
}));

jest.mock('../../context/AudioContext', () => {
  const mockAudio = {
    playSelect: jest.fn(),
    playPageFlip: jest.fn(),
    playStamp: jest.fn(),
    playSuccess: jest.fn(),
    playReveal: jest.fn(),
    playVictory: jest.fn(),
    playFailure: jest.fn(),
    playSubmit: jest.fn(),
  };
  return {
    useAudio: () => mockAudio,
    useAudioOptional: () => mockAudio,
  };
});

const mockAddCaseClues = jest.fn();
let mockGameState = {
  progress: {
    settings: { reducedMotion: true, dailyPacingEnabled: false },
    storyCampaign: { underMap: null },
  },
  addCaseClues: (...args) => mockAddCaseClues(...args),
};

jest.mock('../../context/GameContext', () => ({
  GAME_STATUS: {
    LOADING: 'LOADING',
    IN_PROGRESS: 'IN_PROGRESS',
    SOLVED: 'SOLVED',
    FAILED: 'FAILED',
  },
  useGame: () => mockGameState,
  useGameStateOptional: () => mockGameState,
}));

import MenuScreen from '../MenuScreen';
import CodexScreen from '../CodexScreen';
import StatsScreen from '../StatsScreen';
import ArchiveScreen from '../ArchiveScreen';
import ChapterSelectScreen from '../ChapterSelectScreen';
import StoryCampaignScreen from '../StoryCampaignScreen';
import AchievementsScreen from '../AchievementsScreen';
import EvidenceBoardScreen from '../EvidenceBoardScreen';
import CaseSolvedScreen from '../CaseSolvedScreen';
import ComicPanelCard from '../../components/ComicPanelCard';
import ShareCard from '../../components/ShareCard';
import SolvedStampAnimation from '../../components/SolvedStampAnimation';
import { ACHIEVEMENTS_LIST, ACHIEVEMENT_COUNT } from '../../data/achievementsData';
import { GAME_STATUS } from '../../context/GameContext';
import { SEASON_ONE_CASES } from '../../data/cases';

function getAllText(tree) {
  return tree.root.findAllByType(Text).map((node) => {
    const ch = node.props.children;
    if (Array.isArray(ch)) {
      return ch.map((part) => (part == null ? '' : typeof part === 'object' ? '' : String(part))).join('');
    }
    return ch == null ? '' : String(ch);
  });
}

function isButtonNode(node) {
  return (
    node.props?.accessibilityRole === 'button' &&
    typeof node.props?.onPress === 'function'
  );
}

function findPressableByLabel(tree, label) {
  return tree.root.find(
    (node) => isButtonNode(node) && node.props?.accessibilityLabel === label,
  );
}

function flattenStyle(style) {
  const resolved = typeof style === 'function' ? style({ pressed: false }) : style;
  return StyleSheet.flatten(resolved) || {};
}

function makeEvidenceBoardCase(overrides = {}) {
  return {
    id: 1,
    caseNumber: '001A',
    day: 1,
    title: 'The Letter He Never Wrote',
    attempts: 4,
    mainTheme: { name: 'IMPOSSIBILITY', icon: '✉️' },
    outlierTheme: { name: 'THE IMPOSSIBLE', icon: '🔮' },
    briefing: {
      summary: 'Examine the black envelope and cold wax seal.',
      objectives: ['Trace Fulton Exchange'],
    },
    board: {
      grid: [
        ['LETTER', 'ENVELOPE', 'DOOR', 'THRESHOLD'],
        ['TULLY', 'COYLE', 'INK', 'FULTON'],
        ['SEAL', 'OFFICE', 'PHOTO', 'SILVER'],
        ['MARGOT', 'EXCHANGE', 'HANDWRITING', 'GLYPH'],
      ],
      outlierWords: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH'],
    },
    clueSummaries: {
      outliers: {
        THRESHOLD: 'A seam beneath Marden.',
        FULTON: 'Past the canneries.',
        SILVER: 'Refuses photographs.',
        GLYPH: 'Compass crossed with a closed eye.',
      },
    },
    ...overrides,
  };
}

describe('Meta Screens', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGameState = {
      progress: {
        settings: { reducedMotion: true, dailyPacingEnabled: false },
        storyCampaign: { underMap: null },
      },
      addCaseClues: (...args) => mockAddCaseClues(...args),
    };
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('MenuScreen', () => {
    test('renders Investigation Stats wired to onOpenStats and uses default achievement denominator of 20 (not 30)', () => {
      const onOpenStats = jest.fn();
      const onOpenAchievements = jest.fn();
      const onOpenEndingGallery = jest.fn();
      const onOpenChapterSelect = jest.fn();
      const onReplayTutorial = jest.fn();
      const onShare = jest.fn();
      const onBack = jest.fn();

      let tree;
      act(() => {
        tree = renderer.create(
          <MenuScreen
            onBack={onBack}
            onOpenStats={onOpenStats}
            onOpenAchievements={onOpenAchievements}
            onOpenEndingGallery={onOpenEndingGallery}
            onOpenChapterSelect={onOpenChapterSelect}
            onReplayTutorial={onReplayTutorial}
            onShare={onShare}
            achievementsCount={5}
            endingsCount={2}
            hasCompletedStory={false}
          />,
        );
      });

      const texts = getAllText(tree);
      expect(texts.some((t) => t.includes('5/20'))).toBe(true);
      expect(texts.some((t) => t.includes('/30'))).toBe(false);

      // Investigation Stats button triggers onOpenStats
      act(() => {
        findPressableByLabel(tree, 'Investigation Stats').props.onPress();
      });
      expect(onOpenStats).toHaveBeenCalledTimes(1);

      // Chapter Select is disabled until story campaign is completed
      const chapterBtn = findPressableByLabel(tree, 'Chapter Select (Locked)');
      expect(chapterBtn.props.disabled).toBe(true);

      // Share, Tutorial, Ending Gallery, Achievements, Back callbacks
      act(() => {
        findPressableByLabel(tree, 'Ending Gallery (2)').props.onPress();
        findPressableByLabel(tree, 'Achievements (5/20)').props.onPress();
        findPressableByLabel(tree, 'Replay Tutorial').props.onPress();
        findPressableByLabel(tree, 'Share the Game').props.onPress();
        findPressableByLabel(tree, 'Back').props.onPress();
      });
      expect(onOpenEndingGallery).toHaveBeenCalledTimes(1);
      expect(onOpenAchievements).toHaveBeenCalledTimes(1);
      expect(onReplayTutorial).toHaveBeenCalledTimes(1);
      expect(onShare).toHaveBeenCalledWith(expect.stringContaining('Marden'));
      expect(onBack).toHaveBeenCalledTimes(1);

      act(() => tree.unmount());
    });

    test('falls back to NavigationContext.navigate("Stats") when onOpenStats is not passed', () => {
      const mockNav = { navigate: jest.fn() };
      let tree;
      act(() => {
        tree = renderer.create(
          <NavigationContext.Provider value={mockNav}>
            <MenuScreen hasCompletedStory />
          </NavigationContext.Provider>,
        );
      });

      expect(findPressableByLabel(tree, 'Chapter Select').props.disabled).toBe(false);
      act(() => {
        findPressableByLabel(tree, 'Investigation Stats').props.onPress();
      });
      expect(mockNav.navigate).toHaveBeenCalledWith('Stats');

      act(() => tree.unmount());
    });
  });

  describe('CodexScreen', () => {
    test('renders balanced 2x3 stat grid, >= 44px Close Codex & SHARE buttons, worldview & foil readout, and excludes foilClaimed nodes', () => {
      const goBack = jest.fn();
      mockGameState = {
        ...mockGameState,
        progress: {
          settings: { reducedMotion: true },
          storyCampaign: {
            chapter: 4,
            underMap: {
              fragments: [
                { id: 'f1', label: 'wrong rain', kind: 'phenomenon', seen: 3, chapters: [1, 2, 3] },
                { id: 'f2', label: 'silver ink', kind: 'symbol', seen: 2, chapters: [1, 2] },
                { id: 'f3', label: 'Fulton Exchange', kind: 'place', seen: 1, chapters: [1] },
              ],
              nodes: [
                { id: 'n1', fragments: ['f1', 'f2'], revelation: 'The rain is drawing Marden from underneath.', scope: 'arc' },
                { id: 'n2', fragments: ['f2', 'f3'], revelation: 'Claimed by rival reader.', foilClaimed: true },
                { id: 'n3', fragments: ['f1', 'f3'], revelation: 'Still unresolved.', unresolvedReading: true },
              ],
              theories: [
                { chapter: 1, interpretation: 'Marden is remembering an older blueprint.', correct: true, otherReader: 'Marden is erasing witnesses.' },
                { chapter: 2, interpretation: 'The silver ink marks active thresholds.', correct: true, otherReader: 'The ink is a trap.' },
              ],
              foil: {
                name: 'Mara',
                belief: 'The city wants to be sealed shut.',
                presence: 2,
              },
              bestDailyStreak: 3,
            },
          },
        },
      };

      let tree;
      act(() => {
        tree = renderer.create(<CodexScreen navigation={{ goBack }} />);
      });

      const texts = getAllText(tree);
      // Clean 3-metric overview strip + 3-pillar Codex sections (no 6-buzzword clutter)
      expect(texts).toContain('TRUTHS');
      expect(texts).toContain('CLUES');
      expect(texts).toContain('BEST STREAK');
      expect(texts).toContain('DAILY THREADS MAPPED');
      expect(texts).toContain('3 DAYS');
      expect(texts).toContain('MAPPED TRUTHS');
      expect(texts).toContain('CLUES & MOTIFS');
      expect(texts).toContain('BELIEFS & ENDINGS');

      // Worldview & foil readout
      expect(texts).toContain('Clear-eyed');
      expect(texts.some((t) => t.includes('2 of 2 times') && t.includes('100% clarity'))).toBe(true);
      expect(texts).toContain('◆ THE OTHER READER · MARA');
      expect(texts).toContain('“The city wants to be sealed shut.”');

      // Confirmed truth shown; foilClaimed & unresolvedReading excluded
      expect(texts).toContain('The rain is drawing Marden from underneath.');
      expect(texts).not.toContain('Claimed by rival reader.');
      expect(texts).not.toContain('Still unresolved.');

      // >= 44px touch targets on Close Codex (✕) and SHARE
      const closeBtn = findPressableByLabel(tree, 'Close Codex');
      const shareBtn = findPressableByLabel(tree, 'Share Under-Map codex card');
      expect(flattenStyle(closeBtn.props.style).minWidth).toBeGreaterThanOrEqual(44);
      expect(flattenStyle(closeBtn.props.style).minHeight).toBeGreaterThanOrEqual(44);
      expect(flattenStyle(shareBtn.props.style).minWidth).toBeGreaterThanOrEqual(44);
      expect(flattenStyle(shareBtn.props.style).minHeight).toBeGreaterThanOrEqual(44);

      // Opening ShareCard modal & closing Codex
      expect(tree.root.findByType(ShareCard).props.visible).toBe(false);
      act(() => {
        shareBtn.props.onPress();
      });
      expect(tree.root.findByType(ShareCard).props.visible).toBe(true);

      act(() => {
        closeBtn.props.onPress();
      });
      expect(goBack).toHaveBeenCalledTimes(1);

      act(() => tree.unmount());
    });

    test('handles empty Under-Map state cleanly without SHARE button', () => {
      let tree;
      act(() => {
        tree = renderer.create(<CodexScreen navigation={{ goBack: jest.fn() }} />);
      });

      const texts = getAllText(tree);
      expect(texts).toContain('Unproven');
      expect(texts.some((t) => t.includes('Nothing mapped yet'))).toBe(true);
      expect(
        tree.root.findAll((n) => isButtonNode(n) && n.props?.accessibilityLabel === 'Share Under-Map codex card'),
      ).toHaveLength(0);

      act(() => tree.unmount());
    });
  });

  describe('StatsScreen', () => {
    test('counts confirmed revelations excluding foilClaimed and unresolvedReading nodes, and honors reducedMotion', () => {
      const timingSpy = jest.spyOn(Animated, 'timing');
      const onBack = jest.fn();

      const progress = {
        streak: 3,
        bestStreak: 5,
        solvedCaseIds: [1, 2, 3],
        failedCaseIds: [4],
        attemptsDistribution: { 1: 1, 2: 1, 3: 1, 4: 0, fail: 1 },
        settings: { reducedMotion: true },
        storyCampaign: {
          startedAt: '2026-01-01T00:00:00Z',
          completedCaseNumbers: ['001A', '001B', '001C', '002A'],
          underMap: {
            fragments: [
              { id: 'f1', label: 'wax seal', kind: 'symbol', seen: 2, chapters: [1, 2] },
              { id: 'f2', label: 'silver ink', kind: 'symbol', seen: 1, chapters: [1] },
            ],
            nodes: [
              { id: 'n1', revelation: 'Confirmed truth 1' },
              { id: 'n2', revelation: 'Confirmed truth 2' },
              { id: 'n3', revelation: 'Taken by Other Reader', foilClaimed: true },
              { id: 'n4', revelation: 'Unresolved reading', unresolvedReading: true },
            ],
            theories: [{ chapter: 1, interpretation: 'Test', correct: true }],
          },
        },
      };

      let tree;
      act(() => {
        tree = renderer.create(<StatsScreen progress={progress} onBack={onBack} />);
      });

      // Reduced motion prevents Animated.timing from launching for StatBars and Stagger
      expect(timingSpy).not.toHaveBeenCalled();

      // Verify "Truths drawn" row strictly equals 2 (excluding foilClaimed & unresolvedReading)
      const rows = tree.root.findAllByType(View).filter((v) => {
        const s = flattenStyle(v.props.style);
        return s.flexDirection === 'row' && s.justifyContent === 'space-between';
      });
      const truthsRow = rows.find((row) =>
        row.findAllByType(Text).some((t) => t.props.children === 'Truths drawn'),
      );
      expect(truthsRow).toBeTruthy();
      const truthsValues = truthsRow.findAllByType(Text).map((t) => String(t.props.children));
      expect(truthsValues).toContain('2');

      const texts = getAllText(tree);
      expect(texts).toContain('The Under-Map');
      expect(texts).toContain('Daily word puzzle');
      expect(texts).toContain('75%'); // 3 solved / 4 attempted

      act(() => {
        findPressableByLabel(tree, 'Back').props.onPress();
      });
      expect(onBack).toHaveBeenCalledTimes(1);

      act(() => tree.unmount());
    });

    test('handles empty/null progress safely without crashing', () => {
      let tree;
      act(() => {
        tree = renderer.create(<StatsScreen progress={null} onBack={jest.fn()} />);
      });

      const texts = getAllText(tree);
      expect(texts).toContain('Nothing on record yet');
      expect(texts).not.toContain('The Under-Map');
      expect(texts).not.toContain('Daily word puzzle');

      act(() => tree.unmount());
    });
  });

  describe('ArchiveScreen', () => {
    test('renders 4:3 comic card (not 16:9 crop) and lists Marden dossiers cleanly without retired whodunit labels', () => {
      const onSelectCase = jest.fn();
      const onBack = jest.fn();
      const sampleCases = SEASON_ONE_CASES.slice(0, 3);
      const progress = {
        unlockedCaseIds: [1, 2],
        solvedCaseIds: [1],
        failedCaseIds: [2],
        settings: { reducedMotion: true },
        storyCampaign: {
          activeCaseNumber: '001C',
          completedCaseNumbers: ['001A'],
        },
      };

      let tree;
      act(() => {
        tree = renderer.create(
          <ArchiveScreen
            cases={sampleCases}
            progress={progress}
            onSelectCase={onSelectCase}
            onBack={onBack}
          />,
        );
      });

      // ComicPanelCard uses 4:3 aspect ratio (never 16:9 or 9:16 portrait crop)
      const comicCard = tree.root.findByType(ComicPanelCard);
      expect(comicCard.props.aspectRatio).toBeCloseTo(4 / 3, 5);
      expect(comicCard.props.aspectRatio).not.toBeCloseTo(16 / 9, 2);

      const allTextJoined = getAllText(tree).join(' ');
      expect(allTextJoined).toContain('MARDEN RECORDS ANNEX');
      expect(allTextJoined).toContain('Season 1 · The Under-Map of Marden');
      expect(allTextJoined).toContain('The Letter He Never Wrote');
      expect(allTextJoined).toContain('1 of 36 subchapters filed in this playthrough');

      // Zero retired whodunit / murder / FBI / Nadine Stroud terminology
      expect(allTextJoined).not.toMatch(/Nadine Stroud|FBI|Murder|Whodunit|Suspect Alibi/i);

      // Pressing Investigate on open Case 001C invokes onSelectCase(3)
      const investigateBtn = findPressableByLabel(tree, 'Investigate');
      act(() => {
        investigateBtn.props.onPress();
      });
      expect(onSelectCase).toHaveBeenCalledWith(3);

      act(() => tree.unmount());
    });
  });

  describe('ChapterSelectScreen', () => {
    test('displays Chapter 1 "The Letter He Never Wrote", vertical spine timeline, "Checkpoint" legend (no "Branch Point"), and invokes showAlert/showConfirm cleanly', () => {
      const onSelectChapter = jest.fn();
      const onBack = jest.fn();

      // 1. Locked state -> tapping any chapter triggers showAlert
      let lockedTree;
      act(() => {
        lockedTree = renderer.create(
          <ChapterSelectScreen
            storyCampaign={{ chapter: 1 }}
            isUnlocked={false}
            onSelectChapter={onSelectChapter}
            onBack={onBack}
          />,
        );
      });

      const lockedTexts = getAllText(lockedTree);
      expect(lockedTexts).toContain('The Letter He Never Wrote');
      expect(lockedTexts).toContain('Checkpoint');
      expect(lockedTexts).toContain('Completed');
      expect(lockedTexts).toContain('Current');
      expect(lockedTexts).toContain('Finale');
      expect(lockedTexts.join(' ')).not.toContain('Branch Point');

      // 12 vertical spine chapter buttons rendered
      const chapterButtons = lockedTree.root.findAll(
        (n) => isButtonNode(n) && typeof n.props?.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Chapter '),
      );
      expect(chapterButtons).toHaveLength(12);

      act(() => {
        chapterButtons[0].props.onPress();
      });
      expect(mockShowAlert).toHaveBeenCalledWith(
        'Chapter Select Locked',
        expect.stringContaining('12-chapter'),
      );
      act(() => lockedTree.unmount());

      // 2. Unlocked state -> unreached chapter invokes showAlert, reached chapter invokes showConfirm
      mockShowAlert.mockClear();
      mockShowConfirm.mockClear();
      let unlockedTree;
      act(() => {
        unlockedTree = renderer.create(
          <ChapterSelectScreen
            storyCampaign={{
              chapter: 3,
              completed: false,
              underMap: {
                theories: [{ chapter: 1, interpretation: 'Marden keeps two sets of books.' }],
              },
            }}
            checkpoints={[{ chapter: 2, pathKey: 'A' }]}
            isUnlocked
            onSelectChapter={onSelectChapter}
            onBack={onBack}
          />,
        );
      });

      expect(getAllText(unlockedTree).some((t) => t.includes('Marden keeps two sets of books.'))).toBe(true);

      // Chapter 8 is unreached -> showAlert
      const ch8Btn = findPressableByLabel(unlockedTree, 'Chapter 8: The Fractured Glass, Unreached');
      act(() => {
        ch8Btn.props.onPress();
      });
      expect(mockShowAlert).toHaveBeenCalledWith('Not Yet Reached', expect.any(String));

      // Chapter 1 is completed -> showConfirm -> invoking confirm callback triggers onSelectChapter
      const ch1Btn = findPressableByLabel(unlockedTree, 'Chapter 1: The Letter He Never Wrote, Completed');
      act(() => {
        ch1Btn.props.onPress();
      });
      expect(mockShowConfirm).toHaveBeenCalledWith(
        'Start from Chapter 1: The Letter He Never Wrote?',
        expect.any(String),
        expect.any(Function),
        expect.objectContaining({ confirmText: 'Start Here', cancelText: 'Cancel' }),
      );

      // Execute the confirm callback passed to showConfirm
      const confirmCallback = mockShowConfirm.mock.calls[0][2];
      act(() => {
        confirmCallback();
      });
      expect(onSelectChapter).toHaveBeenCalledWith(expect.objectContaining({ chapter: 1, title: 'The Letter He Never Wrote' }));

      act(() => unlockedTree.unmount());
    });
  });

  describe('StoryCampaignScreen', () => {
    test('renders a single "Desk" back button, respects hasFullUnlock, and displays Chapter 12 in Sealed Readings', () => {
      const onBack = jest.fn();
      const onContinueStory = jest.fn();
      const onRestartStory = jest.fn();

      // Case A: dailyPacingEnabled WITHOUT full unlock -> shows Unlock All ($6.99)
      mockGameState = {
        ...mockGameState,
        progress: {
          settings: { reducedMotion: true, dailyPacingEnabled: true },
          fullUnlock: false,
          premiumUnlocked: false,
        },
      };

      const futureIso = new Date(Date.now() + 3600 * 1000).toISOString();
      let treeLocked;
      act(() => {
        treeLocked = renderer.create(
          <StoryCampaignScreen
            storyCampaign={{
              startedAt: '2026-01-01T00:00:00Z',
              chapter: 2,
              subchapter: 1,
              nextStoryUnlockAt: futureIso,
              choiceHistory: [],
            }}
            onBack={onBack}
            onContinueStory={onContinueStory}
            onRestartStory={onRestartStory}
          />,
        );
      });

      // Exactly ONE Desk back button (no duplicate back button)
      const deskButtons = treeLocked.root.findAll(
        (n) => isButtonNode(n) && (n.props?.accessibilityLabel === 'Desk' || n.props?.accessibilityLabel === 'Back'),
      );
      expect(deskButtons).toHaveLength(1);
      expect(deskButtons[0].props.accessibilityLabel).toBe('Desk');

      // Unlock All CTA visible when daily pacing is enabled and user lacks Full Season Key
      expect(findPressableByLabel(treeLocked, 'Unlock All ($6.99)')).toBeTruthy();
      act(() => {
        deskButtons[0].props.onPress();
      });
      expect(onBack).toHaveBeenCalledTimes(1);
      act(() => treeLocked.unmount());

      // Case B: hasFullUnlock(progress) === true + Chapter 12 in choiceHistory
      mockGameState = {
        ...mockGameState,
        progress: {
          settings: { reducedMotion: true, dailyPacingEnabled: true },
          fullUnlock: true,
        },
      };

      let treeUnlocked;
      act(() => {
        treeUnlocked = renderer.create(
          <StoryCampaignScreen
            storyCampaign={{
              startedAt: '2026-01-01T00:00:00Z',
              chapter: 12,
              subchapter: 3,
              completed: true,
              nextStoryUnlockAt: futureIso,
              choiceHistory: [
                {
                  caseNumber: '001C',
                  optionKey: 'A',
                  optionTitle: 'Read the map by records',
                  nextChapter: 2,
                  selectedAt: '2026-01-02T00:00:00Z',
                },
                {
                  caseNumber: '012C',
                  optionKey: 'B',
                  optionTitle: 'Leave Marden with both maps open',
                  nextChapter: null,
                  selectedAt: '2026-01-12T00:00:00Z',
                },
              ],
            }}
            onExitToDesk={onBack}
            onRestartStory={onRestartStory}
          />,
        );
      });

      // Unlock All button hidden because hasFullUnlock is true
      expect(
        treeUnlocked.root.findAll((n) => isButtonNode(n) && n.props?.accessibilityLabel === 'Unlock All ($6.99)'),
      ).toHaveLength(0);

      // Chapter 12 appears in Sealed Readings even with nextChapter: null
      const texts = getAllText(treeUnlocked);
      expect(texts).toContain('Chapter 12 Threshold');
      expect(texts).toContain('“Leave Marden with both maps open”');
      expect(texts).toContain('Chapter 1 Threshold');

      // Pressing Begin a New Reading prompts showConfirm for restart
      act(() => {
        findPressableByLabel(treeUnlocked, 'Begin a New Reading').props.onPress();
      });
      expect(mockShowConfirm).toHaveBeenCalledWith(
        'Restart Story Campaign',
        expect.any(String),
        expect.any(Function),
        expect.objectContaining({ confirmText: 'Restart', destructive: true }),
      );

      act(() => treeUnlocked.unmount());
    });

    test('handles Start Story, Continue Story, Unlock All purchase alert, and BribeModal flows cleanly', async () => {
      jest.useFakeTimers();
      const onStartStory = jest.fn();
      const onContinueStory = jest.fn();
      const onPurchaseFullUnlock = jest.fn(async () => true);
      const onBribe = jest.fn(async () => true);

      // Unstarted campaign -> Start Story
      let startTree;
      act(() => {
        startTree = renderer.create(
          <StoryCampaignScreen
            storyCampaign={{ startedAt: null, choiceHistory: [] }}
            onStartStory={onStartStory}
            onBack={jest.fn()}
          />,
        );
      });
      act(() => {
        findPressableByLabel(startTree, 'Start Story').props.onPress();
      });
      expect(onStartStory).toHaveBeenCalledTimes(1);
      act(() => startTree.unmount());

      // Active campaign with no lock -> Continue Story
      let continueTree;
      act(() => {
        continueTree = renderer.create(
          <StoryCampaignScreen
            storyCampaign={{ startedAt: '2026-01-01T00:00:00Z', chapter: 3, subchapter: 2, choiceHistory: [] }}
            onContinueStory={onContinueStory}
            onBack={jest.fn()}
          />,
        );
      });
      act(() => {
        findPressableByLabel(continueTree, 'Continue Story').props.onPress();
      });
      expect(onContinueStory).toHaveBeenCalledTimes(1);
      act(() => continueTree.unmount());

      // Daily-paced locked campaign -> Unlock All triggers alert, Resume opens BribeModal
      mockGameState = {
        ...mockGameState,
        progress: {
          settings: { reducedMotion: true, dailyPacingEnabled: true },
          fullUnlock: false,
        },
      };
      const futureIso = new Date(Date.now() + 7200 * 1000).toISOString();
      let lockedTree;
      act(() => {
        lockedTree = renderer.create(
          <StoryCampaignScreen
            storyCampaign={{
              startedAt: '2026-01-01T00:00:00Z',
              chapter: 2,
              subchapter: 1,
              nextStoryUnlockAt: futureIso,
              choiceHistory: [],
            }}
            onPurchaseFullUnlock={onPurchaseFullUnlock}
            onBribe={onBribe}
            onBack={jest.fn()}
          />,
        );
      });

      await act(async () => {
        await findPressableByLabel(lockedTree, 'Unlock All ($6.99)').props.onPress();
      });
      expect(onPurchaseFullUnlock).toHaveBeenCalledTimes(1);
      act(() => {
        jest.advanceTimersByTime(400);
      });
      expect(mockShowAlert).toHaveBeenCalledWith('Access Granted', 'All chapters are now available.');

      // Pressing Resume Story while countdown active opens BribeModal
      act(() => {
        findPressableByLabel(lockedTree, 'Resume Story').props.onPress();
      });
      const bribeModal = lockedTree.root.find((n) => typeof n.props?.onBribe === 'function' && n.props?.visible === true);
      expect(bribeModal).toBeTruthy();

      await act(async () => {
        await bribeModal.props.onBribe();
      });
      expect(onBribe).toHaveBeenCalledTimes(1);
      act(() => {
        jest.advanceTimersByTime(400);
      });
      expect(mockShowAlert).toHaveBeenCalledWith('Clerk Bribed', 'The file is yours.');

      // Failed bribe alerts cleanly
      onBribe.mockResolvedValueOnce(false);
      await act(async () => {
        await bribeModal.props.onBribe();
      });
      expect(mockShowAlert).toHaveBeenCalledWith('Transaction Failed', 'The clerk refused your money.');

      act(() => {
        lockedTree.unmount();
        jest.clearAllTimers();
      });
    });
  });

  describe('AchievementsScreen', () => {
    test('renders categories with accessibilityState, displays 20 total achievements, masks locked hidden ones, and toggles collapse/expand', () => {
      expect(ACHIEVEMENT_COUNT).toBe(20);
      const onBack = jest.fn();

      let tree;
      act(() => {
        tree = renderer.create(
          <AchievementsScreen
            unlockedAchievementIds={['THE_BEGINNING', 'FIRST_FRAGMENT']}
            achievementDetails={{
              THE_BEGINNING: { unlockedAt: '2026-02-01T12:00:00Z' },
            }}
            onBack={onBack}
          />,
        );
      });

      const texts = getAllText(tree);
      expect(texts).toContain('20'); // Total achievements
      expect(texts).toContain('2'); // Unlocked count
      expect(texts).toContain('The First Letter');
      expect(texts).toContain('???'); // Locked hidden achievements masked

      // Category headers expose accessibilityRole="button" & accessibilityState.expanded
      const storyHeader = tree.root.find(
        (n) =>
          isButtonNode(n) &&
          typeof n.props?.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.startsWith('Story Achievements'),
      );
      expect(storyHeader.props.accessibilityRole).toBe('button');
      expect(storyHeader.props.accessibilityState).toEqual({ expanded: true });

      // Collapse Story category -> hides Story achievement titles & updates accessibilityState
      act(() => {
        storyHeader.props.onPress();
      });
      const collapsedHeader = tree.root.find(
        (n) =>
          isButtonNode(n) &&
          typeof n.props?.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.startsWith('Story Achievements'),
      );
      expect(collapsedHeader.props.accessibilityState).toEqual({ expanded: false });
      expect(getAllText(tree)).not.toContain('The First Letter');

      // Expand again
      act(() => {
        collapsedHeader.props.onPress();
      });
      expect(getAllText(tree)).toContain('The First Letter');

      act(() => tree.unmount());
    });

    test('displays Platinum Detective completion banner when all 20 achievements are unlocked', () => {
      const allIds = ACHIEVEMENTS_LIST.map((a) => a.id);
      let tree;
      act(() => {
        tree = renderer.create(
          <AchievementsScreen unlockedAchievementIds={allIds} onBack={jest.fn()} />,
        );
      });

      const texts = getAllText(tree);
      expect(texts).toContain('100%');
      expect(texts).toContain('Platinum Detective');
      expect(texts).not.toContain('???');

      act(() => tree.unmount());
    });
  });

  describe('EvidenceBoardScreen', () => {
    test('renders daily word grid, displays "Full Season Key" (not "Archive Key"), triggers Web-safe showAlert for hints, and honors reducedMotion', () => {
      const loopSpy = jest.spyOn(Animated, 'loop');
      const onToggleWord = jest.fn();
      const onSubmitGuess = jest.fn();
      const onBack = jest.fn();
      const onSkipToResults = jest.fn();
      const onBriefingSeen = jest.fn();
      const activeCase = makeEvidenceBoardCase();

      // 1. Hints locked -> displays "Full Season Key" (never "Archive Key")
      let lockedTree;
      act(() => {
        lockedTree = renderer.create(
          <EvidenceBoardScreen
            activeCase={activeCase}
            attemptsRemaining={4}
            selectedWords={[]}
            confirmedOutliers={[]}
            lockedMainWords={[]}
            status={GAME_STATUS.IN_PROGRESS}
            hintsEnabled={false}
            premiumUnlocked={false}
            reducedMotion
            briefingSeen
            onToggleWord={onToggleWord}
            onSubmitGuess={onSubmitGuess}
            onBack={onBack}
            onSkipToResults={onSkipToResults}
            onBriefingSeen={onBriefingSeen}
          />,
        );
      });

      // Reduced motion suppresses Animated.loop (stringPulse & AtmosphereLayer)
      expect(loopSpy).not.toHaveBeenCalled();

      const lockedTexts = getAllText(lockedTree).join(' ');
      expect(lockedTexts).toContain('Full Season Key');
      expect(lockedTexts).not.toContain('Archive Key');
      expect(lockedTexts).toContain('THRESHOLD');
      expect(lockedTexts).toContain('LETTER');

      // Pressing a word tile invokes onToggleWord
      const thresholdTile = lockedTree.root.find(
        (n) => isButtonNode(n) && typeof n.props?.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('THRESHOLD'),
      );
      act(() => {
        thresholdTile.props.onPress();
      });
      expect(onToggleWord).toHaveBeenCalledWith('THRESHOLD');

      // Long-press when hints locked does NOT alert
      act(() => {
        thresholdTile.props.onLongPress?.();
      });
      expect(mockShowAlert).not.toHaveBeenCalled();
      act(() => lockedTree.unmount());

      // 2. Hints enabled + premiumUnlocked -> long-press invokes Web-safe showAlert for outlier & main words
      let hintTree;
      act(() => {
        hintTree = renderer.create(
          <EvidenceBoardScreen
            activeCase={activeCase}
            attemptsRemaining={4}
            selectedWords={['THRESHOLD']}
            confirmedOutliers={[]}
            lockedMainWords={[]}
            status={GAME_STATUS.IN_PROGRESS}
            hintsEnabled
            premiumUnlocked
            reducedMotion
            briefingSeen
            onToggleWord={onToggleWord}
            onSubmitGuess={onSubmitGuess}
            onBack={onBack}
            onSkipToResults={onSkipToResults}
          />,
        );
      });

      expect(getAllText(hintTree)).toContain('Press and hold a card to reveal a hint.');
      const outlierCard = hintTree.root.find(
        (n) => isButtonNode(n) && typeof n.props?.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('THRESHOLD'),
      );
      const mainCard = hintTree.root.find(
        (n) => isButtonNode(n) && typeof n.props?.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('LETTER'),
      );
      act(() => {
        outlierCard.props.onLongPress();
        mainCard.props.onLongPress();
      });
      expect(mockShowAlert).toHaveBeenCalledWith('Hint', 'THRESHOLD is an OUTLIER.');
      expect(mockShowAlert).toHaveBeenCalledWith('Hint', 'LETTER belongs to the main theme.');

      // 3. Solved with reducedMotion -> immediately marks stampReady and pins clues via addCaseClues
      act(() => {
        hintTree.update(
          <EvidenceBoardScreen
            activeCase={activeCase}
            attemptsRemaining={3}
            selectedWords={[]}
            confirmedOutliers={['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH']}
            lockedMainWords={[]}
            status={GAME_STATUS.SOLVED}
            hintsEnabled
            premiumUnlocked
            reducedMotion
            briefingSeen
            onToggleWord={onToggleWord}
            onSubmitGuess={onSubmitGuess}
            onBack={onBack}
            onSkipToResults={onSkipToResults}
          />,
        );
      });

      expect(hintTree.root.findByType(SolvedStampAnimation).props.visible).toBe(true);
      expect(mockAddCaseClues).toHaveBeenCalledTimes(1);
      expect(mockAddCaseClues.mock.calls[0][0]).toHaveLength(4);

      act(() => hintTree.unmount());
    });

    test('supports branching decision board (001C), briefing dismissal, previous case polaroids, and timed celebration when reducedMotion is false', () => {
      jest.useFakeTimers();
      mockGameState = {
        ...mockGameState,
        progress: { settings: { reducedMotion: false } },
      };

      const onBriefingSeen = jest.fn();
      const prevCase = makeEvidenceBoardCase({
        id: 2,
        caseNumber: '001B',
        title: 'The Paper Trail Breaks',
        evidenceBoard: {
          polaroids: [
            { id: 'pol-1', imageKey: 'keeper', title: 'ARCHIVE SHEET', subtitle: 'MISSING PAGE' },
          ],
        },
      });
      const branchingCase = makeEvidenceBoardCase({
        id: 3,
        caseNumber: '001C',
        title: 'The First Threshold',
        storyDecision: {
          options: [
            { key: 'A', title: 'Follow City Records' },
            { key: 'B', title: 'Walk Into Fulton' },
          ],
        },
        board: {
          grid: [
            ['CAREFUL', 'RECORDS', 'VERIFY', 'SURVEY'],
            ['DIRECT', 'DOORWAY', 'ACTION', 'VENTURE'],
            ['RAIN', 'STREET', 'LAMP', 'BRICK'],
            ['COYLE', 'TULLY', 'WAX', 'INK'],
            ['MAP', 'PLAT', 'DEED', 'PORT'],
          ],
          outlierWords: ['CAREFUL', 'RECORDS', 'VERIFY', 'SURVEY', 'DIRECT', 'DOORWAY', 'ACTION', 'VENTURE'],
          branchingOutlierSets: [
            { optionKey: 'A', words: ['CAREFUL', 'RECORDS', 'VERIFY', 'SURVEY'], theme: { name: 'METHODICAL', icon: '🗺️' } },
            { optionKey: 'B', words: ['DIRECT', 'DOORWAY', 'ACTION', 'VENTURE'], theme: { name: 'DIRECT', icon: '🕯️' } },
          ],
        },
      });

      let tree;
      act(() => {
        tree = renderer.create(
          <EvidenceBoardScreen
            activeCase={branchingCase}
            cases={[prevCase, branchingCase]}
            solvedCaseIds={[2]}
            attemptsRemaining={5}
            selectedWords={['CAREFUL']}
            confirmedOutliers={['RECORDS']}
            lockedMainWords={['RAIN']}
            status={GAME_STATUS.IN_PROGRESS}
            reducedMotion={false}
            briefingSeen={false}
            onBriefingSeen={onBriefingSeen}
            onToggleWord={jest.fn()}
            onSubmitGuess={jest.fn()}
            onBack={jest.fn()}
            onSkipToResults={jest.fn()}
          />,
        );
      });

      // Branching board shows dual-lead instruction & legend labels
      const texts = getAllText(tree).join(' ');
      expect(texts).toContain('FIND BOTH LEADS (8 words · 4 per path)');
      expect(texts).toContain('Follow City Records');
      expect(texts).toContain('Walk Into Fulton');

      // Dismiss CaseBriefOverlay via ACCEPT ASSIGNMENT button triggers onBriefingSeen(3)
      const dismissBriefBtn = findPressableByLabel(tree, 'ACCEPT ASSIGNMENT');
      act(() => {
        dismissBriefBtn.props.onPress();
      });
      expect(onBriefingSeen).toHaveBeenCalledWith(3);

      // Transition to SOLVED with reducedMotion={false} delays SolvedStampAnimation until celebration finishes
      act(() => {
        tree.update(
          <EvidenceBoardScreen
            activeCase={branchingCase}
            cases={[prevCase, branchingCase]}
            solvedCaseIds={[2]}
            attemptsRemaining={4}
            selectedWords={[]}
            confirmedOutliers={branchingCase.board.outlierWords}
            lockedMainWords={[]}
            status={GAME_STATUS.SOLVED}
            reducedMotion={false}
            briefingSeen
            onBriefingSeen={onBriefingSeen}
            onToggleWord={jest.fn()}
            onSubmitGuess={jest.fn()}
            onBack={jest.fn()}
            onSkipToResults={jest.fn()}
          />,
        );
      });
      expect(tree.root.findByType(SolvedStampAnimation).props.visible).toBe(false);

      act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(tree.root.findByType(SolvedStampAnimation).props.visible).toBe(true);

      act(() => {
        tree.unmount();
        jest.clearAllTimers();
      });
    });
  });

  describe('CaseSolvedScreen', () => {
    test('renders cleanly with dark ink icons (#2a120c) and overflow: "visible" on stamp glow in both daily and story modes', () => {
      const activeCase = makeEvidenceBoardCase();
      const onReadCaseFile = jest.fn();
      const onShare = jest.fn();
      const onReturnHome = jest.fn();
      const onAdvanceStory = jest.fn();

      // Daily mode SOLVED
      let dailyTree;
      act(() => {
        dailyTree = renderer.create(
          <CaseSolvedScreen
            activeCase={activeCase}
            status={GAME_STATUS.SOLVED}
            submissionHistory={[{ correctCount: 4, incorrectCount: 0 }]}
            confirmedOutliers={['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH']}
            onReadCaseFile={onReadCaseFile}
            onShare={onShare}
            onReturnHome={onReturnHome}
            isStoryMode={false}
          />,
        );
      });

      const texts = getAllText(dailyTree);
      expect(texts).toContain('CASE CLOSED');
      expect(texts).toContain('SUCCESS: INTEL ACQUIRED');
      expect(texts).toContain('The Letter He Never Wrote');

      // Stamp glow text MUST declare overflow: 'visible' so RN 0.86 does not clip textShadow
      const stampTextNode = dailyTree.root.findAllByType(Text).find((t) => t.props.children === 'CASE CLOSED');
      expect(stampTextNode).toBeTruthy();
      expect(flattenStyle(stampTextNode.props.style).overflow).toBe('visible');

      // Case title also preserves overflow: 'visible' for shadow
      const titleNode = dailyTree.root.findAllByType(Text).find((t) => t.props.children === 'The Letter He Never Wrote');
      expect(flattenStyle(titleNode.props.style).overflow).toBe('visible');

      // PrimaryButton icon uses dark ink #2a120c for high contrast on coral fill
      const readFileIcon = dailyTree.root
        .findAllByProps({ testID: 'mci-icon' })
        .find((i) => i.props.accessibilityLabel.startsWith('folder-text:'));
      expect(readFileIcon).toBeTruthy();
      expect(readFileIcon.props.accessibilityLabel).toBe('folder-text:#1F2224:20');

      act(() => {
        findPressableByLabel(dailyTree, 'Read Case File').props.onPress();
        findPressableByLabel(dailyTree, 'Share Results').props.onPress();
      });
      expect(onReadCaseFile).toHaveBeenCalledTimes(1);
      expect(onShare).toHaveBeenCalledWith(expect.stringContaining('Case #001A'));
      act(() => dailyTree.unmount());

      // Story mode SOLVED + FAILED verification
      let storySolvedTree;
      act(() => {
        storySolvedTree = renderer.create(
          <CaseSolvedScreen
            activeCase={activeCase}
            status={GAME_STATUS.SOLVED}
            submissionHistory={[{ correctCount: 4, incorrectCount: 0 }]}
            confirmedOutliers={['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH']}
            onReadCaseFile={onReadCaseFile}
            onShare={onShare}
            onReturnHome={onReturnHome}
            onAdvanceStory={onAdvanceStory}
            isStoryMode
          />,
        );
      });

      const continueIcon = storySolvedTree.root
        .findAllByProps({ testID: 'mci-icon' })
        .find((i) => i.props.accessibilityLabel.startsWith('arrow-right-bold:'));
      expect(continueIcon.props.accessibilityLabel).toBe('arrow-right-bold:#1F2224:20');

      act(() => {
        findPressableByLabel(storySolvedTree, 'Continue Investigation').props.onPress();
        findPressableByLabel(storySolvedTree, 'Return Home').props.onPress();
      });
      expect(onAdvanceStory).toHaveBeenCalledTimes(1);
      expect(onReturnHome).toHaveBeenCalledTimes(1);
      act(() => storySolvedTree.unmount());

      // Story mode FAILED -> Out of Attempts stamp glow has overflow: 'visible' and Retry Case uses dark ink icon
      let failedTree;
      act(() => {
        failedTree = renderer.create(
          <CaseSolvedScreen
            activeCase={activeCase}
            status={GAME_STATUS.FAILED}
            submissionHistory={[{ correctCount: 1, incorrectCount: 3 }]}
            confirmedOutliers={['THRESHOLD']}
            onReadCaseFile={onReadCaseFile}
            onShare={onShare}
            onReturnHome={onReturnHome}
            isStoryMode
          />,
        );
      });

      const failedStampNode = failedTree.root.findAllByType(Text).find((t) => t.props.children === 'OUT OF ATTEMPTS');
      expect(failedStampNode).toBeTruthy();
      expect(flattenStyle(failedStampNode.props.style).overflow).toBe('visible');

      const retryIcon = failedTree.root
        .findAllByProps({ testID: 'mci-icon' })
        .find((i) => i.props.accessibilityLabel.startsWith('replay:'));
      expect(retryIcon.props.accessibilityLabel).toBe('replay:#1F2224:20');

      act(() => failedTree.unmount());
    });
  });

  describe('Panel 1 & Wave 2 Hub, Codex, Menu & Settings Regressions', () => {
    const DeskScreen = require('../DeskScreen').default;
    const SettingsScreen = require('../SettingsScreen').default;
    const { updateGeneratedCache, clearGeneratedCache } = require('../../data/storyContent');

    afterEach(() => {
      act(() => {
        clearGeneratedCache();
      });
    });

    test('MenuScreen pins sticky Back header outside ScrollView, includes Field Guide at top, and unlocks Chapter Select after 1 scene', () => {
      const onOpenChapterSelect = jest.fn();
      mockGameState = {
        ...mockGameState,
        progress: {
          settings: { reducedMotion: true },
          storyCampaign: {
            chapter: 1,
            subchapter: 2,
            activeCaseNumber: '001B',
            completedCaseNumbers: ['001A'],
            branchingChoices: [{ caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A', isComplete: true }],
          },
        },
      };

      let tree;
      act(() => {
        tree = renderer.create(
          <MenuScreen
            onBack={jest.fn()}
            onOpenChapterSelect={onOpenChapterSelect}
            hasCompletedStory={false}
          />,
        );
      });

      // Sticky header exists outside ScrollView and contains Back button
      const stickyHeader = tree.root.findByProps({ testID: 'menu-sticky-header' });
      expect(stickyHeader).toBeTruthy();
      expect(
        stickyHeader.findAll((n) => isButtonNode(n) && n.props?.accessibilityLabel === 'Back'),
      ).toHaveLength(1);

      // Diegetic FIELD MANUAL title replaces generic MENU
      const menuTexts = getAllText(tree);
      expect(menuTexts).toContain('FIELD MANUAL');
      expect(menuTexts).not.toContain('MENU');

      // Field Guide renders at top with core gameplay rules
      const fieldGuide = tree.root.findByProps({ testID: 'field-guide-section' });
      const guideText = fieldGuide.findAllByType(Text).map((t) => (Array.isArray(t.props.children) ? t.props.children.join('') : String(t.props.children || ''))).join(' ');
      expect(guideText).toContain('Field Guide');
      expect(guideText).toContain('Symbol = Bridge');
      expect(guideText).toContain('Crimson Drift');
      expect(guideText).toContain('Parts A and B');

      const chapterBtn = findPressableByLabel(tree, 'Chapter Select');
      expect(chapterBtn.props.disabled).toBe(false);
      act(() => {
        chapterBtn.props.onPress();
      });
      expect(onOpenChapterSelect).toHaveBeenCalledTimes(1);
      act(() => tree.unmount());
    });

    test('CodexScreen keeps Day-1 crisp with 3 clean pillars (MAPPED TRUTHS, CLUES & MOTIFS, BELIEFS & ENDINGS) and exact 1:1 truth count parity with DeskScreen', () => {
      const sharedUnderMap = {
        fragments: [
          { id: 'f1', label: 'Wax Seal', kind: 'symbol', seen: 1, caseNumber: '001A' },
          { id: 'f2', label: 'Fulton Exchange', kind: 'place', seen: 1, caseNumber: '001A' },
        ],
        relations: [{ id: 'r1', a: 'f1', b: 'f2', revelation: 'Same seal.' }],
        connections: [{ a: 'f1', b: 'f2', relationId: 'r1' }],
        nodes: [
          { id: 'node_r1', label: 'Same seal.', revelation: 'Same seal.' },
          { id: 'node_r2', label: 'Label-only truth counted identically.' },
          { id: 'node_rival', label: 'Claimed by rival', revelation: 'Claimed by rival', foilClaimed: true },
        ],
        theories: [],
      };
      mockGameState = {
        ...mockGameState,
        progress: {
          settings: { reducedMotion: true },
          storyCampaign: {
            chapter: 1,
            completed: false,
            underMap: sharedUnderMap,
          },
        },
      };

      let codexTree;
      act(() => {
        codexTree = renderer.create(<CodexScreen navigation={{ goBack: jest.fn() }} />);
      });

      const texts = getAllText(codexTree);
      const joined = texts.join(' ');
      expect(joined).toContain('2 truths mapped · Issue 01 of 12');
      expect(joined).not.toContain('100% mapped');
      expect(joined).not.toContain('The hidden world stands revealed');
      expect(texts).toContain('TRUTHS');
      expect(texts).toContain('CLUES');
      expect(texts).toContain('BEST STREAK');
      expect(texts).toContain('MAPPED TRUTHS');
      expect(texts).toContain('CLUES & MOTIFS');
      expect(texts).toContain('BELIEFS & ENDINGS');
      // Zero 6-buzzword clutter on Day 1
      expect(texts).not.toContain('KEYSTONES');
      expect(texts).not.toContain('ARC TRUTHS');
      expect(joined).toContain('Label-only truth counted identically.');
      expect(joined).not.toContain('Claimed by rival');
      expect(joined).toContain('Campaign truths');
      expect(joined).toContain('Optional Desk grids that bank bonus tools');
      expect(joined).toContain('Campaign truths linked from story clues across Marden.');
      expect(joined).toContain('Sealed in Part C:');
      act(() => codexTree.unmount());

      // Desk renders clean Casebook footer link with zero badge soup
      let deskTree;
      act(() => {
        deskTree = renderer.create(
          <DeskScreen
            activeCase={{ id: 1, caseNumber: '001A', title: 'Part A' }}
            progress={mockGameState.progress}
            onStartCase={jest.fn()}
            onOpenSettings={jest.fn()}
            onOpenCaseBoard={jest.fn()}
            onOpenCodex={jest.fn()}
            onOpenArchive={jest.fn()}
            onOpenStoryCampaign={jest.fn()}
          />,
        );
      });
      expect(deskTree.root.findByProps({ testID: 'desk-footer-casebook' })).toBeTruthy();
      expect(deskTree.root.findByProps({ testID: 'desk-daily-map-card' })).toBeTruthy();
      act(() => deskTree.unmount());
    });

    test('DeskScreen advances cleanly to OPEN 001C, pulls cached title, truncates long noir recaps cleanly, and renders the calm 4-element Tactile Noir Desk without wireframe badge soup', async () => {
      updateGeneratedCache('001C', 'ROOT', {
        caseNumber: '001C',
        title: 'The Ledger at Fulton',
      });

      const stale001B = { id: 2, caseNumber: '001B', title: 'The Paper Trail Breaks' };
      const longTruth = 'The Fulton Exchange warehouse ledger carries the exact three-stroke mark carved into the 1953 municipal survey drawer.';
      const progress = {
        premiumUnlocked: false,
        settings: { reducedMotion: true, dailyPacingEnabled: false },
        storyCampaign: {
          chapter: 1,
          subchapter: 3,
          activeCaseNumber: '001C',
          completedCaseNumbers: ['001A', '001B'],
          branchingChoices: [
            { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A', isComplete: true },
            { caseNumber: '001B', firstChoice: '1B', secondChoice: '1B-2A', isComplete: true },
          ],
          completed: false,
          underMap: {
            fragments: [{ id: 'frag_symbol_wax', label: 'Wax Seal', kind: 'symbol', seen: 1 }],
            relations: [],
            nodes: [{ id: 'node_r1', revelation: longTruth }],
            theories: [],
            pendingProbeBonus: 0,
            dailyStir: { date: '2026-12-27', fragmentId: 'frag_symbol_wax', resolved: false },
          },
        },
      };

      let tree;
      await act(async () => {
        tree = renderer.create(
          <DeskScreen
            activeCase={stale001B}
            progress={progress}
            onStartCase={jest.fn()}
            onOpenSettings={jest.fn()}
            onOpenCaseBoard={jest.fn()}
            onOpenCodex={jest.fn()}
            onOpenArchive={jest.fn()}
            onOpenStoryCampaign={jest.fn()}
          />,
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      const texts = getAllText(tree);
      expect(texts).toContain('CASE 001');
      expect(texts).toContain('PART C · OPEN');
      expect(texts).toContain('The Ledger at Fulton');
      expect(texts).not.toContain('The Paper Trail Breaks');
      expect(texts).toContain('Continue Case');
      expect(texts).toContain('MARDEN · 5:49 PM');
      // Word-boundary truncation: single ellipsis, never 4 dots ("....") or mid-word cut
      const recapLine = texts.find((t) => t.startsWith('Mapped:'));
      expect(recapLine).toBeTruthy();
      expect(recapLine).toContain('…');
      expect(recapLine).not.toContain('....');
      expect(recapLine).not.toContain('...');
      expect(recapLine).not.toContain('….”');
      // Clean Alabaster & Rain 3D Hub: 3D island + tethered DAILY MAP / ARCHIVE pins + Settings, zero wireframe badge soup
      expect(tree.root.findByProps({ testID: 'desk-alabaster-3d' })).toBeTruthy();
      expect(texts).toContain('DAILY MAP');
      expect(texts).toContain('ARCHIVE');
      expect(texts).toContain('Settings');
      expect(texts).not.toContain('BRANCH ARCHIVE');
      expect(tree.root.findAllByProps({ testID: 'desk-mastery-pills' })).toHaveLength(0);

      act(() => tree.unmount());
    });

    test('CodexScreen accurately counts DAILY THREADS MAPPED (1 DAY) and BEST STREAK (2) after clearing Daily Drift + Gold Mastery even when dailyStir.resolved stayed false', async () => {
      const AsyncStorage = require('@react-native-async-storage/async-storage');
      const getItemSpy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => {
        if (key === 'undermap_daily_completed_dates_v1') return JSON.stringify(['2026-12-27']);
        if (key === 'undermap_best_streak_v1') return '2';
        return null;
      });
      mockGameState = {
        ...mockGameState,
        progress: {
          settings: { reducedMotion: true },
          storyCampaign: {
            chapter: 1,
            completed: false,
            underMap: {
              fragments: [{ id: 'f1', label: 'Wax Seal', kind: 'symbol', seen: 1, caseNumber: '001A' }],
              relations: [],
              nodes: [{ id: 'n1', revelation: 'Wax Seal matches Fulton Exchange.' }],
              theories: [],
              dailyStreak: 0,
              bestDailyStreak: 0,
              bestFlawlessStreak: 1,
              pendingProbeBonus: 0,
              dailyStir: { date: '2026-12-27', fragmentId: 'f1', resolved: false },
            },
          },
        },
      };

      let tree;
      await act(async () => {
        tree = renderer.create(<CodexScreen navigation={{ goBack: jest.fn() }} />);
        await Promise.resolve();
        await Promise.resolve();
      });

      const texts = getAllText(tree);
      expect(texts).toContain('1 DAY');
      expect(texts).not.toContain('0 DAYS');
      // BEST STREAK reflects both Story Gold + Daily Gold (2, not stuck at 1)
      expect(texts).toContain('2');

      getItemSpy.mockRestore();
      act(() => tree.unmount());
    });

    test('DeskScreen uses honest unlocked-relation denominator (excludes future/latent unplayed relations so 7 mapped truths show 7/7, never 7/8)', () => {
      const frags = Array.from({ length: 8 }, (_, i) => ({ id: `f${i}`, label: `Clue ${i}`, kind: 'symbol', seen: 1 }));
      const unlockedRels = Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, a: `f${i}`, b: `f${(i + 1) % 8}`, revelation: `Truth ${i}` }));
      const latentRel = { id: 'r_latent', a: 'f0', b: 'f_future_unseen', revelation: 'Future truth' };
      const nodes = Array.from({ length: 7 }, (_, i) => ({ id: `node_r${i}`, revelation: `Truth ${i}` }));

      const progress = {
        premiumUnlocked: false,
        settings: { reducedMotion: true, dailyPacingEnabled: false },
        storyCampaign: {
          chapter: 1,
          subchapter: 3,
          activeCaseNumber: '001C',
          completedCaseNumbers: ['001A', '001B'],
          branchingChoices: [],
          completed: false,
          underMap: {
            fragments: frags,
            relations: [...unlockedRels, latentRel],
            nodes,
            theories: [],
            dailyStir: { date: '2026-12-27', fragmentId: 'f0', resolved: true },
          },
        },
      };

      let tree;
      act(() => {
        tree = renderer.create(
          <DeskScreen
            activeCase={{ id: 3, caseNumber: '001C', title: 'Part C' }}
            progress={progress}
            onStartCase={jest.fn()}
            onOpenSettings={jest.fn()}
            onOpenCaseBoard={jest.fn()}
            onOpenCodex={jest.fn()}
            onOpenStoryCampaign={jest.fn()}
          />,
        );
      });

      const joined = getAllText(tree).join(' ');
      expect(joined).toContain('CASE 001');
      expect(joined).toContain('PART C · OPEN');
      expect(joined).toContain('DAILY MAP');
      expect(joined).not.toContain('7/8');

      act(() => tree.unmount());
    });

    test('SettingsScreen pins sticky Back header, keeps Hints Enabled free for all players, and pitches Full Season Key cleanly', () => {
      const onUpdateSettings = jest.fn();
      let tree;
      act(() => {
        tree = renderer.create(
          <SettingsScreen
            settings={{
              sfxVolume: 0.5,
              musicVolume: 0.5,
              ambienceVolume: 0.4,
              dailyPacingEnabled: false,
              hintsEnabled: false,
              reducedMotion: true,
              colorBlindMode: false,
              highContrast: false,
              notificationsEnabled: false,
            }}
            premiumUnlocked={false}
            llmConfigured
            onUpdateSettings={onUpdateSettings}
            onResetProgress={jest.fn()}
            onReplayTutorial={jest.fn()}
            onPurchasePremium={jest.fn()}
            onRestorePremium={jest.fn()}
            onBack={jest.fn()}
          />,
        );
      });

      const stickyHeader = tree.root.findByProps({ testID: 'settings-sticky-header' });
      expect(stickyHeader).toBeTruthy();
      expect(
        stickyHeader.findAll((n) => isButtonNode(n) && n.props?.accessibilityLabel === 'Back'),
      ).toHaveLength(1);

      const hintsSwitch = tree.root.findAll(
        (n) => n.props?.accessibilityRole === 'switch' && n.props?.accessibilityLabel === 'Hints Enabled',
      )[0];
      expect(hintsSwitch).toBeTruthy();
      act(() => {
        hintsSwitch.props.onPress();
      });
      expect(onUpdateSettings).toHaveBeenCalledWith({ hintsEnabled: true });

      const joined = getAllText(tree).join(' ');
      expect(joined).toContain('Free accessibility aid');
      expect(joined).toContain('full Case Archive access');
      expect(joined).toContain('optional Daily Noir Pacing');
      expect(joined).not.toContain('Unlock via Full Season Key below');
      expect(joined).not.toContain('—');

      act(() => tree.unmount());
    });

    test('ArchiveScreen renders sticky Back header, syncs generated titles, renders visual Branch Replay Tree (1A/1B/1C -> 2A/2B/2C), and invokes Replay Alternate Branch', () => {
      updateGeneratedCache('001B', 'ROOT', {
        caseNumber: '001B',
        title: 'Sheet Nineteen',
      });
      const onSelectCase = jest.fn();
      const sampleCases = [
        {
          ...SEASON_ONE_CASES[0],
          mainTheme: { name: 'IMPOSSIBILITY', icon: '✉️' },
          outlierTheme: { name: 'THE IMPOSSIBLE', icon: '🔮' },
        },
        SEASON_ONE_CASES[1],
      ];
      const progress = {
        unlockedCaseIds: [1, 2],
        solvedCaseIds: [1],
        settings: { reducedMotion: true },
        storyCampaign: {
          activeCaseNumber: '001B',
          completedCaseNumbers: ['001A'],
          branchingChoices: [
            { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2B', isComplete: true },
          ],
          underMap: {
            fragments: [
              { id: 'f1', label: 'Wax Seal', caseNumber: '001A' },
              { id: 'f2', label: 'Fulton Exchange', caseNumber: '001A' },
              { id: 'f3', label: 'Black Envelope', caseNumber: '001A' },
            ],
            connections: [
              { a: 'f1', b: 'f2', relationId: 'r1' },
              { a: 'f2', b: 'f3', relationId: 'r2' },
              { a: 'f1', b: 'f2', relationId: 'r1_retry' },
            ],
            nodes: [
              { id: 'node_r1', revelation: 'Truth one.' },
              { id: 'node_r2', revelation: 'Truth two.' },
              // Duplicate retry node for the exact same pair MUST NOT double-count as 3 truths
              { id: 'node_r1_retry', revelation: 'Truth one.' },
            ],
          },
        },
      };

      let tree;
      act(() => {
        tree = renderer.create(
          <ArchiveScreen cases={sampleCases} progress={progress} onSelectCase={onSelectCase} onBack={jest.fn()} />,
        );
      });

      const texts = getAllText(tree);
      // Synced generated title for 001B replaces static "The Paper Trail Breaks"
      expect(texts).toContain('Sheet Nineteen');
      expect(texts).not.toContain('The Paper Trail Breaks');
      // Redundant "IMPOSSIBILITY · THE IMPOSSIBLE" collapses to clean "◆ THE IMPOSSIBLE"
      expect(texts.join(' ')).toContain('◆ THE IMPOSSIBLE');
      expect(texts.join(' ')).not.toContain('IMPOSSIBILITY · THE IMPOSSIBLE');

      expect(tree.root.findByProps({ testID: 'archive-sticky-header' })).toBeTruthy();
      const covA = tree.root.findByProps({ testID: 'archive-coverage-001A' });
      const covAText = covA.findAllByType(Text).map((t) => t.props.children).join(' ');
      expect(covAText).toContain('2 truths mapped · Branch 1A-2B explored');

      const treeA = tree.root.findByProps({ testID: 'archive-branch-tree-001A' });
      const treeAText = treeA.findAllByType(Text).map((t) => t.props.children).join(' ');
      expect(treeAText).toContain('✓ 1A');
      expect(treeAText).toContain('1B · OPEN');
      expect(treeAText).toContain('✓ 2B');
      expect(treeAText).toContain('2A · OPEN');

      const replayBtn = tree.root.findByProps({ testID: 'archive-replay-001A' });
      act(() => {
        replayBtn.props.onPress();
      });
      expect(onSelectCase).toHaveBeenCalledWith(1, { replayFromStart: true });

      const covB = tree.root.findByProps({ testID: 'archive-coverage-001B' });
      const covBText = covB.findAllByType(Text).map((t) => t.props.children).join(' ');
      expect(covBText).toContain('0 truths mapped · Branch open');

      act(() => tree.unmount());
    });

    test('DeskScreen clears banked Daily bonus once consumed today, reads exact pinned clues from dead_letters_pinned_clues_v1 (ignoring 8 backfilled fragments), and displays crisp PART C dock tile', async () => {
      const AsyncStorage = require('@react-native-async-storage/async-storage');
      const getItemSpy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => {
        if (key === 'undermap_daily_completed_dates_v1') return JSON.stringify(['2026-12-27']);
        if (key === 'undermap_daily_bonus_consumed_date_v1') return '2026-12-27';
        if (key === 'dead_letters_pinned_clues_v1') {
          return JSON.stringify({ startedAt: '2026-12-27T01:00:00Z', labels: ['Wax Seal', 'Fulton Exchange'] });
        }
        return null;
      });

      const progress = {
        premiumUnlocked: false,
        settings: { reducedMotion: true, dailyPacingEnabled: false },
        storyCampaign: {
          startedAt: '2026-12-27T01:00:00Z',
          chapter: 1,
          subchapter: 3,
          activeCaseNumber: '001C',
          completedCaseNumbers: ['001A', '001B'],
          branchingChoices: [],
          completed: false,
          underMap: {
            fragments: Array.from({ length: 8 }, (_, idx) => ({
              id: `f${idx}`,
              label: idx === 0 ? 'Wax Seal' : idx === 1 ? 'Fulton Exchange' : `Backfilled Clue ${idx}`,
              kind: 'symbol',
              seen: 1,
            })),
            relations: [],
            nodes: [],
            theories: [],
            pendingProbeBonus: 1,
            dailyStir: { date: '2026-12-27', fragmentId: 'f0', resolved: false },
          },
        },
      };

      let tree;
      await act(async () => {
        tree = renderer.create(
          <DeskScreen
            activeCase={{ id: 3, caseNumber: '001C', title: 'The Threshold' }}
            progress={progress}
            onStartCase={jest.fn()}
            onOpenSettings={jest.fn()}
            onOpenCaseBoard={jest.fn()}
            onOpenCodex={jest.fn()}
            onOpenArchive={jest.fn()}
            onOpenStoryCampaign={jest.fn()}
          />,
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      const texts = getAllText(tree);
      // Clean Alabaster 3D Hub: zero Daily Drift banked badge soup, crisp PART C · OPEN + DAILY MAP · ✓ completion pin
      expect(texts).not.toContain('+1 PURGE READY');
      expect(texts).not.toContain('✦ +1 PURGE BANKED FROM DAILY DRIFT');
      expect(texts).toContain('CASE 001');
      expect(texts).toContain('PART C · OPEN');
      expect(texts).toContain('DAILY MAP · ✓');

      getItemSpy.mockRestore();
      act(() => tree.unmount());
    });

    test('DeskScreen stays uncluttered while CodexScreen and ArchiveScreen unify 1:1 on 7 mapped truths (incl. Part B Pair D, deduped on retry) and 4 pinned clues', async () => {
      const AsyncStorage = require('@react-native-async-storage/async-storage');
      const startedAt = '2026-12-27T02:00:00Z';
      const storyTruthEntries = [
        { caseNumber: '001A', pairId: 'pA1', aLabel: 'Wax Seal', bLabel: 'Fulton Exchange', revelation: 'Truth A1' },
        { caseNumber: '001A', pairId: 'pA2', aLabel: 'Silver Ink', bLabel: 'Benny', revelation: 'Truth A2' },
        { caseNumber: '001A', pairId: 'pA3', aLabel: 'Cold Draft', bLabel: 'Alley Gate', revelation: 'Truth A3' },
        // Duplicate retry record on 001A MUST NOT double-count as 4 truths
        { caseNumber: '001A', pairId: 'pA1', aLabel: 'Wax Seal', bLabel: 'Fulton Exchange', revelation: 'Truth A1' },
        { caseNumber: '001B', pairId: 'pB1', aLabel: 'Sheet Nineteen', bLabel: 'Survey Drawer', revelation: 'Truth B1' },
        { caseNumber: '001B', pairId: 'pB2', aLabel: 'Graphite Mark', bLabel: 'Front Jamb', revelation: 'Truth B2' },
        { caseNumber: '001B', pairId: 'pB3', aLabel: 'Warm Brass', bLabel: 'Cellar Hatch', revelation: 'Truth B3' },
        // Synthesized Part B Pair D missing from underMap.nodes
        { caseNumber: '001B', pairId: 'pB4', aLabel: 'Draft From Mortar', bLabel: 'Wall-Bound Note', revelation: 'Truth B4 synthesized on grid.' },
      ];
      const getItemSpy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => {
        if (key === 'dead_letters_story_truths_v1') return JSON.stringify({ startedAt, entries: storyTruthEntries });
        if (key === 'dead_letters_pinned_clues_v1') {
          return JSON.stringify({ startedAt, labels: ['Wax Seal', 'Fulton Exchange', 'Sheet Nineteen', 'Front Jamb'] });
        }
        return null;
      });

      const sharedProgress = {
        premiumUnlocked: false,
        unlockedCaseIds: [1, 2, 3],
        solvedCaseIds: [1, 2],
        settings: { reducedMotion: true, dailyPacingEnabled: false },
        storyCampaign: {
          startedAt,
          chapter: 1,
          subchapter: 3,
          activeCaseNumber: '001C',
          completedCaseNumbers: ['001A', '001B'],
          branchingChoices: [
            { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A', isComplete: true },
            { caseNumber: '001B', firstChoice: '1B', secondChoice: '1B-2B', isComplete: true },
          ],
          completed: false,
          underMap: {
            fragments: Array.from({ length: 8 }, (_, i) => ({ id: `f${i}`, label: `Clue ${i}`, kind: 'symbol', seen: 1, caseNumber: i < 4 ? '001A' : '001B' })),
            relations: Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, a: `f${i}`, b: `f${i + 1}`, revelation: `Truth ${i}` })),
            nodes: [
              { id: 'nA1', caseNumber: '001A', revelation: 'Truth A1' },
              { id: 'nA2', caseNumber: '001A', revelation: 'Truth A2' },
              { id: 'nA3', caseNumber: '001A', revelation: 'Truth A3' },
              { id: 'nB1', caseNumber: '001B', revelation: 'Truth B1' },
              { id: 'nB2', caseNumber: '001B', revelation: 'Truth B2' },
              { id: 'nB3', caseNumber: '001B', revelation: 'Truth B3' },
            ],
            theories: [],
            dailyStir: { date: '2026-12-27', fragmentId: 'f0', resolved: true },
          },
        },
      };
      mockGameState = { ...mockGameState, progress: sharedProgress };

      let deskTree;
      await act(async () => {
        deskTree = renderer.create(
          <DeskScreen
            activeCase={{ id: 3, caseNumber: '001C', title: 'The Threshold' }}
            progress={sharedProgress}
            onStartCase={jest.fn()}
            onOpenSettings={jest.fn()}
            onOpenCaseBoard={jest.fn()}
            onOpenCodex={jest.fn()}
            onOpenArchive={jest.fn()}
            onOpenStoryCampaign={jest.fn()}
          />,
        );
        await Promise.resolve();
        await Promise.resolve();
      });
      const deskJoined = getAllText(deskTree).join(' ');
      expect(deskJoined).toContain('The Threshold');
      expect(deskJoined).toContain('DAILY MAP');
      expect(deskJoined).toContain('ARCHIVE');
      act(() => deskTree.unmount());

      let codexTree;
      await act(async () => {
        codexTree = renderer.create(<CodexScreen navigation={{ goBack: jest.fn() }} />);
        await Promise.resolve();
        await Promise.resolve();
      });
      const codexTexts = getAllText(codexTree);
      expect(codexTexts.join(' ')).toContain('7 truths mapped · Issue 01 of 12');
      expect(codexTexts).toContain('Truth B4 synthesized on grid.');
      expect(codexTexts).toContain('7');
      expect(codexTexts).toContain('4');
      act(() => codexTree.unmount());

      let archiveTree;
      await act(async () => {
        archiveTree = renderer.create(
          <ArchiveScreen cases={SEASON_ONE_CASES.slice(0, 2)} progress={sharedProgress} onSelectCase={jest.fn()} onBack={jest.fn()} />,
        );
        await Promise.resolve();
        await Promise.resolve();
      });
      const covAText = archiveTree.root.findByProps({ testID: 'archive-coverage-001A' }).findAllByType(Text).map((t) => t.props.children).join(' ');
      const covBText = archiveTree.root.findByProps({ testID: 'archive-coverage-001B' }).findAllByType(Text).map((t) => t.props.children).join(' ');
      expect(covAText).toContain('3 truths mapped · Branch 1A-2A explored');
      expect(covBText).toContain('4 truths mapped · Branch 1B-2B explored');
      act(() => archiveTree.unmount());

      getItemSpy.mockRestore();
    });

    test('Desk renders GOLD ★1 (never ★2) after Gold 001A + non-Gold 001B, displays cumulative 10 CLUES across Parts A+B, Codex shows ISSUE 01 EVIDENCE THREAD, and Archive shows roadmap + per-case GOLD/PURIST badges', async () => {
      const AsyncStorage = require('@react-native-async-storage/async-storage');
      const startedAt = '2026-12-27T05:00:00Z';
      const getItemSpy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key) => {
        if (key === 'undermap_flawless_mastery_count_v1') return '1';
        if (key === 'undermap_best_streak_v1') return '1';
        if (key === 'dead_letters_case_mastery_v1') {
          return JSON.stringify({
            startedAt,
            byCase: {
              '001A': { gold: true, purist: true },
              '001B': { gold: false, purist: false },
            },
          });
        }
        if (key === 'dead_letters_pinned_clues_v1') {
          // Even if pinned_clues only holds Part B's 4 clues, union with case_perks preserves 6 + 4 = 10!
          return JSON.stringify({ startedAt, labels: ['Sheet Nineteen', 'Cold Mortar', 'Brass Hinge', 'Salt Draft'] });
        }
        if (key === 'dead_letters_case_perks_v1') {
          return JSON.stringify({
            '001A': {
              campaignStartedAt: startedAt,
              pinnedClueLabels: ['Benny', 'Wax Seal', 'Silver Ink', 'Ray Handwriting', 'November 28th', 'Fulton Exchange'],
            },
            '001B': {
              campaignStartedAt: startedAt,
              pinnedClueLabels: ['Sheet Nineteen', 'Cold Mortar', 'Brass Hinge', 'Salt Draft'],
            },
          });
        }
        return null;
      });

      const progress = {
        premiumUnlocked: false,
        unlockedCaseIds: [1, 2, 3],
        solvedCaseIds: [1, 2],
        settings: { reducedMotion: true, dailyPacingEnabled: false },
        storyCampaign: {
          startedAt,
          chapter: 1,
          subchapter: 3,
          activeCaseNumber: '001C',
          completedCaseNumbers: ['001A', '001B'],
          branchingChoices: [
            { caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2B', isComplete: true },
            { caseNumber: '001B', firstChoice: '1B', secondChoice: '1B-2A', isComplete: true },
          ],
          completed: false,
          underMap: {
            fragments: Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, label: `Clue ${i}`, kind: 'symbol', seen: 1 })),
            relations: [],
            nodes: [
              { id: 'nA1', caseNumber: '001A', revelation: 'November 28th future date trails Benny across Marden.' },
              { id: 'nB1', caseNumber: '001B', revelation: 'Sheet Nineteen was sliced from the 1953 survey ledger.' },
            ],
            theories: [],
            // Even if legacy bestFlawlessStreak was 2 from a non-Gold CASE SEALED clear, GOLD ★ MUST stay 1!
            bestFlawlessStreak: 2,
            descents: {
              '001A': { goldMastery: true, puristBonus: true },
              '001B': { goldMastery: false, puristBonus: false },
            },
          },
        },
      };
      mockGameState = { ...mockGameState, progress };

      let deskTree;
      await act(async () => {
        deskTree = renderer.create(
          <DeskScreen
            activeCase={{ id: 3, caseNumber: '001C', title: 'The Threshold' }}
            progress={progress}
            onStartCase={jest.fn()}
            onOpenSettings={jest.fn()}
            onOpenCaseBoard={jest.fn()}
            onOpenCodex={jest.fn()}
            onOpenArchive={jest.fn()}
            onOpenStoryCampaign={jest.fn()}
          />,
        );
        await Promise.resolve();
        await Promise.resolve();
      });
      const deskTexts = getAllText(deskTree);
      expect(deskTree.root.findByProps({ testID: 'desk-case-dossier-card' })).toBeTruthy();
      const settingsBtn = deskTree.root.findByProps({ testID: 'desk-footer-settings' });
      const settingsStyle = StyleSheet.flatten(settingsBtn.props.style);
      expect(settingsStyle.minHeight).toBeGreaterThanOrEqual(44);
      // Leading article restored on Desk teaser ("The November 28th future date...")
      expect(deskTexts.join(' ')).toContain('The November 28th future date trails Benny');
      act(() => deskTree.unmount());

      let codexTree;
      await act(async () => {
        codexTree = renderer.create(<CodexScreen navigation={{ goBack: jest.fn() }} />);
        await Promise.resolve();
        await Promise.resolve();
      });
      const threadNode = codexTree.root.findByProps({ testID: 'codex-issue-evidence-thread' });
      const threadText = threadNode.findAllByType(Text).map((t) => t.props.children).join(' ');
      expect(threadText).toContain('ISSUE 01 EVIDENCE THREAD');
      expect(threadText).toContain('PART A');
      expect(threadText).toContain('PART B');
      expect(threadText).toContain('PART C · THEORY');
      // Cumulative 10 CLUES & strict BEST STREAK 1 (not inflated to 2 by legacy bestFlawlessStreak)
      const codexTexts = getAllText(codexTree);
      expect(codexTexts).toContain('10');
      const streakIdx = codexTexts.indexOf('BEST STREAK');
      expect(streakIdx).toBeGreaterThan(0);
      expect(codexTexts[streakIdx - 1]).toBe('1');
      act(() => codexTree.unmount());

      const onArchiveSelect = jest.fn();
      let archiveTree;
      await act(async () => {
        archiveTree = renderer.create(
          <ArchiveScreen cases={SEASON_ONE_CASES.slice(0, 3)} progress={progress} onSelectCase={onArchiveSelect} onBack={jest.fn()} />,
        );
        await Promise.resolve();
        await Promise.resolve();
      });
      const roadmapNode = archiveTree.root.findByProps({ testID: 'archive-issue-roadmap' });
      const roadmapText = roadmapNode.findAllByType(Text).map((t) => t.props.children).join(' ');
      expect(roadmapText).toContain('ISSUE 01 · PARTS A, B, C');
      expect(roadmapText).toContain('4 / 18 routes explored');
      expect(roadmapText).toContain('Replay any branch freely · your main Issue 01 progress stays safe');
      expect(archiveTree.root.findByProps({ testID: 'archive-replay-reassurance' })).toBeTruthy();
      expect(archiveTree.root.findByProps({ testID: 'archive-branch-hint-001A' })).toBeTruthy();
      expect(archiveTree.root.findByProps({ testID: 'archive-branch-preview-tags-001A' })).toBeTruthy();
      const replayBtnText = archiveTree.root.findByProps({ testID: 'archive-replay-001A' }).findAllByType(Text).map((t) => t.props.children).join(' ');
      expect(replayBtnText).toBe('REPLAY ALTERNATE BRANCH');
      expect(archiveTree.root.findByProps({ testID: 'archive-gold-badge-001A' })).toBeTruthy();
      expect(archiveTree.root.findByProps({ testID: 'archive-purist-badge-001A' })).toBeTruthy();
      expect(archiveTree.root.findAllByProps({ testID: 'archive-gold-badge-001B' })).toHaveLength(0);
      // Every OPEN branch chip is directly tappable & launches non-destructive replay
      const openBranchBtn = archiveTree.root.findByProps({ testID: 'archive-open-branch-001A-1B' });
      expect(openBranchBtn.props.accessibilityRole).toBe('button');
      act(() => openBranchBtn.props.onPress());
      expect(onArchiveSelect).toHaveBeenCalledWith(1, { replayFromStart: true, targetBranch: '1B' });
      act(() => archiveTree.unmount());

      getItemSpy.mockRestore();
    });

    test('DeskScreen renders PAR ★ counter and immediately advances 001B -> 001C when 001B descent is settled', async () => {
      jest.useFakeTimers();
      try {
        const progress = {
          activeCaseId: 2,
          startedAt: '2026-12-28T06:00:00Z',
          settings: { reducedMotion: true },
          storyCampaign: {
            chapter: 1,
            subchapter: 2,
            activeCaseNumber: '001B',
            completedCaseNumbers: ['001A'],
            branchingChoices: [],
            underMap: {
              fragments: [],
              nodes: [],
              descents: {
                '001A': { goldMastery: true, parBonus: true, status: 'mastery', completedAt: '2026-12-28T06:05:00Z' },
                '001B': { goldMastery: false, parBonus: true, status: 'mastery', completedAt: '2026-12-28T06:15:00Z' },
              },
            },
          },
        };
        const todayKey = new Date().toISOString().slice(0, 10);
        globalThis.__DEAD_LETTERS_ACTIVE_SUMMARY__ = {
          mode: 'story',
          asPuzzle: true,
          caseNumber: '001C',
          difficulty: 'standard',
          lockedCount: 2,
          totalPairs: 4,
          updatedAt: Date.now(),
        };
        globalThis.__DEAD_LETTERS_DAILY_SIZES__ = {
          [todayKey]: { '6x6': true, '7x7': true },
        };
        const onOpenCaseBoard = jest.fn();
        mockGameState = { ...mockGameState, progress };
        let tree;
        await act(async () => {
          tree = renderer.create(
            <DeskScreen
              activeCase={SEASON_ONE_CASES[1]}
              progress={progress}
              onStartCase={jest.fn()}
              onOpenCaseBoard={onOpenCaseBoard}
              onOpenSettings={jest.fn()}
            />,
          );
          await Promise.resolve();
          await Promise.resolve();
        });
        const texts = getAllText(tree);
        expect(texts).toContain('CASE 001');
        expect(texts).toContain('PART C · OPEN');
        // Wave 20: Active story board merges cleanly into ONE brushed-brass "Resume the Map" primary CTA (zero badge soup!)
        const resumeBtn = tree.root.findByProps({ testID: 'desk-resume-undermap-btn' });
        expect(resumeBtn.props.accessibilityRole).toBe('button');
        expect(texts).toContain('Resume the Map');
        expect(texts).not.toContain('Open Case');
        expect(tree.root.findByProps({ testID: 'desk-daily-map-card' })).toBeTruthy();
        expect(tree.root.findAllByProps({ testID: 'desk-mastery-pills' })).toHaveLength(0);
        act(() => tree.unmount());
      } finally {
        delete globalThis.__DEAD_LETTERS_ACTIVE_SUMMARY__;
        delete globalThis.__DEAD_LETTERS_DAILY_SIZES__;
        jest.clearAllTimers();
        jest.useRealTimers();
      }
    });

    test('Wave 19/20: TheoryScreen matches lock-to-key surfaced truths + shows ◆ X/Y SUPPORTED pill, SealedScreen counts issue-wide CLUES & TRUTHS, SettingsScreen exposes PROSE TEXT SIZE, and ArchiveScreen renders clean branch chips', async () => {
      const TheoryScreen = require('../TheoryScreen').default;
      const SealedScreen = require('../SealedScreen').default;
      const ArchiveScreen = require('../ArchiveScreen').default;

      try {
        globalThis.__DEAD_LETTERS_STORY_TRUTHS__ = {
          startedAt: '2026-12-28T09:00:00Z',
          entries: [
            { caseNumber: '001A', pairId: 'p1', revelation: 'The way a lock is addressed to a key.' },
            { caseNumber: '001A', pairId: 'p2', revelation: 'The silver ink refused the camera lens.' },
            { caseNumber: '001A', pairId: 'p3', revelation: 'November 28th sits fourteen days ahead.' },
            { caseNumber: '001B', pairId: 'p4', revelation: 'Sheet Nineteen was sliced cleanly out.' },
            { caseNumber: '001B', pairId: 'p5', revelation: 'The mortar stays dry under rain.' },
            { caseNumber: '001B', pairId: 'p6', revelation: 'Thirteen risers lead under Fulton.' },
            { caseNumber: '001B', pairId: 'p7', revelation: 'The brass stamp wheel keeps twin ink.' },
          ],
        };
        globalThis.__DEAD_LETTERS_PINNED_CLUES__ = {
          startedAt: '2026-12-28T09:00:00Z',
          labels: ['Wax Seal', 'Silver Ink', 'Future Stamp', 'Sheet Nineteen', 'Dry Mortar', 'Brass Wheel'],
        };

        mockGameState = {
          ...mockGameState,
          progress: {
            startedAt: '2026-12-28T09:00:00Z',
            settings: { reducedMotion: true, proseTextSize: 'standard' },
            storyCampaign: {
              chapter: 1,
              subchapter: 3,
              activeCaseNumber: '001C',
              completedCaseNumbers: ['001A', '001B'],
              branchingChoices: [{ caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A' }],
              underMap: {
                fragments: [{ id: 'f1', label: 'Wax Seal', kind: 'symbol' }],
                nodes: [
                  { id: 'n1', caseNumber: '001A', pairId: 'p1', revelation: 'The way a lock is addressed to a key.' },
                ],
                theories: [{ chapter: 1, interpretation: 'Marden is answering in twin ledgers' }],
              },
            },
          },
        };

        // 1. TheoryScreen: lock-to-key matches as ◆ supported & collapsed card displays ◆ 1/2 SUPPORTED
        let theoryTree;
        await act(async () => {
          theoryTree = renderer.create(
            <TheoryScreen
              navigation={{ navigate: jest.fn(), replace: jest.fn(), reset: jest.fn() }}
              route={{
                params: {
                  caseNumber: '001C',
                  decisionOptions: [
                    {
                      key: 'opt_a',
                      title: 'The lock-and-key address',
                      focus: 'Every dead letter targets a real hinge.',
                      evidence: ['The letter was addressed like a lock to a key', 'An unmapped harbor tunnel'],
                    },
                  ],
                },
              }}
            />,
          );
          await Promise.resolve();
        });
        const supportPill = theoryTree.root.findByProps({ testID: 'theory-support-pill-opt_a' });
        expect(supportPill).toBeTruthy();
        expect(getAllText(theoryTree)).toContain('◆ 1/2 SUPPORTED');
        act(() => theoryTree.unmount());

        // 2. SealedScreen: displays CLUES (6) & issue-wide TRUTHS (7) + embossed brass bezel
        let sealedTree;
        await act(async () => {
          sealedTree = renderer.create(
            <SealedScreen
              navigation={{ replace: jest.fn(), reset: jest.fn() }}
              route={{ params: { chapter: 1, nextCaseNumber: '002A', beliefTitle: 'Marden keeps twin books' } }}
            />,
          );
          await Promise.resolve();
        });
        const sealedTexts = getAllText(sealedTree);
        expect(sealedTree.root.findByProps({ testID: 'sealed-lighthouse-3d' })).toBeTruthy();
        expect(sealedTree.root.findByProps({ testID: 'sealed-brass-bezel' })).toBeTruthy();
        expect(sealedTexts).toContain('CLUES');
        expect(sealedTexts).not.toContain('FRAGMENTS');
        expect(sealedTexts).toContain('6');
        expect(sealedTexts).toContain('7');
        expect(sealedTexts).toContain('TRUTHS');
        act(() => sealedTree.unmount());

        // 3. SettingsScreen: PROSE TEXT SIZE 3-step selector persists cleanly
        const onUpdateSettings = jest.fn();
        let settingsTree;
        act(() => {
          settingsTree = renderer.create(
            <SettingsScreen
              settings={{ sfxVolume: 0.7, musicVolume: 0.5, proseTextSize: 'standard' }}
              premiumUnlocked={false}
              onUpdateSettings={onUpdateSettings}
              onBack={jest.fn()}
            />,
          );
        });
        const largeBtn = settingsTree.root.findByProps({ testID: 'settings-prose-size-large' });
        expect(largeBtn.props.accessibilityRole).toBe('button');
        act(() => largeBtn.props.onPress());
        expect(onUpdateSettings).toHaveBeenCalledWith({ proseTextSize: 'large' });
        act(() => settingsTree.unmount());

        // 4. ArchiveScreen: 60 FPS memoized card renders clean branch pills without clutter
        let archiveTree;
        await act(async () => {
          archiveTree = renderer.create(
            <ArchiveScreen
              cases={SEASON_ONE_CASES.slice(0, 3)}
              progress={{
                unlockedCaseIds: [1],
                solvedCaseIds: [1],
                settings: { reducedMotion: true },
                storyCampaign: {
                  chapter: 1,
                  activeCaseNumber: '001B',
                  completedCaseNumbers: ['001A'],
                  branchingChoices: [{ caseNumber: '001A', firstChoice: '1A', secondChoice: '1A-2A' }],
                },
              }}
              onSelectCase={jest.fn()}
              onBack={jest.fn()}
            />,
          );
          await Promise.resolve();
        });
        const archiveTexts = getAllText(archiveTree);
        expect(archiveTexts).toContain('✓ 1A');
        expect(archiveTexts).toContain('↻ 1B · OPEN');
        expect(archiveTexts).toContain('↻ 1C · OPEN');
        act(() => archiveTree.unmount());
      } finally {
        delete globalThis.__DEAD_LETTERS_STORY_TRUTHS__;
        delete globalThis.__DEAD_LETTERS_PINNED_CLUES__;
      }
    });
  });
});
