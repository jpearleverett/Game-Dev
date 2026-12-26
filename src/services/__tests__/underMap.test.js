import {
  createBlankUnderMap,
  truthsDrawn,
  descentStateFor,
  updateDescentState,
  normalizeUnderMap,
  makeFragment,
  fragmentId,
  addFragments,
  addRelations,
  connectFragments,
  senseConnection,
  resolveReading,
  readingChoices,
  recordDescent,
  recordTheory,
  resolveTheory,
  clarity,
  endingVariant,
  foil,
  foilPresence,
  foilIsManifest,
  nameFoil,
  FOIL_PRESENCE_MIN,
  FOIL_PRESENCE_MAX,
  fragmentCount,
  revealedNodeCount,
  areConnected,
  undiscoveredRelationCount,
  sensedRelations,
  connectableFragmentCount,
  probeBudgetFor,
  unresolvedReadingCount,
  flawlessStreak,
  bestFlawlessStreak,
  isMotif,
  motifCount,
  isKeystone,
  keystoneCount,
  arcNodeCount,
  drawDailyStir,
  resolveDailyStir,
  dailyStreak,
  dailyStirFragment,
  mapDepth,
  senseTier,
  attunedPartners,
  missWhisper,
  foilThreadsAhead,
  pendingProbeBonus,
  latentThreadCount,
  latentFragmentIds,
  claimByFoil,
  seedNewGamePlus,
  SENSE_TIER_THRESHOLDS,
  MAX_PROBE_BONUS,
  PROBE_BASE,
  FRAGMENT_KIND,
} from '../../data/underMap';

const seed = () => {
  let m = createBlankUnderMap();
  m = addFragments(m, [
    { label: 'Silver ink that moves', kind: FRAGMENT_KIND.PHENOMENON },
    { label: '14 Acheron Avenue', kind: FRAGMENT_KIND.PLACE },
    { label: 'Old Customs House', kind: FRAGMENT_KIND.PLACE },
    { label: 'Silver stain on the courier', kind: FRAGMENT_KIND.PHENOMENON },
  ]);
  return m;
};

describe('underMap', () => {
  test('fragments dedupe by id (kind+label)', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'The Glyph', kind: 'symbol' }]);
    m = addFragments(m, [{ label: 'the glyph', kind: 'symbol' }]); // same slug
    expect(fragmentCount(m)).toBe(1);
    expect(m.fragments[0].id).toBe(fragmentId('symbol', 'The Glyph'));
  });

  test('unknown kind falls back to phenomenon; anomalous defaults true', () => {
    const f = makeFragment({ label: 'x', kind: 'bogus' });
    expect(f.kind).toBe(FRAGMENT_KIND.PHENOMENON);
    expect(f.anomalous).toBe(true);
  });

  test('fragments get a stable normalized map position at creation', () => {
    const f = makeFragment({ label: 'Silver ink', kind: 'phenomenon', caseNumber: '002A' });
    expect(f.pos).toBeTruthy();
    expect(f.pos.nx).toBeGreaterThanOrEqual(0);
    expect(f.pos.nx).toBeLessThanOrEqual(1);
    expect(f.pos.ny).toBeGreaterThanOrEqual(0);
    expect(f.pos.ny).toBeLessThanOrEqual(1);
    expect(f.pos.chapter).toBe(2);
    // Deterministic: same id -> same position.
    const g = makeFragment({ label: 'silver ink', kind: 'phenomenon', caseNumber: '002A' });
    expect(g.pos).toEqual(f.pos);
  });

  test('addRelations resolves labels fuzzily (recovers the models wording drift)', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [
      { label: 'Silver ink that shifts in the light', kind: 'phenomenon' },
      { label: 'A seal like a closed eye', kind: 'symbol' },
    ]);
    // Relation labels are shortened/drifted versions of the fragment labels.
    m = addRelations(m, [
      { aLabel: 'silver ink', bLabel: 'seal like a closed eye', revelation: 'They share a maker.' },
    ]);
    expect(m.relations).toHaveLength(1); // resolved despite inexact labels
    const ink = fragmentId('phenomenon', 'Silver ink that shifts in the light');
    const seal = fragmentId('symbol', 'A seal like a closed eye');
    expect(undiscoveredRelationCount(m)).toBe(1);
    expect(connectFragments(m, ink, seal).valid).toBe(true);
  });

  test('relations resolve by label and a correct connection reveals a node', () => {
    let m = seed();
    m = addRelations(m, [
      { aLabel: 'Silver stain on the courier', bLabel: 'Silver ink that moves', revelation: 'The ink marks who carries it.' },
      { aLabel: 'Old Customs House', bLabel: '14 Acheron Avenue', revelation: 'Both sit on the Under-Map.' },
    ]);
    expect(undiscoveredRelationCount(m)).toBe(2);

    const inkId = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver ink that moves');
    const stainId = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver stain on the courier');

    const r = connectFragments(m, stainId, inkId);
    expect(r.valid).toBe(true);
    expect(r.revealed.node.revelation).toBe('The ink marks who carries it.');
    expect(revealedNodeCount(r.map)).toBe(1);
    expect(areConnected(r.map, inkId, stainId)).toBe(true); // undirected
    expect(undiscoveredRelationCount(r.map)).toBe(1);
  });

  test('a connection with no relation is inconclusive, not punishing', () => {
    let m = seed();
    m = addRelations(m, [{ aLabel: 'Old Customs House', bLabel: '14 Acheron Avenue', revelation: 'x' }]);
    const inkId = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver ink that moves');
    const acheronId = fragmentId(FRAGMENT_KIND.PLACE, '14 Acheron Avenue');
    const r = connectFragments(m, inkId, acheronId); // no relation between these
    expect(r.valid).toBe(false);
    expect(r.revealed).toBeNull();
    expect(revealedNodeCount(r.map)).toBe(0);
  });

  test('re-connecting an already-revealed pair is a no-op (no duplicate node)', () => {
    let m = seed();
    m = addRelations(m, [{ aLabel: 'Old Customs House', bLabel: '14 Acheron Avenue', revelation: 'Both sit on the Under-Map.' }]);
    const a = fragmentId(FRAGMENT_KIND.PLACE, 'Old Customs House');
    const b = fragmentId(FRAGMENT_KIND.PLACE, '14 Acheron Avenue');
    const first = connectFragments(m, a, b);
    const second = connectFragments(first.map, b, a);
    expect(second.alreadyConnected).toBe(true);
    expect(revealedNodeCount(second.map)).toBe(1);
  });

  test('relations dedupe by undirected key', () => {
    let m = seed();
    m = addRelations(m, [{ aLabel: 'A', bLabel: 'B', revelation: 'x' }]); // labels not present -> skipped
    m = addRelations(m, [
      { aLabel: 'Old Customs House', bLabel: '14 Acheron Avenue', revelation: 'one' },
      { aLabel: '14 Acheron Avenue', bLabel: 'Old Customs House', revelation: 'dup reversed' },
    ]);
    expect(m.relations).toHaveLength(1);
  });

  test('EXAMINE: relations re-resolve as fragments are collected one at a time', () => {
    // Simulates tapping anomalies in the prose: each tap ingests one fragment plus
    // the full scene relations. A relation must wait until BOTH endpoints exist.
    const rels = [{ aLabel: 'The Glyph', bLabel: 'The Sigil', revelation: 'They are the same mark, drawn twice.' }];
    let m = createBlankUnderMap();

    // First tap collects one endpoint; the relation cannot resolve yet.
    m = addFragments(m, [makeFragment({ label: 'The Glyph', kind: 'symbol' })]);
    m = addRelations(m, rels);
    expect(m.relations).toHaveLength(0);

    // Second tap collects the other endpoint; now the relation resolves.
    m = addFragments(m, [makeFragment({ label: 'The Sigil', kind: 'symbol' })]);
    m = addRelations(m, rels);
    expect(m.relations).toHaveLength(1);

    // And connecting the two now reveals the hidden node exactly once.
    const a = fragmentId('symbol', 'The Glyph');
    const b = fragmentId('symbol', 'The Sigil');
    const res = connectFragments(m, a, b);
    expect(res.valid).toBe(true);
    expect(res.revealed?.node?.revelation).toContain('drawn twice');
    expect(undiscoveredRelationCount(res.map)).toBe(0);
  });

  test('recordTheory stores a committed theory', () => {
    let m = seed();
    m = recordTheory(m, { chapter: 1, fragmentIds: ['a', 'b'], interpretation: 'It is all one map.' });
    expect(m.theories[0].interpretation).toBe('It is all one map.');
    // The belief, not the fragment list, is what a theory is. A player can
    // legitimately reach a climax holding nothing collectable; the seal must
    // still happen, or the chapter has no answer and the ending loses a belief.
    expect(recordTheory(m, { fragmentIds: [], interpretation: 'The city is answering.' }).theories).toHaveLength(2);
    expect(recordTheory(m, { fragmentIds: ['a'], interpretation: '  ' }).theories).toHaveLength(1); // no belief -> nothing sealed
    expect(recordTheory(m, { fragmentIds: [] }).theories).toHaveLength(1); // no belief -> nothing sealed
  });

  test('normalizeUnderMap repairs garbage', () => {
    expect(normalizeUnderMap(null).fragments).toEqual([]);
    expect(normalizeUnderMap({ fragments: 'nope' }).fragments).toEqual([]);
  });

  test('MOTIF: re-collecting a fragment deepens it instead of duplicating', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [makeFragment({ label: 'The silver ink', kind: 'phenomenon', caseNumber: '001A' })]);
    expect(fragmentCount(m)).toBe(1);
    const first = m.fragments[0];
    expect(first.seen).toBe(1);
    expect(isMotif(first)).toBe(false);

    // It re-surfaces in a later chapter.
    m = addFragments(m, [makeFragment({ label: 'the silver ink', kind: 'phenomenon', caseNumber: '003B' })]); // same slug
    expect(fragmentCount(m)).toBe(1); // not duplicated
    const deep = m.fragments[0];
    expect(deep.seen).toBe(2);
    expect(deep.lastCaseNumber).toBe('003B');
    expect(deep.firstCaseNumber).toBe('001A');
    expect(isMotif(deep)).toBe(true);
    expect(motifCount(m)).toBe(1);
  });

  test('mapDepth = share of discoverable relations actually drawn', () => {
    let m = seed();
    m = addRelations(m, [
      { aLabel: 'Old Customs House', bLabel: '14 Acheron Avenue', revelation: 'one' },
      { aLabel: 'Silver ink that moves', bLabel: 'Silver stain on the courier', revelation: 'two' },
    ]);
    expect(mapDepth(m)).toEqual({ drawn: 0, total: 2, ratio: 0 });
    const a = fragmentId(FRAGMENT_KIND.PLACE, 'Old Customs House');
    const b = fragmentId(FRAGMENT_KIND.PLACE, '14 Acheron Avenue');
    m = connectFragments(m, a, b).map;
    expect(mapDepth(m)).toEqual({ drawn: 1, total: 2, ratio: 0.5 });
  });

  test('daily stir draws an unresolved fragment and resolves consecutive mapping streaks idempotently', () => {
    let m = seed();
    m = drawDailyStir(m, '2026-06-08T10:00:00Z', () => 0);
    expect(m.dailyStir).toMatchObject({ date: '2026-06-08', resolved: false });
    expect(dailyStirFragment(m)?.label).toBe('Silver ink that moves');

    const drawnAgain = drawDailyStir(m, '2026-06-08T15:00:00Z', () => 0.9);
    expect(drawnAgain.dailyStir).toEqual(m.dailyStir);

    m = resolveDailyStir(m, '2026-06-08T16:00:00Z');
    expect(m.dailyStir.resolved).toBe(true);
    expect(dailyStreak(m)).toBe(1);
    const seenAfterFirst = dailyStirFragment(m).seen;
    m = resolveDailyStir(m, '2026-06-08T17:00:00Z');
    expect(dailyStirFragment(m).seen).toBe(seenAfterFirst);

    m = drawDailyStir(m, '2026-06-09T10:00:00Z', () => 0);
    m = resolveDailyStir(m, '2026-06-09T11:00:00Z');
    expect(dailyStreak(m)).toBe(2);
    expect(m.bestDailyStreak).toBe(2);
  });
});

