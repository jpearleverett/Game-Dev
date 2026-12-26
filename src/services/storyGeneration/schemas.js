/**
 * Structured output schemas for Gemini 4 Helium story generation & comic panel art direction.
 */

import { LOCATION_KEYS, CAMERA_SHOTS, ANOMALY_LEVELS } from '../../data/visualBible';

/**
 * Structured graphic-novel panel direction emitted for every narrative segment.
 * Used by ComicPanelService to drive Gemini Nano Banana 3 just-in-time on the
 * player's chosen path, and to pick the instant bundled fallback panel.
 */
export const VISUAL_BEAT_SCHEMA = {
  type: 'object',
  description: 'Art direction for the graphic-novel detective comic panel opening this segment. Pure visual description; NEVER ask for text inside the illustration.',
  properties: {
    locationKey: {
      type: 'string',
      enum: LOCATION_KEYS,
      description: 'Closest Marden location anchor for this beat.',
    },
    camera: {
      type: 'string',
      enum: CAMERA_SHOTS,
      description: 'Comic panel camera framing.',
    },
    subject: {
      type: 'string',
      description: 'Concrete focal visual subject (10-25 words). E.g. "Wet stone stairwell beneath Cantwell Viaduct with a fresh chalk mark on the third riser".',
    },
    action: {
      type: 'string',
      description: 'What is physically happening in the frame (10-25 words).',
    },
    lighting: {
      type: 'string',
      description: 'Noir lighting mood (6-16 words). E.g. "Sodium streetlamp glare cutting across slick wet brickwork".',
    },
    anomalyLevel: {
      type: 'string',
      enum: ANOMALY_LEVELS,
      description: 'How strongly the supernatural Under-Map bleeds into this panel: none (grounded noir), subtle (one cold silver-cyan glint), bleed (cyan/violet double-exposure seam), fracture (stark cyan/crimson reality crack).',
    },
    characters: {
      type: 'array',
      items: { type: 'string' },
      description: 'Canonical characters visible in frame: use "protagonist" for Ray Coyle, "antagonist" for Margot Perrin, "other_reader" for The Other Reader, or omit/empty for purely environmental shots.',
    },
    caption: {
      type: 'string',
      description: 'Short noir comic caption rendered in React Native (3-8 words, uppercase-ready, e.g. "11:48 PM — CORLISS & NINTH"). NEVER rendered inside the AI image.',
    },
  },
  required: ['locationKey', 'camera', 'subject', 'action', 'lighting', 'anomalyLevel', 'characters', 'caption'],
};

/**
 * Schema for a single tappable detail within narrative text
 */
export const DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    phrase: {
      type: 'string',
      description: 'Exact verbatim substring in the narrative text that can be tapped (2-5 words, must match prose character-for-character)',
    },
    note: {
      type: 'string',
      description: "Ray's internal observation when the player taps this detail (15-25 words)",
    },
    evidenceCard: {
      type: 'string',
      description: 'Short label for this detail (2-4 words), e.g. "Cold Wax Seal" or "Missing Sheet 19". Always fill for anomalies; becomes the Under-Map fragment name.',
    },
    kind: {
      type: 'string',
      enum: ['symbol', 'place', 'person', 'phenomenon'],
      description: 'If this detail is a collectable Under-Map anomaly, set its kind (symbol/place/person/phenomenon) and evidenceCard label.',
    },
  },
  required: ['phrase', 'note'],
};

/**
 * Schema for a single choice option at a branch point
 */
