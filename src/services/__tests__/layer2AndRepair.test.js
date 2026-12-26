/**
 * End-to-end regression tests for:
 *  - Layer-2 lazy branching (`generateSecondChoiceResponses`), including the P0
 *    `BANNED_AI_NAMES.slice` fix, Helium prefix caching, canon injection,
 *    in-flight dedupe, typo cleanup, and Under-Map playability validation.
 *  - Repair pass (`_fixContent` + `generateSubchapter` repair loop) preserving
 *    Under-Map/metadata fields and re-running `_validateUnderMapPlayability`.
 *  - `pathDecisions` prompt XML non-duplication.
 *  - Gemini 4 Helium pricing in `tokenUsage.js` and `_logCompletePrompt`.
 *  - `scripts/smoke-test-gemini.mjs` proxy/Helium contract.
 */

const fs = require('fs');
const path = require('path');

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => null),
  getAllKeys: jest.fn(async () => []),
  multiRemove: jest.fn(async () => null),
}));

const mockComplete = jest.fn();
jest.mock('../LLMService', () => ({
  llmService: {
    init: jest.fn(async () => {}),
    isConfigured: jest.fn(() => true),
    complete: (...args) => mockComplete(...args),
  },
}));

jest.mock('../../storage/generatedStoryStorage', () => ({
  loadGeneratedStory: jest.fn(async () => ({ chapters: {} })),
  saveGeneratedChapter: jest.fn(async () => true),
  getGeneratedEntry: jest.fn(async () => null),
  getStoryContext: jest.fn(async () => ({})),
  saveStoryContext: jest.fn(async () => true),
  clearGeneratedStory: jest.fn(async () => true),
}));

import { storyGenerationService } from '../StoryGenerationService';
import {
  createBlankUnderMap,
  addFragments,
  addRelations,
  connectFragments,
  recordTheory,
  fragmentId,
} from '../../data/underMap';

const makeLayer1Narrative = () => ({
  opening: {
    text: 'Rain hammered the tin roof above Tully\'s Bar while Ray Coyle checked the cold wax seal on the desk.',
    visualBeat: {
      locationKey: 'office',
      camera: 'medium',
      subject: 'Ray at desk',
      action: 'Inspecting envelope',
      lighting: 'Amber desk lamp',
      anomalyLevel: 'subtle',
      characters: ['protagonist'],
      caption: 'LATE RAIN OVER TULLY\'S',
    },
    details: [],
  },
  firstChoice: {
    prompt: 'Where does Ray look first?',
    options: [
      {
        key: '1A',
        label: 'Check the margin',
        response: 'Ray held the envelope beneath the amber lamp and traced the silver ink.',
        summary: 'Ray inspects the margin under the desk lamp.',
        visualBeat: {
          locationKey: 'office',
          camera: 'closeup',
          subject: 'Envelope margin',
          action: 'Tracing ink',
          lighting: 'Warm bulb glow',
          anomalyLevel: 'subtle',
          characters: ['protagonist'],
          caption: 'SILVER INK IN THE FOLD',
        },
        details: [],
      },
      {
        key: '1B',
        label: 'Walk to Fulton Exchange',
        response: 'Ray locked the door and stepped out into the damp Marden fog.',
        summary: 'Ray walks down to Fulton Exchange.',
        visualBeat: {
          locationKey: 'fulton_exchange',
          camera: 'wide',
          subject: 'Fulton Exchange facade',
          action: 'Approaching the arch',
          lighting: 'Sodium glare',
          anomalyLevel: 'none',
          characters: ['protagonist'],
          caption: 'FULTON EXCHANGE AT MIDNIGHT',
        },
        details: [],
      },
      {
        key: '1C',
        label: 'Call Sal Petrosian',
        response: 'Sal answered on the third ring with the quiet caution of an old clerk.',
        summary: 'Ray calls Sal Petrosian at the archive.',
        visualBeat: {
          locationKey: 'office',
          camera: 'medium',
          subject: 'Ray on telephone',
          action: 'Listening to Sal',
          lighting: 'Shadowed Venetian blinds',
          anomalyLevel: 'none',
          characters: ['protagonist'],
          caption: 'THREE RINGS AFTER MIDNIGHT',
        },
        details: [],
      },
    ],
  },
  secondChoices: [
    {
      afterChoice: '1A',
      prompt: 'How does Ray follow the ink?',
      options: [
        { key: '1A-2A', label: 'Lift the wax seal', summary: 'Ray pries the cold wax from the paper.' },
        { key: '1A-2B', label: 'Copy the glyph', summary: 'Ray sketches the mark in his ledger.' },
        { key: '1A-2C', label: 'Step onto the fire escape', summary: 'Ray checks the alley below the window.' },
      ],
    },
  ],
});