// ---- Move 1: CONNECT-as-deduction (probes, choose-the-truth, streak) --------

const deductionSeed = () => {
  let m = createBlankUnderMap();
  m = addFragments(m, [
    { label: 'Silver ink that moves', kind: FRAGMENT_KIND.PHENOMENON },
    { label: 'Silver stain on the courier', kind: FRAGMENT_KIND.PHENOMENON },
    { label: 'Old Customs House', kind: FRAGMENT_KIND.PLACE },
    { label: '14 Acheron Avenue', kind: FRAGMENT_KIND.PLACE },
  ]);
  m = addRelations(m, [
    {
      aLabel: 'Silver stain on the courier',
      bLabel: 'Silver ink that moves',
      revelation: 'The ink marks who carries it.',
      falseReadings: ['The courier spilled a cosmetic.', 'The stain is unrelated rust.'],
    },
  ]);
  return m;
};
const INK = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver ink that moves');
const STAIN = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver stain on the courier');
const ACHERON = fragmentId(FRAGMENT_KIND.PLACE, '14 Acheron Avenue');

describe('underMap — deduction', () => {
  test('addRelations captures up to two falseReadings', () => {
    const m = deductionSeed();
    expect(m.relations[0].falseReadings).toEqual([
      'The courier spilled a cosmetic.',
      'The stain is unrelated rust.',
    ]);
  });

  test('senseConnection is a pure probe — no mutation, surfaces readings', () => {
    const m = deductionSeed();
    const hit = senseConnection(m, STAIN, INK);
    expect(hit.valid).toBe(true);
    expect(hit.alreadyConnected).toBe(false);
    expect(hit.readings.correct).toBe('The ink marks who carries it.');
    expect(hit.readings.options).toHaveLength(3);
    expect(hit.readings.options).toContain('The ink marks who carries it.');
    // No mutation: still 0 nodes/connections.
    expect(revealedNodeCount(m)).toBe(0);
    expect(m.connections).toHaveLength(0);

    const wrongProbe = senseConnection(m, INK, ACHERON);
    expect(wrongProbe.valid).toBe(false);
    expect(wrongProbe.readings).toBeNull();
  });

  test('resolveReading: correct reading reveals a sharp node', () => {
    const m = deductionSeed();
    const res = resolveReading(m, STAIN, INK, 'The ink marks who carries it.');
    expect(res.valid).toBe(true);
    expect(res.correctReading).toBe(true);
    expect(res.node.unresolvedReading).toBe(false);
    expect(revealedNodeCount(res.map)).toBe(1);
    expect(unresolvedReadingCount(res.map)).toBe(0);
    expect(areConnected(res.map, INK, STAIN)).toBe(true);
  });

  test('resolveReading: wrong reading still connects but blurs the node', () => {
    const m = deductionSeed();
    const res = resolveReading(m, STAIN, INK, 'The courier spilled a cosmetic.');
    expect(res.valid).toBe(true);
    expect(res.correctReading).toBe(false);
    expect(res.node.unresolvedReading).toBe(true);
    expect(unresolvedReadingCount(res.map)).toBe(1);
    // Progress is not LOST (the connection stands and can be upgraded), but a
    // meaning the player got wrong is not a truth drawn: counting it made the
    // depth meter rise for being wrong, let "the hidden world stands revealed"
    // fire over unresolved readings, and had CHAPTER MAPPED CLEAN contradict the
    // reclaim prompt on the same screen.
    expect(res.map.connections).toHaveLength(1);
    expect(mapDepth(res.map).drawn).toBe(0);

    // ...and it counts the moment the reading is settled.
    const upgraded = resolveReading(res.map, STAIN, INK, 'The ink marks who carries it.');
    expect(unresolvedReadingCount(upgraded.map)).toBe(0);
    expect(mapDepth(upgraded.map).drawn).toBe(1);
  });

  test('a blurred node upgrades to sharp when read correctly later', () => {
    let m = deductionSeed();
    m = resolveReading(m, STAIN, INK, 'The stain is unrelated rust.').map; // wrong
    expect(unresolvedReadingCount(m)).toBe(1);
    const up = resolveReading(m, STAIN, INK, 'The ink marks who carries it.'); // correct now
    expect(up.upgraded).toBe(true);
    expect(up.alreadyConnected).toBe(true);
    expect(unresolvedReadingCount(up.map)).toBe(0);
    expect(revealedNodeCount(up.map)).toBe(1); // no duplicate node
  });

  test('probe budget scales with connectable fragments, shrinks as links are drawn', () => {
    const m = deductionSeed();
    // 2 fragments participate in the single unfound relation -> base + floor(2/3).
    expect(connectableFragmentCount(m)).toBe(2);
    expect(probeBudgetFor(m)).toBe(PROBE_BASE);
    expect(sensedRelations(m)).toHaveLength(1);

    const drawn = resolveReading(m, STAIN, INK, 'The ink marks who carries it.').map;
    expect(connectableFragmentCount(drawn)).toBe(0);
    expect(sensedRelations(drawn)).toHaveLength(0);
  });

  test('the scaling arm actually scales, and the daily bonus rides on top', () => {
    // The case above only ever exercises floor(2/3) = 0, so the whole scaling
    // term could have been deleted without turning this suite red.
    let m = createBlankUnderMap();
    const labels = Array.from({ length: 8 }, (_, i) => `Thread ${i}`);
    m = addFragments(m, labels.map((label) => ({ label, kind: FRAGMENT_KIND.SYMBOL })));
    m = addRelations(m, [
      { aLabel: 'Thread 0', bLabel: 'Thread 1', revelation: 'One.' },
      { aLabel: 'Thread 2', bLabel: 'Thread 3', revelation: 'Two.' },
      { aLabel: 'Thread 4', bLabel: 'Thread 5', revelation: 'Three.' },
      { aLabel: 'Thread 6', bLabel: 'Thread 7', revelation: 'Four.' },
    ]);
    expect(connectableFragmentCount(m)).toBe(8);
    expect(probeBudgetFor(m)).toBeGreaterThan(PROBE_BASE);
    expect(probeBudgetFor(m)).toBe(PROBE_BASE + 2); // floor(8 / 3)

    const withBonus = { ...m, pendingProbeBonus: 2 };
    expect(pendingProbeBonus(withBonus)).toBe(2);
    expect(probeBudgetFor(withBonus)).toBe(PROBE_BASE + 2 + 2);
  });

  test('readingChoices shuffles deterministically with an injected rng', () => {
    const { readings } = senseConnection(deductionSeed(), STAIN, INK);
    const order = readingChoices(readings, () => 0);
    expect(order).toHaveLength(3);
    expect([...order].sort()).toEqual([...readings.options].sort()); // same set

    // The point of injecting an rng is that the same one yields the same order,
    // and a different one is free to yield another. Without this the test passed
    // for a function that ignored its rng entirely.
    expect(readingChoices(readings, () => 0)).toEqual(order);
    let i = 0;
    const seq = () => [0.99, 0.01, 0.5, 0.75][i++ % 4];
    i = 0; const a = readingChoices(readings, seq);
    i = 0; const b = readingChoices(readings, seq);
    expect(b).toEqual(a);
    expect([...a].sort()).toEqual([...readings.options].sort());
  });

  test('recordDescent tracks the flawless streak and resets on a misstep', () => {
    let m = createBlankUnderMap();
    m = recordDescent(m, { hadMisstep: false });
    m = recordDescent(m, { hadMisstep: false });
    expect(flawlessStreak(m)).toBe(2);
    expect(bestFlawlessStreak(m)).toBe(2);
    m = recordDescent(m, { hadMisstep: true });
    expect(flawlessStreak(m)).toBe(0);
    expect(bestFlawlessStreak(m)).toBe(2); // best preserved
  });

  test('back-compat: connectFragments still reveals via the legacy shape', () => {
    const m = deductionSeed();
    const r = connectFragments(m, STAIN, INK);
    expect(r.valid).toBe(true);
    expect(r.revealed.node.revelation).toBe('The ink marks who carries it.');
    expect(r.revealed.node.unresolvedReading).toBe(false); // auto-resolves the truth
  });
});

