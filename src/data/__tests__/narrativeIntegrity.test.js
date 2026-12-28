import fs from 'fs';
import path from 'path';

import storyNarrative from '../storyNarrative.json';
import { SEASON_ONE_CASES, SEASON_ONE_CASE_COUNT } from '../cases';
import { BRANCHING_OUTLIER_SETS } from '../branchingOutliers';
import { ENDINGS as GALLERY_ENDINGS } from '../endingsData';
import { selectEnding, selectEndingById, closingReport } from '../endings';
import { FIELD_NOTES, FIELD_NOTE_LIST } from '../fieldNotes';
import { BANNED_AI_NAMES, ABSOLUTE_FACTS } from '../storyBible';
import { LOCATION_KEYS, CAMERA_SHOTS, ANOMALY_LEVELS } from '../visualBible';
import { buildRealizedNarrative, fragmentsOnRealizedPath } from '../storyContent';
import {
  createBlankUnderMap,
  addFragments,
  addRelations,
  latentThreadCount,
  FRAGMENT_KIND,
} from '../underMap';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const readRepoFile = (relPath) => fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
const wordCount = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;

const CH1A = storyNarrative.caseContent['001A'].ROOT;
const BN = CH1A.branchingNarrative;

const ALL_13_NODES = [
  { key: 'opening', text: BN.opening.text, details: BN.opening.details, panelKey: BN.opening.panelKey, visualBeat: BN.opening.visualBeat },
  ...BN.firstChoice.options.map((o) => ({
    key: o.key,
    text: o.response,
    details: o.details,
    panelKey: o.panelKey,
    visualBeat: o.visualBeat,
  })),
  ...BN.secondChoices.flatMap((sc) =>
    sc.options.map((o) => ({
      key: o.key,
      afterChoice: sc.afterChoice,
      text: o.response,
      details: o.details,
      panelKey: o.panelKey,
      visualBeat: o.visualBeat,
    })),
  ),
];

const ALL_9_PATHS = BN.secondChoices.flatMap((sc) =>
  sc.options.map((o) => ({
    firstChoice: sc.afterChoice,
    secondChoice: o.key,
  })),
);

describe('001A storyNarrative.json structure, word counts, and prose craft', () => {
  test('aligns Chapter 1A title and supplies a canonical top-level narrative fallback', () => {
    expect(CH1A.title).toBe('The Letter He Never Wrote');
    expect(SEASON_ONE_CASES[0].title).toBe('The Letter He Never Wrote');
    expect(typeof CH1A.narrative).toBe('string');
    expect(wordCount(CH1A.narrative)).toBeGreaterThanOrEqual(600);
    expect(CH1A.narrative).toBe(buildRealizedNarrative(BN, '1A', '1A-2A'));
  });

  test('has all 13 nodes with >= 190 words each and all 9 paths >= 600 words', () => {
    expect(ALL_13_NODES).toHaveLength(13);
    ALL_13_NODES.forEach((node) => {
      const count = wordCount(node.text);
      expect(`${node.key}: ${count} words >= 190`).toBe(`${node.key}: ${count} words >= 190`);
      expect(count).toBeGreaterThanOrEqual(190);
    });

    expect(ALL_9_PATHS).toHaveLength(9);
    ALL_9_PATHS.forEach(({ firstChoice, secondChoice }) => {
      const realized = buildRealizedNarrative(BN, firstChoice, secondChoice);
      expect(wordCount(realized)).toBeGreaterThanOrEqual(600);
    });
  });

  test('every node has a valid panelKey, valid visualBeat, and non-empty verbatim details', () => {
    ALL_13_NODES.forEach((node) => {
      expect(node.panelKey).toBe(node.key);
      expect(node.visualBeat).toBeTruthy();
      expect(LOCATION_KEYS).toContain(node.visualBeat.locationKey);
      expect(CAMERA_SHOTS).toContain(node.visualBeat.camera);
      expect(ANOMALY_LEVELS).toContain(node.visualBeat.anomalyLevel);
      expect(typeof node.visualBeat.subject).toBe('string');
      expect(node.visualBeat.subject.trim().length).toBeGreaterThan(0);
      expect(typeof node.visualBeat.action).toBe('string');
      expect(node.visualBeat.action.trim().length).toBeGreaterThan(0);
      expect(typeof node.visualBeat.lighting).toBe('string');
      expect(node.visualBeat.lighting.trim().length).toBeGreaterThan(0);
      expect(typeof node.visualBeat.caption).toBe('string');
      expect(node.visualBeat.caption.trim().length).toBeGreaterThan(0);
      expect(Array.isArray(node.visualBeat.characters)).toBe(true);
      expect(node.visualBeat.characters.length).toBeGreaterThan(0);

      expect(Array.isArray(node.details)).toBe(true);
      expect(node.details.length).toBeGreaterThanOrEqual(2);
      node.details.forEach((detail) => {
        expect(typeof detail.evidenceCard).toBe('string');
        expect(detail.evidenceCard.trim().length).toBeGreaterThan(0);
        expect(node.text.toLowerCase()).toContain(detail.phrase.toLowerCase());
      });
    });
  });

  test('contains zero em dashes and zero banned AI-ism patterns', () => {
    const raw = JSON.stringify(storyNarrative);
    expect(raw).not.toContain('—');
    const bannedPatterns = [
      /\b(?:delve|unravel|tapestry|myriad|realm|testament|intricate|nuanced|undeniably|profoundly|unmistakabl[ey])\b/i,
      /\b(?:little did|couldn't help but|found himself|wasn't just|isn't just|didn't just)\b/i,
    ];
    bannedPatterns.forEach((re) => {
      expect(raw).not.toMatch(re);
    });
  });
});