const makePopulatedUnderMap = () => {
  let m = createBlankUnderMap();
  m = addFragments(m, [
    { label: 'Cold Wax Seal', kind: 'symbol', detail: 'stays icy in a warm room' },
    { label: 'Fulton Exchange', kind: 'place', detail: 'missing a floor on city plats' },
  ]);
  m = addRelations(m, [
    {
      aLabel: 'Cold Wax Seal',
      bLabel: 'Fulton Exchange',
      revelation: 'The seal opens the sealed stairwell under Fulton Exchange.',
    },
  ]);
  const a = fragmentId('symbol', 'Cold Wax Seal');
  const b = fragmentId('place', 'Fulton Exchange');
  m = connectFragments(m, a, b).map;
  m = recordTheory(m, {
    chapter: 2,
    fragmentIds: [a, b],
    interpretation: 'Margot Perrin is mapping doors that Marden forgot.',
    rejected: ['The marks are a trap set by the Records Office.'],
  });
  return {
    ...m,
    foil: { belief: 'The marks are a trap set by the Records Office.', presence: 2, fromChapter: 2, name: 'Corliss' },
  };
};

describe('Layer-2 generateSecondChoiceResponses end-to-end', () => {
  beforeEach(() => {
    mockComplete.mockReset();
    storyGenerationService.activeGenerationCount = 0;
    storyGenerationService.generationWaitQueue = [];
    storyGenerationService.pendingLayer2Generations = new Map();
    storyGenerationService.currentUnderMap = null;
  });

  test('executes end-to-end without BANNED_AI_NAMES.slice crash, shares Helium prefix, injects canon, fixes typos, and validates detail phrases', async () => {
    const um = makePopulatedUnderMap();
    mockComplete.mockResolvedValue({
      content: JSON.stringify({
        responses: [
          {
            key: '1A-2A',
            response: 'Ray Coyel lifted the brittle cold wax seal in Mardin and watched the silver dust settle across the floorboards.',
            details: [
              {
                phrase: 'cold  wax  seal.',
                note: 'Cold enough to numb his thumb.',
                evidenceCard: 'Cold Wax Seal',
                kind: 'symbol',
              },
              {
                phrase: 'nonexistent phantom phrase',
                note: 'Cannot be tapped if absent.',
                evidenceCard: 'Phantom',
                kind: 'phenomenon',
              },
            ],
            visualBeat: {
              locationKey: 'office',
              camera: 'closeup',
              subject: 'Cracked wax seal on desk',
              action: 'Silver dust falling onto wood',
              lighting: 'Amber desk lamp',
              anomalyLevel: 'bleed',
              characters: ['protagonist'],
              caption: 'THE SEAL GIVES WAY',
            },
          },
          {
            key: '1A-2B',
            response: 'Ray Coyle copied the mark beside his notes on Margot Perin.',
            details: [],
          },
          {
            key: '1A-2C',
            response: 'Ray Coyle leaned over the iron rail — the wet alley held a second set of footprints.',
            details: [],
          },
        ],
      }),
      usage: { promptTokens: 5200, cachedTokens: 4500, completionTokens: 400, totalTokens: 5600 },
      finishReason: 'STOP',
    });

    const result = await storyGenerationService.generateSecondChoiceResponses(
      '1A',
      makeLayer1Narrative(),
      {
        underMap: um,
        chapter: 4,
        requestContext: { caseNumber: '004A', pathKey: 'AAB' },
      },
    );

    expect(result.afterChoice).toBe('1A');
    expect(result.responses).toHaveLength(3);

    // Inspect the exact prompt sent to Helium
    expect(mockComplete).toHaveBeenCalledTimes(1);
    const [messages] = mockComplete.mock.calls[0];
    const prompt = messages[0].content;

    // 1. Static prefix sits at the front for implicit prefix caching (>= 4,096 tok with systemPrompt)
    expect(prompt.indexOf('<world_canon>')).toBe(0);
    expect(prompt.indexOf('<style_exemplars>')).toBeGreaterThan(prompt.indexOf('<world_canon>'));

    // 2. Flattened banned AI names sampled cleanly (no TypeError)
    expect(prompt).toContain('Marcus');
    expect(prompt).not.toContain('[object Object]');

    // 3. Campaign canon threaded into Layer-2
    expect(prompt).toContain('<under_map_state>');
    expect(prompt).toContain('<the_other_reader>');
    expect(prompt).toContain('<continuity_anchors>');
    expect(prompt).toContain('Corliss');
    expect(prompt).toContain('Margot Perrin is mapping doors that Marden forgot.');

    // 4. Zero literal em dashes in Layer-2 user prompt
    expect(prompt).not.toContain('—');

    // 5. Post-processing: em dash stripped, canonical typos fixed locally, detail phrases aligned/pruned
    const r1 = result.responses[0];
    expect(r1.response).toContain('Ray Coyle');
    expect(r1.response).toContain('Marden');
    expect(r1.response).not.toContain('Coyel');
    expect(r1.response).not.toContain('Mardin');
    // Whitespace/trailing punctuation phrase repaired to exact substring in prose
    expect(r1.details[0].phrase).toBe('cold wax seal');
    // Unlocatable phrase dropped cleanly so UI doesn't render broken tap target
    expect(r1.details[1].phrase).toBe('');

    expect(result.responses[1].response).toContain('Margot Perrin');
    expect(result.responses[2].response).not.toContain('—');
  });

  test('deduplicates concurrent in-flight Layer-2 calls for the same (caseNumber, pathKey, afterChoice)', async () => {
    let resolveCall;
    let callStarted;
    const callStartedPromise = new Promise((r) => { callStarted = r; });
    mockComplete.mockImplementation(() => new Promise((resolve) => {
      resolveCall = resolve;
      callStarted();
    }));

    const bn = makeLayer1Narrative();
    const opts = { requestContext: { caseNumber: '002A', pathKey: 'A' } };
    const p1 = storyGenerationService.generateSecondChoiceResponses('1A', bn, opts);
    const p2 = storyGenerationService.generateSecondChoiceResponses('1A', bn, opts);

    await callStartedPromise;
    resolveCall({
      content: JSON.stringify({
        responses: [
          { key: '1A-2A', response: 'Ending A.' },
          { key: '1A-2B', response: 'Ending B.' },
          { key: '1A-2C', response: 'Ending C.' },
        ],
      }),
      finishReason: 'STOP',
    });

    const [res1, res2] = await Promise.all([p1, p2]);
    expect(mockComplete).toHaveBeenCalledTimes(1);
    expect(res1).toBe(res2);
  });

  test('resetGeneratedContent() and destroy() both clear pendingLayer2Generations', async () => {
    storyGenerationService.pendingLayer2Generations = new Map([['002A_A_1A', Promise.resolve()]]);
    await storyGenerationService.resetGeneratedContent();
    expect(storyGenerationService.pendingLayer2Generations.size).toBe(0);

    storyGenerationService.pendingLayer2Generations.set('003B_AA_1B', Promise.resolve());
    storyGenerationService.destroy();
    expect(storyGenerationService.pendingLayer2Generations.size).toBe(0);
  });
});

