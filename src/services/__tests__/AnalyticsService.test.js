/**
 * Unit tests for AnalyticsService:
 * - Idempotent init() and pre-init queue bounded at 200
 * - Explicit params take precedence over ambient userProperties/platform
 * - _flushRemote checks response.ok (requeues 5xx/429/network failures, drops 400) with AbortController timeout
 * - AppState background/inactive triggers flush; destroy() cleans up interval & listener
 * - Concurrent _ensureDistinctId() deduplicates AsyncStorage reads/writes
 */

describe('AnalyticsService', () => {
  afterEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function setupMocks({ posthogApiKey = 'phc_test_key', posthogHost = 'https://posthog.test/' } = {}) {
    let appStateListener = null;
    const removeListener = jest.fn();
    const addEventListener = jest.fn((event, cb) => {
      if (event === 'change') appStateListener = cb;
      return { remove: removeListener };
    });

    const storage = {};
    const getItem = jest.fn(async (k) => (k in storage ? storage[k] : null));
    const setItem = jest.fn(async (k, v) => { storage[k] = v; });

    jest.doMock('react-native', () => ({
      Platform: { OS: 'ios' },
      AppState: { addEventListener },
    }), { virtual: true });
    jest.doMock('expo-device', () => ({
      modelName: 'TestPhone',
      osVersion: '18.0',
      manufacturer: 'TestCo',
    }), { virtual: true });
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: { expoConfig: { extra: { posthogApiKey, posthogHost } } },
    }), { virtual: true });
    jest.doMock('@react-native-async-storage/async-storage', () => ({
      __esModule: true,
      default: { getItem, setItem },
    }), { virtual: true });

    const { AnalyticsService } = require('../AnalyticsService');
    return {
      AnalyticsService,
      storage,
      getItem,
      setItem,
      addEventListener,
      removeListener,
      triggerAppState: (state) => appStateListener?.(state),
    };
  }

  test('init() is idempotent, caps pre-init queue at 200, and lets explicit params override userProperties', async () => {
    const fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
    global.fetch = fetchMock;
    const { AnalyticsService, addEventListener } = setupMocks();
    const svc = new AnalyticsService();

    // Queue 250 events before init -> must cap at 200 (keeping newest)
    for (let i = 0; i < 250; i += 1) {
      svc.logEvent(`ev_${i}`, { index: i });
    }
    expect(svc.queue).toHaveLength(200);
    expect(svc.queue[0].eventName).toBe('ev_50');

    svc.setUserProperties({ mode: 'ambient', platform: 'override_me', deviceModel: 'Old' });
    svc.init();
    svc.init(); // idempotent second call
    expect(addEventListener).toHaveBeenCalledTimes(1);

    // Wait for triggered batch flushes to settle
    await new Promise((r) => setImmediate(r));
    svc.buffer = [];

    svc.logEvent('custom_event', { mode: 'explicit_story', platform: 'custom_platform' });
    expect(svc.buffer).toHaveLength(1);
    expect(svc.buffer[0].properties.mode).toBe('explicit_story');
    expect(svc.buffer[0].properties.platform).toBe('custom_platform');
    expect(svc.buffer[0].properties.deviceModel).toBe('TestPhone');

    svc.destroy();
  });

  test('_flushRemote requeues on 5xx / 429 / network error, drops permanent 400, and sends AbortSignal', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const { AnalyticsService } = setupMocks();
    const svc = new AnalyticsService();
    svc.init();

    // 503 server failure -> requeued
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
    svc.logEvent('ev_503', {});
    await svc._flushRemote();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].signal).toBeDefined();
    expect(svc.buffer).toHaveLength(1);

    // 429 rate limit -> requeued
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429 });
    await svc._flushRemote();
    expect(svc.buffer).toHaveLength(1);

    // Network rejection -> requeued
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    await svc._flushRemote();
    expect(svc.buffer).toHaveLength(1);

    // 200 OK -> cleared
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
    await svc._flushRemote();
    expect(svc.buffer).toHaveLength(0);

    // Permanent 400 -> not retried forever
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400 });
    svc.logEvent('ev_bad', {});
    await svc._flushRemote();
    expect(svc.buffer).toHaveLength(0);

    svc.destroy();
  });

  test('flushes on AppState background and cleans up interval & subscription on destroy()', async () => {
    const fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
    global.fetch = fetchMock;
    const { AnalyticsService, removeListener, triggerAppState } = setupMocks();
    const svc = new AnalyticsService();
    svc.init();

    svc.logEvent('before_bg', { a: 1 });
    expect(svc.buffer).toHaveLength(1);

    triggerAppState('background');
    await new Promise((r) => setImmediate(r));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(svc.buffer).toHaveLength(0);

    svc.destroy();
    expect(svc.flushTimer).toBeNull();
    expect(svc.initialized).toBe(false);
    expect(removeListener).toHaveBeenCalledTimes(1);
  });

  test('deduplicates concurrent _ensureDistinctId() calls so only one ID is created and persisted', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, status: 200 }));
    const { AnalyticsService, getItem, setItem } = setupMocks();
    const svc = new AnalyticsService();

    const [id1, id2, id3] = await Promise.all([
      svc._ensureDistinctId(),
      svc._ensureDistinctId(),
      svc._ensureDistinctId(),
    ]);

    expect(id1).toBeTruthy();
    expect(id2).toBe(id1);
    expect(id3).toBe(id1);
    expect(getItem).toHaveBeenCalledTimes(1);
    expect(setItem).toHaveBeenCalledTimes(1);
  });
});
