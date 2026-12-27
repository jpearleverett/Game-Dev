import {
  CELL,
  DRIFT_REVELATION_TEMPLATES,
  PAIR_PALETTE,
  TOOL_META,
  activateTool,
  applyToolAt,
  buildUnderMapPuzzle,
  canEnterCell,
  cancelDraft,
  cellKey,
  computeRivalTelegraph,
  computeToolLoadout,
  extendDraftTo,
  formatDriftRevelation,
  getBankedToolForDailyBonus,
  getBoardSpec,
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
  test('scales grid size, pair counts, palette, and difficulty tiers across acts and modes', () => {
    expect(PAIR_PALETTE).toHaveLength(5);
    expect(PAIR_PALETTE[4]).toMatchObject({
      id: 'emerald',
      glyph: 'E',
      color: '#34D399',
      icon: 'compass-outline',
    });

    // Story Ch 1: 5x5, ALWAYS 3 pairs regardless of availableRelations
    expect(getBoardSpec({ chapter: 1, mode: 'story', availableRelations: 0 })).toMatchObject({
      size: 5,
      targetPairs: 3,
      breachCount: 1,
      relayCount: 0,
    });
    expect(getBoardSpec({ chapter: 1, mode: 'story', availableRelations: 2 })).toMatchObject({
      size: 5,
      targetPairs: 3,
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
      breachCount: 2,
      relayCount: 2,
    });
    expect(getBoardSpec({ chapter: 10, mode: 'story', difficulty: 'hard' })).toMatchObject({
      size: 7,
      targetPairs: 5,
    });

    // Desk Daily: 6x6, 4 pairs (A/B/C/D), 1 breach, 1 Signal Relay
    expect(getBoardSpec({ chapter: 1, mode: 'daily' })).toMatchObject({
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 1,
      actLabel: 'DAILY DRIFT',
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

    const hardPractice = buildUnderMapPuzzle({
      map: { fragments: [], relations: [], connections: [], nodes: [] },
      chapter: 1,
      mode: 'practice',
      difficulty: 'hard',
      seedSalt: 0,
    });
    expect(hardPractice.size).toBe(7);
    expect(hardPractice.pairs).toHaveLength(5);
    expect(hardPractice.pairs[4].glyph).toBe('E');
    expect(hardPractice.pairs[4].color).toBe('#34D399');
    expect(hardPractice.breaches).toHaveLength(2);
    expect(hardPractice.difficulty).toBe('hard');
    expect(hardPractice.parMoves).toBe(5);
  });

  test('computes strict story Clue Tool loadout from collected clue kinds without free 4-tool floods', () => {
    // Rich map with all 4 kinds + 1 Symbol motif + 1 dailyBonus
    const rich = computeToolLoadout(makeRichMap(), { dailyBonus: 1, mode: 'story' });
    expect(rich).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 2 });

    // 0 clues pinned -> minimal 2-tool floor (bridge + purge)
    expect(computeToolLoadout({ fragments: [] }, { mode: 'story' })).toEqual({
      bridge: 1,
      clear: 0,
      freeze: 0,
      purge: 1,
    });

    // 1 clue pinned (PLACE) -> earned clear + 1 top-up = 2 total (NOT 3!)
    const onePlace = computeToolLoadout(
      { fragments: [{ id: 'p1', label: 'Pier', kind: FRAGMENT_KIND.PLACE, seen: 1 }] },
      { mode: 'story' },
    );
    expect(onePlace).toEqual({ bridge: 0, clear: 1, freeze: 0, purge: 1 });
    expect(onePlace.bridge + onePlace.clear + onePlace.freeze + onePlace.purge).toBe(2);

    // 2 distinct clue kinds pinned -> strictly those 2 (zero freebies)
    const twoKinds = computeToolLoadout(
      {
        fragments: [
          { id: 'p1', label: 'Pier', kind: FRAGMENT_KIND.PLACE, seen: 1 },
          { id: 'p2', label: 'Margot', kind: FRAGMENT_KIND.PERSON, seen: 1 },
        ],
      },
      { mode: 'story' },
    );
    expect(twoKinds).toEqual({ bridge: 0, clear: 1, freeze: 1, purge: 0 });

    // 3 distinct clue kinds -> strictly those 3 (no 4-tool flood)
    const threeKinds = computeToolLoadout(
      {
        fragments: [
          { id: 's1', label: 'Seal', kind: FRAGMENT_KIND.SYMBOL, seen: 1 },
          { id: 'p1', label: 'Pier', kind: FRAGMENT_KIND.PLACE, seen: 1 },
          { id: 'p2', label: 'Margot', kind: FRAGMENT_KIND.PERSON, seen: 1 },
        ],
      },
      { mode: 'story' },
    );
    expect(threeKinds).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 0 });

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

  test('210-board stress test across 5x5, 6x6, 7x7, daily & practice: 100% disjoint solvable AND 100% non-entombed Turn-0 breaches', () => {
    const map = makeRichMap();
    const configs = [
      { chapter: 1, mode: 'story', difficulty: 'standard' },
      { chapter: 3, mode: 'story', difficulty: 'standard' },
      { chapter: 6, mode: 'story', difficulty: 'standard' },
      { chapter: 11, mode: 'story', difficulty: 'standard' },
      { chapter: 1, mode: 'daily', difficulty: 'standard' },
      { chapter: 1, mode: 'practice', difficulty: 'standard' },
      { chapter: 1, mode: 'practice', difficulty: 'hard' },
    ];

    let totalBoards = 0;
    configs.forEach((cfg) => {
      for (let salt = 0; salt < 30; salt += 1) {
        totalBoards += 1;
        const state = buildUnderMapPuzzle({
          map,
          chapter: cfg.chapter,
          caseNumber: `00${cfg.chapter}A`,
          mode: cfg.mode,
          difficulty: cfg.difficulty,
          seedSalt: salt,
        });

        const spec = getBoardSpec({
          chapter: cfg.chapter,
          mode: cfg.mode,
          availableRelations: map.relations.length,
          difficulty: cfg.difficulty,
        });

        expect(state.pairs).toHaveLength(spec.targetPairs);
        expect(state.breaches).toHaveLength(spec.breachCount);

        // Turn-0 non-entombment guarantee: overall telegraph MUST be live
        expect(state.telegraph.contained).toBe(false);
        expect(state.telegraph.steps.length).toBeGreaterThan(0);

        // Per-breach live BFS check: EVERY individual placed breach MUST have a live path
        // to at least one unlinked anchor even with all barricades on the board!
        state.breaches.forEach((breach) => {
          const singleBreachCells = state.cells.map((row, r) => row.map((cell, c) => {
            if (cell === CELL.BREACH && (r !== breach.r || c !== breach.c)) {
              return CELL.OPEN;
            }
            return cell;
          }));
          const singleTg = computeRivalTelegraph({ ...state, cells: singleBreachCells });
          expect(singleTg.contained).toBe(false);
          expect(singleTg.steps.length).toBeGreaterThan(0);
        });

        // No duplicate landmark labels on the same board
        const labels = new Set();
        const occupied = new Set();

        // Every carved solutionRoute must be orthogonal, disjoint, and avoid barricades/breaches
        state.pairs.forEach((pair) => {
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

  test('blocks FREEZE + breach-PURGE stacking exploit and caps rivalFrozenTurns at 1', () => {
    const base = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 3,
      caseNumber: '003A',
      mode: 'story',
      seedSalt: 2,
    });
    let s = { ...base, tools: { bridge: 1, clear: 1, freeze: 2, purge: 2 } };

    // First FREEZE activates cleanly to 1
    s = activateTool(s, 'freeze');
    expect(s.rivalFrozenTurns).toBe(1);
    expect(s.tools.freeze).toBe(1);
    expect(s.toolsUsed).toBe(1);
    expect(s.telegraph.frozen).toBe(true);

    // Second FREEZE while already frozen is a no-op with informative lastEvent
    const s2 = activateTool(s, 'freeze');
    expect(s2.rivalFrozenTurns).toBe(1);
    expect(s2.tools.freeze).toBe(1);
    expect(s2.toolsUsed).toBe(1);
    expect(s2.lastEvent?.message).toBe('The Other Reader is already frozen this turn.');

    // While frozen with zero crimson spread, PURGE must NOT target breaches
    expect(getValidToolTargets(s, 'purge').size).toBe(0);
    const sPurgeAttempt = activateTool(s, 'purge');
    expect(sPurgeAttempt.activeTool).toBeNull();
    expect(sPurgeAttempt.tools.purge).toBe(2);

    // While frozen WITH crimson spread present, PURGE may target ONLY crimson spread tiles (not breach)
    const cellsWithCrimson = s.cells.map((row) => [...row]);
    const openPos = { r: 0, c: 0 };
    outer: for (let r = 0; r < s.size; r += 1) {
      for (let c = 0; c < s.size; c += 1) {
        if (cellsWithCrimson[r][c] === CELL.OPEN) {
          cellsWithCrimson[r][c] = CELL.CRIMSON;
          openPos.r = r;
          openPos.c = c;
          break outer;
        }
      }
    }
    const sWithCrimson = { ...s, cells: cellsWithCrimson };
    const purgeTargets = getValidToolTargets(sWithCrimson, 'purge');
    expect(purgeTargets.has(cellKey(openPos.r, openPos.c))).toBe(true);
    sWithCrimson.breaches.forEach((b) => {
      expect(purgeTargets.has(cellKey(b.r, b.c))).toBe(false);
    });

    // Reverse order: breach-PURGE first sets rivalFrozenTurns=1, then FREEZE is also a no-op!
    let rev = { ...base, tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 } };
    const breachTargets = Array.from(getValidToolTargets(rev, 'purge'));
    expect(breachTargets.length).toBeGreaterThan(0);
    const [br, bc] = breachTargets[0].split(',').map(Number);
    rev = activateTool(rev, 'purge');
    rev = applyToolAt(rev, br, bc);
    expect(rev.rivalFrozenTurns).toBe(1);
    expect(rev.tools.purge).toBe(0);

    const revFreeze = activateTool(rev, 'freeze');
    expect(revFreeze.rivalFrozenTurns).toBe(1);
    expect(revFreeze.tools.freeze).toBe(1);
    expect(revFreeze.lastEvent?.message).toBe('The Other Reader is already frozen this turn.');
  });

  test('enforces strict perpendicular crossings on straight segments for BRIDGE (blocks corner & co-linear ride exploits)', () => {
    // 5x5 synthetic grid:
    // p1 locked L-shaped path: (2,0) -> (2,1) -> (2,2) -> (2,3) -> (3,3) -> (4,3)
    //   - (2,1), (2,2) are straight horizontal interior segments
    //   - (2,3) is a 90-degree corner bend
    //   - (3,3) is a straight vertical interior segment
    // p2 unlinked anchors at (0,2) and (4,2)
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

    // Bridge targets MUST include empty cells & straight segments, NEVER the 90-degree corner (2,3) or anchors
    const bridgeTargets = getValidToolTargets(state, 'bridge');
    expect(bridgeTargets.has('1,1')).toBe(true); // empty open street
    expect(bridgeTargets.has('2,1')).toBe(true); // straight horizontal
    expect(bridgeTargets.has('2,2')).toBe(true); // straight horizontal
    expect(bridgeTargets.has('3,3')).toBe(true); // straight vertical
    expect(bridgeTargets.has('2,3')).toBe(false); // 90-degree corner FORBIDDEN!
    expect(bridgeTargets.has('2,0')).toBe(false); // anchor FORBIDDEN!
    expect(bridgeTargets.has('4,3')).toBe(false); // anchor FORBIDDEN!

    // Place bridges on two adjacent straight horizontal cells (2,1) and (2,2) to test co-linear riding block
    state = activateTool(state, 'bridge');
    state = applyToolAt(state, 2, 2);
    state = activateTool(state, 'bridge');
    state = applyToolAt(state, 2, 1);
    expect(state.bridges['2,2']).toBe(true);
    expect(state.bridges['2,1']).toBe(true);

    // Without draft, canEnterCell confirms bridged straight cell is crossable
    expect(canEnterCell(state, 'p2', 2, 2)).toBe(true);
    // Horizontal entry from (2,1) -> (2,2) into horizontal locked path is FORBIDDEN!
    expect(canEnterCell(state, 'p2', 2, 2, { r: 2, c: 1 })).toBe(false);
    // Vertical entry from (1,2) -> (2,2) into horizontal locked path is ALLOWED!
    expect(canEnterCell(state, 'p2', 2, 2, { r: 1, c: 2 })).toBe(true);

    // Start drafting p2 from (0,2) -> (1,2) -> (2,2)
    let d = startDraftAt(state, 0, 2);
    d = extendDraftTo(d, 1, 2);
    d = extendDraftTo(d, 2, 2);
    expect(d.draft.path).toEqual([{ r: 0, c: 2 }, { r: 1, c: 2 }, { r: 2, c: 2 }]);

    // Co-linear turn left onto bridged (2,1) MUST BE REJECTED!
    const turnLeft = extendDraftTo(d, 2, 1);
    expect(turnLeft).toBe(d);
    expect(canEnterCell(d, 'p2', 2, 1)).toBe(false);

    // Turn right onto corner (2,3) MUST BE REJECTED!
    const turnRight = extendDraftTo(d, 2, 3);
    expect(turnRight).toBe(d);

    // Diagonal swipe (2,2) -> (3,1) must ONLY take legal straight vertical exit (3,2) -> (3,1), NEVER turn left onto (2,1)!
    const legalDiag = extendDraftTo(d, 3, 1);
    expect(legalDiag.draft.path).toEqual([
      { r: 0, c: 2 },
      { r: 1, c: 2 },
      { r: 2, c: 2 },
      { r: 3, c: 2 },
      { r: 3, c: 1 },
    ]);

    // Diagonal swipe (2,2) -> (1,1) has no legal forward exit (cannot turn onto (2,1) or go up) -> REJECTED!
    expect(extendDraftTo(d, 1, 1)).toBe(d);

    // Backtracking out of (2,2) to (1,2) still works smoothly
    const backed = extendDraftTo(d, 1, 2);
    expect(backed.draft.path).toEqual([{ r: 0, c: 2 }, { r: 1, c: 2 }]);

    // Blocking (1,1), a diagonal swipe (1,2) -> (2,1) trying to bend 90 degrees inside bridged (2,2) MUST BE REJECTED!
    const cellsWithBlock11 = backed.cells.map((row) => [...row]);
    cellsWithBlock11[1][1] = CELL.BLOCKED;
    const backedBlocked = { ...backed, cells: cellsWithBlock11 };
    expect(extendDraftTo(backedBlocked, 2, 1)).toBe(backedBlocked);

    // Fast 2-cell straight vertical swipe (1,2) -> (3,2) cleanly crosses bridged (2,2)!
    const swiped = extendDraftTo(backed, 3, 2);
    expect(swiped.draft.path).toEqual([{ r: 0, c: 2 }, { r: 1, c: 2 }, { r: 2, c: 2 }, { r: 3, c: 2 }]);

    // Completing straight vertical crossing to partner (4,2) locks p2 with mastery!
    const finished = extendDraftTo(swiped, 4, 2);
    expect(finished.lockedPaths.p2).toHaveLength(5);
    expect(finished.status).toBe('mastery');

    // Even if a bridge exists on a cell where a locked path bent 90 degrees, crossing is still blocked
    const hackedCornerBridge = { ...state, bridges: { '2,3': true } };
    expect(canEnterCell(hackedCornerBridge, 'p2', 2, 3)).toBe(false);
    expect(canEnterCell(hackedCornerBridge, 'p2', 2, 3, { r: 1, c: 3 })).toBe(false);

    // isPairReachable respects strict perpendicular crossing:
    // Wall off everything except bridged (2,2), put p2's b anchor at (3,1) with (3,2) blocked -> NOT reachable!
    const blockedCells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.BLOCKED));
    blockedCells[0][2] = CELL.OPEN;
    blockedCells[1][2] = CELL.OPEN;
    blockedCells[2][0] = CELL.OPEN;
    blockedCells[2][1] = CELL.OPEN;
    blockedCells[2][2] = CELL.OPEN;
    blockedCells[2][3] = CELL.OPEN;
    blockedCells[3][3] = CELL.OPEN;
    blockedCells[4][3] = CELL.OPEN;
    blockedCells[3][1] = CELL.OPEN;
    // Only way from (0,2) to (3,1) would be turning left at (2,2)->(2,1)->(3,1) — illegal!
    const unreachableState = {
      ...state,
      cells: blockedCells,
      pairs: [
        state.pairs[0],
        { pairId: 'p2', a: { r: 0, c: 2 }, b: { r: 3, c: 1 }, aLabel: 'B1', bLabel: 'B2', solutionRoute: [] },
      ],
    };
    expect(isPairReachable(unreachableState, unreachableState.pairs[1])).toBe(false);

    // Opening (3,2) allows straight vertical exit (1,2)->(2,2)->(3,2)->(3,1) -> REACHABLE!
    const reachableCells = blockedCells.map((row) => [...row]);
    reachableCells[3][2] = CELL.OPEN;
    const reachableState = { ...unreachableState, cells: reachableCells };
    expect(isPairReachable(reachableState, reachableState.pairs[1])).toBe(true);
  });

  test('CLEAR and other Clue Tools function cleanly alongside strict BRIDGE rules', () => {
    const base = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 3,
      caseNumber: '003A',
      mode: 'story',
      seedSalt: 2,
    });
    let s = { ...base, tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 } };

    // CLEAR shatters a blocked barricade into open street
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
    // 1. True containment: active pair p2 remains AND breach at (0,0) is walled off by locked p1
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

    // 2. Rival claims the LAST remaining pair -> status becomes 'complete', contained MUST be false!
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
      actLabel: 'ACT I · 5×5',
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
    // Lock p1 -> rival surges from (3,0) right into p2's anchor at (3,1) and claims p2!
    let post = startDraftAt(preClaimState, 0, 0);
    post = extendDraftTo(post, 0, 1);
    post = extendDraftTo(post, 0, 2);
    expect(post.claimedByRival.p2).toBe(true);
    expect(post.status).toBe('complete');
    expect(post.telegraph.contained).toBe(false);
    expect(post.telegraph.steps).toHaveLength(0);

    // 3. Mastery (all pairs locked, activePairs === 0) also sets contained: false
    const masteryState = {
      ...containedState,
      lockedPaths: {
        ...containedState.lockedPaths,
        p2: [{ r: 3, c: 0 }, { r: 3, c: 1 }, { r: 3, c: 2 }, { r: 3, c: 3 }],
      },
      status: 'mastery',
    };
    expect(computeRivalTelegraph(masteryState).contained).toBe(false);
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

    // Complete daily with ZERO tools used (simulate rival walled/frozen via state override to test pure metadata)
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

    // Completing daily when 1 bonus is already banked awards +1 BRIDGE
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

  test('authored noir fallback truths have 24+ templates, zero robotic copy, and zero em dashes', () => {
    expect(DRIFT_REVELATION_TEMPLATES.length).toBeGreaterThanOrEqual(24);

    // Every drift template interpolates cleanly and contains zero em dashes
    DRIFT_REVELATION_TEMPLATES.forEach((tmpl) => {
      const text = tmpl('Cold Wax Seal', 'Fulton Exchange');
      expect(text).toContain('Cold Wax Seal');
      expect(text).toContain('Fulton Exchange');
      expect(text).not.toContain('—');
      expect(text).not.toContain('stabilizes the hidden district around them');
    });

    // TOOL_META has zero em dashes
    Object.values(TOOL_META).forEach((meta) => {
      expect(meta.shortDesc).not.toContain('—');
      expect(meta.label).not.toContain('—');
    });

    // Drift pairs constructed from spare fragments in practice mode use distinct noir truths (no robotic copy)
    const pairs = selectBoardPairs(makeRichMap(), { targetPairs: 5, mode: 'practice', seed: 'noir_check' });
    expect(pairs).toHaveLength(5);
    const seenTruths = new Set();
    pairs.forEach((p) => {
      expect(p.revelation).not.toContain('stabilizes the hidden district around them');
      expect(p.revelation).not.toContain('—');
      expect(p.revelation.length).toBeGreaterThan(25);
      expect(seenTruths.has(p.revelation)).toBe(false);
      seenTruths.add(p.revelation);
    });

    // formatDriftRevelation is deterministic
    const a = formatDriftRevelation('Fulton Exchange', 'Margot Perrin', 'seed_x');
    const b = formatDriftRevelation('Fulton Exchange', 'Margot Perrin', 'seed_x');
    expect(a).toBe(b);
    expect(a).not.toContain('—');
  });

  test('serializePuzzleState & restorePuzzleState preserve mid-board progress across reloads without shrinking', () => {
    const initial = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    expect(initial.pairs).toHaveLength(3);

    // Lock Pair 0 (triggers rival surge!), then activate FREEZE and place a BRIDGE
    const p0 = initial.pairs[0];
    let mid = startDraftAt(initial, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      mid = extendDraftTo(mid, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    expect(Object.keys(mid.lockedPaths)).toHaveLength(1);
    expect(mid.turnsTaken).toBe(1);

    mid = activateTool(mid, 'freeze');
    expect(mid.rivalFrozenTurns).toBe(1);

    const bridgeTargets = Array.from(getValidToolTargets(mid, 'bridge'));
    expect(bridgeTargets.length).toBeGreaterThan(0);
    const [br, bc] = bridgeTargets[0].split(',').map(Number);
    mid = activateTool(mid, 'bridge');
    mid = applyToolAt(mid, br, bc);
    expect(mid.bridges[cellKey(br, bc)]).toBe(true);

    // Start a transient partial draft on a live unlinked pair (should be cleared on serialize/restore)
    const activePair = mid.pairs.find(
      (p) => !mid.lockedPaths[p.pairId] && !mid.claimedByRival[p.pairId],
    );
    expect(activePair).toBeTruthy();
    const withTransientDraft = startDraftAt(mid, activePair.a.r, activePair.a.c);
    expect(withTransientDraft.draft).not.toBeNull();

    const snapshot = serializePuzzleState(withTransientDraft);
    expect(snapshot).not.toBeNull();
    expect(snapshot.version).toBe(1);
    expect(snapshot.draft).toBeUndefined();
    expect(snapshot.activeTool).toBeUndefined();
    expect(snapshot.telegraph).toBeUndefined();

    // Full JSON round-trip (as stored in AsyncStorage / localStorage)
    const json = JSON.stringify(snapshot);
    const restoredFromJson = restorePuzzleState(json);
    const restoredFromObj = restorePuzzleState(snapshot);

    [restoredFromJson, restoredFromObj].forEach((restored) => {
      expect(restored).not.toBeNull();
      // Still 3 pairs (1/3 locked) — never shrinks to 0/2!
      expect(restored.pairs).toHaveLength(3);
      expect(Object.keys(restored.lockedPaths)).toEqual([p0.pairId]);
      expect(restored.claimedByRival).toEqual(mid.claimedByRival);
      expect(restored.bridges).toEqual(mid.bridges);
      expect(restored.cells).toEqual(mid.cells);
      expect(restored.tools).toEqual(mid.tools);
      expect(restored.rivalFrozenTurns).toBe(1);
      expect(restored.turnsTaken).toBe(1);
      expect(restored.toolsUsed).toBe(2);
      expect(restored.seed).toBe(initial.seed);
      expect(restored.mode).toBe('story');
      expect(restored.difficulty).toBe('standard');
      expect(restored.parMoves).toBe(3);
      expect(restored.draft).toBeNull();
      expect(restored.activeTool).toBeNull();
      expect(restored.telegraph).toEqual(computeRivalTelegraph(mid));
    });

    // Can keep playing cleanly on restored state (locking activePair consumes freeze)
    let resumed = startDraftAt(restoredFromJson, activePair.a.r, activePair.a.c);
    for (let i = 1; i < activePair.solutionRoute.length; i += 1) {
      resumed = extendDraftTo(resumed, activePair.solutionRoute[i].r, activePair.solutionRoute[i].c);
    }
    expect(resumed.lockedPaths[activePair.pairId]).toBeTruthy();

    // Tampered save with rivalFrozenTurns > 1 is safely clamped back to 1
    const tampered = restorePuzzleState({ ...snapshot, rivalFrozenTurns: 9 });
    expect(tampered.rivalFrozenTurns).toBe(1);

    // External mutation of snapshot must NOT mutate restored state
    snapshot.cells[0][0] = CELL.CRIMSON;
    snapshot.tools.purge = 0;
    expect(restoredFromObj.cells).toEqual(mid.cells);
    expect(restoredFromObj.tools).toEqual(mid.tools);

    // Corrupted / invalid payloads safely return null
    expect(restorePuzzleState(null)).toBeNull();
    expect(restorePuzzleState('{bad json')).toBeNull();
    expect(restorePuzzleState({ version: 99, size: 5, cells: [], pairs: [] })).toBeNull();
    expect(restorePuzzleState({ version: 1, size: 5, cells: [[]], pairs: [] })).toBeNull();
    expect(serializePuzzleState(null)).toBeNull();
  });
});