// ---- Move 8: Daily on-ramp (the overnight stir) -----------------------------

describe('underMap — daily stir', () => {
  const seedFrags = () => addFragments(createBlankUnderMap(), [
    { label: 'silver ink', kind: 'phenomenon', caseNumber: '001A' },
    { label: 'the seal', kind: 'symbol', caseNumber: '001A' },
  ]);

  test('draws one fragment per day, idempotent within the day', () => {
    let m = seedFrags();
    m = drawDailyStir(m, '2026-06-04T08:00:00Z', () => 0);
    expect(m.dailyStir.date).toBe('2026-06-04');
    expect(m.dailyStir.resolved).toBe(false);
    expect(dailyStirFragment(m)).toBeTruthy();
    // Same day again -> unchanged stir.
    const again = drawDailyStir(m, '2026-06-04T22:00:00Z', () => 0.99);
    expect(again.dailyStir.fragmentId).toBe(m.dailyStir.fragmentId);
  });

  test('no fragments collected -> no stir', () => {
    const m = drawDailyStir(createBlankUnderMap(), '2026-06-04T08:00:00Z');
    expect(m.dailyStir).toBeNull();
  });

  test('prefers a recurring motif as the drifting fragment', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'plain', kind: 'place', caseNumber: '001A' }]);
    m = addFragments(m, [{ label: 'motif', kind: 'symbol', caseNumber: '001A' }]);
    m = addFragments(m, [{ label: 'motif', kind: 'symbol', caseNumber: '002A' }]); // seen=2 -> motif
    m = drawDailyStir(m, '2026-06-04T08:00:00Z', () => 0);
    expect(dailyStirFragment(m).label).toBe('motif');
  });

  test('resolving deepens the fragment and advances the streak; missed day resets', () => {
    let m = seedFrags();
    m = drawDailyStir(m, '2026-06-04T08:00:00Z', () => 0);
    const fragId = m.dailyStir.fragmentId;
    const before = m.fragments.find((f) => f.id === fragId).seen || 1;

    m = resolveDailyStir(m, '2026-06-04T20:00:00Z');
    expect(m.dailyStir.resolved).toBe(true);
    expect(m.fragments.find((f) => f.id === fragId).seen).toBe(before + 1);
    expect(dailyStreak(m)).toBe(1);
    // Re-resolving the same day is a no-op.
    expect(resolveDailyStir(m, '2026-06-04T21:00:00Z').dailyStreak).toBe(1);

    // Next consecutive day -> streak 2.
    m = drawDailyStir(m, '2026-06-05T08:00:00Z', () => 0);
    m = resolveDailyStir(m, '2026-06-05T20:00:00Z');
    expect(dailyStreak(m)).toBe(2);

    // Skip a day -> streak resets to 1.
    m = drawDailyStir(m, '2026-06-07T08:00:00Z', () => 0);
    m = resolveDailyStir(m, '2026-06-07T20:00:00Z');
    expect(dailyStreak(m)).toBe(1);
    expect(m.bestDailyStreak).toBe(2);
  });
});

// ---- Move 5: Keystones + arc-level truths -----------------------------------

describe('underMap — keystones', () => {
  const collect = (label, caseNumber) =>
    makeFragment({ label, kind: 'phenomenon', caseNumber });

  test('a motif that recurs >=3x WITHIN one chapter is NOT a keystone', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [collect('silver ink', '001A')]);
    m = addFragments(m, [collect('silver ink', '001B')]);
    m = addFragments(m, [collect('silver ink', '001C')]);
    const f = m.fragments[0];
    expect(f.seen).toBe(3);
    expect(isMotif(f)).toBe(true);
    expect(isKeystone(f)).toBe(false); // span is 1 chapter
    expect(keystoneCount(m)).toBe(0);
  });

  test('a motif that recurs >=3x ACROSS chapters becomes a keystone', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [collect('silver ink', '001A')]);
    m = addFragments(m, [collect('silver ink', '002B')]);
    m = addFragments(m, [collect('silver ink', '004A')]);
    const f = m.fragments[0];
    expect(f.seen).toBe(3);
    expect(isKeystone(f)).toBe(true);
    expect(keystoneCount(m)).toBe(1);
  });

  test('arc-scoped relations reveal arc-level nodes', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [
      { label: 'silver ink', kind: 'phenomenon' },
      { label: 'the closed eye', kind: 'symbol' },
    ]);
    m = addRelations(m, [
      { aLabel: 'silver ink', bLabel: 'the closed eye', revelation: 'They are one signal across the whole map.', scope: 'arc' },
    ]);
    expect(m.relations[0].scope).toBe('arc');
    const a = fragmentId('phenomenon', 'silver ink');
    const b = fragmentId('symbol', 'the closed eye');
    const r = connectFragments(m, a, b);
    expect(r.revealed.node.scope).toBe('arc');
    expect(arcNodeCount(r.map)).toBe(1);
  });

  test('relations default to chapter scope', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'a', kind: 'symbol' }, { label: 'b', kind: 'place' }]);
    m = addRelations(m, [{ aLabel: 'a', bLabel: 'b', revelation: 'x' }]);
    expect(m.relations[0].scope).toBe('chapter');
  });
});

// ---- Move 3: belief truth + Clarity + ending spectrum -----------------------

describe('underMap — clarity & endings', () => {
  const sealed = (chapter, interpretation) =>
    recordTheory(createBlankUnderMap(), { chapter, fragmentIds: ['a'], interpretation });

  test('resolveTheory marks the chapter belief and only the first unresolved one', () => {
    let m = sealed(1, 'It guides you in.');
    expect(clarity(m)).toEqual({ resolved: 0, correct: 0, ratio: 0 });
    m = resolveTheory(m, 1, true);
    expect(m.theories[0].correct).toBe(true);
    // An already-resolved belief is not flipped by a later resolve.
    expect(resolveTheory(m, 1, false).theories[0].correct).toBe(true);
  });

  test('clarity ratio reflects correct vs resolved beliefs', () => {
    let m = createBlankUnderMap();
    m = recordTheory(m, { chapter: 1, fragmentIds: ['a'], interpretation: 'x' });
    m = recordTheory(m, { chapter: 2, fragmentIds: ['b'], interpretation: 'y' });
    m = recordTheory(m, { chapter: 3, fragmentIds: ['c'], interpretation: 'z' });
    m = resolveTheory(m, 1, true);
    m = resolveTheory(m, 2, true);
    m = resolveTheory(m, 3, false);
    expect(clarity(m)).toEqual({ resolved: 3, correct: 2, ratio: 2 / 3 });
  });

  test('endingVariant follows the locked clarity spectrum', () => {
    expect(endingVariant(createBlankUnderMap())).toBe('unproven');

    // 2/3 correct -> >= 0.66 -> Clear-Eyed.
    let clear = createBlankUnderMap();
    [1, 2, 3].forEach((c) => { clear = recordTheory(clear, { chapter: c, fragmentIds: ['a'], interpretation: 'x' }); });
    clear = resolveTheory(resolveTheory(resolveTheory(clear, 1, true), 2, true), 3, false);
    expect(endingVariant(clear)).toBe('clear');

    // 1/3 correct -> >= 0.33 -> Half-Blind.
    let half = createBlankUnderMap();
    [1, 2, 3].forEach((c) => { half = recordTheory(half, { chapter: c, fragmentIds: ['a'], interpretation: 'x' }); });
    half = resolveTheory(resolveTheory(resolveTheory(half, 1, true), 2, false), 3, false);
    expect(endingVariant(half)).toBe('half');

    // 0/2 correct -> Deceived.
    let deceived = createBlankUnderMap();
    [1, 2].forEach((c) => { deceived = recordTheory(deceived, { chapter: c, fragmentIds: ['a'], interpretation: 'x' }); });
    deceived = resolveTheory(resolveTheory(deceived, 1, false), 2, false);
    expect(endingVariant(deceived)).toBe('deceived');
  });
});