export const CHOICE_OPTION_SCHEMA = {
  type: 'object',
  properties: {
    key: {
      type: 'string',
      description: 'Unique identifier: "1A", "1B", "1C" for first choice',
    },
    label: {
      type: 'string',
      description: 'Short action label (2-5 words, imperative). Distinct action from other options; make 1C an unconventional wildcard choice.',
    },
    response: {
      type: 'string',
      description: 'Narrative response when player selects this option (target 380-420 words; never below 320).',
    },
    summary: {
      type: 'string',
      description: 'One-sentence summary of what happens on this path (15-25 words) for decision context.',
    },
    visualBeat: VISUAL_BEAT_SCHEMA,
    details: {
      type: 'array',
      items: DETAIL_SCHEMA,
      description: '1-2 tappable details within this response segment',
    },
  },
  required: ['key', 'label', 'response', 'summary', 'visualBeat'],
};

/**
 * Schema for a choice point in the narrative
 */
export const CHOICE_POINT_SCHEMA = {
  type: 'object',
  properties: {
    prompt: {
      type: 'string',
      description: 'Brief context for the choice (5-15 words). E.g. "How does Ray respond?"',
    },
    options: {
      type: 'array',
      items: CHOICE_OPTION_SCHEMA,
      minItems: 3,
      maxItems: 3,
      description: 'Exactly 3 distinct options for the player',
    },
  },
  required: ['prompt', 'options'],
};

/**
 * Schema for a second-level choice (after first choice, leading to endings)
 */
export const SECOND_CHOICE_SCHEMA = {
  type: 'object',
  properties: {
    afterChoice: {
      type: 'string',
      description: 'Which first choice this follows: "1A", "1B", or "1C"',
    },
    prompt: {
      type: 'string',
      description: 'Brief context for this choice point (5-15 words)',
    },
    options: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            description: 'Full key: "1A-2A", "1A-2B", "1A-2C", etc.',
          },
          label: {
            type: 'string',
            description: 'Short action label (2-5 words). Make 2C an unconventional wildcard choice.',
          },
          response: {
            type: 'string',
            description: 'Ending narrative segment (target 380-420 words; never below 320).',
          },
          summary: {
            type: 'string',
            description: 'One-sentence summary of this path ending (15-25 words).',
          },
          visualBeat: VISUAL_BEAT_SCHEMA,
          details: {
            type: 'array',
            items: DETAIL_SCHEMA,
            description: '1-2 tappable details within this ending segment',
          },
        },
        required: ['key', 'label', 'response', 'summary', 'visualBeat'],
      },
      minItems: 3,
      maxItems: 3,
    },
  },
  required: ['afterChoice', 'prompt', 'options'],
};

/**
 * Complete schema for a branching narrative subchapter
 */
export const BRANCHING_NARRATIVE_SCHEMA = {
  type: 'object',
  properties: {
    opening: {
      type: 'object',
      description: 'Shared opening segment (target 380-420 words; never below 320)',
      properties: {
        text: {
          type: 'string',
          description: 'Opening narrative setting the scene and leading to the first choice (target 380-420 words; never below 320)',
        },
        visualBeat: VISUAL_BEAT_SCHEMA,
        details: {
          type: 'array',
          items: DETAIL_SCHEMA,
          description: '1-2 tappable details in the opening',
        },
      },
      required: ['text', 'visualBeat'],
    },
    firstChoice: CHOICE_POINT_SCHEMA,
    secondChoices: {
      type: 'array',
      items: SECOND_CHOICE_SCHEMA,
      minItems: 3,
      maxItems: 3,
      description: 'Three second-choice points, one for each first choice option (1A, 1B, 1C)',
    },
  },
  required: ['opening', 'firstChoice', 'secondChoices'],
};

/**
 * Shared Under-Map output fields for A, B, and C subchapters
 */
