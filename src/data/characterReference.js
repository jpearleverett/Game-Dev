/**
 * Character Reference Guide
 *
 * Canonical character profiles for "Dead Letters" (Ray Coyle & Margot Perrin).
 * Supporting characters are generated dynamically by Gemini 4 Helium within
 * the non-AI-cliché naming constraints defined in storyBible.js.
 */

export const CHARACTER_REFERENCE = {
  protagonist: {
    name: 'Ray Coyle',
    role: 'Freelance investigator / former file clerk',
    age: 35,
    physicalDescription: {
      appearance: 'Worn down before his time; tired eyes; unshaven; rumpled charcoal trench coat',
      build: 'Lean, used to have restless energy, now running on stubborn habit',
      distinctiveFeatures: 'Carries a battered pocket notebook; trusts paper maps over digital ones',
    },
    personality: {
      coreTraits: [
        'Sharp at spotting missing numbers and broken series; tries not to look too closely',
        'Empathetic underneath a guarded shell',
        'Drinks too much, sleeps too little',
        'Compulsively logs dates, weather, and measurements even when rattled',
      ],
      flaws: [
        'Refuses missing-persons cases where he might actually find someone',
        'Carries guilt over a past case like a ledger he cannot close',
        'Pushes people away before they can see how frayed he is',
      ],
      strengths: [
        'Knows Marden city records, plats, and zoning archives inside out',
        'Tests ordinary explanations methodically before admitting the impossible',
        'Cannot look away once a sequence stops adding up',
      ],
    },
    backstory: {
      earlyCareer: 'Started as a file clerk at Marden City Records Office; learned every vault and filing trick',
      investigation: 'Moved to private investigation work; built a quiet reputation for finding what big firms missed',
      burnout: 'Two years ago, traced a missing adult son who had cut contact to stay clean; turned over the address and the man relapsed and died two months later',
      currentLife: 'Scraping by on background checks and process serving; rents a cramped third-floor sublet above Tully\'s Bar',
    },
    relationships: {
      margotPerrin: 'The sender of dead letters. A guide, a test, and a question in human form.',
    },
    voiceAndStyle: {
      narrative: 'Third-person limited, past tense; tight to Ray Coyle; no omniscience',
      internalMonologue: 'Observational; records-clerk precision; dry bitter humor under pressure',
      dialogue: 'Direct, unshowy, clipped when cornered or startled',
      examplePhrases: [
        '"It looked like graffiti until the third time it repeated."',
        '"A city can lie without opening its mouth."',
        '"The map was right. The street was the part that moved."',
      ],
    },
  },

  antagonist: {
    name: 'Margot Perrin',
    aliases: ['Margot', 'Perrin'],
    role: "Primary antagonist/guide; architect of Ray's route through the mystery",
    age: '30s (appears unchanged from a 1952 newspaper photograph)',
    physicalDescription: {
      appearance: 'Controlled stillness; sharp features; dark shoulder-length hair; impossible to pin down in memory',
      style: 'Minimal, precise, tailored dark wool coat without logos',
      presence: 'Patience that feels like a verdict already delivered',
    },
    personality: {
      coreTraits: [
        'Strategic, patient, rules-minded',
        'Speaks in constraints and consequences',
        'Protective of the Under-Map\'s grammar while exploiting it',
      ],
      flaws: [
        'Treats people like routes',
        'Believes pressure is the only real instruction',
      ],
      strengths: [
        'Always two turns ahead',
        'Never wastes a word or gesture',
      ],
    },
    backstory: {
      origin: 'Appeared in Marden municipal filings six years ago with zero prior history, yet stands unaged in a 1952 Fulton Exchange dedication photograph',
      motive: 'Force Ray to read the second city until he cannot call it coincidence, then make him choose what he believes',
    },
    methods: {
      communication: 'Heavy black envelopes sealed with cold red wax and silver ink that leans toward an unseen light',
      philosophy: '"A map is a promise. Break it, and the city breaks back."',
    },
    relationships: {
      rayCoyle: 'Subject of her curriculum',
    },
    voiceAndStyle: {
      speaking: 'Calm, exact, minimal contractions, uses questions as locks',
      written: 'Rules disguised as terse courtesy',
      examplePhrases: [
        '"Two maps. Choose which one you will pretend is real."',
        '"Do not name it yet."',
        '"Follow the line once. Never twice."',
      ],
    },
  },

  locations: {
    marden: {
      name: 'Marden',
      description: 'Rain-soaked coastal-industrial port city; sodium reflections; hidden infrastructural layer beneath old brickwork and rail cuts',
      landmarks: [
        "Tully's Bar (beneath Ray's third-floor office)",
        'Marden Civic Archive (zoning plats, sewer surveys, missing sheets)',
        'Fulton Exchange (dead-end 1952 exchange building past the canneries)',
        'Underbridge Market (wet night market beneath the elevated freight line)',
        'Cantwell Viaduct (threshold-adjacent stone span)',
        'Marden Records Annex (restricted municipal stacks)',
      ],
    },
  },

  themes: {
    central: [
      'Perception vs reality',
      'The cost of naming (and the cost of refusing to)',
      'Patterns as traps and as lifelines',
      'Institutions that quietly erase inconvenient truths',
    ],
    motifs: {
      silverInk: 'Instructions that refuse cameras and lean toward an unseen light',
      coldWax: 'A compass crossed with a closed eye, set hard as a tooth',
      thresholds: 'Ordinary doors and stairs that behave like decisions',
      maps: 'Municipal plats that tell the truth even after the street is paved over',
    },
  },
};

