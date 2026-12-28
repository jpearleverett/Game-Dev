import {
  CELL,
  DAILY_DRIFT_MODIFIERS,
  DRIFT_REVELATION_POOLS,
  DRIFT_REVELATION_TEMPLATES,
  MAX_PERSISTED_UNDO,
  MAX_UNDO_HISTORY,
  PAIR_PALETTE,
  PRACTICE_PAIRS,
  STORY_EDGE_LABELS,
  STORY_PREP_LABELS,
  STORY_TOOL_CLUE_CAP,
  STORY_TOOL_MAX_CAP,
  STORY_TOOL_TOTAL_CLUE_CAP,
  TOOL_META,
  activateTool,
  advanceRivalSurge,
  applyToolAt,
  buildUnderMapPuzzle,
  canEnterCell,
  cancelDraft,
  cellKey,
  computeCaseToolDetails,
  computeDraftPreviewTelegraph,
  computeRivalTelegraph,
  computeToolLoadout,
  detectDeadlock,
  extendDraftTo,
  finishScarredBoard,
  formatDriftRevelation,
  getBankedToolForDailyBonus,
  getBoardSpec,
  getClueToolCounts,
  getDailyDriftModifier,
  getFragmentToolGrant,
  getLockedPathAxisAt,
  getPathAxisAt,
  getValidToolTargets,
  handleCellTap,
  isBoardStalled,
  isPairReachable,
  restorePuzzleState,
  selectBoardPairs,
  serializePuzzleState,
  startDraftAt,
  undoLastMove,
} from '../underMapGrid';
import {
  FRAGMENT_KIND,
  addFragments,
  createBlankUnderMap,
} from '../../data/underMap';

function makeRichMap(overrides = {}) {
  return {
    fragments: [
      { id: 'f1', label: 'A seal that was never warm', kind: FRAGMENT_KIND.SYMBOL, detail: 'Cold wax.', seen: 2 },
      { id: 'f2', label: 'The shifting silver ink', kind: FRAGMENT_KIND.PHENOMENON, detail: 'Tilts in lamplight.', seen: 1 },
      { id: 'f3', label: 'Fulton Exchange', kind: FRAGMENT_KIND.PLACE, detail: 'Soaped windows.', seen: 1 },
      { id: 'f4', label: 'Margot Perrin', kind: FRAGMENT_KIND.PERSON, detail: 'Unaged photograph.', seen: 1 },
      { id: 'f5', label: 'A letter in his own hand', kind: FRAGMENT_KIND.PHENOMENON, detail: 'Hooked R.', seen: 1 },
      { id: 'f6', label: 'November 28th', kind: FRAGMENT_KIND.SYMBOL, detail: 'Future postmark.', seen: 1 },
    ],
    relations: [
      { id: 'r1', a: 'f1', b: 'f2', revelation: 'It was addressed to you the way a lock is addressed to a key.' },
      { id: 'r2', a: 'f3', b: 'f4', revelation: 'Margot Perrin signed the Fulton annex lease in 1952.' },
      { id: 'r3', a: 'f5', b: 'f6', revelation: 'The letter was mailed from a day Marden has not reached yet.' },
    ],
    connections: [],
    nodes: [],
    ...overrides,
  };
}