export const UNDER_MAP_OUTPUT_FIELDS = {
  fragments: {
    type: 'array',
    description: 'REQUIRED: 3-5 striking anomalies Ray notices in THIS scene (symbol, place, person, phenomenon). Exact prose wording; must support at least two relations.',
    items: {
      type: 'object',
      properties: {
        label: { type: 'string', description: 'Short name (2-5 words), reused verbatim if recurring.' },
        kind: { type: 'string', enum: ['symbol', 'place', 'person', 'phenomenon'] },
        detail: { type: 'string', description: "Ray's one-line note on why it is strange (10-20 words)." },
        phrase: { type: 'string', description: 'EXACT verbatim substring (2-5 words) from your prose where this fragment first appears.' },
        anomalous: { type: 'boolean', description: 'True if part of the hidden Under-Map layer; false for ordinary texture.' },
      },
      required: ['label', 'kind'],
    },
  },
  relations: {
    type: 'array',
    description: 'Author 4 relations by EXACT fragment label: TWO between fragments in THIS scene; ONE linking a fragment here to an already-held fragment from <under_map_state> (omit if none held yet); and ONE dangling thread linking a fragment here to a named fragment a future scene will introduce. Prefer bond grammar: SYMBOL marked into PLACE; PHENOMENON clings to PERSON; PLACE remembers PERSON; SYMBOL triggers PHENOMENON.',
    items: {
      type: 'object',
      properties: {
        aLabel: { type: 'string', description: 'Exact label of the first fragment.' },
        bLabel: { type: 'string', description: 'Exact label of the second fragment.' },
        revelation: { type: 'string', description: 'The TRUE secret this connection reveals (one sentence).' },
        scope: {
          type: 'string',
          enum: ['chapter', 'arc'],
          description: "Default 'chapter'. Use 'arc' ONLY for rare series-level keystone truths connecting recurring motifs.",
        },
        falseReadings: {
          type: 'array',
          description: 'Exactly TWO plausible but FALSE one-sentence readings of this same pair.',
          items: { type: 'string' },
          minItems: 2,
          maxItems: 2,
        },
      },
      required: ['aLabel', 'bLabel', 'revelation', 'falseReadings'],
    },
  },
  echoes: {
    type: 'array',
    description: 'If THIS scene builds on a truth already revealed in <under_map_state>, add up to 2 callbacks. Omit otherwise.',
    items: {
      type: 'object',
      properties: {
        nodeRef: { type: 'string', description: 'The revealed truth this scene builds on (quoted closely from <under_map_state>).' },
        line: { type: 'string', description: 'The in-fiction sentence in THIS scene that pays it off.' },
      },
      required: ['nodeRef', 'line'],
    },
    maxItems: 2,
  },
  beliefResolution: {
    type: 'object',
    description: 'OMIT unless an unresolved sealed belief is listed in <under_map_state> AND this scene bears it out or subverts it.',
    properties: {
      resolvesChapter: { type: 'integer', description: 'Chapter number the resolved belief was sealed in.' },
      correct: { type: 'boolean', description: 'True if reality confirms the belief; false if it subverts it.' },
      line: { type: 'string', description: 'In-fiction sentence showing the belief confirmed or undone.' },
    },
    required: ['resolvesChapter', 'correct'],
  },
  foilName: {
    type: 'string',
    description: 'OMIT unless <the_other_reader> instructs you to name The Other Reader (presence >= 2). Use a grounded non-AI-cliché name.',
  },
};

const BRIEFING_SCHEMA = {
  type: 'object',
  description: 'Under-Map investigation dossier briefing for this subchapter',
  properties: {
    summary: {
      type: 'string',
      description: 'One-sentence investigation focus for this scene, e.g. "Trace the missing 1953 survey sheet back to Fulton Exchange."',
    },
    objectives: {
      type: 'array',
      items: { type: 'string' },
      description: '2-3 concrete Under-Map directives for Ray, e.g. "Log repeating marks", "Test the discrepancy in municipal plats"',
    },
  },
  required: ['summary', 'objectives'],
};

