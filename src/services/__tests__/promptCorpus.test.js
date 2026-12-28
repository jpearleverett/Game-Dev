/**
 * Guards on the prose corpus that ships inside every generation prompt.
 *
 * The exemplars are the strongest signal the model gets: it matches what it is
 * shown far more reliably than what it is told. Before this suite existed the
 * corpus was verbatim excerpts from a published novel in a different genre, and
 * the prompt instructed the model to write "in the same novel as these
 * passages" — so the register, the paragraph shape and the em dash rule were all
 * being taught wrong by demonstration while being stated correctly in prose.
 */

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => null),
}));
jest.mock('../LLMService', () => ({ llmService: { init: jest.fn(), isConfigured: () => true } }));
jest.mock('../../storage/generatedStoryStorage', () => ({ saveStoryContext: jest.fn(async () => true) }));

import {
  buildMasterSystemPrompt,
  buildPathDecisionsSystemPrompt,
  PATHDECISIONS_PROMPT_TEMPLATE,
  STYLE_EXAMPLES,
  buildExtendedStyleExamples,
  buildManyShotExamples,
} from '../storyGeneration/prompts';
import { EXAMPLE_PASSAGES, EXTENDED_STYLE_GROUNDING, WRITING_STYLE, NEGATIVE_EXAMPLES } from '../../data/storyBible';

const promptBlocks = () => ({
  system: buildMasterSystemPrompt(),
  pathDecisionsSystem: buildPathDecisionsSystemPrompt(),
  pathDecisionsTemplate: PATHDECISIONS_PROMPT_TEMPLATE,
  style: STYLE_EXAMPLES,
  extended: buildExtendedStyleExamples(),
  manyShot: buildManyShotExamples(),
});

const allPassages = () => [
  ...Object.entries(EXAMPLE_PASSAGES),
  ...Object.entries(EXTENDED_STYLE_GROUNDING),
];

describe('the prompt corpus is the game\'s own prose', () => {
  test('no text from another author reaches the model', () => {
    const text = Object.values(promptBlocks()).join('\n');
    expect(text).not.toMatch(/Sean Devine|Jimmy Marcus|Coleman Candy|Deer Island|Annabeth|Dave Boyle/i);
    expect(text).not.toMatch(/Mystic River|Dennis Lehane/i);
  });

  test('every exemplar is grounded in Marden', () => {
    allPassages().forEach(([name, prose]) => {
      expect(`${name}: ${prose}`).toMatch(/Marden|Ray|Coyle|Perrin|Under-?Map|Tully|Underbridge|Civic Archive|Records Annex|Fulton/);
    });
  });
});

