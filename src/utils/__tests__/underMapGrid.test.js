import {
  CELL,
  DRIFT_REVELATION_POOLS,
  DRIFT_REVELATION_TEMPLATES,
  MAX_PERSISTED_UNDO,
  MAX_UNDO_HISTORY,
  PAIR_PALETTE,
  PRACTICE_PAIRS,
  STORY_EDGE_LABELS,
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

    // Story 001A: 5x5, 3 pairs, 1 breach, 1 Signal Relay, 2 barricades
    expect(getBoardSpec({ chapter: 1, caseNumber: '001A', mode: 'story', availableRelations: 0 })).toMatchObject({
      size: 5,
      targetPairs: 3,
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 2,
      actLabel: 'ISSUE 01·A · 5×5',
    });

    // Story 001B escalates to 6x6 DUAL BREACH (4 pairs, 2 breaches, 1 relay, 4 barricades)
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
    expect(hardDaily.pairs[4].pairIcon).toBe('key-variant');
    hardDaily.pairs.forEach((p, idx) => {
      expect(p.pairIcon).toBe(PAIR_PALETTE[idx % PAIR_PALETTE.length].icon);
    });
    expect(hardDaily.breaches).toHaveLength(2);
    expect(hardDaily.parMoves).toBe(5);
  });

  test('per-case tool economy: fragmentAwardsByKey, toolCaps, getFragmentToolGrant, smart overflow, and applyFloor: false', () => {
    expect(STORY_TOOL_CLUE_CAP).toBe(1);
    expect(STORY_TOOL_MAX_CAP).toBe(3);
    expect(STORY_TOOL_TOTAL_CLUE_CAP).toBe(5);

    // Build real 001A clue sequence: PERSON (freeze), SYMBOL (bridge), PHENOMENON (purge), PHENOMENON #2 (overflow -> clear!), SYMBOL #2 (specialty -> bridge 2/2), PLACE (capped!)
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'Benny from the front desk', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 }]);
    expect(m.fragments[0].discoveredInCases).toEqual(['001A']);
    expect(addFragments(m, [{ label: 'Benny from the front desk', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 }])).toBe(m);

    // Clue #1 with applyFloor: false -> FREEZE 1 ONLY (ZERO phantom PURGE 1!), toolCaps 1/1/1/1
    const d1 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d1.tools).toEqual({ bridge: 0, clear: 0, freeze: 1, purge: 0 });
    expect(d1.toolCaps).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(d1.floorApplied).toBe(false);
    expect(getFragmentToolGrant(m, 'Benny from the front desk', { caseNumber: '001A' })).toMatchObject({
      nativeToolId: 'freeze',
      grantedToolId: 'freeze',
      wasOverflow: false,
      wasSpecialty: false,
      capped: false,
      chargeAfter: 1,
      capForTool: 1,
    });

    // UnderMap floor when applyFloor: true
    expect(computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: true })).toMatchObject({
      tools: { bridge: 0, clear: 0, freeze: 1, purge: 1 },
      floorApplied: true,
    });

    // Add Clues #2 (SYMBOL -> BRIDGE), #3 (PHENOMENON -> PURGE), #4 (PHENOMENON -> OVERFLOW -> CLEAR!)
    m = addFragments(m, [{ label: 'A seal that was never warm', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'The shifting silver ink', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'The handwriting was his', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', chapter: 1 }]);

    const d4 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d4.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(d4.toolCaps).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(d4.fragmentAwardsByKey['the handwriting was his']).toEqual({
      nativeToolId: 'purge',
      grantedToolId: 'clear',
      wasOverflow: true,
      wasSpecialty: false,
      capped: false,
      chargeAfter: 1,
      capForTool: 1,
    });
    expect(getFragmentToolGrant(m, 'THE HANDWRITING WAS HIS', { caseNumber: '001A' })).toEqual(
      d4.fragmentAwardsByKey['the handwriting was his'],
    );

    // Pre-ingest simulation via getFragmentToolGrant with fragment object for Clue #5 (SYMBOL -> specialty BRIDGE 2/2)
    const sim5 = getFragmentToolGrant(
      m,
      { label: 'November 28th', kind: FRAGMENT_KIND.SYMBOL },
      { caseNumber: '001A' },
    );
    expect(sim5).toMatchObject({
      nativeToolId: 'bridge',
      grantedToolId: 'bridge',
      wasOverflow: false,
      wasSpecialty: true,
      capped: false,
      chargeAfter: 2,
      capForTool: 2,
    });

    // Add Clue #5 (specialty BRIDGE 2/2) and Clue #6 (capped at max 5 clue charges!)
    m = addFragments(m, [{ label: 'November 28th', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A', chapter: 1 }]);
    m = addFragments(m, [{ label: 'Fulton Exchange', kind: FRAGMENT_KIND.PLACE, caseNumber: '001A', chapter: 1 }]);
    const d6 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(d6.tools).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 1 });
    expect(d6.toolCaps).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 1 });
    expect(d6.fragmentAwardsByKey['fulton exchange']).toMatchObject({
      nativeToolId: 'clear',
      grantedToolId: null,
      wasOverflow: false,
      wasSpecialty: false,
      capped: true,
      chargeAfter: 1,
      capForTool: 1,
    });

    // Daily bonus +1 raises PURGE cap & count from 1/1 -> 2/2 cleanly
    const d6Bonus = computeCaseToolDetails(m, { caseNumber: '001A', dailyBonus: 1, applyFloor: false });
    expect(d6Bonus.tools).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 2 });
    expect(d6Bonus.toolCaps).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 2 });

    // Per-case isolation: entering 001B starts clean at 0/0/0/0 until 001B clues are pinned
    expect(computeToolLoadout(m, { caseNumber: '001B', applyFloor: false })).toEqual({
      bridge: 0,
      clear: 0,
      freeze: 0,
      purge: 0,
    });
    expect(getClueToolCounts(makeRichMap())).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 2 });
  });

  test('210-board stress test incl. 001B 6x6 dual-breach: 100% disjoint solvable, non-entombed, interior multi-exit breaches & 0-tool Turn-1 fairness', () => {
    const map = makeRichMap();
    const configs = [
      { chapter: 1, caseNumber: '001A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'standard', checkZeroToolFairness: false },
      { chapter: 6, caseNumber: '006A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: false },
      { chapter: 11, caseNumber: '011A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: false },
      { chapter: 1, caseNumber: '2026-12-27', mode: 'daily', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 1, caseNumber: '2026-12-27', mode: 'daily', difficulty: 'hard', checkZeroToolFairness: false },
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

        expect(state.pairs).toHaveLength(spec.targetPairs);
        expect(state.breaches).toHaveLength(spec.breachCount);
        expect(state.telegraph.contained).toBe(false);
        expect(state.telegraph.steps.length).toBeGreaterThan(0);
        expect(state.telegraph.breachTelegraphs).toHaveLength(spec.breachCount);
        expect(state.telegraph.allSteps.length).toBeGreaterThan(0);
        expect(Array.isArray(state.telegraph.dangerLandmarkKeys)).toBe(true);

        const primaryBreach = state.breaches[0];
        const isPrimaryInterior = primaryBreach.r >= 1
          && primaryBreach.r <= state.size - 2
          && primaryBreach.c >= 1
          && primaryBreach.c <= state.size - 2;
        const isPrimaryCorner = (primaryBreach.r === 0 || primaryBreach.r === state.size - 1)
          && (primaryBreach.c === 0 || primaryBreach.c === state.size - 1);
        if (isPrimaryInterior) primaryInteriorCount += 1;
        if (isPrimaryCorner) primaryCornerCount += 1;

        if (cfg.checkZeroToolFairness) {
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

        // Clean Mastery solvability check (0 tools, 0 undos -> flawlessMastery: true!)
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
        expect(sim.flawlessMastery).toBe(true);
      }
    });

    expect(totalBoards).toBe(210);
    expect(primaryCornerCount).toBe(0);
    expect(primaryInteriorCount).toBeGreaterThanOrEqual(205);
    expect(doubleThreatViolations).toBe(0);
  });

  test('computeRivalTelegraph populates dangerLandmarkKeys for all unlinked landmarks within <= 2 BFS steps of crimson or active breach', () => {
    const cells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => CELL.OPEN));
    cells[1][1] = CELL.BREACH;   // dist 2 from p1.a (1,3) AND dist 2 from p2.a (3,1)
    cells[4][4] = CELL.CRIMSON;  // dist 1 from p3.a (4,5); blocked from p3.b (5,3) if walls block
    const state = {
      size: 6,
      cells,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 1, c: 3 }, b: { r: 0, c: 5 } }, // p1.a at dist 2 -> IN DANGER! p1.b far -> safe
        { pairId: 'p2', glyph: 'B', a: { r: 3, c: 1 }, b: { r: 5, c: 0 } }, // p2.a at dist 2 (secondary!) -> IN DANGER!
        { pairId: 'p3', glyph: 'C', a: { r: 4, c: 5 }, b: { r: 0, c: 0 } }, // p3.a at dist 1 from CRIMSON -> IN DANGER! p3.b at dist 2 from BREACH -> IN DANGER!
      ],
      lockedPaths: {},
      claimedByRival: {},
      stunnedBreaches: {},
      rivalFrozenTurns: 0,
      surgeSteps: 2,
      status: 'playing',
    };

    const tg = computeRivalTelegraph(state);
    expect(tg.dangerLandmarkKeys).toEqual(['0,0', '1,3', '3,1', '4,5']);
    expect(tg.dangerLandmarkKeys).not.toContain('0,5');
    expect(tg.dangerLandmarkKeys).not.toContain('5,0');

    // When globally frozen or finished, dangerLandmarkKeys clears to []
    expect(computeRivalTelegraph({ ...state, rivalFrozenTurns: 1 }).dangerLandmarkKeys).toEqual([]);
    expect(computeRivalTelegraph({ ...state, status: 'mastery' }).dangerLandmarkKeys).toEqual([]);
  });

  test('tracks undosUsed across undoLastMove & reload and distinguishes flawlessMastery (0 Tools · 0 Undos) from Pure Cartography', () => {
    const initial = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    expect(initial.undosUsed).toBe(0);
    expect(initial.flawlessMastery).toBe(false);

    // Lock Pair 0, then UNDO -> undosUsed becomes 1 (and NEVER rolls back!)
    let s = { ...initial, rivalFrozenTurns: 10 };
    const p0 = s.pairs[0];
    s = startDraftAt(s, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      s = extendDraftTo(s, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    s = undoLastMove(s);
    expect(s.undosUsed).toBe(1);
    expect(s.toolsUsed).toBe(0);

    // Persist and restore across reload -> undosUsed survives intact!
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(s)));
    expect(restored.undosUsed).toBe(1);

    // Finish all pairs with 0 tools (after 1 undo): zeroToolBonus is true, flawlessMastery is FALSE!
    let simWithUndo = { ...restored, rivalFrozenTurns: 10 };
    restored.pairs.forEach((pair) => {
      simWithUndo = startDraftAt(simWithUndo, pair.a.r, pair.a.c);
      for (let i = 1; i < pair.solutionRoute.length; i += 1) {
        simWithUndo = extendDraftTo(simWithUndo, pair.solutionRoute[i].r, pair.solutionRoute[i].c);
      }
    });
    expect(simWithUndo.status).toBe('mastery');
    expect(simWithUndo.toolsUsed).toBe(0);
    expect(simWithUndo.undosUsed).toBe(1);
    expect(simWithUndo.zeroToolBonus).toBe(true);
    expect(simWithUndo.flawlessMastery).toBe(false);

    // Finish fresh board with 0 tools and 0 undos -> flawlessMastery is TRUE!
    let simFlawless = { ...initial, rivalFrozenTurns: 10 };
    initial.pairs.forEach((pair) => {
      simFlawless = startDraftAt(simFlawless, pair.a.r, pair.a.c);
      for (let i = 1; i < pair.solutionRoute.length; i += 1) {
        simFlawless = extendDraftTo(simFlawless, pair.solutionRoute[i].r, pair.solutionRoute[i].c);
      }
    });
    expect(simFlawless.status).toBe('mastery');
    expect(simFlawless.toolsUsed).toBe(0);
    expect(simFlawless.undosUsed).toBe(0);
    expect(simFlawless.zeroToolBonus).toBe(true);
    expect(simFlawless.flawlessMastery).toBe(true);
  });

  test('storyEdge perks (methodical, bold, observant) modify grid & persist across serialization', () => {
    const map = makeRichMap();
    const countRelays = (p) => p.cells.flat().filter((c) => c === CELL.RELAY).length;

    // 1. methodical -> +1 extra Signal Relay (001A goes 1 -> 2 relays!)
    const baseA = buildUnderMapPuzzle({ map, chapter: 1, caseNumber: '001A', mode: 'story', seedSalt: 0 });
    const methodicalA = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      storyEdge: 'methodical',
    });
    expect(countRelays(methodicalA)).toBe(countRelays(baseA) + 1);
    expect(methodicalA.storyEdge).toBe('methodical');
    expect(methodicalA.storyEdgeLabel).toBe(STORY_EDGE_LABELS.methodical);

    // 2. bold -> +1 CLEAR charge (capped at STORY_TOOL_MAX_CAP)
    const boldA = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      storyEdge: 'bold',
    });
    expect(boldA.tools.clear).toBe(Math.min(STORY_TOOL_MAX_CAP, baseA.tools.clear + 1));
    expect(boldA.storyEdge).toBe('bold');
    expect(boldA.storyEdgeLabel).toBe(STORY_EDGE_LABELS.bold);

    // 3. observant -> breaches start >= 2 tiles from every landmark across 20 seeds
    for (let salt = 0; salt < 20; salt += 1) {
      const obs = buildUnderMapPuzzle({
        map,
        chapter: 1,
        caseNumber: '001A',
        mode: 'story',
        seedSalt: salt,
        storyEdge: 'observant',
      });
      expect(obs.storyEdge).toBe('observant');
      expect(obs.storyEdgeLabel).toBe(STORY_EDGE_LABELS.observant);
      obs.breaches.forEach((b) => {
        obs.pairs.forEach((p) => {
          const da = Math.abs(b.r - p.a.r) + Math.abs(b.c - p.a.c);
          const db = Math.abs(b.r - p.b.r) + Math.abs(b.c - p.b.c);
          expect(Math.min(da, db)).toBeGreaterThanOrEqual(2);
        });
      });
    }

    // Persists cleanly through serializePuzzleState & restorePuzzleState
    const restored = restorePuzzleState(JSON.stringify(serializePuzzleState(methodicalA)));
    expect(restored.storyEdge).toBe('methodical');
    expect(restored.storyEdgeLabel).toBe('METHODICAL ROUTE · +1 SIGNAL RELAY');
  });

  test('selectBoardPairs prioritizes current-case realized story relations and excludes uncollected fragments', () => {
    const map = {
      fragments: [
        { id: 'f_a1', label: 'Old Seal', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A', discoveredInCases: ['001A'] },
        { id: 'f_a2', label: 'Old Ink', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '001A', discoveredInCases: ['001A'] },
        { id: 'f_b1', label: 'Surveyor Map', kind: FRAGMENT_KIND.PLACE, caseNumber: '001B', discoveredInCases: ['001B'] },
        { id: 'f_b2', label: 'Brass Key', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001B', discoveredInCases: ['001B'] },
      ],
      relations: [
        { id: 'r_old', a: 'f_a1', b: 'f_a2', caseNumber: '001A', revelation: 'Old Part A truth.' },
        { id: 'r_unseen', a: 'f_b1', b: 'f_missing_unseen', caseNumber: '001B', revelation: 'Unseen branch truth.' },
        { id: 'r_new', a: 'f_b1', b: 'f_b2', caseNumber: '001B', revelation: 'Fresh Part B realized truth.' },
      ],
      connections: [],
      nodes: [],
    };

    const pairs = selectBoardPairs(map, { targetPairs: 2, mode: 'story', seed: '001B_test', caseNumber: '001B' });
    expect(pairs).toHaveLength(2);
    // 001B current-case relation comes FIRST; unseen relation is strictly excluded!
    expect(pairs[0].relationId).toBe('r_new');
    expect(pairs[0].revelation).toBe('Fresh Part B realized truth.');
    expect(pairs.some((p) => p.relationId === 'r_unseen')).toBe(false);
  });

  test('computeDraftPreviewTelegraph live-pivots crimson arrows while dragging and warns when locking claims a pair', () => {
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
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      rivalFrozenTurns: 0,
      surgeSteps: 2,
      draft: null,
      status: 'playing',
    };
    const state = { ...base, telegraph: computeRivalTelegraph(base) };
    expect(state.telegraph.threatenedPairId).toBe('p2');
    expect(computeDraftPreviewTelegraph(state).active).toBe(false);
    const len1 = startDraftAt(state, 1, 1);
    expect(computeDraftPreviewTelegraph(len1).active).toBe(false);

    const len2 = extendDraftTo(len1, 1, 0);
    const preview = computeDraftPreviewTelegraph(len2);
    expect(preview.active).toBe(true);
    expect(preview.pivoted).toBe(true);
    expect(preview.targetKeys).not.toContain('1,0');
    expect(preview.targetKeys).toContain('2,1');
    expect(preview.willClaimPairId).toBe('p3');
    expect(preview.willClaimGlyph).toBe('C');
    expect(preview.threatensPairId).toBe('p3');
    expect(preview.threatGlyph).toBe('C');
  });

  test('never auto-ends scarred board while PURGE charges remain (awaitingRescueDecision) and supports rescue, finishScarredBoard, or auto-resolve', () => {
    const cells = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => CELL.OPEN));
    cells[3][0] = CELL.BREACH;

    const base = {
      seed: 'rescue_window_test',
      mode: 'daily',
      difficulty: 'standard',
      size: 4,
      actLabel: 'DAILY DRIFT · 6×6',
      surgeSteps: 2,
      parMoves: 2,
      zeroToolBonus: false,
      flawlessMastery: false,
      priorDailyBonus: 0,
      bankedToolId: null,
      bankedToolLabel: null,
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
      turnsTaken: 0,
      toolsUsed: 0,
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    let s = startDraftAt(base, 0, 0);
    s = extendDraftTo(s, 0, 1);
    s = extendDraftTo(s, 0, 2);
    expect(s.claimedByRival.p2).toBe(true);
    expect(s.status).toBe('playing');
    expect(s.awaitingRescueDecision).toBe(true);
    expect(s.lastEvent?.type).toBe('rescue_window');

    // Rescue path -> Mastery
    let rescued = applyToolAt(activateTool(s, 'purge'), 3, 1);
    expect(rescued.awaitingRescueDecision).toBe(false);
    rescued = extendDraftTo(extendDraftTo(startDraftAt(rescued, 3, 1), 3, 2), 3, 3);
    expect(rescued.status).toBe('mastery');

    // Finish Scarred path
    const finishedPartial = finishScarredBoard(s);
    expect(finishedPartial.awaitingRescueDecision).toBe(false);
    expect(finishedPartial.status).toBe('complete');

    // Auto-resolve when last PURGE spent on breach instead of rescuing
    const spentElsewhere = applyToolAt(activateTool(s, 'purge'), 3, 0);
    expect(spentElsewhere.tools.purge).toBe(0);
    expect(spentElsewhere.awaitingRescueDecision).toBe(false);
    expect(spentElsewhere.status).toBe('complete');
  });

  test('dual-breach telegraphs, 1-lock PURGE breach stun, global 1-lock FREEZE, and PURGE landmark rescue', () => {
    expect(TOOL_META.purge.shortDesc).toBe(
      'Erase crimson ink, rescue a claimed landmark, or stun 1 breach for 1 lock.',
    );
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
      flawlessMastery: false,
      priorDailyBonus: 0,
      bankedToolId: null,
      bankedToolLabel: null,
      awaitingRescueDecision: false,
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
      undosUsed: 0,
      lastEvent: null,
      status: 'playing',
    };

    state = applyToolAt(activateTool(state, 'purge'), 1, 1);
    expect(state.stunnedBreaches['1,1']).toBe(1);
    expect(state.rivalFrozenTurns).toBe(0);
    const afterSurge1 = advanceRivalSurge(state);
    expect(afterSurge1.stunnedBreaches['1,1']).toBeUndefined();
    expect(afterSurge1.claimedByRival.p3).toBe(true);

    const rescued = applyToolAt(activateTool(afterSurge1, 'purge'), 3, 3);
    expect(rescued.claimedByRival.p3).toBeUndefined();
    expect(rescued.lastEvent?.type).toBe('rescue');

    const frozen = activateTool(rescued, 'freeze');
    expect(frozen.rivalFrozenTurns).toBe(1);
    const frozenAgain = activateTool(frozen, 'freeze');
    expect(frozenAgain.tools.freeze).toBe(frozen.tools.freeze);
  });

  test('persisted 3-step undoStack, pinnedPairs RETRY stability, detectDeadlock, and strict BRIDGE crossings', () => {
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
    expect(undone.lockedPaths[p0.pairId]).toBeUndefined();
    expect(undone.undosUsed).toBe(1);

    // pinnedPairs preserves canonical story pairs on RETRY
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

    // detectDeadlock + strict perpendicular BRIDGE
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

    const bridged = { ...dlState, bridges: { '2,2': true } };
    expect(canEnterCell(bridged, 'p2', 2, 2, { r: 1, c: 2 })).toBe(true);
    expect(canEnterCell(bridged, 'p2', 2, 2, { r: 2, c: 1 })).toBe(false);
    expect(isBoardStalled(dlState)).toBe(true);
    expect(handleCellTap(cancelDraft(startDraftAt(initial, initial.pairs[0].a.r, initial.pairs[0].a.c)), initial.pairs[0].a.r, initial.pairs[0].a.c).draft).toBeTruthy();
    expect(getBankedToolForDailyBonus(0).label).toBe('+1 PURGE');
  });

  test('36 bespoke standalone PRACTICE_PAIRS + 32 un-prefixed DRIFT_REVELATION_POOLS (68 total): zero boilerplate prefixes, zero Mad-Libs, zero em dashes', () => {
    expect(PRACTICE_PAIRS).toHaveLength(36);
    expect(DRIFT_REVELATION_TEMPLATES.length + PRACTICE_PAIRS.length).toBe(68);

    const forbiddenBoilerplate = /(Field cable|Vault index|Catalog slip|Case thread|Dossier match|Survey note|Annex file|Desk lamp check|Anomaly log|Harbor plat|Blotter match|Beneath "|passes under "|\([^)]+\/\s*[^)]+\):)/i;

    // Every single practice pair has unique labels, zero em dashes, zero boilerplate
    const practiceLabels = new Set();
    const practiceTruths = new Set();
    PRACTICE_PAIRS.forEach((p) => {
      expect(practiceLabels.has(p.aLabel)).toBe(false);
      expect(practiceLabels.has(p.bLabel)).toBe(false);
      expect(practiceTruths.has(p.revelation)).toBe(false);
      practiceLabels.add(p.aLabel);
      practiceLabels.add(p.bLabel);
      practiceTruths.add(p.revelation);
      expect(p.revelation).not.toContain('—');
      expect(p.revelation).not.toMatch(forbiddenBoilerplate);
      expect(p.aDetail).not.toContain('—');
      expect(p.bDetail).not.toContain('—');
    });

    // Every DRIFT_REVELATION_POOLS template is pure standalone prose (zero bracketed prefixes, zero em dashes)
    Object.values(DRIFT_REVELATION_POOLS).forEach((pool) => {
      pool.forEach((tmpl) => {
        const text = tmpl('Margot Perrin', 'November 28th');
        expect(text).not.toContain('—');
        expect(text).not.toMatch(forbiddenBoilerplate);
        expect(text.length).toBeGreaterThan(35);
      });
    });

    // formatDriftRevelation across all kinds never emits boilerplate or em dashes
    const kinds = [FRAGMENT_KIND.PLACE, FRAGMENT_KIND.PERSON, FRAGMENT_KIND.SYMBOL, FRAGMENT_KIND.PHENOMENON, null];
    kinds.forEach((ak) => {
      kinds.forEach((bk) => {
        for (let i = 0; i < 8; i += 1) {
          const text = formatDriftRevelation('Margot Perrin', 'November 28th', `s_${i}`, ak, bk);
          expect(text).not.toContain('—');
          expect(text).not.toMatch(forbiddenBoilerplate);
        }
      });
    });

    Object.values(TOOL_META).forEach((meta) => {
      expect(meta.shortDesc).not.toContain('—');
      expect(meta.label).not.toContain('—');
    });
    Object.values(STORY_EDGE_LABELS).forEach((lbl) => {
      expect(lbl).not.toContain('—');
    });
  });
});