const NARRATIVE_THREADS_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      type: {
        type: 'string',
        enum: ['appointment', 'revelation', 'investigation', 'relationship', 'physical_state', 'promise', 'threat'],
      },
      description: {
        type: 'string',
        description: 'Brief concrete description (e.g. "Ray promised Mona Prine he would return Tuesday before dark")',
      },
      status: {
        type: 'string',
        enum: ['active', 'resolved', 'failed'],
      },
      urgency: {
        type: 'string',
        enum: ['critical', 'normal', 'background'],
      },
      characters: {
        type: 'array',
        items: { type: 'string' },
      },
      dueChapter: {
        type: 'number',
      },
    },
    required: ['type', 'description', 'status', 'urgency'],
  },
  description: 'Active, resolved, or failed story threads.',
};

/**
 * Schema for regular A/B subchapters (full branching)
 */
export const STORY_CONTENT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Evocative subchapter title, 2-5 words' },
    bridge: { type: 'string', description: 'One short hook sentence (max 15 words)' },
    previously: { type: 'string', description: 'Concise 1-2 sentence recap of the previous subchapter (max 40 words), third-person past tense.' },
    branchingNarrative: BRANCHING_NARRATIVE_SCHEMA,
    briefing: BRIEFING_SCHEMA,
    narrativeThreads: NARRATIVE_THREADS_SCHEMA,
    ...UNDER_MAP_OUTPUT_FIELDS,
  },
  propertyOrdering: [
    'title', 'bridge', 'previously', 'briefing', 'narrativeThreads',
    'branchingNarrative',
    'fragments', 'relations', 'echoes', 'beliefResolution', 'foilName',
  ],
  required: ['title', 'bridge', 'previously', 'branchingNarrative', 'briefing', 'narrativeThreads', 'fragments', 'relations'],
};

// ============================================================================
// LAZY BRANCHING SCHEMAS (Layer 1 up front, Layer 2 on demand after Choice 1)
// ============================================================================
const SECOND_CHOICE_OPTION_LABEL_SCHEMA = {
  type: 'object',
  properties: {
    key: { type: 'string', description: 'Full key: "1A-2A", "1A-2B", "1A-2C", etc.' },
    label: { type: 'string', description: 'Short action label (2-5 words). Make 2C an unconventional wildcard.' },
    summary: { type: 'string', description: 'One-sentence summary of this path ending (15-25 words).' },
  },
  required: ['key', 'label', 'summary'],
};

const SECOND_CHOICE_LABELS_SCHEMA = {
  type: 'object',
  properties: {
    afterChoice: { type: 'string', description: '"1A", "1B", or "1C"' },
    prompt: { type: 'string', description: 'Brief choice prompt (5-15 words)' },
    options: {
      type: 'array',
      items: SECOND_CHOICE_OPTION_LABEL_SCHEMA,
      minItems: 3,
      maxItems: 3,
    },
  },
  required: ['afterChoice', 'prompt', 'options'],
};

export const BRANCHING_LAYER1_SCHEMA = {
  type: 'object',
  properties: {
    opening: BRANCHING_NARRATIVE_SCHEMA.properties.opening,
    firstChoice: CHOICE_POINT_SCHEMA,
    secondChoices: {
      type: 'array',
      items: SECOND_CHOICE_LABELS_SCHEMA,
      minItems: 3,
      maxItems: 3,
      description: 'Three second-choice points (labels & summaries only; bodies generated on demand)',
    },
  },
  required: ['opening', 'firstChoice', 'secondChoices'],
};

export const STORY_CONTENT_LAYER1_SCHEMA = {
  type: 'object',
  properties: {
    ...STORY_CONTENT_SCHEMA.properties,
    branchingNarrative: BRANCHING_LAYER1_SCHEMA,
  },
  propertyOrdering: STORY_CONTENT_SCHEMA.propertyOrdering,
  required: STORY_CONTENT_SCHEMA.required,
};

