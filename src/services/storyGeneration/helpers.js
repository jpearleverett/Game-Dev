export const formatSubchapterLabel = (subchapter) => ['A', 'B', 'C'][subchapter - 1] || String(subchapter);

export const fillTemplate = (template, replacements, { label } = {}) => {
  let result = String(template || '');
  for (const [key, value] of Object.entries(replacements || {})) {
    const safeValue = value == null ? '' : String(value);
    const pattern = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
    // Function replacement prevents `$&`, `$$`, `$1` in user/LLM prose from mutating output.
    result = result.replace(pattern, () => safeValue);
  }

  const unresolved = result.match(/\{\{[^}]+\}\}/g);
  if (unresolved && unresolved.length > 0) {
    const contextLabel = label ? ` (${label})` : '';
    const message = `Unresolved template placeholders${contextLabel}: ${[...new Set(unresolved)].join(', ')}`;
    console.error(`[StoryGenerationService] ${message}`);
    throw new Error(message);
  }

  return result;
};

/**
 * Get name variants for canonical character matching (Ray Coyle & Margot Perrin).
 */
export const getCharacterNameVariants = (charKey) => {
  const variants = {
    protagonist: ['Ray', 'Coyle'],
    ray: ['Ray', 'Coyle'],
    antagonist: ['Margot', 'Perrin'],
    margot: ['Margot', 'Perrin'],
  };
  return variants[charKey] || [charKey];
};

/**
 * Extract recent dialogue from the last 2 chapters for specified characters.
 * Reads `context.previousChapters` (the actual array built by buildStoryContext).
 */
export const extractRecentDialogue = (context, currentChapter, characterKeys) => {
  const dialogueMap = {};
  (characterKeys || []).forEach((key) => { dialogueMap[key] = []; });

  const previousChapters = Array.isArray(context?.previousChapters)
    ? context.previousChapters
    : Array.isArray(context?.chapters)
      ? context.chapters
      : [];

  if (previousChapters.length === 0) {
    return dialogueMap;
  }

  const startChapter = Math.max(1, (Number(currentChapter) || 2) - 2);
  const chaptersToScan = [];

  previousChapters.forEach((entry) => {
    if (!entry) return;
    if (entry.chapter >= startChapter && entry.chapter < currentChapter) {
      if (typeof entry.narrative === 'string' && entry.narrative.trim()) {
        chaptersToScan.push(entry.narrative);
      }
      if (Array.isArray(entry.subchapters)) {
        entry.subchapters.forEach((sub) => {
          if (sub?.narrative) chaptersToScan.push(sub.narrative);
        });
      }
    }
  });

  if (chaptersToScan.length === 0) return dialogueMap;

  const allText = chaptersToScan.join(' ');
  (characterKeys || []).forEach((charKey) => {
    const charNames = getCharacterNameVariants(charKey);
    charNames.forEach((name) => {
      const pattern1 = new RegExp(`["\u201C]([^"\u201C\u201D]{10,100})["\u201D]\\s*(?:said|asked|replied|whispered|muttered)\\s+${name}`, 'gi');
      const pattern2 = new RegExp(`${name}\\s+(?:said|asked|replied|whispered|muttered)\\s*["\u201C]([^"\u201C\u201D]{10,100})["\u201D]`, 'gi');

      for (const match of allText.matchAll(pattern1)) {
        if (dialogueMap[charKey].length < 3) {
          dialogueMap[charKey].push(match[1].trim());
        }
      }
      for (const match of allText.matchAll(pattern2)) {
        if (dialogueMap[charKey].length < 3) {
          dialogueMap[charKey].push(match[1].trim());
        }
      }
    });
  });

  return dialogueMap;
};
