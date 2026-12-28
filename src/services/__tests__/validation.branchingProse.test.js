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

  test('repairs missing periods right after inline clue chips, preserves existing post-chip periods, and ensures every paragraph ends with terminal punctuation', () => {
    const out = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'He traced a thin dusting of dry chalk dust Ray pinched it between his fingers\n\nHe uncovered the missing 1953 survey sheet. He brushed the margin.\n\nHe tapped the brass ledger latch Margot stepped back\n\nDown the alley the streetlights buzzed,',
        details: [
          { phrase: 'dry chalk dust', note: 'Fresh chalk.', kind: 'phenomenon', evidenceCard: 'Dry Chalk Dust' },
          { phrase: 'missing 1953 survey sheet', note: 'Pulled sheet.', kind: 'symbol', evidenceCard: '1953 Survey Sheet' },
          { phrase: 'brass ledger latch', note: 'Cold latch.', kind: 'symbol', evidenceCard: 'Brass Ledger Latch' },
        ],
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });

    expect(out.opening.text).toContain('a thin dusting of dry chalk dust. Ray pinched it between his fingers.');
    // Existing period right after clue phrase MUST be preserved cleanly
    expect(out.opening.text).toContain('the missing 1953 survey sheet. He brushed the margin.');
    // Missing period before capitalized character + action verb repaired cleanly
    expect(out.opening.text).toContain('the brass ledger latch. Margot stepped back.');
    expect(out.opening.text).toContain('Down the alley the streetlights buzzed.');
    // Clue phrases remain 100% verbatim without forced periods inside phrase
    expect(out.opening.details[0].phrase).toBe('dry chalk dust');
    expect(out.opening.text).toContain(out.opening.details[0].phrase);
  });

  test('enforces strictly unique endpoints across pairs, filters phantom/boilerplate relations, strips meta chapter-title leaks, and parses optional deduction', () => {
    const content = {
      title: 'Below the Boards',
      branchingNarrative: {
        opening: {
          text: 'Ray found the brass tally mark beside Pier Four Gate while Margot Perrin watched the salt fog rise near the cold iron hinge, old survey slip, harbor clerk, and cracked lantern.',
          details: [
            { phrase: 'brass tally mark', note: 'Four strokes', evidenceCard: 'Brass Tally Mark', kind: 'symbol' },
            { phrase: 'Pier Four Gate', note: 'Warm iron', evidenceCard: 'Pier Four Gate', kind: 'place' },
            { phrase: 'Margot Perrin', note: 'Watching quietly', evidenceCard: 'Margot Perrin', kind: 'person' },
            { phrase: 'salt fog rise', note: 'Cold haze', evidenceCard: 'Salt Fog', kind: 'phenomenon' },
            { phrase: 'cold iron hinge', note: 'Unrusted pivot', evidenceCard: 'Cold Iron Hinge', kind: 'symbol' },
            { phrase: 'old survey slip', note: '1953 print', evidenceCard: 'Old Survey Slip', kind: 'place' },
            { phrase: 'harbor clerk', note: 'Shook his head', evidenceCard: 'Harbor Clerk', kind: 'person' },
            { phrase: 'cracked lantern', note: 'Blue flame', evidenceCard: 'Cracked Lantern', kind: 'phenomenon' },
          ],
        },
        firstChoice: { options: [] },
        secondChoices: [],
      },
      relations: [
        { aLabel: 'Bone-Dry Interior Sill', bLabel: 'Brass Tally Mark', revelation: 'Unseen branch phantom.' },
        { aLabel: 'Field cable', bLabel: 'Vault index', revelation: 'Boilerplate pair.' },
        { aLabel: 'Margot Perrin', bLabel: 'Salt Fog', revelation: 'Margot Perrin walks ahead of Salt Fog in "Below the Boards".' },
        { aLabel: 'Margot Perrin', bLabel: 'Pier Four Gate', revelation: 'Repeated Margot endpoint.' },
        { aLabel: 'Margot Perrin', bLabel: 'Brass Tally Mark', revelation: 'Third repeated Margot endpoint.' },
      ],
      deduction: {
        prompt: 'Why did the survey slip match the tally mark?',
        options: [
          { id: 'a', label: 'The same hand filed the slip and cut the gate.', correct: true, reaction: 'Right on the money.' },
          { id: 'b', label: 'Ordinary harbor weather.', correct: false, reaction: 'Look closer.' },
          { id: 'c', label: 'A printer error from 1953.', correct: false, reaction: 'No ink smears like that.' },
        ],
      },
    };

    const out = validationMethods._parseGeneratedContent(content, false);
    expect(out.relations).toHaveLength(4);
    expect(out.relations.some((r) => /Bone-Dry Interior Sill|Field cable|Vault index/i.test(`${r.aLabel} ${r.bLabel}`))).toBe(false);

    // Strictly unique endpoints across all 4 pairs (8 unique labels, 0 duplicates!)
    const endpoints = out.relations.flatMap((r) => [r.aLabel.toLowerCase(), r.bLabel.toLowerCase()]);
    expect(new Set(endpoints).size).toBe(endpoints.length);

    // Zero em dashes and ZERO meta chapter-title leaks ("Below the Boards") in any revelation
    out.relations.forEach((r) => {
      expect(r.revelation).not.toContain('—');
      expect(r.revelation).not.toMatch(/Below the Boards/i);
    });

    // Deduction normalized cleanly
    expect(out.deduction?.prompt).toContain('survey slip');
    expect(out.deduction?.options).toHaveLength(3);
    expect(out.deduction?.options.filter((o) => o.correct)).toHaveLength(1);
  });

  test('title-cases all-lowercase clue labels and bans mechanical "X is what wakes Y" truth templates', () => {
    const content = {
      title: 'Cold Mortar',
      branchingNarrative: {
        opening: {
          text: 'Ray found a dead gray smear beside the iron salt ring in the basement.',
          details: [
            { phrase: 'dead gray smear', note: 'Cold soot.', evidenceCard: 'dead gray smear', kind: 'phenomenon' },
            { phrase: 'iron salt ring', note: 'Etched circle.', evidenceCard: 'iron salt ring', kind: 'symbol' },
          ],
        },
        firstChoice: { options: [] },
        secondChoices: [],
      },
      relations: [
        {
          aLabel: 'iron salt ring',
          bLabel: 'dead gray smear',
          revelation: 'Iron Salt Ring is what wakes Dead Gray Smear. Once the mark dries, the street answers.',
        },
      ],
    };

    const out = validationMethods._parseGeneratedContent(content, false);
    expect(out.branchingNarrative.opening.details[0].evidenceCard).toBe('Dead Gray Smear');
    expect(out.branchingNarrative.opening.details[0].phrase).toBe('dead gray smear');
    expect(out.fragments.map((f) => f.label)).toEqual(expect.arrayContaining(['Dead Gray Smear', 'Iron Salt Ring']));
    out.relations.forEach((r) => {
      expect(r.revelation).not.toMatch(/is what wakes|points straight at|linking two corners/i);
      expect(r.revelation).not.toContain('—');
    });
    // Generic clue labels integrate smoothly in lowercase mid-sentence
    const derived = validationMethods._deriveBondRelation(
      { label: 'Dry Chalk Smear', kind: 'phenomenon' },
      { label: 'Cold Iron Hinge', kind: 'phenomenon' },
    );
    expect(derived.revelation).toContain('cold iron hinge');
    expect(derived.revelation).not.toContain('Cold Iron Hinge');
    expect(derived.revelation).not.toMatch(/points straight at|linking two corners/i);
  });

  test('_alignVisualBeatWithProse never rebrands Fulton Exchange cellar stairs as MARDEN CIVIC ARCHIVE', () => {
    const out = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'Ray descended the wet cellar stairs behind the iron gate, thinking back to the survey drawer he had inspected earlier.',
        visualBeat: {
          locationKey: 'fulton_exchange',
          caption: '9:48 PM, FULTON EXCHANGE',
        },
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });
    expect(out.opening.visualBeat.locationKey).toBe('fulton_exchange');
    expect(out.opening.visualBeat.caption).toBe('9:48 PM, FULTON EXCHANGE');
  });

  test('repairs post-chip periods before While/Three/Margot, scrubs raw metadata clue labels, and never lets departure phrases hijack captions', () => {
    const out = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'The stairs down from Ray\'s third-floor office opened onto the wet street outside Tully\'s Bar. He saw Margot Perrin While the mist rolled past the warm chalk chevron Three shadows leaned near the curb, whispering about "November 28th future date" in the rain.',
        details: [
          { phrase: 'Margot Perrin', note: 'Watching quietly.', kind: 'person', evidenceCard: 'Margot Perrin' },
          { phrase: 'warm chalk chevron', note: 'Still dry.', kind: 'symbol', evidenceCard: 'Warm Chalk Chevron' },
        ],
        visualBeat: {
          locationKey: 'tullys_bar',
          caption: "7:52 AM, TULLY'S BAR",
        },
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });

    expect(out.opening.text).toContain('Margot Perrin. While the mist');
    expect(out.opening.text).toContain('warm chalk chevron. Three shadows');
    expect(out.opening.text).not.toMatch(/November 28th future date/i);
    expect(out.opening.text).toContain('"November 28th"');
    // Departure phrase ("stairs down from Ray's third-floor office") MUST NOT overwrite Tully's Bar
    expect(out.opening.visualBeat.locationKey).toBe('tullys_bar');
    expect(out.opening.visualBeat.caption).toBe("7:52 AM, TULLY'S BAR");

    // Word-level natural casing: lowercases non-proper & hyphenated words while keeping proper nouns
    expect(validationMethods._naturalCluePhrase('Draft From Mortar', { kind: 'phenomenon' })).toBe('draft from mortar');
    expect(validationMethods._naturalCluePhrase('Wall-Bound Horn Note', { kind: 'phenomenon' })).toBe('wall-bound horn note');
    expect(validationMethods._naturalCluePhrase('Cold Mortar Near Fulton Exchange', { kind: 'place' })).toBe('cold mortar near Fulton Exchange');
    expect(validationMethods._naturalCluePhrase('Sheet Nineteen', { kind: 'symbol' })).toBe('Sheet Nineteen');
    expect(validationMethods._naturalCluePhrase('Margot Perrin', { kind: 'person' })).toBe('Margot Perrin');

    // Leading article grammar: capitalized date-modified common nouns keep "The "
    const novBond = validationMethods._deriveBondRelation(
      { label: 'November 28th Future Date', kind: 'phenomenon' },
      { label: 'Benny', kind: 'person' },
    );
    expect(novBond.revelation).toMatch(/\b(?:The|the) November 28th future date\b/);

    // Endpoint grounding & zero verbatim deduction reply duplication
    const frags = [
      { label: 'Inkless Paper Embossing', kind: 'symbol', phrase: 'inkless paper embossing' },
      { label: 'Cold Mortar Seam', kind: 'place', phrase: 'cold mortar seam' },
      { label: 'Sheet Nineteen', kind: 'symbol', phrase: 'Sheet Nineteen' },
      { label: 'Fulton Exchange', kind: 'place', phrase: 'Fulton Exchange' },
    ];
    const deductionReply = 'Sheet Nineteen was sliced from Fulton Exchange long before midnight.';
    const groundedRels = validationMethods._ensureConnectableRelations(
      frags,
      [
        {
          aLabel: 'Inkless Paper Embossing',
          bLabel: 'Cold Mortar Seam',
          // Completely unrelated date-stamp truth -> MUST be replaced with grounded truth
          revelation: 'November 28th future date belongs to a shipping manifest nobody signed.',
          scope: 'chapter',
        },
        {
          aLabel: 'Sheet Nineteen',
          bLabel: 'Fulton Exchange',
          // Duplicates deduction reply verbatim -> MUST be replaced
          revelation: deductionReply,
          scope: 'chapter',
        },
      ],
      2,
      {
        deduction: { options: [{ id: 'a', label: 'A', correct: true, reaction: deductionReply }] },
      },
    );
    const embossRel = groundedRels.find((r) => r.aLabel === 'Inkless Paper Embossing' || r.bLabel === 'Inkless Paper Embossing');
    expect(embossRel.revelation).not.toMatch(/shipping manifest/i);
    expect(embossRel.revelation.toLowerCase()).toMatch(/embossing|mortar/);

    const sheetRel = groundedRels.find((r) => r.aLabel === 'Sheet Nineteen' || r.bLabel === 'Sheet Nineteen');
    expect(sheetRel.revelation).not.toBe(deductionReply);

    // Dangling phrase snap, strict 1-highlight-per-clue dedupe, and Callow Street caption rebind
    const wave11Seg = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'Ray paused along Callow Street in the mist, checking the blank slot beside a tiny brass notch. He noted November 28th on the margin and repeated November 28th aloud.',
        details: [
          { phrase: 'blank slot beside a tiny', note: 'Cut cleanly.', kind: 'place', evidenceCard: 'Blank Slot' },
          { phrase: 'November 28th', note: 'Future date.', kind: 'phenomenon', evidenceCard: 'November 28th' },
          { phrase: 'November 28th', note: 'Duplicate mention.', kind: 'phenomenon', evidenceCard: 'November 28th' },
        ],
        visualBeat: {
          locationKey: 'civic_archive',
          caption: '6:14 PM, MARDEN CIVIC ARCHIVE',
        },
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });
    expect(wave11Seg.opening.details).toHaveLength(2);
    expect(wave11Seg.opening.details[0].phrase).toBe('blank slot beside a tiny brass notch');
    expect(wave11Seg.opening.visualBeat.locationKey).toBe('threshold_rain');
    expect(wave11Seg.opening.visualBeat.caption).toBe('6:14 PM, CALLOW STREET');

    // Wave 12/13: trailing-conjunction snap ("fresh and" -> "fresh and wet"), cross-scene semantic dedupe
    // ("Dry rain-proof mortar" blocks "Dry White Mortar"), AND non-destructive prose preservation
    // (NEVER chopping witness dialogue or choice props like Tully's silver coin mid-scene!)
    const longFiller = Array.from({ length: 12 }, (_, idx) => `Rain drummed steadily along stone gutter number ${idx + 1} without a single passing cab in sight.`).join(' ');
    const wave12Seg = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: `Ray knelt beside the dry rain-proof mortar along the lower sill.\n\nThe hinge grease looked fresh and wet along the jamb. ${longFiller}\n\nTully slid a tarnished silver coin across the counter and spoke about the Tully's unremembered visitor with a beveled bevel near the Frost-pressed edge script and cold cold glass.`,
        details: [
          { phrase: 'dry rain-proof mortar', note: 'Dry in a downpour.', kind: 'place', evidenceCard: 'Dry Rain-Proof Mortar' },
          { phrase: 'fresh and', note: 'Recently oiled.', kind: 'phenomenon', evidenceCard: 'Fresh Hinge Grease' },
        ],
        visualBeat: { locationKey: 'fulton_exchange', caption: '5:46 PM, FULTON EXCHANGE' },
      },
      firstChoice: {
        options: [
          {
            key: '1A',
            response: 'Inside the alley, Ray brushed dry white mortar off the corner bricks.',
            details: [
              // Shares >= 2 stems (dry + mortar) with opening -> MUST be deduped across scenes!
              { phrase: 'dry white mortar', note: 'Duplicate mortar.', kind: 'place', evidenceCard: 'Dry White Mortar' },
            ],
          },
        ],
      },
      secondChoices: [],
    });
    expect(wave12Seg.opening.details[1].phrase).toBe('fresh and wet');
    expect(wave12Seg.firstChoice.options[0].details).toHaveLength(0);
    // Witness dialogue & choice prop ("tarnished silver coin") preserved 100% uncut!
    expect(wave12Seg.opening.text).toContain('tarnished silver coin');
    expect(wave12Seg.opening.text.toLowerCase()).toContain('dry rain-proof mortar');
    expect(wave12Seg.opening.text.toLowerCase()).toContain('fresh and wet');
    // Double-determiner possessive, morphological/duplicate stutters, and mid-sentence hyphenated title-case fixed!
    expect(wave12Seg.opening.text).not.toContain("the Tully's");
    expect(wave12Seg.opening.text).toContain("Tully's unremembered visitor");
    expect(wave12Seg.opening.text).not.toMatch(/beveled bevel/i);
    expect(wave12Seg.opening.text).toContain('beveled edge');
    expect(wave12Seg.opening.text).toContain('the frost-pressed edge script');
    expect(wave12Seg.opening.text).not.toMatch(/cold cold/i);

    // _deriveBondRelation never prepends "the " before possessive proper nouns ("Tully's unremembered visitor")
    const tullyVisitorBond = validationMethods._deriveBondRelation(
      { label: "Tully's Unremembered Visitor", kind: 'person' },
      { label: 'Frost-Pressed Edge Script', kind: 'phenomenon' },
    );
    expect(tullyVisitorBond.revelation).not.toMatch(/\bthe Tully's\b/i);
    expect(tullyVisitorBond.revelation).toContain("Tully's unremembered visitor");

    // Wave 12: Entity-Introduction Guard scrubs unintroduced Margot Perrin & Sal Petrosian from deductions
    const scrubbedDed = validationMethods._normalizeDeduction(
      {
        prompt: 'Who altered the survey index before Ray arrived?',
        options: [
          { id: 'a', label: 'Margot Perrin forged the survey stamp to lure Ray east.', correct: false, reaction: 'Margot Perrin never entered the room.' },
          { id: 'b', label: 'Sal Petrosian bribed the night watchman.', correct: false, reaction: 'Sal Petrosian stayed on the docks.' },
          { id: 'c', label: 'The mortar stayed dry because the wall belongs to a deeper layer.', correct: true, reaction: 'Ray marked the mortar seam.' },
        ],
      },
      {
        previously: 'Ray found an envelope in his office.',
        branchingNarrative: { opening: { text: 'Ray stood alone at Fulton Exchange checking the mortar.' } },
      },
    );
    expect(scrubbedDed.options[0].label).not.toMatch(/Margot|Perrin/i);
    expect(scrubbedDed.options[0].label).toMatch(/unnamed clerk/i);
    expect(scrubbedDed.options[1].label).not.toMatch(/Sal|Petrosian/i);
    expect(scrubbedDed.options[1].label).toMatch(/harbor/i);

    // Wave 12: Generic "altered municipal record beneath Marden" replaced with venue-grounded truth
    const venueRels = validationMethods._ensureConnectableRelations(
      [
        { label: 'Dry Mortar', kind: 'phenomenon', phrase: 'dry mortar' },
        { label: 'Warm Brass', kind: 'phenomenon', phrase: 'warm brass' },
      ],
      [
        {
          aLabel: 'Dry Mortar',
          bLabel: 'Warm Brass',
          revelation: 'Dry mortar and warm brass point to the same altered municipal record beneath Marden.',
          scope: 'chapter',
        },
      ],
      1,
      {
        branchingNarrative: {
          opening: {
            text: 'Ray stood outside Fulton Exchange in the rain.',
            visualBeat: { locationKey: 'fulton_exchange', caption: '5:46 PM, FULTON EXCHANGE' },
          },
        },
      },
    );
    expect(venueRels[0].revelation).not.toMatch(/altered municipal record beneath Marden/i);
    expect(venueRels[0].revelation).toContain('Fulton Exchange');

    // Wave 14: Zero Mad-Libs physicality templates ("fresh ink of", "chill of", "same steady hand on both margins")
    const madLibsCheck = validationMethods._ensureConnectableRelations(
      [
        { label: 'Wax Seal', kind: 'symbol', phrase: 'wax seal' },
        { label: 'Salt Draft', kind: 'phenomenon', phrase: 'salt draft' },
      ],
      [
        {
          aLabel: 'Wax Seal',
          bLabel: 'Salt Draft',
          revelation: 'The fresh ink of the wax seal and the chill of the salt draft share the exact same hour.',
          scope: 'chapter',
        },
      ],
      1,
      {
        branchingNarrative: {
          opening: {
            text: 'Ray stood inside Tully\'s Bar.',
            visualBeat: { locationKey: 'tullys_bar', caption: "5:18 PM, TULLY'S BAR" },
          },
        },
      },
    );
    expect(madLibsCheck[0].revelation).not.toMatch(/fresh ink of|chill of|same steady hand appears on both margins/i);

    // _normalizeDeduction strips doubled articles before possessives ("the Tully's...", "a Margot's...")
    const possessiveDed = validationMethods._normalizeDeduction(
      {
        prompt: "What links the Tully's unremembered visitor to the missing sheet?",
        options: [
          { id: 'a', label: "The Tully's stamp wheel was borrowed off-hours.", correct: true, reaction: "Ray checked the Tully's counter." },
          { id: 'b', label: "A Ray's rival planted a decoy slip.", correct: false, reaction: "Nothing pointed to a rival." },
        ],
      },
      {
        previously: "Ray spoke with Tully at Tully's Bar.",
        branchingNarrative: { opening: { text: "Tully stood behind the mahogany bar." } },
      },
    );
    expect(possessiveDed.prompt).not.toMatch(/\bthe Tully's\b/i);
    expect(possessiveDed.options[0].label).not.toMatch(/\bThe Tully's\b/i);
    expect(possessiveDed.options[1].label).not.toMatch(/\bA Ray's\b/i);

    // Wave 15: Semantic duplicate-clue pair guard rejects "Thirteen counted steps" <-> "Thirteenth Stair Count"
    expect(validationMethods._areLabelsNearDuplicate('Thirteen counted steps', 'Thirteenth Stair Count')).toBe(true);
    expect(validationMethods._areLabelsNearDuplicate('Thirteen counted steps', 'Brass Stamp Wheel')).toBe(false);
    const dedupedRels = validationMethods._ensureConnectableRelations(
      [
        { label: 'Thirteen Counted Steps', kind: 'place', phrase: 'thirteen counted steps' },
        { label: 'Thirteenth Stair Count', kind: 'phenomenon', phrase: 'thirteenth stair count' },
        { label: 'Brass Stamp Wheel', kind: 'symbol', phrase: 'brass stamp wheel' },
        { label: 'Tully', kind: 'person', phrase: 'Tully' },
      ],
      [
        {
          aLabel: 'Thirteen Counted Steps',
          bLabel: 'Thirteenth Stair Count',
          revelation: 'Thirteen counted steps match the thirteenth stair count.',
          scope: 'chapter',
        },
      ],
      2,
      {},
    );
    expect(
      dedupedRels.some(
        (r) => validationMethods._areLabelsNearDuplicate(r.aLabel, r.bLabel),
      ),
    ).toBe(false);

    // Wave 15: Unquoted spoken dialogue right before speech tag is repaired cleanly without touching existing quotes
    const quoted = validationMethods._cleanBranchingProse(
      'you swallowed a bad subpoena, Tully said.\n\n"Check the stairs," Ray answered.',
      { ensureTerminalPunctuation: true },
    );
    expect(quoted).toContain('"You swallowed a bad subpoena," Tully said.');
    expect(quoted).toContain('"Check the stairs," Ray answered.');

    // Wave 16: Location-accurate deduction venue rebinding + mid-phrase capitalization fix + 3rd-person clue note scrub
    const archiveDed = validationMethods._normalizeDeduction(
      {
        prompt: "What links the missing survey Sheet to the lock at Tully's Bar?",
        options: [
          { id: 'a', label: "Someone tampered with the survey Sheet at Tully's Bar.", correct: true, reaction: 'Ray logged the ledger Entry.' },
          { id: 'b', label: 'A routine misfile left the drawer empty.', correct: false, reaction: 'The cut edge ruled out a misfile.' },
        ],
      },
      {
        previously: 'Ray stepped inside the records hall.',
        branchingNarrative: {
          opening: {
            text: 'Ray inspected the empty drawer inside Marden Civic Archive.',
            visualBeat: { locationKey: 'civic_archive', caption: '6:02 PM, MARDEN CIVIC ARCHIVE' },
          },
        },
      },
    );
    expect(archiveDed.prompt).toContain('survey sheet');
    expect(archiveDed.prompt).toContain('at Marden Civic Archive');
    expect(archiveDed.options[0].label).not.toMatch(/at Tully's Bar/i);
    expect(archiveDed.options[0].label).toContain('survey sheet');
    expect(archiveDed.options[0].reaction).toContain('ledger entry');

    const povNotes = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'Ray pinched the cold wax seal until it stung.',
        details: [
          { phrase: 'cold wax seal', note: 'Cold enough to sting my dry thumb and warn me off.', kind: 'symbol', evidenceCard: 'Cold Wax Seal' },
        ],
      },
      firstChoice: { options: [] },
      secondChoices: [],
    });
    expect(povNotes.opening.details[0].note).toBe('Cold enough to sting his dry thumb and warn him off.');

    // Wave 17: Leading determiners/numerals ("Another Bar", "Thirteen Steps") NEVER get "the " prepended ("the another bar")
    const detBond = validationMethods._deriveBondRelation(
      { label: 'Another Bar', kind: 'place' },
      { label: 'Eye-Compass Seal', kind: 'symbol' },
    );
    expect(detBond.revelation).not.toMatch(/\bthe another\b/i);
    expect(detBond.revelation.toLowerCase()).toContain('another bar');

    const detDed = validationMethods._normalizeDeduction(
      {
        prompt: 'Why did the another bar appear on the margin?',
        options: [
          { id: 'a', label: 'The another bar matches an unmapped dockside cellar.', correct: true, reaction: 'Ray underlined the another bar.' },
          { id: 'b', label: 'A printer error duplicated the address.', correct: false, reaction: 'The ink was hand-lettered.' },
        ],
      },
      null,
    );
    expect(detDed.prompt).not.toMatch(/\bthe another\b/i);
    expect(detDed.options[0].label).not.toMatch(/\bthe another\b/i);

    // Wave 18: Monotonic timestamp anchor after previousSceneTimestamp + walking travel-verb consistency + double-metal repair
    const travelAndMetal = validationMethods._normalizeBranchingNarrative({
      opening: {
        text: 'Ray touched the brass latch cast in heavy iron beside the door.',
        visualBeat: { locationKey: 'fulton_exchange', caption: '5:42 PM, FULTON EXCHANGE' },
      },
      firstChoice: {
        options: [
          {
            key: '1A',
            label: 'Walk down Callow Street on foot',
            response: 'Ray drove down Callow Street and stepped out of the cab beside the drain.',
            visualBeat: { locationKey: 'threshold_rain', caption: '5:35 PM, CALLOW STREET' },
          },
        ],
      },
      secondChoices: [
        {
          afterChoice: '1A',
          options: [
            {
              key: '1A-2A',
              label: 'Check the grate',
              response: 'Water pooled along the brick gutter.',
              visualBeat: { locationKey: 'threshold_rain', caption: '5:30 PM, CALLOW STREET' },
            },
          ],
        },
      ],
    });
    expect(travelAndMetal.opening.text).not.toMatch(/brass latch cast in heavy iron/i);
    expect(travelAndMetal.firstChoice.options[0].response).toContain('walked down Callow Street');
    expect(travelAndMetal.firstChoice.options[0].response).not.toMatch(/\bdrove\b|\bstepped out of the cab\b/i);

    const anchored = validationMethods._enforceMonotonicTimestamps(travelAndMetal, '5:49 PM');
    expect(anchored.opening.visualBeat.caption).toContain('5:59 PM');
    expect(anchored.firstChoice.options[0].visualBeat.caption).toContain('6:13 PM');
    expect(anchored.secondChoices[0].options[0].visualBeat.caption).toContain('6:27 PM');

    // Wave 19: Runaway-length trimmer preserves clue sentences while keeping word count <= 88
    const longProse = [
      'Ray stood beside the dry mortar seam in the cellar alcove while sodium light hit the cracked limestone.',
      'He checked his coat pocket twice, listened to the harbor foghorn down the avenue, counted the rusted pipes along the ceiling, checked the wet chalk lines on the slate, watched condensation crawl down the pipe joint, and waited for footsteps above the joists.',
      'Nothing moved overhead except the old radiator ticking in the front room while rainwater drummed against the iron cellar grate along Callow Street until the clock struck six and the alley fell completely silent again.',
    ].join('\n\n');
    const trimmed = validationMethods._trimRunawaySegment(longProse, [{ phrase: 'dry mortar seam' }], 55);
    expect(trimmed).toContain('dry mortar seam');
    expect(trimmed.split(/\s+/).length).toBeLessThanOrEqual(65);

    // Wave 19: Near-duplicate title deduplicator ("Below the Boards" after "Beneath the Boards")
    const dedupedTitle = validationMethods._dedupeNearDuplicateTitle('Below the Boards', ['Beneath the Boards'], '001C');
    expect(dedupedTitle).not.toBe('Below the Boards');
    expect(dedupedTitle).not.toMatch(/\bBoards\b/i);
    expect(validationMethods._dedupeNearDuplicateTitle('The Harbor Fog', ['Beneath the Boards'], '001C')).toBe('The Harbor Fog');

    // Wave 19: Generic Part C "CLUE INSIGHT" replaced with concrete action-tied insight
    const insightOpt = validationMethods._sanitizeChoiceInsight({ label: 'Confront the night clerk', focus: 'CLUE INSIGHT' });
    expect(insightOpt.focus).not.toBe('CLUE INSIGHT');
    expect(insightOpt.focus.toLowerCase()).toContain('confront the night clerk');

    // Wave 19: Unvisited branch contacts excluded from Under-Map pair pools
    const isolatedRels = validationMethods._ensureConnectableRelations(
      [
        { label: "Tully's Unremembered Visitor", kind: 'person', phrase: 'visitor' },
        { label: 'Cut Margin', kind: 'symbol', phrase: 'cut margin' },
        { label: 'Civic Archive Vault', kind: 'place', phrase: 'vault' },
        { label: 'Silver Ink Rubbing', kind: 'phenomenon', phrase: 'rubbing' },
      ],
      [],
      2,
      { unintroducedNames: ['Tully'] },
    );
    expect(isolatedRels.some((r) => /tully/i.test(`${r.aLabel} ${r.bLabel}`))).toBe(false);
  });
});
