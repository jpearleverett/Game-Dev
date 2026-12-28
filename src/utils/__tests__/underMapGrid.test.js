import {
  CASE_001_STORY_FALLBACK_PAIRS,
  CELL,
  CLUE_TOOL_BASE_CAP,
  DAILY_DRIFT_MODIFIERS,
  DAILY_MODIFIERS,
  DRIFT_REVELATION_POOLS,
  DRIFT_REVELATION_TEMPLATES,
  MAX_PERSISTED_UNDO,
  MAX_UNDO_HISTORY,
  OVEREXTENDED_PATH_LEN,
  PAIR_PALETTE,
  PRACTICE_PAIRS,
  STORY_EDGE_LABELS,
  STORY_PREP_LABELS,
  STORY_SYNTHESIS_TRUTH_TEMPLATES,
  STORY_TOOL_CLUE_CAP,
  STORY_TOOL_STORY_CAP,
  STORY_TOOL_MAX_CAP,
  STORY_TOOL_TOTAL_CLUE_CAP,
  TOOL_META,
  activateTool,
  advanceRivalSurge,
  anySinglePairContainsAllBreaches,
  applyToolAt,
  areLabelsNearDuplicate,
  buildDailyUnderMapPuzzle,
  buildFieldInterceptPuzzle,
  buildUnderMapPuzzle,
  canEnterCell,
  cancelDraft,
  cellKey,
  computeCaseToolDetails,
  computeChapterToolLoadout,
  computeDraftPreviewTelegraph,
  computeRivalTelegraph,
  computeToolLoadout,
  dedupeAdjacentRootWords,
  detectDeadlock,
  extendDraftTo,
  findContainedCleanupPath,
  findContainedCleanupPaths,
  finishScarredBoard,
  formatDriftRevelation,
  formatStoryPairRevelation,
  getBankedToolForDailyBonus,
  getBoardSpec,
  getBridgeCandidateClasses,
  getClueToolCounts,
  getDailyDriftModifier,
  getDeadlockDetails,
  getFragmentToolGrant,
  getLockedPathAxisAt,
  getNextRelayToolId,
  getParToolsForBoard,
  getPathAxisAt,
  getValidToolTargets,
  handleCellTap,
  isBoardStalled,
  isPairReachable,
  normalizeCaseKey,
  resolveChoiceToolReward,
  resolveUnderMapTier,
  restorePuzzleState,
  selectBoardPairs,
  serializePuzzleState,
  startDraftAt,
  toNaturalClauseLabel,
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
      { id: 'f1', label: 'A seal that was never warm', kind: FRAGMENT_KIND.SYMBOL, detail: 'Cold wax.', seen: 2, caseNumber: '001A' },
      { id: 'f2', label: 'The shifting silver ink', kind: FRAGMENT_KIND.PHENOMENON, detail: 'Tilts in lamplight.', seen: 1, caseNumber: '001A' },
      { id: 'f3', label: 'Fulton Exchange', kind: FRAGMENT_KIND.PLACE, detail: 'Soaped windows.', seen: 1, caseNumber: '001A' },
      { id: 'f4', label: 'Margot Perrin', kind: FRAGMENT_KIND.PERSON, detail: 'Unaged photograph.', seen: 1, caseNumber: '001A' },
      { id: 'f5', label: 'A letter in his own hand', kind: FRAGMENT_KIND.PHENOMENON, detail: 'Hooked R.', seen: 1, caseNumber: '001A' },
      { id: 'f6', label: 'November 28th', kind: FRAGMENT_KIND.SYMBOL, detail: 'Future postmark.', seen: 1, caseNumber: '001A' },
    ],
    relations: [
      { id: 'r1', a: 'f1', b: 'f2', caseNumber: '001A', revelation: 'It was addressed to you the way a lock is addressed to a key.' },
      { id: 'r2', a: 'f3', b: 'f4', caseNumber: '001A', revelation: 'Margot Perrin signed the Fulton annex lease in 1952.' },
      { id: 'r3', a: 'f5', b: 'f6', caseNumber: '001A', revelation: 'The letter was mailed from a day Marden has not reached yet.' },
    ],
    connections: [],
    nodes: [],
    ...overrides,
  };
}