// ---- The Other Reader (foil) — the road not taken ---------------------------

describe('underMap — the foil (Other Reader)', () => {
  const seal = (map, chapter, interpretation, rejected) =>
    recordTheory(map, { chapter, fragmentIds: ['a'], interpretation, rejected });

  test('no rejected reading => no foil', () => {
    const m = seal(createBlankUnderMap(), 1, 'It guides you in.');
    expect(foil(m)).toBeNull();
    expect(foilPresence(m)).toBe(0);
    expect(foilIsManifest(m)).toBe(false);
  });

  test('the strongest rejected reading becomes the foil creed, presence starts at 0', () => {
    const m = seal(createBlankUnderMap(), 1, 'It guides you in.', ['It is a tracking lock.', 'It is nothing.']);
    expect(foil(m).belief).toBe('It is a tracking lock.');
    expect(foil(m).fromChapter).toBe(1);
    expect(foilPresence(m)).toBe(0);
    expect(m.theories[0].rejected).toEqual(['It is a tracking lock.', 'It is nothing.']);
  });

  test('a subverted belief grows the foil; a held belief shrinks it', () => {
    let m = seal(createBlankUnderMap(), 1, 'It guides you in.', ['It is a tracking lock.']);
    m = resolveTheory(m, 1, false); // player wrong -> the other reader was right
    expect(foilPresence(m)).toBe(1);
    m = seal(m, 2, 'A guide.', ['A trap.']);
    m = resolveTheory(m, 2, false);
    expect(foilPresence(m)).toBe(2);
    expect(foilIsManifest(m)).toBe(true); // manifest at >= 2
    expect(foil(m).belief).toBe('A trap.'); // creed tracks the latest road not taken
    m = seal(m, 3, 'X', ['Y']);
    m = resolveTheory(m, 3, true); // player right -> foil recedes
    expect(foilPresence(m)).toBe(1);
  });

  test('presence persists across C-beats and is clamped to the bounds', () => {
    let m = createBlankUnderMap();
    for (let c = 1; c <= 6; c += 1) {
      m = seal(m, c, 'right', ['wrong']);
      m = resolveTheory(m, c, false); // subvert every time
    }
    expect(foilPresence(m)).toBe(FOIL_PRESENCE_MAX); // clamped, not 6
    for (let c = 7; c <= 16; c += 1) {
      m = seal(m, c, 'right', ['wrong']);
      m = resolveTheory(m, c, true); // hold every time
    }
    expect(foilPresence(m)).toBe(FOIL_PRESENCE_MIN); // clamped at the floor
  });

  test('resolving a non-existent / already-resolved belief does not move presence', () => {
    let m = seal(createBlankUnderMap(), 1, 'right', ['wrong']);
    m = resolveTheory(m, 1, false);
    expect(foilPresence(m)).toBe(1);
    m = resolveTheory(m, 1, false); // already resolved -> no-op
    m = resolveTheory(m, 99, false); // no such chapter -> no-op
    expect(foilPresence(m)).toBe(1);
  });

  test('normalizeUnderMap preserves a foil and defaults a missing one to null', () => {
    expect(normalizeUnderMap({}).foil).toBeNull();
    const withFoil = { foil: { belief: 'x', fromChapter: 2, presence: 2, name: null } };
    expect(normalizeUnderMap(withFoil).foil).toEqual(withFoil.foil);
  });

  test('nameFoil pins the name once and never renames', () => {
    let m = seal(createBlankUnderMap(), 1, 'right', ['wrong']);
    expect(foil(m).name).toBeNull();
    m = nameFoil(m, '  The Cartographer  ');
    expect(foil(m).name).toBe('The Cartographer'); // trimmed
    m = nameFoil(m, 'Someone Else'); // already named -> no-op
    expect(foil(m).name).toBe('The Cartographer');
    // no foil, or empty name -> no-op (no throw)
    expect(foil(nameFoil(createBlankUnderMap(), 'X'))).toBeNull();
    expect(nameFoil(m, '   ')).toEqual(m); // normalized clone, structurally unchanged
  });
});

// ---------------------------------------------------------------------------
// Sense tiers, miss whispers, probe economy, foil pressure (CONNECT-as-mastery)
// ---------------------------------------------------------------------------

describe('underMap — sense tiers & whispers', () => {
  // Build a map with `n` drawn connections (n relations, all connected).
  const withDrawn = (n) => {
    let m = createBlankUnderMap();
    const frags = [];
    for (let i = 0; i < n + 1; i += 1) frags.push({ label: `Frag ${i}`, kind: 'phenomenon' });
    m = addFragments(m, frags);
    const rels = [];
    for (let i = 0; i < n; i += 1) {
      rels.push({ aLabel: `Frag ${i}`, bLabel: `Frag ${i + 1}`, revelation: `Truth ${i}.` });
    }
    m = addRelations(m, rels);
    for (let i = 0; i < n; i += 1) {
      const a = fragmentId('phenomenon', `Frag ${i}`);
      const b = fragmentId('phenomenon', `Frag ${i + 1}`);
      m = connectFragments(m, a, b).map;
    }
    return m;
  };

  test('senseTier climbs with truths drawn at the published thresholds', () => {
    expect(senseTier(createBlankUnderMap())).toBe(0);
    expect(senseTier(withDrawn(SENSE_TIER_THRESHOLDS[0] - 1))).toBe(0);
    expect(senseTier(withDrawn(SENSE_TIER_THRESHOLDS[0]))).toBe(1);
    expect(senseTier(withDrawn(SENSE_TIER_THRESHOLDS[1]))).toBe(2);
    expect(senseTier(withDrawn(SENSE_TIER_THRESHOLDS[2]))).toBe(3);
  });

  test('attunedPartners surfaces only still-hidden partners', () => {
    let m = seed();
    m = addRelations(m, [
      { aLabel: 'Silver stain on the courier', bLabel: 'Silver ink that moves', revelation: 'The ink marks who carries it.' },
      { aLabel: 'Silver ink that moves', bLabel: '14 Acheron Avenue', revelation: 'The ink pools toward the address.' },
    ]);
    const ink = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver ink that moves');
    const stain = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver stain on the courier');
    const addr = fragmentId(FRAGMENT_KIND.PLACE, '14 Acheron Avenue');
    expect(attunedPartners(m, ink).sort()).toEqual([addr, stain].sort());
    // Draw one — it stops glimmering; the unfound one remains.
    m = connectFragments(m, ink, stain).map;
    expect(attunedPartners(m, ink)).toEqual([addr]);
    expect(attunedPartners(m, null)).toEqual([]);
  });

  test('missWhisper reports honestly which fragments still hum', () => {
    let m = seed();
    m = addRelations(m, [
      { aLabel: 'Silver stain on the courier', bLabel: 'Silver ink that moves', revelation: 'The ink marks who carries it.' },
    ]);
    const ink = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver ink that moves');
    const customs = fragmentId(FRAGMENT_KIND.PLACE, 'Old Customs House');
    // ink is in an unfound relation; customs is in none.
    expect(missWhisper(m, ink, customs)).toEqual({ aLive: true, bLive: false });
    // After drawing it, both lie quiet.
    const stain = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver stain on the courier');
    m = connectFragments(m, ink, stain).map;
    expect(missWhisper(m, ink, customs)).toEqual({ aLive: false, bLive: false });
  });
});

describe('underMap — probe economy (daily thread pays the descent)', () => {
  test('resolving the daily stir banks a probe bonus, capped', () => {
    let m = seed();
    m = drawDailyStir(m, '2026-06-09T08:00:00.000Z', () => 0);
    m = resolveDailyStir(m, '2026-06-09T09:00:00.000Z');
    expect(pendingProbeBonus(m)).toBe(1);
    m = drawDailyStir(m, '2026-06-10T08:00:00.000Z', () => 0);
    m = resolveDailyStir(m, '2026-06-10T09:00:00.000Z');
    m = drawDailyStir(m, '2026-06-11T08:00:00.000Z', () => 0);
    m = resolveDailyStir(m, '2026-06-11T09:00:00.000Z');
    expect(pendingProbeBonus(m)).toBe(MAX_PROBE_BONUS); // capped
  });

  test('the bonus raises the descent budget and is spent by recordDescent', () => {
    let m = seed();
    const base = probeBudgetFor(m);
    m = drawDailyStir(m, '2026-06-09T08:00:00.000Z', () => 0);
    m = resolveDailyStir(m, '2026-06-09T09:00:00.000Z');
    expect(probeBudgetFor(m)).toBe(base + 1);
    m = recordDescent(m, { hadMisstep: false });
    expect(pendingProbeBonus(m)).toBe(0);
    expect(probeBudgetFor(m)).toBe(base);
  });

  test('normalizeUnderMap clamps a corrupt bonus into range', () => {
    expect(normalizeUnderMap({ pendingProbeBonus: 99 }).pendingProbeBonus).toBe(MAX_PROBE_BONUS);
    expect(normalizeUnderMap({ pendingProbeBonus: -4 }).pendingProbeBonus).toBe(0);
    expect(normalizeUnderMap({}).pendingProbeBonus).toBe(0);
    expect(probeBudgetFor(createBlankUnderMap())).toBe(PROBE_BASE);
  });
});

