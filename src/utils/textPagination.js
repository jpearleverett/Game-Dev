// Default fallback values (will be overridden by dynamic calculation)
const DEFAULT_MAX_LINES = 12;
const DEFAULT_CHARS_PER_LINE = 40;

// Monospace font character width is approximately 0.6x the font size
const MONOSPACE_CHAR_WIDTH_RATIO = 0.6;

/**
 * Calculates pagination parameters based on page layout and typography.
 * This ensures text is paginated to fit the actual available space without cutoff.
 *
 * @param {Object} params - Layout parameters
 * @param {number} params.pageHeight - Total page height in pixels
 * @param {number} params.pageWidth - Available content width in pixels
 * @param {number} params.fontSize - Font size in pixels
 * @param {number} params.lineHeight - Line height in pixels
 * @param {number} params.verticalPadding - Total vertical padding (top + bottom)
 * @param {number} params.labelHeight - Height reserved for journal entry label
 * @param {number} params.bottomReserved - Height reserved for page stamp and extra padding
 * @returns {Object} { maxLinesPerPage, charsPerLine }
 */
export function calculatePaginationParams({
  pageHeight,
  pageWidth,
  fontSize,
  lineHeight,
  verticalPadding = 0,
  labelHeight = 24,
  bottomReserved = 60,
}) {
  // Calculate available height for text content
  const availableHeight = pageHeight - verticalPadding - labelHeight - bottomReserved;

  // Calculate max lines that fit - use full capacity since we'll fill to the line
  const maxLinesPerPage = Math.max(6, Math.floor(availableHeight / lineHeight));

  // Calculate characters per line based on available width and monospace font
  const charWidth = fontSize * MONOSPACE_CHAR_WIDTH_RATIO;
  // Use full width - React Native will handle actual wrapping
  const effectiveWidth = pageWidth * 0.95;
  const charsPerLine = Math.max(30, Math.floor(effectiveWidth / charWidth));

  return { maxLinesPerPage, charsPerLine };
}

/**
 * Estimates how many visual lines text will take when rendered.
 * This is an approximation - React Native does the actual wrapping.
 */
function estimateLines(text, charsPerLine) {
  if (!text || charsPerLine <= 0) return 0;
  return Math.max(1, Math.ceil(text.length / charsPerLine));
}

/**
 * Detects and removes duplicate content from text.
 * Handles patterns like: "...sentence. ike taffy. Jack... sentence. Jack..."
 * where "ike taffy" is a corrupted fragment (missing "l" from "like taffy")
 * followed by duplicate sentences.
 */
function removeDuplicateContent(text) {
  if (!text || text.length < 100) return text;

  // Look for repeated sentence patterns - a sentence appearing twice indicates duplication
  const sentences = text.match(/[^.!?]*[.!?]+/g);
  if (!sentences || sentences.length < 4) return text;

  // Check each sentence to see if it appears more than once
  const seen = new Map();
  for (const sentence of sentences) {
    const normalized = sentence.trim().toLowerCase();
    if (normalized.length > 20) { // Only check substantial sentences
      if (seen.has(normalized)) {
        // Found duplicate - find where duplication starts and truncate
        const trimmedSentence = sentence.trim();
        const firstOccurrence = text.indexOf(trimmedSentence);
        const secondOccurrence = text.indexOf(trimmedSentence, firstOccurrence + trimmedSentence.length);

        if (secondOccurrence > firstOccurrence) {
          // Look backwards from secondOccurrence to find the last complete sentence
          // This catches corrupted fragments like "ike taffy." before the duplicate
          const textBeforeDupe = text.slice(0, secondOccurrence);

          // Find the last sentence ending that's part of the ORIGINAL content
          // (not a corrupted fragment). We identify this by finding the last
          // sentence ending that's followed by a word that appears naturally
          // in the first half of the text.
          //
          // Simple heuristic: find the last ". " or "! " or "? " and check if
          // what follows could be a corrupted start
          let truncateAt = secondOccurrence;

          // Look for sentence endings in the ~100 chars before the duplicate
          const searchStart = Math.max(0, secondOccurrence - 100);
          const searchRegion = text.slice(searchStart, secondOccurrence);

          // Find all sentence endings in this region
          const endingMatches = [...searchRegion.matchAll(/[.!?]\s+/g)];

          if (endingMatches.length > 0) {
            // Check the last few sentence endings
            for (let i = endingMatches.length - 1; i >= 0; i--) {
              const match = endingMatches[i];
              const endPos = searchStart + match.index + 1; // Position after the punctuation

              // Check what comes after this ending
              const afterEnding = text.slice(endPos, secondOccurrence).trim();

              // If what comes after is short (< 50 chars) and contains a period,
              // it's likely a corrupted fragment like "ike taffy."
              if (afterEnding.length < 50 && afterEnding.includes('.')) {
                // This looks like: "good sentence. corrupted fragment. Duplicate..."
                // Truncate after the good sentence
                truncateAt = endPos;
                break;
              }

              // If what comes after doesn't start with a capital letter (corrupted),
              // truncate here
              if (afterEnding.length > 0 && !/^[A-Z]/.test(afterEnding)) {
                truncateAt = endPos;
                break;
              }
            }
          }

          return text.slice(0, truncateAt).trim();
        }
      }
      seen.set(normalized, true);
    }
  }

  return text;
}