export const SECOND_CHOICE_RESPONSES_SCHEMA = {
  type: 'object',
  properties: {
    afterChoice: { type: 'string', description: '"1A", "1B", or "1C"' },
    responses: {
      type: 'array',
      description: 'Exactly 3 response bodies, one per second-choice option, matched by key.',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'Option key, e.g. "1A-2B"' },
          response: { type: 'string', description: 'Ending narrative segment (target 380-420 words; never below 320).' },
          visualBeat: VISUAL_BEAT_SCHEMA,
          details: { type: 'array', items: DETAIL_SCHEMA, description: '1-2 tappable details in this ending' },
        },
        required: ['key', 'response', 'visualBeat'],
      },
      minItems: 3,
      maxItems: 3,
    },
  },
  required: ['afterChoice', 'responses'],
};

// ============================================================================
// DECISION POINT SCHEMA (C subchapters — belief-framed)
// ============================================================================
export const DECISION_ONLY_SCHEMA = {
  type: 'object',
  properties: {
    decisionContext: { type: 'string' },
    decision: {
      type: 'object',
      properties: {
        intro: { type: 'string', description: '1-2 sentences framing the competing belief Ray must commit to' },
        optionA: {
          type: 'object',
          properties: {
            key: { type: 'string', enum: ['A'] },
            title: { type: 'string', description: 'Declarative BELIEF about the hidden world (3-8 words), NOT an imperative errand.' },
            focus: { type: 'string', description: 'What this reading explains and what direction committing to it pulls the story.' },
            personalityAlignment: { type: 'string', enum: ['aggressive', 'methodical', 'balanced'] },
            narrativeSetup: { type: 'string' },
          },
          required: ['key', 'title', 'focus', 'personalityAlignment', 'narrativeSetup'],
        },
        optionB: {
          type: 'object',
          properties: {
            key: { type: 'string', enum: ['B'] },
            title: { type: 'string', description: 'Opposed declarative BELIEF about the hidden world (3-8 words), NOT an imperative errand.' },
            focus: { type: 'string', description: 'What this reading explains and what direction committing to it pulls the story.' },
            personalityAlignment: { type: 'string', enum: ['aggressive', 'methodical', 'balanced'] },
            narrativeSetup: { type: 'string' },
          },
          required: ['key', 'title', 'focus', 'personalityAlignment', 'narrativeSetup'],
        },
      },
      required: ['intro', 'optionA', 'optionB'],
    },
    keyMoments: { type: 'array', items: { type: 'string' } },
    emotionalArc: { type: 'string' },
  },
  required: ['decisionContext', 'decision', 'keyMoments', 'emotionalArc'],
};

export const DECISION_CONTENT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Evocative subchapter title, 2-5 words' },
    bridge: { type: 'string', description: 'One short hook sentence (max 15 words)' },
    previously: { type: 'string', description: 'Concise 1-2 sentence recap (max 40 words), third-person past tense.' },
    decision: {
      type: 'object',
      description: 'Chapter climax belief decision: two competing declarative readings (A and B) of what the Under-Map is doing.',
      properties: {
        intro: { type: 'string', description: '1-2 sentences framing the belief question (max 50 words)' },
        optionA: {
          type: 'object',
          properties: {
            key: { type: 'string', enum: ['A'], description: 'Always "A"' },
            title: { type: 'string', description: 'Declarative BELIEF about the hidden world (3-8 words), e.g. "Perrin is guiding you in". NOT an imperative action.' },
            focus: { type: 'string', description: 'What this reading explains and where committing to it pulls the story (1 sentence).' },
            personalityAlignment: { type: 'string', enum: ['aggressive', 'methodical', 'balanced'] },
          },
          required: ['key', 'title', 'focus', 'personalityAlignment'],
        },
        optionB: {
          type: 'object',
          properties: {
            key: { type: 'string', enum: ['B'], description: 'Always "B"' },
            title: { type: 'string', description: 'Opposed declarative BELIEF about the hidden world (3-8 words), e.g. "Perrin is the lock, not the key". NOT an imperative action.' },
            focus: { type: 'string', description: 'What this reading explains and where committing to it pulls the story (1 sentence).' },
            personalityAlignment: { type: 'string', enum: ['aggressive', 'methodical', 'balanced'] },
          },
          required: ['key', 'title', 'focus', 'personalityAlignment'],
        },
      },
      required: ['intro', 'optionA', 'optionB'],
    },
    branchingNarrative: BRANCHING_NARRATIVE_SCHEMA,
    briefing: BRIEFING_SCHEMA,
    narrativeThreads: NARRATIVE_THREADS_SCHEMA,
    ...UNDER_MAP_OUTPUT_FIELDS,
  },
  propertyOrdering: [
    'title', 'bridge', 'previously', 'decision', 'briefing', 'narrativeThreads',
    'branchingNarrative',
    'fragments', 'relations', 'echoes', 'beliefResolution', 'foilName',
  ],
  required: ['title', 'bridge', 'previously', 'decision', 'branchingNarrative', 'briefing', 'narrativeThreads', 'fragments', 'relations'],
};