describe('underMap — foil pressure & grounded beliefs', () => {
  const seal = (m, chapter, interpretation, rejected, grounded = null) =>
    recordTheory(addFragments(m, [{ label: `t${chapter}`, kind: 'symbol' }]), {
      chapter,
      fragmentIds: [fragmentId('symbol', `t${chapter}`)],
      interpretation,
      rejected,
      grounded,
    });

  test('foilThreadsAhead is 0 until the foil stirs, then honest and presence-scaled', () => {
    let m = seed();
    m = addRelations(m, [
      { aLabel: 'Silver stain on the courier', bLabel: 'Silver ink that moves', revelation: 'A.' },
      { aLabel: 'Old Customs House', bLabel: '14 Acheron Avenue', revelation: 'B.' },
      { aLabel: 'Silver ink that moves', bLabel: '14 Acheron Avenue', revelation: 'C.' },
    ]);
    expect(foilThreadsAhead(m)).toBe(0); // no foil
    m = seal(m, 1, 'mine', ['theirs']);
    expect(foilThreadsAhead(m)).toBe(0); // presence 0
    m = resolveTheory(m, 1, false); // subverted -> presence 1
    expect(foilThreadsAhead(m)).toBe(2); // min(3 undiscovered, 1+1)
    m = seal(m, 2, 'mine again', ['theirs again']);
    m = resolveTheory(m, 2, false); // presence 2
    expect(foilThreadsAhead(m)).toBe(3); // min(3, 3)
    // Never exceeds what actually remains hidden.
    const ink = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver ink that moves');
    const stain = fragmentId(FRAGMENT_KIND.PHENOMENON, 'Silver stain on the courier');
    m = connectFragments(m, ink, stain).map;
    const addr = fragmentId(FRAGMENT_KIND.PLACE, '14 Acheron Avenue');
    m = connectFragments(m, ink, addr).map;
    const customs = fragmentId(FRAGMENT_KIND.PLACE, 'Old Customs House');
    m = connectFragments(m, customs, addr).map;
    expect(foilThreadsAhead(m)).toBe(0);
  });

  test('recordTheory stores the grounded flag tri-state', () => {
    let m = seal(createBlankUnderMap(), 1, 'a', ['b'], true);
    expect(m.theories[0].grounded).toBe(true);
    m = seal(m, 2, 'c', ['d'], false);
    expect(m.theories[0].grounded).toBe(false);
    m = seal(m, 3, 'e', ['f']);
    expect(m.theories[0].grounded).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Latent (dangling) threads, the foil's incursion, and New Game+
// ---------------------------------------------------------------------------

describe('underMap — latent threads (the open loop)', () => {
  test('a relation with a missing endpoint is held latent, then promotes when the fragment arrives', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'The brass key', kind: 'symbol' }]);
    // Authored against a fragment the player does NOT hold yet.
    m = addRelations(m, [
      { aLabel: 'The brass key', bLabel: 'The drowned door', revelation: 'The key was cut for a door underwater.' },
    ], { caseNumber: '002A' });
    expect(m.relations).toHaveLength(0);
    expect(latentThreadCount(m)).toBe(1);
    expect(latentFragmentIds(m).has(fragmentId('symbol', 'The brass key'))).toBe(true);
    // The missing endpoint arrives a scene later -> the thread promotes itself.
    m = addFragments(m, [{ label: 'The drowned door', kind: 'place' }]);
    expect(latentThreadCount(m)).toBe(0);
    expect(m.relations).toHaveLength(1);
    expect(undiscoveredRelationCount(m)).toBe(1);
    const key = fragmentId('symbol', 'The brass key');
    const door = fragmentId('place', 'The drowned door');
    expect(connectFragments(m, key, door).revealed.node.revelation).toContain('underwater');
  });

  test('latents dedupe by label pair and never duplicate an existing relation', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'A', kind: 'symbol' }]);
    m = addRelations(m, [{ aLabel: 'A', bLabel: 'Z', revelation: 'r' }]);
    m = addRelations(m, [{ aLabel: 'Z', bLabel: 'A', revelation: 'r again' }]); // reversed dup
    expect(latentThreadCount(m)).toBe(1);
    // Once promoted, re-adding the same relation by label is a no-op.
    m = addFragments(m, [{ label: 'Z', kind: 'place' }]);
    expect(m.relations).toHaveLength(1);
    m = addRelations(m, [{ aLabel: 'A', bLabel: 'Z', revelation: 'r' }]);
    expect(m.relations).toHaveLength(1);
    expect(latentThreadCount(m)).toBe(0);
  });

  test('normalizeUnderMap defaults latentRelations for old saves', () => {
    expect(normalizeUnderMap({}).latentRelations).toEqual([]);
  });
});

describe('underMap — the foil claims the board (incursion)', () => {
  const withFoilAt = (presence) => {
    let m = seed();
    m = addRelations(m, [
      { aLabel: 'Silver stain on the courier', bLabel: 'Silver ink that moves', revelation: 'The ink marks who carries it.', falseReadings: ['It is just spilled ink.', 'The courier is careless.'] },
      { aLabel: 'Old Customs House', bLabel: '14 Acheron Avenue', revelation: 'Both sit on the Under-Map.' },
    ]);
    m = recordTheory(addFragments(m, [{ label: 't', kind: 'symbol' }]), {
      chapter: 1, fragmentIds: [fragmentId('symbol', 't')], interpretation: 'mine', rejected: ['theirs'],
    });
    for (let i = 0; i < presence; i += 1) {
      m = recordTheory(m, { chapter: 2 + i, fragmentIds: [fragmentId('symbol', 't')], interpretation: 'x', rejected: ['y'] });
      m = resolveTheory(m, 2 + i, false);
    }
    return m;
  };

  test('no claim below presence 2, and at most one claim per chapter', () => {
    expect(claimByFoil(withFoilAt(1), { chapter: 3 }).claimed).toBeNull();
    const m2 = withFoilAt(2);
    const first = claimByFoil(m2, { chapter: 3 });
    expect(first.claimed).not.toBeNull();
    expect(claimByFoil(first.map, { chapter: 3 }).claimed).toBeNull(); // same chapter
    expect(claimByFoil(first.map, { chapter: 4 }).claimed).not.toBeNull(); // next chapter ok
  });

  test('a claimed thread is drawn blurred in the foil ink, carrying their reading', () => {
    const res = claimByFoil(withFoilAt(2), { chapter: 3 });
    const { node } = res.claimed;
    expect(node.foilClaimed).toBe(true);
    expect(node.unresolvedReading).toBe(true);
    expect(res.map.connections[0].foilClaimed).toBe(true);
    // The claim counts as drawn: it reduces what remains undiscovered.
    expect(undiscoveredRelationCount(res.map)).toBe(1);
  });

  test('reclaiming: the TRUE reading clears the foil ink (upgrade path)', () => {
    const res = claimByFoil(withFoilAt(2), { chapter: 3 });
    const rel = res.claimed.relation;
    const back = resolveReading(res.map, rel.a, rel.b, rel.revelation);
    expect(back.upgraded).toBe(true);
    expect(back.reclaimed).toBe(true);
    expect(back.map.nodes.find((n) => n.id === res.claimed.node.id).foilClaimed).toBe(false);
    expect(back.map.connections.find((c) => c.relationId === rel.id).foilClaimed).toBe(false);
  });
});

describe('underMap — New Game+ (the city remembers being read)', () => {
  test('a completed run with a named foil seeds the next run at presence 1', () => {
    let m = recordTheory(addFragments(createBlankUnderMap(), [{ label: 't', kind: 'symbol' }]), {
      chapter: 1, fragmentIds: [fragmentId('symbol', 't')], interpretation: 'mine', rejected: ['The record is a stolen trap'],
    });
    m = resolveTheory(m, 1, false);
    m = resolveTheory(recordTheory(m, { chapter: 2, fragmentIds: [fragmentId('symbol', 't')], interpretation: 'x', rejected: ['y'] }), 2, false);
    m = nameFoil(m, 'The Cartographer');
    const ng = seedNewGamePlus(m);
    expect(ng.fragments).toEqual([]);
    expect(ng.theories).toEqual([]);
    // The foil's creed is whatever they LAST stood for (the latest rejected reading).
    expect(ng.foil).toEqual({ belief: 'y', fromChapter: null, presence: 1, name: 'The Cartographer' });
  });

  test('no foil in the previous run -> a plain blank map', () => {
    expect(seedNewGamePlus(createBlankUnderMap()).foil).toBeNull();
  });
});