export const VOICE_DNA = {
  protagonist: {
    name: 'Ray Coyle',
    sentencePatterns: [
      'Short, tired answers when trying to keep people at arm\'s length',
      'Slips into meticulous observation whenever a sequence breaks',
      'Sharp fragments when exhausted or when physical reality refuses to add up',
    ],
    vocabularyTendencies: [
      'Records-clerk precision: "filed," "logged," "plat," "series," "on record"',
      'Tests mundane explanations first before accepting the uncanny',
      'Dry, unshowy humor with a worn-down edge',
    ],
    physicalTells: [
      'Counts stairs, stalls, and streetlights out of habit',
      'Writes dates and weather in his pocket notebook',
      'Checks reflections twice and looks away first in conversations',
    ],
    dialogueRhythm: [
      'Tries to close conversations early',
      'Asks the exact wrong question when he forgets to stop himself',
      'Lets silences hang instead of filling them',
    ],
  },

  antagonist: {
    name: 'Margot Perrin',
    sentencePatterns: [
      'Controlled sentences, zero filler',
      'Questions used as locks',
      'Rules stated flatly without theatrics',
    ],
    vocabularyTendencies: [
      'Map language: "route," "line," "legend," "scale," "blank"',
      'Constraint language: "never," "once," "until," "promise"',
    ],
    physicalTells: [
      'Stillness as authority',
      'Touches nothing without intent',
    ],
    dialogueRhythm: [
      'Waits for Ray to speak first',
      'Closes an exchange with a single clean constraint',
    ],
  },
};

// Backwards-compatible aliases on VOICE_DNA so legacy callers/tests don't crash.
VOICE_DNA.ray = VOICE_DNA.protagonist;
VOICE_DNA.margot = VOICE_DNA.antagonist;

export function getVoiceDNA(name) {
  const normalizedName = String(name || '').toLowerCase();
  if (normalizedName.includes('ray') || normalizedName.includes('coyle') || normalizedName.includes('protagonist')) {
    return VOICE_DNA.protagonist;
  }
  if (normalizedName.includes('margot') || normalizedName.includes('perrin') || normalizedName.includes('antagonist')) {
    return VOICE_DNA.antagonist;
  }
  return null;
}

export function getCharacter(name) {
  const normalizedName = String(name || '').toLowerCase();
  if (normalizedName.includes('ray') || normalizedName.includes('coyle') || normalizedName.includes('protagonist')) {
    return CHARACTER_REFERENCE.protagonist;
  }
  if (normalizedName.includes('margot') || normalizedName.includes('perrin') || normalizedName.includes('antagonist')) {
    return CHARACTER_REFERENCE.antagonist;
  }
  return null;
}

export function getCharactersForPath() {
  return [
    CHARACTER_REFERENCE.protagonist,
    CHARACTER_REFERENCE.antagonist,
  ];
}

export default CHARACTER_REFERENCE;
