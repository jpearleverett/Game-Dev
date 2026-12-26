/**
 * Tests for usePersistence:
 * - 500ms debounce actually debounces rapid state updates (writes once after 500ms, never on every state change)
 * - Unmount-only flush persists pending unsaved changes immediately on unmount
 * - Serialized write queue guarantees overlapping saveStoredProgress writes complete in strict FIFO order
 * - setPremiumUnlocked(true) syncs premiumUnlocked, storyCampaign.fullUnlock, and clears timers
 * - Corrupt persisted progress recovers cleanly to blank progress
 */

const mockSaveStoredProgress = jest.fn(async () => {});
const mockLoadStoredProgress = jest.fn(async () => null);
const mockResetGeneratedContent = jest.fn(async () => true);

jest.mock('../../storage/progressStorage', () => {
  const actual = jest.requireActual('../../storage/progressStorage');
  return {
    ...actual,
    loadStoredProgress: (...args) => mockLoadStoredProgress(...args),
    saveStoredProgress: (...args) => mockSaveStoredProgress(...args),
  };
});

jest.mock('../../services/StoryGenerationService', () => ({
  __esModule: true,
  default: { resetGeneratedContent: (...args) => mockResetGeneratedContent(...args) },
  storyGenerationService: { resetGeneratedContent: (...args) => mockResetGeneratedContent(...args) },
}));

jest.mock('../../services/ComicPanelService', () => ({
  clearComicPanelCache: jest.fn(async () => {}),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { usePersistence } from '../usePersistence';

let api;
function Harness() {
  api = usePersistence();
  return null;
}

describe('usePersistence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLoadStoredProgress.mockResolvedValue(null);
    mockSaveStoredProgress.mockResolvedValue(undefined);
    mockResetGeneratedContent.mockResolvedValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('500ms debounce coalesces rapid progress updates into a single write', async () => {
    jest.useFakeTimers();
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(api.hydrationComplete).toBe(true);

    // Flush the post-hydration timer cleanly so we start counting from 0
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    mockSaveStoredProgress.mockClear();

    // Perform 5 rapid state updates within 200ms
    for (let i = 1; i <= 5; i += 1) {
      await act(async () => {
        api.updateSettings({ sfxVolume: i * 0.1 });
      });
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
    }

    // Before 500ms elapses after the last update, ZERO writes should have fired!
    expect(mockSaveStoredProgress).toHaveBeenCalledTimes(0);

    // After 500ms elapses, exactly ONE write fires with the latest value
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(mockSaveStoredProgress).toHaveBeenCalledTimes(1);
    expect(mockSaveStoredProgress.mock.calls[0][0].settings.sfxVolume).toBeCloseTo(0.5);

    await act(async () => {
      renderer.unmount();
    });
    // Nothing pending at unmount -> no extra write
    expect(mockSaveStoredProgress).toHaveBeenCalledTimes(1);
  });

  test('unmount flushes a pending debounced save immediately so data is never lost', async () => {
    jest.useFakeTimers();
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    mockSaveStoredProgress.mockClear();

    await act(async () => {
      api.updateProgress({ streak: 7 });
    });
    expect(mockSaveStoredProgress).toHaveBeenCalledTimes(0);

    // Unmount before 500ms timer fires -> unmount-only cleanup flushes immediately
    await act(async () => {
      renderer.unmount();
    });
    expect(mockSaveStoredProgress).toHaveBeenCalledTimes(1);
    expect(mockSaveStoredProgress.mock.calls[0][0].streak).toBe(7);
  });

  test('serializes overlapping saveStoredProgress calls in strict order via write queue', async () => {
    const order = [];
    const resolvers = [];
    mockSaveStoredProgress.mockImplementation((snap) => new Promise((resolve) => {
      order.push(`start:${snap.streak}`);
      resolvers.push(() => {
        order.push(`end:${snap.streak}`);
        resolve();
      });
    }));

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Clear initial debounce and explicitly fire two overlapping flushes
    await act(async () => {
      api.updateProgress({ streak: 1 });
    });
    const p1 = api.flushProgressNow();

    await act(async () => {
      api.updateProgress({ streak: 2 });
    });
    const p2 = api.flushProgressNow();

    // Flush microtasks so p1 starts
    await Promise.resolve();
    expect(order).toEqual(['start:1']);
    // Second write must NOT start until the first write finishes
    expect(resolvers).toHaveLength(1);

    resolvers[0]();
    await p1;
    await Promise.resolve();
    expect(order).toEqual(['start:1', 'end:1', 'start:2']);

    resolvers[1]();
    await p2;
    expect(order).toEqual(['start:1', 'end:1', 'start:2', 'end:2']);

    await act(async () => {
      renderer.unmount();
    });
  });

  test('setPremiumUnlocked(true) sets premiumUnlocked, storyCampaign.fullUnlock, and clears lock timers', async () => {
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    await act(async () => {
      await Promise.resolve();
    });

    const futureIso = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
    await act(async () => {
      api.updateProgress((prev) => ({
        nextUnlockAt: futureIso,
        storyCampaign: {
          ...prev.storyCampaign,
          nextStoryUnlockAt: futureIso,
          fullUnlock: false,
        },
      }));
    });
    expect(api.progress.storyCampaign.nextStoryUnlockAt).toBe(futureIso);

    await act(async () => {
      api.setPremiumUnlocked(true);
    });
    expect(api.progress.premiumUnlocked).toBe(true);
    expect(api.progress.nextUnlockAt).toBeNull();
    expect(api.progress.storyCampaign.fullUnlock).toBe(true);
    expect(api.progress.storyCampaign.nextStoryUnlockAt).toBeNull();

    await act(async () => {
      renderer.unmount();
    });
  });

  test('hydrates cleanly to blank progress if stored data throws during migration', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockLoadStoredProgress.mockRejectedValueOnce(new Error('Storage corrupt'));

    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(api.hydrationComplete).toBe(true);
    expect(api.progress.storyCampaign.activeCaseNumber).toBe('001A');
    warnSpy.mockRestore();

    await act(async () => {
      renderer.unmount();
    });
  });
});