describe('defects found in the end-to-end audit', () => {
  test('a new dangling thread survives the cap instead of being dropped', () => {
    // The cap guard compared LENGTHS: at capacity, trimming a new thread back to
    // the cap made the lengths match, so the trimmed list (holding the new
    // thread) was discarded and the oldest kept forever.
    let m = createBlankUnderMap();
    m = addFragments(m, [makeFragment({ label: 'Anchor', kind: 'symbol', caseNumber: '001A' })]);
    for (let i = 0; i < 14; i += 1) {
      m = addRelations(m, [{ aLabel: 'Anchor', bLabel: `Absent ${i}`, revelation: `Truth number ${i}.` }], { caseNumber: '001A' });
    }
    const labels = m.latentRelations.map((l) => l.bLabel);
    expect(labels).toContain('Absent 13');
    expect(labels).not.toContain('Absent 0');
  });

  test('two relations whose revelations start alike get distinct ids and both reveal', () => {
    // Ids were built from the revelation's first 24 slug characters, so a
    // collision made the second connection reveal a node that already existed
    // and was therefore never stored.
    let m = createBlankUnderMap();
    m = addFragments(m, ['A', 'B', 'C', 'D'].map((l) => makeFragment({ label: l, kind: 'symbol', caseNumber: '001A' })));
    m = addRelations(m, [
      { aLabel: 'A', bLabel: 'B', revelation: 'The seal was cut for a door that is not there anymore.' },
      { aLabel: 'C', bLabel: 'D', revelation: 'The seal was cut for a door that never opened once.' },
    ], '001A');
    expect(new Set(m.relations.map((r) => r.id)).size).toBe(2);

    const first = connectFragments(m, fragmentId('symbol', 'A'), fragmentId('symbol', 'B'));
    const second = connectFragments(first.map, fragmentId('symbol', 'C'), fragmentId('symbol', 'D'));
    expect(first.revealed).toBeTruthy();
    expect(second.revealed).toBeTruthy();
    expect(second.map.nodes).toHaveLength(2);
  });

  test('re-collecting a fragment in the SAME scene does not make it a motif', () => {
    // The reader backfills the opening's fragments on completion, so a tapped
    // fragment was re-ingested within one scene and every first sight counted
    // as a recurrence.
    let m = createBlankUnderMap();
    m = addFragments(m, [makeFragment({ label: 'Moving Ink', kind: 'phenomenon', caseNumber: '001A' })]);
    m = addFragments(m, [makeFragment({ label: 'Moving Ink', kind: 'phenomenon', caseNumber: '001A' })]);
    expect(isMotif(m.fragments[0])).toBe(false);
    expect(m.fragments[0].seen).toBe(1);

    m = addFragments(m, [makeFragment({ label: 'Moving Ink', kind: 'phenomenon', caseNumber: '003B' })]);
    expect(isMotif(m.fragments[0])).toBe(true);
    expect(m.fragments[0].seen).toBe(2);
  });

  test('a latent whose labels resolve to one fragment is consumed, not held forever', () => {
    let m = createBlankUnderMap();
    m = addRelations(m, [{ aLabel: 'the drowned door', bLabel: 'drowned door', revelation: 'It answers to its own name.' }], { caseNumber: '001A' });
    expect(m.latentRelations).toHaveLength(1);
    m = addFragments(m, [makeFragment({ label: 'the drowned door', kind: 'place', caseNumber: '001B' })]);
    expect(m.latentRelations).toHaveLength(0);
    expect(m.relations).toHaveLength(0);
  });

  test('sense tiers count only readings the player got right', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, ['A', 'B', 'C', 'D', 'E', 'F'].map((l) => makeFragment({ label: l, kind: 'symbol', caseNumber: '001A' })));
    m = addRelations(m, [
      { aLabel: 'A', bLabel: 'B', revelation: 'One.', falseReadings: ['Wrong one.', 'Also wrong.'] },
      { aLabel: 'C', bLabel: 'D', revelation: 'Two.', falseReadings: ['Wrong two.', 'Also wrong.'] },
      { aLabel: 'E', bLabel: 'F', revelation: 'Three.', falseReadings: ['Wrong three.', 'Also wrong.'] },
    ], '001A');

    // Three blurred readings: connections exist, but nothing was read true.
    let blurred = m;
    [['A', 'B', 'Wrong one.'], ['C', 'D', 'Wrong two.'], ['E', 'F', 'Wrong three.']].forEach(([a, b, wrong]) => {
      blurred = resolveReading(blurred, fragmentId('symbol', a), fragmentId('symbol', b), wrong).map;
    });
    expect(blurred.connections).toHaveLength(3);
    expect(truthsDrawn(blurred)).toBe(0);
    expect(senseTier(blurred)).toBe(0);

    // The same three, read true, do earn the first tier.
    let true3 = m;
    [['A', 'B', 'One.'], ['C', 'D', 'Two.'], ['E', 'F', 'Three.']].forEach(([a, b, right]) => {
      true3 = resolveReading(true3, fragmentId('symbol', a), fragmentId('symbol', b), right).map;
    });
    expect(truthsDrawn(true3)).toBe(3);
    expect(senseTier(true3)).toBe(1);
  });
});

test('re-sealing a chapter replaces its unresolved belief instead of stacking one', () => {
  // 'Reconsider' on the Theory screen let a player seal twice for one chapter.
  // resolveTheory flips EVERY unresolved theory for a chapter, so two entries
  // meant clarity counted that chapter twice and the ending was computed from
  // more beliefs than the campaign has chapters.
  let m = createBlankUnderMap();
  m = recordTheory(m, { chapter: 3, fragmentIds: ['a'], interpretation: 'She is guiding you in' });
  m = recordTheory(m, { chapter: 3, fragmentIds: ['a'], interpretation: 'She is the lock' });
  expect(m.theories.filter((t) => t.chapter === 3)).toHaveLength(1);
  expect(m.theories[0].interpretation).toBe('She is the lock');

  // A belief already resolved is history and must not be overwritten.
  m = resolveTheory(m, 3, true);
  m = recordTheory(m, { chapter: 3, fragmentIds: ['a'], interpretation: 'A later reading' });
  expect(m.theories.filter((t) => t.chapter === 3)).toHaveLength(2);
});

describe('the per-descent economy survives leaving to re-read the scene', () => {
  test('probes, misstep, forgiveness and blurred pairs persist for the same gate', () => {
    // The game tells the player "Re-read the scene, then return", and all of
    // this used to live in component state, so taking that advice refunded the
    // probes and unlocked the pairs they had just blurred.
    let m = createBlankUnderMap();
    m = updateDescentState(m, '002A', {
      probesUsed: 2,
      hadMisstep: true,
      firstMissForgiven: true,
      blockedPairs: ['frag_a::frag_b'],
    });
    const restored = descentStateFor(m, '002A');
    expect(restored.probesUsed).toBe(2);
    expect(restored.hadMisstep).toBe(true);
    expect(restored.firstMissForgiven).toBe(true);
    expect(restored.blockedPairs).toEqual(['frag_a::frag_b']);
  });

  test('a different gate starts fresh, and completing the descent clears it', () => {
    let m = updateDescentState(createBlankUnderMap(), '002A', { probesUsed: 2, hadMisstep: true });
    expect(descentStateFor(m, '002B').probesUsed).toBe(0);
    m = recordDescent(m, { hadMisstep: true });
    expect(m.descent).toBeNull();
    expect(descentStateFor(m, '002A').probesUsed).toBe(0);
  });

  test('an unchanged patch does not produce a new map', () => {
    const m = updateDescentState(createBlankUnderMap(), '002A', { probesUsed: 1 });
    expect(updateDescentState(m, '002A', { probesUsed: 1 })).toBe(m);
  });
});

describe('the map survives its own limits and its own restarts', () => {
  test('a duplicate label resolves to the fragment the CURRENT scene introduced', () => {
    // A fragment id is kind + label, so the same words can legitimately appear
    // twice under different kinds. The label resolver kept the LAST map write,
    // which for a newest-first list is the OLDEST fragment: a relation authored
    // this chapter bound to the chapter-1 star, so probing the pair the scene
    // had just described missed and quietly spent a probe.
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'The Seal', kind: FRAGMENT_KIND.SYMBOL, caseNumber: '001A' }]);
    m = addFragments(m, [
      { label: 'The Seal', kind: FRAGMENT_KIND.PLACE, caseNumber: '004A' },
      { label: 'Rain on the ledger', kind: FRAGMENT_KIND.PHENOMENON, caseNumber: '004A' },
    ]);
    m = addRelations(m, [
      { aLabel: 'The Seal', bLabel: 'Rain on the ledger', revelation: 'The seal is a doorway.' },
    ]);
    expect(m.relations).toHaveLength(1);
    expect(m.relations[0].a).toBe(fragmentId(FRAGMENT_KIND.PLACE, 'The Seal'));
  });

  test('the fragment cap never orphans a thread the player still owes', () => {
    // A flat slice evicted oldest-first while nothing pruned relations, so an
    // evicted endpoint left a relation that could never be drawn: depth stalled
    // below 100%, "CHAPTER MAPPED CLEAN" became unreachable, and the foil showed
    // a lead with no way to close it.
    let m = createBlankUnderMap();
    m = addFragments(m, [
      { label: 'The first seal', kind: FRAGMENT_KIND.SYMBOL },
      { label: 'The last ledger', kind: FRAGMENT_KIND.PLACE },
    ]);
    m = addRelations(m, [
      { aLabel: 'The first seal', bLabel: 'The last ledger', revelation: 'One hand wrote both.' },
    ]);
    for (let i = 0; i < 200; i += 1) {
      m = addFragments(m, [{ label: `Filler fragment ${i}`, kind: FRAGMENT_KIND.PERSON }]);
    }
    const held = new Set(m.fragments.map((f) => f.id));
    m.relations.forEach((r) => {
      expect(`${r.a} held: ${held.has(r.a)}`).toBe(`${r.a} held: true`);
      expect(`${r.b} held: ${held.has(r.b)}`).toBe(`${r.b} held: true`);
    });
    expect(undiscoveredRelationCount(m)).toBe(1);
  });

  test('New Game+ keeps the record even though it resets the map', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [{ label: 'The Seal', kind: FRAGMENT_KIND.SYMBOL }]);
    m = { ...m, dailyStreak: 9, bestDailyStreak: 14, lastDailyResolved: '2026-08-30', bestFlawlessStreak: 4 };
    m = recordTheory(m, { chapter: 3, interpretation: 'Blackwell is guiding you in.', rejected: ['The symbol is a lock.'] });
    m = nameFoil(m, 'The Cartographer');
    const next = seedNewGamePlus(m);

    expect(next.fragments).toHaveLength(0);
    expect(next.dailyStreak).toBe(9);
    expect(next.bestDailyStreak).toBe(14);
    expect(next.lastDailyResolved).toBe('2026-08-30');
    expect(next.bestFlawlessStreak).toBe(4);
    // Banked probes belong to the run that earned them.
    expect(next.pendingProbeBonus).toBe(0);
  });

  test('a carried-over foil stays a prior-season reader after the first belief', () => {
    // `fromChapter: null` is the whole marker the NG+ prompt clause hangs off;
    // the first C-beat stamped this run's chapter over it.
    let m = seedNewGamePlus({
      ...createBlankUnderMap(),
      foil: { belief: 'The map is reading you.', fromChapter: 7, presence: 3, name: 'The Cartographer' },
    });
    expect(m.foil.fromChapter).toBeNull();
    m = recordTheory(m, { chapter: 1, interpretation: 'The ink remembers.', rejected: ['The ink is bait.'] });
    expect(m.foil.fromChapter).toBeNull();
    expect(m.foil.belief).toBe('The ink is bait.');
    expect(m.foil.name).toBe('The Cartographer');
  });

  test('a fresh run still dates its foil to the chapter that made it', () => {
    let m = recordTheory(createBlankUnderMap(), {
      chapter: 2, interpretation: 'The stair is a warning.', rejected: ['The stair is an invitation.'],
    });
    expect(m.foil.fromChapter).toBe(2);
  });
});

