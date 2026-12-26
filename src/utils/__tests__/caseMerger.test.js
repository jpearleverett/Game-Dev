const mockGetStoryEntryAsync = jest.fn();
const mockGetBranchingOutlierSetsAsync = jest.fn();

jest.mock('../../data/storyContent', () => {
  const actual = jest.requireActual('../../data/storyContent');
  return {
    ...actual,
    getStoryEntryAsync: (...args) => mockGetStoryEntryAsync(...args),
  };
});

jest.mock('../../data/dynamicBranchingOutliers', () => ({
  getBranchingOutlierSetsAsync: (...args) => mockGetBranchingOutlierSetsAsync(...args),
}));

import { mergeCaseWithStory, mergeCaseWithStoryAsync } from '../caseMerger';
import { ROOT_PATH_KEY } from '../../data/storyContent';

function makeBaseCase(overrides = {}) {
  return {
    id: 1,
    caseNumber: '001A',
    title: 'Base Static Title',
    attempts: 4,
    narrative: ['Base narrative paragraph.'],
    bridgeText: ['Base bridge text.'],
    briefing: {
      summary: 'Base briefing summary.',
      objectives: ['Base objective 1'],
    },
    board: {
      mainWords: ['LETTER', 'ENVELOPE', 'DOOR', 'INK'],
      outlierWords: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH'],
    },
    clueSummaries: {
      main: 'Base main clue summary.',
      outliers: {
        THRESHOLD: 'Base threshold description.',
      },
    },
    ...overrides,
  };
}

