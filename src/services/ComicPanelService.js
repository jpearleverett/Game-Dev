/**
 * ComicPanelService — Just-in-time graphic-novel panel generator & disk LRU cache.
 *
 * Design invariants:
 * - Static Chapter 001A nodes resolve instantaneously from bundled `COMIC_CH001A`.
 * - Dynamic chapters (001B–012C) generate panels strictly just-in-time for the
 *   player's active/chosen branch (opening, chosen firstChoice, chosen secondChoice —
 *   at most 3 images per subchapter) using Gemini Nano Banana 3 (`gemini-nano-banana-3`)
 *   anchored to the bundled master reference sheets in `assets/comic/refs/`.
 * - Disk cache lives under `${Paths.cache}/comic_panels/` with a lightweight JSON
 *   LRU index (max 120 files / 25 MB). Base64 image data is NEVER stored in AsyncStorage.
 * - Offline / proxy-unavailable / error states always degrade cleanly to the bundled
 *   location establishing illustration so reading is never blocked.
 */

import { Platform } from 'react-native';
import {
  buildComicPanelPrompt,
  normalizeVisualBeat,
  selectReferenceSheetKeys,
} from '../data/visualBible';
import { llmService } from './LLMService';

const CACHE_DIR_NAME = 'comic_panels';
const INDEX_FILE_NAME = 'index.json';
export const MAX_CACHE_FILES = 120;
export const MAX_CACHE_BYTES = 25 * 1024 * 1024; // 25 MB
const PERSIST_DEBOUNCE_MS = 300;

let cachedAssetsModule = null;
function getComicAssets() {
  if (cachedAssetsModule !== null) return cachedAssetsModule;
  try {
    cachedAssetsModule = require('../assets/comicAssets');
  } catch (_e) {
    cachedAssetsModule = false;
  }
  return cachedAssetsModule;
}

let cachedFsModule = null;
function getExpoFileSystem() {
  if (cachedFsModule !== null) return cachedFsModule;
  if (Platform?.OS === 'web') {
    cachedFsModule = false;
    return false;
  }
  try {
    const fs = require('expo-file-system');
    if (fs?.Paths && fs?.Directory && fs?.File) {
      cachedFsModule = fs;
    } else {
      cachedFsModule = false;
    }
  } catch (_e) {
    cachedFsModule = false;
  }
  return cachedFsModule;
}

let cachedAssetLoader = null;
function getExpoAsset() {
  if (cachedAssetLoader !== null) return cachedAssetLoader;
  try {
    const mod = require('expo-asset');
    cachedAssetLoader = mod?.Asset || false;
  } catch (_e) {
    cachedAssetLoader = false;
  }
  return cachedAssetLoader;
}

function resolveChapterNumber(chapter, caseNumber) {
  if (chapter != null && Number.isFinite(Number(chapter))) {
    return Number(chapter);
  }
  const match = String(caseNumber || '').match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 1;
}

/**
 * Deterministic short FNV-1a 32-bit hash for cache keys (safe across Hermes, JSC, Node).
 * Includes aspectRatio, foil fracture escalation (foilPresence >= 2), and late-story
 * atmosphere escalation (chapter >= 8) so visually distinct renders never collide.
 */
export function hashVisualBeat(visualBeat, {
  aspectRatio = '3:4',
  chapter = 1,
  foilPresence = 0,
} = {}) {
  const beat = normalizeVisualBeat(visualBeat);
  const foilFractureEscalated = Number(foilPresence) >= 2;
  const lateStory = Number(chapter) >= 8;
  const effectiveAnomaly = foilFractureEscalated && beat.anomalyLevel === 'bleed'
    ? 'fracture'
    : beat.anomalyLevel;

  const canonical = JSON.stringify({
    l: beat.locationKey,
    c: beat.camera,
    s: beat.subject,
    a: beat.action,
    lt: beat.lighting,
    an: effectiveAnomaly,
    fe: foilFractureEscalated,
    ls: lateStory,
    ar: String(aspectRatio || '3:4'),
    ch: beat.characters,
  });

  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function sanitizeKeySegment(value) {
  return String(value || 'x')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 48) || 'x';
}

