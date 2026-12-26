import {
  calculatePaginationParams,
  paginateNarrativeSegments,
} from '../textPagination';

describe('textPagination', () => {
  test('calculatePaginationParams accounts for narrow portrait page widths safely', () => {
    const params = calculatePaginationParams({
      pageHeight: 520,
      pageWidth: 312,
      fontSize: 16,
      lineHeight: 30,
      verticalPadding: 120,
      labelHeight: 30,
      bottomReserved: 52,
    });
    expect(params.maxLinesPerPage).toBeGreaterThanOrEqual(6);
    expect(params.charsPerLine).toBeGreaterThanOrEqual(30);
  });

  test('keeps multi-word EXAMINE phrases intact across page breaks', () => {
    const phrase = 'a compass crossed with a closed eye';
    const text =
      'Ray stood under the sodium lamp watching rain run down the slate curb. ' +
      'Inside the damp black envelope he found a compass crossed with a closed eye stamped in dark wax. ' +
      'Nothing on the Marden municipal ledger explained how the ink stayed dry in the storm.';

    // Sweep several narrow page capacities so the phrase lands right on candidate break offsets
    for (const maxLinesPerPage of [2, 3, 4]) {
      for (const charsPerLine of [30, 34, 38, 42]) {
        const pages = paginateNarrativeSegments([text], {
          maxLinesPerPage,
          charsPerLine,
          protectedPhrases: [{ phrase }],
        });
        expect(pages.length).toBeGreaterThanOrEqual(2);
        const containingPages = pages.filter((p) => p.text.toLowerCase().includes(phrase));
        expect(containingPages.length).toBe(1);
      }
    }
  });

  test('keeps protected phrases containing periods intact across sentence and page splits', () => {
    const phrase = 'St. Jude Pier';
    const text =
      'The ferry bell rang twice across the fog before midnight struck the tower. ' +
      'Everyone at St. Jude Pier pretended the water had not risen past the stone steps. ' +
      'Ray folded the telegram into his trench pocket and walked back toward the trestle.';

    const pages = paginateNarrativeSegments([text], {
      maxLinesPerPage: 2,
      charsPerLine: 36,
      protectedPhrases: [phrase],
    });

    const matches = pages.filter((p) => p.text.includes(phrase));
    expect(matches.length).toBe(1);
  });

  test('returns empty array on empty or invalid segments', () => {
    expect(paginateNarrativeSegments([])).toEqual([]);
    expect(paginateNarrativeSegments(null)).toEqual([]);
  });
});