describe('the board does not answer itself', () => {
  const { attunedGlimmer, GLIMMER_DECOYS, FREEFORM_PROBE_BASE, FREEFORM_DESCENT_KEY } = require('../../data/underMap');

  const board = () => {
    let m = createBlankUnderMap();
    m = addFragments(m, Array.from({ length: 9 }, (_, i) => ({ label: `Mark ${i}`, kind: FRAGMENT_KIND.SYMBOL })));
    m = addRelations(m, [{ aLabel: 'Mark 0', bLabel: 'Mark 1', revelation: 'One hand cut both.' }]);
    return m;
  };

  test('ATTUNED glimmers a superset, not the answer, until the sense is earned', () => {
    // Holding a fragment is free (the probe is charged on the SECOND tap), so a
    // glimmer that named the exact partner let the player read the answer off
    // the board and never miss from tier 1 onward.
    const m = board();
    const held = m.fragments.find((f) => f.label === 'Mark 0').id;
    const truth = m.fragments.find((f) => f.label === 'Mark 1').id;

    const t1 = attunedGlimmer(m, held, 1);
    expect(t1).toContain(truth);
    expect(t1).toHaveLength(1 + GLIMMER_DECOYS[1]);

    const t2 = attunedGlimmer(m, held, 2);
    expect(t2).toContain(truth);
    expect(t2.length).toBeLessThan(t1.length);

    // DEEPSIGHT earns the exact reading.
    expect(attunedGlimmer(m, held, 3)).toEqual([truth]);
  });

  test('the glimmer is a reading of the board, not a reroll', () => {
    const m = board();
    const held = m.fragments.find((f) => f.label === 'Mark 0').id;
    expect(attunedGlimmer(m, held, 1)).toEqual(attunedGlimmer(m, held, 1));
  });

  test('a fragment with nothing left to find glimmers nothing', () => {
    const m = board();
    const lonely = m.fragments.find((f) => f.label === 'Mark 5').id;
    expect(attunedGlimmer(m, lonely, 1)).toEqual([]);
  });

  test('the freeform board keeps its own descent, so it cannot be brute-forced', () => {
    // It draws into the same map as the gated descent. Unmetered, a player could
    // guess every pair from the Desk and arrive at the chapter's puzzle solved.
    let m = board();
    m = updateDescentState(m, FREEFORM_DESCENT_KEY, { probesUsed: 2, probeBudget: FREEFORM_PROBE_BASE });
    expect(descentStateFor(m, FREEFORM_DESCENT_KEY).probesUsed).toBe(2);
    // A gated descent is a different key and starts clean.
    expect(descentStateFor(m, '002A').probesUsed).toBe(0);
  });

  test('a descent remembers the budget it started with', () => {
    // The budget shrinks as threads are drawn, so recomputing it on re-entry
    // handed the player back fewer probes than they had already spent.
    let m = board();
    m = updateDescentState(m, '002A', { probesUsed: 1, probeBudget: 5 });
    expect(descentStateFor(m, '002A').probeBudget).toBe(5);
    expect(descentStateFor(m, '002A').probesUsed).toBe(1);
  });
});

describe("The Other Reader's claim is legible", () => {
  const { claimByFoil, senseConnection: sense } = require('../../data/underMap');

  test('a probed claim carries their reading, not just a red line', () => {
    // foilReading was authored and stored and rendered nowhere, so an incursion
    // reached the player as a coloured stroke and no words.
    let m = createBlankUnderMap();
    m = addFragments(m, [
      { label: 'The drowned door', kind: FRAGMENT_KIND.PLACE },
      { label: 'Silver ink', kind: FRAGMENT_KIND.PHENOMENON },
    ]);
    m = addRelations(m, [{
      aLabel: 'The drowned door',
      bLabel: 'Silver ink',
      revelation: 'The door was written, not built.',
      falseReadings: ['The ink is bleeding out of the door.'],
    }]);
    m = recordTheory(m, { chapter: 1, interpretation: 'A reading.', rejected: ['Another reading.'] });
    m = { ...m, foil: { ...m.foil, presence: 2 } };

    const claimed = claimByFoil(m, { chapter: 2 });
    expect(claimed.claimed).toBeTruthy();

    const [a, b] = [m.fragments[0].id, m.fragments[1].id];
    const probe = sense(claimed.map, a, b);
    expect(probe.foilClaimed).toBe(true);
    expect(probe.foilReading).toBe('The ink is bleeding out of the door.');
  });

  test('an ordinary pair reports no claim', () => {
    const m = createBlankUnderMap();
    const probe = sense(m, 'frag_a', 'frag_b');
    expect(probe.foilClaimed).toBeFalsy();
    expect(probe.foilReading).toBeNull();
  });
});

describe('two boards, two descents', () => {
  const { FREEFORM_DESCENT_KEY } = require('../../data/underMap');

  test('opening the Desk board mid-gate does not refund the gated descent', () => {
    // The game invites the player to leave and re-read the scene, and the Desk's
    // Under-Map is one tap away on the route back. With a single descent slot,
    // touching the freeform board overwrote the gated one and handed back every
    // probe it had spent, the misstep flag, and the pairs just blurred.
    let m = createBlankUnderMap();
    m = updateDescentState(m, '003A', {
      probesUsed: 2,
      probeBudget: 3,
      hadMisstep: true,
      firstMissForgiven: true,
      blockedPairs: ['frag_a::frag_b'],
    });
    m = updateDescentState(m, FREEFORM_DESCENT_KEY, { probesUsed: 1, probeBudget: 3 });

    const gate = descentStateFor(m, '003A');
    expect(gate.probesUsed).toBe(2);
    expect(gate.hadMisstep).toBe(true);
    expect(gate.firstMissForgiven).toBe(true);
    expect(gate.blockedPairs).toEqual(['frag_a::frag_b']);
    expect(descentStateFor(m, FREEFORM_DESCENT_KEY).probesUsed).toBe(1);
  });

  test('ending one descent leaves the other standing', () => {
    let m = createBlankUnderMap();
    m = updateDescentState(m, '003A', { probesUsed: 2, probeBudget: 3 });
    m = updateDescentState(m, FREEFORM_DESCENT_KEY, { probesUsed: 1, probeBudget: 3 });

    m = recordDescent(m, { hadMisstep: false, caseNumber: '003A' });
    expect(descentStateFor(m, '003A').probesUsed).toBe(0);
    expect(descentStateFor(m, FREEFORM_DESCENT_KEY).probesUsed).toBe(1);
  });

  test('an unused descent ends without spending the banked probe or the streak', () => {
    let m = { ...createBlankUnderMap(), pendingProbeBonus: 2, flawlessStreak: 3, bestFlawlessStreak: 3 };
    m = updateDescentState(m, '003A', { probeBudget: 4 });
    const after = recordDescent(m, { hadMisstep: false, used: false, caseNumber: '003A' });
    expect(after.pendingProbeBonus).toBe(2);
    expect(after.flawlessStreak).toBe(3);
    expect(descentStateFor(after, '003A').probeBudget).toBe(0);
  });

  test('a save from before the per-descent store still restores its descent', () => {
    const legacy = {
      ...createBlankUnderMap(),
      descents: {},
      descent: { caseNumber: '004B', probesUsed: 1, hadMisstep: true, blockedPairs: [] },
    };
    expect(descentStateFor(legacy, '004B').probesUsed).toBe(1);
    expect(descentStateFor(legacy, '004B').hadMisstep).toBe(true);
  });

  test('the store stays bounded, and never at the cost of the live keys', () => {
    let m = createBlankUnderMap();
    m = updateDescentState(m, FREEFORM_DESCENT_KEY, { probesUsed: 1 });
    ['002A', '002B', '003A', '003B', '004A'].forEach((cn) => {
      m = updateDescentState(m, cn, { probesUsed: 1 });
    });
    expect(Object.keys(m.descents).length).toBeLessThanOrEqual(3);
    expect(descentStateFor(m, FREEFORM_DESCENT_KEY).probesUsed).toBe(1); // freeform survives
    expect(descentStateFor(m, '004A').probesUsed).toBe(1); // and so does the newest gate
  });
});