describe('caseMerger', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('mergeCaseWithStory (sync)', () => {
    test('returns null when baseCase is null or undefined', () => {
      expect(mergeCaseWithStory(null, {}, jest.fn())).toBeNull();
      expect(mergeCaseWithStory(undefined, {}, jest.fn())).toBeNull();
    });

    test('merges story metadata with correct precedence for title, briefing, narrative, bridgeText, previously, and evidenceBoard', () => {
      const baseCase = makeBaseCase();
      const storyMeta = {
        title: 'The Letter He Never Wrote',
        narrative: 'Rain beat against the third-floor glass above Tully\'s.',
        bridgeText: 'Ray folded the black envelope into his coat.',
        previously: 'Previously in Marden...',
        briefing: {
          summary: 'Generated briefing summary overrides base.',
          extraField: 'Preserved extra briefing metadata',
        },
        evidenceBoard: {
          polaroids: [{ id: 'p1', title: 'BLACK ENVELOPE' }],
        },
        fragments: [{ id: 'f1', label: 'cold red wax', kind: 'symbol' }],
        relations: [{ id: 'r1', fragments: ['f1', 'f2'], revelation: 'The ink is a rule.' }],
        decision: { prompt: 'What do you believe?', options: [{ key: 'A', title: 'Map it' }] },
      };
      const getStoryEntryFn = jest.fn(() => storyMeta);

      const merged = mergeCaseWithStory(baseCase, null, getStoryEntryFn);

      expect(getStoryEntryFn).toHaveBeenCalledWith('001A', ROOT_PATH_KEY);
      expect(merged.title).toBe('The Letter He Never Wrote');
      expect(merged.narrative).toEqual([storyMeta.narrative]);
      expect(merged.bridgeText).toEqual([storyMeta.bridgeText]);
      expect(merged.previously).toBe('Previously in Marden...');
      expect(merged.briefing).toEqual({
        summary: 'Generated briefing summary overrides base.',
        objectives: ['Base objective 1'],
        extraField: 'Preserved extra briefing metadata',
      });
      expect(merged.evidenceBoard).toEqual(storyMeta.evidenceBoard);
      expect(merged.storyMeta).toBe(storyMeta);
      expect(merged.storyMeta.fragments).toEqual(storyMeta.fragments);
      expect(merged.storyMeta.relations).toEqual(storyMeta.relations);
      expect(merged.storyDecision).toEqual(storyMeta.decision);
      expect(merged.board.profile).toEqual(
        expect.objectContaining({ chapter: 1, subchapter: 1, columns: 4, rows: 4, outlierTarget: 4, branching: false }),
      );
      // Must not mutate baseCase
      expect(baseCase.title).toBe('Base Static Title');
    });

    test('preserves baseCase title, narrative, and bridgeText when storyMeta omits them or uses "Untitled"', () => {
      const baseCase = makeBaseCase({ title: 'Kept Static Title' });
      const getStoryEntryFn = jest.fn(() => ({
        title: 'Untitled',
      }));

      const merged = mergeCaseWithStory(baseCase, null, getStoryEntryFn);

      expect(merged.title).toBe('Kept Static Title');
      expect(merged.narrative).toEqual(['Base narrative paragraph.']);
      expect(merged.bridgeText).toEqual(['Base bridge text.']);
      expect(merged.storyDecision).toBeNull();
    });

    test('falls back to getCaseNumberById when baseCase.caseNumber is absent', () => {
      const baseCase = makeBaseCase({ id: 1, caseNumber: undefined });
      const getStoryEntryFn = jest.fn(() => null);

      const merged = mergeCaseWithStory(baseCase, null, getStoryEntryFn);

      expect(getStoryEntryFn).toHaveBeenCalledWith('001A', ROOT_PATH_KEY);
      expect(merged.board.profile.chapter).toBe(1);
      expect(merged.board.profile.subchapter).toBe(1);
    });

    test('merges static BRANCHING_OUTLIER_SETS for decision subchapters (001C) and flattens outliers + clue summaries', () => {
      const baseCase = makeBaseCase({
        id: 3,
        caseNumber: '001C',
        title: 'First Threshold',
      });

      const merged = mergeCaseWithStory(baseCase, { chapter: 1, currentPathKey: 'ROOT' }, null);

      expect(merged.board.profile).toEqual(
        expect.objectContaining({ chapter: 1, subchapter: 3, columns: 4, rows: 5, outlierTarget: 8, branching: true }),
      );
      expect(merged.board.branchingOutlierSets).toHaveLength(2);
      expect(merged.board.outlierWords).toEqual([
        'CAREFUL', 'RECORDS', 'VERIFY', 'SURVEY',
        'DIRECT', 'DOORWAY', 'ACTION', 'VENTURE',
      ]);
      expect(merged.clueSummaries.main).toBe('Base main clue summary.');
      expect(merged.clueSummaries.outliers.THRESHOLD).toBe('Base threshold description.');
      expect(merged.clueSummaries.outliers.CAREFUL).toContain('methodical');
      expect(merged.clueSummaries.outliers.VENTURE).toContain('direct');
    });

    test('resolves path-specific BRANCHING_OUTLIER_SETS and falls back to ROOT when path key is unknown', () => {
      const baseCase = makeBaseCase({ id: 6, caseNumber: '002C' });
      const mergedKnown = mergeCaseWithStory(
        baseCase,
        { chapter: 2, currentPathKey: 'A', pathHistory: { 2: 'A' } },
        null,
      );
      expect(mergedKnown.board.outlierWords).toEqual([
        'ERASED', 'LEDGER', 'PLAT', 'BURIED',
        'SHIFTED', 'COMPASS', 'SEAM', 'GROUND',
      ]);

      const mergedUnknownPath = mergeCaseWithStory(
        baseCase,
        { chapter: 2, currentPathKey: 'UNSEEN_PATH', pathHistory: { 2: 'UNSEEN_PATH' } },
        null,
      );
      expect(mergedUnknownPath.board.outlierWords).toHaveLength(8);
    });

    test('applies storyMeta.board overrides for non-branching narrative variants', () => {
      const baseCase = makeBaseCase({ id: 4, caseNumber: '002A' });
      const getStoryEntryFn = jest.fn(() => ({
        title: 'The Second Map',
        board: {
          mainWords: ['PLAT', 'STREET', 'SEWER', 'DEED'],
          outlierWords: ['NINETEEN', 'BLANK', 'SHIFT', 'COMPASS'],
        },
      }));

      const merged = mergeCaseWithStory(baseCase, null, getStoryEntryFn);
      expect(merged.board.mainWords).toEqual(['PLAT', 'STREET', 'SEWER', 'DEED']);
      expect(merged.board.outlierWords).toEqual(['NINETEEN', 'BLANK', 'SHIFT', 'COMPASS']);
    });

    test('resolves pathDecisions in both Array and Object formats with fallback chain', () => {
      const baseCase = makeBaseCase({ id: 3, caseNumber: '001C' });

      // Array format — exact match on secondChoice
      const arrayMeta = {
        pathDecisions: [
          { pathKey: '1A-2A', prompt: 'Default A-A' },
          { pathKey: '1B-2C', prompt: 'Matched B-C' },
        ],
      };
      const matchedArray = mergeCaseWithStory(
        baseCase,
        { branchingChoices: [{ caseNumber: '001C', secondChoice: '1B-2C' }] },
        () => arrayMeta,
      );
      expect(matchedArray.storyDecision).toEqual({ pathKey: '1B-2C', prompt: 'Matched B-C' });

      // Array format — falls back to '1A-2A', then index 0
      const fallback1A2A = mergeCaseWithStory(
        baseCase,
        { branchingChoices: [{ caseNumber: '001C', secondChoice: '1C-2C' }] },
        () => arrayMeta,
      );
      expect(fallback1A2A.storyDecision).toEqual({ pathKey: '1A-2A', prompt: 'Default A-A' });

      const fallbackFirst = mergeCaseWithStory(
        baseCase,
        { branchingChoices: [] },
        () => ({ pathDecisions: [{ pathKey: '1C-2A', prompt: 'Only entry' }] }),
      );
      expect(fallbackFirst.storyDecision).toEqual({ pathKey: '1C-2A', prompt: 'Only entry' });

      const emptyArray = mergeCaseWithStory(baseCase, {}, () => ({ pathDecisions: [] }));
      expect(emptyArray.storyDecision).toBeNull();

      // Object map format — exact match, 1A-2A fallback, and null fallback
      const objMeta = {
        pathDecisions: {
          '1A-2A': { prompt: 'Obj default' },
          '1A-2B': { prompt: 'Obj matched' },
        },
      };
      const matchedObj = mergeCaseWithStory(
        baseCase,
        { branchingChoices: [{ caseNumber: '001C', secondChoice: '1A-2B' }] },
        () => objMeta,
      );
      expect(matchedObj.storyDecision).toEqual({ prompt: 'Obj matched' });

      const fallbackObj = mergeCaseWithStory(
        baseCase,
        { branchingChoices: [{ caseNumber: '001C', secondChoice: '1Z-2Z' }] },
        () => objMeta,
      );
      expect(fallbackObj.storyDecision).toEqual({ prompt: 'Obj default' });

      const missingObj = mergeCaseWithStory(
        baseCase,
        { branchingChoices: [] },
        () => ({ pathDecisions: { '1C-2C': { prompt: 'Unmatched' } } }),
      );
      expect(missingObj.storyDecision).toBeNull();
    });
  });

  describe('mergeCaseWithStoryAsync', () => {
    test('returns null when baseCase is null or undefined', async () => {
      await expect(mergeCaseWithStoryAsync(null, {}, jest.fn())).resolves.toBeNull();
      await expect(mergeCaseWithStoryAsync(undefined, {}, jest.fn())).resolves.toBeNull();
    });

    test('uses sync getStoryEntryFn and static branching sets for Chapter 1A (non-dynamic)', async () => {
      const baseCase = makeBaseCase({ id: 1, caseNumber: '001A' });
      const getStoryEntryFn = jest.fn(() => ({
        title: 'The Letter He Never Wrote',
        narrative: 'Static 1A prose.',
      }));

      const merged = await mergeCaseWithStoryAsync(baseCase, null, getStoryEntryFn);

      expect(getStoryEntryFn).toHaveBeenCalledWith('001A', ROOT_PATH_KEY);
      expect(mockGetStoryEntryAsync).not.toHaveBeenCalled();
      expect(mockGetBranchingOutlierSetsAsync).not.toHaveBeenCalled();
      expect(merged.title).toBe('The Letter He Never Wrote');
      expect(merged.narrative).toEqual(['Static 1A prose.']);
    });

    test('loads dynamically generated story metadata and branching outlier sets for Chapters 2–12', async () => {
      const baseCase = makeBaseCase({
        id: 6,
        caseNumber: '002C',
        title: 'Static Fallback Title',
        briefing: undefined,
      });

      mockGetStoryEntryAsync.mockResolvedValueOnce({
        title: 'The Second Map — Threshold',
        narrative: 'Generated dynamic narrative for 002C.',
        bridgeText: 'Generated bridge.',
        previously: 'After Fulton Exchange...',
        briefing: { summary: 'Dynamic briefing' },
        evidenceBoard: { polaroids: [{ id: 'dyn-1', title: 'SHEET 19' }] },
        fragments: [{ id: 'frag-sheet', label: 'Sheet Nineteen', kind: 'place' }],
        relations: [{ id: 'rel-1', fragments: ['frag-sheet', 'frag-seal'], revelation: 'Marden was drawn twice.' }],
        pathDecisions: [
          { pathKey: '1A-2B', prompt: 'Seal belief for 1A-2B' },
        ],
      });

      mockGetBranchingOutlierSetsAsync.mockResolvedValueOnce({
        sets: [
          { optionKey: 'A', words: ['DYN1', 'DYN2', 'DYN3', 'DYN4'], descriptions: { DYN1: 'Dynamic desc 1' } },
          { optionKey: 'B', words: ['DYN5', 'DYN6', 'DYN7', 'DYN8'], descriptions: { DYN8: 'Dynamic desc 8' } },
        ],
      });

      const merged = await mergeCaseWithStoryAsync(
        baseCase,
        {
          chapter: 2,
          currentPathKey: 'A',
          pathHistory: { 2: 'A' },
          branchingChoices: [{ caseNumber: '002C', secondChoice: '1A-2B' }],
        },
        jest.fn(),
      );

      expect(mockGetStoryEntryAsync).toHaveBeenCalledWith('002C', 'A');
      expect(mockGetBranchingOutlierSetsAsync).toHaveBeenCalledWith('002C', 'A');
      expect(merged.title).toBe('The Second Map — Threshold');
      expect(merged.narrative).toEqual(['Generated dynamic narrative for 002C.']);
      expect(merged.bridgeText).toEqual(['Generated bridge.']);
      expect(merged.previously).toBe('After Fulton Exchange...');
      expect(merged.briefing).toEqual({ summary: 'Dynamic briefing' });
      expect(merged.evidenceBoard.polaroids).toHaveLength(1);
      expect(merged.storyMeta.fragments).toHaveLength(1);
      expect(merged.storyMeta.relations).toHaveLength(1);
      expect(merged.storyDecision).toEqual({ pathKey: '1A-2B', prompt: 'Seal belief for 1A-2B' });
      expect(merged.board.outlierWords).toEqual([
        'DYN1', 'DYN2', 'DYN3', 'DYN4',
        'DYN5', 'DYN6', 'DYN7', 'DYN8',
      ]);
      expect(merged.clueSummaries.outliers.DYN1).toBe('Dynamic desc 1');
      expect(merged.clueSummaries.outliers.DYN8).toBe('Dynamic desc 8');
    });

    test('falls back cleanly to baseCase and storyMeta.board when dynamic lookups return null', async () => {
      const baseCase = makeBaseCase({ id: 4, caseNumber: '002A', title: 'Base 2A' });
      mockGetStoryEntryAsync.mockResolvedValueOnce(null);
      mockGetBranchingOutlierSetsAsync.mockResolvedValueOnce(null);

      const mergedNull = await mergeCaseWithStoryAsync(baseCase, null, null);
      expect(mergedNull.title).toBe('Base 2A');
      expect(mergedNull.board.outlierWords).toEqual(baseCase.board.outlierWords);
      expect(mergedNull.storyMeta).toBeUndefined();

      // Dynamic chapter with storyMeta.board but no branching sets
      mockGetStoryEntryAsync.mockResolvedValueOnce({
        title: 'Untitled',
        board: { outlierWords: ['OVERRIDE1', 'OVERRIDE2', 'OVERRIDE3', 'OVERRIDE4'] },
        decision: { prompt: 'Fallback decision' },
      });
      mockGetBranchingOutlierSetsAsync.mockResolvedValueOnce(null);

      const mergedBoard = await mergeCaseWithStoryAsync(baseCase, null, null);
      expect(mergedBoard.title).toBe('Base 2A'); // 'Untitled' does not overwrite base title
      expect(mergedBoard.board.outlierWords).toEqual(['OVERRIDE1', 'OVERRIDE2', 'OVERRIDE3', 'OVERRIDE4']);
      expect(mergedBoard.storyDecision).toEqual({ prompt: 'Fallback decision' });
    });

    test('resolves object-map pathDecisions in mergeCaseWithStoryAsync and handles static branching fallback', async () => {
      const baseCase = makeBaseCase({ id: 6, caseNumber: '002C' });
      mockGetStoryEntryAsync.mockResolvedValueOnce({
        title: 'Path Map Test',
        pathDecisions: {
          '1A-2A': { prompt: 'Async default decision' },
          '1B-2A': { prompt: 'Async matched decision' },
        },
      });
      mockGetBranchingOutlierSetsAsync.mockResolvedValueOnce(null);

      const matched = await mergeCaseWithStoryAsync(
        baseCase,
        { branchingChoices: [{ caseNumber: '002C', secondChoice: '1B-2A' }] },
        null,
      );
      expect(matched.storyDecision).toEqual({ prompt: 'Async matched decision' });

      mockGetStoryEntryAsync.mockResolvedValueOnce({
        pathDecisions: { '1A-2A': { prompt: 'Async default decision' } },
      });
      mockGetBranchingOutlierSetsAsync.mockResolvedValueOnce(null);
      const fallback = await mergeCaseWithStoryAsync(
        baseCase,
        { branchingChoices: [{ caseNumber: '002C', secondChoice: '1Z-2Z' }] },
        null,
      );
      expect(fallback.storyDecision).toEqual({ prompt: 'Async default decision' });
    });
  });
});
