jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => null),
  removeItem: jest.fn(async () => null),
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { pruneOldGenerations, invalidateStoryCache } from '../generatedStoryStorage';

describe('generatedStoryStorage pruning safety', () => {
  // The module memoizes the loaded story, so a suite that does not clear it
  // silently runs its second test against the first test's store.
  beforeEach(() => invalidateStoryCache());

  test('does not prune decision points or very recent chapters even on other paths', async () => {
    const mkEntry = (chapter, subchapter, narrativeBytes = 5000) => ({
      chapter,
      subchapter,
      narrative: 'x'.repeat(narrativeBytes),
      title: `T${chapter}.${subchapter}`,
      generatedAt: new Date().toISOString(),
    });

    const story = {
      version: 1,
      lastUpdated: new Date().toISOString(),
      totalGenerated: 3,
      chapters: {
        // Very old, low priority (should be pruned first)
        '002A_ZZ': mkEntry(2, 1, 12000),
        // Recent but NOT on currentPathKey (must be preserved)
        '009A_ZZ': mkEntry(9, 1, 12000),
        // Decision point but NOT on currentPathKey (must be preserved)
        '005C_ZZ': mkEntry(5, 3, 12000),
      },
    };

    AsyncStorage.getItem.mockImplementation(async () => JSON.stringify(story));

    // Force pruning by setting a tiny max size.
    const result = await pruneOldGenerations('BA', 10, 1);
    expect(result.prunedCount).toBeGreaterThanOrEqual(1);

    const pruned = new Set(result.prunedKeys || []);
    // Old entry can be pruned
    expect(pruned.has('002A_ZZ')).toBe(true);
    // Recent entry should not be pruned
    expect(pruned.has('009A_ZZ')).toBe(false);
    // Decision point should not be pruned
    expect(pruned.has('005C_ZZ')).toBe(false);
  });

  test("the opening of the game survives a full campaign's worth of storage", async () => {
    // Chapter 1 is stored under the path key 'ROOT' (there are no decisions behind
    // it yet), and "AABBABABBAB".startsWith('ROOT') is false — so the scorer's
    // prefix test gave the opening NO on-path bonus while every later chapter on
    // the player's own path got 1000, against a never-prune threshold of 500.
    // 001A and 001B were the lowest-scored entries in the whole store: the first
    // things deleted, taking the read-back pager's route to page one with them.
    const old = new Date(Date.now() - 60 * 60 * 60 * 1000).toISOString();
    const mk = (chapter, subchapter) => ({
      chapter,
      subchapter,
      narrative: 'x'.repeat(12000),
      title: `T${chapter}.${subchapter}`,
      generatedAt: old,
    });

    const currentPathKey = 'AABBABABBAB';
    const chapters = {
      '001A_ROOT': mk(1, 1),
      '001B_ROOT': mk(1, 2),
      '001C_ROOT': mk(1, 3),
    };
    // Chapters 2-11 on the realized path, each keyed by its cumulative prefix.
    for (let ch = 2; ch <= 11; ch += 1) {
      const key = currentPathKey.slice(0, ch - 1);
      chapters[`${String(ch).padStart(3, '0')}A_${key}`] = mk(ch, 1);
    }
    // And a branch the player never took, which SHOULD go first.
    chapters['004A_BBBB'] = mk(4, 1);

    AsyncStorage.getItem.mockImplementation(async () => JSON.stringify({
      version: 1,
      lastUpdated: new Date().toISOString(),
      totalGenerated: Object.keys(chapters).length,
      chapters,
    }));

    const result = await pruneOldGenerations(currentPathKey, 12, 1);
    const pruned = new Set(result.prunedKeys || []);

    expect(pruned.has('001A_ROOT')).toBe(false);
    expect(pruned.has('001B_ROOT')).toBe(false);
    expect(pruned.has('001C_ROOT')).toBe(false);
    // The abandoned branch is what gets dropped instead.
    expect(pruned.has('004A_BBBB')).toBe(true);
  });

  test('emergency oldest-first eviction fires when storage exceeds MAX_STORAGE_BYTES (4MB) even if all entries score > 500, while protecting 001A_ROOT and current chapter', async () => {
    const old = new Date(Date.now() - 10 * 60 * 60 * 1000).toISOString();
    // 8 on-path chapters x ~650KB each = ~5.2 MB (> 4 MB MAX_STORAGE_BYTES)
    const bigEntry = (chapter, subchapter) => ({
      chapter,
      subchapter,
      narrative: 'x'.repeat(650_000),
      title: `Ch ${chapter}.${subchapter}`,
      generatedAt: old,
    });

    const currentPathKey = 'AAAAAAA';
    const chapters = {
      '001A_ROOT': bigEntry(1, 1),
      '001B_ROOT': bigEntry(1, 2),
      '002A_A': bigEntry(2, 1),
      '003A_AA': bigEntry(3, 1),
      '004A_AAA': bigEntry(4, 1),
      '005A_AAAA': bigEntry(5, 1),
      '006A_AAAAA': bigEntry(6, 1),
      '008A_AAAAAAA': bigEntry(8, 1), // current active chapter
    };

    AsyncStorage.getItem.mockImplementation(async () => JSON.stringify({
      version: 1,
      lastUpdated: new Date().toISOString(),
      totalGenerated: Object.keys(chapters).length,
      chapters,
    }));

    const result = await pruneOldGenerations(currentPathKey, 8);
    const pruned = new Set(result.prunedKeys || []);

    expect(result.prunedCount).toBeGreaterThanOrEqual(2);
    expect(result.newSize).toBeLessThanOrEqual(4 * 1024 * 1024);
    // Oldest non-protected on-path chapters evicted first
    expect(pruned.has('001B_ROOT')).toBe(true);
    expect(pruned.has('002A_A')).toBe(true);
    // 001A_ROOT and current active chapter (8) must NEVER be evicted
    expect(pruned.has('001A_ROOT')).toBe(false);
    expect(pruned.has('008A_AAAAAAA')).toBe(false);
  });
});

