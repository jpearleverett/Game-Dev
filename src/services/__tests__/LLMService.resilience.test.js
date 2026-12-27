/**
 * Resilience & security regression tests for LLMService:
 *  - No plaintext apiKey / appToken persisted to AsyncStorage
 *  - Lazy Constants.expoConfig + Constants.manifest.extra fallback
 *  - Concurrent init() deduplication
 *  - Event-driven _processQueue draining (no 100ms busy-poll)
 *  - _callViaProxy does NOT fall through to Method 2/3 on timeout / AbortError
 *  - _callViaProxy keeps timeout armed across response.text()
 *  - _geminiGenerateImage: IMAGE_SAFETY / IMAGE_PROHIBITED_CONTENT permanent refusal,
 *    direct-mode safetySettings (BLOCK_ONLY_HIGH), and 429 Retry-After backoff
 */

const mockAsyncStore = new Map();
const mockGetItem = jest.fn(async (k) => (mockAsyncStore.has(k) ? mockAsyncStore.get(k) : null));
const mockSetItem = jest.fn(async (k, v) => { mockAsyncStore.set(k, String(v)); });
const mockRemoveItem = jest.fn(async (k) => { mockAsyncStore.delete(k); });

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: (...args) => mockGetItem(...args),
  setItem: (...args) => mockSetItem(...args),
  removeItem: (...args) => mockRemoveItem(...args),
}));

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => () => {}),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));

let mockConstants = { expoConfig: { extra: { geminiProxyUrl: 'https://proxy.test/api/gemini', appToken: 'env-token' } } };
jest.mock('expo-constants', () => ({
  get expoConfig() { return mockConstants.expoConfig; },
  get manifest() { return mockConstants.manifest; },
  get manifest2() { return mockConstants.manifest2; },
}));

jest.mock('react-native-sse', () => jest.fn(() => ({
  addEventListener: jest.fn(),
  close: jest.fn(),
})));