export function buildPanelCacheKey({
  caseNumber,
  pathKey = 'ROOT',
  nodeKey = 'opening',
  visualBeat,
  aspectRatio = '3:4',
  chapter,
  foilPresence = 0,
} = {}) {
  const cn = sanitizeKeySegment(caseNumber || '000');
  const pk = sanitizeKeySegment(pathKey || 'ROOT');
  const nk = sanitizeKeySegment(nodeKey || 'opening');
  const resolvedChapter = resolveChapterNumber(chapter, caseNumber);
  const h = hashVisualBeat(visualBeat, {
    aspectRatio,
    chapter: resolvedChapter,
    foilPresence,
  });
  return `${cn}_${pk}_${nk}_${h}`;
}

function extensionForMime(mimeType) {
  const mt = String(mimeType || '').toLowerCase();
  if (mt.includes('png')) return 'png';
  if (mt.includes('webp')) return 'webp';
  return 'jpg';
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    output += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + chars[(n >> 6) & 63] + chars[n & 63];
  }
  if (i < bytes.length) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const n = (a << 16) | (b << 8);
    output += chars[(n >> 18) & 63] + chars[(n >> 12) & 63];
    output += i + 1 < bytes.length ? chars[(n >> 6) & 63] : '=';
    output += '=';
  }
  return output;
}

class ComicPanelService {
  constructor() {
    this._memoryCache = new Map(); // cacheKey -> { uri, mimeType, bytes, accessedAt } (insertion order = LRU)
    this._inFlight = new Map(); // cacheKey -> Promise<result>
    this._refBase64Cache = new Map(); // refKey -> { mimeType, data }
    this._indexLoaded = false;
    this._loadIndexPromise = null;
    this._index = {}; // cacheKey -> { filename, mimeType, bytes, accessedAt }
    this._cacheEpoch = 0; // Monotonic counter incremented on clearCache() to fence stale writes
    this._persistTimer = null;
    this._persistDebounceMs = PERSIST_DEBOUNCE_MS;
    this._maxCacheFiles = MAX_CACHE_FILES;
    this._maxCacheBytes = MAX_CACHE_BYTES;
    this._fsOverride = null; // For tests
    this._assetsOverride = null; // For tests
    this._llmOverride = null; // For tests
  }

  _assets() {
    return this._assetsOverride || getComicAssets() || null;
  }

  _fs() {
    if (this._fsOverride !== null) return this._fsOverride;
    return getExpoFileSystem();
  }

  _llm() {
    return this._llmOverride || llmService;
  }

  _getCacheDirectory() {
    const fs = this._fs();
    if (!fs) return null;
    try {
      const dir = new fs.Directory(fs.Paths.cache, CACHE_DIR_NAME);
      if (!dir.exists) {
        dir.create({ intermediates: true, idempotent: true });
      }
      return dir;
    } catch (_e) {
      return null;
    }
  }

  async _loadIndex() {
    if (this._indexLoaded) return;
    if (this._loadIndexPromise) {
      return this._loadIndexPromise;
    }

    const epoch = this._cacheEpoch;
    const loadPromise = (async () => {
      const fs = this._fs();
      const dir = this._getCacheDirectory();
      if (!fs || !dir) {
        if (epoch === this._cacheEpoch) {
          this._indexLoaded = true;
        }
        return;
      }

      try {
        const idxFile = new fs.File(dir, INDEX_FILE_NAME);
        if (idxFile.exists) {
          const raw = await idxFile.text();
          if (epoch !== this._cacheEpoch) return;
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            this._index = parsed;
          }
        }
      } catch (_e) {
        if (epoch === this._cacheEpoch) {
          this._index = {};
        }
      } finally {
        if (epoch === this._cacheEpoch) {
          this._indexLoaded = true;
        }
        if (this._loadIndexPromise === loadPromise) {
          this._loadIndexPromise = null;
        }
      }
    })();

