const mockMemStore = new Map();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k) => (mockMemStore.has(k) ? mockMemStore.get(k) : null)),
  setItem: jest.fn(async (k, v) => { mockMemStore.set(k, String(v)); }),
  removeItem: jest.fn(async (k) => { mockMemStore.delete(k); }),
  getAllKeys: jest.fn(async () => Array.from(mockMemStore.keys())),
  multiGet: jest.fn(async (keys) => keys.map((k) => [k, mockMemStore.has(k) ? mockMemStore.get(k) : null])),
  multiRemove: jest.fn(async (keys) => { keys.forEach((k) => mockMemStore.delete(k)); }),
  clear: jest.fn(async () => { mockMemStore.clear(); }),
}));

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => () => {}),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));

jest.mock('expo-constants', () => ({
  expoConfig: { extra: { geminiProxyUrl: 'https://example.test/proxy' } },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  isLayer1Partial,
  mergeSecondChoiceResponses,
  secondChoiceResponsesNeeded,
} from '../storyGeneration/lazyBranching';
import {
  clearGeneratedStory,
  getGeneratedEntry,
  saveGeneratedChapter,
} from '../../storage/generatedStoryStorage';
import storyNarrative from '../../data/storyNarrative.json';
import { storyGenerationService } from '../StoryGenerationService';

describe('Lazy branching persistence & Chapter 001A visual canon', () => {
  beforeEach(async () => {
    mockMemStore.clear();
    await AsyncStorage.clear();
    await clearGeneratedStory();
  });

  it('merges Layer-2 responses and visualBeats cleanly while preserving sibling placeholders', () => {
    const layer1 = {
      opening: {
        text: 'Ray stepped into Fulton Exchange.',
        visualBeat: { locationKey: 'fulton_exchange', camera: 'wide', anomalyLevel: 'subtle' },
        details: [],
      },
      firstChoice: {
        prompt: 'Where does Ray look first?',
        options: [
          { key: '1A', label: 'The ledger desk', response: 'Ink still wet.', details: [] },
          { key: '1B', label: 'The cellar stairs', response: 'Cold draft rising.', details: [] },
          { key: '1C', label: 'The rain window', response: 'Streets do not match.', details: [] },
        ],
      },
      secondChoices: [
        {
          afterChoice: '1A',
          prompt: 'What next?',
          options: [
            { key: '1A-2A', label: 'Pocket the page' },
            { key: '1A-2B', label: 'Call Margot Perrin' },
            { key: '1A-2C', label: 'Photograph the seal' },
          ],
        },
        {
          afterChoice: '1B',
          prompt: 'Down below?',
          options: [
            { key: '1B-2A', label: 'Descend' },
            { key: '1B-2B', label: 'Wait' },
            { key: '1B-2C', label: 'Bar the door' },
          ],
        },
      ],
    };

    expect(isLayer1Partial(layer1)).toBe(true);
    expect(secondChoiceResponsesNeeded(layer1, '1A')).toBe(true);

    const merged = mergeSecondChoiceResponses(layer1, '1A', {
      responses: [
        {
          key: '1A-2A',
          response: 'Ray folded the damp page into his trench coat.',
          visualBeat: { locationKey: 'fulton_exchange', camera: 'closeup', anomalyLevel: 'bleed', caption: 'Silver ink held fast.' },
          details: [{ phrase: 'damp page', note: 'Cold to the touch.' }],
        },
        {
          key: '1A-2B',
          response: 'Margot answered on the first ring.',
          visualBeat: { locationKey: 'office', camera: 'medium', anomalyLevel: 'subtle', caption: 'She was already waiting.' },
          details: [],
        },
        {
          key: '1A-2C',
          response: 'The flash lit a doorway that was not there.',
          visualBeat: { locationKey: 'fulton_exchange', camera: 'over_shoulder', anomalyLevel: 'fracture', caption: 'Two cities in one lens.' },
          details: [],
        },
      ],
    });

    expect(secondChoiceResponsesNeeded(merged, '1A')).toBe(false);
    expect(secondChoiceResponsesNeeded(merged, '1B')).toBe(true);
    const sc1A = merged.secondChoices.find((sc) => sc.afterChoice === '1A');
    expect(sc1A.options[0].response).toContain('trench coat');
    expect(sc1A.options[0].visualBeat.caption).toBe('Silver ink held fast.');
    expect(sc1A.options[2].visualBeat.anomalyLevel).toBe('fracture');
  });

  it('allows non-fallback chapter writes to overwrite fallback entries regardless of clock skew', async () => {
    const futureTs = '2099-01-01T00:00:00.000Z';
    await saveGeneratedChapter('002A', 'A', {
      title: 'Fallback Placehold',
      narrative: 'Backup text',
      isFallback: true,
      generatedAt: futureTs,
    });

    const realTs = '2026-12-26T05:00:00.000Z';
    await saveGeneratedChapter('002A', 'A', {
      title: 'Real Helium Chapter',
      narrative: 'Freshly generated in Marden',
      isFallback: false,
      generatedAt: realTs,
    });

    const stored = await getGeneratedEntry('002A', 'A');
    expect(stored.isFallback).toBe(false);
    expect(stored.title).toBe('Real Helium Chapter');
  });

  it('requires live generation for 001B and 001C while shipping complete visualBeats on 001A', () => {
    expect(storyGenerationService.needsGeneration(1, 1, 'ROOT')).toBe(false);
    expect(storyGenerationService.needsGeneration(1, 2, 'ROOT')).toBe(true);
    expect(storyGenerationService.needsGeneration(1, 3, 'ROOT')).toBe(true);

    const ch1a = storyNarrative.caseContent?.['001A']?.ROOT;
    expect(ch1a).toBeTruthy();
    expect(ch1a.branchingNarrative.opening.panelKey).toBe('opening');
    expect(ch1a.branchingNarrative.opening.visualBeat).toBeTruthy();

    const firstOpts = ch1a.branchingNarrative.firstChoice.options;
    expect(firstOpts).toHaveLength(3);
    firstOpts.forEach((opt) => {
      expect(opt.panelKey).toBe(opt.key);
      expect(opt.visualBeat?.locationKey).toBeTruthy();
      expect(opt.visualBeat?.caption).toBeTruthy();
    });

    let endingCount = 0;
    ch1a.branchingNarrative.secondChoices.forEach((sc) => {
      sc.options.forEach((opt) => {
        endingCount += 1;
        expect(opt.panelKey).toBe(opt.key);
        expect(opt.visualBeat?.locationKey).toBeTruthy();
        expect(opt.visualBeat?.caption).toBeTruthy();
      });
    });
    expect(endingCount).toBe(9);
  });
});
