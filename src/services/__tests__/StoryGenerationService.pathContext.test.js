/**
 * Path-scoped generation context.
 *
 * This file used to be `branchFacts` and spent most of its length exercising the
 * model-emitted `consistencyFacts` ledger, which was retired when the field was
 * removed from the output schemas: the model no longer emits facts, so those
 * tests drove an accumulator that is always empty in production and reported it
 * as covered. The Under-Map's revealed truths are the consistency spine now
 * (see promptAssembly's continuity anchors, and continuityAnchorUnderMap.test.js).
 *
 * What remains here is the part that is still live: how a player's decision
 * history becomes a path personality, and thread extraction.
 */

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => null),
}));

jest.mock('../../storage/generatedStoryStorage', () => {
  const entries = new Map();
  return {
    __mockEntries: entries,
    loadGeneratedStory: jest.fn(async () => ({ chapters: Object.fromEntries(entries) })),
    getGeneratedEntry: jest.fn(async (caseNumber, pathKey) => entries.get(`${caseNumber}_${pathKey}`) || null),
    saveGeneratedChapter: jest.fn(async (caseNumber, pathKey, entry) => {
      entries.set(`${caseNumber}_${pathKey}`, entry);
      return true;
    }),
    flushPendingWrites: jest.fn(async () => true),
    getStoryContext: jest.fn(async () => ({})),
    saveStoryContext: jest.fn(async () => true),
  };
});

// Avoid pulling in react-native / NetInfo via the real LLMService during unit tests.
jest.mock('../LLMService', () => ({
  llmService: {
    init: jest.fn(async () => {}),
    isConfigured: jest.fn(() => true),
    complete: jest.fn(async () => ({ content: '{}', model: 'test', finishReason: 'STOP' })),
  },
}));

import {
  storyGenerationService,
  extractIntroducedCharacters,
  selectNewestMappedTruths,
  ensureIndoorVisualBeat,
  withCoherentLocationDirective,
  sanitizePreviouslyRecap,
  sanitizeGeneratedEntry,
} from '../StoryGenerationService';
import { __mockEntries, saveGeneratedChapter, flushPendingWrites } from '../../storage/generatedStoryStorage';
import { clearGeneratedCache } from '../../data/storyContent';