    this._loadIndexPromise = loadPromise;
    return loadPromise;
  }

  _cancelScheduledPersist() {
    if (this._persistTimer !== null) {
      clearTimeout(this._persistTimer);
      this._persistTimer = null;
    }
  }

  _schedulePersistIndex() {
    const fs = this._fs();
    if (!fs) return;
    this._cancelScheduledPersist();
    const epoch = this._cacheEpoch;
    const timer = setTimeout(() => {
      this._persistTimer = null;
      if (epoch !== this._cacheEpoch) return;
      this._persistIndex();
    }, this._persistDebounceMs);
    if (timer && typeof timer.unref === 'function') {
      timer.unref();
    }
    this._persistTimer = timer;
  }

  _persistIndex() {
    this._cancelScheduledPersist();
    const fs = this._fs();
    const dir = this._getCacheDirectory();
    if (!fs || !dir) return;

    try {
      const idxFile = new fs.File(dir, INDEX_FILE_NAME);
      idxFile.write(JSON.stringify(this._index), { encoding: 'utf8' });
    } catch (_e) {
      // Non-fatal: cache still works in-memory for this session
    }
  }

  _touchMemoryCache(cacheKey, entry, now = Date.now()) {
    const updated = { ...entry, accessedAt: now };
    this._memoryCache.delete(cacheKey);
    this._memoryCache.set(cacheKey, updated);
    if (this._index[cacheKey]) {
      this._index[cacheKey].accessedAt = now;
      this._schedulePersistIndex();
    }
    return updated;
  }

  _evictMemoryLruIfNeeded() {
    let totalBytes = 0;
    for (const entry of this._memoryCache.values()) {
      totalBytes += entry?.bytes || 0;
    }

    while (
      this._memoryCache.size > 1
      && (this._memoryCache.size > this._maxCacheFiles || totalBytes > this._maxCacheBytes)
    ) {
      const oldestKey = this._memoryCache.keys().next().value;
      if (!oldestKey) break;
      const oldest = this._memoryCache.get(oldestKey);
      totalBytes -= oldest?.bytes || 0;
      this._memoryCache.delete(oldestKey);
    }

    if (this._memoryCache.size === 1 && totalBytes > this._maxCacheBytes) {
      const onlyKey = this._memoryCache.keys().next().value;
      if (onlyKey) this._memoryCache.delete(onlyKey);
    }
  }

  _evictLruIfNeeded() {
    const fs = this._fs();
    const dir = this._getCacheDirectory();
    const entries = Object.entries(this._index);
    let totalBytes = entries.reduce((sum, [, meta]) => sum + (meta?.bytes || 0), 0);

    if (entries.length <= this._maxCacheFiles && totalBytes <= this._maxCacheBytes) {
      return false;
    }

    // Oldest accessed first
    entries.sort((a, b) => (a[1]?.accessedAt || 0) - (b[1]?.accessedAt || 0));

    let count = entries.length;
    for (const [key, meta] of entries) {
      if (count <= this._maxCacheFiles && totalBytes <= this._maxCacheBytes) break;
      try {
        if (fs && dir && meta?.filename) {
          const file = new fs.File(dir, meta.filename);
          if (file.exists) file.delete();
        }
      } catch (_e) { /* ignore */ }
      delete this._index[key];
      this._memoryCache.delete(key);
      totalBytes -= meta?.bytes || 0;
      count -= 1;
    }
    this._persistIndex();
    return true;
  }

  async _readCachedUri(cacheKey) {
    const mem = this._memoryCache.get(cacheKey);
    if (mem?.uri) {
      this._touchMemoryCache(cacheKey, mem);
      return mem.uri;
    }

    const epoch = this._cacheEpoch;
    await this._loadIndex();
    if (epoch !== this._cacheEpoch) return null;

    const meta = this._index[cacheKey];
    if (!meta?.filename) return null;

    const fs = this._fs();
    const dir = this._getCacheDirectory();
    if (!fs || !dir) return null;

    try {
      const file = new fs.File(dir, meta.filename);
      if (file.exists) {
        const now = Date.now();
        meta.accessedAt = now;
        this._memoryCache.delete(cacheKey);
        this._memoryCache.set(cacheKey, {
          uri: file.uri,
          mimeType: meta.mimeType || 'image/jpeg',
          bytes: meta.bytes || file.size || 0,
          accessedAt: now,
        });
        this._schedulePersistIndex();
        return file.uri;
      }
    } catch (_e) { /* fall through */ }

    // Stale index entry whose backing file vanished
    delete this._index[cacheKey];
    this._schedulePersistIndex();
    return null;
  }

  async _writeCachedImage(cacheKey, base64, mimeType = 'image/jpeg', expectedEpoch = this._cacheEpoch) {
    if (expectedEpoch !== this._cacheEpoch) return null;

    const approxBytes = Math.ceil((base64.length * 3) / 4);
    const fs = this._fs();
    const dir = this._getCacheDirectory();

    if (fs && dir) {
      try {
        await this._loadIndex();
        if (expectedEpoch !== this._cacheEpoch) return null;

        const ext = extensionForMime(mimeType);
        const filename = `${cacheKey}.${ext}`;
        const file = new fs.File(dir, filename);
        file.write(base64, { encoding: 'base64' });
        const now = Date.now();
        const size = file.size || approxBytes;
        this._index[cacheKey] = {
          filename,
          mimeType,
          bytes: size,
          accessedAt: now,
        };
        this._memoryCache.delete(cacheKey);
        this._memoryCache.set(cacheKey, {
          uri: file.uri,
          mimeType,
          bytes: size,
          accessedAt: now,
        });
        const persistedByEvict = this._evictLruIfNeeded();
        if (!persistedByEvict) {
          this._persistIndex();
        }
        return file.uri;
      } catch (_e) {
        // Fall through to in-memory data URI
      }
    }

    if (expectedEpoch !== this._cacheEpoch) return null;

    const dataUri = `data:${mimeType};base64,${base64}`;
    this._memoryCache.delete(cacheKey);
    this._memoryCache.set(cacheKey, {
      uri: dataUri,
      mimeType,
      bytes: approxBytes,
      accessedAt: Date.now(),
    });
    this._evictMemoryLruIfNeeded();
    return dataUri;
  }

  async _loadReferenceSheetBase64(refKey) {
    if (this._refBase64Cache.has(refKey)) {
      return this._refBase64Cache.get(refKey);
    }

    const assets = this._assets();
    const moduleId = assets?.COMIC_REFS?.[refKey];
    if (!moduleId) return null;

    const Asset = getExpoAsset();
    const fs = this._fs();

    try {
      if (Asset) {
        const asset = Asset.fromModule(moduleId);
        await asset.downloadAsync();

        if (asset.localUri && fs) {
          const file = new fs.File(asset.localUri);
          const base64 = await file.base64();
          if (base64) {
            const payload = { mimeType: 'image/jpeg', data: base64 };
            this._refBase64Cache.set(refKey, payload);
            return payload;
          }
        }

        if (asset.uri && typeof fetch === 'function') {
          const resp = await fetch(asset.uri);
          if (resp.ok) {
            const buf = await resp.arrayBuffer();
            const base64 = arrayBufferToBase64(buf);
            if (base64) {
              const payload = { mimeType: 'image/jpeg', data: base64 };
              this._refBase64Cache.set(refKey, payload);
              return payload;
            }
          }
        }
      }
    } catch (_e) {
      // Non-fatal: Nano Banana 3 still generates from COMIC_STYLE_LOCK text prompt
    }

    return null;
  }

  /**
   * Synchronous check for an already-available panel (bundled 001A or memory-cached live panel).
   * Returns `{ source, isBundled, isLive, isFallback }` immediately for instant initial render.
   */
  getInstantPanel({
    caseNumber,
    pathKey = 'ROOT',
    nodeKey = 'opening',
    panelKey = null,
    visualBeat = null,
    chapter,
    foilPresence = 0,
    aspectRatio = '3:4',
  } = {}) {
    const assets = this._assets();
    const beat = normalizeVisualBeat(visualBeat);

    const bundled = assets?.getBundledPanelAsset?.(caseNumber, nodeKey, panelKey);
    if (bundled) {
      return {
        source: bundled,
        isBundled: true,
        isLive: true,
        isFallback: false,
        visualBeat: beat,
      };
    }

    const cacheKey = buildPanelCacheKey({
      caseNumber,
      pathKey,
      nodeKey,
      visualBeat: beat,
      aspectRatio,
      chapter,
      foilPresence,
    });
    const mem = this._memoryCache.get(cacheKey);
    if (mem?.uri) {
      this._touchMemoryCache(cacheKey, mem);
      return {
        source: { uri: mem.uri },
        isBundled: false,
        isLive: true,
        isFallback: false,
        cacheKey,
        visualBeat: beat,
      };
    }

    const fallback = assets?.getLocationArtAsset?.(beat.locationKey) || null;
    return {
      source: fallback,
      isBundled: false,
      isLive: false,
      isFallback: true,
      cacheKey,
      visualBeat: beat,
    };
  }

  /**
   * Resolve a graphic-novel panel for a narrative beat:
   * 1. Bundled static 001A panel -> returns immediately
   * 2. Disk/memory cached live panel -> returns immediately
   * 3. Live Gemini Nano Banana 3 generation (when allowGeneration=true & configured)
   * 4. Graceful fallback to bundled location establishing panel
   */
  async getOrGeneratePanel({
    caseNumber,
    pathKey = 'ROOT',
    nodeKey = 'opening',
    panelKey = null,
    visualBeat = null,
    chapter = 1,
    foilPresence = 0,
    aspectRatio = '3:4',
    allowGeneration = true,
  } = {}) {
    const assets = this._assets();
    const beat = normalizeVisualBeat(visualBeat);

    // 1. Static bundled panel (Chapter 001A)
    const bundled = assets?.getBundledPanelAsset?.(caseNumber, nodeKey, panelKey);
    if (bundled) {
      return {
        source: bundled,
        isBundled: true,
        isLive: true,
        isFallback: false,
        visualBeat: beat,
      };
    }

    const cacheKey = buildPanelCacheKey({
      caseNumber,
      pathKey,
      nodeKey,
      visualBeat: beat,
      aspectRatio,
      chapter,
      foilPresence,
    });

    // 2. Disk or memory cache hit
    const cachedUri = await this._readCachedUri(cacheKey);
    if (cachedUri) {
      return {
        source: { uri: cachedUri },
        isBundled: false,
        isLive: true,
        isFallback: false,
        cacheKey,
        visualBeat: beat,
      };
    }

    const fallbackSource = assets?.getLocationArtAsset?.(beat.locationKey) || null;

    if (!allowGeneration) {
      return {
        source: fallbackSource,
        isBundled: false,
        isLive: false,
        isFallback: true,
        cacheKey,
        visualBeat: beat,
      };
    }

    // 3. Deduplicate concurrent calls for the exact same beat
    if (this._inFlight.has(cacheKey)) {
      return this._inFlight.get(cacheKey);
    }

    const requestEpoch = this._cacheEpoch;
    const work = (async () => {
      try {
        const llm = this._llm();
        if (!llm || typeof llm.generateImage !== 'function') {
          return {
            source: fallbackSource,
            isBundled: false,
            isLive: false,
            isFallback: true,
            cacheKey,
            visualBeat: beat,
          };
        }

        if (typeof llm.init === 'function') {
          await llm.init();
        }
        if (requestEpoch !== this._cacheEpoch) {
          return {
            source: fallbackSource,
            isBundled: false,
            isLive: false,
            isFallback: true,
            cacheKey,
            visualBeat: beat,
            stale: true,
          };
        }
        if (typeof llm.isConfigured === 'function' && !llm.isConfigured()) {
          return {
            source: fallbackSource,
            isBundled: false,
            isLive: false,
            isFallback: true,
            cacheKey,
            visualBeat: beat,
          };
        }

        const refKeys = selectReferenceSheetKeys(beat);
        const loadedRefs = (
          await Promise.all(refKeys.map((k) => this._loadReferenceSheetBase64(k)))
        ).filter(Boolean);

        if (requestEpoch !== this._cacheEpoch) {
          return {
            source: fallbackSource,
            isBundled: false,
            isLive: false,
            isFallback: true,
            cacheKey,
            visualBeat: beat,
            stale: true,
          };
        }

        const prompt = buildComicPanelPrompt(beat, { chapter, foilPresence });
        const generated = await llm.generateImage({
          prompt,
          referenceImages: loadedRefs,
          aspectRatio,
          imageSize: '1K',
          thinkingLevel: 'minimal',
          traceId: `panel_${cacheKey}`,
        });

        if (requestEpoch !== this._cacheEpoch) {
          return {
            source: fallbackSource,
            isBundled: false,
            isLive: false,
            isFallback: true,
            cacheKey,
            visualBeat: beat,
            stale: true,
          };
        }

        if (!generated?.base64) {
          throw new Error('Image generation returned empty base64');
        }

        const mimeType = generated.mimeType || 'image/jpeg';
        const uri = await this._writeCachedImage(cacheKey, generated.base64, mimeType, requestEpoch);
        if (!uri || requestEpoch !== this._cacheEpoch) {
          return {
            source: fallbackSource,
            isBundled: false,
            isLive: false,
            isFallback: true,
            cacheKey,
            visualBeat: beat,
            stale: true,
          };
        }

        return {
          source: { uri },
          isBundled: false,
          isLive: true,
          isFallback: false,
          cacheKey,
          visualBeat: beat,
          model: generated.model || null,
        };
      } catch (err) {
        if (__DEV__) {
          console.warn(`[ComicPanelService] Panel generation fallback (${cacheKey}):`, err?.message || err);
        }
        return {
          source: fallbackSource,
          isBundled: false,
          isLive: false,
          isFallback: true,
          cacheKey,
          visualBeat: beat,
          error: err?.message || 'Panel generation unavailable',
        };
      } finally {
        if (this._inFlight.get(cacheKey) === work) {
          this._inFlight.delete(cacheKey);
        }
      }
    })();

    this._inFlight.set(cacheKey, work);
    return work;
  }

  /**
   * Clear all dynamically cached comic panels from memory and disk.
   * Increments _cacheEpoch so any in-flight generation from a prior campaign
   * cannot pollute the freshly reset cache.
   */
  async clearCache() {
    this._cacheEpoch += 1;
    this._cancelScheduledPersist();
    this._memoryCache.clear();
    this._inFlight.clear();
    this._index = {};
    this._indexLoaded = false;
    this._loadIndexPromise = null;

    const fs = this._fs();
    if (!fs) return;
    try {
      const dir = new fs.Directory(fs.Paths.cache, CACHE_DIR_NAME);
      if (dir.exists) {
        dir.delete();
      }
    } catch (_e) {
      // Ignore cleanup errors
    }
  }
}

export const comicPanelService = new ComicPanelService();

export async function clearComicPanelCache() {
  return comicPanelService.clearCache();
}

export { ComicPanelService };
export default comicPanelService;
