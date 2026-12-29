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
  ANTI_LAYOUT_CLONE_RULE,
  COMIC_STYLE_LOCK,
  VISUAL_CAST,
  buildComicPanelPrompt,
  normalizeLocationKey,
  normalizeVisualBeat,
  selectReferenceSheetKeys,
} from '../../data/visualBible';
import {
  ComicPanelService,
  MAX_CACHE_BYTES,
  MAX_CACHE_FILES,
  buildPanelCacheKey,
  hashVisualBeat,
} from '../ComicPanelService';

function createMockDiskFs(initialFiles = {}, { textGate = null } = {}) {
  const files = new Map(Object.entries(initialFiles));
  const writes = [];
  const reads = [];
  const deletes = [];
  let dirExists = Object.keys(initialFiles).length > 0;

  class MockDirectory {
    constructor(base, name) {
      this.uri = `${base}/${name}`;
    }

    get exists() {
      return dirExists;
    }

    create() {
      dirExists = true;
    }

    delete() {
      dirExists = false;
      files.clear();
    }
  }

  class MockFile {
    constructor(dir, filename) {
      this.filename = filename;
      this.uri = `${dir.uri}/${filename}`;
    }

    get exists() {
      return files.has(this.filename);
    }

    get size() {
      const val = files.get(this.filename);
      return val ? val.length : 0;
    }

    async text() {
      reads.push(this.filename);
      if (textGate) {
        await textGate();
      }
      return files.get(this.filename) || '';
    }

    write(data) {
      writes.push({ filename: this.filename, data });
      files.set(this.filename, data);
      dirExists = true;
    }

    delete() {
      deletes.push(this.filename);
      files.delete(this.filename);
    }
  }

  return {
    fs: {
      Paths: { cache: 'file:///mock-cache' },
      Directory: MockDirectory,
      File: MockFile,
    },
    files,
    writes,
    reads,
    deletes,
  };
}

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

    it('aligns character bible with bundled master reference sheets and timeless contemporary-noir era', () => {
      expect(VISUAL_CAST.protagonist.description).toMatch(/olive-brown\/khaki trench coat/i);
      expect(VISUAL_CAST.protagonist.description).toMatch(/never wearing a fedora/i);
      expect(VISUAL_CAST.antagonist.description).toMatch(/low chignon\/bun/i);
      expect(COMIC_STYLE_LOCK).toMatch(/Alabaster & Rain architectural watercolor and gouache/i);
      expect(ANTI_LAYOUT_CLONE_RULE).toMatch(/NEVER copy its composition/i);
    });

    it('selects tight reference sheet keys matching cast, other_reader, and Under-Map anomaly', () => {
      const grounded = normalizeVisualBeat({
        locationKey: 'office',
        camera: 'medium',
        subject: 'Ray Coyle by the rain window',
        action: 'Listening to a telephone call',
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

      const foilOnly = normalizeVisualBeat({
        locationKey: 'threshold_rain',
        camera: 'over_shoulder',
        subject: 'A figure watching across the wet avenue',
        action: 'Standing still behind dark rain-slick glass',
        lighting: 'Dim sodium mist',
        anomalyLevel: 'none',
        characters: ['other_reader'],
      });
      expect(selectReferenceSheetKeys(foilOnly)).toEqual(['style', 'motifs']);

      const foilFracture = normalizeVisualBeat({
        locationKey: 'threshold_rain',
        camera: 'closeup',
        subject: 'Ray Coyle facing his split reflection',
        action: 'Crimson cracks divide the glass',
        lighting: 'Electric cyan reflection',
        anomalyLevel: 'fracture',
        characters: ['protagonist', 'other_reader'],
      });
      expect(selectReferenceSheetKeys(foilFracture)).toEqual(['style', 'protagonist', 'motifs']);
    });

    it('builds Pulp Noir Ink prompts with anti-clone guidance, other_reader rule, and foil fracture escalation', () => {
      const beat = normalizeVisualBeat({
        locationKey: 'fulton_exchange',
        camera: 'low_angle',
        subject: 'Ray Coyle at the chained doors',
        action: 'Watching spectral streets bleed through wet brick',
        lighting: 'Sodium lamp fighting cold cyan glow',
        anomalyLevel: 'bleed',
        characters: ['protagonist', 'other_reader'],
        caption: 'The rain ran upward across the brick.',
      });

      const calmPrompt = buildComicPanelPrompt(beat, { chapter: 2, foilPresence: 0 });
      expect(calmPrompt).toContain('Monument Valley and Florence');
      expect(calmPrompt).toContain('NEVER copy its composition');
      expect(calmPrompt).toContain('Ray Coyle');
      expect(calmPrompt).toContain('THE OTHER READER RULE');
      expect(calmPrompt).toContain('Zero text, zero words, zero readable letters');
      expect(calmPrompt).toContain('Under-Map bleed');

      const escalatedPrompt = buildComicPanelPrompt(beat, { chapter: 9, foilPresence: 2 });
      expect(escalatedPrompt).toContain('Under-Map fracture');
      expect(escalatedPrompt).toContain('LATE-STORY ATMOSPHERE');
    });
  });

  describe('ComicPanelService caching, dedup, and fallback', () => {
    const createMockService = ({ generateImageImpl, isConfigured = true, fsOverride = false } = {}) => {
      const svc = new ComicPanelService();
      svc._fsOverride = fsOverride;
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

    it('differentiates cache keys on aspectRatio, foilPresence >= 2, and chapter >= 8', () => {
      const bleedBeat = { ...sampleBeat, anomalyLevel: 'bleed' };
      const base = buildPanelCacheKey({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: '1B',
        visualBeat: bleedBeat,
        aspectRatio: '3:4',
        chapter: 2,
        foilPresence: 0,
      });
      const sameCopy = buildPanelCacheKey({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: '1B',
        visualBeat: { ...bleedBeat },
        aspectRatio: '3:4',
        chapter: 7,
        foilPresence: 1,
      });
      const wideAspect = buildPanelCacheKey({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: '1B',
        visualBeat: bleedBeat,
        aspectRatio: '16:9',
        chapter: 2,
        foilPresence: 0,
      });
      const foilEscalated = buildPanelCacheKey({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: '1B',
        visualBeat: bleedBeat,
        aspectRatio: '3:4',
        chapter: 2,
        foilPresence: 2,
      });
      const lateStory = buildPanelCacheKey({
        caseNumber: '002A',
        pathKey: 'A',
        nodeKey: '1B',
        visualBeat: bleedBeat,
        aspectRatio: '3:4',
        chapter: 8,
        foilPresence: 0,
      });

      expect(base).toBe(sameCopy);
      expect(base).not.toBe(wideAspect);
      expect(base).not.toBe(foilEscalated);
      expect(base).not.toBe(lateStory);
      expect(foilEscalated).not.toBe(lateStory);
      expect(hashVisualBeat(sampleBeat)).toHaveLength(8);
    });

    it('deduplicates concurrent _loadIndex() reads on cold start so disk cache hits never miss', async () => {
      const beatA = { ...sampleBeat, subject: 'Scene A' };
      const beatB = { ...sampleBeat, subject: 'Scene B' };
      const keyA = buildPanelCacheKey({ caseNumber: '002A', pathKey: 'A', nodeKey: '1A', visualBeat: beatA, chapter: 2 });
      const keyB = buildPanelCacheKey({ caseNumber: '002A', pathKey: 'A', nodeKey: '1B', visualBeat: beatB, chapter: 2 });

      let releaseRead;
      const readGate = () => new Promise((resolve) => { releaseRead = resolve; });
      const mockDisk = createMockDiskFs(
        {
          'index.json': JSON.stringify({
            [keyA]: { filename: `${keyA}.jpg`, mimeType: 'image/jpeg', bytes: 120, accessedAt: 1000 },
            [keyB]: { filename: `${keyB}.jpg`, mimeType: 'image/jpeg', bytes: 120, accessedAt: 1000 },
          }),
          [`${keyA}.jpg`]: 'AAAA',
          [`${keyB}.jpg`]: 'BBBB',
        },
        { textGate: readGate },
      );

      const svc = createMockService({ fsOverride: mockDisk.fs });
      svc._persistDebounceMs = 5000;

      const pA = svc.getOrGeneratePanel({ caseNumber: '002A', pathKey: 'A', nodeKey: '1A', visualBeat: beatA, chapter: 2 });
      const pB = svc.getOrGeneratePanel({ caseNumber: '002A', pathKey: 'A', nodeKey: '1B', visualBeat: beatB, chapter: 2 });

      // Both callers should share the single in-flight index read
      await new Promise((r) => setTimeout(r, 10));
      expect(mockDisk.reads).toEqual(['index.json']);

      releaseRead();
      const [resA, resB] = await Promise.all([pA, pB]);

      expect(resA.isLive).toBe(true);
      expect(resB.isLive).toBe(true);
      expect(resA.source.uri).toBe(`file:///mock-cache/comic_panels/${keyA}.jpg`);
      expect(resB.source.uri).toBe(`file:///mock-cache/comic_panels/${keyB}.jpg`);
      expect(svc._llmOverride.generateImage).not.toHaveBeenCalled();

      await svc.clearCache();
    });

    it('fences stale in-flight generations with _cacheEpoch so clearCache() is never polluted', async () => {
      let resolveStale;
      const mockDisk = createMockDiskFs();
      const svc = createMockService({
        fsOverride: mockDisk.fs,
        generateImageImpl: () => new Promise((resolve) => {
          resolveStale = resolve;
        }),
      });

      const stalePromise = svc.getOrGeneratePanel({
        caseNumber: '004A',
        pathKey: 'B',
        nodeKey: 'opening',
        visualBeat: sampleBeat,
        chapter: 4,
      });

      await new Promise((r) => setTimeout(r, 10));
      expect(svc._llmOverride.generateImage).toHaveBeenCalledTimes(1);

      // Player resets campaign while generation is still in flight
      await svc.clearCache();

      // Now the stale network response arrives
      resolveStale({ mimeType: 'image/jpeg', base64: 'U1RBTEU=', model: 'gemini-nano-banana-3' });
      const staleRes = await stalePromise;

      expect(staleRes.isFallback).toBe(true);
      expect(staleRes.isLive).toBe(false);
      expect(staleRes.stale).toBe(true);
      expect(svc._memoryCache.size).toBe(0);
      expect(Object.keys(svc._index)).toHaveLength(0);
      expect(mockDisk.files.size).toBe(0);
    });

    it('syncs disk index accessedAt on memory-cache hits and debounces _persistIndex writes', async () => {
      const mockDisk = createMockDiskFs();
      const svc = createMockService({ fsOverride: mockDisk.fs });
      svc._persistDebounceMs = 25;

      const res = await svc.getOrGeneratePanel({
        caseNumber: '002B',
        pathKey: 'A',
        nodeKey: 'opening',
        visualBeat: sampleBeat,
        chapter: 2,
      });
      const { cacheKey } = res;
      expect(svc._index[cacheKey]).toBeTruthy();

      const writesAfterGen = mockDisk.writes.filter((w) => w.filename === 'index.json').length;
      expect(writesAfterGen).toBe(1);

      // Pin an older timestamp, then trigger multiple rapid memory-cache hits
      svc._index[cacheKey].accessedAt = 1000;
      svc.getInstantPanel({ caseNumber: '002B', pathKey: 'A', nodeKey: 'opening', visualBeat: sampleBeat, chapter: 2 });
      await svc.getOrGeneratePanel({ caseNumber: '002B', pathKey: 'A', nodeKey: 'opening', visualBeat: sampleBeat, chapter: 2 });

      // Disk index accessedAt must be synced immediately on memory hit
      expect(svc._index[cacheKey].accessedAt).toBeGreaterThan(1000);
      // Persist must NOT have fired synchronously on every hit
      expect(mockDisk.writes.filter((w) => w.filename === 'index.json').length).toBe(1);

      // After debounce interval elapses, a single coalesced persist runs
      await new Promise((r) => setTimeout(r, 45));
      expect(mockDisk.writes.filter((w) => w.filename === 'index.json').length).toBe(2);
      const persisted = JSON.parse(mockDisk.files.get('index.json'));
      expect(persisted[cacheKey].accessedAt).toBeGreaterThan(1000);

      await svc.clearCache();
    });

    it('enforces true LRU order and MAX_CACHE_BYTES budget in web/memory fallback mode', async () => {
      expect(MAX_CACHE_BYTES).toBe(25 * 1024 * 1024);
      expect(MAX_CACHE_FILES).toBe(120);

      const svc = createMockService({ fsOverride: false });
      svc._maxCacheBytes = 24; // Allow at most 2 entries of 9 bytes (18B <= 24B, 27B > 24B)
      const nineByteB64 = 'MTIzNDU2Nzg5'; // 12 base64 chars => 9 decoded bytes

      await svc._writeCachedImage('panel_A', nineByteB64, 'image/jpeg');
      await svc._writeCachedImage('panel_B', nineByteB64, 'image/jpeg');

      // Touch panel_A so panel_B becomes the true least-recently-used entry
      const hitA = await svc._readCachedUri('panel_A');
      expect(hitA).toContain(nineByteB64);

      // Writing panel_C pushes total to 27B > 24B -> must evict panel_B, keeping panel_A & panel_C
      await svc._writeCachedImage('panel_C', nineByteB64, 'image/jpeg');

      expect(svc._memoryCache.has('panel_B')).toBe(false);
      expect(svc._memoryCache.has('panel_A')).toBe(true);
      expect(svc._memoryCache.has('panel_C')).toBe(true);
    });
  });
});
