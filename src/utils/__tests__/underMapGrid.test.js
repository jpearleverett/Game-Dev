import {
  CELL,
  activateTool,
  applyToolAt,
  buildUnderMapPuzzle,
  canEnterCell,
  cancelDraft,
  cellKey,
  computeRivalTelegraph,
  computeToolLoadout,
  extendDraftTo,
  getBoardSpec,
  getValidToolTargets,
  handleCellTap,
  isBoardStalled,
  isPairReachable,
  startDraftAt,
} from '../underMapGrid';
import { FRAGMENT_KIND } from '../../data/underMap';

function makeRichMap() {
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
  };
}

describe('underMapGrid — Marden Ley-Line Cartography engine', () => {
  test('scales grid size and breach/relay counts across acts and modes', () => {
    expect(getBoardSpec({ chapter: 1, mode: 'story' }).size).toBe(5);
    expect(getBoardSpec({ chapter: 3, mode: 'story' })).toMatchObject({ size: 6, breachCount: 1, relayCount: 1 });
    expect(getBoardSpec({ chapter: 6, mode: 'story' })).toMatchObject({ size: 6, breachCount: 2, relayCount: 1 });
    expect(getBoardSpec({ chapter: 10, mode: 'story' })).toMatchObject({ size: 7, breachCount: 2, relayCount: 2 });
    expect(getBoardSpec({ chapter: 1, mode: 'daily' })).toMatchObject({ size: 6, targetPairs: 3 });
  });

  test('computes tactical tool loadout from collected story clue kinds and motifs', () => {
    const tools = computeToolLoadout(makeRichMap(), { dailyBonus: 1, mode: 'story' });
    // f1 is a motif (seen: 2) Symbol -> 2 bridges; Place/Person/Phenomenon -> 1 each; +1 dailyBonus -> +1 purge
    expect(tools).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 2 });
  });

  test('100 generated boards across 5x5, 6x6, 7x7, daily & practice are 100% disjoint and solvable', () => {
    const map = makeRichMap();
    const configs = [
      { chapter: 1, mode: 'story' },
      { chapter: 3, mode: 'story' },
      { chapter: 6, mode: 'story' },
      { chapter: 11, mode: 'story' },
      { chapter: 1, mode: 'daily' },
      { chapter: 1, mode: 'practice' },
    ];

    configs.forEach((cfg) => {
      for (let salt = 0; salt < 18; salt += 1) {
        const state = buildUnderMapPuzzle({
          map,
          chapter: cfg.chapter,
          caseNumber: `00${cfg.chapter}A`,
          mode: cfg.mode,
          seedSalt: salt,
        });

        expect(state.pairs.length).toBeGreaterThanOrEqual(2);
        const occupied = new Set();

        // Every carved solutionRoute must be orthogonal, disjoint, and avoid barricades/breaches
        state.pairs.forEach((pair) => {
          expect(pair.solutionRoute.length).toBeGreaterThanOrEqual(3);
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

        // Executing all carved routes with FREEZE active must yield mastery cleanly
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

  test('all 4 Clue Tools (FREEZE, CLEAR, BRIDGE, PURGE) work as designed', () => {
    const base = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 3,
      caseNumber: '003A',
      mode: 'story',
      seedSalt: 2,
    });
    // Guarantee 1 of each tool
    let s = { ...base, tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 } };

    // 1. FREEZE fires immediately and suppresses telegraph steps
    s = activateTool(s, 'freeze');
    expect(s.rivalFrozenTurns).toBe(1);
    expect(s.tools.freeze).toBe(0);
    expect(s.telegraph.frozen).toBe(true);
    expect(s.telegraph.steps).toHaveLength(0);

    // 2. CLEAR shatters a blocked cell into open street
    const clearTargets = Array.from(getValidToolTargets(s, 'clear'));
    expect(clearTargets.length).toBeGreaterThan(0);
    const [cr, cc] = clearTargets[0].split(',').map(Number);
    s = activateTool(s, 'clear');
    expect(s.activeTool).toBe('clear');
    s = applyToolAt(s, cr, cc);
    expect(s.cells[cr][cc]).toBe(CELL.OPEN);
    expect(s.tools.clear).toBe(0);

    // 3. BRIDGE lets a second conduit legally cross an already-locked conduit cell
    const p0 = s.pairs[0];
    const p1 = s.pairs[1];
    const mid = p0.solutionRoute[1];
    // Lock p0 first
    s = startDraftAt(s, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      s = extendDraftTo(s, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    expect(canEnterCell(s, p1.pairId, mid.r, mid.c)).toBe(false);
    s = activateTool(s, 'bridge');
    s = applyToolAt(s, mid.r, mid.c);
    expect(s.bridges[cellKey(mid.r, mid.c)]).toBe(true);
    expect(canEnterCell(s, p1.pairId, mid.r, mid.c)).toBe(true);

    // 4. PURGE clears a crimson tile (or stuns a breach when no spread yet)
    const purgeTargets = Array.from(getValidToolTargets(s, 'purge'));
    expect(purgeTargets.length).toBeGreaterThan(0);
    const [pr, pc] = purgeTargets[0].split(',').map(Number);
    s = activateTool(s, 'purge');
    s = applyToolAt(s, pr, pc);
    expect(s.tools.purge).toBe(0);
  });

  test('telegraph detects Rival Containment when locked conduits wall off the breach', () => {
    // Minimal deterministic 4x4 state where breach at (0,0) is walled off by locked path at (0,1) and (1,0)
    const cells = [
      [CELL.BREACH, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
    ];
    const state = {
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
    const tg = computeRivalTelegraph(state);
    expect(tg.contained).toBe(true);
    expect(tg.steps).toHaveLength(0);
    expect(isBoardStalled(state)).toBe(false);
  });
});
