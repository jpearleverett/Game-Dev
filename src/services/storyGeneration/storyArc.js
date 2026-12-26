import AsyncStorage from '@react-native-async-storage/async-storage';
import { log } from '../../utils/llmTrace';
import { ABSOLUTE_FACTS, REVEAL_TIMING, STORY_STRUCTURE } from '../../data/storyBible';
import { DECISION_SUBCHAPTER } from './constants';
import { formatSubchapterLabel } from './helpers';

// ==========================================================================
// STORY ARC PLANNING - Generates high-level outline for 100% consistency
// ==========================================================================

/**
 * Generate or retrieve the story arc - called once at the start of dynamic generation
 * This ensures ALL 12 chapters follow a coherent narrative thread regardless of player choices
 *
 * PERSONALITY DRIFT HANDLING:
 * If the player's personality has shifted significantly since the arc was created,
 * we adapt the remaining (unplayed) chapters rather than fully regenerating.
 * This preserves narrative continuity while allowing the story to evolve with the player.
 */
async function ensureStoryArc(choiceHistory = []) {
  const currentPersonality = this._analyzePathPersonality(choiceHistory);
  const superPathKey = this._getSuperPathKey(choiceHistory);
  const arcKey = `arc_${superPathKey}`;

  // If we have an existing arc, check for personality drift
  if (this.storyArc) {
    const drift = this._detectPersonalityDrift(this.storyArc, currentPersonality, choiceHistory);

    if (drift.shouldAdapt) {
      log.debug('StoryGenerationService', `Personality drift: ${drift.from} -> ${drift.to} (magnitude: ${drift.magnitude.toFixed(1)})`);

      const currentChapter = Math.max(2, choiceHistory.length + 1);
      const adaptedArc = await this._adaptStoryArcForDrift(this.storyArc, currentPersonality, currentChapter, choiceHistory);
      this.storyArc = adaptedArc;
      await this._saveStoryArc(adaptedArc.key, adaptedArc);
      return adaptedArc;
    }

    if (this.storyArc.key === arcKey) {
      return this.storyArc;
    }
  }

  const savedArc = await this._loadStoryArc(arcKey);
  if (savedArc) {
    const drift = this._detectPersonalityDrift(savedArc, currentPersonality, choiceHistory);
    if (drift.shouldAdapt) {
      log.debug('StoryGenerationService', `Personality drift from saved arc: ${drift.from} -> ${drift.to}`);
      const currentChapter = Math.max(2, choiceHistory.length + 1);
      const adaptedArc = await this._adaptStoryArcForDrift(savedArc, currentPersonality, currentChapter, choiceHistory);
      this.storyArc = adaptedArc;
      await this._saveStoryArc(adaptedArc.key, adaptedArc);
      return adaptedArc;
    }

    this.storyArc = savedArc;
    return savedArc;
  }

  log.debug('StoryGenerationService', `Building story arc for super-path: ${superPathKey}`);
  const storyArc = this._createStoryArc(superPathKey, choiceHistory);
  storyArc.personalitySnapshot = {
    riskTolerance: currentPersonality.riskTolerance,
    scores: currentPersonality.scores || { aggressive: 0, methodical: 0 },
    choiceCount: choiceHistory.length,
  };
  this.storyArc = storyArc;
  await this._saveStoryArc(arcKey, storyArc);
  return storyArc;
}

function _detectPersonalityDrift(arc, currentPersonality, choiceHistory) {
  const snapshot = arc.personalitySnapshot;
  if (!snapshot) {
    return { shouldAdapt: false, magnitude: 0 };
  }

  const currentScores = currentPersonality.scores || { aggressive: 0, methodical: 0 };
  const snapshotScores = snapshot.scores || { aggressive: 0, methodical: 0 };
  const aggressiveDrift = currentScores.aggressive - snapshotScores.aggressive;
  const methodicalDrift = currentScores.methodical - snapshotScores.methodical;
  const magnitude = Math.abs(aggressiveDrift - methodicalDrift);
  const categoryChanged = snapshot.riskTolerance !== currentPersonality.riskTolerance;
  const newDecisions = choiceHistory.length - (snapshot.choiceCount || 0);
  const hasEnoughNewDecisions = newDecisions >= 2;
  const significantDrift = magnitude > 25;
  const shouldAdapt = hasEnoughNewDecisions && (categoryChanged || significantDrift);

  return {
    shouldAdapt,
    magnitude,
    from: snapshot.riskTolerance,
    to: currentPersonality.riskTolerance,
    categoryChanged,
    newDecisions,
    aggressiveDrift,
    methodicalDrift,
  };
}