describe('LLMService security, concurrency & resilience', () => {
  beforeEach(() => {
    jest.resetModules();
    mockAsyncStore.clear();
    mockGetItem.mockReset().mockImplementation(async (k) => (mockAsyncStore.has(k) ? mockAsyncStore.get(k) : null));
    mockSetItem.mockReset().mockImplementation(async (k, v) => { mockAsyncStore.set(k, String(v)); });
    mockRemoveItem.mockReset().mockImplementation(async (k) => { mockAsyncStore.delete(k); });
    mockConstants = {
      expoConfig: { extra: { geminiProxyUrl: 'https://proxy.test/api/gemini', appToken: 'env-token' } },
    };
    global.fetch = jest.fn();
  });

  test('setConfig strips apiKey and appToken before persisting to AsyncStorage', async () => {
    const { llmService } = require('../LLMService');
    await llmService.init();
    await llmService.setConfig({
      proxyUrl: 'https://proxy.test/api/gemini',
      apiKey: 'AIza-SUPER-SECRET-KEY',
      appToken: 'super-secret-app-token',
    });

    // Secrets stay available in memory for the current session...
    expect(llmService.config.apiKey).toBe('AIza-SUPER-SECRET-KEY');
    expect(llmService.config.appToken).toBe('super-secret-app-token');

    // ...but are NEVER written in plaintext to AsyncStorage!
    const persistedRaw = mockAsyncStore.get('dead_letters_llm_config');
    expect(persistedRaw).toBeTruthy();
    const persisted = JSON.parse(persistedRaw);
    expect(persisted.apiKey).toBeUndefined();
    expect(persisted.appToken).toBeUndefined();
    expect(persistedRaw).not.toContain('AIza-SUPER-SECRET-KEY');
    expect(persistedRaw).not.toContain('super-secret-app-token');
  });

  test('reads Constants lazily and falls back to Constants.manifest.extra when expoConfig is absent', async () => {
    mockConstants = {
      expoConfig: null,
      manifest: { extra: { geminiProxyUrl: 'https://manifest.test/api/gemini', appToken: 'manifest-tok' } },
    };
    const { llmService } = require('../LLMService');
    // Constants is not read until first config/configured check
    expect(llmService._envHydrated).toBe(false);
    expect(llmService.isConfigured()).toBe(true);
    expect(llmService.config.proxyUrl).toBe('https://manifest.test/api/gemini');
    expect(llmService.config.appToken).toBe('manifest-tok');
  });

  test('deduplicates concurrent init() calls with a single in-flight promise', async () => {
    let resolveRead;
    mockGetItem.mockImplementation((key) => {
      if (key === 'dead_letters_llm_config') {
        return new Promise((resolve) => { resolveRead = resolve; });
      }
      return Promise.resolve(null);
    });

    const { llmService } = require('../LLMService');
    const calls = [
      llmService.init(),
      llmService.init(),
      llmService.init(),
      llmService.init(),
    ];

    resolveRead(null);
    await Promise.all(calls);

    const configReads = mockGetItem.mock.calls.filter(([k]) => k === 'dead_letters_llm_config');
    expect(configReads).toHaveLength(1);
    expect(llmService.initialized).toBe(true);
  });

  test('event-driven _processQueue respects maxConcurrentRequests and drains immediately on completion', async () => {
    const { llmService } = require('../LLMService');
    llmService.minRequestInterval = 0;
    llmService.maxConcurrentRequests = 2;

    let active = 0;
    let maxObserved = 0;
    const resolvers = [];
    const makeTask = (id) => () => new Promise((resolve) => {
      active += 1;
      maxObserved = Math.max(maxObserved, active);
      resolvers.push(() => {
        active -= 1;
        resolve(id);
      });
    });

    const p1 = llmService._rateLimitedRequest(makeTask(1));
    const p2 = llmService._rateLimitedRequest(makeTask(2));
    const p3 = llmService._rateLimitedRequest(makeTask(3));

    // Allow microtasks to kick off the first two
    await Promise.resolve();
    expect(maxObserved).toBe(2);
    expect(resolvers).toHaveLength(2);

    // Completing task 1 immediately drains task 3 without waiting for any 100ms poll timer
    resolvers[0]();
    await p1;
    await Promise.resolve();
    expect(resolvers).toHaveLength(3);

    resolvers[1]();
    resolvers[2]();
    expect(await Promise.all([p2, p3])).toEqual([2, 3]);
    llmService.destroy();
  });

  test('_callViaProxy does NOT fall through to Method 2/3 when Method 1 hits a deadline timeout', async () => {
    const { llmService } = require('../LLMService');
    llmService.minRequestInterval = 0;
    await llmService.init();
    await llmService.setConfig({ proxyUrl: 'https://proxy.test/api/gemini', maxRetries: 1 });

    const timeoutErr = new Error('Request timed out');
    timeoutErr.name = 'AbortError';
    timeoutErr.isTimeout = true;
    jest.spyOn(llmService, '_trySSEStreaming').mockRejectedValue(timeoutErr);
    const expoSpy = jest.spyOn(llmService, '_tryExpoFetchStreaming');

    await expect(
      llmService.complete([{ role: 'user', content: 'hi' }], { maxTokens: 10 }),
    ).rejects.toThrow(/timed out/i);

    expect(expoSpy).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('_callViaProxy keeps timeout armed across response.text() so a stalled body aborts cleanly', async () => {
    const { llmService } = require('../LLMService');
    llmService.minRequestInterval = 0;
    await llmService.init();
    await llmService.setConfig({ proxyUrl: 'https://proxy.test/api/gemini', maxRetries: 1, timeout: 40 });

    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      // Never resolves — simulates proxy hanging mid-body
      text: () => new Promise(() => {}),
    }));

    await expect(
      llmService.complete([{ role: 'user', content: 'hi' }], { maxTokens: 10 }),
    ).rejects.toThrow(/timed out/i);
  });

  test('_geminiGenerateImage treats IMAGE_SAFETY and IMAGE_PROHIBITED_CONTENT as permanent, sends safetySettings in direct mode, and honors 429 Retry-After', async () => {
    const { llmService } = require('../LLMService');
    llmService.minRequestInterval = 0;
    await llmService.init();
    await llmService.setConfig({ proxyUrl: null, apiKey: 'dev-key' });

    // 1. Direct mode sends safetySettings (BLOCK_ONLY_HIGH) and refuses IMAGE_SAFETY permanently (1 fetch only, no retry)
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({
        candidates: [{ content: { parts: [] }, finishReason: 'IMAGE_SAFETY' }],
      }),
    }));

    await expect(
      llmService.generateImage({ prompt: 'Rainy street in Marden' }),
    ).rejects.toMatchObject({ isPermanent: true, message: expect.stringMatching(/IMAGE_SAFETY/) });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const directBody = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(directBody.safetySettings).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' }),
    ]));

    // 2. IMAGE_PROHIBITED_CONTENT is also permanent
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({
        candidates: [{ content: { parts: [] }, finishReason: 'IMAGE_PROHIBITED_CONTENT' }],
      }),
    }));
    await expect(
      llmService.generateImage({ prompt: 'Rainy pier' }),
    ).rejects.toMatchObject({ isPermanent: true, message: expect.stringMatching(/IMAGE_PROHIBITED_CONTENT/) });

    // 3. 429 response with Retry-After backs off using retryAfter before retrying and succeeds on attempt 2
    const sleepSpy = jest.spyOn(llmService, '_sleep').mockResolvedValue(undefined);
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          status: 429,
          headers: { get: (h) => (h.toLowerCase() === 'retry-after' ? '7' : null) },
          json: async () => ({ error: { message: 'rate limited' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({
          candidates: [{
            content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }] },
            finishReason: 'STOP',
          }],
        }),
      };
    });

    const img = await llmService.generateImage({ prompt: 'Fog over Fulton Exchange' });
    expect(img.base64).toBe('QUJD');
    expect(sleepSpy).toHaveBeenCalledWith(7000);
    sleepSpy.mockRestore();
  });

  test('on web runtime, _callViaProxy omits unsafe Connection header, skips react-native-sse, and parses JSON & SSE cleanly', async () => {
    const prevWindow = global.window;
    const prevDocument = global.document;
    global.window = {};
    global.document = {};
    try {
      const EventSourceMock = require('react-native-sse');
      EventSourceMock.mockClear();

      const { llmService } = require('../LLMService');
      llmService.minRequestInterval = 0;
      await llmService.init();
      await llmService.setConfig({ proxyUrl: 'https://proxy.test/api/gemini', maxRetries: 2 });

      // 1. Direct JSON response on web
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'application/json' : null) },
        text: async () => JSON.stringify({ success: true, content: '{"ok":true}', finishReason: 'STOP', usage: { totalTokens: 5 } }),
      }));

      const jsonRes = await llmService.complete([{ role: 'user', content: 'hi' }], { maxTokens: 16 });
      expect(jsonRes.content).toBe('{"ok":true}');
      expect(EventSourceMock).not.toHaveBeenCalled();
      expect(global.fetch).toHaveBeenCalledTimes(1);
      const sentHeaders = global.fetch.mock.calls[0][1].headers;
      expect(sentHeaders.Connection).toBeUndefined();
      expect(sentHeaders.connection).toBeUndefined();
      expect(sentHeaders['Content-Type']).toBe('application/json');

      // 2. Streaming SSE response on web via ReadableStream
      const encoder = new TextEncoder();
      const chunks = [
        encoder.encode('data: {"type":"heartbeat","seq":1}\n\n'),
        encoder.encode('data: {"type":"response","success":true,"content":"hello","finishReason":"STOP"}\n\n'),
      ];
      let idx = 0;
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'text/event-stream' : null) },
        body: {
          getReader: () => ({
            read: async () => (idx < chunks.length ? { done: false, value: chunks[idx++] } : { done: true }),
            cancel: async () => {},
          }),
        },
      }));

      const sseRes = await llmService.complete([{ role: 'user', content: 'stream' }], { maxTokens: 16 });
      expect(sseRes.content).toBe('hello');
      expect(EventSourceMock).not.toHaveBeenCalled();
    } finally {
      global.window = prevWindow;
      global.document = prevDocument;
    }
  });

  test('_callViaProxy caps stream idle timeouts to at most 1 retry instead of 4x retry storms', async () => {
    const { llmService } = require('../LLMService');
    llmService.minRequestInterval = 0;
    await llmService.init();
    await llmService.setConfig({ proxyUrl: 'https://proxy.test/api/gemini', maxRetries: 4 });

    const sleepSpy = jest.spyOn(llmService, '_sleep').mockResolvedValue(undefined);
    const timeoutErr = new Error('SSE stream timeout: no data received for 90 seconds');
    timeoutErr.isTimeout = true;
    const sseSpy = jest.spyOn(llmService, '_trySSEStreaming').mockRejectedValue(timeoutErr);

    await expect(
      llmService.complete([{ role: 'user', content: 'hi' }], { maxTokens: 16 }),
    ).rejects.toThrow(/SSE stream timeout/i);

    // Attempt 1 fails (timeoutRetries = 1 -> 1 retry), Attempt 2 fails (timeoutRetries = 2 > 1 -> stops).
    expect(sseSpy).toHaveBeenCalledTimes(2);
    sleepSpy.mockRestore();
  });
});
