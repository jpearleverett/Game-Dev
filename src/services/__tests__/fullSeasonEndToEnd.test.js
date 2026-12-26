jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => null),
}));

import { advanceWithDecision } from '../../utils/storyAdvance';
import {
  addFragments,
  addRelations,
  claimByFoil,
  createBlankUnderMap,
  descentStateFor,
  fragmentId,
  FREEFORM_DESCENT_KEY,
  recordTheory,
  removeTheory,
  resolveReading,
  resolveTheory,
  senseConnection,
  updateDescentState,
} from '../../data/underMap';
import { selectEnding } from '../../data/endings';
import { ABSOLUTE_FACTS, BANNED_AI_NAMES } from '../../data/storyBible';
import { createBlankProgress } from '../../storage/progressStorage';
import { TOTAL_CHAPTERS } from '../storyGeneration/constants';

describe('Full 12-chapter season end-to-end invariants', () => {
  it('defaults dailyPacingEnabled to false so all 12 chapters advance continuously without lock timers', () => {
    expect(createBlankProgress().settings.dailyPacingEnabled).toBe(false);

    let campaign = {
      active: true,
      chapter: 1,
      subchapter: 1,
      activeCaseNumber: '001A',
      currentPathKey: 'ROOT',
      choiceHistory: [],
      pathHistory: { 1: 'ROOT' },
      completedCaseNumbers: [],
      awaitingDecision: false,
      nextStoryUnlockAt: null,
    };

    for (let ch = 1; ch < TOTAL_CHAPTERS; ch += 1) {
      const cCase = `${String(ch).padStart(3, '0')}C`;
      const result = advanceWithDecision(
        { ...campaign, chapter: ch, subchapter: 3, activeCaseNumber: cCase },
        {
          decisionCase: cCase,
          optionKey: 'A',
          optionTitle: `Chapter ${ch} reading`,
          timestamp: new Date().toISOString(),
          dailyPacingEnabled: false,
          fullUnlock: false,
        },
      );
      expect(result.nextStoryUnlockAt).toBeNull();
      expect(result.chapter).toBe(ch + 1);
      expect(result.activeCaseNumber).toBe(`${String(ch + 1).padStart(3, '0')}A`);
      campaign = result;
    }

    expect(campaign.chapter).toBe(TOTAL_CHAPTERS);
  });

  it('applies 6h/12h timers when dailyPacingEnabled is true and bypasses them when fullUnlock is true', () => {
    const now = Date.now();
    const base = {
      active: true,
      chapter: 5,
      subchapter: 3,
      activeCaseNumber: '005C',
      currentPathKey: 'AAAA',
      choiceHistory: [],
      pathHistory: {},
    };

    const gated = advanceWithDecision(base, {
      decisionCase: '005C',
      optionKey: 'A',
      timestamp: new Date(now).toISOString(),
      dailyPacingEnabled: true,
      fullUnlock: false,
    });
    expect(gated.nextStoryUnlockAt).toBeTruthy();
    const delta = Date.parse(gated.nextStoryUnlockAt) - now;
    expect(delta).toBeGreaterThanOrEqual(12 * 60 * 60 * 1000 - 2000);
    expect(delta).toBeLessThanOrEqual(12 * 60 * 60 * 1000 + 2000);

    const bypassed = advanceWithDecision(base, {
      decisionCase: '005C',
      optionKey: 'A',
      timestamp: new Date(now).toISOString(),
      dailyPacingEnabled: true,
      fullUnlock: true,
    });
    expect(bypassed.nextStoryUnlockAt).toBeNull();
  });

  it('runs the Under-Map loop cleanly: EXAMINE -> CONNECT -> FOIL RECLAIM -> lossless Reconsider -> freeform auto-reset -> endings', () => {
    let map = createBlankUnderMap();
    map = addFragments(map, [
      { label: 'silver envelope', kind: 'symbol', detail: 'Cold ink.' },
      { label: 'fulton archway', kind: 'place', detail: 'Chained shut.' },
      { label: '1952 ribbon photo', kind: 'phenomenon', detail: 'Margot unaged.' },
    ], { caseNumber: '001A' });

    const f1 = fragmentId('symbol', 'silver envelope');
    const f2 = fragmentId('place', 'fulton archway');
    const f3 = fragmentId('phenomenon', '1952 ribbon photo');

    map = addRelations(map, [
      {
        aLabel: 'silver envelope',
        bLabel: 'fulton archway',
        revelation: 'The envelope came from beneath Fulton Exchange.',
        falseReadings: ['A random prank.', 'An old bank receipt.'],
      },
      {
        aLabel: 'fulton archway',
        bLabel: '1952 ribbon photo',
        revelation: 'Margot Perrin stood at the archway in 1952.',
        falseReadings: ['A lookalike relative.', 'A forged photo.'],
      },
    ], { caseNumber: '001A' });

    // 1. Sense & resolve reading true
    const sensed = senseConnection(map, f1, f2);
    expect(sensed.valid).toBe(true);
    const resolved = resolveReading(map, f1, f2, 'The envelope came from beneath Fulton Exchange.');
    expect(resolved.correctReading).toBe(true);
    map = resolved.map;

    // 2. Seal theory & retract via lossless Reconsider
    const preSealMap = map;
    map = recordTheory(map, {
      chapter: 1,
      fragmentIds: [f1, f2],
      interpretation: 'Fulton Exchange hides an older street grid.',
      rejected: ['Marden is simply flooding.'],
      grounded: true,
    });
    expect(map.theories).toHaveLength(1);
    map = removeTheory(map, 1);
    expect(map.theories).toHaveLength(0);
    expect(map.nodes.length).toBe(preSealMap.nodes.length);

    // 3. Re-seal, subvert twice to trigger Foil incursion, then reclaim
    map = recordTheory(map, {
      chapter: 1,
      fragmentIds: [f1, f2],
      interpretation: 'Wrong reading 1',
      rejected: ['The Other Reader creed'],
      grounded: false,
    });
    map = resolveTheory(map, 1, false);
    map = recordTheory(map, {
      chapter: 2,
      fragmentIds: [f1, f2],
      interpretation: 'Wrong reading 2',
      rejected: ['The Other Reader creed'],
      grounded: false,
    });
    map = resolveTheory(map, 2, false);

    const incursion = claimByFoil(map, { chapter: 3 });
    expect(incursion.claimed).toBeTruthy();
    map = incursion.map;
    expect(map.nodes.some((n) => n.foilClaimed)).toBe(true);

    // Reclaim the foil-claimed thread via true reading
    const reclaimed = resolveReading(map, f2, f3, 'Margot Perrin stood at the archway in 1952.');
    expect(reclaimed.reclaimed).toBe(true);
    map = reclaimed.map;
    expect(map.nodes.some((n) => n.foilClaimed)).toBe(false);

    // 4. Freeform descent resets automatically on new day or chapter advance
    map = updateDescentState(map, FREEFORM_DESCENT_KEY, {
      probesUsed: 3,
      probeBudget: 3,
      dayKey: '2026-12-25',
      chapter: 3,
    });
    expect(descentStateFor(map, FREEFORM_DESCENT_KEY, { dayKey: '2026-12-25', chapter: 3 }).probesUsed).toBe(3);
    expect(descentStateFor(map, FREEFORM_DESCENT_KEY, { dayKey: '2026-12-26', chapter: 3 }).probesUsed).toBe(0);
    expect(descentStateFor(map, FREEFORM_DESCENT_KEY, { dayKey: '2026-12-25', chapter: 4 }).probesUsed).toBe(0);

    // 5. Ending selection handles untested grounded Ch 12 belief with half-vote clarity
    let clearMap = createBlankUnderMap();
    clearMap = recordTheory(clearMap, { chapter: 1, fragmentIds: [], interpretation: 'Held 1', grounded: true });
    clearMap = resolveTheory(clearMap, 1, true);
    clearMap = recordTheory(clearMap, { chapter: 12, fragmentIds: [], interpretation: 'Final grounded read', grounded: true });
    expect(selectEnding(clearMap).variant).toBe('clear');
    expect(selectEnding(clearMap).id).toBe('ending_clear');

    const unproven = selectEnding(createBlankUnderMap());
    expect(unproven.variant).toBe('unproven');
    expect(unproven.id).toBe('ending_unproven');
  });

  it('enforces Ray Coyle / Margot Perrin / Marden canon and bans AI-cliché names', () => {
    expect(ABSOLUTE_FACTS.protagonist.fullName).toBe('Ray Coyle');
    expect(ABSOLUTE_FACTS.antagonist.trueName).toBe('Margot Perrin');
    expect(ABSOLUTE_FACTS.setting.city).toBe('Marden');
    expect(BANNED_AI_NAMES.surnames).toEqual(expect.arrayContaining(['Vance', 'Voss', 'Thorne', 'Blackwell', 'Halloway']));
    expect(BANNED_AI_NAMES.places).toEqual(expect.arrayContaining(['Ashport', 'Acheron', 'Oakhaven']));
  });
});