describe('001A Under-Map fragments, branch relations, and 001B latent thread', () => {
  const validKinds = new Set(Object.values(FRAGMENT_KIND));

  test('every fragment has a valid kind and a verbatim 2-5 word phrase present in node prose', () => {
    expect(CH1A.fragments.length).toBeGreaterThanOrEqual(12);
    CH1A.fragments.forEach((frag) => {
      expect(validKinds.has(frag.kind)).toBe(true);
      expect(typeof frag.label).toBe('string');
      expect(frag.label.trim().length).toBeGreaterThan(0);
      expect(typeof frag.detail).toBe('string');
      expect(frag.detail.trim().length).toBeGreaterThan(0);
      expect(typeof frag.phrase).toBe('string');

      const phraseWords = wordCount(frag.phrase);
      expect(phraseWords).toBeGreaterThanOrEqual(2);
      expect(phraseWords).toBeLessThanOrEqual(5);

      const appearsInSomeNode = ALL_13_NODES.some((n) =>
        n.text.toLowerCase().includes(frag.phrase.toLowerCase()),
      );
      expect(appearsInSomeNode).toBe(true);
    });
  });

  test('fragment and relation labels are pairwise non-substrings so fuzzy resolution never collides', () => {
    const labels = Array.from(
      new Set([
        ...CH1A.fragments.map((f) => f.label),
        ...CH1A.relations.flatMap((r) => [r.aLabel, r.bLabel]),
      ]),
    );
    for (let i = 0; i < labels.length; i += 1) {
      for (let j = i + 1; j < labels.length; j += 1) {
        const a = labels[i].toLowerCase();
        const b = labels[j].toLowerCase();
        expect(a.includes(b) || b.includes(a)).toBe(false);
      }
    }
  });

  test('every one of the 9 paths collects branch discoveries, activates >= 3 relations, and plants >= 1 latent 001B thread', () => {
    const pathSignatures = new Set();

    ALL_9_PATHS.forEach(({ firstChoice, secondChoice }) => {
      const realized = buildRealizedNarrative(BN, firstChoice, secondChoice);
      const onPath = fragmentsOnRealizedPath(CH1A.fragments, realized);
      expect(onPath.length).toBeGreaterThanOrEqual(6);

      let map = createBlankUnderMap();
      map = addFragments(map, onPath.map((f) => ({ ...f, caseNumber: '001A', chapter: 1 })));
      map = addRelations(map, CH1A.relations, { caseNumber: '001A' });

      expect(map.relations.length).toBeGreaterThanOrEqual(3);
      expect(latentThreadCount(map)).toBeGreaterThanOrEqual(1);

      const has001BLatent = map.latentRelations.some(
        (lr) => lr.bLabel === 'The Missing 1953 Survey Sheet' || lr.aLabel === 'The Missing 1953 Survey Sheet',
      );
      expect(has001BLatent).toBe(true);

      pathSignatures.add(onPath.map((f) => f.label).sort().join('|'));
    });

    // Branching paths produce genuinely distinct Under-Map fragment constellations.
    expect(pathSignatures.size).toBeGreaterThanOrEqual(6);
  });
});