/**
 * Normalize an optional list of protected phrases (strings or { phrase } objects)
 * into unique lowercase strings sorted longest-first.
 */
function normalizeProtectedPhrases(protectedPhrases) {
  if (!Array.isArray(protectedPhrases) || protectedPhrases.length === 0) {
    return [];
  }
  const seen = new Set();
  const list = [];
  for (const entry of protectedPhrases) {
    const raw = typeof entry === 'string' ? entry : entry?.phrase;
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      list.push(lower);
    }
  }
  return list.sort((a, b) => b.length - a.length);
}

/**
 * Find all [start, end) character intervals in `text` matched by any protected phrase.
 */
function findProtectedSpans(text, normalizedPhrases) {
  if (!text || !normalizedPhrases || normalizedPhrases.length === 0) {
    return [];
  }
  const lowerText = text.toLowerCase();
  const spans = [];
  for (const phrase of normalizedPhrases) {
    let idx = 0;
    while (idx < lowerText.length) {
      const pos = lowerText.indexOf(phrase, idx);
      if (pos === -1) break;
      spans.push({ start: pos, end: pos + phrase.length });
      idx = pos + 1;
    }
  }
  if (spans.length <= 1) return spans;
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [spans[0]];
  for (let i = 1; i < spans.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = spans[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

function enclosingProtectedSpan(index, spans) {
  for (let i = 0; i < spans.length; i += 1) {
    if (spans[i].start < index && index < spans[i].end) {
      return spans[i];
    }
  }
  return null;
}

/**
 * Splits text into sentences, preserving sentence endings and never splitting
 * inside a protected phrase (e.g. "St. Jude Pier").
 */
function splitIntoSentences(text, normalizedPhrases = []) {
  // First, remove any duplicate content that may have been introduced
  const cleanedText = removeDuplicateContent(text);
  const protectedSpans = findProtectedSpans(cleanedText, normalizedPhrases);

  const sentences = [];
  const sentenceRegex = /[^.!?]*[.!?]+(?:\s+|$)/g;
  let lastCut = 0;
  let match;

  while ((match = sentenceRegex.exec(cleanedText)) !== null) {
    const candidateEnd = match.index + match[0].length;
    if (enclosingProtectedSpan(candidateEnd, protectedSpans)) {
      continue;
    }
    const piece = cleanedText.slice(lastCut, candidateEnd).trim();
    if (piece) sentences.push(piece);
    lastCut = candidateEnd;
  }

  if (lastCut < cleanedText.length) {
    const remainder = cleanedText.slice(lastCut).trim();
    if (remainder) {
      sentences.push(remainder);
    }
  }

  return sentences.length > 0 ? sentences : [cleanedText];
}

/**
 * Paginates narrative segments by filling pages to FULL capacity.
 * Will split mid-paragraph and mid-sentence when needed to ensure
 * every page is filled to the bottom, while keeping any `protectedPhrases`
 * (such as verbatim EXAMINE anomaly spans) atomic on a single page.
 *
 * @param {string[]} segments - Array of narrative text segments
 * @param {Object} options - Pagination options
 * @param {number} options.maxLinesPerPage - Maximum visual lines per page
 * @param {number} options.charsPerLine - Estimated characters per line
 * @param {Array<string|{phrase:string}>} [options.protectedPhrases] - Spans that must not break across pages
 * @returns {Array} Paginated pages array
 */
export function paginateNarrativeSegments(
  segments,
  {
    maxLinesPerPage = DEFAULT_MAX_LINES,
    charsPerLine = DEFAULT_CHARS_PER_LINE,
    protectedPhrases = [],
  } = {},
) {
  if (!Array.isArray(segments) || !segments.length) {
    return [];
  }

  const normalizedPhrases = normalizeProtectedPhrases(protectedPhrases);
  const pages = [];

  segments.forEach((rawSegment, segmentIndex) => {
    if (typeof rawSegment !== "string") {
      return;
    }

    // Parse paragraphs
    const paragraphs = rawSegment
      .replace(/\\n/g, "\n")
      .replace(/\r/g, "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    if (!paragraphs.length) {
      return;
    }

    // Build a list of "units" - sentences with paragraph break markers
    const units = [];
    paragraphs.forEach((para, paraIndex) => {
      const sentences = splitIntoSentences(para, normalizedPhrases);
      sentences.forEach((sentence, sentIndex) => {
        units.push({
          text: sentence,
          // Mark if this is the start of a new paragraph (needs extra line break before it)
          isNewParagraph: paraIndex > 0 && sentIndex === 0,
        });
      });
    });

    // Now fill pages to capacity
    const segmentPages = [];
    let currentPageText = '';
    let currentPageLines = 0;

    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      const unitText = unit.text;
      const unitLines = estimateLines(unitText, charsPerLine);

      // Calculate lines needed including paragraph spacing
      const spacingLines = unit.isNewParagraph && currentPageText ? 1 : 0;
      const totalLinesNeeded = unitLines + spacingLines;

      // Check if this unit fits on the current page
      if (currentPageLines + totalLinesNeeded <= maxLinesPerPage) {
        // It fits - add to current page
        if (currentPageText) {
          currentPageText += unit.isNewParagraph ? '\n\n' : ' ';
        }
        currentPageText += unitText;
        currentPageLines += totalLinesNeeded;
      } else {
        // Doesn't fit - need to handle overflow
        const remainingLines = maxLinesPerPage - currentPageLines;
        const remainingChars = remainingLines * charsPerLine;

        if (remainingLines > 0 && remainingChars > 20) {
          // We have some space left - try to fill it
          // Find a good break point in the unit text that respects protected phrases
          const breakPoint = findBreakPoint(unitText, remainingChars, normalizedPhrases);

          if (breakPoint > 20 && breakPoint < unitText.length) {
            // Add first part to current page
            const firstPart = unitText.slice(0, breakPoint).trim();
            if (currentPageText) {
              currentPageText += unit.isNewParagraph ? '\n\n' : ' ';
            }
            currentPageText += firstPart;

            // Flush current page
            segmentPages.push(currentPageText);

            // Start new page with remainder
            const remainder = unitText.slice(breakPoint).trim();
            currentPageText = remainder;
            currentPageLines = estimateLines(remainder, charsPerLine);
          } else {
            // Not enough safe space for meaningful content - flush and start fresh
            if (currentPageText) {
              segmentPages.push(currentPageText);
            }
            currentPageText = '';
            currentPageLines = 0;

            if (unitLines > maxLinesPerPage) {
              let remaining = unitText;
              while (remaining.length > 0) {
                const charsForPage = maxLinesPerPage * charsPerLine;
                if (remaining.length <= charsForPage) {
                  currentPageText = remaining;
                  currentPageLines = estimateLines(remaining, charsPerLine);
                  remaining = '';
                } else {
                  const bp = findBreakPoint(remaining, charsForPage, normalizedPhrases);
                  if (bp <= 0 || bp >= remaining.length) {
                    currentPageText = remaining;
                    currentPageLines = estimateLines(remaining, charsPerLine);
                    remaining = '';
                  } else {
                    segmentPages.push(remaining.slice(0, bp).trim());
                    remaining = remaining.slice(bp).trim();
                  }
                }
              }
            } else {
              currentPageText = unitText;
              currentPageLines = unitLines;
            }
          }
        } else {
          // No meaningful space left - flush and start fresh
          if (currentPageText) {
            segmentPages.push(currentPageText);
          }
          currentPageText = '';
          currentPageLines = 0;

          // Check if unit itself is too big for one page
          if (unitLines > maxLinesPerPage) {
            // Split the unit across multiple pages
            let remaining = unitText;
            while (remaining.length > 0) {
              const charsForPage = maxLinesPerPage * charsPerLine;
              if (remaining.length <= charsForPage) {
                currentPageText = remaining;
                currentPageLines = estimateLines(remaining, charsPerLine);
                remaining = '';
              } else {
                const breakPoint = findBreakPoint(remaining, charsForPage, normalizedPhrases);
                if (breakPoint <= 0 || breakPoint >= remaining.length) {
                  currentPageText = remaining;
                  currentPageLines = estimateLines(remaining, charsPerLine);
                  remaining = '';
                } else {
                  segmentPages.push(remaining.slice(0, breakPoint).trim());
                  remaining = remaining.slice(breakPoint).trim();
                }
              }
            }
          } else {
            currentPageText = unitText;
            currentPageLines = unitLines;
          }
        }
      }
    }

    // Flush any remaining content
    if (currentPageText) {
      segmentPages.push(currentPageText);
    }

    // Convert to page objects
    segmentPages.forEach((pageText, pageIndex) => {
      pages.push({
        key: `${segmentIndex}-${pageIndex}`,
        text: pageText,
        segmentIndex,
        pageIndex,
        totalPagesForSegment: segmentPages.length,
      });
    });
  });

  return pages;
}

/**
 * Finds a good break point in text near the target character count.
 * Prefers breaking at sentence boundaries, then word boundaries.
 * NEVER cuts in the middle of a word or inside a protected EXAMINE phrase.
 */
function findBreakPoint(text, targetChars, normalizedPhrases = []) {
  if (text.length <= targetChars) {
    return text.length;
  }

  const protectedSpans = findProtectedSpans(text, normalizedPhrases);
  const isSafeBreak = (pos) => !enclosingProtectedSpan(pos, protectedSpans);

  // Look for sentence break near target (70% to 100% of target)
  const searchStart = Math.floor(targetChars * 0.7);
  const searchEnd = Math.min(targetChars, text.length);

  // First, try to find a sentence ending (. ! ?) outside protected spans
  for (let i = searchEnd; i >= searchStart; i--) {
    if ((text[i] === '.' || text[i] === '!' || text[i] === '?') &&
        (i + 1 >= text.length || text[i + 1] === ' ') &&
        isSafeBreak(i + 1)) {
      return i + 1;
    }
  }

  // No sentence break in preferred range - find a word boundary (space) outside protected spans
  for (let i = searchEnd; i >= searchStart; i--) {
    if (text[i] === ' ' && isSafeBreak(i)) {
      return i;
    }
  }

  // Expand backward from searchStart to find the nearest safe word boundary
  for (let i = searchStart - 1; i >= 0; i--) {
    if (text[i] === ' ' && isSafeBreak(i)) {
      return i;
    }
  }

  // Expand forward from searchEnd to find the nearest safe word boundary
  for (let i = searchEnd + 1; i < text.length; i++) {
    if (text[i] === ' ' && isSafeBreak(i)) {
      return i;
    }
  }

  // If the target itself lies inside a protected span, snap cleanly around it
  const enclosing = enclosingProtectedSpan(targetChars, protectedSpans);
  if (enclosing) {
    if (enclosing.start > 0) return enclosing.start;
    return enclosing.end;
  }

  // Absolute last resort - cut at target (should rarely happen with normal text)
  return targetChars;
}