describe('underMapGrid — Marden Ley-Line Cartography engine', () => {
  test('scales grid size, normalizes 001-B === 001B, 7x7 Hard Daily, unique 5-icon palette, and parTools', () => {
    expect(normalizeCaseKey('001-B')).toBe('001B');
    expect(normalizeCaseKey(' 001 b ')).toBe('001B');
    expect(getParToolsForBoard(5)).toBe(1);
    expect(getParToolsForBoard(6)).toBe(2);
    expect(getParToolsForBoard(7)).toBe(3);

    expect(PAIR_PALETTE).toHaveLength(5);
    expect(PAIR_PALETTE[4]).toMatchObject({ id: 'emerald', glyph: 'E', icon: 'key-variant' });
    expect(new Set(PAIR_PALETTE.map((p) => p.icon)).size).toBe(5);

    expect(getBoardSpec({ chapter: 1, caseNumber: '001-A', mode: 'story' })).toMatchObject({
      size: 5,
      targetPairs: 3,
      breachCount: 0,
      relayCount: 0,
      surgeSteps: 0,
      progressionTier: 1,
      actLabel: 'CASE 001 · A',
    });
    expect(getBoardSpec({ chapter: 1, caseNumber: '001-B', mode: 'story' })).toMatchObject({
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 0,
      surgeSteps: 1,
      progressionTier: 2,
      actLabel: 'CASE 001 · B',
    });
    expect(getBoardSpec({ chapter: 1, mode: 'daily', difficulty: 'hard' })).toMatchObject({
      size: 7,
      targetPairs: 5,
      breachCount: 2,
      relayCount: 2,
      progressionTier: 4,
      actLabel: 'DAILY MAP · HARD',
    });
  });

  test('WAVE 6 UNIFIED 1:1 TOOL ECONOMY: strict normalized caseNumber scoping, uniform base cap 1, zero-clue-only floor, and getFragmentToolGrant perk pass-through', () => {
    expect(STORY_TOOL_CLUE_CAP).toBe(1);
    expect(STORY_TOOL_MAX_CAP).toBe(3);
    expect(STORY_TOOL_TOTAL_CLUE_CAP).toBe(4);

    // 1. Fresh 001A: 0 clues -> CaseFile (applyFloor: false) = 0/0/0/0; UnderMap (applyFloor: true) = 1/1/1/1 floor!
    let m = createBlankUnderMap();
    expect(computeCaseToolDetails(m, { caseNumber: '001-A', applyFloor: false })).toMatchObject({
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      floorApplied: false,
      caseFragmentCount: 0,
    });
    expect(computeCaseToolDetails(m, { caseNumber: '001-A', applyFloor: true })).toMatchObject({
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
      floorApplied: true,
      caseFragmentCount: 0,
    });

    // 2. Pin 1 clue in 001A -> CaseFile and UnderMap match 100.00% 1:1 (NO phantom floor!)
    m = addFragments(m, [{ label: 'Benny from the front desk', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 }]);
    const cf1 = computeCaseToolDetails(m, { caseNumber: '001-A', applyFloor: false });
    const um1 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: true });
    expect(cf1.tools).toEqual({ bridge: 0, clear: 0, freeze: 1, purge: 0 });
    expect(um1.tools).toEqual(cf1.tools);
    expect(um1.floorApplied).toBe(false);

    // 3. Pin Clues #2..#4 -> uniform 1/1/1/1 across ALL 4 tools (with Clue #4 Phenomenon overflowing to CLEAR!)
    m = addFragments(m, [{ label: 'A seal that was never warm', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'The shifting silver ink', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'The handwriting was his', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', chapter: 1 }]);
    const d4 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d4.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(d4.toolCaps).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(d4.allClueToolsFull).toBe(true);
    expect(d4.fragmentAwardsByKey['the handwriting was his']).toMatchObject({
      nativeToolId: 'purge',
      grantedToolId: 'clear',
      wasOverflow: true,
      capped: false,
      allClueToolsFull: false,
    });

    // 4. Clue #5 -> uniform cap (NO mysterious BRIDGE 2/2 asymmetry!), marks capped: true & allClueToolsFull: true!
    m = addFragments(m, [{ label: 'Fulton Exchange', kind: FRAGMENT_KIND.PLACE, caseNumber: '001A', chapter: 1 }]);
    const d5 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d5.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(d5.toolCaps).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(d5.fragmentAwardsByKey['fulton exchange']).toMatchObject({
      nativeToolId: 'clear',
      grantedToolId: null,
      capped: true,
      allClueToolsFull: true,
      chargeAfter: 1,
      capForTool: 1,
    });

    // 5. getFragmentToolGrant forwards storyEdge + storyPrep + deductionBonusTool so ObservationToast cap matches header 3/3 1:1!
    const grantWithBonuses = getFragmentToolGrant(m, 'Fulton Exchange', {
      caseNumber: '001-A',
      storyEdge: 'bold',
      storyPrep: 'clear',
    });
    expect(grantWithBonuses).toMatchObject({
      nativeToolId: 'clear',
      capped: true,
      allClueToolsFull: true,
      chargeAfter: STORY_TOOL_STORY_CAP,
      capForTool: STORY_TOOL_STORY_CAP,
    });

    // 6. Strict case isolation: 001A clues NEVER leak into 001-B / 001B!
    const partBNoClues = computeCaseToolDetails(m, { caseNumber: '001-B', applyFloor: false });
    expect(partBNoClues.caseFragmentCount).toBe(0);
    expect(partBNoClues.tools).toEqual({ bridge: 0, clear: 0, freeze: 0, purge: 0 });
    expect(getClueToolCounts(makeRichMap(), { caseNumber: '001A' })).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(computeToolLoadout(m, { caseNumber: '001-B', applyFloor: false })).toEqual({ bridge: 0, clear: 0, freeze: 0, purge: 0 });
  });

  test('WAVE 6 PAR-TOOL GOLD MASTERY: distinguishes goldMastery (<= parTools, 0 undos) + puristBonus (0 tools, 0 undos) from over-par / undo clears', () => {
    const initial = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    expect(initial.parTools).toBe(1);

    const solveAll = (startState) => {
      let sim = { ...startState, rivalFrozenTurns: 10 };
      startState.pairs.forEach((pair) => {
        sim = startDraftAt(sim, pair.a.r, pair.a.c);
        for (let i = 1; i < pair.solutionRoute.length; i += 1) {
          sim = extendDraftTo(sim, pair.solutionRoute[i].r, pair.solutionRoute[i].c);
        }
      });
      return sim;
    };

    // 0 tools, 0 undos -> goldMastery: true AND puristBonus: true!
    const purist = solveAll(initial);
    expect(purist.status).toBe('mastery');
    expect(purist.goldMastery).toBe(true);
    expect(purist.puristBonus).toBe(true);
    expect(purist.flawlessMastery).toBe(true);

    // 1 tool (within 5x5 par=1), 0 undos -> goldMastery: true, parBonus: true, puristBonus: false!
    const withinPar = solveAll({ ...initial, toolsUsed: 1 });
    expect(withinPar.goldMastery).toBe(true);
    expect(withinPar.parBonus).toBe(true);
    expect(withinPar.puristBonus).toBe(false);
    expect(withinPar.cleanNoUndoMastery).toBe(true);

    // 2 earned tools (over 5x5 par=1), 0 undos, 0 claims -> STILL goldMastery: true (parBonus: false)!
    const overPar = solveAll({ ...initial, toolsUsed: 2 });
    expect(overPar.goldMastery).toBe(true);
    expect(overPar.parBonus).toBe(false);
    expect(overPar.puristBonus).toBe(false);
    expect(overPar.cleanNoUndoMastery).toBe(true);

    // 0 tools, 1 undo -> goldMastery: false!
    const withUndo = solveAll({ ...initial, undosUsed: 1 });
    expect(withUndo.goldMastery).toBe(false);
    expect(withUndo.parBonus).toBe(false);
    expect(withUndo.puristBonus).toBe(false);
    expect(withUndo.cleanNoUndoMastery).toBe(false);

    // Persists parTools, goldMastery, parBonus, puristBonus across reload
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(withinPar)));
    expect(restored.parTools).toBe(1);
    expect(restored.goldMastery).toBe(true);
    expect(restored.parBonus).toBe(true);
    expect(restored.puristBonus).toBe(false);
  });

  test('WAVE 6 MULTI-BREACH FAIRNESS: threatenedPairIds warns all pairs, no [1]/[2] on existing crimson, consistent FREEZE consumption, and Relay freeze cooldown feedback', () => {
    // 1. Multi-breach live threat preview + no [1]/[2] on already-crimson cells
    const cells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    cells[0][0] = CELL.BREACH;  // threatens p1.a at (0,2) via (0,1)->(0,2)
    cells[5][0] = CELL.BREACH;  // threatens p2.a at (5,2) via (5,1)->(5,2)
    cells[1][0] = CELL.CRIMSON; // existing crimson from Breach 1 — Breach 2 MUST NEVER step onto (1,0) or emit [1]/[2] on it!
    const multiState = {
      size: 6,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 2 }, b: { r: 0, c: 5 } },
        { pairId: 'p2', glyph: 'B', a: { r: 5, c: 2 }, b: { r: 5, c: 5 } },
        { pairId: 'p3', glyph: 'C', a: { r: 3, c: 3 }, b: { r: 3, c: 5 } },
      ],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      bridges: {},
      tools: { bridge: 0, clear: 0, freeze: 1, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      surgeSteps: 2,
      draft: null,
      status: 'playing',
    };

    const tg = computeRivalTelegraph(multiState);
    expect(tg.threatenedPairIds).toEqual(['p1', 'p2']);
    expect(tg.threatenedPairGlyphs).toEqual(['A', 'B']);
    // Zero steps land on any existing CELL.CRIMSON or CELL.BREACH cell!
    tg.allSteps.forEach((step) => {
      expect(multiState.cells[step.to.r][step.to.c]).not.toBe(CELL.CRIMSON);
      expect(multiState.cells[step.to.r][step.to.c]).not.toBe(CELL.BREACH);
    });

    // Live draft preview while dragging Pair C exposes BOTH threatened pairs (A & B)!
    const draggingC = extendDraftTo(startDraftAt({ ...multiState, telegraph: tg }, 3, 3), 3, 4);
    const preview = computeDraftPreviewTelegraph(draggingC);
    expect(preview.active).toBe(true);
    expect(preview.threatenedPairIds).toEqual(['p1', 'p2']);
    expect(preview.threatenedPairGlyphs).toEqual(['A', 'B']);

    // 2. Consistent FREEZE consumption when entering Last Chance (0 unclaimed pairs remain!)
    const lcCells = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => CELL.OPEN));
    lcCells[3][0] = CELL.BREACH;
    let lcState = {
      seed: 'lc_freeze_test',
      mode: 'story',
      difficulty: 'standard',
      size: 4,
      actLabel: 'ISSUE 01·A · 5×5',
      surgeSteps: 2,
      parMoves: 2,
      parTools: 1,
      cells: lcCells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 3, c: 1 }, b: { r: 3, c: 3 }, aLabel: 'Fulton', bLabel: 'Pier', solutionRoute: [] },
      ],
      breaches: [{ r: 3, c: 0 }],
      lockedPaths: {},
      claimedByRival: { p2: true }, // p2 already claimed!
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 0, clear: 0, freeze: 1, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };
    lcState = activateTool(lcState, 'freeze');
    expect(lcState.rivalFrozenTurns).toBe(1);
    // Lock p1 (last unclaimed pair -> enters Last Chance rescue window) -> FREEZE MUST decrement 1 -> 0!
    lcState = extendDraftTo(extendDraftTo(startDraftAt(lcState, 0, 0), 0, 1), 0, 2);
    expect(lcState.awaitingRescueDecision).toBe(true);
    expect(lcState.rivalFrozenTurns).toBe(0);

    // 3. Signal Relay freeze cooldown explicit feedback
    const relCells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    relCells[0][1] = CELL.RELAY;
    relCells[4][4] = CELL.BREACH;
    const relBase = {
      ...lcState,
      size: 5,
      cells: relCells,
      breaches: [{ r: 4, c: 4 }],
      claimedByRival: {},
      lockedPaths: {},
      awaitingRescueDecision: false,
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      freezeCooldownLocks: 0,
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
    };
    // 3. Wave 15: Signal Relay ALWAYS recharges strictly lowest tool (FREEZE 0 -> 1!) while
    //    freezeCooldownLocks === 1 prevents back-to-back FREEZE activation on the next lock!
    const frozen = activateTool(relBase, 'freeze');
    expect(getNextRelayToolId(frozen)).toBe('freeze');
    const afterRelay = extendDraftTo(extendDraftTo(startDraftAt(frozen, 0, 0), 0, 1), 0, 2);
    expect(afterRelay.tools.freeze).toBe(1);
    expect(afterRelay.tools.purge).toBe(1);
    expect(afterRelay.freezeCooldownLocks).toBe(1);
    const blockedRetry = activateTool(afterRelay, 'freeze');
    expect(blockedRetry.rivalFrozenTurns).toBe(0);
    expect(blockedRetry.tools.freeze).toBe(1);
    expect(blockedRetry.lastEvent?.type).toBe('tool_cooldown');
  });

  test('WAVE 6 PART B DISTINCT STORY EDGES: barricade_breach, fortified, stalled, and scouted apply & persist cleanly', () => {
    const map = makeRichMap();
    const countType = (p, type) => p.cells.flat().filter((c) => c === type).length;

    // Full 4-tool Tier 4 board honors all distinct story edges cleanly (barricade_breach, fortified, stalled, scouted)
    const baseHard = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0 });
    const cutHard = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0, storyEdge: 'barricade_breach' });
    expect(cutHard.storyEdge).toBe('barricade_breach');
    expect(cutHard.storyEdgeLabel).toBe(STORY_EDGE_LABELS.barricade_breach);
    expect(countType(cutHard, CELL.BLOCKED)).toBeLessThanOrEqual(Math.max(0, countType(baseHard, CELL.BLOCKED) - 2));
    expect(cutHard.tools.clear).toBe(Math.min(STORY_TOOL_MAX_CAP, baseHard.tools.clear + 1));

    const fortHard = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0, storyEdge: 'fortified' });
    expect(fortHard.storyEdge).toBe('fortified');
    expect(fortHard.storyEdgeLabel).toBe(STORY_EDGE_LABELS.fortified);
    expect(fortHard.tools.bridge).toBe(Math.min(STORY_TOOL_MAX_CAP, baseHard.tools.bridge + 1));
    expect(fortHard.tools.purge).toBe(Math.min(STORY_TOOL_MAX_CAP, baseHard.tools.purge + 1));

    const stallHard = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0, storyEdge: 'stalled' });
    expect(stallHard.storyEdge).toBe('stalled');
    expect(stallHard.storyEdgeLabel).toBe('STALLED · 1 BREACH DELAYED');
    expect(stallHard.rivalFrozenTurns).toBe(0);
    expect(Object.keys(stallHard.stunnedBreaches)).toHaveLength(1);
    expect(stallHard.telegraph.frozen).toBe(false);
    expect(stallHard.telegraph.projectedThawSteps.length).toBeGreaterThan(0);

    const scoutHard = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0, storyEdge: 'scouted' });
    expect(countType(scoutHard, CELL.RELAY)).toBe(Math.min(3, countType(baseHard, CELL.RELAY) + 1));
    expect(scoutHard.tools.bridge).toBe(Math.min(STORY_TOOL_MAX_CAP, baseHard.tools.bridge + 1));

    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(fortHard)));
    expect(restored.storyEdge).toBe('fortified');
    expect(restored.storyEdgeLabel).toBe(STORY_EDGE_LABELS.fortified);
  });

  test('WAVE 6 PAIR HYGIENE: Daily 6x6 & 7x7 HARD draw disjoint PRACTICE_PAIRS (0 campaign leaks), and Story uses CASE_001_STORY_FALLBACK_PAIRS', () => {
    expect(CASE_001_STORY_FALLBACK_PAIRS).toHaveLength(8);
    const case001Labels = new Set(CASE_001_STORY_FALLBACK_PAIRS.flatMap((p) => [p.aLabel, p.bLabel]));
    const practiceLabels = new Set(PRACTICE_PAIRS.flatMap((p) => [p.aLabel, p.bLabel]));
    expect(case001Labels.size).toBe(16);
    CASE_001_STORY_FALLBACK_PAIRS.forEach((p) => {
      expect(p.revelation).not.toContain('—');
      expect(p.aDetail).not.toContain('—');
      expect(p.bDetail).not.toContain('—');
    });

    const richMap = makeRichMap();
    // 1. Daily 6x6 vs 7x7 HARD on the SAME date: 100% disjoint curated PRACTICE_PAIRS, 0 Margot Perrin campaign leaks!
    const dailyStd = buildUnderMapPuzzle({ map: richMap, mode: 'daily', caseNumber: '2026-12-27', difficulty: 'standard' });
    const dailyHard = buildUnderMapPuzzle({ map: richMap, mode: 'daily', caseNumber: '2026-12-27', difficulty: 'hard' });
    const stdLabels = dailyStd.pairs.flatMap((p) => [p.aLabel, p.bLabel]);
    const hardLabels = dailyHard.pairs.flatMap((p) => [p.aLabel, p.bLabel]);
    const stdTruths = new Set(dailyStd.pairs.map((p) => p.revelation));

    stdLabels.forEach((l) => {
      expect(practiceLabels.has(l)).toBe(true);
      expect(l).not.toBe('Margot Perrin');
    });
    hardLabels.forEach((l) => {
      expect(practiceLabels.has(l)).toBe(true);
      expect(stdLabels).not.toContain(l); // ZERO back-to-back repeated landmarks!
      expect(l).not.toBe('Margot Perrin');
    });
    dailyHard.pairs.forEach((p) => {
      expect(stdTruths.has(p.revelation)).toBe(false); // ZERO back-to-back repeated truths!
    });

    // 2. Story 001B needing a 4th pair draws from CASE_001_STORY_FALLBACK_PAIRS (NEVER generic harbor pairs!)
    const storyB = buildUnderMapPuzzle({ map: richMap, chapter: 1, caseNumber: '001B', mode: 'story', seedSalt: 0 });
    expect(storyB.pairs).toHaveLength(4);
    const fallbackPair = storyB.pairs.find((p) => !p.isStoryRelation);
    expect(fallbackPair).toBeTruthy();
    expect(case001Labels.has(fallbackPair.aLabel)).toBe(true);
    expect(case001Labels.has(fallbackPair.bLabel)).toBe(true);
  });

  test('Daily Drift rotating modifiers, honest OBSERVANT 1-lock delay, and dual choice coupling', () => {
    expect(DAILY_DRIFT_MODIFIERS).toHaveLength(4);
    const dates = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'];
    const mods = dates.map((d) => getDailyDriftModifier(d));
    expect(new Set(mods.map((m) => m.id)).size).toBe(4);

    // Tier 2 (001B, single breach) with OBSERVANT applies honest 1-lock delay!
    const obs = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      seedSalt: 0,
      storyEdge: 'observant',
      storyPrep: 'bridge',
      deductionBonusTool: 'purge',
    });
    expect(obs.rivalFrozenTurns).toBe(1);
    expect(obs.storyPrepLabel).toBe(STORY_PREP_LABELS.bridge);
    expect(obs.deductionBonusLabel).toBe('DEDUCTION · +1 PURGE');

    const p0 = obs.pairs[0];
    let afterLock1 = startDraftAt(obs, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      afterLock1 = extendDraftTo(afterLock1, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    expect(afterLock1.cells.flat().filter((c) => c === CELL.CRIMSON)).toHaveLength(0);
    expect(afterLock1.rivalFrozenTurns).toBe(0);
  });

  test('210-board stress test across all 4 Wave 20 tiers & Daily modifiers: 100% disjoint solvable, non-entombed, interior breaches, 0 duplicate labels', () => {
    const map = makeRichMap();
    const configs = [
      { chapter: 1, caseNumber: '001A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: false },
      { chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 2, caseNumber: '002A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 6, caseNumber: '006A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 1, caseNumber: '2026-12-27', mode: 'daily', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 1, caseNumber: '2026-12-29', mode: 'daily', difficulty: 'hard', checkZeroToolFairness: false },
      { chapter: 1, caseNumber: '001A', mode: 'practice', difficulty: 'hard', checkZeroToolFairness: false },
    ];

    let totalBoards = 0;
    let boardsWithBreaches = 0;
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
        const expectedBreaches = spec.progressionTier === 1
          ? 0
          : spec.progressionTier <= 3
            ? 1
            : Math.max(spec.breachCount, mod?.minBreaches || 0);

        expect(state.pairs).toHaveLength(spec.targetPairs);
        expect(state.breaches).toHaveLength(expectedBreaches);
        expect(state.telegraph.contained).toBe(false);
        expect(state.telegraph.breachTelegraphs).toHaveLength(expectedBreaches);
        expect(Array.isArray(state.telegraph.threatenedPairIds)).toBe(true);
        if (expectedBreaches > 0) {
          boardsWithBreaches += 1;
          expect(state.telegraph.steps.length).toBeGreaterThan(0);
          state.telegraph.allSteps.forEach((st) => {
            expect(state.cells[st.to.r][st.to.c]).not.toBe(CELL.CRIMSON);
            expect(state.cells[st.to.r][st.to.c]).not.toBe(CELL.BREACH);
          });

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
        } else {
          expect(state.telegraph.steps).toEqual([]);
        }

        const labels = new Set();
        const occupied = new Set();
        state.pairs.forEach((pair) => {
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
        expect(sim.goldMastery).toBe(true);
        expect(sim.puristBonus).toBe(true);
      }
    });

    expect(totalBoards).toBe(210);
    expect(boardsWithBreaches).toBe(180);
    expect(primaryCornerCount).toBe(0);
    expect(primaryInteriorCount).toBeGreaterThanOrEqual(175);
    expect(doubleThreatViolations).toBe(0);
  });

  test('persisted undoStack, pinnedPairs RETRY, finishScarredBoard, detectDeadlock, strict BRIDGE, and zero-boilerplate noir truths', () => {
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
    expect(undoLastMove(restored).undosUsed).toBe(1);

    const retried = buildUnderMapPuzzle({
      map: { ...map, connections: [{ a: initial.pairs[0].aId, b: initial.pairs[0].bId, revelation: 'x' }] },
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      seedSalt: 1,
      pinnedPairs: initial.pairs.map((p) => ({ ...p })),
    });
    expect(retried.pairs.map((p) => p.pairId)).toEqual(initial.pairs.map((p) => p.pairId));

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
    expect(canEnterCell({ ...dlState, bridges: { '2,2': true } }, 'p2', 2, 2, { r: 1, c: 2 })).toBe(true);
    expect(canEnterCell({ ...dlState, bridges: { '2,2': true } }, 'p2', 2, 2, { r: 2, c: 1 })).toBe(false);
    expect(isBoardStalled(dlState)).toBe(true);
    expect(handleCellTap(cancelDraft(startDraftAt(initial, initial.pairs[0].a.r, initial.pairs[0].a.c)), initial.pairs[0].a.r, initial.pairs[0].a.c).draft).toBeTruthy();
    expect(getBankedToolForDailyBonus(0).label).toBe('+1 PURGE');

    const rCells = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => CELL.OPEN));
    rCells[3][0] = CELL.BREACH;
    const scarredFinish = finishScarredBoard({
      size: 4,
      cells: rCells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 } },
        { pairId: 'p2', glyph: 'B', a: { r: 3, c: 1 }, b: { r: 3, c: 3 } },
      ],
      lockedPaths: { p1: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }] },
      claimedByRival: { p2: true },
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 1 },
      awaitingRescueDecision: true,
      status: 'playing',
    });
    expect(scarredFinish.awaitingRescueDecision).toBe(false);
    expect(scarredFinish.status).toBe('complete');

    expect(PRACTICE_PAIRS).toHaveLength(36);
    expect(DRIFT_REVELATION_TEMPLATES.length + PRACTICE_PAIRS.length).toBe(68);
    const forbidden = /(Field cable|Vault index|Catalog slip|Case thread|Dossier match|1 locks|\([^)]+\/\s*[^)]+\):)/i;
    PRACTICE_PAIRS.forEach((p) => {
      expect(p.revelation).not.toContain('—');
      expect(p.revelation).not.toMatch(forbidden);
    });
    Object.values(DRIFT_REVELATION_POOLS).forEach((pool) => {
      pool.forEach((tmpl) => {
        expect(tmpl('A', 'B')).not.toContain('—');
        expect(tmpl('A', 'B')).not.toMatch(forbidden);
      });
    });
    expect(formatDriftRevelation('A', 'B', 'seed', FRAGMENT_KIND.PLACE, FRAGMENT_KIND.PLACE)).not.toMatch(forbidden);
    expect(selectBoardPairs(map, { targetPairs: 3, mode: 'story', caseNumber: '001A' })).toHaveLength(3);
    Object.values(TOOL_META).forEach((meta) => expect(meta.shortDesc).not.toContain('—'));
    Object.values(STORY_EDGE_LABELS).forEach((lbl) => expect(lbl).not.toContain('—'));
    Object.values(STORY_PREP_LABELS).forEach((lbl) => expect(lbl).not.toContain('—'));
    expect(advanceRivalSurge({ ...dlState, pairs: dlState.pairs, lockedPaths: { p1: p1Straight, p2: [] }, rivalFrozenTurns: 1 }).rivalFrozenTurns).toBe(0);
  });

  test('WAVE 7 OVERFLOW CLUES (5+) -> +1 BONUS SIGNAL RELAY (bonusRelayFromClues) + serialization', () => {
    const countRelays = (p) => p.cells.flat().filter((c) => c === CELL.RELAY).length;

    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'Clue 1', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'Clue 2', kind: FRAGMENT_KIND.PLACE, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'Clue 3', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'Clue 4', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', chapter: 1 }]);

    const d4 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d4.totalBaseClueCap).toBe(4);
    expect(d4.extraClueCount).toBe(0);
    expect(d4.bonusRelayFromClues).toBe(false);

    const p4 = buildUnderMapPuzzle({ map: m, chapter: 1, caseNumber: '001A', mode: 'story', difficulty: 'hard', seedSalt: 0 });
    expect(p4.bonusRelayFromClues).toBe(false);
    expect(countRelays(p4)).toBe(2);

    // Clue #5 without allCluesFound does NOT prematurely fire bonusRelayFromClues (reserved for Full Dossier!)
    const sim5 = getFragmentToolGrant(m, { label: 'Clue 5', kind: FRAGMENT_KIND.PLACE }, { caseNumber: '001A' });
    expect(sim5).toMatchObject({
      capped: true,
      allClueToolsFull: true,
      bonusRelayFromClues: false,
    });

    m = addFragments(m, [{ label: 'Clue 5', kind: FRAGMENT_KIND.PLACE, caseNumber: '001A', chapter: 1 }]);
    const d5NotFull = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d5NotFull.extraClueCount).toBe(1);
    expect(d5NotFull.bonusRelays).toBe(0);
    expect(d5NotFull.bonusRelayFromClues).toBe(false);

    // Completing FULL DOSSIER (allCluesFound: true) awards +1 Bonus Signal Relay (ZERO tool-charge inflation)!
    const d5Full = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false, allCluesFound: true });
    expect(d5Full.bonusRelays).toBe(1);
    expect(d5Full.bonusRelayFromClues).toBe(true);
    expect(d5Full.fullDossierBonusTool).toBeNull();
    expect(d5Full.fullDossierBonusLabel).toBe('FULL DOSSIER · +1 BONUS RELAY');
    expect(d5Full.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });

    const p5 = buildUnderMapPuzzle({
      map: m,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      difficulty: 'hard',
      seedSalt: 0,
      allCluesFound: true,
    });
    expect(p5.bonusRelays).toBe(1);
    expect(p5.bonusRelayFromClues).toBe(true);
    expect(countRelays(p5)).toBe(3);

    // Even with methodical (+1) + Full Dossier (+1) -> cleanly capped at 3 relays max!
    const p5Methodical = buildUnderMapPuzzle({
      map: m,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      difficulty: 'hard',
      seedSalt: 0,
      storyEdge: 'methodical',
      allCluesFound: true,
    });
    expect(countRelays(p5Methodical)).toBeLessThanOrEqual(3);
    expect(countRelays(p5Methodical)).toBe(3);

    // Persists bonusRelays & bonusRelayFromClues through reload
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(p5)));
    expect(restored.bonusRelays).toBe(1);
    expect(restored.bonusRelayFromClues).toBe(true);
  });

  test('WAVE 7 STRICT GOLD MASTERY: claimed landmark disqualifies Gold Mastery even after PURGE rescue comeback (reset only on UNDO/RETRY)', () => {
    const cells = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => CELL.OPEN));
    cells[3][0] = CELL.BREACH;

    const base = {
      seed: 'strict_gold_test',
      mode: 'story',
      difficulty: 'standard',
      size: 4,
      actLabel: 'ISSUE 01·A · 5×5',
      surgeSteps: 2,
      parMoves: 2,
      parTools: 1,
      zeroToolBonus: false,
      goldMastery: false,
      puristBonus: false,
      cleanNoUndoMastery: false,
      flawlessMastery: false,
      everClaimedLandmark: false,
      awaitingRescueDecision: false,
      cells,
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

    // Lock p1 -> Breach at (3,0) claims p2 at (3,1)! everClaimedLandmark becomes true!
    const afterClaim = extendDraftTo(extendDraftTo(startDraftAt(base, 0, 0), 0, 1), 0, 2);
    expect(afterClaim.claimedByRival.p2).toBe(true);
    expect(afterClaim.everClaimedLandmark).toBe(true);

    // Rescue p2 with PURGE (toolsUsed=1 <= parTools=1, undosUsed=0): everClaimedLandmark STAYS true!
    const rescued = applyToolAt(activateTool(afterClaim, 'purge'), 3, 1);
    expect(rescued.claimedByRival.p2).toBeUndefined();
    expect(rescued.everClaimedLandmark).toBe(true);

    // Persists everClaimedLandmark across reload!
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(rescued)));
    expect(restored.everClaimedLandmark).toBe(true);

    // Complete p2 -> status is 'mastery' (comeback!), BUT goldMastery MUST be FALSE!
    const finished = extendDraftTo(extendDraftTo(startDraftAt(restored, 3, 1), 3, 2), 3, 3);
    expect(finished.status).toBe('mastery');
    expect(finished.toolsUsed).toBe(1);
    expect(finished.undosUsed).toBe(0);
    expect(finished.everClaimedLandmark).toBe(true);
    expect(finished.goldMastery).toBe(false);
    expect(finished.puristBonus).toBe(false);

    // Undoing the claim turn restores everClaimedLandmark back to false (while undosUsed becomes 1)
    const undoneClaim = undoLastMove(afterClaim);
    expect(undoneClaim.everClaimedLandmark).toBe(false);
    expect(undoneClaim.undosUsed).toBe(1);
  });

  test('WAVE 7 PART B CHOICE-2 PERKS: relay_surge (+2 charges per Relay), double_freeze, purge_ready & persistence', () => {
    expect(STORY_PREP_LABELS.relay_surge).toBe('PREP · RELAY SURGE (+2 CHARGES)');
    expect(STORY_PREP_LABELS.double_freeze).toBe('PREP · +1 FREEZE');
    expect(STORY_PREP_LABELS.purge_ready).toBe('PREP · +1 PURGE');

    const map = makeRichMap();
    const baseB = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0 });
    const dfB = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0, storyPrep: 'double_freeze' });
    expect(dfB.storyPrep).toBe('double_freeze');
    expect(dfB.storyPrepLabel).toBe('PREP · +1 FREEZE');
    expect(dfB.tools.freeze).toBe(Math.min(STORY_TOOL_MAX_CAP, baseB.tools.freeze + 1));

    const prB = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0, storyPrep: 'purge_ready' });
    expect(prB.storyPrep).toBe('purge_ready');
    expect(prB.storyPrepLabel).toBe('PREP · +1 PURGE');
    expect(prB.tools.purge).toBe(Math.min(STORY_TOOL_MAX_CAP, baseB.tools.purge + 1));

    // relay_surge: crossing a Signal Relay recharges 2 below-cap tools (and persists across reload!)
    const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    cells[0][1] = CELL.RELAY;
    cells[4][4] = CELL.BREACH;
    const surgeState = {
      seed: 'relay_surge_test',
      mode: 'story',
      difficulty: 'standard',
      size: 5,
      actLabel: 'ISSUE 01·B · 6×6 · DUAL BREACH',
      surgeSteps: 2,
      parMoves: 2,
      parTools: 2,
      storyPrep: 'relay_surge',
      storyPrepLabel: STORY_PREP_LABELS.relay_surge,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 2, c: 0 }, b: { r: 2, c: 2 }, aLabel: 'Fulton', bLabel: 'Pier', solutionRoute: [] },
      ],
      breaches: [{ r: 4, c: 4 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 0, clear: 1, freeze: 1, purge: 0 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    const restoredSurge = restorePuzzleState(JSON.stringify(serializePuzzleState(surgeState)));
    expect(restoredSurge.storyPrep).toBe('relay_surge');
    expect(restoredSurge.storyPrepLabel).toBe('PREP · RELAY SURGE (+2 CHARGES)');

    // Crossing Relay (0,1) recharges BOTH empty tools: PURGE (0->1) AND BRIDGE (0->1)!
    const afterSurge = extendDraftTo(extendDraftTo(startDraftAt(restoredSurge, 0, 0), 0, 1), 0, 2);
    expect(afterSurge.tools.purge).toBe(1);
    expect(afterSurge.tools.bridge).toBe(1);
    expect(afterSurge.lastEvent?.relayAwarded).toBe('+1 PURGE & +1 BRIDGE');
  });

  test('WAVE 7 PART B PAIR RELEVANCE: synthesizes from unpaired 001B fragments BEFORE Case 001 fallbacks and deprioritizes 3:00 AM Brass Horn on Part B', () => {
    const partBMap = {
      fragments: [
        { id: 'b1', label: 'Missing 1953 Survey Sheet', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B', detail: 'Sliced cleanly.' },
        { id: 'b2', label: 'Civic Archive Spine', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B', detail: 'Razor mark.' },
        { id: 'b3', label: 'Dead Gray Smear', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001B', detail: 'Cold soot.' },
        { id: 'b4', label: 'Graphite Rubbing', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B', detail: 'Raised letters.' },
        { id: 'b5', label: 'Basement Freight Door', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B', detail: 'Locked from inside.' },
        { id: 'b6', label: 'Clerk Margin Initials', kind: FRAGMENT_KIND.PERSON, caseNumber: '001B', detail: '1952 transfer.' },
      ],
      relations: [
        { id: 'rb1', a: 'b1', b: 'b2', caseNumber: '001B', revelation: 'Sheet Nineteen was cut cleanly from the Civic Archive spine.' },
      ],
      connections: [],
      nodes: [],
    };

    // 1 authored 001B relation + 4 unpaired 001B fragments -> Pairs 2 & 3 built from 001B fragments!
    const pairs = selectBoardPairs(partBMap, { targetPairs: 4, mode: 'story', seed: '001B_rel_test', caseNumber: '001B' });
    expect(pairs).toHaveLength(4);
    expect(pairs[0].aLabel).toBe('Missing 1953 Survey Sheet');
    expect(pairs[1].aLabel).toBe('Dead Gray Smear');
    expect(pairs[1].bLabel).toBe('Graphite Rubbing');
    expect(pairs[2].aLabel).toBe('Basement Freight Door');
    expect(pairs[2].bLabel).toBe('Clerk Margin Initials');
    // Pair 4 falls back cleanly WITHOUT injecting Part A's "3:00 AM Brass Horn"!
    pairs.forEach((p) => {
      expect(p.aLabel).not.toMatch(/Brass Horn/i);
      expect(p.bLabel).not.toMatch(/Brass Horn/i);
    });
  });

  test('WAVE 8 NON-PLANAR BRIDGE CROSSING TOPOLOGIES: crossing_night, 001B 6x6, and 7x7 HARD actively produce crossing shortcuts while remaining 100% 0-tool solvable', () => {
    const map = makeRichMap();
    // Find a dateKey whose Daily Drift modifier is crossing_night
    const dates = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'];
    const crossingDate = dates.find((d) => getDailyDriftModifier(d).id === 'crossing_night');
    expect(crossingDate).toBeTruthy();

    let crossingNightHits = 0;
    let storyBHits = 0;
    let hard7Hits = 0;

    for (let salt = 0; salt < 20; salt += 1) {
      const cn = buildUnderMapPuzzle({ map, mode: 'daily', caseNumber: crossingDate, difficulty: 'standard', seedSalt: salt });
      if (cn.hasCrossingOpportunity) crossingNightHits += 1;
      const sb = buildUnderMapPuzzle({ map, chapter: 2, caseNumber: '002A', mode: 'story', seedSalt: salt });
      if (sb.hasCrossingOpportunity) storyBHits += 1;
      const h7 = buildUnderMapPuzzle({ map, mode: 'daily', caseNumber: crossingDate, difficulty: 'hard', seedSalt: salt });
      if (h7.hasCrossingOpportunity) hard7Hits += 1;

      // Verify 100% 0-tool disjoint solvability even with interleaved crossing topology!
      [cn, sb, h7].forEach((board) => {
        let sim = { ...board, rivalFrozenTurns: 10 };
        board.pairs.forEach((pair) => {
          sim = startDraftAt(sim, pair.a.r, pair.a.c);
          for (let i = 1; i < pair.solutionRoute.length; i += 1) {
            sim = extendDraftTo(sim, pair.solutionRoute[i].r, pair.solutionRoute[i].c);
          }
        });
        expect(sim.status).toBe('mastery');
      });
    }

    expect(crossingNightHits).toBeGreaterThanOrEqual(17);
    expect(storyBHits).toBeGreaterThanOrEqual(16);
    expect(hard7Hits).toBeGreaterThanOrEqual(16);
  });

  test('WAVE 8 DAILY DRIFT BANKED BONUS OVERFLOW & 1:1 TOOL HONESTY: never eats banked +1 PURGE at cap 3 and never inflates 0->1 when >= 1 clues pinned', () => {
    // 1. Player pinned 2 clues (Symbol->Bridge=1, Place->Clear=1) and skipped Person/Phenomenon -> Freeze=0, Purge=0!
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'Cold Seal', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B', chapter: 1 }]);
    m = addFragments(m, [{ label: 'Fulton Exchange', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B', chapter: 1 }]);

    const cf = computeCaseToolDetails(m, { caseNumber: '001B', applyFloor: false });
    const um = computeCaseToolDetails(m, { caseNumber: '001B', applyFloor: true });
    expect(cf.tools).toEqual({ bridge: 1, clear: 1, freeze: 0, purge: 0 });
    expect(um.tools).toEqual(cf.tools); // EXACT 1:1 — zero silent 0->1 grant!

    // 2. Clue + Story perks stack cleanly to STORY_TOOL_STORY_CAP (3), and Daily Drift overflows when full!
    m = addFragments(m, [{ label: 'Margot Perrin', kind: FRAGMENT_KIND.PERSON, caseNumber: '001B', chapter: 1 }]);
    m = addFragments(m, [{ label: 'Shifting Silver Ink', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001B', chapter: 1 }]);

    const storyOnly = computeCaseToolDetails(m, {
      caseNumber: '001B',
      applyFloor: false,
      storyEdge: 'fortified',      // +1 bridge (2), +1 purge (2)
      storyPrep: 'purge_ready',    // +1 purge (3 -> FULL!)
    });
    expect(storyOnly.tools).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 3 });
    expect(storyOnly.toolCaps.purge).toBe(STORY_TOOL_STORY_CAP);

    const withDaily1 = computeCaseToolDetails(m, {
      caseNumber: '001B',
      applyFloor: false,
      storyEdge: 'fortified',
      storyPrep: 'purge_ready',
      dailyBonus: 1,               // preferred 'purge' is FULL (3) -> overflows cleanly to lowest < 3 ('clear' 1 -> 2)!
    });
    expect(withDaily1.tools).toEqual({ bridge: 2, clear: 2, freeze: 1, purge: 3 });
    expect(withDaily1.toolCaps.clear).toBe(2);
    expect(withDaily1.dailyBonusGrantedTool).toBe('clear');
    expect(withDaily1.dailyBonusLabel).toBe('DAILY DRIFT · +1 CLEAR (PURGE FULL)');

    const withDailyOverflow = computeCaseToolDetails(m, {
      caseNumber: '001B',
      applyFloor: false,
      storyEdge: 'fortified',
      dailyBonus: 3, // #1 purge 2->3, #2 bridge 2->3, #3 purge FULL (3) -> overflows to lowest < 3 ('clear' 1->2)!
    });
    expect(withDailyOverflow.tools).toEqual({ bridge: 3, clear: 2, freeze: 1, purge: 3 });
    expect(withDailyOverflow.dailyBonusTools).toEqual(['purge', 'bridge', 'clear']);

    // 3. Puzzle state exposes & persists dailyBonusAppliedLabel and dailyBonusGrantedTool cleanly!
    const puz = buildUnderMapPuzzle({
      map: m,
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      difficulty: 'hard',
      storyEdge: 'fortified',
      storyPrep: 'purge_ready',
      dailyBonus: 1,
    });
    expect(puz.tools).toEqual({ bridge: 2, clear: 2, freeze: 1, purge: 3 });
    expect(puz.dailyBonusGrantedTool).toBe('clear');
    expect(puz.dailyBonusAppliedLabel).toBe('DAILY DRIFT · +1 CLEAR (PURGE FULL)');

    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(puz)));
    expect(restored.dailyBonusGrantedTool).toBe('clear');
    expect(restored.dailyBonusAppliedLabel).toBe('DAILY DRIFT · +1 CLEAR (PURGE FULL)');
  });

  test('WAVE 8 ZERO GENERIC STORY TRUTHS & ZERO REPEATED DAILY/PRACTICE TRUTHS across 6x6, 7x7 HARD, Daily, Practice, and consecutive seeds', () => {
    expect(STORY_SYNTHESIS_TRUTH_TEMPLATES).toHaveLength(6);
    const bannedGeneric = /(Night deckhands|breakwater bell|pinning a stray clue back onto Marden)/i;

    // 1. All DRIFT_REVELATION_POOLS & STORY_SYNTHESIS_TRUTH_TEMPLATES are free of banned generic filler and em dashes
    Object.values(DRIFT_REVELATION_POOLS).forEach((pool) => {
      pool.forEach((tmpl) => {
        const txt = tmpl('Sheet Nineteen', 'Civic Archive');
        expect(txt).not.toMatch(bannedGeneric);
        expect(txt).not.toContain('—');
      });
    });

    const synth = formatStoryPairRevelation('Dead Gray Smear', 'Graphite Rubbing', 'seed_b');
    expect(synth).toMatch(/dead gray smear/i);
    expect(synth).toMatch(/graphite rubbing/i);
    expect(synth).not.toMatch(bannedGeneric);
    expect(synth).not.toContain('—');

    // 2. Part B synthesized pairs reference the chapter's actual fragment labels naturally (zero deckhand/breakwater filler!)
    const partBMap = {
      fragments: [
        { id: 'b1', label: 'Dead Gray Smear', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001B' },
        { id: 'b2', label: 'Graphite Rubbing', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B' },
        { id: 'b3', label: 'Margot Perrin', kind: FRAGMENT_KIND.PERSON, caseNumber: '001B' },
        { id: 'b4', label: 'Fulton Cellar Door', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B' },
      ],
      relations: [],
      connections: [],
      nodes: [],
    };
    const partBPairs = selectBoardPairs(partBMap, { targetPairs: 4, mode: 'story', seed: '001B_s0', caseNumber: '001B' });
    expect(partBPairs[0].revelation).toMatch(/dead gray smear/i);
    expect(partBPairs[0].revelation).toMatch(/graphite rubbing/i);
    expect(partBPairs[1].revelation).toMatch(/Margot Perrin/);
    partBPairs.forEach((p) => {
      expect(p.revelation).not.toMatch(bannedGeneric);
      expect(p.revelation).not.toContain('—');
    });

    // 3. ZERO repeated truths across Daily 6x6 (salt 0 & 1), Daily 7x7 HARD (salt 0), Practice 6x6 (salt 0 & 1), Practice 7x7 HARD (salt 0)!
    const rich = makeRichMap();
    const d6s0 = buildUnderMapPuzzle({ map: rich, mode: 'daily', caseNumber: '2026-12-27', difficulty: 'standard', seedSalt: 0 });
    const d6s1 = buildUnderMapPuzzle({ map: rich, mode: 'daily', caseNumber: '2026-12-27', difficulty: 'standard', seedSalt: 1 });
    const d7s0 = buildUnderMapPuzzle({ map: rich, mode: 'daily', caseNumber: '2026-12-27', difficulty: 'hard', seedSalt: 0 });
    const p6s0 = buildUnderMapPuzzle({ map: rich, mode: 'practice', caseNumber: '001A', difficulty: 'standard', seedSalt: 0 });
    const p6s1 = buildUnderMapPuzzle({ map: rich, mode: 'practice', caseNumber: '001A', difficulty: 'standard', seedSalt: 1 });
    const p7s0 = buildUnderMapPuzzle({ map: rich, mode: 'practice', caseNumber: '001A', difficulty: 'hard', seedSalt: 0 });

    const allTruths = [d6s0, d6s1, d7s0, p6s0, p6s1, p7s0].flatMap((b) => b.pairs.map((p) => p.revelation));
    // 4 + 4 + 5 + 4 + 4 + 5 = 26 consecutive board truths -> ALL 26 ARE 100% UNIQUE!
    expect(allTruths).toHaveLength(26);
    expect(new Set(allTruths).size).toBe(26);
  });

  test('WAVE 8 #140 PINNED-LABELS PARITY: backfilled unpinned fragments still power story pairs but NEVER inflate tools or bonusRelayFromClues', () => {
    // Map has 6 backfilled 001A fragments (3 story relations), but player only tapped 2 clues:
    // Symbol ('A seal that was never warm' -> bridge 1) + Person ('Margot Perrin' -> freeze 1)!
    const rich = makeRichMap();
    const pinnedLabels = ['a seal that was never warm', 'margot perrin'];

    const cfDetails = computeCaseToolDetails(rich, {
      caseNumber: '001A',
      applyFloor: false,
      storyPrep: 'bridge',
      pinnedLabels,
    });
    expect(cfDetails.caseFragmentCount).toBe(2);
    expect(cfDetails.tools).toEqual({ bridge: 2, clear: 0, freeze: 1, purge: 0 });
    expect(cfDetails.bonusRelayFromClues).toBe(false);

    const puzzle = buildUnderMapPuzzle({
      map: rich,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      difficulty: 'hard',
      storyPrep: 'bridge',
      pinnedLabels,
    });
    // Exact 1:1 tool parity with CaseFile (0 clear, 0 purge, NO false bonusRelayFromClues!)
    expect(puzzle.tools).toEqual({ bridge: 2, clear: 0, freeze: 1, purge: 0 });
    expect(puzzle.bonusRelayFromClues).toBe(false);

    // Empty pinnedLabels ([], player skipped all clues) triggers clean 1/1/1/1 baseline floor on Tier 4!
    const skippedAll = buildUnderMapPuzzle({
      map: rich,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      difficulty: 'hard',
      pinnedLabels: [],
    });
    expect(skippedAll.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(skippedAll.bonusRelayFromClues).toBe(false);
  });

  test('WAVE 9 PROJECTED THAW ARROWS WHILE FROZEN OR STUNNED + LIVE DRAFT PIVOT', () => {
    const map = makeRichMap();
    // 1. 1-breach Tier 2 (001B) with OBSERVANT starts globally frozen (rivalFrozenTurns: 1), empty active steps,
    //    AND non-empty projectedThawSteps showing exact thaw target!
    const obsB = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      seedSalt: 0,
      storyEdge: 'observant',
    });
    expect(obsB.rivalFrozenTurns).toBe(1);
    expect(obsB.telegraph.frozen).toBe(true);
    expect(obsB.telegraph.allSteps).toEqual([]);
    expect(obsB.telegraph.projectedThawSteps.length).toBeGreaterThanOrEqual(1);
    obsB.telegraph.projectedThawSteps.forEach((st) => {
      expect(st.key).toMatch(/^\d+,\d+$/);
      expect([1, 2]).toContain(st.step);
      expect(st.breachKey).toMatch(/^\d+,\d+$/);
    });

    // Live draft preview while frozen also propagates projectedThawSteps cleanly!
    const p0 = obsB.pairs[0];
    const drafting = extendDraftTo(startDraftAt(obsB, p0.a.r, p0.a.c), p0.solutionRoute[1].r, p0.solutionRoute[1].c);
    const preview = computeDraftPreviewTelegraph(drafting);
    expect(preview.frozen).toBe(true);
    expect(Array.isArray(preview.projectedThawSteps)).toBe(true);

    // 2. Dual-breach Tier 4 (hard) with STALLED stuns ONLY 1 breach (closest), keeps Breach #2 live,
    //    and exposes projectedThawSteps for the stunned breach without colliding with active steps!
    const stallHard = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      difficulty: 'hard',
      seedSalt: 0,
      storyEdge: 'stalled',
    });
    expect(stallHard.rivalFrozenTurns).toBe(0);
    expect(Object.keys(stallHard.stunnedBreaches)).toHaveLength(1);
    expect(stallHard.telegraph.allSteps.length).toBeGreaterThan(0);
    expect(stallHard.telegraph.projectedThawSteps.length).toBeGreaterThan(0);
    const activeKeys = new Set(stallHard.telegraph.allSteps.map((s) => s.key));
    stallHard.telegraph.projectedThawSteps.forEach((ps) => {
      expect(activeKeys.has(ps.key)).toBe(false);
    });
  });

  test('WAVE 9 BOLDER DUAL SURGE (3-TILE SURGE), CLEAN WORD-BY-WORD CASING, AND PART B CURRENT-CHAPTER PRIORITY', () => {
    // 1. cold_snap Daily Drift standard 6x6 (Tier 3) stays calm at 1 breach with 3-tile surge + bonus FREEZE!
    const dates = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'];
    const dualDate = dates.find((d) => getDailyDriftModifier(d).id === 'cold_snap');
    expect(dualDate).toBeTruthy();
    expect(getDailyDriftModifier(dualDate).label).toBe('COLD SNAP · +1 FREEZE · TWIN SURGE');

    const dualBoard = buildUnderMapPuzzle({
      map: makeRichMap(),
      mode: 'daily',
      caseNumber: dualDate,
      difficulty: 'standard',
      seedSalt: 0,
    });
    expect(dualBoard.surgeSteps).toBe(3);
    expect(dualBoard.breaches).toHaveLength(1);
    expect(dualBoard.tools.freeze).toBe(2);

    // 2. Clean word-by-word non-proper lowercasing in formatStoryPairRevelation!
    const cased1 = formatStoryPairRevelation('Draft From Mortar', 'Wall-Bound Horn Note', 'casing_seed');
    expect(cased1).toMatch(/the draft from mortar/i);
    expect(cased1).toMatch(/the wall-bound horn note/i);
    expect(cased1).not.toContain('From Mortar');
    expect(cased1).not.toContain('wall-Bound');
    expect(cased1).not.toContain('Horn Note');

    const cased2 = formatStoryPairRevelation('Margot Perrin', 'Fulton Exchange', 'casing_seed_2');
    expect(cased2).toContain('Margot Perrin');
    expect(cased2).toContain('Fulton Exchange');

    // 3. Part B strictly prefers current-chapter relations AND unpaired current-chapter fragments
    //    ahead of older 001A unmapped relations and ahead of CASE_001_STORY_FALLBACK_PAIRS!
    const mixedMap = {
      fragments: [
        // Older 001A fragments & unmapped relation
        { id: 'a1', label: 'Old Seal', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A' },
        { id: 'a2', label: 'Old Ink', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A' },
        // Current 001B fragments (1 relation + 6 unpaired 001B fragments)
        { id: 'b1', label: 'Sheet Nineteen Cut', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B' },
        { id: 'b2', label: 'Civic Archive Ledger', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B' },
        { id: 'b3', label: 'Draft From Mortar', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001B' },
        { id: 'b4', label: 'Wall-Bound Horn Note', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B' },
        { id: 'b5', label: 'Fulton Cellar Latch', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B' },
        { id: 'b6', label: 'Sal Petrosian', kind: FRAGMENT_KIND.PERSON, caseNumber: '001B' },
        { id: 'b7', label: 'Bronze Curb Marker', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B' },
        { id: 'b8', label: 'Chilled Limestone Air', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001B' },
      ],
      relations: [
        { id: 'ra1', a: 'a1', b: 'a2', caseNumber: '001A', revelation: 'Old Part A truth.' },
        { id: 'rb1', a: 'b1', b: 'b2', caseNumber: '001B', revelation: 'Current Part B truth.' },
      ],
      connections: [],
      nodes: [],
    };
    const partBPairs = selectBoardPairs(mixedMap, { targetPairs: 4, mode: 'story', seed: '001B_cur', caseNumber: '001B' });
    expect(partBPairs).toHaveLength(4);
    const pickedLabels = partBPairs.flatMap((p) => [p.aLabel, p.bLabel]);
    // ALL 4 pairs come strictly from 001B fragments (ZERO Old Seal/Old Ink, ZERO Inkless Paper Embossing!)
    expect(pickedLabels).not.toContain('Old Seal');
    expect(pickedLabels).not.toContain('Old Ink');
    expect(pickedLabels).not.toContain('Inkless Paper Embossing');
    expect(pickedLabels).toContain('Sheet Nineteen Cut');
    expect(pickedLabels).toContain('Draft From Mortar');
    expect(pickedLabels).toContain('Wall-Bound Horn Note');
  });

  test('WAVE 10 CAP-3 STACKING, DETERMINISTIC DEDUCTION OVERFLOW & FULL DOSSIER BONUS (allCluesFound)', () => {
    expect(STORY_TOOL_STORY_CAP).toBe(3);
    expect(STORY_TOOL_MAX_CAP).toBe(3);
    expect(computeChapterToolLoadout).toBe(computeCaseToolDetails);

    const map = makeRichMap();
    // 1. Clue (1 bridge) + storyPrep ('bridge' -> 2) + Sharp Deduction ('bridge' -> 3/3!) never clips at 2!
    const stacked3 = computeChapterToolLoadout(map, {
      caseNumber: '001A',
      applyFloor: false,
      storyPrep: 'bridge',
      deductionBonusTool: 'bridge',
    });
    expect(stacked3.tools.bridge).toBe(3);
    expect(stacked3.toolCaps.bridge).toBe(3);
    expect(stacked3.deductionBonusGrantedTool).toBe('bridge');
    expect(stacked3.deductionOverflowedFrom).toBeNull();
    expect(stacked3.bonusOverflows).toEqual([]);

    // 2. If BRIDGE is ALREADY at 3 (1 clue + fortified +1 + storyPrep 'bridge' +1), Sharp Deduction '+1 bridge'
    //    deterministically overflows into the lowest-charged tool < 3 ('clear': 1 -> 2) with explicit metadata!
    const overflowDed = computeChapterToolLoadout(map, {
      caseNumber: '001A',
      applyFloor: false,
      storyEdge: 'fortified',      // bridge 2, purge 2
      storyPrep: 'bridge',         // bridge 3 (FULL!)
      deductionBonusTool: 'bridge', // overflows to lowest < 3 ('clear' 1 -> 2)!
    });
    expect(overflowDed.tools).toEqual({ bridge: 3, clear: 2, freeze: 1, purge: 2 });
    expect(overflowDed.deductionBonusGrantedTool).toBe('clear');
    expect(overflowDed.deductionOverflowedFrom).toBe('bridge');
    expect(overflowDed.bonusOverflows).toEqual([
      { source: 'deduction', preferred: 'bridge', granted: 'clear', overflowedFrom: 'bridge' },
    ]);

    // 3. Full Dossier bonus (`allCluesFound: true` or `{ foundCount: 6, totalCount: 6 }`) awards
    //    `+1 BONUS SIGNAL RELAY` (`bonusRelays: 1`, `fullDossierBonusTool: null`, zero tool mutation!)
    const fullDossier = computeChapterToolLoadout(map, {
      caseNumber: '001A',
      applyFloor: false,
      storyEdge: 'bold', // clear 2
      storyPrep: 'bridge', // bridge 2
      allCluesFound: { foundCount: 6, totalCount: 6 },
    });
    expect(fullDossier.fullDossierBonusTool).toBeNull();
    expect(fullDossier.fullDossierBonusLabel).toBe('FULL DOSSIER · +1 BONUS RELAY');
    expect(fullDossier.bonusRelays).toBe(1);
    expect(fullDossier.tools).toEqual({ bridge: 2, clear: 2, freeze: 1, purge: 1 });

    const puz = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      difficulty: 'hard',
      storyEdge: 'bold',
      storyPrep: 'bridge',
      allCluesFound: true,
    });
    expect(puz.fullDossierBonusTool).toBeNull();
    expect(puz.fullDossierBonusLabel).toBe('FULL DOSSIER · +1 BONUS RELAY');
    expect(puz.bonusRelays).toBe(1);
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(puz)));
    expect(restored.fullDossierBonusTool).toBeNull();
    expect(restored.fullDossierBonusLabel).toBe('FULL DOSSIER · +1 BONUS RELAY');
    expect(restored.bonusRelays).toBe(1);
  });

  test('WAVE 20 TIER 1 SIGNATURE CASE 001A 5x5 PURE CONNECT-THE-PIPES: 0 breaches, 0 relays, 0 tools, 2 stone walls, lush 22/25 planar solve', () => {
    const map = makeRichMap();
    const initial = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    expect(initial.size).toBe(5);
    expect(initial.progressionTier).toBe(1);
    expect(initial.breaches).toEqual([]);
    expect(initial.relays).toEqual([]);
    expect(initial.activeTools).toEqual([]);
    expect(initial.spreadPerLock).toBe(0);
    expect(initial.tools).toEqual({ bridge: 0, clear: 0, freeze: 0, purge: 0 });
    expect(initial.cells[1][2]).toBe(CELL.BLOCKED);
    expect(initial.cells[3][3]).toBe(CELL.BLOCKED);
    expect(initial.telegraph.contained).toBe(false);
    expect(initial.telegraph.steps).toEqual([]);
    expect(initial.guideHint).toBe('Drag from one matching symbol to its twin without crossing paths.');

    const traceRoute = (state, route) => {
      let s = startDraftAt(state, route[0].r, route[0].c);
      for (let i = 1; i < route.length; i += 1) {
        s = extendDraftTo(s, route[i].r, route[i].c);
      }
      return s;
    };

    // Connecting all 3 pipes around the 2 carved stone walls completes Tier 1 cleanly with ZERO rival messages!
    let s = traceRoute(initial, initial.pairs[0].solutionRoute);
    expect(s.lastEvent?.type).toBe('circuit_locked');
    expect(s.telegraph.contained).toBe(false);
    s = traceRoute(s, initial.pairs[1].solutionRoute);
    expect(s.lastEvent?.type).toBe('circuit_locked');
    expect(s.telegraph.contained).toBe(false);
    s = traceRoute(s, initial.pairs[2].solutionRoute);
    expect(s.status).toBe('mastery');
    expect(s.toolsUsed).toBe(0);
    expect(s.goldMastery).toBe(true);
    expect(s.puristBonus).toBe(true);
  });

  test('WAVE 10 findContainedCleanupPath: returns non-crossing path ONLY when all breaches are sealed and 1 pair remains', () => {
    const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    cells[3][1] = CELL.BREACH;
    cells[3][0] = CELL.BLOCKED;
    cells[4][0] = CELL.BLOCKED;
    const initial = {
      seed: 'cleanup_1pair_test',
      mode: 'story',
      difficulty: 'standard',
      size: 5,
      surgeSteps: 2,
      parMoves: 3,
      parTools: 1,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 1, c: 1 }, b: { r: 2, c: 3 }, aLabel: 'A1', bLabel: 'A2', solutionRoute: [{ r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 3 }] },
        { pairId: 'p2', glyph: 'B', a: { r: 0, c: 2 }, b: { r: 4, c: 3 }, aLabel: 'B1', bLabel: 'B2', solutionRoute: [{ r: 0, c: 2 }, { r: 0, c: 1 }, { r: 0, c: 0 }, { r: 1, c: 0 }, { r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }, { r: 3, c: 2 }, { r: 3, c: 3 }, { r: 4, c: 3 }] },
        { pairId: 'p3', glyph: 'C', a: { r: 0, c: 4 }, b: { r: 4, c: 4 }, aLabel: 'C1', bLabel: 'C2', solutionRoute: [{ r: 0, c: 4 }, { r: 1, c: 4 }, { r: 2, c: 4 }, { r: 3, c: 4 }, { r: 4, c: 4 }] },
      ],
      breaches: [{ r: 3, c: 1 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      freezeCooldownLocks: 0,
      usedPurgeStunThisTurn: false,
      purgeStunCooldownLocks: 0,
      purgeStunCooldownLock: 0,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };
    initial.telegraph = computeRivalTelegraph(initial);

    // Turn 0 (active breach, 3 pairs remaining) -> null
    expect(findContainedCleanupPath(initial)).toBeNull();

    // Merely frozen (NOT truly sealed/contained!) -> null
    const frozen = activateTool(initial, 'freeze');
    expect(findContainedCleanupPath(frozen)).toBeNull();

    const traceRoute = (state, route) => {
      let s = startDraftAt(state, route[0].r, route[0].c);
      for (let i = 1; i < route.length; i += 1) {
        s = extendDraftTo(s, route[i].r, route[i].c);
      }
      return s;
    };

    // Lock A -> still 2 pairs remaining -> null!
    let s = traceRoute(initial, initial.pairs[0].solutionRoute);
    expect(findContainedCleanupPath(s)).toBeNull();

    // BRIDGE (1,2) + Lock B 6-tile overpass -> Breach (3,1) 100% SEALED & 1 pair (C) remains!
    s = applyToolAt(activateTool(s, 'bridge'), 1, 2);
    s = traceRoute(s, [
      { r: 0, c: 2 }, { r: 1, c: 2 }, { r: 2, c: 2 }, { r: 3, c: 2 }, { r: 3, c: 3 }, { r: 4, c: 3 },
    ]);
    expect(s.telegraph.contained).toBe(true);
    const cleanup = findContainedCleanupPath(s);
    expect(cleanup).toBeTruthy();
    expect(cleanup.pairId).toBe(initial.pairs[2].pairId);
    expect(cleanup.path[0]).toEqual(initial.pairs[2].a);
    expect(cleanup.path[cleanup.path.length - 1]).toEqual(initial.pairs[2].b);

    // Tracing the returned cleanup path locks the final pair cleanly into Gold Mastery!
    const finished = traceRoute(s, cleanup.path);
    expect(finished.status).toBe('mastery');
    expect(finished.goldMastery).toBe(true);
  });

  test('WAVE 11/12 TOOL-VS-GOLD FIX (goldMastery + parBonus + puristBonus) & ZERO RETROACTIVE DEDUCTION MUTATION', () => {
    const map = makeRichMap();
    // 1. dossierLockedReady: false prevents premature Full Dossier relay grant before final scene!
    const preReady = computeChapterToolLoadout(map, {
      caseNumber: '001A',
      applyFloor: false,
      allCluesFound: true,
      dossierLockedReady: false,
    });
    expect(preReady.fullDossierBonusTool).toBeNull();
    expect(preReady.bonusRelays).toBe(0);
    expect(preReady.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });

    // 2. Once Deduction grants +1 BRIDGE and Full Dossier fires, Deduction increments ONLY 'bridge' (1->2)
    //    and Full Dossier awards +1 BONUS RELAY (ZERO tool mutation on clear/freeze/purge!)
    const postReady = computeChapterToolLoadout(map, {
      caseNumber: '001A',
      applyFloor: false,
      deductionBonusTool: 'bridge',
      allCluesFound: true,
      dossierLockedReady: true,
    });
    expect(postReady.deductionBonusGrantedTool).toBe('bridge');
    expect(postReady.tools).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 1 });
    expect(postReady.fullDossierBonusTool).toBeNull();
    expect(postReady.bonusRelays).toBe(1);
    expect(postReady.fullDossierBonusLabel).toBe('FULL DOSSIER · +1 BONUS RELAY');

    // 3. Spending earned tools (3 tools used > parTools=1) with 0 claims & 0 undos STILL earns goldMastery: true!
    const initial = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001A', mode: 'story', seedSalt: 0 });
    let sim = { ...initial, rivalFrozenTurns: 10, toolsUsed: 3 };
    initial.pairs.forEach((pair) => {
      sim = startDraftAt(sim, pair.a.r, pair.a.c);
      for (let i = 1; i < pair.solutionRoute.length; i += 1) {
        sim = extendDraftTo(sim, pair.solutionRoute[i].r, pair.solutionRoute[i].c);
      }
    });
    expect(sim.status).toBe('mastery');
    expect(sim.goldMastery).toBe(true);
    expect(sim.parBonus).toBe(false);
    expect(sim.puristBonus).toBe(false);
  });

  test('WAVE 11 PURGE BREACH-STUN SAME-TURN SIGNAL RELAY SELF-REFUND LOOPHOLE CLOSED', () => {
    const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    cells[0][1] = CELL.RELAY;
    cells[2][1] = CELL.RELAY;
    cells[4][4] = CELL.BREACH;

    const base = {
      seed: 'purge_relay_cd_test',
      mode: 'story',
      difficulty: 'standard',
      size: 5,
      actLabel: 'ISSUE 01·A · 5×5',
      surgeSteps: 2,
      parMoves: 2,
      parTools: 1,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 2, c: 0 }, b: { r: 2, c: 2 }, aLabel: 'Fulton', bLabel: 'Pier', solutionRoute: [] },
      ],
      breaches: [{ r: 4, c: 4 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 2, clear: 2, freeze: 2, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      usedPurgeStunThisTurn: false,
      purgeStunCooldownLock: false,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    // 1. Spend PURGE (1 -> 0) to stun Breach at (4,4) -> sets usedPurgeStunThisTurn: true!
    const stunned = applyToolAt(activateTool(base, 'purge'), 4, 4);
    expect(stunned.tools.purge).toBe(0);
    expect(stunned.stunnedBreaches['4,4']).toBe(1);
    expect(stunned.usedPurgeStunThisTurn).toBe(true);

    // Persists usedPurgeStunThisTurn across reload!
    const restoredStunned = restorePuzzleState(JSON.stringify(serializePuzzleState(stunned)));
    expect(restoredStunned.usedPurgeStunThisTurn).toBe(true);

    // 2. Lock Pair A across Relay (0,1):
    //    Signal Relay ALWAYS recharges strictly lowest tool (PURGE 0 -> 1!), AND purgeStunCooldownLocks
    //    becomes 1 for Lock #2 so Breach (4,4) CANNOT be stunned back-to-back (while ink/landmarks stay purgable)!
    const afterLock1 = extendDraftTo(extendDraftTo(startDraftAt(restoredStunned, 0, 0), 0, 1), 0, 2);
    expect(afterLock1.tools.purge).toBe(1);
    expect(afterLock1.purgeStunCooldownLocks).toBe(1);
    expect(afterLock1.purgeStunCooldownLock).toBe(1);
    expect(getValidToolTargets(afterLock1, 'purge').has('4,4')).toBe(false);
    // Persists purgeStunCooldownLocks === 1 across reload!
    const restoredCd = restorePuzzleState(JSON.stringify(serializePuzzleState(afterLock1)));
    expect(restoredCd.purgeStunCooldownLocks).toBe(1);
    expect(getValidToolTargets(restoredCd, 'purge').has('4,4')).toBe(false);

    // 3. Even during breach-stun cooldown, PURGE STILL targets regular crimson ink tiles & rescued landmarks!
    const withInk = {
      ...restoredCd,
      cells: restoredCd.cells.map((row, ri) => row.map((cell, ci) => (ri === 3 && ci === 3 ? CELL.CRIMSON : cell))),
    };
    expect(getValidToolTargets(withInk, 'purge').has('3,3')).toBe(true);
    expect(getValidToolTargets(withInk, 'purge').has('4,4')).toBe(false);

    // 4. After Lock #2 finishes, purgeStunCooldownLocks decrements 1 -> 0!
    const afterLock2 = extendDraftTo(extendDraftTo(startDraftAt(restoredCd, 2, 0), 2, 1), 2, 2);
    expect(afterLock2.purgeStunCooldownLocks).toBe(0);
    expect(afterLock2.purgeStunCooldownLock).toBe(0);
  });

  test('WAVE 11 +2 CLEAR RELAY GROUPING, MULTI-BREACH tilesPerLock & EXPANDED DAILY_MODIFIERS', () => {
    // 1. Relay Surge landing BOTH charges on CLEAR formats '+2 CLEAR' (NEVER '+1 CLEAR & CLEAR'!)
    const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    cells[0][1] = CELL.RELAY;
    cells[4][4] = CELL.BREACH;
    const surgeSameTool = {
      seed: 'relay_2clear_test',
      mode: 'daily',
      dailyModifier: 'relay_surge',
      difficulty: 'standard',
      size: 5,
      surgeSteps: 2,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 2, c: 0 }, b: { r: 2, c: 2 }, aLabel: 'Fulton', bLabel: 'Pier', solutionRoute: [] },
      ],
      breaches: [{ r: 4, c: 4 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 3, clear: 0, freeze: 3, purge: 3 }, // ONLY clear is below cap -> gets BOTH charges (0 -> 2)!
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      usedPurgeStunThisTurn: false,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };
    const after2Clear = extendDraftTo(extendDraftTo(startDraftAt(surgeSameTool, 0, 0), 0, 1), 0, 2);
    expect(after2Clear.tools.clear).toBe(2);
    expect(after2Clear.lastEvent?.relayAwarded).toBe('+2 CLEAR');
    expect(after2Clear.lastEvent?.message).toBe('Circuit locked · Relay charged +2 CLEAR!');
    expect(after2Clear.lastEvent?.message).not.toContain('CLEAR & CLEAR');

    // 2. Multi-breach tilesPerLock & activeBreachCount in computeRivalTelegraph!
    const map = makeRichMap();
    const singleBreach = buildUnderMapPuzzle({ map, chapter: 2, caseNumber: '002A', mode: 'story', seedSalt: 0 });
    expect(singleBreach.telegraph.activeBreachCount).toBe(1);
    expect(singleBreach.telegraph.tilesPerLock).toBe(2);

    const frozenSingle = activateTool(singleBreach, 'freeze');
    expect(frozenSingle.telegraph.activeBreachCount).toBe(0);
    expect(frozenSingle.telegraph.tilesPerLock).toBe(0);

    const dualBreach = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'hard', seedSalt: 0 });
    expect(dualBreach.telegraph.activeBreachCount).toBe(2);
    expect(dualBreach.telegraph.tilesPerLock).toBe(4);

    // 3. Expanded DAILY_MODIFIERS (exported alias === DAILY_DRIFT_MODIFIERS, all 4 rule-bending mutators)
    expect(DAILY_MODIFIERS).toBe(DAILY_DRIFT_MODIFIERS);
    expect(DAILY_MODIFIERS.map((m) => m.id)).toEqual([
      'relay_surge',
      'iron_blockade',
      'cold_snap',
      'crossing_night',
    ]);
    DAILY_MODIFIERS.forEach((m) => {
      expect(m.label).not.toContain('—');
      expect(m.shortDesc).not.toContain('—');
    });
  });

  test('WAVE 12 DUAL-BREACH WAKE-UP SPREAD ACCURACY: tilesPerLock === 4 once Breach #2 wakes up and 100% of claimed tiles are in telegraph.nextClaimTiles', () => {
    const cells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    cells[1][1] = CELL.BREACH; // Breach #1 (active on Lock 1)
    cells[4][4] = CELL.BREACH; // Breach #2 (stunned on Lock 1 -> wakes up for Lock 2!)

    const initial = {
      seed: 'dual_wakeup_test',
      mode: 'story',
      difficulty: 'standard',
      size: 6,
      actLabel: 'ISSUE 01·B · 6×6',
      surgeSteps: 2,
      parMoves: 3,
      parTools: 2,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }] },
        { pairId: 'p2', glyph: 'B', a: { r: 1, c: 5 }, b: { r: 2, c: 5 }, aLabel: 'Fulton', bLabel: 'Pier', solutionRoute: [{ r: 1, c: 5 }, { r: 2, c: 5 }] },
        { pairId: 'p3', glyph: 'C', a: { r: 5, c: 0 }, b: { r: 5, c: 2 }, aLabel: 'Ledger', bLabel: 'Vault', solutionRoute: [{ r: 5, c: 0 }, { r: 5, c: 1 }, { r: 5, c: 2 }] },
      ],
      breaches: [{ r: 1, c: 1 }, { r: 4, c: 4 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: { '4,4': 1 }, // Breach #2 stunned for 1 lock!
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      usedPurgeStunThisTurn: false,
      purgeStunCooldownLock: false,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    // Turn 0: Only Breach #1 active -> activeBreachCount === 1, tilesPerLock === 2, Breach #2 projected!
    const tg0 = computeRivalTelegraph(initial);
    expect(tg0.activeBreachCount).toBe(1);
    expect(tg0.tilesPerLock).toBe(2);
    expect(tg0.nextClaimTiles).toHaveLength(2);
    expect(tg0.projectedThawSteps.length).toBeGreaterThan(0);

    // Lock 1 (Pair A: (0,0)->(0,1)->(0,2)): Breach #1 surges 2 tiles, Breach #2 wakes up!
    const afterLock1 = extendDraftTo(extendDraftTo(startDraftAt(initial, 0, 0), 0, 1), 0, 2);
    expect(Object.keys(afterLock1.stunnedBreaches)).toHaveLength(0);
    // The instant BOTH breaches are awake: activeBreachCount === 2, tilesPerLock === 4!
    expect(afterLock1.telegraph.activeBreachCount).toBe(2);
    expect(afterLock1.telegraph.tilesPerLock).toBe(4);
    expect(afterLock1.telegraph.nextClaimTiles.length).toBeGreaterThanOrEqual(3);

    // Preview Lock 2 (Pair B: (1,5)->(2,5)) BEFORE locking it — capture EVERY predicted tile in draft preview!
    const draftingB = startDraftAt(afterLock1, 1, 5);
    const previewB = computeDraftPreviewTelegraph({
      ...draftingB,
      draft: { pairId: 'p2', path: [{ r: 1, c: 5 }, { r: 2, c: 5 }] },
    });
    expect(previewB.activeBreachCount).toBe(2);
    expect(previewB.tilesPerLock).toBe(4);
    const predictedSet = new Set(previewB.nextClaimTiles);

    // Execute Lock 2 (Pair B): collect EVERY newly painted CELL.CRIMSON tile!
    const crimsonBefore = new Set();
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        if (afterLock1.cells[r][c] === CELL.CRIMSON) crimsonBefore.add(cellKey(r, c));
      }
    }
    const afterLock2 = extendDraftTo(draftingB, 2, 5);
    const newlyClaimed = [];
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        const k = cellKey(r, c);
        if (afterLock2.cells[r][c] === CELL.CRIMSON && !crimsonBefore.has(k)) {
          newlyClaimed.push(k);
        }
      }
    }
    expect(newlyClaimed.length).toBeGreaterThan(0);
    // ZERO untelegraphed surprise crimson tiles!
    newlyClaimed.forEach((k) => {
      expect(predictedSet.has(k)).toBe(true);
    });
  });

  test('WAVE 13 PURGE CORNER-LANDMARK SOFT-TRAP FIX (R3 S63): 1 PURGE rescues (5,5) AND auto-clears closest crimson entry lane (4,5)', () => {
    const cells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    cells[0][0] = CELL.BREACH;
    // Corner landmark (5,5) is claimed AND completely boxed in by Crimson Ink on BOTH (4,5) and (5,4)!
    cells[5][5] = CELL.CRIMSON;
    cells[4][5] = CELL.CRIMSON;
    cells[5][4] = CELL.CRIMSON;

    const boxedState = {
      seed: 'corner_purge_softtrap_test',
      mode: 'story',
      difficulty: 'standard',
      size: 6,
      actLabel: 'ISSUE 01·B · 6×6',
      surgeSteps: 2,
      parMoves: 1,
      parTools: 2,
      cells,
      pairs: [
        {
          pairId: 'pair_d',
          glyph: 'D',
          a: { r: 2, c: 5 }, // Partner directly UP col 5 -> (4,5) is dist 2 vs (5,4) dist 4!
          b: { r: 5, c: 5 }, // Boxed-in corner landmark!
          aLabel: 'Cold Mortar',
          bLabel: 'Brass Key',
          solutionRoute: [{ r: 2, c: 5 }, { r: 3, c: 5 }, { r: 4, c: 5 }, { r: 5, c: 5 }],
        },
      ],
      breaches: [{ r: 0, c: 0 }],
      lockedPaths: {},
      claimedByRival: { pair_d: true },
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
      usedPurgeStunThisTurn: false,
      purgeStunCooldownLock: false,
      turnsTaken: 2,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    // Single PURGE at (5,5) rescues pair_d AND auto-cleanses closest crimson neighbor (4,5)!
    const rescued = applyToolAt(activateTool(boxedState, 'purge'), 5, 5);
    expect(rescued.claimedByRival.pair_d).toBeUndefined();
    expect(rescued.cells[5][5]).toBe(CELL.OPEN);
    expect(rescued.cells[4][5]).toBe(CELL.OPEN);    // Auto-cleared entry lane closest to partner (2,5)!
    expect(rescued.cells[5][4]).toBe(CELL.CRIMSON); // Other crimson neighbor stays crimson (only 1 lane cleared!)
    expect(rescued.lastActionMeta?.autoClearedLane).toBe(true);
    expect(rescued.lastEvent?.autoClearedLane).toBe(true);
    expect(rescued.lastEvent?.callout).toBe('LANDMARK RESCUED · LANE CLEARED');
    expect(rescued.lastEvent?.message).toBe('Pair D is open again with an entry lane cleared!');
    // Immediately reachable and connectable with 0 extra tools!
    expect(isPairReachable(rescued, rescued.pairs[0])).toBe(true);
  });

  test('WAVE 13 DEDUCTION ANTI-SYNERGY REDIRECT (R3 S56-S57) & DUAL-BREACH BLOCKED METADATA (R2 S78)', () => {
    const map = makeRichMap();
    // 1. On barricade_breach / breach_cut (-2 BARRICADES · +1 CLEAR) when CLEAR is already >= 2,
    //    Deduction '+1 clear' redirects cleanly to 'bridge' (never creating 3 CLEAR for 2 barricades!)
    const redirected = computeChapterToolLoadout(map, {
      caseNumber: '001A',
      applyFloor: false,
      storyEdge: 'barricade_breach', // clear 1 -> 2
      deductionBonusTool: 'clear',
    });
    expect(redirected.tools).toEqual({ bridge: 2, clear: 2, freeze: 1, purge: 1 });
    expect(redirected.deductionBonusGrantedTool).toBe('bridge');
    expect(redirected.deductionOverflowedFrom).toBe('clear');

    // Also supports 'breach_cut' alias and falls back to lowest of ['bridge','freeze','purge'] < 3 if bridge === 3!
    const aliasBridgeFull = computeChapterToolLoadout(map, {
      caseNumber: '001A',
      applyFloor: false,
      storyEdge: 'breach_cut',       // clear 1 -> 2
      storyPrep: 'bridge',           // bridge 1 -> 2
      dailyBonus: 0,
      deductionBonusTool: 'clear',   // bridge < 3 -> bridge 2 -> 3!
    });
    expect(aliasBridgeFull.deductionBonusGrantedTool).toBe('bridge');
    expect(aliasBridgeFull.tools.bridge).toBe(3);
    expect(aliasBridgeFull.tools.clear).toBe(2);

    const puzRedirected = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      storyEdge: 'breach_cut',
      deductionBonusTool: 'clear',
    });
    expect(puzRedirected.storyEdge).toBe('barricade_breach');
    expect(puzRedirected.deductionBonusTool).toBe('bridge');
    expect(puzRedirected.deductionBonusLabel).toBe('DEDUCTION · +1 BRIDGE');

    // 2. Dual-breach totalBreachCount & blockedBreachCount when 1 of 2 breaches is walled off!
    const cells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    cells[0][0] = CELL.BREACH; // Walled off by barricades (0,1) & (1,0)!
    cells[0][1] = CELL.BLOCKED;
    cells[1][0] = CELL.BLOCKED;
    cells[5][5] = CELL.BREACH; // Active breach!
    const oneBlockedState = {
      size: 6,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 3, c: 5 }, b: { r: 3, c: 2 }, aLabel: 'A1', bLabel: 'A2', solutionRoute: [] },
      ],
      breaches: [{ r: 0, c: 0 }, { r: 5, c: 5 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      rivalFrozenTurns: 0,
      surgeSteps: 2,
      status: 'playing',
    };
    const tg = computeRivalTelegraph(oneBlockedState);
    expect(tg.totalBreachCount).toBe(2);
    expect(tg.blockedBreachCount).toBe(1);
    expect(tg.activeBreachCount).toBe(1);
    expect(tg.tilesPerLock).toBe(2);
  });

  test('WAVE 14 ANTI-TURN-1 RIVAL CONTAINED & DUAL-BREACH SEPARATION ON 6x6 AND 7x7 BOARDS + STRICT A..E GLYPHS', () => {
    const map = makeRichMap();
    const getWallSet = (puz) => {
      const ws = new Set();
      for (let r = 0; r < puz.size; r += 1) {
        for (let c = 0; c < puz.size; c += 1) {
          if (puz.cells[r][c] === CELL.BLOCKED) ws.add(cellKey(r, c));
        }
      }
      return ws;
    };
    const quadrant = (size, pt) => (pt.r < Math.floor(size / 2) ? 0 : 2) + (pt.c < Math.floor(size / 2) ? 0 : 1);

    let turn1ContainViolations6 = 0;
    let sepViolations6 = 0;
    for (let s = 0; s < 30; s += 1) {
      const p6 = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', seedSalt: s });
      expect(p6.size).toBe(6);
      expect(p6.pairs.map((p) => p.glyph)).toEqual(['A', 'B', 'C', 'D']);
      if (p6.breaches.length >= 2) {
        const d = Math.abs(p6.breaches[0].r - p6.breaches[1].r) + Math.abs(p6.breaches[0].c - p6.breaches[1].c);
        if (d < 3) sepViolations6 += 1;
      }
      if (anySinglePairContainsAllBreaches(p6.size, p6.breaches, p6.pairs, getWallSet(p6))) {
        turn1ContainViolations6 += 1;
      }
    }
    expect(sepViolations6).toBe(0);
    expect(turn1ContainViolations6).toBe(0);

    let turn1ContainViolations7 = 0;
    let sepViolations7 = 0;
    for (let s = 0; s < 20; s += 1) {
      const p7 = buildUnderMapPuzzle({
        map,
        mode: 'daily',
        caseNumber: `2026-12-${String(10 + s).padStart(2, '0')}`,
        difficulty: 'hard',
        seedSalt: s,
      });
      expect(p7.size).toBe(7);
      expect(p7.pairs.map((p) => p.glyph)).toEqual(['A', 'B', 'C', 'D', 'E']);
      expect(p7.breaches).toHaveLength(2);
      const d = Math.abs(p7.breaches[0].r - p7.breaches[1].r) + Math.abs(p7.breaches[0].c - p7.breaches[1].c);
      if (d < 4 || quadrant(7, p7.breaches[0]) === quadrant(7, p7.breaches[1])) {
        sepViolations7 += 1;
      }
      if (anySinglePairContainsAllBreaches(p7.size, p7.breaches, p7.pairs, getWallSet(p7))) {
        turn1ContainViolations7 += 1;
      }
    }
    expect(sepViolations7).toBe(0);
    expect(turn1ContainViolations7).toBe(0);
  });

  test('WAVE 14 TAUT CLUE ECONOMY (CLUE_TOOL_BASE_CAP = 1, STORY_TOOL_STORY_CAP = 3) & ZERO MAD-LIBS / DOUBLE-ARTICLE TRUTHS', () => {
    expect(CLUE_TOOL_BASE_CAP).toBe(1);
    expect(STORY_TOOL_STORY_CAP).toBe(3);

    // 1. Even with 8 pinned clues (2 per kind) and NO story perks, raw clue tools cap strictly at 1/1/1/1!
    let m = makeRichMap();
    m = addFragments(m, [
      { label: 'Extra Place', kind: FRAGMENT_KIND.PLACE, caseNumber: '001A', chapter: 1 },
      { label: 'Extra Symbol', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A', chapter: 1 },
      { label: 'Extra Person', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 },
      { label: 'Extra Phenomenon', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', chapter: 1 },
    ]);
    const cluesOnly = computeChapterToolLoadout(m, { caseNumber: '001A', applyFloor: false });
    expect(cluesOnly.clueToolBaseCap).toBe(1);
    expect(cluesOnly.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(cluesOnly.allFourToolsArmed).toBe(true);
    expect(cluesOnly.clueTelemetryLabel).toBe('ALL 4 TOOLS ARMED');

    const full = computeChapterToolLoadout(m, { caseNumber: '001A', applyFloor: false, allCluesFound: true });
    expect(full.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(full.bonusRelays).toBe(1);
    expect(full.clueTelemetryLabel).toBe('FULL DOSSIER · +1 BONUS RELAY');

    // 2. Zero Mad-Libs phrases & zero double-article possessives across STORY_SYNTHESIS_TRUTH_TEMPLATES & PRACTICE_PAIRS!
    const bannedPatterns = [
      /fresh ink of/i,
      /chill of/i,
      /same steady hand appears on both margins/i,
      /altered municipal record beneath Marden/i,
      /\bthe\s+[A-Z][a-z]+['’]s\b/,
      /—/,
    ];
    STORY_SYNTHESIS_TRUTH_TEMPLATES.forEach((fn, idx) => {
      const sample = fn("Tully's unremembered visitor", "Margot's silver coin");
      bannedPatterns.forEach((re) => expect(sample).not.toMatch(re));
      const formatted = formatStoryPairRevelation("Tully's Unremembered Visitor", "Miller's Brass Key", `w14_${idx}`);
      bannedPatterns.forEach((re) => expect(formatted).not.toMatch(re));
      expect(formatted).not.toMatch(/\bthe\s+tully/i);
      expect(formatted).not.toMatch(/\bthe\s+miller/i);
    });
    PRACTICE_PAIRS.forEach((p) => {
      expect(p.aLabel.length).toBeGreaterThan(2);
      expect(p.bLabel.length).toBeGreaterThan(2);
      expect(p.aDetail.length).toBeGreaterThan(10);
      expect(p.bDetail.length).toBeGreaterThan(10);
      expect(p.revelation.length).toBeGreaterThan(15);
      bannedPatterns.forEach((re) => expect(p.revelation).not.toMatch(re));
    });
  });

  test('WAVE 15 SIGNAL RELAY ALWAYS RECHARGES LOWEST TOOL (getNextRelayToolId) + 1-LOCK FREEZE COOLDOWN CYCLE (R2 S90)', () => {
    const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    cells[0][1] = CELL.RELAY;
    cells[4][4] = CELL.BREACH;

    const base = {
      seed: 'w15_freeze_cd_cycle',
      mode: 'daily',
      difficulty: 'hard',
      size: 5,
      surgeSteps: 2,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'A1', bLabel: 'A2', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 1, c: 0 }, b: { r: 1, c: 2 }, aLabel: 'B1', bLabel: 'B2', solutionRoute: [] },
        { pairId: 'p3', glyph: 'C', a: { r: 2, c: 0 }, b: { r: 2, c: 2 }, aLabel: 'C1', bLabel: 'C2', solutionRoute: [] },
      ],
      breaches: [{ r: 4, c: 4 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      freezeCooldownLocks: 0,
      usedPurgeStunThisTurn: false,
      purgeStunCooldownLocks: 0,
      purgeStunCooldownLock: 0,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    // 1. Cast FREEZE (1 -> 0): getNextRelayToolId immediately previews 'freeze'!
    const s1 = activateTool(base, 'freeze');
    expect(s1.tools.freeze).toBe(0);
    expect(getNextRelayToolId(s1)).toBe('freeze');

    // 2. Lock Pair A across Relay (0,1): Signal Relay recharges FREEZE (0 -> 1), NOT PURGE (1 -> 2)!
    //    AND freezeCooldownLocks === 1 blocks immediate re-cast on Lock #2!
    const afterLock1 = extendDraftTo(extendDraftTo(startDraftAt(s1, 0, 0), 0, 1), 0, 2);
    expect(afterLock1.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(afterLock1.freezeCooldownLocks).toBe(1);
    const blocked = activateTool(afterLock1, 'freeze');
    expect(blocked.lastEvent?.type).toBe('tool_cooldown');
    expect(blocked.tools.freeze).toBe(1);

    // Persists freezeCooldownLocks === 1 cleanly through serialization/reload!
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(afterLock1)));
    expect(restored.freezeCooldownLocks).toBe(1);

    // 3. Lock Pair B (Lock #2): freezeCooldownLocks decrements 1 -> 0 -> FREEZE is ready on Lock #3!
    const afterLock2 = extendDraftTo(extendDraftTo(startDraftAt(restored, 1, 0), 1, 1), 1, 2);
    expect(afterLock2.freezeCooldownLocks).toBe(0);
    const recast = activateTool(afterLock2, 'freeze');
    expect(recast.rivalFrozenTurns).toBe(1);
    expect(recast.tools.freeze).toBe(0);
  });

  test('WAVE 15 SEMANTIC NEAR-DUPLICATE PAIR GUARD (R1 S89), DEEP CROSSING NIGHT (R2 S82) & POST-PURGE step1ClaimsLandmark (R2 S36)', () => {
    // 1. areLabelsNearDuplicate catches near-duplicate phrasings without false-positiving distinct clues!
    expect(areLabelsNearDuplicate('Thirteen counted steps', 'Thirteenth Stair Count')).toBe(true);
    expect(areLabelsNearDuplicate('Thirteen Steps', 'Thirteenth Riser')).toBe(true);
    expect(areLabelsNearDuplicate('Cold Wax Seal', 'Silver Ledger Ink')).toBe(false);
    expect(areLabelsNearDuplicate('Sheet Nineteen', 'Razor-Cut Spine')).toBe(false);

    // selectBoardPairs refuses near-duplicate authored relations AND refuses pairing near-duplicate fragments!
    const dupMap = {
      fragments: [
        { id: 'f1', label: 'Thirteen counted steps', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B', detail: 'Counted going down.' },
        { id: 'f2', label: 'Thirteenth Stair Count', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B', detail: 'Notched on the rail.' },
        { id: 'f3', label: 'Cold Brass Latch', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B', detail: 'Freezes to the touch.' },
        { id: 'f4', label: 'Wet Harbor Fog', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001B', detail: 'Seeps through brick.' },
      ],
      relations: [
        { id: 'r_dup', a: 'f1', b: 'f2', caseNumber: '001B', revelation: 'Self-echo should be rejected.' },
      ],
      connections: [],
    };
    const picked = selectBoardPairs(dupMap, { targetPairs: 3, mode: 'story', caseNumber: '001B', seed: 'w15_dup' });
    picked.forEach((pair) => {
      expect(areLabelsNearDuplicate(pair.aLabel, pair.bLabel)).toBe(false);
    });

    // 2. CROSSING NIGHT produces deep interleaved BRIDGE crossing shortcuts (>= 4 tiles saved!) across seeds!
    const dates = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'];
    const crossingDate = dates.find((d) => getDailyDriftModifier(d).id === 'crossing_night');
    expect(crossingDate).toBeTruthy();
    const map = makeRichMap();
    let crossingHits = 0;
    for (let s = 0; s < 10; s += 1) {
      const p = buildUnderMapPuzzle({ map, mode: 'daily', caseNumber: crossingDate, difficulty: 'standard', seedSalt: s });
      expect(p.dailyModifier).toBe('crossing_night');
      expect(p.tools.bridge).toBeGreaterThanOrEqual(2);
      if (p.hasCrossingOpportunity) crossingHits += 1;
    }
    expect(crossingHits).toBeGreaterThanOrEqual(8);

    // 3. Post-PURGE Step-1 Landmark Claim Clarity (`step1ClaimsLandmark: true` & `endsOnLandmarkClaim: true`)
    const pCells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    pCells[0][0] = CELL.BREACH;
    pCells[0][1] = CELL.CRIMSON;
    pCells[0][2] = CELL.CRIMSON; // Claimed landmark at (0,2), directly adjacent to Crimson at (0,1)!
    const claimedState = {
      seed: 'w15_post_purge_step1',
      mode: 'story',
      difficulty: 'standard',
      size: 5,
      surgeSteps: 2,
      cells: pCells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 2 }, b: { r: 2, c: 2 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 4, c: 0 }, b: { r: 4, c: 4 }, aLabel: 'Dock', bLabel: 'Pier', solutionRoute: [] },
      ],
      breaches: [{ r: 0, c: 0 }],
      lockedPaths: {},
      claimedByRival: { p1: true },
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
      freezeCooldownLocks: 0,
      usedPurgeStunThisTurn: false,
      purgeStunCooldownLocks: 0,
      purgeStunCooldownLock: 0,
      turnsTaken: 1,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };
    const rescued = applyToolAt(activateTool(claimedState, 'purge'), 0, 2);
    expect(rescued.telegraph.steps).toHaveLength(1);
    expect(rescued.telegraph.steps[0].willClaimPairId).toBe('p1');
    expect(rescued.telegraph.step1ClaimsLandmark).toBe(true);
    expect(rescued.telegraph.breachTelegraphs[0].endsOnLandmarkClaim).toBe(true);
  });

  test('WAVE 16 BREACH-DELAYED + FREEZE CHAIN BYPASS CLOSED (R3 S30-S31) & ORDERED 2-STEP claimedSteps/surgeCells METADATA', () => {
    const map = makeRichMap();
    const traceRoute = (state, route) => {
      let s = startDraftAt(state, route[0].r, route[0].c);
      for (let i = 1; i < route.length; i += 1) {
        s = extendDraftTo(s, route[i].r, route[i].c);
      }
      return s;
    };

    // 1. Both `storyEdge: 'observant'` AND `storyPrep: 'breach_delayed'` set freezeCooldownLocks = 1
    //    after Lock #1 consumes the 1-lock start delay — closing the Breach Delayed -> FREEZE chain bypass!
    for (const opts of [
      { storyEdge: 'observant' },
      { storyPrep: 'breach_delayed' },
    ]) {
      const init = buildUnderMapPuzzle({
        map,
        chapter: 1,
        caseNumber: '001B',
        mode: 'story',
        seedSalt: 0,
        ...opts,
      });
      expect(init.rivalFrozenTurns).toBe(1);
      expect(init.freezeCooldownLocks).toBe(0);
      expect(init.tools.freeze).toBeGreaterThanOrEqual(1);

      // Lock #1 (Pair A) consumes Breach Delay -> freezeCooldownLocks becomes 1 on Lock #2!
      const afterLock1 = traceRoute(init, init.pairs[0].solutionRoute);
      expect(afterLock1.rivalFrozenTurns).toBe(0);
      expect(afterLock1.freezeCooldownLocks).toBe(1);
      expect(afterLock1.lastEvent?.claimedSteps).toEqual([]);

      // Attempting FREEZE immediately on Lock #2 MUST be blocked!
      const freezeAttempt = activateTool(afterLock1, 'freeze');
      expect(freezeAttempt.rivalFrozenTurns).toBe(0);
      expect(freezeAttempt.tools.freeze).toBe(afterLock1.tools.freeze);
      expect(freezeAttempt.lastEvent?.type).toBe('tool_cooldown');

      // Preserves freezeCooldownLocks === 1 across serialization/reload!
      const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(afterLock1)));
      expect(restored.freezeCooldownLocks).toBe(1);

      // UNDO back to Turn 0 cleanly restores rivalFrozenTurns: 1 & freezeCooldownLocks: 0!
      const undone = undoLastMove(restored);
      expect(undone.rivalFrozenTurns).toBe(1);
      expect(undone.freezeCooldownLocks).toBe(0);

      // Lock #2 (Pair C) executes Crimson Drift surge & clears freezeCooldownLocks 1 -> 0!
      const afterLock2 = traceRoute(restored, restored.pairs[2].solutionRoute);
      expect(afterLock2.freezeCooldownLocks).toBe(0);
    }

    // 2. Normal 2-step Crimson Drift surge (Tier 3, 2/lock) exposes strictly ordered `claimedSteps` & `surgeCells`
    //    on BOTH `lastEvent` AND top-level `crimsonSurge` for sequential 0ms -> 220ms board animation!
    const normalInit = buildUnderMapPuzzle({
      map,
      chapter: 2,
      caseNumber: '002A',
      mode: 'story',
      seedSalt: 0,
    });
    const afterSurge = traceRoute(normalInit, normalInit.pairs[0].solutionRoute);
    expect(afterSurge.crimsonSurge).toBeTruthy();
    expect(afterSurge.crimsonSurge.claimedSteps.length).toBeGreaterThanOrEqual(1);
    expect(afterSurge.crimsonSurge.claimedSteps[0].step).toBe(1);
    if (afterSurge.crimsonSurge.claimedSteps.length >= 2) {
      expect(afterSurge.crimsonSurge.claimedSteps[1].step).toBe(2);
    }
    expect(afterSurge.lastEvent?.claimedSteps).toEqual(afterSurge.crimsonSurge.claimedSteps);
    expect(afterSurge.lastEvent?.surgeCells).toEqual(afterSurge.crimsonSurge.surgeCells);
  });

  test('WAVE 17 DETERMINER-SAFE toNaturalClauseLabel (R3 S90), EXACT detectDeadlock ANCHORS (R2 S86) & MULTI-PAIR findContainedCleanupPaths (R1)', () => {
    // 1. toNaturalClauseLabel NEVER prepends "the " before determiners, numerals, or possessives!
    expect(toNaturalClauseLabel('Another bar on the block')).toBe('another bar on the block');
    expect(toNaturalClauseLabel("Tully's unremembered visitor")).toBe("Tully's unremembered visitor");
    expect(toNaturalClauseLabel('Thirteen counted steps')).toBe('thirteen counted steps');
    expect(toNaturalClauseLabel('His torn ticket')).toBe('his torn ticket');
    expect(toNaturalClauseLabel('First annex ledger')).toBe('first annex ledger');
    expect(toNaturalClauseLabel('Cold Wax Seal')).toBe('the cold wax seal');

    // 2. detectDeadlock / getDeadlockDetails identifies exact trapped pair glyph & boxed-in corner anchor!
    expect(getDeadlockDetails).toBe(detectDeadlock);
    const dlCells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    dlCells[0][0] = CELL.BREACH;
    dlCells[4][5] = CELL.BLOCKED; // Boxes in corner landmark (5,5)
    dlCells[5][4] = CELL.BLOCKED;
    const dlState = {
      size: 6,
      cells: dlCells,
      pairs: [
        { pairId: 'pair_d', glyph: 'D', a: { r: 2, c: 5 }, b: { r: 5, c: 5 }, aLabel: 'Seal', bLabel: 'Corner', solutionRoute: [] },
      ],
      breaches: [{ r: 0, c: 0 }],
      lockedPaths: {},
      claimedByRival: {},
      bridges: {},
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      canUndo: true,
      status: 'playing',
    };
    const dl = getDeadlockDetails(dlState);
    expect(dl.deadlocked).toBe(true);
    expect(dl.blockedPairIds).toEqual(['pair_d']);
    expect(dl.blockedPairGlyphs).toEqual(['D']);
    expect(dl.blockedAnchorCells).toEqual([
      { r: 5, c: 5, key: '5,5', pairId: 'pair_d', glyph: 'D' },
    ]);

    // 3. findContainedCleanupPaths handles 2 remaining unresolved pairs on a contained 6x6 board!
    const cleanCells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    cleanCells[0][0] = CELL.BREACH;
    cleanCells[0][1] = CELL.BLOCKED; // Walled-off breach -> telegraph.contained === true!
    cleanCells[1][0] = CELL.BLOCKED;
    const cleanState = {
      seed: 'w17_2pair_cleanup',
      mode: 'story',
      difficulty: 'standard',
      size: 6,
      surgeSteps: 2,
      parMoves: 3,
      parTools: 2,
      cells: cleanCells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 2, c: 0 }, b: { r: 2, c: 5 }, aLabel: 'A1', bLabel: 'A2', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 3, c: 0 }, b: { r: 3, c: 5 }, aLabel: 'B1', bLabel: 'B2', solutionRoute: [] },
        { pairId: 'p3', glyph: 'C', a: { r: 5, c: 0 }, b: { r: 5, c: 5 }, aLabel: 'C1', bLabel: 'C2', solutionRoute: [] },
      ],
      breaches: [{ r: 0, c: 0 }],
      lockedPaths: {
        p1: [{ r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 }, { r: 2, c: 5 }],
      },
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      freezeCooldownLocks: 0,
      usedPurgeStunThisTurn: false,
      purgeStunCooldownLocks: 0,
      purgeStunCooldownLock: 0,
      turnsTaken: 1,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };
    const cleanup2 = findContainedCleanupPaths(cleanState);
    expect(cleanup2).toHaveLength(2);
    expect(cleanup2.map((c) => c.pairId).sort()).toEqual(['p2', 'p3']);
    // Tracing both returned cleanup paths completes the board cleanly into Gold Mastery!
    let sim = cleanState;
    for (const item of cleanup2) {
      sim = startDraftAt(sim, item.path[0].r, item.path[0].c);
      for (let i = 1; i < item.path.length; i += 1) {
        sim = extendDraftTo(sim, item.path[i].r, item.path[i].c);
      }
    }
    expect(sim.status).toBe('mastery');
    expect(sim.goldMastery).toBe(true);
  });

  test('WAVE 17 OVEREXTENDED-LINE RISK (OVEREXTENDED_PATH_LEN = 9 ON 6x6/7x7, R1 depth) & REVELATION STABILITY (R1 S66)', () => {
    expect(OVEREXTENDED_PATH_LEN).toBe(9);

    // 1. On 6x6 with active breach at (5,5), dragging an 8-tile route is NORMAL (2 surge steps),
    //    whereas dragging a 9-tile snake triggers overextendedDraft: true + 3rd amber surge arrow + 3-tile surge on lock!
    const cells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    cells[5][5] = CELL.BREACH;
    const base6 = {
      seed: 'w17_overextended_6x6',
      mode: 'daily',
      difficulty: 'standard',
      size: 6,
      surgeSteps: 2,
      parMoves: 2,
      parTools: 2,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 0 }, b: { r: 2, c: 2 }, aLabel: 'A1', bLabel: 'A2', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 5, c: 0 }, b: { r: 4, c: 0 }, aLabel: 'B1', bLabel: 'B2', solutionRoute: [] },
      ],
      breaches: [{ r: 5, c: 5 }],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      bridges: {},
      claimedRelays: {},
      draft: null,
      activeTool: null,
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
      rivalFrozenTurns: 0,
      usedFreezeThisTurn: false,
      freezeCooldownLocks: 0,
      usedPurgeStunThisTurn: false,
      purgeStunCooldownLocks: 0,
      purgeStunCooldownLock: 0,
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    // 5-tile normal path -> overextendedDraft === false, 2 surge steps
    const shortPath = [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 1, c: 2 }, { r: 2, c: 2 }];
    const shortPrev = computeDraftPreviewTelegraph({ ...base6, draft: { pairId: 'p1', path: shortPath } });
    expect(shortPrev.overextendedDraft).toBe(false);
    expect(shortPrev.overextendedBonusSteps).toBe(0);
    expect(shortPrev.steps).toHaveLength(2);

    // 9-tile overextended snake -> overextendedDraft === true, 3 surge steps LIVE in preview AND on lock!
    const snake9 = [
      { r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 0, c: 3 },
      { r: 1, c: 3 }, { r: 2, c: 3 }, { r: 3, c: 3 }, { r: 3, c: 2 }, { r: 2, c: 2 },
    ];
    expect(snake9).toHaveLength(9);
    const overPrev = computeDraftPreviewTelegraph({ ...base6, draft: { pairId: 'p1', path: snake9 } });
    expect(overPrev.overextendedDraft).toBe(true);
    expect(overPrev.overextendedBonusSteps).toBe(1);
    expect(overPrev.steps).toHaveLength(3);

    let afterSnake = startDraftAt(base6, snake9[0].r, snake9[0].c);
    for (let i = 1; i < snake9.length; i += 1) {
      afterSnake = extendDraftTo(afterSnake, snake9[i].r, snake9[i].c);
    }
    expect(afterSnake.crimsonSurge?.overextendedSurge).toBe(true);
    expect(afterSnake.crimsonSurge?.extraSurgeSteps).toBe(1);
    expect(afterSnake.crimsonSurge?.claimedSteps).toHaveLength(3);
    expect(afterSnake.surgeSteps).toBe(2); // Permanent board surgeSteps untouched!

    // 2. Story Pair Revelation Stability: pairId <-> (aId, bId, revelation) stays 100% locked across build, reload & pinnedPairs RETRY!
    const map = makeRichMap();
    const p6 = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', seedSalt: 0 });
    const snapshotMap = new Map(p6.pairs.map((p) => [p.pairId, { aId: p.aId, bId: p.bId, aLabel: p.aLabel, bLabel: p.bLabel, revelation: p.revelation }]));
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(p6)));
    restored.pairs.forEach((p) => {
      expect({ aId: p.aId, bId: p.bId, aLabel: p.aLabel, bLabel: p.bLabel, revelation: p.revelation }).toEqual(snapshotMap.get(p.pairId));
    });
    const retried = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', seedSalt: 1, pinnedPairs: p6.pairs });
    retried.pairs.forEach((p, idx) => {
      expect(p.glyph).toBe(PAIR_PALETTE[idx].glyph);
      expect({ aId: p.aId, bId: p.bId, aLabel: p.aLabel, bLabel: p.bLabel, revelation: p.revelation }).toEqual(snapshotMap.get(p.pairId));
    });
  });

  test('WAVE 18 TRUTHFUL DEADLOCK RESCUE SIMULATION (usableRescueTools) & SMART BRIDGE TARGET CLASSIFICATION (getBridgeCandidateClasses)', () => {
    // 1. Deadlock with a useless CLEAR charge (barricade elsewhere, pair boxed in by crimson/breaches!) -> usableRescueTools: []!
    const makeGrid = (n = 6) => Array.from({ length: n }, () => Array.from({ length: n }, () => CELL.OPEN));
    const uselessClearCells = makeGrid(6);
    uselessClearCells[0][0] = CELL.BLOCKED; // Unrelated barricade far from Pair D
    uselessClearCells[4][5] = CELL.BREACH;  // Permanent breaches boxing in corner (5,5)
    uselessClearCells[5][4] = CELL.BREACH;
    const trulyDeadlocked = {
      size: 6,
      cells: uselessClearCells,
      pairs: [
        { pairId: 'pair_d', glyph: 'D', a: { r: 2, c: 5 }, b: { r: 5, c: 5 }, aLabel: 'Dock', bLabel: 'Corner', solutionRoute: [] },
      ],
      breaches: [{ r: 4, c: 5 }, { r: 5, c: 4 }],
      lockedPaths: {},
      claimedByRival: {},
      bridges: {},
      tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 },
      canUndo: true,
      status: 'playing',
    };
    const cellsBefore = JSON.stringify(trulyDeadlocked.cells);
    const dlTrue = getDeadlockDetails(trulyDeadlocked);
    expect(dlTrue.deadlocked).toBe(true);
    expect(dlTrue.blockedPairGlyphs).toEqual(['D']);
    expect(dlTrue.usableRescueTools).toEqual([]);
    expect(dlTrue.hint).toMatch(/No tool can break through/i);
    expect(JSON.stringify(trulyDeadlocked.cells)).toBe(cellsBefore); // Zero state mutation!

    // 2. Cut-off pair behind barricade with CLEAR: 1 + BRIDGE: 1 -> usableRescueTools includes ONLY ['clear']!
    const barCells = makeGrid(6);
    barCells[0][0] = CELL.BREACH;
    barCells[4][5] = CELL.BLOCKED;
    barCells[5][4] = CELL.BLOCKED;
    const clearRescuable = {
      size: 6,
      cells: barCells,
      pairs: [
        { pairId: 'pair_d', glyph: 'D', a: { r: 2, c: 5 }, b: { r: 5, c: 5 }, aLabel: 'Dock', bLabel: 'Corner', solutionRoute: [] },
      ],
      breaches: [{ r: 0, c: 0 }],
      lockedPaths: {},
      claimedByRival: {},
      bridges: {},
      tools: { bridge: 1, clear: 1, freeze: 0, purge: 1 },
      canUndo: true,
      status: 'playing',
    };
    const dlClear = getDeadlockDetails(clearRescuable);
    expect(dlClear.deadlocked).toBe(false);
    expect(dlClear.usableRescueTools).toEqual(['clear']);

    // 3. Cut-off pair across straight locked line with BRIDGE: 1 + CLEAR: 1 -> usableRescueTools includes ONLY ['bridge']!
    const bridgeCells = makeGrid(5);
    bridgeCells[0][0] = CELL.BLOCKED;
    const bridgeState = {
      size: 5,
      cells: bridgeCells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 2, c: 0 }, b: { r: 2, c: 4 } },
        { pairId: 'p2', glyph: 'B', a: { r: 0, c: 2 }, b: { r: 4, c: 2 } },
      ],
      lockedPaths: {
        p1: [{ r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 }],
      },
      claimedByRival: {},
      bridges: {},
      tools: { bridge: 1, clear: 1, freeze: 0, purge: 0 },
      canUndo: true,
      status: 'playing',
    };
    const dlBridge = getDeadlockDetails(bridgeState);
    expect(dlBridge.deadlocked).toBe(false);
    expect(dlBridge.usableRescueTools).toEqual(['bridge']);

    // 4. Cut-off pair behind Crimson Ink with PURGE: 1 -> usableRescueTools includes ONLY ['purge']!
    const purgeCells = makeGrid(5);
    purgeCells[3][4] = CELL.CRIMSON;
    purgeCells[4][3] = CELL.CRIMSON;
    const purgeState = {
      size: 5,
      cells: purgeCells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 1, c: 4 }, b: { r: 4, c: 4 } },
      ],
      lockedPaths: {},
      claimedByRival: {},
      bridges: {},
      tools: { bridge: 1, clear: 0, freeze: 0, purge: 1 },
      canUndo: true,
      status: 'playing',
    };
    expect(getDeadlockDetails(purgeState).usableRescueTools).toEqual(['purge']);

    // 5. getBridgeCandidateClasses(state): classifies straight locked interior cells into crossingTargets,
    //    valid open street cells with (N&S or E&W) passable neighbors into openTargets, and EXCLUDES dead-end corners!
    const bClasses = getBridgeCandidateClasses(bridgeState);
    expect(bClasses.crossingTargets).toEqual(['2,1', '2,2', '2,3']);
    // Dead-end board corners (0,0 [blocked], 0,4, 4,0, 4,4) MUST NOT appear in openTargets or crossingTargets!
    ['0,0', '0,4', '4,0', '4,4'].forEach((cornerKey) => {
      expect(bClasses.crossingTargets).not.toContain(cornerKey);
      expect(bClasses.openTargets).not.toContain(cornerKey);
    });
    // Interior open street cell (1,2) with passable N/S & E/W neighbors IS in openTargets!
    expect(bClasses.openTargets).toContain('1,2');
    // Anchors (2,0), (2,4), (0,2), (4,2) are NEVER bridge targets!
    ['2,0', '2,4', '0,2', '4,2'].forEach((ak) => {
      expect(bClasses.crossingTargets).not.toContain(ak);
      expect(bClasses.openTargets).not.toContain(ak);
    });
  });

  test('WAVE 18 CHAPTER-BESPOKE FIELD INTERCEPT GENERATOR (buildFieldInterceptPuzzle) & CAPPED CHOICE OVERFLOW (resolveChoiceToolReward)', () => {
    // 1. buildFieldInterceptPuzzle uses real chapter clues (NEVER Cold Wax / Silver Ink!),
    //    distinct geometry from 001A's SealMicroMap, deterministic per chapter.id, and 100% solvable!
    const sampleChapter = {
      id: 'case_001_b',
      title: 'Sheet Nineteen',
      clues: [
        { label: 'Cold Wax Seal' },     // Must be filtered out!
        { label: 'Silver Ledger Ink' }, // Must be filtered out!
        { label: 'Razor-Cut Spine' },
        { label: 'Dry Interior Threshold' },
      ],
    };
    const intercept1 = buildFieldInterceptPuzzle(sampleChapter);
    const intercept2 = buildFieldInterceptPuzzle(sampleChapter);
    expect(intercept1).toEqual(intercept2); // Pure deterministic!
    expect(intercept1.gridSize).toBe(3);
    expect(intercept1.rewardType).toBe('relay');
    expect(intercept1.rewardLabel).toBe('+1 SIGNAL RELAY');
    expect(intercept1.anchors.start.glyph).toBe('A');
    expect(intercept1.anchors.end.glyph).toBe('A');
    expect(intercept1.anchors.start.label).toBe('Razor-Cut Spine');
    expect(intercept1.anchors.end.label).toBe('Dry Interior Threshold');
    expect(intercept1.title).not.toContain('—');
    expect(intercept1.subtitle).not.toContain('—');

    // Verify ALL chapter IDs across multiple variants produce distinct geometries from 001A
    // (`start=(0,1), end=(2,2), breach=(2,0)`) AND mathematically wall off threatCells[0]!
    const seenBreaches = new Set();
    for (let i = 0; i < 16; i += 1) {
      const p = buildFieldInterceptPuzzle({
        id: `case_00${i + 2}_b`,
        title: `Issue ${i + 2}`,
        clues: ['Brass Hatch Key', 'Flooded Stone Stair'],
      });
      seenBreaches.add(cellKey(p.breach.r, p.breach.c));
      expect(p.anchors.start.label).not.toMatch(/cold wax|silver ink/i);
      expect(p.anchors.end.label).not.toMatch(/cold wax|silver ink/i);
      // Distinct from 001A's tutorial geometry!
      const is001ATutorial = (
        p.breach.r === 2 && p.breach.c === 0
        && p.anchors.start.r === 0 && p.anchors.start.c === 1
        && p.anchors.end.r === 2 && p.anchors.end.c === 2
      );
      expect(is001ATutorial).toBe(false);

      // Solution path connects start -> end orthogonally, avoids barricades & breach, and steps on threatCells[0]!
      const barSet = new Set(p.barricades.map((b) => cellKey(b.r, b.c)));
      const breachKey = cellKey(p.breach.r, p.breach.c);
      const t0Key = cellKey(p.threatCells[0].r, p.threatCells[0].c);
      expect(p.solutionPath[0]).toEqual({ r: p.anchors.start.r, c: p.anchors.start.c });
      expect(p.solutionPath[p.solutionPath.length - 1]).toEqual({ r: p.anchors.end.r, c: p.anchors.end.c });
      const pathKeys = new Set();
      p.solutionPath.forEach((pt, idx) => {
        const k = cellKey(pt.r, pt.c);
        expect(barSet.has(k)).toBe(false);
        expect(k).not.toBe(breachKey);
        pathKeys.add(k);
        if (idx > 0) {
          const prev = p.solutionPath[idx - 1];
          expect(Math.abs(pt.r - prev.r) + Math.abs(pt.c - prev.c)).toBe(1);
        }
      });
      expect(pathKeys.has(t0Key)).toBe(true);
    }
    expect(seenBreaches.size).toBeGreaterThanOrEqual(2);

    // 2. resolveChoiceToolReward(tools, toolKey, cap = 3): normal, lowest-tool overflow, and 4-capped Relay conversion!
    expect(resolveChoiceToolReward({ bridge: 1, clear: 1, freeze: 1, purge: 1 }, 'bridge', 3)).toEqual({
      appliedTool: 'bridge',
      overflowed: false,
      bonusRelay: false,
      previewLabel: '+1 BRIDGE',
    });
    expect(resolveChoiceToolReward({ bridge: 3, clear: 2, freeze: 1, purge: 2 }, 'bridge', 3)).toEqual({
      appliedTool: 'freeze',
      overflowed: true,
      bonusRelay: false,
      previewLabel: '3/3 FULL → +1 FREEZE',
    });
    expect(resolveChoiceToolReward({ bridge: 3, clear: 3, freeze: 3, purge: 3 }, 'bridge', 3)).toEqual({
      appliedTool: null,
      overflowed: true,
      bonusRelay: true,
      previewLabel: '3/3 FULL → +1 RELAY',
    });
  });

  test('WAVE 20 4-TIER PROGRESSIVE LEARNING RAMP (resolveUnderMapTier, buildUnderMapPuzzle, buildDailyUnderMapPuzzle & RELOAD PERSISTENCE)', () => {
    const map = makeRichMap();

    // 1. resolveUnderMapTier deterministically maps all 4 progressive tiers!
    expect(resolveUnderMapTier({ chapterId: 'case_001_a', caseNumber: '001A', mode: 'story' })).toMatchObject({
      tier: 1,
      activeTools: [],
      spreadPerLock: 0,
      activeMechanics: { redInk: false, freeze: false, bridge: false, clear: false, purge: false, relays: false, dualBreach: false },
    });
    expect(resolveUnderMapTier({ chapterId: 'case_001_b', caseNumber: '001B', mode: 'story' })).toMatchObject({
      tier: 2,
      activeTools: ['freeze'],
      spreadPerLock: 1,
      activeMechanics: { redInk: true, freeze: true, bridge: false, clear: false, purge: false, relays: false, dualBreach: false },
    });
    expect(resolveUnderMapTier({ chapterId: 'case_002_a', caseNumber: '002A', chapter: 2, mode: 'story' })).toMatchObject({
      tier: 3,
      activeTools: ['freeze', 'bridge'],
      spreadPerLock: 2,
      activeMechanics: { redInk: true, freeze: true, bridge: true, clear: false, purge: false, relays: false, dualBreach: false },
    });
    expect(resolveUnderMapTier({ asPuzzle: true, difficulty: 'standard' })).toMatchObject({
      tier: 3,
      activeTools: ['freeze', 'bridge'],
      spreadPerLock: 2,
    });
    expect(resolveUnderMapTier({ asPuzzle: true, difficulty: 'hard' })).toMatchObject({
      tier: 4,
      activeTools: ['bridge', 'clear', 'freeze', 'purge'],
      spreadPerLock: 2,
      activeMechanics: { redInk: true, freeze: true, bridge: true, clear: true, purge: true, relays: true, dualBreach: true },
    });

    // 2. Tier 1 (`001A`): Pure connect-the-pipes (5x5, 3 pairs, 2 stone walls, 0 breaches, 0 relays, 0 tools),
    //    both seedSalt === 0 AND seedSalt > 0 retries stay 100% pure & planar disjoint solvable!
    for (let s = 0; s < 5; s += 1) {
      const t1 = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001A', mode: 'story', seedSalt: s });
      expect(t1.progressionTier).toBe(1);
      expect(t1.size).toBe(5);
      expect(t1.pairs).toHaveLength(3);
      expect(t1.breaches).toEqual([]);
      expect(t1.relays).toEqual([]);
      expect(t1.activeTools).toEqual([]);
      expect(t1.spreadPerLock).toBe(0);
      expect(t1.surgeSteps).toBe(0);
      expect(t1.tools).toEqual({ bridge: 0, clear: 0, freeze: 0, purge: 0 });
      expect(t1.telegraph.contained).toBe(false);
      // Reload preserves Tier 1 surgeSteps === 0 & progressionTier === 1!
      const restored1 = restorePuzzleState(JSON.stringify(serializePuzzleState(t1)));
      expect(restored1.progressionTier).toBe(1);
      expect(restored1.surgeSteps).toBe(0);
      expect(restored1.spreadPerLock).toBe(0);
      expect(restored1.activeTools).toEqual([]);
    }

    // 3. Tier 2 (`001B`): 1 single slow Crimson Breach (`spreadPerLock === 1`), 0 relays, FREEZE only (2 charges)!
    const t2 = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001B', mode: 'story', seedSalt: 0 });
    expect(t2.progressionTier).toBe(2);
    expect(t2.size).toBe(6);
    expect(t2.pairs).toHaveLength(4);
    expect(t2.breaches).toHaveLength(1);
    expect(t2.relays).toEqual([]);
    expect(t2.spreadPerLock).toBe(1);
    expect(t2.surgeSteps).toBe(1);
    expect(t2.activeTools).toEqual(['freeze']);
    expect(t2.tools).toEqual({ bridge: 0, clear: 0, freeze: 2, purge: 0 });
    expect(t2.telegraph.steps).toHaveLength(1);

    // 4. Tier 3 (`002A` Story & Daily Standard): adds BRIDGE (`['freeze', 'bridge']`), 1 breach, 0 relays!
    const t3Story = buildUnderMapPuzzle({ map, chapter: 2, caseNumber: '002A', mode: 'story', seedSalt: 0 });
    expect(t3Story.progressionTier).toBe(3);
    expect(t3Story.breaches).toHaveLength(1);
    expect(t3Story.relays).toEqual([]);
    expect(t3Story.activeTools).toEqual(['freeze', 'bridge']);
    expect(t3Story.tools).toEqual({ bridge: 2, clear: 0, freeze: 1, purge: 0 });

    const t3Daily = buildDailyUnderMapPuzzle({ map, caseNumber: '2026-12-27', difficulty: 'standard', seedSalt: 0 });
    expect(t3Daily.progressionTier).toBe(3);
    expect(t3Daily.breaches).toHaveLength(1);
    expect(t3Daily.relays).toEqual([]);
    expect(t3Daily.activeTools).toEqual(['freeze', 'bridge']);
    expect(t3Daily.tools.bridge).toBeGreaterThanOrEqual(2);
    expect(t3Daily.tools.freeze).toBeGreaterThanOrEqual(1);
    expect(t3Daily.tools.clear).toBe(0);
    expect(t3Daily.tools.purge).toBe(0);

    // 5. Tier 4 (Daily Hard 7x7): Full 4-tool dual-breach sandbox with relays enabled!
    const t4Daily = buildDailyUnderMapPuzzle({ map, caseNumber: '2026-12-27', difficulty: 'hard', seedSalt: 0 });
    expect(t4Daily.progressionTier).toBe(4);
    expect(t4Daily.size).toBe(7);
    expect(t4Daily.pairs).toHaveLength(5);
    expect(t4Daily.breaches).toHaveLength(2);
    expect(t4Daily.relays.length).toBeGreaterThanOrEqual(2);
    expect(t4Daily.spreadPerLock).toBe(2);
    expect(t4Daily.activeTools).toEqual(['bridge', 'clear', 'freeze', 'purge']);
  });

  test('WAVE 20 REALIZED-BRANCH CLUE PAIR ISOLATION & ANTI-REPETITION CLEANER (dedupeAdjacentRootWords)', () => {
    // 1. Anti-repetition cleaner eliminates possessive & adjacent root echoes!
    expect(dedupeAdjacentRootWords("Tully's unremembered visitor's visit")).toBe("Tully's unremembered visit");
    expect(dedupeAdjacentRootWords("the seal's seal")).toBe('the seal');
    expect(dedupeAdjacentRootWords("the door's door")).toBe('the door');
    expect(dedupeAdjacentRootWords("the letter's letter")).toBe('the letter');
    expect(toNaturalClauseLabel("visitor's visit")).toBe('the visit');
    expect(formatStoryPairRevelation("the seal's seal", "the door's door", 'w20_dedupe')).not.toMatch(/seal's seal|door's door/i);

    // 2. Realized-branch pair isolation: when Choice 1A realized clues are provided, unvisited
    //    sibling-branch clues (e.g. "Tully's unremembered visitor") MUST NEVER spawn on the Under-Map!
    const branchMap = {
      fragments: [
        { id: 'c1', label: 'Camera Plate Shadow', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001B' },
        { id: 'c2', label: 'Missing Page Nineteen', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B' },
        { id: 'c3', label: 'Archive Iron Gate', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B' },
        { id: 'c4', label: 'Sal Petrosian', kind: FRAGMENT_KIND.PERSON, caseNumber: '001B' },
        // Unvisited Choice 1B sibling branch clue + relation!
        { id: 'u1', label: "Tully's unremembered visitor", kind: FRAGMENT_KIND.PERSON, caseNumber: '001B' },
        { id: 'u2', label: 'Cellar Keg Chalk Mark', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B' },
      ],
      relations: [
        { id: 'r_unvisited', a: 'u1', b: 'u2', caseNumber: '001B', revelation: "Tully's unremembered visitor's visit marked the cellar." },
        { id: 'r_realized', a: 'c1', b: 'c2', caseNumber: '001B', revelation: 'The camera plate shadow aligns with missing page nineteen.' },
      ],
      connections: [],
      nodes: [],
    };

    const realized = ['Camera Plate Shadow', 'Missing Page Nineteen', 'Archive Iron Gate', 'Sal Petrosian'];
    const puz = buildUnderMapPuzzle({
      map: branchMap,
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      seedSalt: 0,
      pinnedLabels: realized,
    });
    const allLabels = puz.pairs.flatMap((p) => [p.aLabel, p.bLabel]);
    expect(allLabels).not.toContain("Tully's unremembered visitor");
    expect(allLabels).not.toContain('Cellar Keg Chalk Mark');
    expect(allLabels).toContain('Camera Plate Shadow');
    expect(allLabels).toContain('Missing Page Nineteen');
  });
});