describe('StoryGenerationService path-scoped context', () => {
  afterEach(() => {
    __mockEntries.clear();
    clearGeneratedCache();
  });

  // NOTE: `_generateMinimalFallback` was removed when fallback narratives were
  // dropped from the pipeline (generation now throws and the UI offers retry).
  // The obsolete test for it was deleted.

  test('path personality mapping treats A as methodical and B as aggressive by default', () => {
    const methodical = storyGenerationService._analyzePathPersonality([
      { caseNumber: '001C', optionKey: 'A' },
      { caseNumber: '002C', optionKey: 'A' },
      { caseNumber: '003C', optionKey: 'A' },
    ]);
    expect(methodical?.riskTolerance).toBe('low');

    const aggressive = storyGenerationService._analyzePathPersonality([
      { caseNumber: '001C', optionKey: 'B' },
      { caseNumber: '002C', optionKey: 'B' },
      { caseNumber: '003C', optionKey: 'B' },
    ]);
    expect(aggressive?.riskTolerance).toBe('high');
  });

  test('thread extraction does not resurrect threads after they are resolved', () => {
    const chapters = [
      {
        chapter: 2,
        subchapter: 1,
        narrative: 'x',
        narrativeThreads: [
          { type: 'appointment', description: 'Meet Silas at the penthouse', status: 'active', urgency: 'critical' },
        ],
      },
      {
        chapter: 2,
        subchapter: 2,
        narrative: 'x',
        narrativeThreads: [
          { type: 'appointment', description: 'Meet Silas at the penthouse', status: 'resolved', urgency: 'critical', resolvedChapter: 2 },
        ],
      },
    ];

    const active = storyGenerationService._extractNarrativeThreads(chapters);
    expect(active.find(t => t.type === 'appointment' && /silas/i.test(t.description))).toBeFalsy();
  });

  test('extractIntroducedCharacters and prompt builders forbid unintroduced contacts on Choice C path', () => {
    const previousChapters = [
      {
        chapter: 1,
        subchapter: 1,
        narrative: 'Benny dropped the black envelope on Ray Coyle\'s desk and walked downstairs. Ray left straight for the rain.',
      },
    ];

    const { introduced, unintroduced } = extractIntroducedCharacters(previousChapters);
    expect(introduced).toEqual(['Ray Coyle', 'Benny']);
    expect(unintroduced).toEqual(expect.arrayContaining(['Sal Petrosian', 'Margot Perrin']));

    const context = { previousChapters, currentPosition: { chapter: 1, subchapter: 2 } };
    const knowledge = storyGenerationService._buildKnowledgeSection(context, 1);
    expect(knowledge).toContain('CHARACTERS INTRODUCED ON THIS PLAYER\'S PATH: Ray Coyle, Benny');
    expect(knowledge).toContain('CHARACTERS NOT YET INTRODUCED ON THIS PATH:');
    expect(knowledge).toContain('Sal Petrosian');
    expect(knowledge).toContain('Margot Perrin');

    const anchors = storyGenerationService._buildContinuityAnchorSection(context, 1);
    expect(anchors).toContain('Branch cast boundary');
    expect(anchors).toContain('Sal Petrosian');
    expect(anchors).toContain('Margot Perrin');
  });

  test('selectNewestMappedTruths and _buildPlayerTheorySection prioritize Part B truths ahead of stale Part A truths for Part C echoes', () => {
    const underMap = {
      fragments: [
        { id: 'f_b1', label: 'Archive Ledger', kind: 'symbol', caseNumber: '001B' },
        { id: 'f_b2', label: 'Vault Door', kind: 'place', caseNumber: '001B' },
        { id: 'f_a1', label: 'Wax Seal', kind: 'symbol', caseNumber: '001A' },
        { id: 'f_a2', label: 'Black Envelope', kind: 'phenomenon', caseNumber: '001A' },
      ],
      connections: [
        { a: 'f_a1', b: 'f_a2', relationId: 'r_a', at: '2026-12-27T10:00:00Z' },
        { a: 'f_b1', b: 'f_b2', relationId: 'r_b', at: '2026-12-27T10:05:00Z' },
      ],
      nodes: [
        { id: 'node_r_a', revelation: 'Part A truth: the cold wax seal refused the desk lamp.', at: '2026-12-27T10:00:00Z' },
        { id: 'node_r_b', revelation: 'Part B truth: the archive ledger matches the sealed vault.', at: '2026-12-27T10:05:00Z' },
      ],
      theories: [],
    };

    const newest = selectNewestMappedTruths(underMap, 2);
    expect(newest[0].id).toBe('node_r_b');

    const section = storyGenerationService._buildPlayerTheorySection(underMap, 1);
    expect(section).toContain('MOST RECENTLY MAPPED TRUTHS');
    const idxB = section.indexOf('Part B truth: the archive ledger matches the sealed vault.');
    const idxA = section.indexOf('Part A truth: the cold wax seal refused the desk lamp.');
    const recentBlockStart = section.indexOf('MOST RECENTLY MAPPED TRUTHS');
    expect(section.indexOf('Part B truth:', recentBlockStart)).toBeLessThan(section.indexOf('Part A truth:', recentBlockStart));
    expect(idxB).toBeGreaterThan(-1);
    expect(idxA).toBeGreaterThan(-1);
  });

  test('persistScenePanelImage and installPanelPersistenceBridge persist inked panels in storage and hydrate across reload without re-inking', async () => {
    __mockEntries.set('001B_ROOT', {
      caseNumber: '001B',
      pathKey: 'ROOT',
      title: 'The Ledger at Fulton',
      generatedAt: '2026-12-27T10:00:00.000Z',
      branchingNarrative: {
        opening: { text: 'Ray pushed through the wet door.' },
        firstChoice: { options: [{ key: '1A', response: 'He opened the ledger.' }] },
        secondChoices: [],
      },
    });

    const liveUri = 'data:image/jpeg;base64,INKEDPANEL001B';
    let liveGenerateCalls = 0;
    const mockPanelService = {
      getInstantPanel: jest.fn(() => ({
        source: 'fallback_art',
        isBundled: false,
        isLive: false,
        isFallback: true,
      })),
      getOrGeneratePanel: jest.fn(async () => {
        liveGenerateCalls += 1;
        return {
          source: { uri: liveUri },
          isBundled: false,
          isLive: true,
          isFallback: false,
        };
      }),
    };

    expect(storyGenerationService.installPanelPersistenceBridge(mockPanelService)).toBe(true);

    // 1. First load generates live panel and persists it into detective_portrait_generated_story_v1
    const first = await mockPanelService.getOrGeneratePanel({
      caseNumber: '001B',
      pathKey: 'ROOT',
      nodeKey: 'opening',
    });
    expect(first.isLive).toBe(true);
    expect(first.source.uri).toBe(liveUri);
    expect(liveGenerateCalls).toBe(1);

    // Let background persistence flush
    await Promise.resolve();
    await Promise.resolve();
    expect(saveGeneratedChapter).toHaveBeenCalled();
    expect(flushPendingWrites).toHaveBeenCalled();
    const persisted = __mockEntries.get('001B_ROOT');
    expect(persisted.sceneImages.opening).toBe(liveUri);
    expect(persisted.panelImage).toBe(liveUri);
    expect(persisted.branchingNarrative.opening.panelImageUrl).toBe(liveUri);

    // 2. Simulate reload: in-memory story cache cleared, panel memory cache empty
    clearGeneratedCache();
    const afterReload = await mockPanelService.getOrGeneratePanel({
      caseNumber: '001B',
      pathKey: 'ROOT',
      nodeKey: 'opening',
    });
    expect(afterReload.isLive).toBe(true);
    expect(afterReload.source.uri).toBe(liveUri);
    // Crucial: did NOT call live image generation a second time!
    expect(liveGenerateCalls).toBe(1);

    // And instant check now hits the hydrated cache immediately (no INKING PANEL!)
    const instantAfterReload = mockPanelService.getInstantPanel({
      caseNumber: '001B',
      pathKey: 'ROOT',
      nodeKey: 'opening',
    });
    expect(instantAfterReload.isLive).toBe(true);
    expect(instantAfterReload.source.uri).toBe(liveUri);
  });

  test('prewarmOpeningPanel eagerly generates and persists opening comic panel art for dynamic subchapters', async () => {
    const entry = {
      caseNumber: '001B',
      pathKey: 'ROOT',
      chapter: 1,
      title: 'The Ledger at Fulton',
      generatedAt: '2026-12-27T11:00:00.000Z',
      branchingNarrative: {
        opening: {
          text: 'Ray stepped into the archive.',
          visualBeat: {
            locationKey: 'civic_archive',
            camera: 'medium_shot',
            subject: 'Ray in archive',
            action: 'Pulling ledger',
            lighting: 'amber lamp',
            anomalyLevel: 'subtle',
            characters: ['protagonist'],
            caption: '7:12 PM, CIVIC ARCHIVE',
          },
        },
      },
    };
    __mockEntries.set('001B_ROOT', entry);

    const panelUri = 'data:image/jpeg;base64,PREWARMED001B';
    const panelService = {
      getOrGeneratePanel: jest.fn(async () => ({
        source: { uri: panelUri },
        isBundled: false,
        isLive: true,
        isFallback: false,
      })),
    };

    const ok = await storyGenerationService.prewarmOpeningPanel(entry, {
      foilPresence: 1,
      panelServiceOverride: panelService,
    });
    expect(ok).toBe(true);
    expect(panelService.getOrGeneratePanel).toHaveBeenCalledTimes(1);
    expect(panelService.getOrGeneratePanel).toHaveBeenCalledWith(
      expect.objectContaining({
        caseNumber: '001B',
        pathKey: 'ROOT',
        nodeKey: 'opening',
        allowGeneration: true,
      }),
    );
    expect(__mockEntries.get('001B_ROOT').sceneImages.opening).toBe(panelUri);

    // Calling again skips because opening panel is already persisted
    const second = await storyGenerationService.prewarmOpeningPanel(entry, {
      foilPresence: 1,
      panelServiceOverride: panelService,
    });
    expect(second).toBe(true);
    expect(panelService.getOrGeneratePanel).toHaveBeenCalledTimes(1);
  });

  test('ensureIndoorVisualBeat maps indoor captions (GRAPHITE RUBBING, FRONT JAMB, ARCHIVE, DESK, CELLAR, BOOTH) to indoor plates instead of rainy exterior street stairs', () => {
    expect(
      ensureIndoorVisualBeat({ locationKey: 'threshold_rain', caption: '7:04 PM, GRAPHITE RUBBING ON FRONT JAMB' }).locationKey,
    ).toBe('fulton_exchange');
    expect(
      ensureIndoorVisualBeat({ locationKey: 'underbridge_market', caption: '7:18 PM, ARCHIVE VAULT' }).locationKey,
    ).toBe('civic_archive');
    expect(
      ensureIndoorVisualBeat({ locationKey: 'threshold_rain', caption: '7:30 PM, BACK BOOTH CELLAR' }).locationKey,
    ).toBe('tullys_bar');
    expect(
      ensureIndoorVisualBeat({ locationKey: 'threshold_rain', caption: '7:40 PM, SCARRED DESK' }).locationKey,
    ).toBe('office');
    // Explicit exterior street/dock captions stay exterior
    expect(
      ensureIndoorVisualBeat({ locationKey: 'threshold_rain', caption: '8:00 PM, LOADING DOCK STREET' }).locationKey,
    ).toBe('threshold_rain');
  });

  test('sanitizePreviouslyRecap & sanitizeGeneratedEntry strip Scene 1 spoilers from previously while keeping completed prior progress', () => {
    const underMap = {
      fragments: [{ id: 'f_a1', label: 'Wax Seal', caseNumber: '001A' }],
      connections: [],
      nodes: [{ id: 'node_a', revelation: 'The cold wax seal matches Fulton Exchange.' }],
    };

    const spoiledEntry = {
      caseNumber: '001B',
      title: 'The Missing Sheet',
      previously: 'Ray uncovered the missing 1953 survey sheet inside the archive drawer.',
      fragments: [{ label: 'Missing 1953 Survey Sheet', phrase: 'missing 1953 survey sheet' }],
      branchingNarrative: {
        opening: {
          text: 'Ray opened the drawer.',
          visualBeat: { locationKey: 'threshold_rain', caption: '7:15 PM, GRAPHITE RUBBING' },
        },
      },
    };

    const cleanedPrev = sanitizePreviouslyRecap(spoiledEntry, { underMap });
    expect(cleanedPrev).not.toMatch(/1953 survey sheet/i);
    expect(cleanedPrev).toContain('The cold wax seal matches Fulton Exchange.');

    const cleanEntry = {
      ...spoiledEntry,
      previously: 'After sealing the black envelope clues, Ray followed the trail across town.',
    };
    expect(sanitizePreviouslyRecap(cleanEntry, { underMap })).toBe(cleanEntry.previously);

    const sanitized = sanitizeGeneratedEntry(spoiledEntry, { underMap });
    expect(sanitized.previously).not.toMatch(/1953 survey sheet/i);
    expect(sanitized.branchingNarrative.opening.visualBeat.locationKey).toBe('fulton_exchange');

    // Contradicting a confirmed mapped truth ("razor-cut" vs "never torn out") is replaced cleanly
    const razorMap = {
      fragments: [{ id: 'f_b1', label: 'Sheet Nineteen', caseNumber: '001B' }],
      connections: [],
      nodes: [{ id: 'node_b', revelation: 'Sheet Nineteen was razor-cut from the 1953 ledger.' }],
    };
    const contradictoryEntry = {
      caseNumber: '001C',
      title: 'The Threshold',
      previously: 'Sheet Nineteen was never torn out of the city binder.',
      fragments: [],
    };
    const fixedRecap = sanitizePreviouslyRecap(contradictoryEntry, { underMap: razorMap });
    expect(fixedRecap).not.toMatch(/never torn out/i);
    expect(fixedRecap).toContain('Sheet Nineteen was razor-cut from the 1953 ledger.');

    // Part C Fulton Exchange cellar stairs MUST NEVER stay mislabeled "MARDEN CIVIC ARCHIVE"
    const cellarEntry = {
      caseNumber: '001C',
      title: 'The Threshold',
      branchingNarrative: {
        opening: {
          text: 'Ray stood at the bottom of Fulton Exchange cellar stairs in the cold rain, holding the torn sheet he recalled from the archive.',
          visualBeat: {
            locationKey: 'civic_archive',
            caption: '10:15 PM, MARDEN CIVIC ARCHIVE',
            subject: 'Dark stone cellar stairs',
          },
        },
      },
    };
    const fixedCellar = sanitizeGeneratedEntry(cellarEntry, { underMap: razorMap });
    expect(fixedCellar.branchingNarrative.opening.visualBeat.locationKey).toBe('fulton_exchange');
    expect(fixedCellar.branchingNarrative.opening.visualBeat.caption).toBe('10:15 PM, FULTON EXCHANGE');

    // getCachedSubchapterTitle resolves cached generated title synchronously
    const { updateGeneratedCache } = require('../../data/storyContent');
    updateGeneratedCache('001B', 'ROOT', { caseNumber: '001B', title: 'Sheet Nineteen' });
    expect(storyGenerationService.getCachedSubchapterTitle('001B', 'ROOT')).toBe('Sheet Nineteen');

    // Explicit Tully's Bar / cellar hatch caption MUST NOT be hijacked into office or civic_archive
    const tullyBeat = ensureIndoorVisualBeat(
      { locationKey: 'civic_archive', caption: "7:52 AM, TULLY'S BAR", lighting: 'morning window light' },
      "The stairs down from Ray's third-floor office ended by Tully's barstool, far from the archive he left last night.",
    );
    expect(tullyBeat.locationKey).toBe('tullys_bar');
    expect(tullyBeat.caption).toBe("7:52 AM, TULLY'S BAR");

    const hatchBeat = ensureIndoorVisualBeat(
      { locationKey: 'civic_archive', caption: "10:40 PM, MARDEN CIVIC ARCHIVE" },
      "Ray knelt beside Tully's cellar hatch behind the bar, remembering the missing ledger page.",
    );
    expect(hatchBeat.locationKey).toBe('tullys_bar');
    expect(hatchBeat.caption).toBe("10:40 PM, TULLY'S CELLAR");

    // withCoherentLocationDirective appends SINGLE COHERENT LOCATION ONLY + non-spoiler directive once
    const directed = withCoherentLocationDirective({ locationKey: 'tullys_bar', lighting: 'amber neon' });
    expect(directed.lighting).toContain('SINGLE COHERENT LOCATION ONLY');
    expect(directed.lighting).toContain('never spoil later rooms or unseen characters');
    expect(withCoherentLocationDirective(directed)).toBe(directed);

    // Opening visualBeat strips antagonist if paragraph 1 has not introduced Margot Perrin yet
    const nonSpoiler = ensureIndoorVisualBeat(
      { locationKey: 'fulton_exchange', caption: '5:46 PM, FULTON EXCHANGE', characters: ['protagonist', 'antagonist'] },
      'Ray stood outside the padlocked alley door in the rain, checking the brass hinges.\n\nLater inside, Margot Perrin waited by the stairs.',
    );
    expect(nonSpoiler.characters).toEqual(['protagonist']);

    // Off-screen / downstairs sensory props ("jukebox below the floorboards", "downstairs", "from the street below") are stripped
    const officeBeat = withCoherentLocationDirective(
      ensureIndoorVisualBeat(
        {
          locationKey: 'office',
          caption: "4:51 PM, RAY'S OFFICE",
          subject: "Ray examining a black envelope at his desk, muffled jukebox below the floorboards, voices downstairs",
          action: "tilting the wax seal toward the desk lamp, neon from the street below",
          lighting: "warm desk lamp",
        },
      ),
    );
    expect(officeBeat.subject).not.toMatch(/jukebox|floorboards|downstairs/i);
    expect(officeBeat.action).not.toMatch(/street below/i);
    expect(officeBeat.lighting).toContain('Draw ONLY physical props inside the current room');
    expect(officeBeat.lighting).toContain('STRICTLY NO barroom');
    expect(officeBeat.lighting).toContain('NO extra floating hands or cropped limbs near bottom edges');

    // ABOVE TULLY'S BAR replaces Tully's Bar in subject/action and resolves locationKey to office
    const aboveTully = withCoherentLocationDirective(
      ensureIndoorVisualBeat({
        locationKey: 'tullys_bar',
        caption: "5:04 PM, OFFICE ABOVE TULLY'S BAR",
        subject: "Ray pacing above Tully's Bar beside the window",
        action: "glancing down toward Tully's Bar while opening the file",
        lighting: 'sodium rain glare',
      }),
    );
    expect(aboveTully.locationKey).toBe('office');
    expect(aboveTully.subject).not.toMatch(/Tully's Bar/i);
    expect(aboveTully.action).not.toMatch(/Tully's Bar/i);
    expect(aboveTully.lighting).toContain('STRICTLY NO barroom');

    // Callow Street scene never stays mislabeled MARDEN CIVIC ARCHIVE
    const callowBeat = ensureIndoorVisualBeat(
      { locationKey: 'civic_archive', caption: '6:14 PM, MARDEN CIVIC ARCHIVE' },
      'Ray stood on Callow Street in the cold drizzle, watching the sodium lamp flicker across the wet pavement.',
    );
    expect(callowBeat.locationKey).toBe('threshold_rain');
    expect(callowBeat.caption).toBe('6:14 PM, CALLOW STREET');

    // Wave 13: Envelope/wax seal panels enforce dark crimson-red eye-compass wax seal color
    const waxBeat = withCoherentLocationDirective({
      locationKey: 'office',
      caption: "4:51 PM, RAY'S OFFICE",
      subject: 'Ray turning the black envelope with its cold wax seal under the green banker lamp',
      lighting: 'warm desk lamp',
    });
    expect(waxBeat.lighting).toContain('dark crimson-red eye-compass wax seal (NEVER blue, gray, or purple wax)');

    // Wave 13: Generating 001B after Branch 1C injects unbroken dark-red wax seal continuity mandate
    const anchor1C = storyGenerationService._buildContinuityAnchorSection(
      {
        caseNumber: '001B',
        subchapter: 2,
        previousBranchingPath: '1C-2A',
        previousChapters: [
          {
            caseNumber: '001A',
            branchingChoice: { firstChoice: '1C', secondChoice: '1C-2A' },
            narrative: 'Ray left the dark-red wax seal unbroken and pocketed the black envelope.',
          },
        ],
      },
      1,
    );
    expect(anchor1C).toContain('CRITICAL CONTINUITY: On Branch 1C, Ray NEVER broke the dark-red cold wax seal in Part A');

    const anchor1A = storyGenerationService._buildContinuityAnchorSection(
      {
        caseNumber: '001B',
        subchapter: 2,
        previousBranchingPath: '1A-2B',
        previousChapters: [
          {
            caseNumber: '001A',
            branchingChoice: { firstChoice: '1A', secondChoice: '1A-2B' },
            narrative: 'Ray broke the wax seal cleanly and read the typed page.',
          },
        ],
      },
      1,
    );
    expect(anchor1A).not.toContain('On Branch 1C, Ray NEVER broke');

    // Wave 16: "7:22 AM, CELLAR HATCH SEAM" + beer-taps prose resolves to tullys_bar, NEVER civic_archive
    const cellarHatchBeat = ensureIndoorVisualBeat(
      { locationKey: 'civic_archive', caption: '7:22 AM, CELLAR HATCH SEAM' },
      'Ray crouched behind the beer taps and mahogany counter where cold keg foam beaded along the cellar hatch seam.',
    );
    expect(cellarHatchBeat.locationKey).toBe('tullys_bar');

    // Wave 18: Top-18% headroom + MANDATORY COMPOSITION spatial cue + Previous scene timestamp continuity anchor
    const spatialBeat = withCoherentLocationDirective(
      { locationKey: 'tullys_bar', caption: '7:22 AM, CELLAR HATCH', lighting: 'dim amber tungsten' },
      { spatialCue: 'stairs sloping DOWN into a dark cellar/basement' },
    );
    expect(spatialBeat.lighting).toContain('cleanly below the top 18% of the frame');
    expect(spatialBeat.lighting).toContain('MANDATORY COMPOSITION: stairs sloping DOWN into a dark cellar/basement.');

    const anchorWave18 = storyGenerationService._buildContinuityAnchorSection(
      {
        caseNumber: '001B',
        subchapter: 2,
        previousChapters: [
          {
            caseNumber: '001A',
            title: 'Beneath the Boards',
            narrative: 'Ray opened the hatch to see narrow stairs sloping down into a dark cellar below the bar at 5:49 PM.',
            branchingNarrative: { opening: { visualBeat: { caption: "5:49 PM, TULLY'S BAR" } } },
          },
        ],
      },
      1,
    );
    expect(anchorWave18).toContain('Previous scene timestamp: 5:49 PM');
    expect(anchorWave18).toContain('FORBIDDEN_TITLES');
    expect(anchorWave18).toContain('Beneath the Boards');
    expect(anchorWave18).toContain('MANDATORY COMPOSITION (spatial continuity): Preserve stairs sloping DOWN into a dark cellar/basement');
  });
});