export const DECISION_CONTENT_LAYER1_SCHEMA = {
  type: 'object',
  properties: {
    ...DECISION_CONTENT_SCHEMA.properties,
    branchingNarrative: BRANCHING_LAYER1_SCHEMA,
  },
  propertyOrdering: DECISION_CONTENT_SCHEMA.propertyOrdering,
  required: DECISION_CONTENT_SCHEMA.required,
};

// ============================================================================
// PATHDECISIONS SCHEMA — 9 path-specific belief variants on C subchapters
// ============================================================================
export const PATH_DECISION_OPTION_SCHEMA = {
  type: 'object',
  properties: {
    key: { type: 'string' },
    title: { type: 'string' },
    focus: { type: 'string' },
    personalityAlignment: { type: 'string' },
  },
};

export const SINGLE_PATH_DECISION_SCHEMA = {
  type: 'object',
  properties: {
    intro: { type: 'string' },
    optionA: PATH_DECISION_OPTION_SCHEMA,
    optionB: PATH_DECISION_OPTION_SCHEMA,
  },
};

export const PATHDECISIONS_ONLY_SCHEMA = {
  type: 'object',
  properties: {
    pathDecisions: {
      type: 'array',
      description: '9 path-specific belief decisions, one per branching path through this C subchapter',
      items: {
        type: 'object',
        properties: {
          pathKey: { type: 'string', description: '1A-2A through 1C-2C' },
          intro: { type: 'string', description: '1-2 sentences framing the competing belief for this path' },
          optionA: {
            type: 'object',
            properties: {
              key: { type: 'string', enum: ['A'] },
              title: { type: 'string', description: 'Declarative belief about the hidden world (3-8 words)' },
              focus: { type: 'string', description: 'The reading + where committing to it pulls the story (1 sentence)' },
              personalityAlignment: { type: 'string', enum: ['aggressive', 'methodical', 'balanced'] },
              evidence: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 2 short references to truths revealed in <under_map_state> that this reading leans on.',
              },
            },
            required: ['key', 'title', 'focus', 'personalityAlignment'],
          },
          optionB: {
            type: 'object',
            properties: {
              key: { type: 'string', enum: ['B'] },
              title: { type: 'string', description: 'Opposed declarative belief (3-8 words)' },
              focus: { type: 'string', description: 'The reading + its direction (1 sentence)' },
              personalityAlignment: { type: 'string', enum: ['aggressive', 'methodical', 'balanced'] },
              evidence: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 2 short references to truths revealed in <under_map_state> that this reading leans on.',
              },
            },
            required: ['key', 'title', 'focus', 'personalityAlignment'],
          },
          groundedKey: {
            type: 'string',
            enum: ['A', 'B'],
            description: 'Which option is better supported by the truths revealed on the Under-Map (or by this path\'s own facts if none revealed yet).',
          },
        },
        required: ['pathKey', 'intro', 'optionA', 'optionB', 'groundedKey'],
      },
      minItems: 9,
      maxItems: 9,
    },
  },
  required: ['pathDecisions'],
};