describe('underMapGrid — Marden Ley-Line Cartography engine', () => {
  test('scales grid size, 001A->001B dual-breach escalation, 7x7 Hard Daily, unique 5-icon palette, and pairIcon', () => {
    expect(PAIR_PALETTE).toHaveLength(5);
    expect(PAIR_PALETTE[4]).toMatchObject({
      id: 'emerald',
      glyph: 'E',
      color: '#34D399',
      icon: 'key-variant',
    });
    expect(new Set(PAIR_PALETTE.map((p) => p.icon)).size).toBe(5);

    expect(getBoardSpec({ chapter: 1, caseNumber: '001A', mode: 'story', availableRelations: 0 })).toMatchObject({
      size: 5,
      targetPairs: 3,
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 2,
      actLabel: 'ISSUE 01·A · 5×5',
    });

    expect(getBoardSpec({ chapter: 1, caseNumber: '001B', mode: 'story' })).toMatchObject({
      size: 6,
      targetPairs: 4,
      breachCount: 2,
      relayCount: 1,
      barricadeCount: 4,
      actLabel: 'ISSUE 01·B · 6×6 · DUAL BREACH',
    });
    expect(getBoardSpec({ chapter: 1, subchapter: 2, mode: 'story' })).toMatchObject({
      size: 6,
      targetPairs: 4,
      breachCount: 2,
      actLabel: 'ISSUE 01·B · 6×6 · DUAL BREACH',
    });

    expect(getBoardSpec({ chapter: 1, mode: 'daily', difficulty: 'standard' })).toMatchObject({
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 1,
      actLabel: 'DAILY DRIFT · 6×6',
    });
    expect(getBoardSpec({ chapter: 1, mode: 'daily', difficulty: 'hard' })).toMatchObject({
      size: 7,
      targetPairs: 5,
      breachCount: 2,
      relayCount: 2,
      barricadeCount: 5,
      actLabel: 'DAILY DRIFT · 7×7 HARD',
    });

    const hardDaily = buildUnderMapPuzzle({
      map: { fragments: [], relations: [], connections: [], nodes: [] },
      chapter: 1,
      caseNumber: '2026-12-27',
      mode: 'daily',
      difficulty: 'hard',
      seedSalt: 0,
    });
    expect(hardDaily.size).toBe(7);
    expect(hardDaily.pairs).toHaveLength(5);
    expect(hardDaily.pairs[4].pairIcon).toBe('key-variant');
    expect(hardDaily.breaches).toHaveLength(2);
    expect(hardDaily.parMoves).toBe(5);
  });

  test('REGRESSION #1 FIX: honest OBSERVANT perk starts with rivalFrozenTurns: 1 and advances 0 crimson tiles on Lock #1', () => {
    expect(STORY_EDGE_LABELS.observant).toBe('OBSERVANT · BREACH DELAYED (1 LOCK)');
    const map = makeRichMap();

    for (let salt = 0; salt < 15; salt += 1) {
      const obs = buildUnderMapPuzzle({
        map,
        chapter: 1,
        caseNumber: '001A',
        mode: 'story',
        seedSalt: salt,
        storyEdge: 'observant',
      });
      expect(obs.storyEdge).toBe('observant');
      expect(obs.storyEdgeLabel).toBe('OBSERVANT · BREACH DELAYED (1 LOCK)');
      expect(obs.rivalFrozenTurns).toBe(1);
      expect(obs.telegraph.frozen).toBe(true);
      expect(obs.telegraph.steps).toEqual([]);

      // Breaches ALSO spawn >= 2 tiles away from every landmark
      obs.breaches.forEach((b) => {
        obs.pairs.forEach((p) => {
          const da = Math.abs(b.r - p.a.r) + Math.abs(b.c - p.a.c);
          const db = Math.abs(b.r - p.b.r) + Math.abs(b.c - p.b.c);
          expect(Math.min(da, db)).toBeGreaterThanOrEqual(2);
        });
      });
    }

    // Verify Lock #1 advances 0 crimson tiles, decrements rivalFrozenTurns -> 0, and wakes up breaches for Lock #2!
    const obs0 = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      storyEdge: 'observant',
    });

    // Tapping FREEZE on Turn 0 does not double-stack or waste a charge
    const freezeAttempt = activateTool({ ...obs0, tools: { ...obs0.tools, freeze: 1 } }, 'freeze');
    expect(freezeAttempt.tools.freeze).toBe(1);
    expect(freezeAttempt.rivalFrozenTurns).toBe(1);

    // Lock Pair 0 -> 0 crimson spread tiles!
    const p0 = obs0.pairs[0];
    let afterLock1 = startDraftAt(obs0, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      afterLock1 = extendDraftTo(afterLock1, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    const crimsonCountAfterLock1 = afterLock1.cells.flat().filter((c) => c === CELL.CRIMSON).length;
    expect(crimsonCountAfterLock1).toBe(0);
    expect(afterLock1.rivalFrozenTurns).toBe(0);
    expect(afterLock1.lastEvent?.type).toBe('rival_frozen_skip');
    expect(afterLock1.telegraph.frozen).toBe(false);
  });

  test('REGRESSION #2 FIX: FREEZE + Signal Relay never self-refunds freeze on the same lock, and cleanNoUndoMastery distinguishes 0-undo clears', () => {
    // Deterministic 5x5 grid with a Relay right on Pair 0's path!
    const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    cells[0][1] = CELL.RELAY;
    cells[4][4] = CELL.BREACH;

    const base = {
      seed: 'freeze_relay_test',
      mode: 'story',
      difficulty: 'standard',
      size: 5,
      actLabel: 'ISSUE 01·A · 5×5',
      surgeSteps: 2,
      parMoves: 2,
      zeroToolBonus: false,
      cleanNoUndoMastery: false,
      flawlessMastery: false,
      priorDailyBonus: 0,
      bankedToolId: null,
      bankedToolLabel: null,
      awaitingRescueDecision: false,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 2, c: 0 }, b: { r: 2, c: 2 }, aLabel: 'Fulton', bLabel: 'Pier', solutionRoute: [] },
      ],
      breaches: [{ r: 4, c: 4 }],
      bridges: {},
      claimedRelays: {},
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      draft: null,
      activeTool: null,
      // Even when freeze drops to 0 (lowest!), purge=1, bridge=1, clear=1: Relay MUST NOT recharge freeze!
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    // Activate FREEZE -> freeze drops 1 -> 0, usedFreezeThisTurn = true
    const frozen = activateTool(base, 'freeze');
    expect(frozen.tools.freeze).toBe(0);
    expect(frozen.usedFreezeThisTurn).toBe(true);

    // Persists usedFreezeThisTurn across serialization & restore!
    const restoredFrozen = restorePuzzleState(JSON.stringify(serializePuzzleState(frozen)));
    expect(restoredFrozen.usedFreezeThisTurn).toBe(true);

    // Undoing FREEZE cleanly restores usedFreezeThisTurn = false
    const undoneFreeze = undoLastMove(frozen);
    expect(undoneFreeze.usedFreezeThisTurn).toBe(false);
    expect(undoneFreeze.tools.freeze).toBe(1);

    // Lock Pair 1 across Relay (0,1) on the frozen lock -> MUST recharge purge (NOT freeze!) and reset usedFreezeThisTurn = false!
    let afterRelay = startDraftAt(frozen, 0, 0);
    afterRelay = extendDraftTo(afterRelay, 0, 1);
    afterRelay = extendDraftTo(afterRelay, 0, 2);
    expect(afterRelay.tools.freeze).toBe(0);
    expect(afterRelay.tools.purge).toBe(2);
    expect(afterRelay.usedFreezeThisTurn).toBe(false);

    // Edge case: when ALL non-freeze tools are already at cap (3) and usedFreezeThisTurn is true, skip self-refund!
    const allOtherCapped = activateTool({ ...base, tools: { bridge: 3, clear: 3, freeze: 1, purge: 3 } }, 'freeze');
    let afterCappedRelay = startDraftAt(allOtherCapped, 0, 0);
    afterCappedRelay = extendDraftTo(afterCappedRelay, 0, 1);
    afterCappedRelay = extendDraftTo(afterCappedRelay, 0, 2);
    expect(afterCappedRelay.tools.freeze).toBe(0);
    expect(afterCappedRelay.usedFreezeThisTurn).toBe(false);

    // On a turn WITHOUT FREEZE, Relay CAN recharge empty freeze normally!
    const noFreezeBase = { ...base, tools: { bridge: 1, clear: 1, freeze: 0, purge: 1 }, usedFreezeThisTurn: false };
    let afterNormalRelay = startDraftAt(noFreezeBase, 0, 0);
    afterNormalRelay = extendDraftTo(afterNormalRelay, 0, 1);
    afterNormalRelay = extendDraftTo(afterNormalRelay, 0, 2);
    expect(afterNormalRelay.tools.freeze).toBe(1);

    // cleanNoUndoMastery vs flawlessMastery:
    // Lock Pair 2 on `afterRelay` (1 tool used, 0 undos) -> cleanNoUndoMastery: true, flawlessMastery: false!
    let finishedTactical = startDraftAt(afterRelay, 2, 0);
    finishedTactical = extendDraftTo(finishedTactical, 2, 1);
    finishedTactical = extendDraftTo(finishedTactical, 2, 2);
    expect(finishedTactical.status).toBe('mastery');
    expect(finishedTactical.toolsUsed).toBe(1);
    expect(finishedTactical.undosUsed).toBe(0);
    expect(finishedTactical.cleanNoUndoMastery).toBe(true);
    expect(finishedTactical.flawlessMastery).toBe(false);
  });

  test('dual choice coupling (storyEdge + storyPrep) & deductionBonusTool grant visible capped charges and persist cleanly', () => {
    expect(STORY_PREP_LABELS).toEqual({
      bridge: 'PREP · +1 BRIDGE',
      clear: 'PREP · +1 CLEAR',
      freeze: 'PREP · +1 FREEZE',
      purge: 'PREP · +1 PURGE',
    });

    const map = makeRichMap();
    const base = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001A', mode: 'story', seedSalt: 0 });
    const boosted = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      storyEdge: 'bold',
      storyPrep: 'bridge',
      deductionBonusTool: 'purge',
    });

    expect(boosted.storyEdge).toBe('bold');
    expect(boosted.storyPrep).toBe('bridge');
    expect(boosted.storyPrepLabel).toBe('PREP · +1 BRIDGE');
    expect(boosted.deductionBonusTool).toBe('purge');
    expect(boosted.deductionBonusLabel).toBe('DEDUCTION · +1 PURGE');
    expect(boosted.tools.clear).toBe(Math.min(STORY_TOOL_MAX_CAP, base.tools.clear + 1));
    expect(boosted.tools.bridge).toBe(Math.min(STORY_TOOL_MAX_CAP, base.tools.bridge + 1));
    expect(boosted.tools.purge).toBe(Math.min(STORY_TOOL_MAX_CAP, base.tools.purge + 1));

    // computeCaseToolDetails also reflects storyPrep + deductionBonusTool in both tools and toolCaps!
    const details = computeCaseToolDetails(map, {
      mode: 'story',
      applyFloor: false,
      storyEdge: 'bold',
      storyPrep: 'bridge',
      deductionBonusTool: 'purge',
    });
    expect(details.tools.bridge).toBe(2);
    expect(details.toolCaps.bridge).toBe(2);
    expect(details.tools.clear).toBe(2);
    expect(details.toolCaps.clear).toBe(2);
    expect(details.tools.purge).toBe(3);
    expect(details.toolCaps.purge).toBe(3);

    // Persists cleanly across serializePuzzleState & restorePuzzleState
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(boosted)));
    expect(restored.storyEdge).toBe('bold');
    expect(restored.storyPrep).toBe('bridge');
    expect(restored.storyPrepLabel).toBe('PREP · +1 BRIDGE');
    expect(restored.deductionBonusTool).toBe('purge');
    expect(restored.deductionBonusLabel).toBe('DEDUCTION · +1 PURGE');
  });

  test('Daily Drift rotating modifiers apply cleanly across 4 consecutive days & persist across reload', () => {
    expect(DAILY_DRIFT_MODIFIERS).toHaveLength(4);
    const dates = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'];
    const mods = dates.map((d) => getDailyDriftModifier(d));
    // All 4 consecutive calendar dates produce 4 distinct rotating modifiers!
    expect(new Set(mods.map((m) => m.id)).size).toBe(4);

    const byId = Object.fromEntries(mods.map((m, idx) => [m.id, dates[idx]]));
    const map = makeRichMap();
    const countRelays = (p) => p.cells.flat().filter((c) => c === CELL.RELAY).length;

    const highTide = buildUnderMapPuzzle({ map, mode: 'daily', caseNumber: byId.high_tide, difficulty: 'standard' });
    expect(highTide.dailyModifier).toBe('high_tide');
    expect(highTide.dailyModifierLabel).toBe('HIGH TIDE · 2 SIGNAL RELAYS');
    expect(countRelays(highTide)).toBeGreaterThanOrEqual(2);

    const ironFog = buildUnderMapPuzzle({ map, mode: 'daily', caseNumber: byId.iron_fog, difficulty: 'standard' });
    expect(ironFog.dailyModifier).toBe('iron_fog');
    expect(ironFog.dailyModifierLabel).toBe('IRON FOG · +2 BARRICADES · +1 CLEAR');
    expect(ironFog.tools.clear).toBe(2);

    const dualSurge = buildUnderMapPuzzle({ map, mode: 'daily', caseNumber: byId.dual_surge, difficulty: 'standard' });
    expect(dualSurge.dailyModifier).toBe('dual_surge');
    expect(dualSurge.dailyModifierLabel).toBe('DUAL SURGE · 2 BREACHES · +1 FREEZE');
    expect(dualSurge.breaches).toHaveLength(2);
    expect(dualSurge.tools.freeze).toBe(2);

    const crossingNight = buildUnderMapPuzzle({ map, mode: 'daily', caseNumber: byId.crossing_night, difficulty: 'standard' });
    expect(crossingNight.dailyModifier).toBe('crossing_night');
    expect(crossingNight.dailyModifierLabel).toBe('CROSSING NIGHT · +1 BRIDGE');
    expect(crossingNight.tools.bridge).toBe(2);

    // Persists cleanly across reload
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(dualSurge)));
    expect(restored.dailyModifier).toBe('dual_surge');
    expect(restored.dailyModifierLabel).toBe('DUAL SURGE · 2 BREACHES · +1 FREEZE');
  });

  test('selectBoardPairs strictly enforces 0 duplicate endpoints on story boards and never mixes raw story names with mismatched flavor on Daily/Practice', () => {
    // Story map with 3 relations ALL reusing "Margot Perrin"!
    const dupStoryMap = {
      fragments: [
        { id: 'f_m', label: 'Margot Perrin', kind: FRAGMENT_KIND.PERSON, caseNumber: '001B' },
        { id: 'f_1', label: 'Survey Sheet', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B' },
        { id: 'f_2', label: 'Fulton Exchange', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B' },
        { id: 'f_3', label: 'Harbor Bell', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001B' },
      ],
      relations: [
        { id: 'r1', a: 'f_m', b: 'f_1', caseNumber: '001B', revelation: 'Truth one.' },
        { id: 'r2', a: 'f_m', b: 'f_2', caseNumber: '001B', revelation: 'Truth two.' },
        { id: 'r3', a: 'f_m', b: 'f_3', caseNumber: '001B', revelation: 'Truth three.' },
      ],
      connections: [],
      nodes: [],
    };
    const storyPairs = selectBoardPairs(dupStoryMap, { targetPairs: 4, mode: 'story', seed: 'dup_test', caseNumber: '001B' });
    expect(storyPairs).toHaveLength(4);
    const allLabels = storyPairs.flatMap((p) => [p.aLabel.toLowerCase(), p.bLabel.toLowerCase()]);
    expect(new Set(allLabels).size).toBe(8); // STRICTLY ZERO DUPLICATE LANDMARKS!
    expect(allLabels.filter((l) => l === 'margot perrin')).toHaveLength(1);

    // Daily/Practice with raw story fragments and NO authored relations MUST use curated PRACTICE_PAIRS directly (never mixing "Cold Wax <-> Benny" with generic canal flavor!)
    const practiceLabels = new Set(PRACTICE_PAIRS.flatMap((p) => [p.aLabel, p.bLabel]));
    const unlinkedStoryMap = {
      fragments: [
        { id: 'f1', label: 'Cold Wax', kind: FRAGMENT_KIND.SYMBOL },
        { id: 'f2', label: 'Benny from the front desk', kind: FRAGMENT_KIND.PERSON },
        { id: 'f3', label: 'The shifting silver ink', kind: FRAGMENT_KIND.PHENOMENON },
        { id: 'f4', label: 'November 28th', kind: FRAGMENT_KIND.SYMBOL },
      ],
      relations: [],
      connections: [],
      nodes: [],
    };
    ['daily', 'practice'].forEach((mode) => {
      const pairs = selectBoardPairs(unlinkedStoryMap, { targetPairs: 4, mode, seed: `clean_${mode}` });
      expect(pairs).toHaveLength(4);
      pairs.forEach((p) => {
        expect(practiceLabels.has(p.aLabel)).toBe(true);
        expect(practiceLabels.has(p.bLabel)).toBe(true);
        expect(p.aLabel).not.toBe('Benny from the front desk');
        expect(p.bLabel).not.toBe('Benny from the front desk');
      });
    });
  });

  test('per-case tool economy: fragmentAwardsByKey, toolCaps, getFragmentToolGrant, smart overflow, and applyFloor: false', () => {
    expect(STORY_TOOL_CLUE_CAP).toBe(1);
    expect(STORY_TOOL_MAX_CAP).toBe(3);
    expect(STORY_TOOL_TOTAL_CLUE_CAP).toBe(5);

    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'Benny from the front desk', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 }]);
    expect(m.fragments[0].discoveredInCases).toEqual(['001A']);
    expect(addFragments(m, [{ label: 'Benny from the front desk', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 }])).toBe(m);

    const d1 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d1.tools).toEqual({ bridge: 0, clear: 0, freeze: 1, purge: 0 });
    expect(d1.toolCaps).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(getFragmentToolGrant(m, 'Benny from the front desk', { caseNumber: '001A' })).toMatchObject({
      nativeToolId: 'freeze',
      grantedToolId: 'freeze',
      wasOverflow: false,
    });

    m = addFragments(m, [{ label: 'A seal that was never warm', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'The shifting silver ink', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'The handwriting was his', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', chapter: 1 }]);

    const d4 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d4.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(d4.fragmentAwardsByKey['the handwriting was his']).toMatchObject({
      nativeToolId: 'purge',
      grantedToolId: 'clear',
      wasOverflow: true,
    });
    expect(getClueToolCounts(makeRichMap())).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 2 });
    expect(computeToolLoadout(m, { caseNumber: '001B', applyFloor: false })).toEqual({
      bridge: 0,
      clear: 0,
      freeze: 0,
      purge: 0,
    });
  });

  test('210-board stress test incl. 001B 6x6 dual-breach & Daily modifiers: 100% disjoint solvable, non-entombed, interior breaches, 0 duplicate labels', () => {
    const map = makeRichMap();
    const configs = [
      { chapter: 1, caseNumber: '001A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'standard', checkZeroToolFairness: false },
      { chapter: 6, caseNumber: '006A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: false },
      { chapter: 11, caseNumber: '011A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: false },
      { chapter: 1, caseNumber: '2026-12-27', mode: 'daily', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 1, caseNumber: '2026-12-29', mode: 'daily', difficulty: 'hard', checkZeroToolFairness: false },
      { chapter: 1, caseNumber: '001A', mode: 'practice', difficulty: 'hard', checkZeroToolFairness: false },
    ];

    let totalBoards = 0;
    let primaryInteriorCount = 0;
    let primaryCornerCount = 0;
    let doubleThreatViolations = 0;

    configs.forEach((cfg) => {
      for (let salt = 0; salt < 30; salt += 1) {
        totalBoards += 1;
        const state = buildUnderMapPuzzle({
          map,
          chapter: cfg.chapter,
          caseNumber: cfg.caseNumber,
          mode: cfg.mode,
          difficulty: cfg.difficulty,
          seedSalt: salt,
        });

        const spec = getBoardSpec({
          chapter: cfg.chapter,
          caseNumber: cfg.caseNumber,
          mode: cfg.mode,
          availableRelations: map.relations.length,
          difficulty: cfg.difficulty,
        });
        const mod = cfg.mode === 'daily' ? getDailyDriftModifier(cfg.caseNumber) : null;
        const expectedBreaches = Math.max(spec.breachCount, mod?.minBreaches || 0);

        expect(state.pairs).toHaveLength(spec.targetPairs);
        expect(state.breaches).toHaveLength(expectedBreaches);
        expect(state.telegraph.contained).toBe(false);
        expect(state.telegraph.steps.length).toBeGreaterThan(0);
        expect(state.telegraph.breachTelegraphs).toHaveLength(expectedBreaches);
        expect(state.telegraph.allSteps.length).toBeGreaterThan(0);

        const primaryBreach = state.breaches[0];
        const isPrimaryInterior = primaryBreach.r >= 1
          && primaryBreach.r <= state.size - 2
          && primaryBreach.c >= 1
          && primaryBreach.c <= state.size - 2;
        const isPrimaryCorner = (primaryBreach.r === 0 || primaryBreach.r === state.size - 1)
          && (primaryBreach.c === 0 || primaryBreach.c === state.size - 1);
        if (isPrimaryInterior) primaryInteriorCount += 1;
        if (isPrimaryCorner) primaryCornerCount += 1;

        if (cfg.checkZeroToolFairness && expectedBreaches === 1) {
          const closePairs = state.pairs.filter((p) => {
            const d = Math.min(
              Math.abs(primaryBreach.r - p.a.r) + Math.abs(primaryBreach.c - p.a.c),
              Math.abs(primaryBreach.r - p.b.r) + Math.abs(primaryBreach.c - p.b.c),
            );
            return d <= 2;
          });
          if (closePairs.length >= 2) doubleThreatViolations += 1;
        }

        state.breaches.forEach((breach) => {
          const bk = cellKey(breach.r, breach.c);
          const bt = state.telegraph.breachTelegraphs.find((entry) => entry.breachKey === bk);
          expect(bt).toBeTruthy();
          expect(bt.contained).toBe(false);
          expect(bt.steps.length).toBeGreaterThan(0);

          const isInterior = breach.r >= 1
            && breach.r <= state.size - 2
            && breach.c >= 1
            && breach.c <= state.size - 2;
          if (isInterior) {
            const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
            const openExits = dirs.filter(([dr, dc]) => {
              const nr = breach.r + dr;
              const nc = breach.c + dc;
              if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) return false;
              const t = state.cells[nr][nc];
              return t !== CELL.BLOCKED && t !== CELL.BREACH;
            }).length;
            expect(openExits).toBeGreaterThanOrEqual(3);
          }
        });

        const labels = new Set();
        const occupied = new Set();
        state.pairs.forEach((pair) => {
          expect(pair.pairIcon).toBeTruthy();
          expect(labels.has(pair.aLabel.toLowerCase())).toBe(false);
          expect(labels.has(pair.bLabel.toLowerCase())).toBe(false);
          labels.add(pair.aLabel.toLowerCase());
          labels.add(pair.bLabel.toLowerCase());
          expect(pair.solutionRoute.length).toBeGreaterThanOrEqual(4);
          expect(isPairReachable(state, pair)).toBe(true);
          pair.solutionRoute.forEach((pt, idx) => {
            const k = cellKey(pt.r, pt.c);
            expect(occupied.has(k)).toBe(false);
            occupied.add(k);
            expect(state.cells[pt.r][pt.c]).not.toBe(CELL.BLOCKED);
            expect(state.cells[pt.r][pt.c]).not.toBe(CELL.BREACH);
            if (idx > 0) {
              const prev = pair.solutionRoute[idx - 1];
              expect(Math.abs(prev.r - pt.r) + Math.abs(prev.c - pt.c)).toBe(1);
            }
          });
        });

        let sim = { ...state, rivalFrozenTurns: 10 };
        state.pairs.forEach((pair) => {
          sim = startDraftAt(sim, pair.a.r, pair.a.c);
          for (let i = 1; i < pair.solutionRoute.length; i += 1) {
            const pt = pair.solutionRoute[i];
            sim = extendDraftTo(sim, pt.r, pt.c);
          }
          expect(sim.lockedPaths[pair.pairId]).toBeTruthy();
        });
        expect(sim.status).toBe('mastery');
        expect(sim.cleanNoUndoMastery).toBe(true);
        expect(sim.flawlessMastery).toBe(true);
      }
    });

    expect(totalBoards).toBe(210);
    expect(primaryCornerCount).toBe(0);
    expect(primaryInteriorCount).toBeGreaterThanOrEqual(205);
    expect(doubleThreatViolations).toBe(0);
  });

  test('dangerLandmarkKeys, computeDraftPreviewTelegraph, awaitingRescueDecision, finishScarredBoard, and 1-lock PURGE', () => {
    const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    cells[2][0] = CELL.BREACH;
    const base = {
      size: 5,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 1, c: 1 }, b: { r: 1, c: 3 } },
        { pairId: 'p2', glyph: 'B', a: { r: 0, c: 0 }, b: { r: 0, c: 3 } },
        { pairId: 'p3', glyph: 'C', a: { r: 2, c: 2 }, b: { r: 2, c: 4 } },
      ],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      bridges: {},
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      surgeSteps: 2,
      draft: null,
      status: 'playing',
    };
    const state = { ...base, telegraph: computeRivalTelegraph(base) };
    expect(state.telegraph.dangerLandmarkKeys).toEqual(['0,0', '1,1', '2,2']);

    const len2 = extendDraftTo(startDraftAt(state, 1, 1), 1, 0);
    const preview = computeDraftPreviewTelegraph(len2);
    expect(preview.active).toBe(true);
    expect(preview.pivoted).toBe(true);
    expect(preview.willClaimPairId).toBe('p3');

    // Last-chance rescue window when unclaimed pairs hit 0 while PURGE > 0
    const rCells = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => CELL.OPEN));
    rCells[3][0] = CELL.BREACH;
    const rBase = {
      seed: 'rescue_test',
      mode: 'daily',
      difficulty: 'standard',
      size: 4,
      actLabel: 'DAILY DRIFT · 6×6',
      surgeSteps: 2,
      parMoves: 2,
      zeroToolBonus: false,
      cleanNoUndoMastery: false,
      flawlessMastery: false,
      priorDailyBonus: 0,
      bankedToolId: null,
      bankedToolLabel: null,
      awaitingRescueDecision: false,
      cells: rCells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 3, c: 1 }, b: { r: 3, c: 3 }, aLabel: 'Fulton', bLabel: 'Pier', solutionRoute: [] },
      ],
      breaches: [{ r: 3, c: 0 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };
    const afterLock = extendDraftTo(extendDraftTo(startDraftAt(rBase, 0, 0), 0, 1), 0, 2);
    expect(afterLock.status).toBe('playing');
    expect(afterLock.awaitingRescueDecision).toBe(true);

    const finished = finishScarredBoard(afterLock);
    expect(finished.awaitingRescueDecision).toBe(false);
    expect(finished.status).toBe('complete');

    // 1-lock PURGE breach stun + advanceRivalSurge
    const stunned = applyToolAt(activateTool(rBase, 'purge'), 3, 0);
    expect(stunned.stunnedBreaches['3,0']).toBe(1);
    expect(advanceRivalSurge(stunned).stunnedBreaches['3,0']).toBeUndefined();
  });

  test('persisted undoStack, pinnedPairs RETRY, detectDeadlock, strict BRIDGE, and 68 standalone noir truths (zero boilerplate / zero em dashes)', () => {
    expect(MAX_UNDO_HISTORY).toBe(5);
    expect(MAX_PERSISTED_UNDO).toBe(3);

    const map = makeRichMap();
    const initial = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', seedSalt: 1 });
    let s = { ...initial, tools: { bridge: 2, clear: 2, freeze: 2, purge: 2 } };
    const bridgeTargets = Array.from(getValidToolTargets(s, 'bridge'));
    const [b1r, b1c] = bridgeTargets[0].split(',').map(Number);
    s = applyToolAt(activateTool(s, 'bridge'), b1r, b1c);
    const [b2r, b2c] = bridgeTargets[1].split(',').map(Number);
    s = applyToolAt(activateTool(s, 'bridge'), b2r, b2c);
    s = activateTool(s, 'freeze');
    const p0 = s.pairs[0];
    s = startDraftAt(s, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      s = extendDraftTo(s, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(s)));
    expect(restored.undoStack).toHaveLength(MAX_PERSISTED_UNDO);
    expect(restored.canUndo).toBe(true);
    const undone = undoLastMove(restored);
    expect(undone.undosUsed).toBe(1);

    const retried = buildUnderMapPuzzle({
      map: { ...map, connections: [{ a: initial.pairs[0].aId, b: initial.pairs[0].bId, revelation: 'x' }] },
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      seedSalt: 1,
      pinnedPairs: initial.pairs.map((p) => ({ ...p })),
    });
    expect(retried.pairs.map((p) => p.pairId)).toEqual(initial.pairs.map((p) => p.pairId));
    expect(retried.cells).toEqual(initial.cells);

    const openGrid = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    const p1Straight = [{ r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 }];
    expect(getPathAxisAt(p1Straight, 2, 2)).toBe('horizontal');
    const dlState = {
      size: 5,
      cells: openGrid(),
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 2, c: 0 }, b: { r: 2, c: 4 } },
        { pairId: 'p2', glyph: 'B', a: { r: 0, c: 2 }, b: { r: 4, c: 2 } },
      ],
      lockedPaths: { p1: p1Straight },
      claimedByRival: {},
      bridges: {},
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      canUndo: true,
      status: 'playing',
    };
    expect(getLockedPathAxisAt(dlState, 2, 2)).toBe('horizontal');
    expect(detectDeadlock(dlState).deadlocked).toBe(true);
    expect(detectDeadlock({ ...dlState, tools: { bridge: 1, clear: 0, freeze: 0, purge: 0 } }).deadlocked).toBe(false);
    expect(canEnterCell({ ...dlState, bridges: { '2,2': true } }, 'p2', 2, 2, { r: 1, c: 2 })).toBe(true);
    expect(canEnterCell({ ...dlState, bridges: { '2,2': true } }, 'p2', 2, 2, { r: 2, c: 1 })).toBe(false);
    expect(isBoardStalled(dlState)).toBe(true);
    expect(handleCellTap(cancelDraft(startDraftAt(initial, initial.pairs[0].a.r, initial.pairs[0].a.c)), initial.pairs[0].a.r, initial.pairs[0].a.c).draft).toBeTruthy();
    expect(getBankedToolForDailyBonus(0).label).toBe('+1 PURGE');

    expect(PRACTICE_PAIRS).toHaveLength(36);
    expect(DRIFT_REVELATION_TEMPLATES.length + PRACTICE_PAIRS.length).toBe(68);
    const forbidden = /(Field cable|Vault index|Catalog slip|Case thread|Dossier match|1 locks|\([^)]+\/\s*[^)]+\):)/i;
    PRACTICE_PAIRS.forEach((p) => {
      expect(p.revelation).not.toContain('—');
      expect(p.revelation).not.toMatch(forbidden);
    });
    Object.values(DRIFT_REVELATION_POOLS).forEach((pool) => {
      pool.forEach((tmpl) => {
        const text = tmpl('A', 'B');
        expect(text).not.toContain('—');
        expect(text).not.toMatch(forbidden);
      });
    });
    expect(formatDriftRevelation('A', 'B', 'seed', FRAGMENT_KIND.PLACE, FRAGMENT_KIND.PLACE)).not.toMatch(forbidden);
    Object.values(TOOL_META).forEach((meta) => {
      expect(meta.shortDesc).not.toContain('—');
      expect(meta.shortDesc).not.toMatch(/1 locks/i);
    });
    DAILY_DRIFT_MODIFIERS.forEach((mod) => {
      expect(mod.label).not.toContain('—');
      expect(mod.shortDesc).not.toContain('—');
    });
  });
});
