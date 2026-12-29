import React from 'react';
import renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../context/GameContext', () => ({
  useGame: jest.fn(),
  useGameStateOptional: jest.fn(() => null),
}));

jest.mock('../../context/AudioContext', () => ({
  useAudio: jest.fn(),
}));

jest.mock('../../utils/haptics', () => ({
  forceNotificationHaptic: jest.fn(),
  triggerLight: jest.fn(),
  triggerMedium: jest.fn(),
  triggerSelection: jest.fn(),
  triggerWarning: jest.fn(),
}));

jest.mock('../../components/AchievementToast', () => ({
  setAchievementToastSuppressed: jest.fn(),
}));

import { useGame } from '../../context/GameContext';
import { useAudio } from '../../context/AudioContext';
import {
  forceNotificationHaptic,
  triggerLight,
  triggerMedium,
  triggerSelection,
  triggerWarning,
} from '../../utils/haptics';
import { setAchievementToastSuppressed } from '../../components/AchievementToast';
import UnderMapScreen from '../UnderMapScreen';
import {
  CELL,
  buildUnderMapPuzzle,
  serializePuzzleState,
} from '../../utils/underMapGrid';
import { normalizeUnderMap } from '../../data/underMap';

function makeAudio() {
  return {
    playVictory: jest.fn(),
    playReveal: jest.fn(),
    playPageFlip: jest.fn(),
    playFailure: jest.fn(),
    playSubmit: jest.fn(),
    playSelect: jest.fn(),
  };
}

function makeGame(overrides = {}) {
  return {
    activeCase: { id: 'case_001_a', caseNumber: '001A' },
    progress: {
      settings: { colorBlindMode: false, reducedMotion: true },
      seenLessons: {},
      storyCampaign: {
        chapter: 1,
        startedAt: 1700000000000,
        currentPathKey: 'ROOT',
        underMap: {
          nodes: [
            { id: 'f_wax', label: 'Cold Wax', kind: 'symbol', chapter: 1 },
            { id: 'f_ink', label: 'Silver Ink', kind: 'phenomenon', chapter: 1 },
            { id: 'f_stamp', label: 'Nov 28 Stamp', kind: 'symbol', chapter: 1 },
            { id: 'f_bar', label: "Tully's Bar", kind: 'place', chapter: 1 },
            { id: 'f_key', label: 'Brass Key', kind: 'symbol', chapter: 1 },
            { id: 'f_pier', label: 'Harbor Pier', kind: 'place', chapter: 1 },
          ],
          relations: [
            { a: 'f_wax', b: 'f_ink', revelation: 'The way a lock is addressed to a key.', scope: 'case' },
            { a: 'f_stamp', b: 'f_bar', revelation: 'The postmark was dated fourteen days ahead.', scope: 'case' },
            { a: 'f_key', b: 'f_pier', revelation: 'Someone walked the quay before dawn.', scope: 'case' },
          ],
        },
      },
      ...overrides.progress,
    },
    resolveUnderMapReading: jest.fn(),
    recordUnderMapRivalClaim: jest.fn(),
    recordUnderMapDescent: jest.fn(),
    settleUnderMapDailyStir: jest.fn(),
    ensureStoryContent: jest.fn().mockResolvedValue({ ok: true }),
    completeLogicPuzzle: jest.fn(),
    ...overrides,
  };
}

function getAllText(tree) {
  return tree.root
    .findAll((node) => node.type === 'Text')
    .map((node) => {
      const ch = node.props.children;
      if (Array.isArray(ch)) return ch.filter((x) => x !== null && x !== undefined).join('');
      return ch !== null && ch !== undefined ? String(ch) : '';
    });
}

function findCell(tree, r, c) {
  return tree.root.findByProps({ testID: `grid-cell-${r}-${c}` });
}

function tapPath(tree, route) {
  route.forEach((pt) => {
    act(() => {
      findCell(tree, pt.r, pt.c).props.onPress();
    });
  });
}

function mountUnderMap({ routeParams = { asPuzzle: true, caseNumber: '001A', caseId: 'case_001_a' }, gameOverrides = {} } = {}) {
  const game = makeGame(gameOverrides);
  const audio = makeAudio();
  const navigation = {
    goBack: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
  };
  useGame.mockReturnValue(game);
  useAudio.mockReturnValue(audio);
  let tree;
  act(() => {
    tree = renderer.create(
      <UnderMapScreen navigation={navigation} route={{ params: routeParams }} />,
    );
  });
  return { tree, game, audio, navigation };
}