describe('Repair pass (_fixContent) and pathDecisions XML hygiene', () => {
  beforeEach(() => {
    mockComplete.mockReset();
  });

  test('_fixContent serializes decision in schema shape and preserves Under-Map fields in prompt', async () => {
    mockComplete.mockResolvedValue({
      content: JSON.stringify({
        title: 'Fixed Scene',
        bridge: 'Rain fell hard.',
        previously: 'Ray checked the seal.',
        decision: {
          intro: 'Two readings.',
          optionA: { key: 'A', title: 'Perrin opens the door', focus: 'She wants Ray inside.', personalityAlignment: 'balanced' },
          optionB: { key: 'B', title: 'Perrin locks the door', focus: 'She seals the breach.', personalityAlignment: 'methodical' },
        },
        briefing: { summary: 'Check the seal', objectives: ['Inspect Fulton Exchange'] },
        narrativeThreads: [{ type: 'clue', description: 'Seal at Fulton', status: 'active' }],
        branchingNarrative: makeLayer1Narrative(),
        fragments: [{ label: 'Cold Wax Seal', kind: 'symbol', detail: 'cold', phrase: 'cold wax seal' }],
        relations: [{ aLabel: 'Cold Wax Seal', bLabel: 'Fulton Exchange', revelation: 'Linked.' }],
      }),
      finishReason: 'STOP',
    });

    const original = {
      title: 'Original Scene',
      bridgeText: 'Rain fell.',
      previously: 'Ray checked.',
      decision: {
        intro: ['Two readings.'],
        options: [
          { key: 'A', title: 'Perrin opens the door', focus: 'She wants Ray inside.', personalityAlignment: 'balanced', consequence: null },
          { key: 'B', title: 'Perrin locks the door', focus: 'She seals the breach.', personalityAlignment: 'methodical', consequence: null },
        ],
        optionA: { key: 'A', title: 'Perrin opens the door', focus: 'She wants Ray inside.', personalityAlignment: 'balanced', consequence: null },
        optionB: { key: 'B', title: 'Perrin locks the door', focus: 'She seals the breach.', personalityAlignment: 'methodical', consequence: null },
      },
      briefing: { summary: 'Check the seal', objectives: ['Inspect Fulton Exchange'] },
      narrativeThreads: [{ type: 'clue', description: 'Seal at Fulton', status: 'active' }],
      branchingNarrative: makeLayer1Narrative(),
      fragments: [{ label: 'Cold Wax Seal', kind: 'symbol', detail: 'cold', phrase: 'cold wax seal' }],
      relations: [{ aLabel: 'Cold Wax Seal', bLabel: 'Fulton Exchange', revelation: 'Linked.' }],
      echoes: [{ nodeRef: 'Seal opens stairwell', line: 'The wax chilled his fingers.' }],
      foilName: 'Corliss',
    };

    await storyGenerationService._fixContent(original, ['Minor style issue'], { underMap: makePopulatedUnderMap() }, true);

    const sentPrompt = mockComplete.mock.calls[0][0][0].content;
    // Decision must be serialized in schema shape (string intro, no internal `options` array / `consequence` nulls)
    expect(sentPrompt).toContain('"intro": "Two readings."');
    expect(sentPrompt).not.toContain('"consequence": null');
    // Original Under-Map & metadata fields must be passed to repair prompt
    expect(sentPrompt).toContain('"Cold Wax Seal"');
    expect(sentPrompt).toContain('"briefing"');
    expect(sentPrompt).toContain('"narrativeThreads"');
    expect(sentPrompt).toContain('"foilName": "Corliss"');
  });

  test('generateSubchapter repair loop preserves original Under-Map/metadata fields over non-empty hallucinated repair output and re-runs _validateUnderMapPlayability', async () => {
    const um = makePopulatedUnderMap();
    const origBN = makeLayer1Narrative();
    const initialContent = {
      title: 'Initial Scene',
      bridgeText: 'Rain fell.',
      previously: 'Ray checked.',
      briefing: { summary: 'Original briefing', objectives: ['Inspect vault'] },
      narrativeThreads: [{ type: 'clue', description: 'Original thread', status: 'active' }],
      branchingNarrative: origBN,
      fragments: [{ label: 'Cold Wax Seal', kind: 'symbol', detail: 'cold', phrase: 'cold  wax  seal.' }],
      relations: [{ aLabel: 'Cold Wax Seal', bLabel: 'Fulton Exchange', revelation: 'Original linked truth.' }],
      echoes: [{ nodeRef: 'Seal opens stairwell', line: 'Original echo.' }],
      beliefResolution: { resolvesChapter: 2, correct: true, line: 'Original resolution.' },
      foilName: 'Corliss',
      pathDecisions: null,
      decision: null,
    };
    const hallucinatedRepaired = {
      title: 'Repaired Scene',
      bridgeText: 'Rain fell harder.',
      previously: 'Ray checked again.',
      briefing: { summary: 'Hallucinated briefing', objectives: ['Wrong'] },
      narrativeThreads: [{ type: 'clue', description: 'Hallucinated thread', status: 'active' }],
      branchingNarrative: origBN,
      fragments: [{ label: 'Hallucinated Fragment', kind: 'symbol', detail: 'bogus', phrase: 'bogus' }],
      relations: [{ aLabel: 'Hallucinated Fragment', bLabel: 'Nowhere', revelation: 'Hallucinated.' }],
      echoes: [{ nodeRef: 'Hallucinated', line: 'Hallucinated echo.' }],
      beliefResolution: { resolvesChapter: 2, correct: false, line: 'Hallucinated.' },
      foilName: 'HallucinatedFoil',
    };

    const getEntrySpy = jest.spyOn(storyGenerationService, 'getGeneratedEntryAsync').mockResolvedValue(null);
    const ensureArcSpy = jest.spyOn(storyGenerationService, 'ensureStoryArc').mockResolvedValue({});
    const ensureOutlineSpy = jest.spyOn(storyGenerationService, 'ensureChapterOutline').mockResolvedValue({});
    const buildCtxSpy = jest.spyOn(storyGenerationService, 'buildStoryContext').mockResolvedValue({
      previousChapters: [],
      playerChoices: [],
      establishedFacts: [],
      narrativeThreads: [],
    });
    const parseSpy = jest.spyOn(storyGenerationService, '_parseGeneratedContent').mockReturnValue(initialContent);
    const validateSpy = jest.spyOn(storyGenerationService, '_validateConsistency')
      .mockReturnValueOnce({ valid: false, issues: ['CRITICAL: Wrong tense in opening prose'], warnings: [] })
      .mockReturnValueOnce({ valid: true, issues: [], warnings: [] });
    const criticalSpy = jest.spyOn(storyGenerationService, '_isContinuityCriticalIssue').mockReturnValue(true);
    const fixSpy = jest.spyOn(storyGenerationService, '_fixContent').mockResolvedValue(hallucinatedRepaired);
    const playabilitySpy = jest.spyOn(storyGenerationService, '_validateUnderMapPlayability');
    const updateCtxSpy = jest.spyOn(storyGenerationService, '_updateStoryContext').mockResolvedValue(undefined);
    mockComplete.mockResolvedValue({ content: '{}', finishReason: 'STOP', usage: { totalTokens: 10 } });

    try {
      const entry = await storyGenerationService.generateSubchapter(2, 1, 'A', [], {
        underMap: um,
        isUserFacing: true,
        forceRegenerate: true,
        qualitySettingsOverride: {
          enableProseQualityValidation: false,
          enableSentenceVarietyValidation: false,
          enableLLMValidation: false,
        },
      });

      // Original Under-Map & metadata fields MUST survive repair (never overwritten by hallucinated ones)
      expect(entry.fragments[0].label).toBe('Cold Wax Seal');
      expect(entry.relations[0].revelation).toBe('Original linked truth.');
      expect(entry.echoes[0].line).toBe('Original echo.');
      expect(entry.beliefResolution.line).toBe('Original resolution.');
      expect(entry.foilName).toBe('Corliss');
      expect(entry.briefing.summary).toBe('Original briefing');
      expect(entry.narrativeThreads[0].description).toBe('Original thread');

      // _validateUnderMapPlayability MUST be called both initially AND after restoring preserved fields in repair loop
      expect(playabilitySpy.mock.calls.length).toBeGreaterThanOrEqual(2);
      // And the restored fragment's phrase was repaired against the prose ("cold wax seal")
      expect(entry.fragments[0].phrase).toBe('cold wax seal');
    } finally {
      getEntrySpy.mockRestore();
      ensureArcSpy.mockRestore();
      ensureOutlineSpy.mockRestore();
      buildCtxSpy.mockRestore();
      parseSpy.mockRestore();
      validateSpy.mockRestore();
      criticalSpy.mockRestore();
      fixSpy.mockRestore();
      playabilitySpy.mockRestore();
      updateCtxSpy.mockRestore();
    }
  });

  test('pathDecisions helper guarding prevents double-wrapped <under_map_state>, <the_other_reader>, <continuity_anchors>', () => {
    const um = makePopulatedUnderMap();
    const pdTheory = storyGenerationService._buildPlayerTheorySection(um, 3, { mode: 'decisions' });
    const pdFoil = storyGenerationService._buildOtherReaderSection(um);
    const pdAnchors = storyGenerationService._buildContinuityAnchorSection({ underMap: um }, 3);

    expect(pdTheory.startsWith('<under_map_state>')).toBe(true);
    expect(pdFoil.startsWith('<the_other_reader>')).toBe(true);
    expect(pdAnchors.startsWith('<continuity_anchors>')).toBe(true);

    // Verify generation.js guards against re-wrapping already-wrapped sections
    const genSrc = fs.readFileSync(path.join(__dirname, '../storyGeneration/generation.js'), 'utf8');
    expect(genSrc).toContain("pdTheory.includes('<under_map_state>')");
    expect(genSrc).toContain("pdFoil.includes('<the_other_reader>')");
    expect(genSrc).toContain("pdAnchors.includes('<continuity_anchors>')");
  });
});