describe('001A cross-branch and timeline continuity invariants', () => {
  const byKey = Object.fromEntries(ALL_13_NODES.map((n) => [n.key, n]));

  test('opening and 1C match Ray Coyle canonical 5 yrs Records + 10 yrs PI (15 yrs total, age 35)', () => {
    expect(byKey.opening.text).toMatch(/five years at the Marden Records Office/i);
    expect(byKey.opening.text).not.toMatch(/ten years at the Records Office/i);
    expect(byKey['1C'].text).toMatch(/fifteen years of habit/i);
    expect(byKey['1C'].text).not.toMatch(/twenty years of habit/i);
    expect(byKey['1C-2C'].text).toMatch(/fifteen years proving/i);
  });

  test('1A sealed-envelope paths never reference an unopened letter or enclosed photo', () => {
    expect(byKey['1A-2A'].text).not.toMatch(/\bthe letter had said\b/i);
    expect(byKey['1A-2B'].text).not.toMatch(/\bname on the photograph\b/i);
    expect(byKey['1A-2B'].text).not.toMatch(/\blooked again at the letter\b/i);
  });

  test('1B opened-letter paths never reference 1C envelope-edge dream-language, a Records Office revolver, or bad arithmetic', () => {
    expect(byKey['1B-2A'].text).not.toMatch(/\brevolver\b/i);
    expect(byKey['1B-2A'].text).not.toMatch(/dream-language from the envelope/i);
    expect(byKey['1B-2B'].text).not.toMatch(/three and a half too fast/i);
    expect(byKey['1B-2C'].text).not.toMatch(/dream-word from the envelope/i);
    expect(byKey['1B-2C'].text).not.toMatch(/\bthe threshold\b/i);
  });

  test('1C paths never reference Margot Perrin or her photograph', () => {
    ['1C', '1C-2A', '1C-2B', '1C-2C'].forEach((key) => {
      const combined = [byKey[key].text, ...(byKey[key].details || []).map((d) => `${d.phrase} ${d.note}`)].join(' ');
      expect(combined).not.toMatch(/\bPerrin\b/i);
      expect(combined).not.toMatch(/\bMargot\b/i);
    });
  });
});