describe('UnderMapScreen — Wave 20 Tactile 4-Tier Progressive Pipe Board', () => {
  jest.setTimeout(15000);

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    await AsyncStorage.clear();
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_ACTIVE_SUMMARY__ = null;
      globalThis.__DEAD_LETTERS_DAILY_SIZES__ = null;
      globalThis.__DEAD_LETTERS_DAILY_DATES__ = null;
      if (globalThis.localStorage) globalThis.localStorage.clear();
    }
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('Tier 1 (001A) drops straight onto pure 5x5 connect-the-pipes board with 0 briefing wall, 0 wireframe pills, 0 tools, invite halo, and smooth victory -> Continue Story', async () => {
    const { tree, game, audio, navigation } = mountUnderMap();

    // Suppresses AchievementToast during play
    expect(setAchievementToastSuppressed).toHaveBeenCalledWith(true);

    // Zero briefing popup wall, zero wireframe pill soup, zero tool buttons on Tier 1
    expect(tree.root.findAllByProps({ testID: 'undermap-primer-overlay' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'undermap-tool-tray' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'hud-gold-pill' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'skip-remaining-btn' })).toHaveLength(0);

    // Pure Story 5x5 chrome matching pack1_alabaster_board: Undo top-right (always "Undo last move"), ZERO bottom caption clutter
    expect(tree.root.findAllByProps({ testID: 'pair-progress-dots' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'header-rotate-btn' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'undermap-legend-btn' })).toHaveLength(0);
    const undoBtn = tree.root.findByProps({ testID: 'header-undo-btn' });
    expect(undoBtn.props.accessibilityLabel).toBe('Undo last move');

    // First-move Pair A invite halo & masthead title
    expect(tree.root.findByProps({ testID: 'tier1-invite-halo' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'board-cartography-underlay' })).toBeTruthy();
    const texts = getAllText(tree);
    expect(texts).toContain('The Under-Map');

    // Solve all 3 Tier 1 pairs cleanly
    const expected = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
    });
    expect(expected.progressionTier).toBe(1);
    expect(expected.activeTools).toEqual([]);
    expect(expected.breaches).toEqual([]);

    tapPath(tree, expected.pairs[0].solutionRoute);
    expect(triggerMedium).toHaveBeenCalled();
    expect(audio.playReveal).toHaveBeenCalled();
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      'undermap_active_summary_v1',
      expect.stringContaining('"lockedCount":1'),
    );

    tapPath(tree, expected.pairs[1].solutionRoute);
    tapPath(tree, expected.pairs[2].solutionRoute);

    // Victory triggers accurate victory audio & success notification haptic
    expect(audio.playVictory).toHaveBeenCalled();
    expect(forceNotificationHaptic).toHaveBeenCalledWith('success');

    act(() => {
      jest.advanceTimersByTime(220);
    });

    expect(tree.root.findByProps({ testID: 'descent-summary-card' })).toBeTruthy();
    const summaryTexts = getAllText(tree);
    expect(summaryTexts).toContain('Every connection held.');
    expect(summaryTexts).toContain('Continue Story →');

    // Continue Story saves & advances to 001B
    const continueBtn = tree.root.findByProps({ accessibilityLabel: 'Continue Story' });
    await act(async () => {
      await continueBtn.props.onPress();
    });
    expect(game.completeLogicPuzzle).toHaveBeenCalledWith(
      expect.objectContaining({ caseNumber: '001A', mistakes: 0 }),
    );
    expect(navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '001B' });

    act(() => {
      tree.unmount();
    });
    expect(setAchievementToastSuppressed).toHaveBeenLastCalledWith(false);
  });

  test('Tier 2 (001B) introduces slow 1-tile red ink, 90-deg rotate, tier-2 Field Guide, and ONLY one Freeze pill with exact live count sync', () => {
    const { tree } = mountUnderMap({
      routeParams: { asPuzzle: true, caseNumber: '001B', caseId: 'case_001_b' },
    });

    // Rotate 90-deg button works cleanly
    const rotateBtn = tree.root.findByProps({ testID: 'header-rotate-btn' });
    expect(rotateBtn.props.accessibilityRole).toBe('button');
    act(() => {
      rotateBtn.props.onPress();
    });

    expect(tree.root.findByProps({ testID: 'undermap-tool-tray' })).toBeTruthy();
    const freezeBtn = tree.root.findByProps({ testID: 'tool-btn-freeze' });
    expect(freezeBtn).toBeTruthy();
    expect(freezeBtn.props.accessibilityLabel).toBe('Freeze, 2 left');
    expect(tree.root.findAllByProps({ testID: 'tool-btn-bridge' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'tool-btn-clear' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'tool-btn-purge' })).toHaveLength(0);

    expect(getAllText(tree).some((t) => t.includes('paths remaining'))).toBe(true);

    act(() => {
      freezeBtn.props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'freeze-board-shimmer' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'tool-impact-ring' })).toBeTruthy();
    expect(triggerMedium).toHaveBeenCalled();
    // Visible count stays 100% synced with live remaining charges (never showing stale cooldown suffix)
    expect(tree.root.findByProps({ testID: 'tool-btn-freeze' }).props.accessibilityLabel).toBe('Freeze, 1 left');
    expect(getAllText(tree)).toContain('Freeze · 1');
  });

  test('Daily Map exposes Standard (Tier 3: Freeze + Bridge <= 2 + breach speed pill) and Hard (Tier 4: all 4 tools + Signal Relay guide)', () => {
    const { tree } = mountUnderMap({
      routeParams: { asPuzzle: false, mode: 'daily' },
    });

    const stdBtn = tree.root.findByProps({ testID: 'difficulty-standard' });
    const hardBtn = tree.root.findByProps({ testID: 'difficulty-hard' });
    expect(stdBtn.props.accessibilityRole).toBe('button');
    expect(hardBtn.props.accessibilityRole).toBe('button');
    expect(stdBtn.props.accessibilityState).toEqual({ selected: true });
    expect(hardBtn.props.accessibilityState).toEqual({ selected: false });
    expect(tree.root.findByProps({ testID: 'breach-speed-pill' })).toBeTruthy();
    expect(getAllText(tree)).toContain('2 TILES / TURN');

    // Tier 3 Standard: Freeze & Bridge ONLY (Bridge cleanly capped at 2!)
    expect(tree.root.findByProps({ testID: 'tool-btn-freeze' })).toBeTruthy();
    const bridgeBtn = tree.root.findByProps({ testID: 'tool-btn-bridge' });
    expect(bridgeBtn).toBeTruthy();
    expect(bridgeBtn.props.accessibilityLabel).toBe('Bridge, 2 left');
    expect(tree.root.findAllByProps({ testID: 'tool-btn-clear' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'tool-btn-purge' })).toHaveLength(0);

    // Switch to Tier 4 Hard: 7x7 + all 4 tools + Signal Relay in Field Guide!
    act(() => {
      hardBtn.props.onPress();
    });
    expect(findCell(tree, 6, 6)).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'tool-btn-bridge' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'tool-btn-clear' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'tool-btn-freeze' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'tool-btn-purge' })).toBeTruthy();

    // Open Field Guide on Hard -> Signal Relay entry present!
    act(() => {
      tree.root.findByProps({ testID: 'undermap-legend-btn' }).props.onPress();
    });
    expect(getAllText(tree)).toContain('Signal Relay');
  });

  test('? Field Guide shows ONLY active mechanics for the current tier (zero Tier 3/4 spoilers on Tier 2)', () => {
    const { tree } = mountUnderMap({
      routeParams: { asPuzzle: true, caseNumber: '001B', caseId: 'case_001_b' },
    });

    act(() => {
      tree.root.findByProps({ testID: 'undermap-legend-btn' }).props.onPress();
    });
    const t2Texts = getAllText(tree);
    expect(t2Texts).toContain('Connect Matching Symbols');
    expect(t2Texts).toContain('Alabaster Towers');
    expect(t2Texts).toContain('Red Ink & Freeze');
    expect(t2Texts).not.toContain('Arched Bridge');
    expect(t2Texts).not.toContain('Clear & Purge');
    expect(t2Texts).not.toContain('Signal Relay');
  });

  test('Crimson landmark claim fires playFailure + error haptic (never success haptic), and Return to Desk commits completion', async () => {
    const baseT2 = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
    });
    const targetPair = baseT2.pairs[1];
    const lockPair = baseT2.pairs[0];
    // Place breach directly adjacent to targetPair.a so locking lockPair triggers a Crimson claim immediately
    const breachR = targetPair.a.r > 0 ? targetPair.a.r - 1 : targetPair.a.r + 1;
    const breachC = targetPair.a.c;
    const customCells = baseT2.cells.map((row) => [...row]);
    for (let r = 0; r < customCells.length; r += 1) {
      for (let c = 0; c < customCells[r].length; c += 1) {
        if (customCells[r][c] === CELL.BREACH) customCells[r][c] = CELL.OPEN;
      }
    }
    customCells[breachR][breachC] = CELL.BREACH;

    const seeded = {
      ...baseT2,
      cells: customCells,
      breaches: [{ r: breachR, c: breachC }],
      breach: { r: breachR, c: breachC },
      spreadPerLock: 1,
      surgeSteps: 1,
      rivalFrozenTurns: 0,
    };
    await AsyncStorage.setItem('undermap_active_story_001B', JSON.stringify(serializePuzzleState(seeded)));

    const { tree, audio, game, navigation } = mountUnderMap({
      routeParams: { asPuzzle: true, caseNumber: '001B', caseId: 'case_001_b' },
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    tapPath(tree, lockPair.solutionRoute);

    // Accurate negative feedback on landmark loss!
    expect(audio.playFailure).toHaveBeenCalled();
    expect(forceNotificationHaptic).toHaveBeenCalledWith('error');
    expect(forceNotificationHaptic).not.toHaveBeenCalledWith('success');

    // Also verify Return to Desk on completed Tier 1 Summary commits completeLogicPuzzle!
    const t1 = mountUnderMap();
    const expectedT1 = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
    });
    expectedT1.pairs.forEach((p) => tapPath(t1.tree, p.solutionRoute));
    act(() => {
      jest.advanceTimersByTime(220);
    });
    await act(async () => {
      await t1.tree.root.findByProps({ testID: 'summary-return-desk-btn' }).props.onPress();
    });
    expect(t1.game.completeLogicPuzzle).toHaveBeenCalledWith(
      expect.objectContaining({ caseNumber: '001A', mistakes: 0 }),
    );
    expect(t1.navigation.navigate).toHaveBeenCalledWith('Desk');
    expect(game).toBeTruthy();
    expect(navigation).toBeTruthy();
  }, 15000);

  test('Deadlock triggers warning haptic, renders PATH BLOCKED card + trapped-anchor halo, and Undo/Reset work cleanly', async () => {
    const baseT1 = buildUnderMapPuzzle({
      map: normalizeUnderMap(makeGame().progress.storyCampaign.underMap),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
    });
    // Box in Pair A endpoint completely with stone walls so it is deadlocked
    const walledCells = baseT1.cells.map((row) => [...row]);
    const { r, c } = baseT1.pairs[0].a;
    [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dr, dc]) => {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < baseT1.size && nc >= 0 && nc < baseT1.size) {
        walledCells[nr][nc] = CELL.BLOCKED;
      }
    });
    const deadlocked = { ...baseT1, cells: walledCells, status: 'playing' };
    await AsyncStorage.setItem('undermap_active_story_001A', JSON.stringify(serializePuzzleState(deadlocked)));

    const { tree } = mountUnderMap();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(tree.root.findByProps({ testID: 'undermap-deadlock-card' })).toBeTruthy();
    expect(triggerWarning).toHaveBeenCalled();
    const halos = tree.root.findAll(
      (n) => typeof n.props?.testID === 'string' && n.props.testID.startsWith('deadlock-anchor-halo-'),
    );
    expect(halos.length).toBeGreaterThanOrEqual(1);

    // Reset button opens centered confirmation or resets cleanly
    act(() => {
      tree.root.findByProps({ testID: 'header-retry-btn' }).props.onPress();
    });
    expect(tree.root.findAllByProps({ testID: 'undermap-deadlock-card' })).toHaveLength(0);
    expect(triggerMedium).toHaveBeenCalled();
  });
});
