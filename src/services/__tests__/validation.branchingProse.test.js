jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => null),
}));

jest.mock('../LLMService', () => ({
  llmService: {
    init: jest.fn(async () => {}),
    isConfigured: jest.fn(() => true),
    complete: jest.fn(async () => ({ content: '{}', model: 'test', finishReason: 'STOP' })),
  },
}));

jest.mock('../../storage/generatedStoryStorage', () => ({
  saveStoryContext: jest.fn(async () => true),
}));

import { validationMethods } from '../storyGeneration/validation';

describe('branching narrative prose cleaning', () => {
  test('strips em dashes from opening and option responses', () => {
    const input = {
      opening: { text: 'The rain fell hard—harder than before—on the docks.' },
      firstChoice: {
        prompt: 'What now?',
        options: [
          { key: '1A', label: 'Follow', response: 'Jack moved—quick and low—toward the door.' },
        ],
      },
      secondChoices: [
        {
          afterChoice: '1A',
          options: [
            { key: '2A', label: 'Open it', response: 'He reached out—then stopped cold.' },
          ],
        },
      ],
    };

    const out = validationMethods._normalizeBranchingNarrative(input);

    expect(out.opening.text).not.toMatch(/—/);
    expect(out.opening.text).toContain('hard, harder than before, on the docks');
    expect(out.firstChoice.options[0].response).not.toMatch(/—/);
    expect(out.secondChoices[0].options[0].response).not.toMatch(/—/);
    expect(out.secondChoices[0].options[0].response).toContain('reached out, then stopped cold');
  });

  test('preserves paragraph breaks in multi-paragraph responses', () => {
    const input = {
      opening: { text: 'Paragraph one.\n\nParagraph two.' },
      firstChoice: {
        options: [
          { key: '1A', response: 'First beat.\n\nSecond beat—with a dash.\n\nThird beat.' },
        ],
      },
      secondChoices: [],
    };

    const out = validationMethods._normalizeBranchingNarrative(input);

    // Paragraph breaks survive
    expect(out.opening.text).toBe('Paragraph one.\n\nParagraph two.');
    expect(out.firstChoice.options[0].response.split('\n\n')).toHaveLength(3);
    // Em dash inside a paragraph still removed
    expect(out.firstChoice.options[0].response).not.toMatch(/—/);
    expect(out.firstChoice.options[0].response).toContain('Second beat, with a dash');
  });

  test('still normalizes choice keys', () => {
    const input = {
      opening: { text: 'x' },
      firstChoice: { options: [{ response: 'a' }, { response: 'b' }] },
      secondChoices: [{ afterChoice: '1A', options: [{ key: '2B', response: 'c' }] }],
    };

    const out = validationMethods._normalizeBranchingNarrative(input);

    expect(out.firstChoice.options[0].key).toBe('1A');
    expect(out.firstChoice.options[1].key).toBe('1B');
    expect(out.secondChoices[0].options[0].key).toBe('1A-2B');
  });

  test('_fixTyposLocally enforces US English noir spelling across prose, details, and fragments while preserving case', () => {
    const input = {
      narrative: 'Wet tyres hissed past the grey brick under a strange colour.',
      branchingNarrative: {
        opening: {
          text: 'Grey water pooled around the tyres. Colour drained from the alley.',
          details: [{ phrase: 'Grey water pooled around the tyres', note: 'Cold colour.' }],
        },
        firstChoice: {
          options: [{ key: '1A', response: 'The tyre left a grey mark.', details: [{ phrase: 'grey mark', note: 'Odd' }] }],
        },
        secondChoices: [],
      },
      fragments: [{ label: 'Wet Tracks', phrase: 'around the tyres', detail: 'Grey mud' }],
    };

    const out = validationMethods._fixTyposLocally(input);
    expect(out.narrative).toBe('Wet tires hissed past the gray brick under a strange color.');
    expect(out.branchingNarrative.opening.text).toBe('Gray water pooled around the tires. Color drained from the alley.');
    expect(out.branchingNarrative.opening.details[0].phrase).toBe('Gray water pooled around the tires');
    expect(out.branchingNarrative.firstChoice.options[0].response).toBe('The tire left a gray mark.');
    expect(out.fragments[0].phrase).toBe('around the tires');
    expect(out.fragments[0].detail).toBe('Gray mud');
  });

  test('repairs broken sentences around clue spans, normalizes dialogue quotes, and splits merged multi-speaker dialogue', () => {
    const input = {
      opening: {
        text: 'Ray pulled the missing 1953 survey sheet In its slot sat a dry wax seal.\n\n\u201cYou checked the vault?\u201d Ray asked. \u201cTwice,\u201d Tully said.\n\n\'Nobody signed that drawer,\' the clerk muttered.',
        details: [{ phrase: 'the missing 1953 survey sheet', note: 'Missing plat.' }],
      },
      firstChoice: {
        options: [
          {
            key: '1A',
            response: '"Stay inside," Ray said. "Not a chance," Mona replied.\n\nHe still recalled The Letter He Never Wrote from that afternoon.',
          },
        ],
      },
      secondChoices: [],
    };

    const out = validationMethods._normalizeBranchingNarrative(input);
    expect(out.opening.text).toContain('the missing 1953 survey sheet. In its slot sat a dry wax seal.');
    // Exact clue phrase stays verbatim inside repaired prose
    expect(out.opening.text).toContain(out.opening.details[0].phrase);
    // Curly & single dialogue quotes normalized to standard straight double quotes
    expect(out.opening.text).toContain('"You checked the vault?" Ray asked.\n\n"Twice," Tully said.');
    expect(out.opening.text).toContain('"Nobody signed that drawer," the clerk muttered.');
    // Two distinct speakers split onto separate paragraphs while title-cased titles stay untouched
    expect(out.firstChoice.options[0].response).toContain('"Stay inside," Ray said.\n\n"Not a chance," Mona replied.');
    expect(out.firstChoice.options[0].response).toContain('The Letter He Never Wrote');
  });

  test('aligns mismatched visualBeat locationKey and caption header with opening paragraph physical setting', () => {
    const input = {
      opening: {
        text: 'Ray stepped into the Marden Civic Archive basement and pulled the 1953 plat drawer. A yellowed slip mentioned Fulton Exchange in faded ink.',
        visualBeat: {
          locationKey: 'fulton_exchange',
          camera: 'medium_shot',
          subject: 'Ray at the cabinet',
          action: 'Examining survey drawer',
          lighting: 'fluorescent hum',
          anomalyLevel: 'subtle',
          characters: ['protagonist'],
          caption: '8:14 PM, FULTON EXCHANGE',
        },
      },
      firstChoice: { options: [] },
      secondChoices: [],
    };

    const out = validationMethods._normalizeBranchingNarrative(input);
    expect(out.opening.visualBeat.locationKey).toBe('civic_archive');
    expect(out.opening.visualBeat.caption).toBe('8:14 PM, MARDEN CIVIC ARCHIVE');
  });

  test('_normalizeEchoes prioritizes newest mapped truths (Part B over Part A) when requestUnderMap is supplied', () => {
    const underMap = {
      fragments: [
        { id: 'fa1', label: 'Wax Seal', caseNumber: '001A' },
        { id: 'fa2', label: 'Envelope', caseNumber: '001A' },
        { id: 'fb1', label: 'Vault Ledger', caseNumber: '001B' },
        { id: 'fb2', label: 'Civic Archive', caseNumber: '001B' },
      ],
      connections: [
        { a: 'fa1', b: 'fa2', relationId: 'ra', at: '2026-12-27T10:00:00Z' },
        { a: 'fb1', b: 'fb2', relationId: 'rb', at: '2026-12-27T10:05:00Z' },
      ],
      nodes: [
        { id: 'node_ra', revelation: 'The cold wax seal came from no Marden stationer.' },
        { id: 'node_rb', revelation: 'The vault ledger erased Pier Four from the Civic Archive.' },
      ],
    };

    const rawEchoes = [
      { nodeRef: 'The cold wax seal came from no Marden stationer.', line: 'Old Part A callback.' },
      { nodeRef: 'The vault ledger erased Pier Four from the Civic Archive.', line: 'Fresh Part B callback.' },
    ];

    const out = validationMethods._normalizeEchoes(rawEchoes, underMap);
    expect(out).toHaveLength(2);
    expect(out[0].nodeRef).toBe('The vault ledger erased Pier Four from the Civic Archive.');
  });

  test('negative-location guard prevents rewriting caption to bypassed/relative places like Tullys Bar or Civic Archive', () => {
    // 1. Ray walks past Tully's Bar without looking in -> MUST keep INDUSTRIAL BASIN
    const bypassed = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: "Ray ducked past the glowing door of Tully's Bar without looking in, and reached his sedan along the wet curb, steering west toward the industrial basin.",
        visualBeat: {
          locationKey: 'threshold_rain',
          camera: 'wide_establishing',
          subject: 'Rain-slick industrial basin street',
          action: 'Sedan headlights cutting fog',
          lighting: 'sodium amber',
          anomalyLevel: 'none',
          characters: ['protagonist'],
          caption: '5:44 PM, INDUSTRIAL BASIN',
        },
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });
    expect(bypassed.opening.visualBeat.locationKey).toBe('threshold_rain');
    expect(bypassed.opening.visualBeat.caption).toBe('5:44 PM, INDUSTRIAL BASIN');

    // 2. Office third floor above Tully's Bar recalling a Civic Archive sheet -> NEVER "ABOVE MARDEN CIVIC ARCHIVE"
    const aboveTully = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: "In his third-floor office above Tully's Bar, Ray unfolded a carbon slip pulled years ago from the Marden Civic Archive.",
        visualBeat: {
          locationKey: 'office',
          camera: 'medium_shot',
          subject: 'Ray at his desk',
          action: 'Studying carbon slip',
          lighting: 'desk lamp glow',
          anomalyLevel: 'subtle',
          characters: ['protagonist'],
          caption: "5:30 PM, ABOVE TULLY'S BAR",
        },
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });
    expect(aboveTully.opening.visualBeat.locationKey).toBe('office');
    expect(aboveTully.opening.visualBeat.caption).toBe("5:30 PM, ABOVE TULLY'S BAR");
    expect(aboveTully.opening.visualBeat.caption).not.toContain('CIVIC ARCHIVE');
  });

  test('enforces strictly monotonic forward timestamps across Scene 1 -> Scene 2 -> Scene 3 while allowing valid midnight crossings', () => {
    const out = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'Rain lashed the loading dock.',
        visualBeat: { caption: '5:54 PM, LOADING DOCK', locationKey: 'threshold_rain' },
      },
      firstChoice: {
        options: [
          {
            key: '1A',
            response: 'Ray stepped into the hallway.',
            visualBeat: { caption: '6:14 PM, ARCHIVE HALLWAY', locationKey: 'civic_archive' },
          },
          {
            key: '1B',
            response: 'He watched the late ferry depart.',
            visualBeat: { caption: '11:50 PM, HARBOR PIER', locationKey: 'underbridge_market' },
          },
        ],
      },
      secondChoices: [
        {
          afterChoice: '1A',
          options: [
            {
              key: '1A-2A',
              response: 'At 6:02 PM the fluorescent tube buzzed overhead.',
              visualBeat: { caption: '6:02 PM, ARCHIVE BASEMENT', locationKey: 'civic_archive' },
            },
          ],
        },
        {
          afterChoice: '1B',
          options: [
            {
              key: '1B-2A',
              response: 'Midnight rain pattered across the steel.',
              visualBeat: { caption: '12:08 AM, HARBOR PIER', locationKey: 'underbridge_market' },
            },
            {
              key: '1B-2B',
              response: 'A clock drifted backward.',
              visualBeat: { caption: '11:42 PM, HARBOR PIER', locationKey: 'underbridge_market' },
            },
          ],
        },
      ],
    });

    // 5:54 PM -> 6:14 PM -> 6:02 PM (backward!) fixed to 6:28 PM
    expect(out.secondChoices[0].options[0].visualBeat.caption).toBe('6:28 PM, ARCHIVE BASEMENT');
    expect(out.secondChoices[0].options[0].response).toContain('6:28 PM');
    // 11:50 PM -> 12:08 AM (valid midnight crossing) stays intact
    expect(out.secondChoices[1].options[0].visualBeat.caption).toBe('12:08 AM, HARBOR PIER');
    // 11:50 PM -> 11:42 PM (backward!) advances +14 min across midnight to 12:04 AM
    expect(out.secondChoices[1].options[1].visualBeat.caption).toBe('12:04 AM, HARBOR PIER');
  });

  test('repairs narrator present-tense slips outside dialogue while preserving spoken dialogue verbatim', () => {
    const out = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'Ray skips the glowing door, reaches for his keys, and walks to the curb. "Ray walks past here every night," Tully said. Ray checks the lock and opens the trunk.',
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });

    expect(out.opening.text).toContain('Ray skipped the glowing door, reached for his keys, and walked to the curb.');
    expect(out.opening.text).toContain('"Ray walks past here every night," Tully said.');
    expect(out.opening.text).toContain('Ray checked the lock and opened the trunk.');
  });

  test('repairs missing periods right after inline clue chips and ensures every paragraph ends with terminal punctuation', () => {
    const out = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'He traced a thin dusting of dry chalk dust Ray pinched it between his fingers\n\nDown the alley the streetlights buzzed,',
        details: [{ phrase: 'dry chalk dust', note: 'Fresh chalk.', kind: 'phenomenon', evidenceCard: 'Dry Chalk Dust' }],
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });

    expect(out.opening.text).toContain('a thin dusting of dry chalk dust. Ray pinched it between his fingers.');
    expect(out.opening.text).toContain('Down the alley the streetlights buzzed.');
    // Clue phrase remains 100% verbatim without forced period inside phrase
    expect(out.opening.details[0].phrase).toBe('dry chalk dust');
    expect(out.opening.text).toContain(out.opening.details[0].phrase);
  });

  test('filters unseen phantom/boilerplate relations and guarantees 4 bespoke chapter-themed relations from valid opening fragments', () => {
    const content = {
      title: 'The Ledger at Fulton',
      branchingNarrative: {
        opening: {
          text: 'Ray found the brass tally mark beside Pier Four Gate while Margot Perrin watched the salt fog rise.',
          details: [
            { phrase: 'brass tally mark', note: 'Four strokes', evidenceCard: 'Brass Tally Mark', kind: 'symbol' },
            { phrase: 'Pier Four Gate', note: 'Warm iron', evidenceCard: 'Pier Four Gate', kind: 'place' },
            { phrase: 'Margot Perrin', note: 'Watching quietly', evidenceCard: 'Margot Perrin', kind: 'person' },
            { phrase: 'salt fog rise', note: 'Cold haze', evidenceCard: 'Salt Fog', kind: 'phenomenon' },
          ],
        },
        firstChoice: { options: [] },
        secondChoices: [],
      },
      relations: [
        { aLabel: 'Bone-Dry Interior Sill', bLabel: 'Brass Tally Mark', revelation: 'Unseen branch phantom.' },
        { aLabel: 'Field cable', bLabel: 'Vault index', revelation: 'Boilerplate pair.' },
        { aLabel: 'Brass Tally Mark', bLabel: 'Pier Four Gate', revelation: 'The tally mark claims Pier Four Gate.' },
      ],
    };

    const out = validationMethods._parseGeneratedContent(content, false);
    expect(out.relations.length).toBeGreaterThanOrEqual(4);
    expect(out.relations.some((r) => /Bone-Dry Interior Sill|Field cable|Vault index/i.test(`${r.aLabel} ${r.bLabel}`))).toBe(false);
    // Synthesized relations cite the chapter title cleanly with zero em dashes
    out.relations.forEach((r) => {
      expect(r.revelation).not.toContain('—');
    });
    expect(out.relations.some((r) => r.revelation.includes('The Ledger at Fulton'))).toBe(true);
  });
});