describe('generatedStoryStorage reliability (corruption recovery, flush locking & clear cancellation)', () => {
  const {
    loadGeneratedStory,
    saveGeneratedChapter,
    getGeneratedEntry,
    clearGeneratedStory,
    flushPendingWrites,
  } = require('../generatedStoryStorage');

  let store;

  beforeEach(async () => {
    store = new Map();
    AsyncStorage.getItem.mockImplementation(async (k) => (store.has(k) ? store.get(k) : null));
    AsyncStorage.setItem.mockImplementation(async (k, v) => { store.set(k, String(v)); });
    AsyncStorage.removeItem.mockImplementation(async (k) => { store.delete(k); });
    AsyncStorage.getItem.mockClear();
    AsyncStorage.setItem.mockClear();
    AsyncStorage.removeItem.mockClear();
    await clearGeneratedStory();
    invalidateStoryCache();
  });

  test('recovers cleanly from corrupt JSON without leaving storyCache null, allowing subsequent saves', async () => {
    store.set('detective_portrait_generated_story_v1', '{corrupt-json!!!');

    const loaded = await loadGeneratedStory();
    expect(loaded).toMatchObject({ chapters: {}, totalGenerated: 0 });
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('detective_portrait_generated_story_v1');

    // Subsequent save must succeed (previously crashed with TypeError on storyCache === null)
    const saved = await saveGeneratedChapter('002A', 'A', {
      chapter: 2,
      subchapter: 1,
      title: 'Recovered Chapter',
      narrative: 'Ray Coyle walked back into the rain.',
      generatedAt: new Date().toISOString(),
    });
    expect(saved).toBe(true);
    await flushPendingWrites();

    invalidateStoryCache();
    const readBack = await getGeneratedEntry('002A', 'A');
    expect(readBack?.title).toBe('Recovered Chapter');
  });

  test('clearGeneratedStory cancels pending debounced flush timer so cleared data is never resurrected', async () => {
    jest.useFakeTimers();
    try {
      await saveGeneratedChapter('002A', 'A', {
        chapter: 2,
        subchapter: 1,
        title: 'Should Be Cleared',
        narrative: 'Temporary draft.',
        generatedAt: new Date().toISOString(),
      });

      await clearGeneratedStory();
      AsyncStorage.setItem.mockClear();

      // Advance past the 500ms debounce window
      jest.advanceTimersByTime(1000);
      await Promise.resolve();

      expect(AsyncStorage.setItem).not.toHaveBeenCalled();
      expect(store.has('detective_portrait_generated_story_v1')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  test('serializes concurrent save + flush under storyWriteLock so writes during an in-flight flush are never dropped', async () => {
    let releaseFirstSetItem;
    let firstSetStarted;
    const firstSetStartedPromise = new Promise((r) => { firstSetStarted = r; });
    let setItemCalls = 0;
    AsyncStorage.setItem.mockImplementation((k, v) => {
      setItemCalls += 1;
      if (setItemCalls === 1) {
        return new Promise((resolve) => {
          releaseFirstSetItem = () => {
            store.set(k, String(v));
            resolve();
          };
          firstSetStarted();
        });
      }
      store.set(k, String(v));
      return Promise.resolve();
    });

    // Save 1 triggers an immediate flush (subchapter 3) which pauses mid-setItem
    const save1 = saveGeneratedChapter('002C', 'A', {
      chapter: 2,
      subchapter: 3,
      title: 'First Write',
      narrative: 'Chapter 2C',
      generatedAt: '2026-12-26T01:00:00.000Z',
    });

    // Deterministically wait until save1 enters AsyncStorage.setItem
    await firstSetStartedPromise;

    // Save 2 arrives while save1's flush is in flight
    const save2 = saveGeneratedChapter('003A', 'AA', {
      chapter: 3,
      subchapter: 1,
      title: 'Concurrent Write',
      narrative: 'Chapter 3A',
      generatedAt: '2026-12-26T01:01:00.000Z',
    });

    // Complete first flush and wait for both saves + final flush
    releaseFirstSetItem();
    await Promise.all([save1, save2]);
    await flushPendingWrites();

    invalidateStoryCache();
    const e1 = await getGeneratedEntry('002C', 'A');
    const e2 = await getGeneratedEntry('003A', 'AA');
    expect(e1?.title).toBe('First Write');
    expect(e2?.title).toBe('Concurrent Write');
  });
});

