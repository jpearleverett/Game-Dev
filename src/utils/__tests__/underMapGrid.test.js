import {
  CELL,
  DRIFT_REVELATION_POOLS,
  DRIFT_REVELATION_TEMPLATES,
  MAX_UNDO_HISTORY,
  PAIR_PALETTE,
  STORY_TOOL_CLUE_CAP,
  STORY_TOOL_MAX_CAP,
  TOOL_META,
  activateTool,
  advanceRivalSurge,
  applyToolAt,
  buildUnderMapPuzzle,
  canEnterCell,
  cancelDraft,
  cellKey,
  computeRivalTelegraph,
  computeToolLoadout,
  detectDeadlock,
  extendDraftTo,
  formatDriftRevelation,
  getBankedToolForDailyBonus,
  getBoardSpec,
  getClueToolCounts,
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
import { FRAGMENT_KIND } from '../../data/underMap';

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
  test('scales grid size, 001A->001B escalation, 7x7 Hard Daily, palette, and pairIcon across acts and modes', () => {
    expect(PAIR_PALETTE).toHaveLength(5);
    expect(PAIR_PALETTE[4]).toMatchObject({
      id: 'emerald',
      glyph: 'E',
      color: '#34D399',
      icon: 'compass-outline',
    });

    // Story 001A: 5x5, ALWAYS 3 pairs, 1 breach, 1 Signal Relay, 2 barricades
    expect(getBoardSpec({ chapter: 1, caseNumber: '001A', mode: 'story', availableRelations: 0 })).toMatchObject({
      size: 5,
      targetPairs: 3,
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 2,
      actLabel: 'ISSUE 01·A · 5×5',
    });

    // Story 001B escalates to 6x6, 4 pairs, 1 breach, 1 relay, 4 barricades
    expect(getBoardSpec({ chapter: 1, caseNumber: '001B', mode: 'story' })).toMatchObject({
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 4,
      actLabel: 'ISSUE 01·B · 6×6',
    });
    expect(getBoardSpec({ chapter: 1, subchapter: 2, mode: 'story' })).toMatchObject({
      size: 6,
      targetPairs: 4,
      actLabel: 'ISSUE 01·B · 6×6',
    });

    expect(getBoardSpec({ chapter: 3, mode: 'story' })).toMatchObject({ size: 6, breachCount: 1, relayCount: 1 });
    expect(getBoardSpec({ chapter: 6, mode: 'story' })).toMatchObject({ size: 6, breachCount: 2, relayCount: 1 });
    expect(getBoardSpec({ chapter: 10, mode: 'story' })).toMatchObject({
      size: 7,
      targetPairs: 4,
      breachCount: 2,
      relayCount: 2,
    });
    expect(getBoardSpec({ chapter: 10, mode: 'story', availableRelations: 5 })).toMatchObject({
      size: 7,
      targetPairs: 5,
    });

    // Desk Daily: standard (6x6, 4 pairs) AND hard (7x7, 5 pairs, 2 breaches, 2 relays)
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

    // Desk Practice: standard (6x6, 4 pairs) & hard (7x7, 5 pairs, 2 breaches, 2 relays)
    expect(getBoardSpec({ chapter: 1, mode: 'practice', difficulty: 'standard' })).toMatchObject({
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 1,
      difficulty: 'standard',
      actLabel: 'PRACTICE GRID',
    });
    expect(getBoardSpec({ chapter: 1, mode: 'practice', difficulty: 'hard' })).toMatchObject({
      size: 7,
      targetPairs: 5,
      breachCount: 2,
      relayCount: 2,
      difficulty: 'hard',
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
    expect(hardDaily.pairs[4].glyph).toBe('E');
    expect(hardDaily.pairs[4].color).toBe('#34D399');
    expect(hardDaily.pairs[4].pairIcon).toBe('compass-outline');
    hardDaily.pairs.forEach((p, idx) => {
      expect(p.pairIcon).toBe(PAIR_PALETTE[idx % PAIR_PALETTE.length].icon);
    });
    expect(hardDaily.breaches).toHaveLength(2);
    expect(hardDaily.difficulty).toBe('hard');
    expect(hardDaily.parMoves).toBe(5);
  });

  test('computes single-source-of-truth 1:1 Story Clue Tool loadout capped at STORY_TOOL_CLUE_CAP (2) and STORY_TOOL_MAX_CAP (3)', () => {
    expect(STORY_TOOL_CLUE_CAP).toBe(2);
    expect(STORY_TOOL_MAX_CAP).toBe(3);

    // Rich map: 2 SYMBOL (f1,f6), 1 PLACE (f3), 1 PERSON (f4), 2 PHENOMENON (f2,f5)
    expect(getClueToolCounts(makeRichMap())).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 2 });
    // +1 dailyBonus -> +1 purge (reaches STORY_TOOL_MAX_CAP = 3)
    expect(computeToolLoadout(makeRichMap(), { dailyBonus: 1, mode: 'story' })).toEqual({
      bridge: 2,
      clear: 1,
      freeze: 1,
      purge: 3,
    });
    // +2 dailyBonus -> +1 purge, +1 bridge (both capped at 3)
    expect(computeToolLoadout(makeRichMap(), { dailyBonus: 2, mode: 'story' })).toEqual({
      bridge: 3,
      clear: 1,
      freeze: 1,
      purge: 3,
    });

    // 3 distinct clues of the SAME kind cap at STORY_TOOL_CLUE_CAP (2)
    const threeSymbols = computeToolLoadout(
      {
        fragments: [
          { id: 's1', label: 'Seal 1', kind: FRAGMENT_KIND.SYMBOL },
          { id: 's2', label: 'Seal 2', kind: FRAGMENT_KIND.SYMBOL },
          { id: 's3', label: 'Seal 3', kind: FRAGMENT_KIND.SYMBOL },
        ],
      },
      { mode: 'story' },
    );
    expect(threeSymbols).toEqual({ bridge: 2, clear: 0, freeze: 0, purge: 0 });

    // 0 clues pinned -> minimal 2-tool floor (bridge + purge)
    expect(computeToolLoadout({ fragments: [] }, { mode: 'story' })).toEqual({
      bridge: 1,
      clear: 0,
      freeze: 0,
      purge: 1,
    });

    // 1 clue pinned (PLACE) -> earned clear + 1 top-up = 2 total (NOT 3!)
    const onePlace = computeToolLoadout(
      { fragments: [{ id: 'p1', label: 'Pier', kind: FRAGMENT_KIND.PLACE }] },
      { mode: 'story' },
    );
    expect(onePlace).toEqual({ bridge: 0, clear: 1, freeze: 0, purge: 1 });

    // 2 distinct clue kinds pinned -> strictly those 2 (zero freebies)
    const twoKinds = computeToolLoadout(
      {
        fragments: [
          { id: 'p1', label: 'Pier', kind: FRAGMENT_KIND.PLACE },
          { id: 'p2', label: 'Margot', kind: FRAGMENT_KIND.PERSON },
        ],
      },
      { mode: 'story' },
    );
    expect(twoKinds).toEqual({ bridge: 0, clear: 1, freeze: 1, purge: 0 });

    // Daily & Practice always receive a fair standardized 1/1/1/1 kit
    expect(computeToolLoadout(makeRichMap(), { mode: 'daily' })).toEqual({
      bridge: 1,
      clear: 1,
      freeze: 1,
      purge: 1,
    });
    expect(computeToolLoadout(makeRichMap(), { mode: 'practice' })).toEqual({
      bridge: 1,
      clear: 1,
      freeze: 1,
      purge: 1,
    });
  });

  test('210-board stress test across 001A, 001B, Acts, Daily std/hard & Practice hard: 100% disjoint solvable, non-entombed, interior multi-exit breaches & dual-breach telegraphs', () => {
    const map = makeRichMap();
    const configs = [
      { chapter: 1, caseNumber: '001A', mode: 'story', difficulty: 'standard' },
      { chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'standard' },
      { chapter: 6, caseNumber: '006A', mode: 'story', difficulty: 'standard' },
      { chapter: 11, caseNumber: '011A', mode: 'story', difficulty: 'standard' },
      { chapter: 1, caseNumber: '2026-12-27', mode: 'daily', difficulty: 'standard' },
      { chapter: 1, caseNumber: '2026-12-27', mode: 'daily', difficulty: 'hard' },
      { chapter: 1, caseNumber: '001A', mode: 'practice', difficulty: 'hard' },
    ];

    let totalBoards = 0;
    let primaryInteriorCount = 0;
    let primaryCornerCount = 0;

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

        expect(state.pairs).toHaveLength(spec.targetPairs);
        expect(state.breaches).toHaveLength(spec.breachCount);

        // Turn-0 non-entombment guarantee: overall telegraph MUST be live
        expect(state.telegraph.contained).toBe(false);
        expect(state.telegraph.steps.length).toBeGreaterThan(0);
        expect(state.telegraph.breachTelegraphs).toHaveLength(spec.breachCount);
        expect(state.telegraph.allSteps.length).toBeGreaterThan(0);

        // Every placed breach MUST telegraph live steps AND every interior breach keeps >= 3 open exits!
        const primaryBreach = state.breaches[0];
        const isPrimaryInterior = primaryBreach.r >= 1
          && primaryBreach.r <= state.size - 2
          && primaryBreach.c >= 1
          && primaryBreach.c <= state.size - 2;
        const isPrimaryCorner = (primaryBreach.r === 0 || primaryBreach.r === state.size - 1)
          && (primaryBreach.c === 0 || primaryBreach.c === state.size - 1);
        if (isPrimaryInterior) primaryInteriorCount += 1;
        if (isPrimaryCorner) primaryCornerCount += 1;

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

        // No duplicate landmark labels on the same board, every pair has cohesive pairIcon
        const labels = new Set();
        const occupied = new Set();
        state.pairs.forEach((pair) => {
          expect(pair.pairIcon).toBeTruthy();
          expect(labels.has(pair.aLabel)).toBe(false);
          expect(labels.has(pair.bLabel)).toBe(false);
          labels.add(pair.aLabel);
          labels.add(pair.bLabel);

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

        // Executing all carved routes with rivalFrozenTurns high yields Clean Mastery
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
      }
    });

    expect(totalBoards).toBe(210);
    // Primary breach should NEVER fall in a 2-exit corner across all 210 boards and overwhelmingly spawn interior!
    expect(primaryCornerCount).toBe(0);
    expect(primaryInteriorCount).toBeGreaterThanOrEqual(205);
  });

  test('drag/tap routing supports smooth backtracking, auto-locks on partner, and triggers rival surge', () => {
    const state = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    const firstPair = state.pairs[0];
    const route = firstPair.solutionRoute;

    let s = startDraftAt(state, route[0].r, route[0].c);
    expect(s.draft.path).toHaveLength(1);

    s = extendDraftTo(s, route[1].r, route[1].c);
    s = extendDraftTo(s, route[2].r, route[2].c);
    expect(s.draft.path).toHaveLength(3);

    // Backtrack to index 1 cleanly
    s = extendDraftTo(s, route[1].r, route[1].c);
    expect(s.draft.path).toHaveLength(2);

    // Cancel and tap-to-step all the way to partner
    s = cancelDraft(s);
    expect(s.draft).toBeNull();

    for (let i = 0; i < route.length; i += 1) {
      s = handleCellTap(s, route[i].r, route[i].c);
    }

    expect(s.lockedPaths[firstPair.pairId]).toHaveLength(route.length);
    expect(s.turnsTaken).toBe(1);
    expect(s.draft).toBeNull();
  });

  test('dual-breach telegraphs, per-breach 2-lock PURGE stun, global 1-lock FREEZE, and PURGE landmark rescue', () => {
    expect(TOOL_META.purge.shortDesc).toBe(
      'Erase crimson ink, rescue a claimed landmark, or stun 1 breach for 2 locks.',
    );

    // Deterministic 6x6 dual-breach grid:
    // Breach 1 at (1,1), Breach 2 at (4,4)
    // p1: (0,4)-(0,5), p2: (5,0)-(5,2), p3: (1,3)-(3,3)
    const cells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    cells[1][1] = CELL.BREACH;
    cells[4][4] = CELL.BREACH;

    let state = {
      seed: 'dual_breach_test',
      mode: 'daily',
      difficulty: 'hard',
      size: 6,
      actLabel: 'DAILY DRIFT · 7×7 HARD',
      surgeSteps: 2,
      parMoves: 3,
      zeroToolBonus: false,
      priorDailyBonus: 0,
      bankedToolId: null,
      bankedToolLabel: null,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 4 }, b: { r: 0, c: 5 }, aLabel: 'North Bell', bLabel: 'South Bell', solutionRoute: [] },
        { pairId: 'p2', glyph: 'B', a: { r: 5, c: 0 }, b: { r: 5, c: 2 }, aLabel: 'West Pier', bLabel: 'East Pier', solutionRoute: [] },
        { pairId: 'p3', glyph: 'C', a: { r: 1, c: 3 }, b: { r: 3, c: 3 }, aLabel: 'Seal', bLabel: 'Ink', solutionRoute: [] },
      ],
      breaches: [{ r: 1, c: 1 }, { r: 4, c: 4 }],
      bridges: {},
      claimedRelays: {},
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      draft: null,
      activeTool: null,
      tools: { bridge: 1, clear: 1, freeze: 2, purge: 3 },
      rivalFrozenTurns: 0,
      turnsTaken: 0,
      toolsUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    // 1. Both breaches telegraph simultaneously in breachTelegraphs AND allSteps
    const tg0 = computeRivalTelegraph(state);
    expect(tg0.breachTelegraphs).toHaveLength(2);
    expect(tg0.breachTelegraphs[0].steps.length).toBeGreaterThan(0);
    expect(tg0.breachTelegraphs[1].steps.length).toBeGreaterThan(0);
    expect(tg0.allSteps.length).toBeGreaterThanOrEqual(3);

    // 2. PURGE on Breach 1 (1,1) stuns ONLY Breach 1 for 2 locks (does NOT set rivalFrozenTurns!)
    const purgeTargets0 = getValidToolTargets(state, 'purge');
    expect(purgeTargets0.has('1,1')).toBe(true);
    expect(purgeTargets0.has('4,4')).toBe(true);
    state = activateTool(state, 'purge');
    state = applyToolAt(state, 1, 1);
    expect(state.stunnedBreaches['1,1']).toBe(2);
    expect(state.rivalFrozenTurns).toBe(0); // Distinct from global FREEZE!

    // Already-stunned breach (1,1) cannot be re-stunned while stunned
    const purgeTargetsAfterStun = getValidToolTargets(state, 'purge');
    expect(purgeTargetsAfterStun.has('1,1')).toBe(false);
    expect(purgeTargetsAfterStun.has('4,4')).toBe(true);

    // Telegraph shows Breach 1 stunned (2 turns, 0 steps) while Breach 2 remains active!
    expect(state.telegraph.breachTelegraphs[0]).toMatchObject({ breachKey: '1,1', stunned: true, stunnedTurns: 2, steps: [] });
    expect(state.telegraph.breachTelegraphs[1].stunned).toBe(false);
    expect(state.telegraph.breachTelegraphs[1].steps.length).toBeGreaterThan(0);
    expect(state.telegraph.contained).toBe(false);

    // 3. Advance 1 rival surge: Breach 1 stays quiet and ticks 2 -> 1; Breach 2 advances 2 tiles!
    const afterSurge1 = advanceRivalSurge(state);
    expect(afterSurge1.stunnedBreaches['1,1']).toBe(1);
    // Breach 1's adjacent cells stay OPEN while Breach 2 spread CRIMSON
    expect(afterSurge1.cells[1][2]).toBe(CELL.OPEN);
    // Breach 2 at (4,4) was distance 2 from p3's anchor (3,3) -> claims p3!
    expect(afterSurge1.claimedByRival.p3).toBe(true);
    expect(afterSurge1.cells[3][3]).toBe(CELL.CRIMSON);

    // 4. PURGE rescues rival-claimed landmark p3 (tapping either endpoint works!)
    const rescueTargets = getValidToolTargets(afterSurge1, 'purge');
    expect(rescueTargets.has('3,3')).toBe(true);
    expect(rescueTargets.has('1,3')).toBe(true);
    let rescued = activateTool(afterSurge1, 'purge');
    rescued = applyToolAt(rescued, 3, 3);
    expect(rescued.claimedByRival.p3).toBeUndefined();
    expect(rescued.cells[3][3]).toBe(CELL.OPEN);
    expect(rescued.cells[1][3]).toBe(CELL.OPEN);
    expect(rescued.lastEvent).toMatchObject({
      type: 'rescue',
      pairId: 'p3',
      message: 'Landmark rescued! Pair C is open again.',
    });
    expect(isPairReachable(rescued, rescued.pairs[2])).toBe(true);

    // 5. Advance 2nd rival surge: Breach 1 STILL stays quiet on its 2nd stunned lock (ticks 1 -> deleted!)
    const afterSurge2 = advanceRivalSurge(rescued);
    expect(afterSurge2.stunnedBreaches['1,1']).toBeUndefined();
    expect(afterSurge2.cells[1][2]).toBe(CELL.OPEN);
    // Now Breach 1 is awake again in telegraph for the next turn!
    const awakeB1 = afterSurge2.telegraph.breachTelegraphs.find((b) => b.breachKey === '1,1');
    expect(awakeB1.stunned).toBe(false);
    expect(awakeB1.steps.length).toBeGreaterThan(0);

    // 6. FREEZE caps global rivalFrozenTurns at 1 and refuses stacking
    let frozen = activateTool(afterSurge2, 'freeze');
    expect(frozen.rivalFrozenTurns).toBe(1);
    expect(frozen.telegraph.frozen).toBe(true);
    const frozenAgain = activateTool(frozen, 'freeze');
    expect(frozenAgain.rivalFrozenTurns).toBe(1);
    expect(frozenAgain.tools.freeze).toBe(frozen.tools.freeze);
    expect(frozenAgain.lastEvent?.message).toBe('The Other Reader is already frozen this turn.');

    // 7. PURGE erases non-anchor crimson spread tile cleanly to CELL.OPEN
    let crimsonPos = null;
    for (let r = 0; r < frozen.size && !crimsonPos; r += 1) {
      for (let c = 0; c < frozen.size && !crimsonPos; c += 1) {
        if (frozen.cells[r][c] === CELL.CRIMSON) crimsonPos = { r, c };
      }
    }
    expect(crimsonPos).not.toBeNull();
    let purgedInk = activateTool(frozen, 'purge');
    purgedInk = applyToolAt(purgedInk, crimsonPos.r, crimsonPos.c);
    expect(purgedInk.cells[crimsonPos.r][crimsonPos.c]).toBe(CELL.OPEN);
  });

  test('1-step UNDO (undoLastMove) cleanly restores pair locks & tool executions and caps stack at MAX_UNDO_HISTORY (5)', () => {
    expect(MAX_UNDO_HISTORY).toBe(5);
    const initial = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      seedSalt: 1,
    });
    expect(initial.canUndo).toBe(false);
    expect(undoLastMove(initial)).toBe(initial);

    // 1. Freeze then undo -> restores freeze charge, toolsUsed, rivalFrozenTurns, telegraph
    let s = activateTool(initial, 'freeze');
    expect(s.canUndo).toBe(true);
    expect(s.rivalFrozenTurns).toBe(1);
    const undoneFreeze = undoLastMove(s);
    expect(undoneFreeze.canUndo).toBe(false);
    expect(undoneFreeze.rivalFrozenTurns).toBe(0);
    expect(undoneFreeze.tools.freeze).toBe(initial.tools.freeze);
    expect(undoneFreeze.toolsUsed).toBe(0);
    expect(undoneFreeze.lastEvent?.type).toBe('undo');

    // 2. Lock Pair 0 (causes rival surge), then UNDO -> restores cells, lockedPaths, claimedByRival, turnsTaken
    const p0 = initial.pairs[0];
    let afterLock = startDraftAt(initial, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      afterLock = extendDraftTo(afterLock, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    expect(afterLock.canUndo).toBe(true);
    expect(afterLock.turnsTaken).toBe(1);
    expect(afterLock.lockedPaths[p0.pairId]).toBeTruthy();

    const undoneLock = undoLastMove(afterLock);
    expect(undoneLock.canUndo).toBe(false);
    expect(undoneLock.turnsTaken).toBe(0);
    expect(undoneLock.lockedPaths).toEqual({});
    expect(undoneLock.claimedByRival).toEqual({});
    expect(undoneLock.cells).toEqual(initial.cells);
    expect(undoneLock.telegraph).toEqual(initial.telegraph);

    // 3. Undo stack is strictly capped at MAX_UNDO_HISTORY = 5
    let chain = { ...initial, tools: { bridge: 3, clear: 3, freeze: 3, purge: 3 } };
    const bridgeTargets = Array.from(getValidToolTargets(chain, 'bridge'));
    const clearTargets = Array.from(getValidToolTargets(chain, 'clear'));
    for (let i = 0; i < 3; i += 1) {
      const [r, c] = bridgeTargets[i].split(',').map(Number);
      chain = activateTool(chain, 'bridge');
      chain = applyToolAt(chain, r, c);
    }
    for (let i = 0; i < Math.min(3, clearTargets.length); i += 1) {
      const [r, c] = clearTargets[i].split(',').map(Number);
      chain = activateTool(chain, 'clear');
      chain = applyToolAt(chain, r, c);
    }
    chain = activateTool(chain, 'freeze');
    expect(chain.undoStack.length).toBeLessThanOrEqual(MAX_UNDO_HISTORY);
    expect(chain.undoStack.length).toBe(MAX_UNDO_HISTORY);
  });

  test('detectDeadlock detects blocked pairs accurately while accounting for straight BRIDGE, CLEAR, and PURGE budgets', () => {
    const openGrid = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));

    // Scenario A: p1 locked straight horizontally across row 2; p2 anchors at (0,2) and (4,2)
    const p1Straight = [
      { r: 2, c: 0 }, { r: 2, c: 1 }, { r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 },
    ];
    const baseA = {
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
    // With 0 bridges -> DEADLOCKED!
    const dlNoBridge = detectDeadlock(baseA);
    expect(dlNoBridge.deadlocked).toBe(true);
    expect(dlNoBridge.blockedPairIds).toEqual(['p2']);
    expect(dlNoBridge.hint).toContain('Pair B');
    expect(dlNoBridge.hint).toContain('UNDO');

    // With 1 bridge -> straight perpendicular crossing possible -> NOT deadlocked!
    expect(detectDeadlock({ ...baseA, tools: { bridge: 1, clear: 0, freeze: 0, purge: 0 } }).deadlocked).toBe(false);

    // Scenario B: p2's anchor (0,0) boxed in by a 90-degree corner of p1 at (1,1) + (0,1)/(1,0) anchors
    const p1CornerBox = [
      { r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 0 },
    ];
    const cornerBoxState = {
      ...baseA,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 1 }, b: { r: 1, c: 0 } },
        { pairId: 'p2', glyph: 'B', a: { r: 0, c: 0 }, b: { r: 4, c: 4 } },
      ],
      lockedPaths: { p1: p1CornerBox },
      tools: { bridge: 3, clear: 3, freeze: 3, purge: 3 },
    };
    // Anchors & corners can NEVER be bridged -> STILL deadlocked even with max tools!
    expect(detectDeadlock(cornerBoxState).deadlocked).toBe(true);

    // Scenario C: Barricade wall across row 2
    const wallCells = openGrid();
    for (let c = 0; c < 5; c += 1) wallCells[2][c] = CELL.BLOCKED;
    const wallState = {
      ...baseA,
      cells: wallCells,
      lockedPaths: {},
      pairs: [{ pairId: 'p2', glyph: 'B', a: { r: 0, c: 2 }, b: { r: 4, c: 2 } }],
    };
    expect(detectDeadlock({ ...wallState, tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 } }).deadlocked).toBe(true);
    expect(detectDeadlock({ ...wallState, tools: { bridge: 0, clear: 1, freeze: 0, purge: 0 } }).deadlocked).toBe(false);

    // Double barricade wall across rows 2 & 3 requires 2 CLEARs -> 1 CLEAR is deadlocked, 2 CLEARs is NOT!
    const doubleWall = wallCells.map((row) => [...row]);
    for (let c = 0; c < 5; c += 1) doubleWall[3][c] = CELL.BLOCKED;
    expect(detectDeadlock({ ...wallState, cells: doubleWall, tools: { bridge: 0, clear: 1, freeze: 0, purge: 0 } }).deadlocked).toBe(true);
    expect(detectDeadlock({ ...wallState, cells: doubleWall, tools: { bridge: 0, clear: 2, freeze: 0, purge: 0 } }).deadlocked).toBe(false);

    // Finished board is never deadlocked
    expect(detectDeadlock({ ...baseA, status: 'mastery' }).deadlocked).toBe(false);
  });

  test('enforces strict perpendicular crossings on straight segments for BRIDGE (blocks corner & co-linear ride exploits)', () => {
    const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));
    cells[0][4] = CELL.BREACH;

    const p1Path = [
      { r: 2, c: 0 },
      { r: 2, c: 1 },
      { r: 2, c: 2 },
      { r: 2, c: 3 },
      { r: 3, c: 3 },
      { r: 4, c: 3 },
    ];
    expect(getPathAxisAt(p1Path, 2, 0)).toBe('endpoint');
    expect(getPathAxisAt(p1Path, 2, 1)).toBe('horizontal');
    expect(getPathAxisAt(p1Path, 2, 2)).toBe('horizontal');
    expect(getPathAxisAt(p1Path, 2, 3)).toBe('corner');
    expect(getPathAxisAt(p1Path, 3, 3)).toBe('vertical');
    expect(getPathAxisAt(p1Path, 4, 3)).toBe('endpoint');

    let state = {
      seed: 'bridge_test',
      mode: 'practice',
      difficulty: 'standard',
      size: 5,
      actLabel: 'PRACTICE GRID',
      surgeSteps: 2,
      parMoves: 2,
      zeroToolBonus: false,
      priorDailyBonus: 0,
      bankedToolId: null,
      bankedToolLabel: null,
      cells,
      pairs: [
        { pairId: 'p1', a: { r: 2, c: 0 }, b: { r: 4, c: 3 }, aLabel: 'A1', bLabel: 'A2', solutionRoute: p1Path },
        { pairId: 'p2', a: { r: 0, c: 2 }, b: { r: 4, c: 2 }, aLabel: 'B1', bLabel: 'B2', solutionRoute: [] },
      ],
      breaches: [{ r: 0, c: 4 }],
      bridges: {},
      claimedRelays: {},
      lockedPaths: { p1: p1Path },
      claimedByRival: {},
      stunnedBreaches: {},
      undoStack: [],
      canUndo: false,
      draft: null,
      activeTool: null,
      tools: { bridge: 2, clear: 0, freeze: 0, purge: 0 },
      rivalFrozenTurns: 0,
      turnsTaken: 1,
      toolsUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    expect(getLockedPathAxisAt(state, 2, 2)).toBe('horizontal');
    expect(getLockedPathAxisAt(state, 2, 3)).toBe('corner');
    expect(getLockedPathAxisAt(state, 3, 3)).toBe('vertical');

    const bridgeTargets = getValidToolTargets(state, 'bridge');
    expect(bridgeTargets.has('1,1')).toBe(true);
    expect(bridgeTargets.has('2,1')).toBe(true);
    expect(bridgeTargets.has('2,2')).toBe(true);
    expect(bridgeTargets.has('3,3')).toBe(true);
    expect(bridgeTargets.has('2,3')).toBe(false);
    expect(bridgeTargets.has('2,0')).toBe(false);
    expect(bridgeTargets.has('4,3')).toBe(false);

    state = activateTool(state, 'bridge');
    state = applyToolAt(state, 2, 2);
    state = activateTool(state, 'bridge');
    state = applyToolAt(state, 2, 1);

    expect(canEnterCell(state, 'p2', 2, 2)).toBe(true);
    expect(canEnterCell(state, 'p2', 2, 2, { r: 2, c: 1 })).toBe(false);
    expect(canEnterCell(state, 'p2', 2, 2, { r: 1, c: 2 })).toBe(true);

    let d = startDraftAt(state, 0, 2);
    d = extendDraftTo(d, 1, 2);
    d = extendDraftTo(d, 2, 2);
    expect(d.draft.path).toEqual([{ r: 0, c: 2 }, { r: 1, c: 2 }, { r: 2, c: 2 }]);

    expect(extendDraftTo(d, 2, 1)).toBe(d);
    expect(canEnterCell(d, 'p2', 2, 1)).toBe(false);
    expect(extendDraftTo(d, 2, 3)).toBe(d);

    const legalDiag = extendDraftTo(d, 3, 1);
    expect(legalDiag.draft.path).toEqual([
      { r: 0, c: 2 },
      { r: 1, c: 2 },
      { r: 2, c: 2 },
      { r: 3, c: 2 },
      { r: 3, c: 1 },
    ]);
    expect(extendDraftTo(d, 1, 1)).toBe(d);

    const backed = extendDraftTo(d, 1, 2);
    const cellsWithBlock11 = backed.cells.map((row) => [...row]);
    cellsWithBlock11[1][1] = CELL.BLOCKED;
    const backedBlocked = { ...backed, cells: cellsWithBlock11 };
    expect(extendDraftTo(backedBlocked, 2, 1)).toBe(backedBlocked);

    const swiped = extendDraftTo(backed, 3, 2);
    expect(swiped.draft.path).toEqual([{ r: 0, c: 2 }, { r: 1, c: 2 }, { r: 2, c: 2 }, { r: 3, c: 2 }]);

    const finished = extendDraftTo(swiped, 4, 2);
    expect(finished.lockedPaths.p2).toHaveLength(5);
    expect(finished.status).toBe('mastery');

    const hackedCornerBridge = { ...state, bridges: { '2,3': true } };
    expect(canEnterCell(hackedCornerBridge, 'p2', 2, 3)).toBe(false);
    expect(canEnterCell(hackedCornerBridge, 'p2', 2, 3, { r: 1, c: 3 })).toBe(false);
  });

  test('CLEAR shatters barricades into open street', () => {
    const base = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 3,
      caseNumber: '003A',
      mode: 'story',
      seedSalt: 2,
    });
    let s = { ...base, tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 } };
    const clearTargets = Array.from(getValidToolTargets(s, 'clear'));
    expect(clearTargets.length).toBeGreaterThan(0);
    const [cr, cc] = clearTargets[0].split(',').map(Number);
    s = activateTool(s, 'clear');
    expect(s.activeTool).toBe('clear');
    s = applyToolAt(s, cr, cc);
    expect(s.cells[cr][cc]).toBe(CELL.OPEN);
    expect(s.tools.clear).toBe(0);
  });

  test('telegraph detects true Rival Containment and NEVER reports contained after rival claim ends the board', () => {
    const cells = [
      [CELL.BREACH, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
    ];
    const containedState = {
      size: 4,
      cells,
      pairs: [
        { pairId: 'p1', a: { r: 0, c: 1 }, b: { r: 1, c: 0 } },
        { pairId: 'p2', a: { r: 3, c: 0 }, b: { r: 3, c: 3 } },
      ],
      lockedPaths: {
        p1: [{ r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 0 }],
      },
      claimedByRival: {},
      bridges: {},
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      rivalFrozenTurns: 0,
      surgeSteps: 2,
      status: 'playing',
    };
    const tgContained = computeRivalTelegraph(containedState);
    expect(tgContained.contained).toBe(true);
    expect(tgContained.steps).toHaveLength(0);
    expect(isBoardStalled(containedState)).toBe(false);

    const rivalClaimCells = [
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.BREACH, CELL.OPEN, CELL.OPEN, CELL.OPEN],
    ];
    const preClaimState = {
      seed: 'rival_claim_test',
      mode: 'story',
      difficulty: 'standard',
      size: 4,
      actLabel: 'ISSUE 01·A · 5×5',
      surgeSteps: 2,
      parMoves: 2,
      zeroToolBonus: false,
      priorDailyBonus: 0,
      bankedToolId: null,
      bankedToolLabel: null,
      cells: rivalClaimCells,
      pairs: [
        { pairId: 'p1', a: { r: 0, c: 0 }, b: { r: 0, c: 2 }, aLabel: 'Anchor A', bLabel: 'Anchor B', solutionRoute: [] },
        { pairId: 'p2', a: { r: 3, c: 1 }, b: { r: 3, c: 3 }, aLabel: 'Fulton Gate', bLabel: 'Pier Six', solutionRoute: [] },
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
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      rivalFrozenTurns: 0,
      turnsTaken: 0,
      toolsUsed: 0,
      lastEvent: null,
      status: 'playing',
    };
    let post = startDraftAt(preClaimState, 0, 0);
    post = extendDraftTo(post, 0, 1);
    post = extendDraftTo(post, 0, 2);
    expect(post.claimedByRival.p2).toBe(true);
    expect(post.status).toBe('complete');
    expect(post.telegraph.contained).toBe(false);
    expect(post.telegraph.steps).toHaveLength(0);
  });

  test('exposes parMoves, zeroToolBonus, and bankedToolLabel on Daily completion', () => {
    const daily0 = buildUnderMapPuzzle({
      map: makeRichMap({ pendingProbeBonus: 0 }),
      chapter: 1,
      caseNumber: '2026-12-27',
      mode: 'daily',
      seedSalt: 0,
    });
    expect(daily0.parMoves).toBe(4);
    expect(daily0.zeroToolBonus).toBe(false);
    expect(daily0.bankedToolLabel).toBeNull();

    let simZero = { ...daily0, rivalFrozenTurns: 10 };
    daily0.pairs.forEach((pair) => {
      simZero = startDraftAt(simZero, pair.a.r, pair.a.c);
      for (let i = 1; i < pair.solutionRoute.length; i += 1) {
        simZero = extendDraftTo(simZero, pair.solutionRoute[i].r, pair.solutionRoute[i].c);
      }
    });
    expect(simZero.status).toBe('mastery');
    expect(simZero.toolsUsed).toBe(0);
    expect(simZero.turnsTaken).toBe(daily0.parMoves);
    expect(simZero.zeroToolBonus).toBe(true);
    expect(simZero.bankedToolId).toBe('purge');
    expect(simZero.bankedToolLabel).toBe('+1 PURGE');

    const daily1 = buildUnderMapPuzzle({
      map: makeRichMap({ pendingProbeBonus: 1 }),
      chapter: 1,
      caseNumber: '2026-12-28',
      mode: 'daily',
      seedSalt: 0,
    });
    let simUsedTool = activateTool(daily1, 'freeze');
    simUsedTool = { ...simUsedTool, rivalFrozenTurns: 10 };
    daily1.pairs.forEach((pair) => {
      simUsedTool = startDraftAt(simUsedTool, pair.a.r, pair.a.c);
      for (let i = 1; i < pair.solutionRoute.length; i += 1) {
        simUsedTool = extendDraftTo(simUsedTool, pair.solutionRoute[i].r, pair.solutionRoute[i].c);
      }
    });
    expect(simUsedTool.status).toBe('mastery');
    expect(simUsedTool.toolsUsed).toBe(1);
    expect(simUsedTool.zeroToolBonus).toBe(false);
    expect(simUsedTool.bankedToolId).toBe('bridge');
    expect(simUsedTool.bankedToolLabel).toBe('+1 BRIDGE');

    expect(getBankedToolForDailyBonus(0)).toMatchObject({ toolId: 'purge', label: '+1 PURGE' });
    expect(getBankedToolForDailyBonus(1)).toMatchObject({ toolId: 'bridge', label: '+1 BRIDGE' });
  });

  test('category-aware noir truths have zero Mad-Libs and zero em dashes across all pools', () => {
    expect(Object.keys(DRIFT_REVELATION_POOLS).sort()).toEqual([
      'general',
      'person',
      'phenomenon',
      'place',
      'symbol',
    ]);
    expect(DRIFT_REVELATION_TEMPLATES.length).toBeGreaterThanOrEqual(24);

    // Every pool template interpolates cleanly and contains zero em dashes
    Object.values(DRIFT_REVELATION_POOLS).forEach((pool) => {
      expect(pool.length).toBeGreaterThanOrEqual(6);
      pool.forEach((tmpl) => {
        const text = tmpl('Cold Wax Seal', 'Fulton Exchange');
        expect(text).toContain('Cold Wax Seal');
        expect(text).toContain('Fulton Exchange');
        expect(text).not.toContain('—');
        expect(text).not.toContain('stabilizes the hidden district around them');
      });
    });

    // Zero spatial Mad-Libs for people, dates/symbols, phenomena, or unknown kinds across 100 seeds!
    const forbiddenSpatial = /(Beneath |passes under |alley linking |drainage tunnel|storm drains|cold draft out of )/i;
    const nonPlaceCases = [
      ['Margot Perrin', 'November 28th', FRAGMENT_KIND.PERSON, FRAGMENT_KIND.SYMBOL],
      ['November 28th', 'Margot Perrin', FRAGMENT_KIND.SYMBOL, FRAGMENT_KIND.PERSON],
      ['November 28th', 'Cold Wax Seal', FRAGMENT_KIND.SYMBOL, FRAGMENT_KIND.SYMBOL],
      ['Wrong Rain', 'November 28th', FRAGMENT_KIND.PHENOMENON, FRAGMENT_KIND.SYMBOL],
      ['Margot Perrin', 'Fulton Exchange', FRAGMENT_KIND.PERSON, FRAGMENT_KIND.PLACE],
      ['Unknown Clue A', 'Unknown Clue B', null, null],
    ];
    nonPlaceCases.forEach(([a, b, ak, bk]) => {
      for (let i = 0; i < 40; i += 1) {
        const text = formatDriftRevelation(a, b, `seed_${i}`, ak, bk);
        expect(text).not.toMatch(forbiddenSpatial);
        expect(text).not.toContain('—');
        expect(text).toContain(a);
        expect(text).toContain(b);
      }
    });

    // TOOL_META has zero em dashes
    Object.values(TOOL_META).forEach((meta) => {
      expect(meta.shortDesc).not.toContain('—');
      expect(meta.label).not.toContain('—');
    });

    // Practice board built from spare fragments produces distinct, category-clean truths
    const pairs = selectBoardPairs(makeRichMap(), { targetPairs: 5, mode: 'practice', seed: 'noir_check' });
    expect(pairs).toHaveLength(5);
    const seenTruths = new Set();
    pairs.forEach((p) => {
      expect(p.revelation).not.toContain('—');
      expect(p.revelation).not.toMatch(forbiddenSpatial);
      expect(seenTruths.has(p.revelation)).toBe(false);
      seenTruths.add(p.revelation);
    });
  });

  test('serializePuzzleState & restorePuzzleState persist stunnedBreaches & pairIcon and strip undoStack cleanly', () => {
    const initial = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    expect(initial.pairs).toHaveLength(3);

    // Stun breach for 2 locks, lock Pair 0 (breach ticks 2 -> 1), then place a bridge
    const b0 = initial.breaches[0];
    const bk0 = cellKey(b0.r, b0.c);
    let mid = activateTool(initial, 'purge');
    mid = applyToolAt(mid, b0.r, b0.c);
    expect(mid.stunnedBreaches[bk0]).toBe(2);

    const p0 = mid.pairs[0];
    mid = startDraftAt(mid, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      mid = extendDraftTo(mid, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    expect(Object.keys(mid.lockedPaths)).toHaveLength(1);
    expect(mid.stunnedBreaches[bk0]).toBe(1);
    expect(mid.canUndo).toBe(true);

    const bridgeTargets = Array.from(getValidToolTargets(mid, 'bridge'));
    const [br, bc] = bridgeTargets[0].split(',').map(Number);
    mid = activateTool(mid, 'bridge');
    mid = applyToolAt(mid, br, bc);

    const activePair = mid.pairs.find(
      (p) => !mid.lockedPaths[p.pairId] && !mid.claimedByRival[p.pairId],
    );
    const withTransientDraft = startDraftAt(mid, activePair.a.r, activePair.a.c);

    const snapshot = serializePuzzleState(withTransientDraft);
    expect(snapshot).not.toBeNull();
    expect(snapshot.version).toBe(1);
    expect(snapshot.draft).toBeUndefined();
    expect(snapshot.activeTool).toBeUndefined();
    expect(snapshot.telegraph).toBeUndefined();
    expect(snapshot.undoStack).toBeUndefined();
    expect(snapshot.stunnedBreaches).toEqual({ [bk0]: 1 });

    const json = JSON.stringify(snapshot);
    const restoredFromJson = restorePuzzleState(json);
    const restoredFromObj = restorePuzzleState(snapshot);

    [restoredFromJson, restoredFromObj].forEach((restored) => {
      expect(restored).not.toBeNull();
      expect(restored.pairs).toHaveLength(3);
      expect(restored.pairs[0].pairIcon).toBe(PAIR_PALETTE[0].icon);
      expect(Object.keys(restored.lockedPaths)).toEqual([p0.pairId]);
      expect(restored.stunnedBreaches).toEqual({ [bk0]: 1 });
      expect(restored.undoStack).toEqual([]);
      expect(restored.canUndo).toBe(false);
      expect(restored.bridges).toEqual(mid.bridges);
      expect(restored.cells).toEqual(mid.cells);
      expect(restored.tools).toEqual(mid.tools);
      expect(restored.draft).toBeNull();
      expect(restored.activeTool).toBeNull();
      expect(restored.telegraph).toEqual(computeRivalTelegraph(mid));
    });

    // Tampered save clamps rivalFrozenTurns <= 1 and stunnedBreaches <= 2
    const tampered = restorePuzzleState({
      ...snapshot,
      rivalFrozenTurns: 9,
      stunnedBreaches: { [bk0]: 99 },
    });
    expect(tampered.rivalFrozenTurns).toBe(1);
    expect(tampered.stunnedBreaches[bk0]).toBe(2);

    // Corrupted payloads safely return null
    expect(restorePuzzleState(null)).toBeNull();
    expect(restorePuzzleState('{bad json')).toBeNull();
    expect(restorePuzzleState({ version: 99, size: 5, cells: [], pairs: [] })).toBeNull();
    expect(serializePuzzleState(null)).toBeNull();
  });
});