describe('the exemplars demonstrate what the rules ask for', () => {
  test('each runs at the segment target rather than being a short excerpt', () => {
    allPassages().forEach(([name, prose]) => {
      const words = prose.trim().split(/\s+/).length;
      // The stated target is 380-420. A corpus of short excerpts is what taught
      // the model to under-write against that number. Asserted as a string so a
      // failure names the exemplar instead of just printing a number.
      const inRange = words >= 340 && words <= 520;
      expect(`${name}: ${words} words, in range: ${inRange}`).toBe(`${name}: ${words} words, in range: true`);
    });
  });

  test('each has real paragraph structure, for a paged reader', () => {
    allPassages().forEach(([name, prose]) => {
      const paragraphs = prose.trim().split(/\n\s*\n/).filter(Boolean);
      expect(`${name} paragraphs: ${paragraphs.length >= 4}`).toBe(`${name} paragraphs: true`);
    });
  });

  test('none contains the em dash the rules forbid', () => {
    allPassages().forEach(([name, prose]) => {
      expect(`${name}: ${prose.includes('—')}`).toBe(`${name}: false`);
    });
  });

  test('none uses the banned constructions', () => {
    const banned = [
      /\bit (?:was|is)n['’]t just\b/i,
      /\bdid ?n['’]t just\b/i,
      /\bmore than just\b/i,
      /\blittle did\b/i,
      /\bunbeknownst\b/i,
      /\bsomehow\b/i,
      /\bseemingly\b/i,
      /\b(?:delve|unravel|tapestry|myriad|whilst)\b/i,
      /(^|\n)\s*Suddenly\b/,
    ];
    allPassages().forEach(([name, prose]) => {
      banned.forEach((re) => {
        expect(`${name} matches ${re}: ${re.test(prose)}`).toBe(`${name} matches ${re}: false`);
      });
    });
  });

  test('all dialogue uses double quotes', () => {
    allPassages().forEach(([name, prose]) => {
      // A single-quoted line of dialogue would demonstrate the wrong punctuation.
      expect(`${name}: ${/(^|\n)\s*['‘][A-Z]/.test(prose)}`).toBe(`${name}: false`);
    });
  });
});

describe('the em dash rule stays credible', () => {
  test('it names the character it bans, and nothing else in the prompt uses one', () => {
    const rule = WRITING_STYLE.absolutelyForbidden.find((r) => /em dash/i.test(r));
    expect(rule).toContain('—');

    Object.entries(promptBlocks()).forEach(([block, text]) => {
      text.split('\n').forEach((line) => {
        if (!line.includes('—')) return;
        // The only legitimate appearance is the rule stating the prohibition.
        expect(`${block}: ${line.trim().slice(0, 80)}`).toMatch(/em dash/i);
      });
    });
  });
});

describe('the retired many-shot corpus stays retired', () => {
  test('it contributes nothing to the prompt', () => {
    expect(buildManyShotExamples()).toBe('');
  });
});

describe('the negative examples annotate themselves, not an earlier draft', () => {
  // Every quoted fragment in `problems` used to come from a badVersion that had
  // since been rewritten: the prompt told the model that "Felt a wave of shock"
  // and "Couldn't help but notice" were the faults in a passage containing
  // neither. A demonstration that does not match its own label teaches nothing.
  const quoted = (line) => Array.from(line.matchAll(/"([^"]{4,})"/g)).map((m) => m[1]);
  const norm = (t) => String(t).replace(/[\u2018\u2019]/g, "'").toLowerCase();

  Object.entries(NEGATIVE_EXAMPLES).forEach(([name, ex]) => {
    test(`${name}: every phrase quoted as a problem appears in its badVersion`, () => {
      const bad = norm(ex.badVersion);
      ex.problems.forEach((p) => {
        quoted(p).forEach((phrase) => {
          expect(`${name} problems quote "${phrase}": ${bad.includes(norm(phrase))}`)
            .toBe(`${name} problems quote "${phrase}": true`);
        });
      });
    });

    test(`${name}: every phrase quoted as working appears in its goodVersion`, () => {
      const good = norm(ex.goodVersion);
      (ex.whyItWorks || []).forEach((w) => {
        quoted(w).forEach((phrase) => {
          expect(`${name} whyItWorks quotes "${phrase}": ${good.includes(norm(phrase))}`)
            .toBe(`${name} whyItWorks quotes "${phrase}": true`);
        });
      });
    });
  });
});

describe('canon and continuity guardrails stay explicit in the system prompt', () => {
  test('master system prompt pins Records Office tenure (5 years), chronological timestamps, location continuity, US English spelling, and 2-3 sentence paragraphs', () => {
    const sys = buildMasterSystemPrompt();
    expect(sys).toMatch(/5 years in the Marden City Records Office/i);
    expect(sys).toMatch(/NEVER write that he spent 10 years in the Records Office/i);
    expect(sys).toMatch(/forward in clock time/i);
    expect(sys).toMatch(/Physical location continuity/i);
    expect(sys).toMatch(/US English noir spelling/i);
    expect(sys).toMatch(/2-3 sentence paragraphs/i);
    expect(sys).toMatch(/Branch-aware character continuity/i);
    expect(sys).toMatch(/never merge two speakers into one paragraph/i);
    expect(sys).toMatch(/Clue-span grammar/i);
    expect(sys).toMatch(/MOST RECENTLY MAPPED truths/i);
    expect(sys).toMatch(/Setting match:/i);
    expect(sys).toMatch(/simple past tense/i);
    expect(sys).toMatch(/Never caption a scene after a place Ray only passed/i);
    expect(sys).toMatch(/EXACTLY 4 bespoke story relations/i);
    expect(sys).toMatch(/SHARED OPENING/i);
    expect(sys).toMatch(/6-8 COMPLETELY UNIQUE landmark labels/i);
    expect(sys).toMatch(/NEVER quote or mention the chapter title/i);
    expect(sys).toMatch(/2 crisp noir paragraphs per segment \(45-75 words MAX/i);
    expect(sys).toMatch(/FORBIDDEN_TITLES/i);
    expect(sys).toMatch(/bespoke action-tied insight subtitles/i);
    expect(sys).toMatch(/STRICT CROSS-BRANCH ISOLATION/i);
    expect(sys).toMatch(/STRICTLY ZERO first-person pronouns.*clue "note" fields/i);
    expect(sys).toMatch(/NEVER have the final sentence before a choice already perform an action/i);
    expect(sys).toMatch(/NEVER write unquoted spoken dialogue/i);
    expect(sys).toMatch(/travel-verb & physical-material consistency/i);
    expect(sys).toMatch(/Rival-Evidence Distractor Rule/i);
    expect(sys).toMatch(/cleanly below the top 18% of the frame/i);
    expect(sys).toMatch(/never "the Tully's" or "the another bar"/i);
    expect(sys).toMatch(/current scene venue and real witnessed scene clues/i);
    expect(sys).toMatch(/Every object, witness reaction, or prop named in a choice button/i);
    expect(sys).toMatch(/Arithmetic, travel-verb & physical-material consistency/i);
    expect(sys).toMatch(/ALWAYS place at least 1 inline clue inside Paragraph 1 of Scene 1/i);
    expect(sys).toMatch(/NEVER naming an unintroduced character/i);
    expect(sys).toMatch(/4-5 crisp, high-impact, semantically distinct anomalies/i);
    expect(sys).toMatch(/Thirteen counted steps/i);
    expect(sys).toMatch(/NEVER cut off Scene 3 mid-confrontation/i);
    expect(sys).toMatch(/NEVER contradict confirmed mapped truths/i);
    expect(sys).toMatch(/NEVER write templated formulas like "X is what wakes Y"/i);
    expect(sys).toMatch(/NEVER paste raw capitalized clue titles verbatim mid-sentence/i);
    expect(sys).toMatch(/prankster, overdue-tab, or clerical-error/i);
    expect(sys).toMatch(/bind every "visualBeat\.caption"/i);
    expect(sys).toMatch(/SINGLE COHERENT LOCATION/i);
    expect(sys).toMatch(/NEVER paste raw metadata clue-label strings/i);
    expect(sys).toMatch(/METHODICAL or OBSERVANT, NEVER BOLD/i);
    expect(sys).toMatch(/NEVER referencing an unseen branch-only detail/i);
    expect(sys).toMatch(/NEVER leave Scene 2 with zero interactive clues/i);
    expect(sys).toMatch(/Same-day elapsed-time phrasing/i);
    expect(sys).toMatch(/exact action-prop\/pose fidelity/i);
    expect(sys).toMatch(/Draw ONLY physical props inside the current room/i);
    expect(sys).toMatch(/NEVER repeat Ray's "five years at the Marden Records Office"/i);
    expect(sys).toMatch(/FORBID clunky hyphenated compounds like "unsealed-by-him"/i);
    expect(sys).toMatch(/physical reality of BOTH connected clues/i);
    expect(sys).toMatch(/three different competing, serious noir interpretations/i);
    expect(sys).toMatch(/deduction \(REQUIRED on every Part A and Part B chapter\)/i);
    expect(sys).toMatch(/pick the matching indoor locationKey/i);
  });
});
