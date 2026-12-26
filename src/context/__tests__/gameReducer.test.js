import { gameReducer, initialState } from '../gameReducer';
import { SEASON_ONE_CASES } from '../../data/cases';
import { STATUS } from '../../utils/gameLogic';
import { createBlankProgress } from '../../storage/progressStorage';

function makeState(overrides = {}) {
  return {
    ...initialState,
    hydrationComplete: true,
    status: STATUS.IN_PROGRESS,
    selectedWords: [],
    confirmedOutliers: [],
    lockedMainWords: [],
    submissionHistory: [],
    boardLayouts: {},
    ...overrides,
  };
}

describe('gameReducer', () => {
  describe('initialState', () => {
    test('starts unhydrated in daily loading state targeting Case 1', () => {
      expect(initialState.hydrationComplete).toBe(false);
      expect(initialState.cases).toBe(SEASON_ONE_CASES);
      expect(initialState.activeCaseId).toBe(1);
      expect(initialState.attemptsRemaining).toBe(SEASON_ONE_CASES[0].attempts);
      expect(initialState.selectedWords).toEqual([]);
      expect(initialState.confirmedOutliers).toEqual([]);
      expect(initialState.lockedMainWords).toEqual([]);
      expect(initialState.submissionHistory).toEqual([]);
      expect(initialState.status).toBe(STATUS.LOADING);
      expect(initialState.mode).toBe('daily');
      expect(initialState.boardLayouts).toEqual({});
      expect(typeof initialState.lastUpdated).toBe('number');
    });
  });

  describe('HYDRATE', () => {
    test('marks hydration complete, loads persisted fields, and resets mode to daily', () => {
      const progress = {
        ...createBlankProgress(),
        streak: 4,
        solvedCaseIds: [1],
      };
      const prev = makeState({ hydrationComplete: false, mode: 'story' });
      const next = gameReducer(prev, {
        type: 'HYDRATE',
        payload: {
          progress,
          activeCaseId: 2,
          attemptsRemaining: 3,
          selectedWords: ['ALPHA'],
          confirmedOutliers: ['BETA'],
          lockedMainWords: ['GAMMA'],
          submissionHistory: [{ guess: ['BETA', 'GAMMA'], correctCount: 1, incorrectCount: 1 }],
          status: STATUS.IN_PROGRESS,
        },
      });

      expect(next.hydrationComplete).toBe(true);
      expect(next.progress).toBe(progress);
      expect(next.activeCaseId).toBe(2);
      expect(next.attemptsRemaining).toBe(3);
      expect(next.selectedWords).toEqual(['ALPHA']);
      expect(next.confirmedOutliers).toEqual(['BETA']);
      expect(next.lockedMainWords).toEqual(['GAMMA']);
      expect(next.submissionHistory).toHaveLength(1);
      expect(next.status).toBe(STATUS.IN_PROGRESS);
      expect(next.mode).toBe('daily');
    });
  });

  describe('SET_BOARD_LAYOUT', () => {
    test('stores only the active board layout to avoid retaining old grids', () => {
      const prev = makeState({ boardLayouts: { 1: [['OLD']] } });
      const grid = [
        ['A', 'B', 'C', 'D'],
        ['E', 'F', 'G', 'H'],
      ];
      const next = gameReducer(prev, {
        type: 'SET_BOARD_LAYOUT',
        payload: { caseId: 2, grid },
      });

      expect(next.boardLayouts).toEqual({ 2: grid });
      expect(next.boardLayouts[1]).toBeUndefined();
    });

    test('returns identical state when payload is missing or grid is not an array', () => {
      const prev = makeState({ boardLayouts: { 1: [['A']] } });

      expect(gameReducer(prev, { type: 'SET_BOARD_LAYOUT' })).toBe(prev);
      expect(gameReducer(prev, { type: 'SET_BOARD_LAYOUT', payload: { caseId: 0, grid: [['A']] } })).toBe(prev);
      expect(gameReducer(prev, { type: 'SET_BOARD_LAYOUT', payload: { caseId: 1, grid: 'not-an-array' } })).toBe(prev);
    });
  });

  describe('SELECT_WORD', () => {
    const regularCase = {
      id: 101,
      caseNumber: '001A',
      attempts: 4,
      board: {
        mainWords: ['LETTER', 'ENVELOPE', 'DOOR', 'INK', 'TULLY', 'COYLE'],
        outlierWords: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH'],
      },
    };

    const branchingCase = {
      id: 103,
      caseNumber: '001C',
      attempts: 5,
      board: {
        mainWords: ['ONE', 'TWO', 'THREE', 'FOUR'],
        // Base case has only 4 outliers, while merged branching board expects 8
        outlierWords: ['A1', 'A2', 'A3', 'A4'],
      },
    };

    const finaleCase = {
      id: 136,
      caseNumber: '012C',
      attempts: 4,
      board: {
        mainWords: ['ONE', 'TWO', 'THREE', 'FOUR'],
        outlierWords: ['F1', 'F2', 'F3', 'F4'],
      },
    };

    test('adds and toggles word selections on a regular case', () => {
      let state = makeState({ cases: [regularCase], activeCaseId: 101 });

      state = gameReducer(state, { type: 'SELECT_WORD', payload: 'THRESHOLD' });
      expect(state.selectedWords).toEqual(['THRESHOLD']);

      state = gameReducer(state, { type: 'SELECT_WORD', payload: 'FULTON' });
      expect(state.selectedWords).toEqual(['THRESHOLD', 'FULTON']);

      // Deselecting an already-selected word removes it
      state = gameReducer(state, { type: 'SELECT_WORD', payload: 'THRESHOLD' });
      expect(state.selectedWords).toEqual(['FULTON']);
    });

    test('ignores words that are already confirmed outliers or locked main words', () => {
      const state = makeState({
        cases: [regularCase],
        activeCaseId: 101,
        confirmedOutliers: ['THRESHOLD'],
        lockedMainWords: ['LETTER'],
      });

      expect(gameReducer(state, { type: 'SELECT_WORD', payload: 'THRESHOLD' })).toBe(state);
      expect(gameReducer(state, { type: 'SELECT_WORD', payload: 'LETTER' })).toBe(state);
    });

    test('enforces remaining outlier cap on regular cases and still permits deselection at the cap', () => {
      let state = makeState({
        cases: [regularCase],
        activeCaseId: 101,
        confirmedOutliers: ['THRESHOLD', 'FULTON'], // 2 remaining
      });

      state = gameReducer(state, { type: 'SELECT_WORD', payload: 'SILVER' });
      state = gameReducer(state, { type: 'SELECT_WORD', payload: 'GLYPH' });
      expect(state.selectedWords).toEqual(['SILVER', 'GLYPH']);

      // Third selection exceeds remaining outlier count (2)
      const capped = gameReducer(state, { type: 'SELECT_WORD', payload: 'DOOR' });
      expect(capped).toBe(state);

      // Deselecting while at the cap is still allowed
      const deselected = gameReducer(state, { type: 'SELECT_WORD', payload: 'SILVER' });
      expect(deselected.selectedWords).toEqual(['GLYPH']);
    });

    test('blocks new selections once all outliers are confirmed', () => {
      const state = makeState({
        cases: [regularCase],
        activeCaseId: 101,
        confirmedOutliers: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH'],
      });

      const next = gameReducer(state, { type: 'SELECT_WORD', payload: 'DOOR' });
      expect(next).toBe(state);
    });

    test('deduplicates duplicate/empty outlier entries when calculating selection cap', () => {
      const dupeCase = {
        id: 200,
        caseNumber: '002A',
        board: {
          outlierWords: ['ALPHA', 'ALPHA', '', null, 'BETA'],
        },
      };
      let state = makeState({ cases: [dupeCase], activeCaseId: 200 });
      state = gameReducer(state, { type: 'SELECT_WORD', payload: 'W1' });
      state = gameReducer(state, { type: 'SELECT_WORD', payload: 'W2' });
      expect(state.selectedWords).toEqual(['W1', 'W2']);

      // Only 2 unique valid outliers -> 3rd selection rejected
      expect(gameReducer(state, { type: 'SELECT_WORD', payload: 'W3' })).toBe(state);
    });

    test('allows up to 8 selections on branching C subchapters (001C–011C) and scales down with confirmed outliers', () => {
      let state = makeState({
        cases: [branchingCase],
        activeCaseId: 103,
        confirmedOutliers: ['C1', 'C2'], // 6 remaining out of 8
      });

      for (let i = 1; i <= 6; i += 1) {
        state = gameReducer(state, { type: 'SELECT_WORD', payload: `W${i}` });
      }
      expect(state.selectedWords).toHaveLength(6);

      // 7th selection exceeds 8 - 2 = 6 cap
      const blocked = gameReducer(state, { type: 'SELECT_WORD', payload: 'W7' });
      expect(blocked).toBe(state);
    });

    test('treats Chapter 12C finale as non-branching with 4-outlier cap', () => {
      let state = makeState({ cases: [finaleCase], activeCaseId: 136 });
      for (let i = 1; i <= 4; i += 1) {
        state = gameReducer(state, { type: 'SELECT_WORD', payload: `W${i}` });
      }
      expect(state.selectedWords).toHaveLength(4);
      expect(gameReducer(state, { type: 'SELECT_WORD', payload: 'W5' })).toBe(state);
    });

    test('allows selecting freely when active case has no outlierWords metadata', () => {
      const emptyCase = { id: 999, caseNumber: '002B', board: { outlierWords: [] } };
      let state = makeState({ cases: [emptyCase], activeCaseId: 999 });
      state = gameReducer(state, { type: 'SELECT_WORD', payload: 'ANYWORD' });
      expect(state.selectedWords).toEqual(['ANYWORD']);
    });
  });

  describe('SUBMIT_GUESS', () => {
    test('records attempt outcomes, clears selectedWords, and transitions to SOLVED or FAILED', () => {
      const prev = makeState({
        attemptsRemaining: 4,
        selectedWords: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH'],
      });

      const solvedState = gameReducer(prev, {
        type: 'SUBMIT_GUESS',
        payload: {
          attemptsRemaining: 3,
          confirmedOutliers: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH'],
          lockedMainWords: [],
          submissionHistory: [{ guess: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH'], correctCount: 4, incorrectCount: 0 }],
          status: STATUS.SOLVED,
        },
      });

      expect(solvedState.attemptsRemaining).toBe(3);
      expect(solvedState.confirmedOutliers).toEqual(['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH']);
      expect(solvedState.selectedWords).toEqual([]);
      expect(solvedState.status).toBe(STATUS.SOLVED);
      expect(solvedState.submissionHistory).toHaveLength(1);

      const failedState = gameReducer(prev, {
        type: 'SUBMIT_GUESS',
        payload: {
          attemptsRemaining: 0,
          confirmedOutliers: ['THRESHOLD'],
          lockedMainWords: ['DOOR', 'INK', 'LETTER'],
          submissionHistory: [{ guess: ['DOOR', 'INK', 'LETTER', 'THRESHOLD'], correctCount: 1, incorrectCount: 3 }],
          status: STATUS.FAILED,
        },
      });

      expect(failedState.attemptsRemaining).toBe(0);
      expect(failedState.lockedMainWords).toEqual(['DOOR', 'INK', 'LETTER']);
      expect(failedState.selectedWords).toEqual([]);
      expect(failedState.status).toBe(STATUS.FAILED);
    });
  });

  describe('RESET_BOARD', () => {
    test('clears board selections, locks, confirmed outliers, history, and resets status to IN_PROGRESS', () => {
      const prev = makeState({
        activeCaseId: 3,
        attemptsRemaining: 0,
        selectedWords: ['A'],
        confirmedOutliers: ['B'],
        lockedMainWords: ['C'],
        submissionHistory: [{ correctCount: 1 }],
        status: STATUS.FAILED,
        mode: 'story',
        boardLayouts: { 3: [['A', 'B']] },
      });

      const next = gameReducer(prev, {
        type: 'RESET_BOARD',
        payload: { attemptsRemaining: 5 },
      });

      expect(next.attemptsRemaining).toBe(5);
      expect(next.selectedWords).toEqual([]);
      expect(next.confirmedOutliers).toEqual([]);
      expect(next.lockedMainWords).toEqual([]);
      expect(next.submissionHistory).toEqual([]);
      expect(next.status).toBe(STATUS.IN_PROGRESS);
      // Preserves unaffected fields
      expect(next.activeCaseId).toBe(3);
      expect(next.mode).toBe('story');
      expect(next.boardLayouts).toEqual({ 3: [['A', 'B']] });
    });
  });

  describe('ADVANCE_CASE', () => {
    test('switches active case, resets board state, updates progress, and replaces board layout when provided', () => {
      const prevProgress = createBlankProgress();
      const nextProgress = { ...prevProgress, solvedCaseIds: [1] };
      const prev = makeState({
        progress: prevProgress,
        activeCaseId: 1,
        attemptsRemaining: 1,
        selectedWords: ['W1'],
        confirmedOutliers: ['O1'],
        lockedMainWords: ['M1'],
        submissionHistory: [{ correctCount: 4 }],
        status: STATUS.SOLVED,
        boardLayouts: { 1: [['OLD']] },
      });

      const next = gameReducer(prev, {
        type: 'ADVANCE_CASE',
        payload: {
          progress: nextProgress,
          activeCaseId: 2,
          attemptsRemaining: 4,
          layout: { caseId: 2, grid: [['NEW1', 'NEW2']] },
        },
      });

      expect(next.progress).toBe(nextProgress);
      expect(next.activeCaseId).toBe(2);
      expect(next.attemptsRemaining).toBe(4);
      expect(next.boardLayouts).toEqual({ 2: [['NEW1', 'NEW2']] });
      expect(next.selectedWords).toEqual([]);
      expect(next.confirmedOutliers).toEqual([]);
      expect(next.lockedMainWords).toEqual([]);
      expect(next.submissionHistory).toEqual([]);
      expect(next.status).toBe(STATUS.IN_PROGRESS);
    });

    test('preserves existing progress and boardLayouts when omitted or invalid', () => {
      const existingProgress = { ...createBlankProgress(), streak: 2 };
      const existingLayouts = { 1: [['KEEP']] };
      const prev = makeState({
        progress: existingProgress,
        boardLayouts: existingLayouts,
      });

      const next = gameReducer(prev, {
        type: 'ADVANCE_CASE',
        payload: {
          activeCaseId: 4,
          attemptsRemaining: 4,
          layout: { caseId: 4, grid: null },
        },
      });

      expect(next.progress).toBe(existingProgress);
      expect(next.boardLayouts).toBe(existingLayouts);
      expect(next.activeCaseId).toBe(4);
    });
  });

  describe('SET_STATUS, SET_MODE, UPDATE_PROGRESS, and unknown actions', () => {
    test('SET_STATUS updates status without altering board state', () => {
      const prev = makeState({ status: STATUS.LOADING, selectedWords: ['X'] });
      const next = gameReducer(prev, { type: 'SET_STATUS', payload: STATUS.SOLVED });
      expect(next.status).toBe(STATUS.SOLVED);
      expect(next.selectedWords).toEqual(['X']);
    });

    test('SET_MODE updates gameplay mode', () => {
      const prev = makeState({ mode: 'daily' });
      const next = gameReducer(prev, { type: 'SET_MODE', payload: 'story' });
      expect(next.mode).toBe('story');
    });

    test('UPDATE_PROGRESS replaces progress object', () => {
      const prev = makeState();
      const updated = { ...prev.progress, streak: 9 };
      const next = gameReducer(prev, { type: 'UPDATE_PROGRESS', payload: updated });
      expect(next.progress).toBe(updated);
      expect(next.progress.streak).toBe(9);
    });

    test('unknown action type returns exact state reference', () => {
      const prev = makeState();
      expect(gameReducer(prev, { type: 'NO_SUCH_ACTION' })).toBe(prev);
    });
  });
});
