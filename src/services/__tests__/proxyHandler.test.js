/**
 * The proxy IS the egress to Gemini. It deploys separately, so it was verified
 * only by grepping its source for four constant declarations: nothing exercised
 * the request it actually builds, and every behaviour that matters (what it
 * strips, what it normalizes, what it refuses) was unguarded.
 *
 * The handler is a standard web-platform function, so it can simply be called
 * with a Request.
 */

const ORIGINAL_ENV = { ...process.env };

const { GEMINI_MODEL, GEMINI_MAX_OUTPUT_TOKENS } = require('../../constants/gemini');

let handler;

const post = (body, headers = {}) => new Request('https://proxy.test/api/gemini', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

const geminiOk = (text = '{"ok":true}') => ({
  ok: true,
  status: 200,
  json: async () => ({
    candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }],
    usageMetadata: { totalTokenCount: 10 },
  }),
  text: async () => text,
});

const upstream = () => {
  const call = global.fetch.mock.calls[global.fetch.mock.calls.length - 1];
  return { url: call[0], init: call[1], body: JSON.parse(call[1].body || '{}') };
};

describe('the Gemini proxy', () => {
  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV, GEMINI_API_KEY: 'test-key' };
    delete process.env.APP_TOKEN;
    delete process.env.REQUIRE_APP_TOKEN;
    global.fetch = jest.fn(async () => geminiOk());
    // eslint-disable-next-line global-require
    handler = require('../../../proxy/api/gemini').default;
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  describe('what it refuses', () => {
    test('a GET', async () => {
      const res = await handler(new Request('https://proxy.test/api/gemini', { method: 'GET' }));
      expect(res.status).toBe(405);
    });

    test('a request with no messages', async () => {
      const res = await handler(post({ model: GEMINI_MODEL }));
      expect(res.status).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('a wrong app token, when one is configured', async () => {
      process.env.APP_TOKEN = 'secret';
      handler = require('../../../proxy/api/gemini').default;
      const res = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }, { 'X-App-Token': 'wrong' }));
      expect(res.status).toBe(401);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('running open in production, rather than serving unauthenticated', async () => {
      process.env.REQUIRE_APP_TOKEN = 'true';
      handler = require('../../../proxy/api/gemini').default;
      const res = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }));
      expect(res.status).toBe(500);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('a browser origin that is not on the allowlist', async () => {
      // The wildcard only ever served browsers, and the app is native: it meant
      // any web page could spend the Gemini quota from a user's machine.
      const res = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }, { Origin: 'https://evil.test' }));
      expect(res.headers.get('access-control-allow-origin')).toBeNull();

      process.env.ALLOWED_ORIGINS = 'https://ok.test';
      handler = require('../../../proxy/api/gemini').default;
      const allowed = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }, { Origin: 'https://ok.test' }));
      expect(allowed.headers.get('access-control-allow-origin')).toBe('https://ok.test');
      delete process.env.ALLOWED_ORIGINS;
    });

    test('a cache name that is not a cachedContents resource', async () => {
      const res = await handler(post({ operation: 'deleteCache', name: '../../models/gemini-3.8-flash' }));
      expect(res.status).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe('the request it builds', () => {
    const send = (extra = {}) => handler(post({
      messages: [{ role: 'user', content: 'hi' }],
      stream: false,
      ...extra,
    }));

    test('goes to the stable surface, with the default model when none is named', async () => {
      await send();
      expect(upstream().url).toContain(`/v1beta/models/${GEMINI_MODEL}:generateContent`);
      expect(upstream().url).not.toContain('v1alpha');
    });

    test('carries the API key in a header, never in the URL', async () => {
      // As a query parameter it landed in every proxy and CDN access log, and in
      // any fetch error message that echoed the request URL.
      await send();
      expect(upstream().url).not.toContain('key=');
      expect(upstream().init.headers['x-goog-api-key']).toBe('test-key');
    });

    test('drops every deprecated sampling parameter', async () => {
      await send({ temperature: 0.4, topP: 0.9, topK: 40, candidateCount: 2, thinkingBudget: 512 });
      const { generationConfig } = upstream().body;
      ['temperature', 'topP', 'topK', 'candidateCount', 'thinkingBudget'].forEach((k) => {
        expect(`${k}: ${generationConfig[k]}`).toBe(`${k}: undefined`);
      });
    });

    test("preserves 'minimal', which Gemini 4 Helium supports natively", async () => {
      await send({ thinkingLevel: 'minimal' });
      expect(upstream().body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'minimal' });
    });

    test('routes generateImage to Nano Banana 3 with reference images and aspect ratio', async () => {
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }],
            },
            finishReason: 'STOP',
          }],
        }),
        text: async () => '',
      }));
      const res = await handler(post({
        operation: 'generateImage',
        prompt: 'Ray Coyle in rain-slicked Marden',
        aspectRatio: '16:9',
        referenceImages: [{ mimeType: 'image/jpeg', data: 'UkVG' }],
      }));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.base64).toBe('QUJD');
      // Canonical base64 only: duplicate `data` field must be omitted to avoid 2x mobile memory bloat.
      expect(json.data).toBeUndefined();
      expect(upstream().url).toContain('/v1beta/models/gemini-nano-banana-3:generateContent');
      expect(upstream().body.generationConfig.responseModalities).toEqual(['IMAGE']);
      expect(upstream().body.generationConfig.imageConfig.aspectRatio).toBe('16:9');
    });

    test('clamps maxOutputTokens to the model ceiling, and omits it when unset', async () => {
      await send({ maxTokens: 999999 });
      expect(upstream().body.generationConfig.maxOutputTokens).toBe(GEMINI_MAX_OUTPUT_TOKENS);

      global.fetch = jest.fn(async () => geminiOk());
      await send();
      expect(upstream().body.generationConfig.maxOutputTokens).toBeUndefined();
    });

    test('passes a structured-output schema through with a JSON mime type', async () => {
      const responseSchema = { type: 'object', properties: { a: { type: 'string' } } };
      await send({ responseSchema });
      expect(upstream().body.generationConfig.responseMimeType).toBe('application/json');
      expect(upstream().body.generationConfig.responseSchema).toEqual(responseSchema);
    });
  });

  describe('what it returns', () => {
    test('the whole answer, joined across parts, not just the first', async () => {
      // A thinking model can split the answer over several parts and put a
      // thought part first; reading parts[0] yields a fragment or nothing.
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: { parts: [{ text: 'thinking...', thought: true }, { text: '{"a":' }, { text: '1}' }] },
            finishReason: 'STOP',
          }],
          usageMetadata: { totalTokenCount: 10 },
        }),
        text: async () => '',
      }));
      const res = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }));
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.content).toBe('{"a":1}');
    });

    test('a blocked or empty candidate as an error, not as empty success', async () => {
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] }),
        text: async () => '',
      }));
      const res = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }));
      const json = await res.json();
      expect(json.success).not.toBe(true);
      expect(JSON.stringify(json)).toMatch(/SAFETY|blocked|empty/i);
    });

    test('504 on upstream timeout and omits raw error.message in production', async () => {
      const abortErr = new Error('internal upstream socket secret');
      abortErr.name = 'AbortError';
      global.fetch = jest.fn(async () => { throw abortErr; });

      const res = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }));
      expect(res.status).toBe(504);
      const json = await res.json();
      expect(json.error).toMatch(/timed out/i);
      expect(json.details).toBeUndefined();
    });

    test('sets Retry-After header on upstream 429 responses', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 429,
        headers: new Headers({ 'Retry-After': '37' }),
        text: async () => 'quota exceeded',
      }));
      const res = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }));
      expect(res.status).toBe(429);
      expect(res.headers.get('retry-after')).toBe('37');
      const json = await res.json();
      expect(json.retryAfter).toBe(37);
    });
  });

  describe('security, validation, CORS & rate limiting', () => {
    test('handles OPTIONS CORS preflight cleanly for allowed vs disallowed origins', async () => {
      process.env.ALLOWED_ORIGINS = 'https://allowed.test';
      const optAllowed = await handler(new Request('https://proxy.test/api/gemini', {
        method: 'OPTIONS',
        headers: { Origin: 'https://allowed.test' },
      }));
      expect(optAllowed.status).toBe(204);
      expect(optAllowed.headers.get('access-control-allow-origin')).toBe('https://allowed.test');

      const optDenied = await handler(new Request('https://proxy.test/api/gemini', {
        method: 'OPTIONS',
        headers: { Origin: 'https://blocked.test' },
      }));
      expect(optDenied.status).toBe(204);
      expect(optDenied.headers.get('access-control-allow-origin')).toBeNull();
      delete process.env.ALLOWED_ORIGINS;
    });

    test('returns 400 on malformed JSON and non-object JSON bodies', async () => {
      const badJson = await handler(new Request('https://proxy.test/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-valid-json',
      }));
      expect(badJson.status).toBe(400);

      const arrayBody = await handler(new Request('https://proxy.test/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(['not', 'an', 'object']),
      }));
      expect(arrayBody.status).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('enforces strict model allowlist across text, generateImage, and createCache (blocks path injection)', async () => {
      const badTextModels = ['gemini-2.5-pro', 'veo-2', '../other/endpoint', 'gemini-helium?key=leak'];
      for (const model of badTextModels) {
        const res = await handler(post({
          model,
          messages: [{ role: 'user', content: 'hi' }],
          stream: false,
        }));
        expect(res.status).toBe(400);
      }

      const badImg = await handler(post({
        operation: 'generateImage',
        model: '../../models/imagen-3',
        prompt: 'rainy street',
      }));
      expect(badImg.status).toBe(400);

      const badCache = await handler(post({
        operation: 'createCache',
        model: '../evil',
        systemInstruction: 'sys',
        content: 'body',
      }));
      expect(badCache.status).toBe(400);

      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('rejects explicit createCache on Gemini 4 Helium with 400 (implicit caching only)', async () => {
      const res = await handler(post({
        operation: 'createCache',
        model: GEMINI_MODEL,
        systemInstruction: 'sys',
        content: 'body',
      }));
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toMatch(/implicit prefix caching/i);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('enforces payload bounds on messages and referenceImages', async () => {
      const tooManyMsgs = Array.from({ length: 51 }, () => ({ role: 'user', content: 'x' }));
      const resMsgs = await handler(post({ messages: tooManyMsgs, stream: false }));
      expect(resMsgs.status).toBe(400);

      const badMsgContent = await handler(post({ messages: [{ role: 'user', content: 123 }], stream: false }));
      expect(badMsgContent.status).toBe(400);

      const tooManyRefs = Array.from({ length: 7 }, () => ({ mimeType: 'image/jpeg', data: 'QUJD' }));
      const resRefs = await handler(post({
        operation: 'generateImage',
        prompt: 'street',
        referenceImages: tooManyRefs,
      }));
      expect(resRefs.status).toBe(400);

      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('accepts matching APP_TOKEN and rejects mismatched tokens with constant-time check', async () => {
      process.env.APP_TOKEN = 'super-secret-token-123';
      const okRes = await handler(post(
        { messages: [{ role: 'user', content: 'hi' }], stream: false },
        { 'X-App-Token': 'super-secret-token-123' },
      ));
      expect(okRes.status).toBe(200);

      const shortRes = await handler(post(
        { messages: [{ role: 'user', content: 'hi' }], stream: false },
        { 'X-App-Token': 'short' },
      ));
      expect(shortRes.status).toBe(401);

      const sameLenWrong = await handler(post(
        { messages: [{ role: 'user', content: 'hi' }], stream: false },
        { 'X-App-Token': 'super-secret-token-124' },
      ));
      expect(sameLenWrong.status).toBe(401);
    });

    test('enforces per-IP general rate limit (45/min) and tighter image limit (12/min) with Retry-After header', async () => {
      const ipHeaders = { 'x-forwarded-for': '203.0.113.10' };
      for (let i = 0; i < 45; i++) {
        const r = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }, ipHeaders));
        expect(r.status).toBe(200);
      }
      const blocked = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }, ipHeaders));
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
      const blockedJson = await blocked.json();
      expect(blockedJson.retryAfter).toBeGreaterThanOrEqual(1);

      // Tighter generateImage rate limit on a distinct IP
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }] }, finishReason: 'STOP' }],
        }),
        text: async () => '',
      }));
      const imgIpHeaders = { 'x-forwarded-for': '203.0.113.11' };
      for (let i = 0; i < 12; i++) {
        const r = await handler(post({ operation: 'generateImage', prompt: 'noir alley' }, imgIpHeaders));
        expect(r.status).toBe(200);
      }
      const imgBlocked = await handler(post({ operation: 'generateImage', prompt: 'noir alley' }, imgIpHeaders));
      expect(imgBlocked.status).toBe(429);
      expect(Number(imgBlocked.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    });
  });

  describe('generateImage validation, safety, and error paths', () => {
    test('returns 400 when prompt is missing or blank', async () => {
      const res = await handler(post({ operation: 'generateImage', prompt: '   ' }));
      expect(res.status).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('marks IMAGE_SAFETY and IMAGE_PROHIBITED_CONTENT candidates as permanent 502 errors', async () => {
      for (const reason of ['IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT']) {
        global.fetch = jest.fn(async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [] }, finishReason: reason }],
          }),
          text: async () => '',
        }));
        const res = await handler(post({ operation: 'generateImage', prompt: 'rainy pier' }));
        expect(res.status).toBe(502);
        const json = await res.json();
        expect(json.permanent).toBe(true);
        expect(json.finishReason).toBe(reason);
      }
    });

    test('maps upstream generateImage 429 with Retry-After and AbortError to 504', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 429,
        headers: new Headers({ 'Retry-After': '22' }),
        text: async () => 'rate limited',
      }));
      const rateRes = await handler(post({ operation: 'generateImage', prompt: 'foggy bridge' }));
      expect(rateRes.status).toBe(429);
      expect(rateRes.headers.get('retry-after')).toBe('22');

      const timeoutErr = new Error('aborted');
      timeoutErr.name = 'AbortError';
      global.fetch = jest.fn(async () => { throw timeoutErr; });
      const timeoutRes = await handler(post({ operation: 'generateImage', prompt: 'foggy bridge' }));
      expect(timeoutRes.status).toBe(504);
      const timeoutJson = await timeoutRes.json();
      expect(timeoutJson.details).toBeUndefined();
    });
  });

  describe('SSE streaming (stream: true)', () => {
    const readSSEEvents = async (response) => {
      const text = await response.text();
      return text
        .split('\n\n')
        .map((frame) => frame.trim())
        .filter((frame) => frame.startsWith('data: '))
        .map((frame) => JSON.parse(frame.slice(6)));
    };

    test('streams heartbeat followed by final response frame with usage and thoughtSignature', async () => {
      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {
              parts: [
                { text: 'internal reasoning', thought: true, thoughtSignature: 'sig-abc' },
                { text: '{"scene":"Marden"}' },
              ],
            },
            finishReason: 'STOP',
          }],
          usageMetadata: {
            promptTokenCount: 5000,
            cachedContentTokenCount: 4200,
            candidatesTokenCount: 300,
            thoughtsTokenCount: 120,
            totalTokenCount: 5420,
          },
        }),
        text: async () => '',
      }));

      const res = await handler(post({ messages: [{ role: 'user', content: 'write' }], stream: true }));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/event-stream');

      const events = await readSSEEvents(res);
      expect(events[0]).toMatchObject({ type: 'heartbeat', seq: 1 });
      const finalEvent = events.find((e) => e.type === 'response');
      expect(finalEvent).toBeTruthy();
      expect(finalEvent.success).toBe(true);
      expect(finalEvent.content).toBe('{"scene":"Marden"}');
      expect(finalEvent.thoughtSignature).toBe('sig-abc');
      expect(finalEvent.usage.cachedTokens).toBe(4200);
    });

    test('streams SSE error event on upstream HTTP failure and on blocked candidate', async () => {
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 429,
        headers: new Headers({ 'Retry-After': '19' }),
        text: async () => 'upstream rate limit secret',
      }));
      const errRes = await handler(post({ messages: [{ role: 'user', content: 'write' }], stream: true }));
      const errEvents = await readSSEEvents(errRes);
      const errFrame = errEvents.find((e) => e.type === 'error');
      expect(errFrame).toMatchObject({ type: 'error', geminiStatus: 429, retryAfter: 19 });
      expect(errFrame.details).toBeUndefined();

      global.fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [] }, finishReason: 'RECITATION' }] }),
        text: async () => '',
      }));
      const blockedRes = await handler(post({ messages: [{ role: 'user', content: 'write' }], stream: true }));
      const blockedEvents = await readSSEEvents(blockedRes);
      expect(blockedEvents.find((e) => e.type === 'error')).toMatchObject({
        type: 'error',
        finishReason: 'RECITATION',
        permanent: true,
      });
    });

    test('streams SSE timeout error on upstream AbortError and guards writes when client disconnects', async () => {
      const abortErr = new Error('timed out');
      abortErr.name = 'AbortError';
      global.fetch = jest.fn(async () => { throw abortErr; });
      const timeoutRes = await handler(post({ messages: [{ role: 'user', content: 'write' }], stream: true }));
      const events = await readSSEEvents(timeoutRes);
      expect(events.find((e) => e.type === 'error')).toMatchObject({ type: 'error', isTimeout: true });

      // Simulate client disconnect while upstream fetch is pending
      let resolveFetch;
      let fetchStarted;
      const fetchStartedPromise = new Promise((r) => { fetchStarted = r; });
      let capturedSignal = null;
      global.fetch = jest.fn((_url, init) => new Promise((resolve) => {
        capturedSignal = init.signal;
        resolveFetch = resolve;
        fetchStarted();
      }));

      const disconnectRes = await handler(post({ messages: [{ role: 'user', content: 'write' }], stream: true }));
      const reader = disconnectRes.body.getReader();
      // Read initial heartbeat and wait until upstream fetch has started
      await reader.read();
      await fetchStartedPromise;
      await reader.cancel();
      // Resolve upstream after disconnect — handler must not throw unhandled errors
      resolveFetch(geminiOk('{"late":true}'));
      await new Promise((r) => setTimeout(r, 25));
      expect(capturedSignal).toBeTruthy();
    });

    test('includes error details only in development mode and covers cache error/timeout & image validation edges', async () => {
      // Non-array referenceImages and non-string systemPrompt return 400
      const badRefsType = await handler(post({
        operation: 'generateImage',
        prompt: 'foggy pier',
        referenceImages: 'not-an-array',
      }));
      expect(badRefsType.status).toBe(400);

      const badSysPrompt = await handler(post({
        messages: [{ role: 'user', content: 'hi' }],
        systemPrompt: 42,
        stream: false,
      }));
      expect(badSysPrompt.status).toBe(400);

      // Upstream 403 -> 503 for text and image
      global.fetch = jest.fn(async () => ({
        ok: false,
        status: 403,
        headers: new Headers(),
        text: async () => 'quota denied',
      }));
      const text403 = await handler(post({ messages: [{ role: 'user', content: 'hi' }], stream: false }));
      expect(text403.status).toBe(503);
      const img403 = await handler(post({ operation: 'generateImage', prompt: 'rainy roof' }));
      expect(img403.status).toBe(503);

      // Development mode includes sanitized error details; cache lifecycle timeout -> 504
      process.env.NODE_ENV = 'development';
      const abortErr = new Error('cache timed out upstream');
      abortErr.name = 'AbortError';
      global.fetch = jest.fn(async () => { throw abortErr; });
      const cacheTimeout = await handler(post({ operation: 'updateCache', name: 'cachedContents/abc123' }));
      expect(cacheTimeout.status).toBe(504);
      const cacheJson = await cacheTimeout.json();
      expect(cacheJson.details).toContain('cache timed out upstream');
    });
  });

  describe('cache lifecycle', () => {
    test('a delete reaches the cachedContents resource with DELETE', async () => {
      global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' }));
      const res = await handler(post({ operation: 'deleteCache', name: 'cachedContents/abc123' }));
      expect(res.status).toBe(200);
      expect(upstream().url).toContain('/v1beta/cachedContents/abc123');
      expect(upstream().init.method).toBe('DELETE');
    });

    test('a cache that is already gone is a successful delete', async () => {
      global.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => 'gone' }));
      const res = await handler(post({ operation: 'deleteCache', name: 'cachedContents/abc123' }));
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);
    });

    test('a TTL extension patches the resource', async () => {
      global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ expireTime: 'later' }), text: async () => '' }));
      await handler(post({ operation: 'updateCache', name: 'cachedContents/abc123', ttl: '7200s' }));
      expect(upstream().init.method).toBe('PATCH');
      expect(upstream().body).toEqual({ ttl: '7200s' });
    });
  });
});