describe('Gemini 4 Helium pricing (tokenUsage.js), _logCompletePrompt, and smoke-test contract', () => {
  test('tokenUsage calculates Gemini 4 Helium pricing ($1.50/$7.50, 95% cache read discount)', () => {
    const tracker = {
      tokenUsage: {
        totalPromptTokens: 0,
        totalCachedTokens: 0,
        totalCompletionTokens: 0,
        totalTokens: 0,
        callCount: 0,
        sessionStart: Date.now(),
      },
    };
    storyGenerationService._trackTokenUsage.call(
      tracker,
      { promptTokens: 1_000_000, cachedTokens: 800_000, completionTokens: 100_000, totalTokens: 1_100_000 },
      'Chapter 2.A',
    );
    const stats = storyGenerationService.getTokenUsageStats.call(tracker);
    // Uncached input: 200k * $1.50/1M = $0.30
    // Cached input:   800k * $0.075/1M = $0.06 (95% discount)
    // Output:         100k * $7.50/1M = $0.75
    // Total:          $1.11
    expect(stats.estimatedCost).toBeCloseTo(1.11, 5);
    expect(stats.cacheEfficiency).toBe(80);
  });

  test('_logCompletePrompt logs full prompt when enabled and stays silent when disabled', () => {
    const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      storyGenerationService.fullPromptLoggingEnabled = false;
      storyGenerationService._logCompletePrompt({ caseNumber: '002A', fullPrompt: 'PROMPT_BODY' });
      expect(spy).not.toHaveBeenCalled();

      storyGenerationService.fullPromptLoggingEnabled = true;
      storyGenerationService._logCompletePrompt({ caseNumber: '002A', fullPrompt: 'PROMPT_BODY' });
      expect(spy.mock.calls.flat().join('\n')).toContain('PROMPT_BODY');
    } finally {
      storyGenerationService.fullPromptLoggingEnabled = false;
      spy.mockRestore();
    }
  });

  test('scripts/smoke-test-gemini.mjs matches proxy & Gemini 4 Helium contract', () => {
    const smokeSrc = fs.readFileSync(path.join(__dirname, '../../../scripts/smoke-test-gemini.mjs'), 'utf8');
    expect(smokeSrc).toContain('process.env.APP_TOKEN || process.env.GEMINI_APP_TOKEN');
    expect(smokeSrc).toContain('messages: [{ role: \'user\', content: prompt }]');
    expect(smokeSrc).toContain('stream: false');
    expect(smokeSrc).toContain("operation: 'generateImage'");
    expect(smokeSrc).not.toMatch(/\btemperature\s*:/);
  });
});
