import {
  CELL,
  DRIFT_REVELATION_POOLS,
  DRIFT_REVELATION_TEMPLATES,
  MAX_PERSISTED_UNDO,
  MAX_UNDO_HISTORY,
  PAIR_PALETTE,
  PRACTICE_PAIRS,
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
  test('scales grid size, 001A->001B escalation, 7x7 Hard Daily, unique 5-icon palette, and pairIcon', () => {
    expect(PAIR_PALETTE).toHaveLength(5);
    expect(PAIR_PALETTE[4]).toMatchObject({
      id: 'emerald',
      glyph: 'E',
      color: '#34D399',
      icon: 'key-variant',
    });
    // All 5 pair icons are strictly unique!
    expect(new Set(PAIR_PALETTE.map((p) => p.icon)).size).toBe(5);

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

  test('per-case honest tool economy: discoveredInCases tracking, smart overflow, max-5 cap, and applyFloor: false (zero phantom PURGE)', () => {
    expect(STORY_TOOL_CLUE_CAP).toBe(1);
    expect(STORY_TOOL_MAX_CAP).toBe(3);
    expect(STORY_TOOL_TOTAL_CLUE_CAP).toBe(5);

    // 1. addFragments preserves caseNumber + discoveredInCases across 001A and 001B (and keeps same-scene no-op identity!)
    let m = createBlankUnderMap();
    m = addFragments(m, [
      { label: 'Margot Perrin', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 },
    ]);
    expect(m.fragments[0].caseNumber).toBe('001A');
    expect(m.fragments[0].discoveredInCases).toEqual(['001A']);

    // Re-tapping in same scene is a strict reference-identity no-op
    const sameRef = addFragments(m, [
      { label: 'Margot Perrin', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 },
    ]);
    expect(sameRef).toBe(m);

    // CaseFileScreen (`applyFloor: false`): Clue #1 (PERSON) shows FREEZE 1 ONLY — ZERO phantom PURGE 1!
    const afterClue1NoFloor = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(afterClue1NoFloor.tools).toEqual({ bridge: 0, clear: 0, freeze: 1, purge: 0 });
    expect(afterClue1NoFloor.floorApplied).toBe(false);
    expect(afterClue1NoFloor.overflowAwards).toEqual([]);

    // UnderMapScreen (`applyFloor: true`): 0 or 1 clue applies minimal 2-tool floor (`1 freeze, 1 purge`)
    const zeroFloor = computeCaseToolDetails(createBlankUnderMap(), { caseNumber: '001A', applyFloor: true });
    expect(zeroFloor.tools).toEqual({ bridge: 0, clear: 0, freeze: 1, purge: 1 });
    expect(zeroFloor.floorApplied).toBe(true);
    const oneClueFloor = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: true });
    expect(oneClueFloor.tools).toEqual({ bridge: 0, clear: 0, freeze: 1, purge: 1 });
    expect(oneClueFloor.floorApplied).toBe(true);

    // 2. Smart overflow: 2nd PERSON clue overflows +1 into next uncharged tool (BRIDGE), NEVER wasted!
    m = addFragments(m, [
      { label: 'Sal Petrosian', kind: FRAGMENT_KIND.PERSON, caseNumber: '001A', chapter: 1 },
    ]);
    const afterClue2 = computeCaseToolDetails(m, { caseNumber: '001A', applyFloor: false });
    expect(afterClue2.tools).toEqual({ bridge: 1, clear: 0, freeze: 1, purge: 0 });
    expect(afterClue2.overflowAwards).toHaveLength(1);
    expect(afterClue2.overflowAwards[0]).toMatchObject({ fromTool: 'freeze', toTool: 'bridge' });

    // 3. Per-case scoping: entering 001B before pinning any 001B clues yields 0 raw clues (NOT stale 001A clues!)
    const fresh001B = computeCaseToolDetails(m, { caseNumber: '001B', applyFloor: false });
    expect(fresh001B.tools).toEqual({ bridge: 0, clear: 0, freeze: 0, purge: 0 });
    expect(fresh001B.caseFragmentCount).toBe(0);

    // Deepening an existing fragment in 001B records '001B' in discoveredInCases AND counts for 001B!
    m = addFragments(m, [
      { label: 'Margot Perrin', kind: FRAGMENT_KIND.PERSON, caseNumber: '001B', chapter: 1 },
    ]);
    const margot = m.fragments.find((f) => f.label === 'Margot Perrin');
    expect(margot.discoveredInCases).toEqual(['001A', '001B']);
    expect(computeToolLoadout(m, { caseNumber: '001B', applyFloor: false })).toEqual({
      bridge: 0,
      clear: 0,
      freeze: 1,
      purge: 0,
    });

    // 4. Max 5 story clue charges (1/1/1/1 + at most 1 specialty duplicate — NEVER 7-9 tool flood!)
    const richDetails = computeCaseToolDetails(makeRichMap(), { dailyBonus: 0, mode: 'story' });
    // Legacy map without caseNumber metadata still counts all fragments cleanly
    expect(richDetails.rawEarned).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 2 });
    expect(
      richDetails.tools.bridge + richDetails.tools.clear + richDetails.tools.freeze + richDetails.tools.purge,
    ).toBe(5);
    expect(richDetails.atTotalClueCap).toBe(true);
    expect(getClueToolCounts(makeRichMap())).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 2 });

    // Daily bonus adds alternating +1 purge / +1 bridge capped at STORY_TOOL_MAX_CAP = 3
    const withBonus1 = computeCaseToolDetails(makeRichMap(), { dailyBonus: 1, mode: 'story' });
    expect(withBonus1.tools).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 3 });
    expect(withBonus1.dailyBonusTool).toBe('purge');
    const withBonus2 = computeCaseToolDetails(makeRichMap(), { dailyBonus: 2, mode: 'story' });
    expect(withBonus2.tools).toEqual({ bridge: 2, clear: 1, freeze: 1, purge: 3 });

    // Daily & Practice receive standardized 1/1/1/1 kit
    expect(computeToolLoadout(makeRichMap(), { mode: 'daily' })).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
    expect(computeToolLoadout(makeRichMap(), { mode: 'practice' })).toEqual({ bridge: 1, clear: 1, freeze: 1, purge: 1 });
  });

  test('210-board stress test: 100% disjoint solvable, interior multi-exit breaches, dual telegraphs & 0-tool Turn-1 breach fairness on 001A/001B/Daily', () => {
    const map = makeRichMap();
    const configs = [
      { chapter: 1, caseNumber: '001A', mode: 'story', difficulty: 'standard', checkZeroToolFairness: true },
      { chapter: 1, caseNumber: '001B', mode: 'story', difficulty: 'standard', checkZeroToolFairness: true },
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

        const primaryBreach = state.breaches[0];
        const isPrimaryInterior = primaryBreach.r >= 1
          && primaryBreach.r <= state.size - 2
          && primaryBreach.c >= 1
          && primaryBreach.c <= state.size - 2;
        const isPrimaryCorner = (primaryBreach.r === 0 || primaryBreach.r === state.size - 1)
          && (primaryBreach.c === 0 || primaryBreach.c === state.size - 1);
        if (isPrimaryInterior) primaryInteriorCount += 1;
        if (isPrimaryCorner) primaryCornerCount += 1;

        // Zero-tool Turn-1 fairness check on 001A, 001B, and 6x6 Daily Drift:
        // breach must NOT sit within Manhattan/BFS distance <= 2 of TWO distinct pairs simultaneously!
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

        // Executing all carved routes yields Clean Mastery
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
    expect(primaryCornerCount).toBe(0);
    expect(primaryInteriorCount).toBeGreaterThanOrEqual(205);
    expect(doubleThreatViolations).toBe(0);
  });

  test('computeDraftPreviewTelegraph live-pivots crimson arrows while dragging and warns when locking claims a pair', () => {
    // 5x5 grid: Breach at (2,0) initially heads UP -> (1,0) -> (0,0) toward p2's anchor at (0,0) (dist 2, UP explored first).
    // p3's anchor sits at (2,2) (dist 2 RIGHT from breach!).
    // When player drags p1 from (1,1) -> (1,0), blocking (1,0), Crimson MUST live-pivot RIGHT to (2,1)->(2,2) to claim p3!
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
    expect(state.telegraph.targetKeys).toContain('1,0');

    // No draft -> inactive preview
    const inactive = computeDraftPreviewTelegraph(state);
    expect(inactive.active).toBe(false);
    expect(inactive.pivoted).toBe(false);

    // Length 1 draft -> still inactive
    const len1 = startDraftAt(state, 1, 1);
    expect(computeDraftPreviewTelegraph(len1).active).toBe(false);

    // Drag across (1,0) -> blocks breach's upward path to p2; rival MUST live-pivot RIGHT to (2,1)->(2,2) claiming p3!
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

    // Complete-endpoint hypothetical draft marks draft.pairId tentatively locked
    const fullDraftState = {
      ...state,
      draft: {
        pairId: 'p2',
        path: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 0, c: 3 }],
      },
    };
    const fullPreview = computeDraftPreviewTelegraph(fullDraftState);
    expect(fullPreview.active).toBe(true);
    expect(fullPreview.pivoted).toBe(true);
    expect(fullPreview.threatensPairId).toBe('p1');
    expect(fullPreview.threatGlyph).toBe('A');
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
      lastEvent: null,
      status: 'playing',
    };

    // Lock p1 -> rival claims p2 (leaving 0 active unclaimed pairs), BUT tools.purge === 1 -> MUST stay playing!
    let s = startDraftAt(base, 0, 0);
    s = extendDraftTo(s, 0, 1);
    s = extendDraftTo(s, 0, 2);
    expect(s.claimedByRival.p2).toBe(true);
    expect(s.status).toBe('playing');
    expect(s.awaitingRescueDecision).toBe(true);
    expect(s.lastEvent).toMatchObject({
      type: 'rescue_window',
      tone: 'violet',
      message: 'Last chance: spend PURGE on a red ✕ landmark to rescue it, or tap Finish Scarred.',
    });

    // Branch A: Spend PURGE on red X landmark (3,1) -> rescues Pair B, exits rescue window, and lets player reach MASTERY!
    let rescued = activateTool(s, 'purge');
    rescued = applyToolAt(rescued, 3, 1);
    expect(rescued.awaitingRescueDecision).toBe(false);
    expect(rescued.status).toBe('playing');
    expect(rescued.claimedByRival.p2).toBeUndefined();
    expect(rescued.lastEvent?.type).toBe('rescue');
    rescued = startDraftAt(rescued, 3, 1);
    rescued = extendDraftTo(rescued, 3, 2);
    rescued = extendDraftTo(rescued, 3, 3);
    expect(rescued.status).toBe('mastery');

    // Branch B: Call finishScarredBoard(s) -> clears awaitingRescueDecision & ends cleanly (settling Daily bonus since lockedCount=1!)
    const finishedPartial = finishScarredBoard(s);
    expect(finishedPartial.awaitingRescueDecision).toBe(false);
    expect(finishedPartial.status).toBe('complete');
    expect(finishedPartial.bankedToolLabel).toBe('+1 PURGE');

    // Branch B2: When 0 pairs were locked and all claimed, finishScarredBoard ends with status 'scarred' (no Daily bonus)
    const allLost = {
      ...s,
      lockedPaths: {},
      claimedByRival: { p1: true, p2: true },
    };
    const finishedScarred = finishScarredBoard(allLost);
    expect(finishedScarred.awaitingRescueDecision).toBe(false);
    expect(finishedScarred.status).toBe('scarred');
    expect(finishedScarred.bankedToolLabel).toBeNull();

    // Branch C: Spending last PURGE on the breach instead of rescuing -> tools.purge hits 0 -> auto-resolves!
    let spentElsewhere = activateTool(s, 'purge');
    spentElsewhere = applyToolAt(spentElsewhere, 3, 0);
    expect(spentElsewhere.tools.purge).toBe(0);
    expect(spentElsewhere.awaitingRescueDecision).toBe(false);
    expect(spentElsewhere.status).toBe('complete');
  });

  test('dual-breach telegraphs, rebalanced 1-lock PURGE breach stun, global 1-lock FREEZE, and PURGE landmark rescue', () => {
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
      lastEvent: null,
      status: 'playing',
    };

    const tg0 = computeRivalTelegraph(state);
    expect(tg0.breachTelegraphs).toHaveLength(2);
    expect(tg0.breachTelegraphs[0].steps.length).toBeGreaterThan(0);
    expect(tg0.breachTelegraphs[1].steps.length).toBeGreaterThan(0);
    expect(tg0.allSteps.length).toBeGreaterThanOrEqual(3);

    // PURGE on Breach 1 (1,1) stuns ONLY Breach 1 for 1 lock (does NOT set rivalFrozenTurns!)
    state = activateTool(state, 'purge');
    state = applyToolAt(state, 1, 1);
    expect(state.stunnedBreaches['1,1']).toBe(1);
    expect(state.rivalFrozenTurns).toBe(0);
    expect(getValidToolTargets(state, 'purge').has('1,1')).toBe(false);
    expect(getValidToolTargets(state, 'purge').has('4,4')).toBe(true);

    // Advance 1 rival surge: Breach 1 stays quiet (ticks 1 -> deleted!) while Breach 2 advances & claims p3!
    const afterSurge1 = advanceRivalSurge(state);
    expect(afterSurge1.stunnedBreaches['1,1']).toBeUndefined();
    expect(afterSurge1.cells[1][2]).toBe(CELL.OPEN);
    expect(afterSurge1.claimedByRival.p3).toBe(true);
    // Breach 1 is immediately awake again in telegraph for the next turn (1-lock stun!)
    const awakeB1 = afterSurge1.telegraph.breachTelegraphs.find((b) => b.breachKey === '1,1');
    expect(awakeB1.stunned).toBe(false);
    expect(awakeB1.steps.length).toBeGreaterThan(0);

    // PURGE rescues rival-claimed landmark p3 cleanly
    let rescued = activateTool(afterSurge1, 'purge');
    rescued = applyToolAt(rescued, 3, 3);
    expect(rescued.claimedByRival.p3).toBeUndefined();
    expect(rescued.cells[3][3]).toBe(CELL.OPEN);
    expect(rescued.lastEvent).toMatchObject({
      type: 'rescue',
      pairId: 'p3',
      message: 'Landmark rescued! Pair C is open again.',
    });

    // Global FREEZE caps rivalFrozenTurns at 1 and refuses stacking
    const frozen = activateTool(rescued, 'freeze');
    expect(frozen.rivalFrozenTurns).toBe(1);
    expect(frozen.telegraph.frozen).toBe(true);
    const frozenAgain = activateTool(frozen, 'freeze');
    expect(frozenAgain.rivalFrozenTurns).toBe(1);
    expect(frozenAgain.tools.freeze).toBe(frozen.tools.freeze);
    expect(frozenAgain.lastEvent?.message).toBe('The Other Reader is already frozen this turn.');
  });

  test('1-step UNDO (undoLastMove) restores locks & tools, caps stack at 5, and persists last 3 snapshots across reload', () => {
    expect(MAX_UNDO_HISTORY).toBe(5);
    expect(MAX_PERSISTED_UNDO).toBe(3);

    const initial = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001B',
      mode: 'story',
      seedSalt: 1,
    });
    expect(initial.canUndo).toBe(false);
    expect(undoLastMove(initial)).toBe(initial);

    // Perform 4 actions (3 tools + 1 pair lock) -> undoStack has 4 snapshots
    let s = { ...initial, tools: { bridge: 2, clear: 2, freeze: 2, purge: 2 } };
    const bridgeTargets = Array.from(getValidToolTargets(s, 'bridge'));
    const [b1r, b1c] = bridgeTargets[0].split(',').map(Number);
    s = activateTool(s, 'bridge');
    s = applyToolAt(s, b1r, b1c);

    const [b2r, b2c] = bridgeTargets[1].split(',').map(Number);
    s = activateTool(s, 'bridge');
    s = applyToolAt(s, b2r, b2c);

    s = activateTool(s, 'freeze');

    const p0 = s.pairs[0];
    s = startDraftAt(s, p0.a.r, p0.a.c);
    for (let i = 1; i < p0.solutionRoute.length; i += 1) {
      s = extendDraftTo(s, p0.solutionRoute[i].r, p0.solutionRoute[i].c);
    }
    expect(s.undoStack).toHaveLength(4);
    expect(s.canUndo).toBe(true);

    // Serialize & restore across reload -> preserves the last MAX_PERSISTED_UNDO (3) snapshots!
    const snapshot = serializePuzzleState(s);
    expect(snapshot.undoStack).toHaveLength(MAX_PERSISTED_UNDO);
    const restored = restorePuzzleState(JSON.stringify(snapshot));
    expect(restored).not.toBeNull();
    expect(restored.undoStack).toHaveLength(MAX_PERSISTED_UNDO);
    expect(restored.canUndo).toBe(true);
    expect(restored.lockedPaths[p0.pairId]).toBeTruthy();

    // Calling undoLastMove right after reload cleanly undoes locking p0!
    const afterUndo1 = undoLastMove(restored);
    expect(afterUndo1.lockedPaths[p0.pairId]).toBeUndefined();
    expect(afterUndo1.rivalFrozenTurns).toBe(1);
    expect(afterUndo1.undoStack).toHaveLength(2);
    expect(afterUndo1.canUndo).toBe(true);

    // Undo freeze -> restores freeze charge!
    const afterUndo2 = undoLastMove(afterUndo1);
    expect(afterUndo2.rivalFrozenTurns).toBe(0);
    expect(afterUndo2.tools.freeze).toBe(2);
    expect(afterUndo2.undoStack).toHaveLength(1);
  });

  test('pinnedPairs freezes exact canonical story pairs & layout across RETRY even after map connections update', () => {
    const map = makeRichMap();
    const initial = buildUnderMapPuzzle({
      map,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    const canonicalPairs = initial.pairs.map((p) => ({ ...p }));

    // Simulate locking Pair 0 committing its story connection onto `map.connections` before hitting RETRY
    const mutatedMap = {
      ...map,
      connections: [
        { a: initial.pairs[0].aId, b: initial.pairs[0].bId, revelation: initial.pairs[0].revelation },
      ],
    };
    const retried = buildUnderMapPuzzle({
      map: mutatedMap,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
      pinnedPairs: canonicalPairs,
    });

    expect(retried.pairs.map((p) => p.pairId)).toEqual(initial.pairs.map((p) => p.pairId));
    expect(retried.pairs.map((p) => [p.aLabel, p.bLabel])).toEqual(
      initial.pairs.map((p) => [p.aLabel, p.bLabel]),
    );
    expect(retried.pairs.map((p) => p.revelation)).toEqual(initial.pairs.map((p) => p.revelation));
    expect(retried.cells).toEqual(initial.cells);
    expect(retried.breaches).toEqual(initial.breaches);
  });

  test('detectDeadlock detects blocked pairs accurately while accounting for straight BRIDGE, CLEAR, and PURGE budgets', () => {
    const openGrid = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CELL.OPEN));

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
    expect(detectDeadlock(baseA)).toMatchObject({ deadlocked: true, blockedPairIds: ['p2'] });
    expect(detectDeadlock({ ...baseA, tools: { bridge: 1, clear: 0, freeze: 0, purge: 0 } }).deadlocked).toBe(false);

    // 90-degree corner box cannot be bridged even with max tools
    const cornerBoxState = {
      ...baseA,
      pairs: [
        { pairId: 'p1', glyph: 'A', a: { r: 0, c: 1 }, b: { r: 1, c: 0 } },
        { pairId: 'p2', glyph: 'B', a: { r: 0, c: 0 }, b: { r: 4, c: 4 } },
      ],
      lockedPaths: { p1: [{ r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 0 }] },
      tools: { bridge: 3, clear: 3, freeze: 3, purge: 3 },
    };
    expect(detectDeadlock(cornerBoxState).deadlocked).toBe(true);

    // Single vs double barricade wall with CLEAR budget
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
  });

  test('enforces strict perpendicular crossings on straight segments for BRIDGE', () => {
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
    expect(getPathAxisAt(p1Path, 2, 1)).toBe('horizontal');
    expect(getPathAxisAt(p1Path, 2, 3)).toBe('corner');
    expect(getPathAxisAt(p1Path, 3, 3)).toBe('vertical');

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
      awaitingRescueDecision: false,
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

    expect(getLockedPathAxisAt(state, 2, 3)).toBe('corner');
    const bridgeTargets = getValidToolTargets(state, 'bridge');
    expect(bridgeTargets.has('2,2')).toBe(true);
    expect(bridgeTargets.has('2,3')).toBe(false);

    state = activateTool(state, 'bridge');
    state = applyToolAt(state, 2, 2);
    state = activateTool(state, 'bridge');
    state = applyToolAt(state, 2, 1);

    expect(canEnterCell(state, 'p2', 2, 2, { r: 2, c: 1 })).toBe(false);
    expect(canEnterCell(state, 'p2', 2, 2, { r: 1, c: 2 })).toBe(true);

    let d = startDraftAt(state, 0, 2);
    d = extendDraftTo(d, 1, 2);
    d = extendDraftTo(d, 2, 2);
    expect(extendDraftTo(d, 2, 1)).toBe(d);
    expect(extendDraftTo(d, 2, 3)).toBe(d);

    const swiped = extendDraftTo(extendDraftTo(d, 1, 2), 3, 2);
    const finished = extendDraftTo(swiped, 4, 2);
    expect(finished.status).toBe('mastery');
  });

  test('drag/tap routing, CLEAR, Rival Containment, and Daily par/bonus metadata work cleanly', () => {
    const state = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    const route = state.pairs[0].solutionRoute;
    let s = startDraftAt(state, route[0].r, route[0].c);
    s = extendDraftTo(s, route[1].r, route[1].c);
    s = extendDraftTo(s, route[2].r, route[2].c);
    s = extendDraftTo(s, route[1].r, route[1].c);
    expect(s.draft.path).toHaveLength(2);
    s = cancelDraft(s);
    for (let i = 0; i < route.length; i += 1) {
      s = handleCellTap(s, route[i].r, route[i].c);
    }
    expect(s.lockedPaths[state.pairs[0].pairId]).toHaveLength(route.length);

    // CLEAR shatters barricades
    const clearBase = { ...state, tools: { bridge: 1, clear: 1, freeze: 1, purge: 1 } };
    const [cr, cc] = Array.from(getValidToolTargets(clearBase, 'clear'))[0].split(',').map(Number);
    const cleared = applyToolAt(activateTool(clearBase, 'clear'), cr, cc);
    expect(cleared.cells[cr][cc]).toBe(CELL.OPEN);

    // True Rival Containment vs finished board
    const containedState = {
      size: 4,
      cells: [
        [CELL.BREACH, CELL.OPEN, CELL.OPEN, CELL.OPEN],
        [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
        [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
        [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
      ],
      pairs: [
        { pairId: 'p1', a: { r: 0, c: 1 }, b: { r: 1, c: 0 } },
        { pairId: 'p2', a: { r: 3, c: 0 }, b: { r: 3, c: 3 } },
      ],
      lockedPaths: { p1: [{ r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 0 }] },
      claimedByRival: {},
      bridges: {},
      tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
      rivalFrozenTurns: 0,
      surgeSteps: 2,
      status: 'playing',
    };
    expect(computeRivalTelegraph(containedState).contained).toBe(true);
    expect(isBoardStalled(containedState)).toBe(false);
    expect(computeRivalTelegraph({ ...containedState, status: 'mastery' }).contained).toBe(false);

    // Daily parMoves, zeroToolBonus, and bankedToolLabel
    const daily0 = buildUnderMapPuzzle({
      map: makeRichMap({ pendingProbeBonus: 0 }),
      chapter: 1,
      caseNumber: '2026-12-27',
      mode: 'daily',
      seedSalt: 0,
    });
    let sim = { ...daily0, rivalFrozenTurns: 10 };
    daily0.pairs.forEach((pair) => {
      sim = startDraftAt(sim, pair.a.r, pair.a.c);
      for (let i = 1; i < pair.solutionRoute.length; i += 1) {
        sim = extendDraftTo(sim, pair.solutionRoute[i].r, pair.solutionRoute[i].c);
      }
    });
    expect(sim.status).toBe('mastery');
    expect(sim.zeroToolBonus).toBe(true);
    expect(sim.bankedToolLabel).toBe('+1 PURGE');
    expect(getBankedToolForDailyBonus(0)).toMatchObject({ toolId: 'purge', label: '+1 PURGE' });
    expect(getBankedToolForDailyBonus(1)).toMatchObject({ toolId: 'bridge', label: '+1 BRIDGE' });
  });

  test('24 bespoke standalone PRACTICE_PAIRS + 32 dossier-note truths (56 total) have zero Mad-Libs and zero em dashes', () => {
    expect(PRACTICE_PAIRS).toHaveLength(24);
    expect(DRIFT_REVELATION_TEMPLATES.length + PRACTICE_PAIRS.length).toBeGreaterThanOrEqual(40);

    // Every single practice landmark label is unique and has zero em dashes
    const practiceLabels = new Set();
    PRACTICE_PAIRS.forEach((p) => {
      expect(practiceLabels.has(p.aLabel)).toBe(false);
      expect(practiceLabels.has(p.bLabel)).toBe(false);
      practiceLabels.add(p.aLabel);
      practiceLabels.add(p.bLabel);
      expect(p.revelation).not.toContain('—');
      expect(p.aDetail).not.toContain('—');
      expect(p.bDetail).not.toContain('—');
    });

    // Zero quote-in-sentence Mad-Libs across all kinds & unknown labels
    const forbiddenMadLibs = /(Beneath "|passes under "|alley linking "|mention "|Whenever ")/i;
    const samplePairs = [
      ['Margot Perrin', 'November 28th', FRAGMENT_KIND.PERSON, FRAGMENT_KIND.SYMBOL],
      ['November 28th', 'A seal that was never warm', FRAGMENT_KIND.SYMBOL, FRAGMENT_KIND.SYMBOL],
      ['Wrong Rain', 'November 28th', FRAGMENT_KIND.PHENOMENON, FRAGMENT_KIND.SYMBOL],
      ['Fulton Exchange', 'Drowned Arcade', FRAGMENT_KIND.PLACE, FRAGMENT_KIND.PLACE],
      ['Unknown Lead A', 'Unknown Lead B', null, null],
    ];
    samplePairs.forEach(([a, b, ak, bk]) => {
      for (let i = 0; i < 30; i += 1) {
        const text = formatDriftRevelation(a, b, `seed_${i}`, ak, bk);
        expect(text).not.toMatch(forbiddenMadLibs);
        expect(text).not.toContain('—');
        expect(text).toContain(a);
        expect(text).toContain(b);
      }
    });

    Object.values(TOOL_META).forEach((meta) => {
      expect(meta.shortDesc).not.toContain('—');
      expect(meta.label).not.toContain('—');
    });

    const pairs = selectBoardPairs(makeRichMap(), { targetPairs: 5, mode: 'practice', seed: 'noir_check' });
    expect(pairs).toHaveLength(5);
    const seenTruths = new Set();
    pairs.forEach((p) => {
      expect(p.revelation).not.toContain('—');
      expect(p.revelation).not.toMatch(forbiddenMadLibs);
      expect(seenTruths.has(p.revelation)).toBe(false);
      seenTruths.add(p.revelation);
    });
  });

  test('serializePuzzleState & restorePuzzleState clamp tampered values and reject corrupted saves', () => {
    const initial = buildUnderMapPuzzle({
      map: makeRichMap(),
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    const b0 = initial.breaches[0];
    const bk0 = cellKey(b0.r, b0.c);
    let mid = activateTool(initial, 'purge');
    mid = applyToolAt(mid, b0.r, b0.c);
    expect(mid.stunnedBreaches[bk0]).toBe(1);

    const snapshot = serializePuzzleState(mid);
    const tampered = restorePuzzleState({
      ...snapshot,
      rivalFrozenTurns: 9,
      stunnedBreaches: { [bk0]: 99 },
    });
    expect(tampered.rivalFrozenTurns).toBe(1);
    expect(tampered.stunnedBreaches[bk0]).toBe(1);
    expect(tampered.pairs[0].pairIcon).toBe(PAIR_PALETTE[0].icon);

    expect(restorePuzzleState(null)).toBeNull();
    expect(restorePuzzleState('{bad json')).toBeNull();
    expect(restorePuzzleState({ version: 99, size: 5, cells: [], pairs: [] })).toBeNull();
    expect(serializePuzzleState(null)).toBeNull();
  });
});