describe('Season 1 cases.js & branchingOutliers.js integrity and lore hygiene', () => {
  const VALID_IMAGE_KEYS = new Set(['buyer', 'default', 'keeper', 'lex', 'silence', 'sparkle', 'voice']);

  test('all 36 cases (001A-012C) preserve structure, Daily Evidence Board word pools, and valid polaroids', () => {
    expect(SEASON_ONE_CASE_COUNT).toBe(36);
    expect(SEASON_ONE_CASES).toHaveLength(36);

    SEASON_ONE_CASES.forEach((c, idx) => {
      const chapter = Math.floor(idx / 3) + 1;
      const letter = ['A', 'B', 'C'][idx % 3];
      expect(c.id).toBe(idx + 1);
      expect(c.caseNumber).toBe(`${String(chapter).padStart(3, '0')}${letter}`);
      expect(c.day).toBe(chapter);

      const mainWords = c.board.mainWords;
      const outlierWords = c.board.outlierWords;
      expect(mainWords).toHaveLength(12);
      expect(new Set(mainWords).size).toBe(12);
      expect(outlierWords).toHaveLength(4);
      expect(new Set(outlierWords).size).toBe(4);

      outlierWords.forEach((w) => {
        expect(mainWords).not.toContain(w);
        expect(c.clueSummaries.outliers[w]).toBeTruthy();
      });

      expect(c.evidenceBoard.polaroids).toHaveLength(3);
      c.evidenceBoard.polaroids.forEach((p) => {
        expect(VALID_IMAGE_KEYS.has(p.imageKey)).toBe(true);
        expect(p.id).not.toMatch(/victoria|claire|silas|blackwell|marcus|blueline/i);
      });

      const bset = BRANCHING_OUTLIER_SETS[c.caseNumber];
      if (bset) {
        expect(bset.ROOT?.sets).toHaveLength(2);
        Object.entries(bset).forEach(([pk, val]) => {
          if (!val || !val.sets) return;
          const allWords = val.sets.flatMap((s) => s.words);
          expect(allWords).toHaveLength(8);
          expect(new Set(allWords).size).toBe(8);
          allWords.forEach((w) => {
            expect(mainWords).not.toContain(w);
          });
        });
      }
    });
  });

  test('zero retired whodunit names, old polaroid IDs, or em dashes exist in player-facing data files', () => {
    const dataFiles = [
      'src/data/cases.js',
      'src/data/branchingOutliers.js',
      'src/data/storyNarrative.json',
      'src/data/endings.js',
      'src/data/endingsData.js',
      'src/data/fieldNotes.js',
    ];

    const retiredPatterns = [
      /\bNadine\b/i,
      /\bStroud\b/i,
      /\bTom Wade\b/i,
      /\bFrank Dolan\b/i,
      /\bRuth Halvorsen\b/i,
      /\bHelen Price\b/i,
      /\bJudge Kovach\b/i,
      /\bWalter Gorman\b/i,
      /\bBeatrice\b/i,
      /\bBrenner\b/i,
      /\bLucia Martinez\b/i,
      /\bRebecca Moss\b/i,
      /\bJames Sullivan\b/i,
      /\bMargaret Coyle\b/i,
      /\bEmma Novak\b/i,
      /\bChronos\b/i,
      /\bGrange\b/i,
      /\bJack Halloway\b/i,
      /\bVictoria Blackwell\b/i,
      /\bAshport\b/i,
      /\bBlueline\b/i,
      /\bFBI\b/,
      /\bmurder\b/i,
      /\balibi\b/i,
      /\bculprit\b/i,
      /CRIME SCENE/i,
      /COVER-UP/i,
      /CORRUPTION/i,
      /001B-victoria/i,
      /002A-claire-dossier/i,
      /002A-silas-surveillance/i,
      /002C-blackwell-skyline/i,
      /003B-marcus-backroom/i,
    ];

    // Proper-noun banned AI names (case-sensitive check prevents false positives on common English verbs like "cross" or "frost").
    const properBannedNames = [
      ...BANNED_AI_NAMES.firstNames,
      ...BANNED_AI_NAMES.surnames.filter((s) => s !== 'Cross' && s !== 'Frost'),
      ...BANNED_AI_NAMES.places,
    ];

    dataFiles.forEach((relPath) => {
      const content = readRepoFile(relPath);
      expect(content).not.toContain('—');
      retiredPatterns.forEach((re) => {
        expect(`${relPath}: ${re.test(content)}`).toBe(`${relPath}: false`);
      });
      properBannedNames.forEach((name) => {
        const re = new RegExp(`\\b${name}\\b`);
        expect(`${relPath} banned ${name}: ${re.test(content)}`).toBe(`${relPath} banned ${name}: false`);
      });
    });
  });

  test('endingsData, endings output, and fieldNotes have diegetic noir copy with zero meta/dev jargon or em dashes', () => {
    expect(GALLERY_ENDINGS.ending_unproven.fullDescription).not.toMatch(/fallback ending|judge the worldview/i);

    FIELD_NOTE_LIST.forEach((note) => {
      expect(note.title).not.toContain('—');
      expect(note.body).not.toContain('—');
      expect(note.body).not.toMatch(/\bJack\b|\bVictoria\b|\bAshport\b/);
    });
    expect(Object.keys(FIELD_NOTES)).toHaveLength(FIELD_NOTE_LIST.length);

    let m = createBlankUnderMap();
    m = {
      ...m,
      theories: [
        { chapter: 2, interpretation: 'The city remembers.', correct: false, grounded: false },
        { chapter: 1, interpretation: 'The seal is a key.', correct: true, grounded: true },
      ],
      foil: { belief: 'The city is a cage.', fromChapter: 1, presence: 2, name: 'Soren' },
    };
    ['ending_clear', 'ending_half', 'ending_deceived', 'ending_unproven'].forEach((id) => {
      const ending = selectEndingById(m, id);
      const report = closingReport(m, ending);
      const allText = [
        ending.title,
        ending.kicker,
        ...ending.body,
        ending.flavorLine || '',
        ending.foilLine || '',
        report.title,
        ...report.lines,
      ].join('\n');
      expect(allText).not.toContain('—');
    });
    expect(selectEnding(m).variant).toBe('half');
  });

  test('helper script and architecture docs contain zero stale Jack/Victoria/Ashport references', () => {
    const staleFiles = [
      'scripts/generate_first_chapter_prompt_doc.js',
      'docs/SEASON_2_ARCHITECTURE.md',
      'docs/undermap_redesign.md',
    ];
    staleFiles.forEach((relPath) => {
      const content = readRepoFile(relPath);
      expect(content).not.toMatch(/\bJack\b|\bVictoria\b|\bBlackwell\b|\bHalloway\b|\bAshport\b/i);
    });
    expect(ABSOLUTE_FACTS.protagonist.fullName).toBe('Ray Coyle');
  });
});
