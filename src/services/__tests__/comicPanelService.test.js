jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => () => {}),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));

jest.mock('expo-constants', () => ({
  expoConfig: { extra: { geminiProxyUrl: 'https://example.test/proxy' } },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => null),
}));

import {
  buildComicPanelPrompt,
  normalizeLocationKey,
  normalizeVisualBeat,
  selectReferenceSheetKeys,
} from '../../data/visualBible';
import {
  ComicPanelService,
  buildPanelCacheKey,
  hashVisualBeat,
} from '../ComicPanelService';

describe('visualBible & ComicPanelService', () => {
  describe('visualBible helpers', () => {
    it('normalizes legacy and fuzzy location keys to canonical Marden keys', () => {
      expect(normalizeLocationKey('jacks_office')).toBe('office');
      expect(normalizeLocationKey('murphys_bar')).toBe('tullys_bar');
      expect(normalizeLocationKey('harmon_exchange')).toBe('fulton_exchange');
      expect(normalizeLocationKey('blackwell_penthouse')).toBe('perrin_penthouse');
      expect(normalizeLocationKey('Marden Records Annex')).toBe('civic_archive');
      expect(normalizeLocationKey('unknown_alley')).toBe('threshold_rain');
    });

    it('selects tight reference sheet keys matching cast and Under-Map anomaly', () => {
      const grounded = normalizeVisualBeat({
        locationKey: 'office',
        camera: 'medium',
        subject: 'Ray Coyle by the rain window',
        action: 'Listening to a rotary telephone',
        lighting: 'Warm desk lamp',
        anomalyLevel: 'none',
        characters: ['protagonist'],
      });
      expect(selectReferenceSheetKeys(grounded)).toEqual(['style', 'protagonist']);

      const uncanny = normalizeVisualBeat({
        locationKey: 'fulton_exchange',
        camera: 'low_angle',
        subject: 'Margot Perrin beside a glowing silver doorway',
        action: 'Stepping out of the wet reflection',
        lighting: 'Cold cyan streetlight bleed',
        anomalyLevel: 'bleed',
        characters: ['protagonist', 'antagonist'],
      });
      expect(selectReferenceSheetKeys(uncanny)).toEqual(['style', 'protagonist', 'antagonist', 'motifs']);
    });

    it('builds Pulp Noir Ink prompts with strict zero-text rules and foil fracture escalation', () => {
      const beat = normalizeVisualBeat({
        locationKey: 'fulton_exchange',
        camera: 'low_angle',
        subject: 'Ray Coyle at the chained doors',
        action: 'Watching spectral streets bleed through wet brick',
        lighting: 'Sodium lamp fighting cold cyan glow',
        anomalyLevel: 'bleed',
        characters: ['protagonist'],
        caption: 'The rain ran upward across the brick.',
      });

      const calmPrompt = buildComicPanelPrompt(beat, { chapter: 2, foilPresence: 0 });
      expect(calmPrompt).toContain('Will Eisner and David Mazzucchelli');
      expect(calmPrompt).toContain('Ray Coyle');
      expect(calmPrompt).toContain('Zero text, zero words, zero readable letters');
      expect(calmPrompt).toContain('Under-Map bleed');

      const escalatedPrompt = buildComicPanelPrompt(beat, { chapter: 9, foilPresence: 2 });
      expect(escalatedPrompt).toContain('Under-Map fracture');
      expect(escalatedPrompt).toContain('LATE-STORY ATMOSPHERE');
    });
  });

  describe('ComicPanelService caching, dedup, and fallback', () => {
    const createMockService = ({ generateImageImpl, isConfigured = true } = {}) => {
      const svc = new ComicPanelService();
      svc._fsOverride = false; // Use deterministic in-memory fallback in Node Jest
      svc._assetsOverride = {
        COMIC_REFS: { style: 1, protagonist: 2, antagonist: 3, motifs: 4 },
        getBundledPanelAsset: (caseNumber, nodeKey, panelKey) => {
          if (caseNumber === '001A' && (nodeKey === 'opening' || panelKey === 'opening')) {
            return 'BUNDLED_001A_OPENING';
          }
          return null;
        },
        getLocationArtAsset: (locKey) => `BUNDLED_LOC_${locKey}`,
      };
      svc._llmOverride = {
        init: jest.fn(async () => {}),
        isConfigured: jest.fn(() => isConfigured),
        generateImage: jest.fn(
          generateImageImpl || (async () => ({ mimeType: 'image/jpeg', base64: 'QUJDRA==', model: 'gemini-nano-banana-3' })),
        ),
      };
      return svc;
    };

    const sampleBeat = {
      locationKey: 'tullys_bar',
      camera: 'medium',
      subject: 'Ray Coyle sliding a black envelope across the bar',
      action: 'Tully pulls his hands back from the wax seal',
      lighting: 'Amber jukebox glow and cold silver edge sheen',
      anomalyLevel: 'subtle',
      characters: ['protagonist'],
      caption: 'Tully would not touch the black paper.',
    };

    it('resolves Chapter 001A bundled panels instantaneously without calling Nano Banana 3', async () => {
      const svc = createMockService();
      const res = await svc.getOrGeneratePanel({
        caseNumber: '001A',
        pathKey: 'ROOT',
        nodeKey: 'opening',
        visualBeat: sampleBeat,
      });

      expect(res.source).toBe('BUNDLED_001A_OPENING');
      expect(res.isBundled).toBe(true);
      expect(res.isLive).toBe(true);
      expect(svc._llmOverride.generateImage).not.toHaveBeenCalled();
    });

    it('generates dynamic panels once, caches them, and deduplicates concurrent requests', async () => {
      let resolveImg;
      const svc = createMockService({
        generateImageImpl: () => new Promise((resolve) => {
          resolveImg = resolve;
        }),
      });

      const p1 = svc.getOrGeneratePanel({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: 'opening',
        visualBeat: sampleBeat,
        chapter: 2,
      });
      const p2 = svc.getOrGeneratePanel({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: 'opening',
        visualBeat: sampleBeat,
        chapter: 2,
      });

      // Wait a tick for init() before resolving generateImage
      await new Promise((r) => setTimeout(r, 10));
      expect(svc._llmOverride.generateImage).toHaveBeenCalledTimes(1);
      resolveImg({ mimeType: 'image/jpeg', base64: 'QUJDRA==', model: 'gemini-nano-banana-3' });

      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.isLive).toBe(true);
      expect(r1.source.uri).toContain('data:image/jpeg;base64,QUJDRA==');
      expect(r2.source.uri).toBe(r1.source.uri);

      // Third call must hit memory cache without invoking generateImage again
      const r3 = await svc.getOrGeneratePanel({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: 'opening',
        visualBeat: sampleBeat,
        chapter: 2,
      });
      expect(r3.isLive).toBe(true);
      expect(r3.source.uri).toBe(r1.source.uri);
      expect(svc._llmOverride.generateImage).toHaveBeenCalledTimes(1);

      await svc.clearCache();
      const afterClear = svc.getInstantPanel({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: 'opening',
        visualBeat: sampleBeat,
      });
      expect(afterClear.isFallback).toBe(true);
      expect(afterClear.source).toBe('BUNDLED_LOC_tullys_bar');
    });

    it('degrades cleanly to the bundled location establishing art when offline or errored', async () => {
      const svc = createMockService({
        generateImageImpl: async () => {
          const err = new Error('OFFLINE');
          err.isOffline = true;
          throw err;
        },
      });

      const res = await svc.getOrGeneratePanel({
        caseNumber: '003B',
        pathKey: 'AB',
        nodeKey: '1A',
        visualBeat: sampleBeat,
        chapter: 3,
      });

      expect(res.isFallback).toBe(true);
      expect(res.isLive).toBe(false);
      expect(res.source).toBe('BUNDLED_LOC_tullys_bar');
    });

    it('produces deterministic cache keys sensitive to visualBeat changes', () => {
      const k1 = buildPanelCacheKey({ caseNumber: '002A', pathKey: 'A', nodeKey: '1B', visualBeat: sampleBeat });
      const k2 = buildPanelCacheKey({ caseNumber: '002A', pathKey: 'A', nodeKey: '1B', visualBeat: { ...sampleBeat } });
      const k3 = buildPanelCacheKey({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: '1B',
        visualBeat: { ...sampleBeat, anomalyLevel: 'fracture' },
      });

      expect(k1).toBe(k2);
      expect(k1).not.toBe(k3);
      expect(hashVisualBeat(sampleBeat)).toHaveLength(8);
    });
  });
});