async function _adaptStoryArcForDrift(originalArc, newPersonality, currentChapter, choiceHistory) {
  const newSuperPathKey = this._getSuperPathKey(choiceHistory);

  const adaptedArc = {
    ...originalArc,
    key: `arc_${newSuperPathKey}`,
    superPathKey: newSuperPathKey,
    previousSuperPathKey: originalArc.superPathKey,
    adaptedAt: new Date().toISOString(),
    adaptedFromChapter: currentChapter,
    personalitySnapshot: {
      riskTolerance: newPersonality.riskTolerance,
      scores: newPersonality.scores || { aggressive: 0, methodical: 0 },
      choiceCount: choiceHistory.length,
    },
  };

  adaptedArc.overallTheme = this._adaptThemeForPersonality(
    originalArc.overallTheme,
    originalArc.superPathKey,
    newSuperPathKey
  );

  if (adaptedArc.chapterArcs && Array.isArray(adaptedArc.chapterArcs)) {
    adaptedArc.chapterArcs = adaptedArc.chapterArcs.map(chapterArc => {
      if (chapterArc.chapter < currentChapter) {
        return chapterArc;
      }
      return this._adaptChapterArcForPersonality(chapterArc, newPersonality, originalArc.superPathKey);
    });
  }

  if (adaptedArc.characterArcs) {
    const baseProtagonistArc = adaptedArc.characterArcs.protagonist
      || adaptedArc.characterArcs.jack
      || 'From skeptical records clerk to Under-Map-literate investigator';
    adaptedArc.characterArcs = {
      ...adaptedArc.characterArcs,
      protagonist: this._adaptJackArcForPersonality(
        baseProtagonistArc,
        newPersonality,
        currentChapter
      ),
    };
  }

  log.debug('StoryGenerationService', `Arc adapted: ${originalArc.superPathKey} -> ${newSuperPathKey}`);
  return adaptedArc;
}

function _adaptThemeForPersonality(originalTheme, oldPath, newPath) {
  if (newPath === 'AGGRESSIVE' && oldPath !== 'AGGRESSIVE') {
    if (originalTheme.includes('patient') || originalTheme.includes('investigation')) {
      return originalTheme.replace(
        /patient investigation|careful investigation|truth-seeking/gi,
        'decisive action and hard truths'
      );
    }
    return `${originalTheme}, now driven by urgency and confrontation`;
  }

  if (newPath === 'METHODICAL' && oldPath !== 'METHODICAL') {
    if (originalTheme.includes('action') || originalTheme.includes('confrontation')) {
      return originalTheme.replace(
        /decisive action|confrontation|urgency/gi,
        'methodical truth-seeking'
      );
    }
    return `${originalTheme}, tempered by careful investigation`;
  }

  if (newPath === 'BALANCED') {
    return `${originalTheme}, adapting approach as circumstances demand`;
  }

  return originalTheme;
}

function _adaptChapterArcForPersonality(chapterArc, newPersonality) {
  const adapted = { ...chapterArc };

  if (newPersonality.riskTolerance === 'high') {
    adapted.tensionLevel = Math.min(10, (chapterArc.tensionLevel || 5) + 1);
    if (adapted.decisionTheme) {
      adapted.decisionTheme = adapted.decisionTheme.replace(
        /wait|gather|investigate carefully/gi,
        'act decisively'
      );
    }
  } else if (newPersonality.riskTolerance === 'low') {
    adapted.tensionLevel = Math.max(1, (chapterArc.tensionLevel || 5) - 1);
    if (adapted.decisionTheme) {
      adapted.decisionTheme = adapted.decisionTheme.replace(
        /confront|attack|force/gi,
        'investigate thoroughly'
      );
    }
  }

  adapted.personalityAdapted = true;
  adapted.adaptedForPath = newPersonality.riskTolerance;
  return adapted;
}

