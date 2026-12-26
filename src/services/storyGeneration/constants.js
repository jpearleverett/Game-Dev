import { GENERATION_CONFIG, STORY_STRUCTURE } from '../../data/storyBible';

export const TOTAL_CHAPTERS = STORY_STRUCTURE?.totalChapters || 12;
export const SUBCHAPTERS_PER_CHAPTER = STORY_STRUCTURE?.subchaptersPerChapter || 3;
export const MIN_WORDS_PER_SUBCHAPTER = GENERATION_CONFIG.wordCount.minimum; // 900 words
export const TARGET_WORDS = GENERATION_CONFIG.wordCount.target; // 1200 words
export const DECISION_SUBCHAPTER = SUBCHAPTERS_PER_CHAPTER;
export const MAX_RETRIES = GENERATION_CONFIG.qualitySettings?.maxRetries || 1;

export const TRUNCATE_SUMMARY = 500;
export const TRUNCATE_VALIDATION = 3000;
export const TRUNCATE_DESCRIPTION = 300;
export const TRUNCATE_PREVIEW = 100;

export const PATH_PERSONALITY_TRAITS = {
  AGGRESSIVE: {
    keywords: ['confront', 'direct', 'immediate', 'force', 'demand', 'pressure'],
    narrativeStyle: 'Ray acts decisively, pushing directly against obstacles and anomalies',
    dialogueTone: 'direct, clipped, and confrontational',
    riskTolerance: 'high',
  },
  METHODICAL: {
    keywords: ['investigate', 'gather', 'evidence', 'careful', 'plan', 'wait'],
    narrativeStyle: 'Ray proceeds deliberately, documenting anomalies and verifying records before acting',
    dialogueTone: 'measured, observant, and analytical',
    riskTolerance: 'low',
  },
  BALANCED: {
    narrativeStyle: 'Ray balances hardboiled instinct with records-clerk discipline',
    dialogueTone: 'adapts to the person across from him',
    riskTolerance: 'moderate',
  },
};

export const INITIAL_DECISION_CONSEQUENCES = {
  '001C': {
    A: {
      immediate: 'Ray committed to a methodical, evidence-first reading of the anomalies',
      ongoing: ['More deliberate tracking of city plats', 'Tighter records discipline', 'Slower but firmer footing'],
      characterImpact: { trust: +10, aggression: -5, thoroughness: +15 },
    },
    B: {
      immediate: 'Ray committed to a direct, confrontational reading of the anomalies',
      ongoing: ['Sharper friction with gatekeepers', 'Faster escalation of thresholds', 'Higher personal exposure'],
      characterImpact: { trust: -10, aggression: +15, thoroughness: -5 },
    },
  },
};

export const DECISION_CONSEQUENCES = {
  '001C': {
    A: { ...INITIAL_DECISION_CONSEQUENCES['001C'].A, ongoing: [...INITIAL_DECISION_CONSEQUENCES['001C'].A.ongoing], characterImpact: { ...INITIAL_DECISION_CONSEQUENCES['001C'].A.characterImpact } },
    B: { ...INITIAL_DECISION_CONSEQUENCES['001C'].B, ongoing: [...INITIAL_DECISION_CONSEQUENCES['001C'].B.ongoing], characterImpact: { ...INITIAL_DECISION_CONSEQUENCES['001C'].B.characterImpact } },
  },
};

export function resetDecisionConsequencesRegistry() {
  Object.keys(DECISION_CONSEQUENCES).forEach((k) => {
    delete DECISION_CONSEQUENCES[k];
  });
  DECISION_CONSEQUENCES['001C'] = {
    A: { ...INITIAL_DECISION_CONSEQUENCES['001C'].A, ongoing: [...INITIAL_DECISION_CONSEQUENCES['001C'].A.ongoing], characterImpact: { ...INITIAL_DECISION_CONSEQUENCES['001C'].A.characterImpact } },
    B: { ...INITIAL_DECISION_CONSEQUENCES['001C'].B, ongoing: [...INITIAL_DECISION_CONSEQUENCES['001C'].B.ongoing], characterImpact: { ...INITIAL_DECISION_CONSEQUENCES['001C'].B.characterImpact } },
  };
}

export const VERB_SYNONYM_GROUPS = [
  ['meet', 'see', 'visit', 'rendezvous', 'encounter', 'come', 'arrive', 'show'],
  ['promise', 'agree', 'commit', 'vow', 'swear', 'pledge', 'guarantee', 'assure'],
  ['investigate', 'search', 'look', 'examine', 'check', 'probe', 'dig', 'explore'],
  ['confront', 'face', 'challenge', 'accuse', 'question', 'interrogate', 'press'],
  ['follow', 'track', 'tail', 'shadow', 'pursue', 'watch', 'observe', 'surveil'],
  ['call', 'phone', 'contact', 'reach', 'message', 'notify', 'inform', 'tell'],
  ['find', 'discover', 'uncover', 'reveal', 'learn', 'realize', 'determine'],
  ['threaten', 'warn', 'intimidate', 'menace', 'pressure', 'coerce'],
];

export const LOCATION_SYNONYM_GROUPS = [
  ['docks', 'pier', 'wharf', 'harbor', 'waterfront', 'marina', 'port', 'canneries'],
  ['warehouse', 'building', 'factory', 'facility', 'plant', 'exchange', 'fulton'],
  ['office', 'room', 'study', 'workspace'],
  ['bar', 'pub', 'tavern', 'tully', 'saloon'],
  ['archive', 'records', 'library', 'annex'],
  ['alley', 'alleyway', 'backstreet', 'passage', 'stairwell'],
  ['apartment', 'flat', 'residence', 'home', 'penthouse'],
];