describe('latent relation logging', () => {
  const KIND = 'symbol';

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not console.warn when a relation is held latent', () => {
    // Holding a relation whose other endpoint the player has not collected yet
    // is the designed "this thread dives deeper" open loop, not a fault. It
    // fires on nearly every EXAMINE — and TWICE per tap, because
    // GameContext.ingestSceneFragments deliberately computes the map once
    // synchronously and again inside the functional updater — so warning on it
    // buried every real warning in the playtest logs.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {});

    let map = createBlankUnderMap();
    map = addFragments(map, [makeFragment({ label: 'A held thing', kind: KIND })]);
    map = addRelations(map, [
      { aLabel: 'A held thing', bLabel: 'Not collected yet', revelation: 'They rhyme.' },
    ], { caseNumber: '001A' });

    expect(map.latentRelations).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalled();
  });

  it('still promotes the latent thread once the missing fragment arrives', () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {});
    let map = createBlankUnderMap();
    map = addFragments(map, [makeFragment({ label: 'A held thing', kind: KIND })]);
    map = addRelations(map, [
      { aLabel: 'A held thing', bLabel: 'Not collected yet', revelation: 'They rhyme.' },
    ], { caseNumber: '001A' });
    expect(map.relations).toHaveLength(0);

    map = addFragments(map, [makeFragment({ label: 'Not collected yet', kind: KIND })]);
    expect(map.relations).toHaveLength(1);
    expect(map.latentRelations).toHaveLength(0);
  });
});

describe('underMap Wave 1 economy & cap invariants', () => {
  const {
    clearBlockedPairs,
    settleDailyStir,
    FREEFORM_DESCENT_KEY,
    FREEFORM_PROBE_BASE,
  } = require('../../data/underMap');

  test('capFragments protects latent thread endpoints and active dailyStir fragment from eviction', () => {
    jest.spyOn(console, 'debug').mockImplementation(() => {});
    let m = createBlankUnderMap();
    m = addFragments(m, [
      { label: 'Ancient Glyph', kind: FRAGMENT_KIND.SYMBOL },
      { label: 'Stirred Relic', kind: FRAGMENT_KIND.PLACE },
    ]);
    m = addRelations(m, [
      { aLabel: 'Ancient Glyph', bLabel: 'Unfound Key', revelation: 'The glyph awaits the key.' },
    ], { caseNumber: '001A' });
    m = {
      ...m,
      dailyStir: { date: '2026-12-26', fragmentId: fragmentId(FRAGMENT_KIND.PLACE, 'Stirred Relic'), resolved: false },
    };

    for (let i = 0; i < 150; i += 1) {
      m = addFragments(m, [{ label: `Noise ${i}`, kind: FRAGMENT_KIND.PERSON }]);
    }

    const heldIds = new Set(m.fragments.map((f) => f.id));
    expect(heldIds.has(fragmentId(FRAGMENT_KIND.SYMBOL, 'Ancient Glyph'))).toBe(true);
    expect(heldIds.has(fragmentId(FRAGMENT_KIND.PLACE, 'Stirred Relic'))).toBe(true);

    // When the missing endpoint arrives on a full board, Ancient Glyph is still held and promotes!
    m = addFragments(m, [{ label: 'Unfound Key', kind: FRAGMENT_KIND.SYMBOL }]);
    expect(m.relations).toHaveLength(1);
    expect(m.latentRelations).toHaveLength(0);
    jest.restoreAllMocks();
  });

  test('descentStateFor auto-refreshes legacy FREEFORM_DESCENT_KEY entries missing dayKey/chapter when probes are exhausted', () => {
    const legacy = {
      ...createBlankUnderMap(),
      descents: {
        [FREEFORM_DESCENT_KEY]: {
          caseNumber: FREEFORM_DESCENT_KEY,
          probesUsed: FREEFORM_PROBE_BASE,
          probeBudget: FREEFORM_PROBE_BASE,
          hadMisstep: true,
          firstMissForgiven: false,
          blockedPairs: ['a::b'],
          dayKey: null,
          chapter: null,
        },
      },
    };
    const refreshed = descentStateFor(legacy, FREEFORM_DESCENT_KEY, { dayKey: '2026-12-26', chapter: 2 });
    expect(refreshed.probesUsed).toBe(0);
    expect(refreshed.probeBudget).toBe(0);
    expect(refreshed.blockedPairs).toEqual([]);
    expect(refreshed.dayKey).toBe('2026-12-26');
    expect(refreshed.chapter).toBe(2);
  });

  test('re-entering a started gated descent adds newly accrued pendingProbeBonus delta without double counting', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [
      { label: 'Mark A', kind: FRAGMENT_KIND.SYMBOL },
      { label: 'Mark B', kind: FRAGMENT_KIND.SYMBOL },
    ]);
    m = addRelations(m, [{ aLabel: 'Mark A', bLabel: 'Mark B', revelation: 'Truth.' }]);

    // Enter 002A with pendingProbeBonus = 0 -> initial budget = 2
    const initialBudget = probeBudgetFor(m);
    expect(initialBudget).toBe(PROBE_BASE);
    m = updateDescentState(m, '002A', { probesUsed: 1, probeBudget: initialBudget, hadMisstep: true });
    expect(descentStateFor(m, '002A').probeBudget).toBe(initialBudget);

    // Leave to settle daily stir -> pendingProbeBonus becomes 1
    m = drawDailyStir(m, '2026-12-26T08:00:00Z', () => 0);
    m = resolveDailyStir(m, '2026-12-26T08:05:00Z');
    expect(pendingProbeBonus(m)).toBe(1);

    // Re-enter 002A -> budget increases by +1 delta
    const reentered = descentStateFor(m, '002A');
    expect(reentered.probeBudget).toBe(initialBudget + 1);
    expect(reentered.bonusIncluded).toBe(1);

    // Persisting another probe does NOT double-count the bonus on subsequent re-entry
    m = updateDescentState(m, '002A', { probesUsed: 2, probeBudget: reentered.probeBudget });
    expect(descentStateFor(m, '002A').probeBudget).toBe(initialBudget + 1);
  });

  test('clearBlockedPairs clears blockedPairs for the requested descent while keeping probes and other descents intact', () => {
    let m = createBlankUnderMap();
    m = updateDescentState(m, '002A', { probesUsed: 1, probeBudget: 3, hadMisstep: true, blockedPairs: ['a::b'] });
    m = updateDescentState(m, FREEFORM_DESCENT_KEY, { probesUsed: 2, probeBudget: 3, blockedPairs: ['c::d'] });

    const clearedGate = clearBlockedPairs(m, '002A');
    expect(descentStateFor(clearedGate, '002A').blockedPairs).toEqual([]);
    expect(descentStateFor(clearedGate, '002A').probesUsed).toBe(1);
    expect(descentStateFor(clearedGate, '002A').hadMisstep).toBe(true);
    expect(descentStateFor(clearedGate, FREEFORM_DESCENT_KEY).blockedPairs).toEqual(['c::d']);

    // Idempotent no-op returns same reference
    expect(clearBlockedPairs(clearedGate, '002A')).toBe(clearedGate);

    // Omitting key clears all remaining blockedPairs
    const clearedAll = clearBlockedPairs(clearedGate);
    expect(descentStateFor(clearedAll, FREEFORM_DESCENT_KEY).blockedPairs).toEqual([]);
  });

  test('settleDailyStir settles today stir when board is mapped clean (remaining === 0) and is idempotent', () => {
    let m = createBlankUnderMap();
    m = addFragments(m, [
      { label: 'Silver Seal', kind: FRAGMENT_KIND.SYMBOL },
      { label: 'Drowned Pier', kind: FRAGMENT_KIND.PLACE },
    ]);
    m = addRelations(m, [{ aLabel: 'Silver Seal', bLabel: 'Drowned Pier', revelation: 'Linked.' }]);

    // While remaining > 0 and requireCleanBoard is true, settleDailyStir is a no-op
    expect(settleDailyStir(m, '2026-12-26', { requireCleanBoard: true })).toBe(m);

    // Connect the only relation so remaining === 0
    m = connectFragments(m, fragmentId(FRAGMENT_KIND.SYMBOL, 'Silver Seal'), fragmentId(FRAGMENT_KIND.PLACE, 'Drowned Pier')).map;
    expect(undiscoveredRelationCount(m)).toBe(0);

    m = drawDailyStir(m, '2026-12-26T09:00:00Z', () => 0);
    const stirredId = m.dailyStir.fragmentId;

    // Wrong fragmentId does not settle
    expect(settleDailyStir(m, '2026-12-26', { requireCleanBoard: true, fragmentId: 'wrong_id' })).toBe(m);

    // Matching fragmentId settles +1 probe and streak
    const settled = settleDailyStir(m, '2026-12-26', { requireCleanBoard: true, fragmentId: stirredId });
    expect(settled.dailyStir.resolved).toBe(true);
    expect(settled.pendingProbeBonus).toBe(1);
    expect(settled.dailyStreak).toBe(1);

    // Idempotent second call returns same reference
    expect(settleDailyStir(settled, '2026-12-26', { requireCleanBoard: true, fragmentId: stirredId })).toBe(settled);
  });
});