function _adaptJackArcForPersonality(originalProtagonistArc, newPersonality, currentChapter) {
  const base = originalProtagonistArc || 'From skeptical records clerk to Under-Map-literate investigator';
  const phaseDescriptor = currentChapter <= 4 ? 'early' :
                          currentChapter <= 7 ? 'mid-story' :
                          currentChapter <= 10 ? 'late' : 'final';

  if (newPersonality.riskTolerance === 'high') {
    return `${base}. In the ${phaseDescriptor} chapters, Ray's patience wears thin and he pushes harder for answers.`;
  } else if (newPersonality.riskTolerance === 'low') {
    return `${base}. In the ${phaseDescriptor} chapters, Ray becomes more deliberate, documenting every contradiction methodically.`;
  }

  return `${base}. In the ${phaseDescriptor} chapters, Ray adapts his approach to the room in front of him.`;
}

function _createStoryArc(superPathKey, choiceHistory) {
  const personality = this._analyzePathPersonality(choiceHistory);
  const { protagonist, antagonist } = ABSOLUTE_FACTS;
  const { pacing, chapterBeatTypes } = STORY_STRUCTURE;

  const theme = personality.riskTolerance === 'high'
    ? 'Redemption through decisive action and confrontation'
    : personality.riskTolerance === 'low'
      ? 'Redemption through patient investigation and truth-seeking'
      : 'Redemption through confronting past mistakes';

  const getPhase = (chapter) => {
    if (chapter <= 4) return pacing.chapters2to4.phase;
    if (chapter <= 7) return pacing.chapters5to7.phase;
    if (chapter <= 10) return pacing.chapters8to10.phase;
    return pacing.chapters11to12.phase;
  };

  const getBeatType = (chapter) => chapterBeatTypes[chapter]?.type || 'INVESTIGATION';
  const revealLabel = REVEAL_TIMING?.underMap?.firstUndeniable?.label || `1${formatSubchapterLabel(DECISION_SUBCHAPTER)}`;

  return {
    key: `arc_${superPathKey}`,
    superPathKey,
    playerPersonality: personality.riskTolerance || 'balanced',
    overallTheme: theme,
    chapterArcs: [
      { chapter: 1, phase: 'INCITING INCIDENT', beatType: getBeatType(1), primaryFocus: 'The black envelope in Ray\'s own hand, Fulton Exchange, and the first undeniable threshold', tensionLevel: 4, endingHook: 'Ordinary explanations run out at the threshold', personalStakes: `${protagonist.fullName}'s refusal to look past safe paperwork`, emotionalAnchor: 'Holding a letter written in his own hand that he never wrote' },
      { chapter: 2, phase: getPhase(2), beatType: getBeatType(2), primaryFocus: 'First threshold and first anchor thread', tensionLevel: 4, endingHook: 'A glyph behaves like a rule', personalStakes: `${protagonist.fullName}'s grip on "normal" reality`, emotionalAnchor: 'The moment an ordinary place stops behaving like a place' },
      { chapter: 3, phase: getPhase(3), beatType: getBeatType(3), primaryFocus: `Second anchor thread; ${antagonist.trueName}'s rules sharpen`, tensionLevel: 5, endingHook: 'A warning arrives too soon', personalStakes: `${protagonist.fullName}'s trust in his own senses`, emotionalAnchor: 'Realizing someone is steering his route' },
      { chapter: 4, phase: getPhase(4), beatType: getBeatType(4), primaryFocus: 'Containment pressure appears', tensionLevel: 6, endingHook: 'A site is sealed', personalStakes: `${protagonist.fullName}'s ability to keep working openly`, emotionalAnchor: 'Watching denial happen in real time' },
      { chapter: 5, phase: getPhase(5), beatType: getBeatType(5), primaryFocus: 'Pattern across anchors becomes undeniable', tensionLevel: 7, endingHook: 'A map that should not exist', personalStakes: `${protagonist.fullName}'s relationship with contacts and with Marden itself`, emotionalAnchor: 'A witness dodges the wrong question' },
      { chapter: 6, phase: getPhase(6), beatType: getBeatType(6), primaryFocus: 'Under-Map navigation and physical consequences', tensionLevel: 7, endingHook: 'A shortcut takes a price', personalStakes: `${protagonist.fullName}'s physical safety`, emotionalAnchor: 'Crossing a line that cannot be uncrossed' },
      { chapter: 7, phase: getPhase(7), beatType: getBeatType(7), primaryFocus: 'THE QUAKE: oldest recurring motif flips meaning', tensionLevel: 8, endingHook: 'A witness vanishes', personalStakes: `${protagonist.fullName}'s moral line: protect a person vs chase a clue`, emotionalAnchor: 'Choosing what to save' },
      { chapter: 8, phase: getPhase(8), beatType: getBeatType(8), primaryFocus: `${antagonist.trueName}'s agenda surfaces`, tensionLevel: 8, endingHook: 'A demand, not a hint', personalStakes: `${protagonist.fullName}'s autonomy`, emotionalAnchor: 'Realizing the guidance is also a snare' },
      { chapter: 9, phase: getPhase(9), beatType: getBeatType(9), primaryFocus: 'Anchor nexus; confined confrontation', tensionLevel: 9, endingHook: 'A threshold fails', personalStakes: `${protagonist.fullName}'s life and someone else's`, emotionalAnchor: 'A rescue attempt goes wrong' },
      { chapter: 10, phase: getPhase(10), beatType: getBeatType(10), primaryFocus: 'Sealed beliefs reshape Marden; two years ago comes due', tensionLevel: 9, endingHook: 'The pattern names what has been mapping him', personalStakes: `What ${protagonist.fullName} is willing to break`, emotionalAnchor: 'Accepting that rules can be weaponized' },
      { chapter: 11, phase: getPhase(11), beatType: getBeatType(11), primaryFocus: 'Final threshold convergence', tensionLevel: 10, endingHook: 'Choose Marden\'s shape', personalStakes: `${protagonist.fullName}'s identity: observer or participant`, emotionalAnchor: 'Owning the choice that cannot be undone' },
      { chapter: 12, phase: getPhase(12), beatType: getBeatType(12), primaryFocus: 'Final reckoning with Margot Perrin and earned aftermath', tensionLevel: 9, endingHook: 'A final reading sealed in full', personalStakes: `${protagonist.fullName}'s legacy and what he walks out carrying`, emotionalAnchor: 'A quiet cost paid in full' },
    ],
    characterArcs: {
      protagonist: `From skeptical records clerk to Under-Map-literate investigator`,
      antagonist: `Guide who tests ${protagonist.fullName}'s capacity to read rules without becoming a weapon`,
    },
    consistencyAnchors: [
      `${protagonist.fullName} is ${protagonist.age} years old and does NOT accept the Under-Map until ${revealLabel}`,
      `${antagonist.trueName} guides ${protagonist.fullName} via black envelopes, silver ink, and rules`,
      `The Under-Map is real; the first undeniable reveal happens at the end of ${revealLabel}`,
      'Glyphs behave like a physical language with constraints; show rather than lecture',
      'Anchor disappearances form a deliberate pattern',
      `Only ${protagonist.fullName} and ${antagonist.trueName} are canonical principals; invent grounded supporting characters outside the AI-cliché ban list`,
    ],
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Collapse fine-grained branch history into a stable "super-path" label.
 * This is used to key story-arc planning so we don't regenerate arcs every chapter.
 */
function _getSuperPathKey(choiceHistory = []) {
  const personality = this._analyzePathPersonality(choiceHistory);
  if (personality?.riskTolerance === 'high') return 'AGGRESSIVE';
  if (personality?.riskTolerance === 'low') return 'METHODICAL';
  return 'BALANCED';
}

/**
 * Generate a chapter outline before generating individual subchapters
 * This ensures A, B, C subchapters flow seamlessly as one coherent chapter
 */
async function ensureChapterOutline(chapter, choiceHistory = []) {
  const chapterPathKey = this._getPathKeyForChapter(chapter, choiceHistory);
  const outlineKey = `outline_${chapter}_${chapterPathKey}`;

  // Check if we already have this outline
  if (this.chapterOutlines.has(outlineKey)) {
    return this.chapterOutlines.get(outlineKey);
  }

  // Ensure we have the story arc first
  await this.ensureStoryArc(choiceHistory);

  // Build chapter outline from STORY_STRUCTURE data (no LLM call needed)
  console.log(`[StoryGenerationService] Building chapter outline for Chapter ${chapter}`);
  const chapterOutline = this._createChapterOutline(chapter, chapterPathKey);
  this.chapterOutlines.set(outlineKey, chapterOutline);
  return chapterOutline;
}

/**
 * Create chapter outline structure using STORY_STRUCTURE from storyBible.js.
 * Provides consistent structure for story generation.
 */
function _createChapterOutline(chapter, pathKey) {
  const { protagonist, setting } = ABSOLUTE_FACTS;
  const { pacing, chapterBeatTypes } = STORY_STRUCTURE;

  // Get phase and beat type from STORY_STRUCTURE
  let pacingData;
  if (chapter <= 4) pacingData = pacing.chapters2to4;
  else if (chapter <= 7) pacingData = pacing.chapters5to7;
  else if (chapter <= 10) pacingData = pacing.chapters8to10;
  else pacingData = pacing.chapters11to12;

  const beatType = chapterBeatTypes[chapter] || { type: 'INVESTIGATION', description: 'Methodical evidence gathering' };
  const tensionLevel = Math.min(10, 4 + Math.floor(chapter / 2));

  return {
    chapter,
    pathKey,
    summary: `Chapter ${chapter}: ${protagonist.fullName} continues the investigation into the symbols and the hidden layer beneath ${setting.city}.`,
    openingMood: 'Mystery-thriller atmosphere with building unease',
    openingCausality: 'The chapter opens by showing the immediate consequence of the player\'s last decision (location, character reaction, and next action).',
    mustReference: [`${setting.city} damp/reflections`, `The jukebox below ${protagonist.fullName}'s office`, 'A dead letter with silver ink', 'One named character from the current investigation'],
    subchapterA: {
      focus: `Opening: ${beatType.description}`,
      keyBeats: [
        `${protagonist.fullName} reflects on recent discoveries`,
        'New information comes to light',
        'The investigation takes a turn',
      ],
      endingTransition: 'A lead demands immediate attention',
    },
    subchapterB: {
      focus: `Development: The mystery deepens`,
      keyBeats: [
        `${protagonist.fullName} pursues the new lead`,
        'Unexpected obstacles arise',
        'A piece of the puzzle falls into place',
      ],
      endingTransition: `${protagonist.fullName} faces a difficult choice`,
    },
    subchapterC: {
      focus: 'Climax: Decision point',
      keyBeats: [
        'Tensions reach a breaking point',
        'The truth demands a response',
        `${protagonist.fullName} must choose the path forward`,
      ],
      decisionSetup: 'A choice between two difficult paths',
    },
    tensionLevel,
    phase: pacingData.phase,
    beatType: beatType.type,
    consistencyAnchors: [
      `${protagonist.fullName} seeks the truth`,
      'The conspiracy runs deep',
      'Every choice has consequences',
    ],
    generatedAt: new Date().toISOString(),
  };
}

async function _loadStoryArc(arcKey) {
  try {
    const data = await AsyncStorage.getItem(`story_arc_${arcKey}`);
    return data ? JSON.parse(data) : null;
  } catch (error) {
    console.warn('[StoryGenerationService] Failed to load story arc:', error.message);
    return null;
  }
}

async function _saveStoryArc(arcKey, arc) {
  try {
    await AsyncStorage.setItem(`story_arc_${arcKey}`, JSON.stringify(arc));
  } catch (error) {
    console.warn('[StoryGenerationService] Failed to save story arc:', error);
  }
}

export const storyArcMethods = {
  ensureStoryArc,
  _detectPersonalityDrift,
  _adaptStoryArcForDrift,
  _adaptThemeForPersonality,
  _adaptChapterArcForPersonality,
  _adaptJackArcForPersonality,
  _createStoryArc,
  _getSuperPathKey,
  ensureChapterOutline,
  _createChapterOutline,
  _loadStoryArc,
  _saveStoryArc,
};
