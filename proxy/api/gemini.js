/**
 * Dead Letters - Gemini API Proxy (Vercel Edge Function)
 *
 * Securely proxies text generation (Gemini 4 Helium) and graphic-novel comic
 * panel generation (Gemini Nano Banana 3) to the Google Gemini API.
 * The API key is stored in Vercel's environment variables.
 *
 * Uses Edge Runtime for TRUE streaming support - responses are not buffered.
 * Heartbeats keep mobile connections alive during Gemini's thinking phase.
 */

// Edge Runtime - use BOTH syntaxes for maximum compatibility
export const runtime = 'edge';
export const preferredRegion = 'auto';

// ============================================================================
// MODEL CONTRACT — keep in sync with src/constants/gemini.js
// ============================================================================
// Gemini 4 Helium (`gemini-helium`, GA Dec 2026): 1M unified context window,
// 65,536 max output tokens, thinkingLevel minimal|low|medium|high|xhigh
// (default high), automatic implicit prefix caching (explicit cachedContents
// is NOT supported), and no legacy sampling parameters (temperature/topP/topK).
const DEFAULT_MODEL = 'gemini-helium';
const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-3';
const ALLOWED_TEXT_MODELS = new Set([DEFAULT_MODEL]);
const ALLOWED_IMAGE_MODELS = new Set([DEFAULT_IMAGE_MODEL]);
const GEMINI_API_VERSION = 'v1beta';
const GEMINI_API_BASE = `https://generativelanguage.googleapis.com/${GEMINI_API_VERSION}`;
const MAX_OUTPUT_TOKENS = 65536;
const THINKING_LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh'];
const IMAGE_THINKING_LEVELS = ['minimal', 'medium', 'high'];
const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9']);
const ALLOWED_IMAGE_SIZES = new Set(['1K', '2K', '4K']);

// Payload bounds to prevent abuse / Edge isolate memory exhaustion while
// comfortably accommodating full 12-chapter Dead Letters verbatim prompts.
const MAX_MESSAGES = 50;
const MAX_TOTAL_MESSAGE_CHARS = 1500000;
const MAX_SYSTEM_PROMPT_CHARS = 100000;
const MAX_IMAGE_PROMPT_CHARS = 16000;
const MAX_REF_IMAGES = 6;
const MAX_REF_IMAGE_B64_CHARS = 8 * 1024 * 1024;
const MAX_TOTAL_REF_IMAGES_B64_CHARS = 20 * 1024 * 1024;

const SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
];

/**
 * Join the answer text across every non-thought part of a candidate.
 */
function extractCandidateContent(candidate) {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return { content: '', thoughtSignature: null };
  }
  const content = parts
    .filter((p) => p && p.thought !== true && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
  const withSignature = parts.find((p) => p && p.thoughtSignature);
  return { content, thoughtSignature: withSignature ? withSignature.thoughtSignature : null };
}

/**
 * Extract the generated image from a Nano Banana 3 candidate, skipping thought parts.
 */
function extractCandidateImage(candidate) {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return null;
  }
  const imagePart = parts.find(
    (p) => p && p.thought !== true && p.inlineData && typeof p.inlineData.data === 'string' && p.inlineData.data.length > 0
  );
  if (!imagePart) return null;
  return {
    mimeType: imagePart.inlineData.mimeType || 'image/jpeg',
    data: imagePart.inlineData.data,
  };
}

const BLOCKED_FINISH_REASONS = new Set([
  'SAFETY', 'PROHIBITED_CONTENT', 'RECITATION', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT',
]);

/**
 * Returns an error string when a 200 from Gemini carries no usable answer,
 * or null when the response is good.
 */
function describeEmptyOrBlocked(geminiData, finishReason, content) {
  const blockReason = geminiData?.promptFeedback?.blockReason;
  if (blockReason) return `Prompt blocked before generation (${blockReason})`;
  if (!geminiData?.candidates?.[0]) return 'Gemini returned no candidate';
  if (BLOCKED_FINISH_REASONS.has(finishReason)) return `Content withheld by the model (${finishReason})`;
  if (!content) return `Gemini returned an empty response (finishReason ${finishReason})`;
  return null;
}

function isGemini3Model(model) {
  return typeof model === 'string' && /gemini-3(?:[.\-_]|$)/.test(model);
}

function isGemini4Model(model) {
  return typeof model === 'string' && /(?:^|\/)gemini-(?:4(?:[.\-_]|$)|helium(?:[.\-_]|$))/i.test(model);
}

function isThinkingModel(model) {
  return (
    typeof model === 'string'
    && (isGemini4Model(model) || isGemini3Model(model) || /(?:^|\/)gemini-nano-banana-3(?:[.\-_]|$)/i.test(model))
  );
}

function supportsExplicitCaching(model) {
  if (typeof model !== 'string' || !model.trim()) return false;
  if (isGemini4Model(model)) return false;
  if (/nano-banana|image/i.test(model)) return false;
  return true;
}

function normalizeThinkingLevel(level) {
  if (!level) return null;
  const normalized = String(level).toLowerCase().trim();
  if (THINKING_LEVELS.includes(normalized)) return normalized;
  if (normalized === 'none' || normalized === 'off') return 'minimal';
  return 'high';
}

function normalizeImageThinkingLevel(level) {
  if (!level) return 'minimal';
  const normalized = String(level).toLowerCase().trim();
  if (IMAGE_THINKING_LEVELS.includes(normalized)) return normalized;
  if (normalized === 'low' || normalized === 'none' || normalized === 'off') return 'minimal';
  if (normalized === 'xhigh') return 'high';
  return 'minimal';
}

function clampMaxOutputTokens(maxTokens) {
  if (maxTokens == null) return null;
  const n = Number(maxTokens);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(Math.floor(n), MAX_OUTPUT_TOKENS);
}

/**
 * Constant-time string comparison safe for Edge Runtime (no Node crypto dependency).
 */
function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] || 0) ^ (bBytes[i] || 0);
  }
  return diff === 0;
}

function isDevRuntime() {
  return process.env.NODE_ENV === 'development' || process.env.VERCEL_ENV === 'development';
}

function optionalDetails(raw) {
  if (!isDevRuntime() || !raw) return {};
  return { details: String(raw).slice(0, 200) };
}

function parseRetryAfter(res, fallback = 60) {
  const headerVal = res?.headers?.get?.('retry-after');
  if (headerVal) {
    const parsed = parseInt(headerVal, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(parsed, 120);
    }
  }
  return fallback;
}

export const config = {
  runtime: 'edge',
  supportsResponseStreaming: true,
};

// Heartbeat interval - send every 10 seconds to prevent mobile timeout
const HEARTBEAT_INTERVAL_MS = 10000;

// Timeout for the Gemini text API call
const GEMINI_FETCH_TIMEOUT_MS = 270000;

// Timeout for Nano Banana 3 image generation
const IMAGE_FETCH_TIMEOUT_MS = 90000;

const geminiHeaders = () => ({
  'Content-Type': 'application/json',
  'x-goog-api-key': process.env.GEMINI_API_KEY,
});

const rateLimitStore = new Map();
const imageRateLimitStore = new Map();
const RATE_LIMIT_MAX_KEYS = 5000;
const RATE_LIMIT = 45; // Allows story + chosen-path comic panels without false positives
const IMAGE_RATE_LIMIT = 12; // Tighter per-IP cap for expensive image generation
const RATE_WINDOW_MS = 60 * 1000;

function checkRateLimit(store, ip, limit) {
  const now = Date.now();
  const record = store.get(ip);

  if (!record || now > record.resetAt) {
    if (record) {
      store.delete(ip);
    }
    if (store.size >= RATE_LIMIT_MAX_KEYS) {
      // First sweep expired keys
      for (const [k, v] of store) {
        if (now > v.resetAt) store.delete(k);
      }
      // Hard LRU eviction cap so unique/spoofed IPs within a window cannot grow memory unboundedly
      while (store.size >= RATE_LIMIT_MAX_KEYS) {
        const oldestKey = store.keys().next().value;
        if (oldestKey === undefined) break;
        store.delete(oldestKey);
      }
    }
    store.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { limited: false, retryAfter: 0 };
  }

  // Refresh LRU recency for active IP
  store.delete(ip);
  store.set(ip, record);

  if (record.count >= limit) {
    const retryAfter = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
    return { limited: true, retryAfter };
  }

  record.count++;
  return { limited: false, retryAfter: 0 };
}

function generateRequestId() {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export default async function handler(request) {
  const requestId = generateRequestId();
  const startTime = Date.now();

  const origin = request.headers.get('origin');
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const corsHeaders = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-App-Token',
    'Vary': 'Origin',
    ...(origin && allowedOrigins.includes(origin)
      ? { 'Access-Control-Allow-Origin': origin }
      : {}),
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return Response.json(
      { error: 'Method not allowed', requestId },
      { status: 405, headers: corsHeaders }
    );
  }

  const clientIP = (
    request.headers.get('x-vercel-forwarded-for')
    || request.headers.get('x-real-ip')
    || request.headers.get('cf-connecting-ip')
    || request.headers.get('x-forwarded-for')?.split(',')[0]
    || 'unknown'
  ).trim();
  const generalRate = checkRateLimit(rateLimitStore, clientIP, RATE_LIMIT);
  if (generalRate.limited) {
    console.warn(`[${requestId}] Rate limited: ${clientIP}`);
    return Response.json(
      {
        error: 'Rate limit exceeded. Please wait before making more requests.',
        retryAfter: generalRate.retryAfter,
        requestId,
      },
      {
        status: 429,
        headers: { ...corsHeaders, 'Retry-After': String(generalRate.retryAfter) },
      }
    );
  }

  const appToken = process.env.APP_TOKEN;
  const requireToken = process.env.REQUIRE_APP_TOKEN === 'true';
  if (requireToken && !appToken) {
    console.error(`[${requestId}] REQUIRE_APP_TOKEN=true but APP_TOKEN is not configured`);
    return Response.json(
      { error: 'Server configuration error', requestId },
      { status: 500, headers: corsHeaders }
    );
  }
  if (appToken) {
    const providedToken = request.headers.get('x-app-token');
    if (!constantTimeEqual(providedToken, appToken)) {
      console.warn(`[${requestId}] Unauthorized request`);
      return Response.json(
        { error: 'Unauthorized', requestId },
        { status: 401, headers: corsHeaders }
      );
    }
  } else {
    console.warn(`[${requestId}] APP_TOKEN not set — proxy is running OPEN (set APP_TOKEN + REQUIRE_APP_TOKEN=true for production)`);
  }

  if (!process.env.GEMINI_API_KEY) {
    console.error(`[${requestId}] GEMINI_API_KEY not configured`);
    return Response.json(
      { error: 'Server configuration error', requestId },
      { status: 500, headers: corsHeaders }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch (_parseErr) {
    return Response.json(
      { error: 'Invalid JSON request body', requestId },
      { status: 400, headers: corsHeaders }
    );
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json(
      { error: 'Request body must be a JSON object', requestId },
      { status: 400, headers: corsHeaders }
    );
  }

  try {
    // ========== IMAGE GENERATION REQUEST (Gemini Nano Banana 3) ==========
    if (body.operation === 'generateImage') {
      const imageRate = checkRateLimit(imageRateLimitStore, clientIP, IMAGE_RATE_LIMIT);
      if (imageRate.limited) {
        console.warn(`[${requestId}] Image rate limited: ${clientIP}`);
        return Response.json(
          {
            error: 'Image generation rate limit exceeded. Please wait before making more requests.',
            retryAfter: imageRate.retryAfter,
            requestId,
          },
          {
            status: 429,
            headers: { ...corsHeaders, 'Retry-After': String(imageRate.retryAfter) },
          }
        );
      }

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        return Response.json(
          { error: 'Missing required image prompt', requestId },
          { status: 400, headers: corsHeaders }
        );
      }
      if (prompt.length > MAX_IMAGE_PROMPT_CHARS) {
        return Response.json(
          { error: `Image prompt exceeds maximum length (${MAX_IMAGE_PROMPT_CHARS} chars)`, requestId },
          { status: 400, headers: corsHeaders }
        );
      }

      const requestedImageModel = body.model == null || body.model === '' ? DEFAULT_IMAGE_MODEL : body.model;
      if (typeof requestedImageModel !== 'string' || !ALLOWED_IMAGE_MODELS.has(requestedImageModel)) {
        return Response.json(
          { error: 'Unsupported or invalid image model', requestId },
          { status: 400, headers: corsHeaders }
        );
      }
      const imageModel = requestedImageModel;
      const aspectRatio = ALLOWED_ASPECT_RATIOS.has(body.aspectRatio) ? body.aspectRatio : '3:4';
      const imageSize = ALLOWED_IMAGE_SIZES.has(body.imageSize) ? body.imageSize : '1K';
      const thinkingLevel = normalizeImageThinkingLevel(body.thinkingLevel);

      if (body.referenceImages != null && !Array.isArray(body.referenceImages)) {
        return Response.json(
          { error: 'referenceImages must be an array', requestId },
          { status: 400, headers: corsHeaders }
        );
      }
      const rawRefs = Array.isArray(body.referenceImages) ? body.referenceImages : [];
      if (rawRefs.length > MAX_REF_IMAGES) {
        return Response.json(
          { error: `Too many reference images (max ${MAX_REF_IMAGES})`, requestId },
          { status: 400, headers: corsHeaders }
        );
      }

      let totalRefChars = 0;
      const refParts = [];
      for (const img of rawRefs) {
        if (!img || typeof img.data !== 'string' || img.data.length === 0) continue;
        if (img.data.length > MAX_REF_IMAGE_B64_CHARS) {
          return Response.json(
            { error: 'Reference image exceeds maximum allowed size', requestId },
            { status: 400, headers: corsHeaders }
          );
        }
        totalRefChars += img.data.length;
        if (totalRefChars > MAX_TOTAL_REF_IMAGES_B64_CHARS) {
          return Response.json(
            { error: 'Total reference images payload exceeds maximum allowed size', requestId },
            { status: 400, headers: corsHeaders }
          );
        }
        refParts.push({
          inlineData: {
            mimeType: typeof img.mimeType === 'string' && img.mimeType.startsWith('image/')
              ? img.mimeType
              : 'image/jpeg',
            data: img.data,
          },
        });
      }

      const imageUrl = `${GEMINI_API_BASE}/models/${imageModel}:generateContent`;
      const imageBody = {
        contents: [
          {
            role: 'user',
            parts: [...refParts, { text: prompt }],
          },
        ],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: {
            aspectRatio,
            imageSize,
          },
          thinkingConfig: { thinkingLevel },
        },
        safetySettings: SAFETY_SETTINGS,
      };

      console.log(`[${requestId}] Image request: model=${imageModel}, aspect=${aspectRatio}, size=${imageSize}, refs=${refParts.length}, thinking=${thinkingLevel}`);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);

      try {
        const geminiStart = Date.now();
        const imgRes = await fetch(imageUrl, {
          method: 'POST',
          headers: geminiHeaders(),
          body: JSON.stringify(imageBody),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        const geminiDuration = Date.now() - geminiStart;

        if (!imgRes.ok) {
          const errorText = await imgRes.text();
          console.error(`[${requestId}] Image generation error: ${imgRes.status} - ${errorText.substring(0, 200)}`);
          const status = imgRes.status === 429 ? 429 : imgRes.status === 403 ? 503 : imgRes.status >= 400 && imgRes.status < 500 ? imgRes.status : 502;
          const retryAfter = imgRes.status === 429 ? parseRetryAfter(imgRes, 60) : null;
          return Response.json(
            {
              error: imgRes.status === 429 ? 'API rate limit exceeded' : 'Image generation failed',
              requestId,
              geminiStatus: imgRes.status,
              ...(retryAfter != null ? { retryAfter } : {}),
              ...optionalDetails(errorText),
            },
            {
              status,
              headers: retryAfter != null
                ? { ...corsHeaders, 'Retry-After': String(retryAfter) }
                : corsHeaders,
            }
          );
        }

        const geminiData = await imgRes.json();
        const candidate = geminiData.candidates?.[0];
        const finishReason = candidate?.finishReason || 'UNKNOWN';
        const extracted = extractCandidateImage(candidate);
        const usage = geminiData.usageMetadata || {};

        const emptyOrBlocked = describeEmptyOrBlocked(geminiData, finishReason, extracted?.data || '');
        if (emptyOrBlocked || !extracted) {
          console.error(`[${requestId}] Image withheld/empty: ${emptyOrBlocked}`);
          return Response.json(
            {
              error: emptyOrBlocked || 'No image returned',
              requestId,
              finishReason,
              geminiStatus: 200,
              permanent: true,
            },
            { status: 502, headers: corsHeaders }
          );
        }

        const totalDuration = Date.now() - startTime;
        console.log(`[${requestId}] Image complete: ${geminiDuration}ms, ${extracted.mimeType}, ${extracted.data.length} b64 chars`);

        return Response.json(
          {
            success: true,
            mimeType: extracted.mimeType,
            base64: extracted.data,
            model: imageModel,
            finishReason,
            usage: {
              promptTokens: usage.promptTokenCount || 0,
              completionTokens: usage.candidatesTokenCount || 0,
              totalTokens: usage.totalTokenCount || 0,
            },
            requestId,
            timing: { total: totalDuration, gemini: geminiDuration },
          },
          { headers: corsHeaders }
        );
      } catch (error) {
        clearTimeout(timeoutId);
        const isTimeout = error?.name === 'AbortError';
        console.error(`[${requestId}] Image generation exception: ${error?.message || error}`);
        return Response.json(
          {
            error: isTimeout ? 'Image generation timed out' : 'Image generation failed',
            requestId,
            ...optionalDetails(error?.message),
          },
          { status: isTimeout ? 504 : 502, headers: corsHeaders }
        );
      }
    }

    // ========== CACHE CREATION REQUEST (Legacy models only; Helium uses implicit caching) ==========
    if (body.operation === 'createCache') {
      const { cacheKey, model, systemInstruction, content, ttl } = body;
      const cacheModel = model == null || model === '' ? DEFAULT_MODEL : model;

      if (typeof cacheModel !== 'string' || !ALLOWED_TEXT_MODELS.has(cacheModel)) {
        return Response.json(
          { error: 'Unsupported or invalid model', requestId },
          { status: 400, headers: corsHeaders }
        );
      }

      if (!supportsExplicitCaching(cacheModel)) {
        return Response.json(
          {
            error: `Explicit caching is not supported by ${cacheModel}; implicit prefix caching is enabled automatically.`,
            requestId,
          },
          { status: 400, headers: corsHeaders }
        );
      }

      console.log(`[${requestId}] Cache creation request: ${cacheKey}`);

      if (!systemInstruction || !content) {
        return Response.json(
          { error: 'Missing required cache parameters (model, systemInstruction, content)', requestId },
          { status: 400, headers: corsHeaders }
        );
      }

      const geminiUrl = `${GEMINI_API_BASE}/cachedContents`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), GEMINI_FETCH_TIMEOUT_MS);

      try {
        const cacheResponse = await fetch(geminiUrl, {
          method: 'POST',
          headers: geminiHeaders(),
          body: JSON.stringify({
            model: `models/${cacheModel}`,
            system_instruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts: [{ text: content }] }],
            ttl: ttl || '3600s',
            display_name: cacheKey,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!cacheResponse.ok) {
          const errorText = await cacheResponse.text();
          console.error(`[${requestId}] Cache creation failed: ${cacheResponse.status} - ${errorText.substring(0, 200)}`);
          const retryAfter = cacheResponse.status === 429 ? parseRetryAfter(cacheResponse, 60) : null;
          return Response.json(
            {
              error: 'Cache creation failed',
              requestId,
              ...(retryAfter != null ? { retryAfter } : {}),
              ...optionalDetails(errorText),
            },
            {
              status: cacheResponse.status,
              headers: retryAfter != null
                ? { ...corsHeaders, 'Retry-After': String(retryAfter) }
                : corsHeaders,
            }
          );
        }

        const cache = await cacheResponse.json();
        console.log(`[${requestId}] Cache created: ${cache.name}, tokens: ${cache.usageMetadata?.totalTokenCount || 'unknown'}`);

        return Response.json({
          success: true,
          cache: {
            name: cache.name,
            expireTime: cache.expireTime,
            createTime: cache.createTime,
            updateTime: cache.updateTime,
            usageMetadata: cache.usageMetadata,
          },
          requestId,
        }, { headers: corsHeaders });

      } catch (error) {
        clearTimeout(timeoutId);
        const isTimeout = error?.name === 'AbortError';
        console.error(`[${requestId}] Cache creation error: ${error?.message || error}`);
        return Response.json(
          {
            error: isTimeout ? 'Cache creation timed out' : 'Cache creation failed',
            requestId,
            ...optionalDetails(error?.message),
          },
          { status: isTimeout ? 504 : 500, headers: corsHeaders }
        );
      }
    }

    // ========== CACHE LIFECYCLE REQUESTS ==========
    if (body.operation === 'deleteCache' || body.operation === 'updateCache') {
      const name = typeof body.name === 'string' ? body.name.replace(/^\/+/, '') : '';
      if (!/^cachedContents\/[A-Za-z0-9_-]+$/.test(name)) {
        return Response.json(
          { error: 'Invalid cache name', requestId },
          { status: 400, headers: corsHeaders }
        );
      }

      const isDelete = body.operation === 'deleteCache';
      const geminiUrl = `${GEMINI_API_BASE}/${name}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), GEMINI_FETCH_TIMEOUT_MS);

      try {
        const res = await fetch(geminiUrl, {
          method: isDelete ? 'DELETE' : 'PATCH',
          headers: geminiHeaders(),
          ...(isDelete ? {} : { body: JSON.stringify({ ttl: body.ttl || '3600s' }) }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (!res.ok && !(isDelete && res.status === 404)) {
          const errorText = await res.text();
          console.error(`[${requestId}] Cache ${body.operation} failed: ${res.status} - ${errorText.substring(0, 200)}`);
          const retryAfter = res.status === 429 ? parseRetryAfter(res, 60) : null;
          return Response.json(
            {
              error: `Cache ${body.operation} failed`,
              requestId,
              ...(retryAfter != null ? { retryAfter } : {}),
              ...optionalDetails(errorText),
            },
            {
              status: res.status,
              headers: retryAfter != null
                ? { ...corsHeaders, 'Retry-After': String(retryAfter) }
                : corsHeaders,
            }
          );
        }

        const cache = isDelete ? null : await res.json().catch(() => null);
        console.log(`[${requestId}] Cache ${body.operation}: ${name}`);
        return Response.json({ success: true, cache, requestId }, { headers: corsHeaders });
      } catch (error) {
        clearTimeout(timeoutId);
        const isTimeout = error?.name === 'AbortError';
        console.error(`[${requestId}] Cache ${body.operation} error: ${error?.message || error}`);
        return Response.json(
          {
            error: isTimeout ? `Cache ${body.operation} timed out` : `Cache ${body.operation} failed`,
            requestId,
            ...optionalDetails(error?.message),
          },
          { status: isTimeout ? 504 : 500, headers: corsHeaders }
        );
      }
    }

    // ========== TEXT GENERATION REQUEST (Gemini 4 Helium) ==========
    if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
      console.warn(`[${requestId}] Invalid request: missing messages`);
      return Response.json(
        { error: 'Missing or invalid messages array', requestId },
        { status: 400, headers: corsHeaders }
      );
    }
    if (body.messages.length > MAX_MESSAGES) {
      return Response.json(
        { error: `Too many messages (max ${MAX_MESSAGES})`, requestId },
        { status: 400, headers: corsHeaders }
      );
    }

    let totalMessageChars = 0;
    for (const msg of body.messages) {
      if (!msg || typeof msg !== 'object' || typeof msg.content !== 'string') {
        return Response.json(
          { error: 'Each message must be an object with string content', requestId },
          { status: 400, headers: corsHeaders }
        );
      }
      totalMessageChars += msg.content.length;
      if (totalMessageChars > MAX_TOTAL_MESSAGE_CHARS) {
        return Response.json(
          { error: `Total message payload exceeds maximum length (${MAX_TOTAL_MESSAGE_CHARS} chars)`, requestId },
          { status: 400, headers: corsHeaders }
        );
      }
    }

    if (body.systemPrompt != null) {
      if (typeof body.systemPrompt !== 'string') {
        return Response.json(
          { error: 'systemPrompt must be a string', requestId },
          { status: 400, headers: corsHeaders }
        );
      }
      if (body.systemPrompt.length > MAX_SYSTEM_PROMPT_CHARS) {
        return Response.json(
          { error: `systemPrompt exceeds maximum length (${MAX_SYSTEM_PROMPT_CHARS} chars)`, requestId },
          { status: 400, headers: corsHeaders }
        );
      }
    }

    const requestedModel = body.model == null || body.model === '' ? DEFAULT_MODEL : body.model;
    if (typeof requestedModel !== 'string' || !ALLOWED_TEXT_MODELS.has(requestedModel)) {
      console.warn(`[${requestId}] Rejected disallowed model`);
      return Response.json(
        { error: 'Unsupported or invalid model', requestId },
        { status: 400, headers: corsHeaders }
      );
    }
    const model = requestedModel;
    const usesThinking = isThinkingModel(model);
    const allowExplicitCache = supportsExplicitCaching(model);
    const hasSchema = !!body.responseSchema;
    const cachedContent = allowExplicitCache ? body.cachedContent : null;
    const useStreaming = body.stream !== false;

    console.log(`[${requestId}] Request: model=${model}, messages=${body.messages.length}, hasSchema=${hasSchema}, streaming=${useStreaming}, explicitCached=${!!cachedContent}`);

    const geminiUrl = `${GEMINI_API_BASE}/models/${model}:generateContent`;

    const geminiBody = {
      contents: body.messages.map((msg) => {
        const part = { text: msg.content };
        if (msg.thoughtSignature) {
          part.thoughtSignature = msg.thoughtSignature;
        }
        return {
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts: [part],
        };
      }),
      generationConfig: {
        // Gemini 3.x / Gemini 4 (Helium): sampling params (temperature/topP/topK)
        // are deprecated/unsupported and dropped here even if a client sends them.
        ...(!usesThinking && body.temperature != null && { temperature: body.temperature }),
        ...((!usesThinking && body.topP) && { topP: body.topP }),
        ...((!usesThinking && body.topK) && { topK: body.topK }),
        ...(clampMaxOutputTokens(body.maxTokens) != null && {
          maxOutputTokens: clampMaxOutputTokens(body.maxTokens),
        }),
      },
      safetySettings: SAFETY_SETTINGS,
      ...(cachedContent && { cached_content: cachedContent }),
    };

    // Thinking configuration: Gemini Helium supports minimal|low|medium|high|xhigh
    // (default high when omitted). Always normalize and forward when requested.
    const thinkingLevel = normalizeThinkingLevel(body.thinkingLevel);
    if (usesThinking && thinkingLevel) {
      geminiBody.generationConfig.thinkingConfig = { thinkingLevel };
    }

    if (body.systemPrompt) {
      geminiBody.systemInstruction = { parts: [{ text: body.systemPrompt }] };
    }

    if (body.responseSchema) {
      geminiBody.generationConfig.responseMimeType = 'application/json';
      geminiBody.generationConfig.responseSchema = body.responseSchema;
    }

    // ========== STREAMING RESPONSE WITH TRUE EDGE STREAMING ==========
    if (useStreaming) {
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const encoder = new TextEncoder();

      let heartbeatCount = 0;
      let heartbeatTimer = null;
      let geminiController = null;
      let geminiTimeoutId = null;
      let clientGone = false;

      const cleanup = () => {
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (geminiTimeoutId) {
          clearTimeout(geminiTimeoutId);
          geminiTimeoutId = null;
        }
      };

      const safeWrite = async (payload) => {
        if (clientGone) return false;
        try {
          await writer.write(encoder.encode(payload));
          return true;
        } catch (e) {
          console.warn(`[${requestId}] Client disconnected (${e?.message || e}); aborting upstream call`);
          clientGone = true;
          cleanup();
          try { geminiController?.abort(); } catch (_e) { /* already settled */ }
          return false;
        }
      };

      const safeClose = async () => {
        try {
          await writer.close();
        } catch (_e) { /* already closed/aborted */ }
      };

      const sendHeartbeat = async () => {
        if (clientGone) return;
        heartbeatCount++;
        const heartbeat = `data: ${JSON.stringify({
          type: 'heartbeat',
          seq: heartbeatCount,
          elapsed: Date.now() - startTime,
        })}\n\n`;
        await safeWrite(heartbeat);
      };

      (async () => {
        try {
          await sendHeartbeat();
          if (clientGone) {
            cleanup();
            return;
          }
          heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

          const geminiStartTime = Date.now();
          geminiController = new AbortController();
          geminiTimeoutId = setTimeout(() => {
            console.error(`[${requestId}] Gemini API timeout after ${GEMINI_FETCH_TIMEOUT_MS / 1000}s`);
            geminiController.abort();
          }, GEMINI_FETCH_TIMEOUT_MS);

          const geminiResponse = await fetch(geminiUrl, {
            method: 'POST',
            headers: geminiHeaders(),
            body: JSON.stringify(geminiBody),
            signal: geminiController.signal,
          });

          clearTimeout(geminiTimeoutId);
          geminiTimeoutId = null;

          const geminiDuration = Date.now() - geminiStartTime;
          cleanup();

          if (clientGone) {
            console.warn(`[${requestId}] Client gone before upstream response finished; discarding`);
            return;
          }

          if (!geminiResponse.ok) {
            const errorText = await geminiResponse.text();
            console.error(`[${requestId}] Gemini error after ${geminiDuration}ms: ${geminiResponse.status}`);
            const retryAfter = geminiResponse.status === 429 ? parseRetryAfter(geminiResponse, 60) : null;

            const errorResponse = `data: ${JSON.stringify({
              type: 'error',
              error: geminiResponse.status === 429 ? 'API rate limit exceeded'
                : geminiResponse.status === 403 ? 'API quota exceeded'
                : 'Failed to generate content',
              requestId,
              geminiStatus: geminiResponse.status,
              ...(retryAfter != null ? { retryAfter } : {}),
              ...optionalDetails(errorText),
            })}\n\n`;
            if (await safeWrite(errorResponse)) {
              await safeClose();
            }
            return;
          }

          const geminiData = await geminiResponse.json();
          const finishReason = geminiData.candidates?.[0]?.finishReason || 'UNKNOWN';
          const { content, thoughtSignature } = extractCandidateContent(geminiData.candidates?.[0]);
          const usage = geminiData.usageMetadata || {};

          const emptyOrBlocked = describeEmptyOrBlocked(geminiData, finishReason, content);
          if (emptyOrBlocked) {
            console.error(`[${requestId}] ${emptyOrBlocked}`);
            const blockedError = `data: ${JSON.stringify({
              type: 'error',
              error: emptyOrBlocked,
              requestId,
              finishReason,
              geminiStatus: 200,
              permanent: true,
            })}\n\n`;
            if (await safeWrite(blockedError)) {
              await safeClose();
            }
            return;
          }

          const totalDuration = Date.now() - startTime;
          const cachedTokens = usage.cachedContentTokenCount || 0;
          console.log(`[${requestId}] Complete: ${geminiDuration}ms, ${content.length} chars, ${heartbeatCount} heartbeats${cachedTokens > 0 ? ` (${cachedTokens} cached)` : ''}`);

          const finalResponse = `data: ${JSON.stringify({
            type: 'response',
            success: true,
            content,
            ...(thoughtSignature && { thoughtSignature }),
            usage: {
              promptTokens: usage.promptTokenCount || 0,
              cachedTokens,
              completionTokens: usage.candidatesTokenCount || 0,
              thoughtsTokens: usage.thoughtsTokenCount || 0,
              totalTokens: usage.totalTokenCount || 0,
            },
            finishReason,
            requestId,
            timing: { total: totalDuration, gemini: geminiDuration },
          })}\n\n`;
          if (clientGone) {
            console.warn(`[${requestId}] Client gone before response was ready; discarding`);
            return;
          }
          if (await safeWrite(finalResponse)) {
            await safeClose();
          }

        } catch (error) {
          cleanup();
          if (clientGone) {
            return;
          }
          const totalDuration = Date.now() - startTime;
          const isTimeout = error?.name === 'AbortError';
          const errorMessage = isTimeout
            ? `Gemini API timed out after ${GEMINI_FETCH_TIMEOUT_MS / 1000}s`
            : 'Internal server error';

          console.error(`[${requestId}] Error after ${totalDuration}ms: ${error?.message || error}`);

          const errorResponse = `data: ${JSON.stringify({
            type: 'error',
            error: errorMessage,
            requestId,
            ...optionalDetails(error?.message),
            isTimeout,
          })}\n\n`;
          if (await safeWrite(errorResponse)) {
            await safeClose();
          }
        }
      })();

      return new Response(readable, {
        headers: {
          ...corsHeaders,
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        },
      });
    }

    // ========== NON-STREAMING RESPONSE ==========
    const geminiStartTime = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), GEMINI_FETCH_TIMEOUT_MS);

    try {
      const geminiResponse = await fetch(geminiUrl, {
        method: 'POST',
        headers: geminiHeaders(),
        body: JSON.stringify(geminiBody),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const geminiDuration = Date.now() - geminiStartTime;

      if (!geminiResponse.ok) {
        const errorText = await geminiResponse.text();
        console.error(`[${requestId}] Gemini error: ${geminiResponse.status}`);

        if (geminiResponse.status === 429) {
          const retryAfter = parseRetryAfter(geminiResponse, 60);
          return Response.json(
            { error: 'API rate limit exceeded', retryAfter, requestId, geminiStatus: 429 },
            { status: 429, headers: { ...corsHeaders, 'Retry-After': String(retryAfter) } }
          );
        }
        if (geminiResponse.status === 403) {
          return Response.json(
            { error: 'API quota exceeded', requestId, geminiStatus: 403 },
            { status: 503, headers: corsHeaders }
          );
        }
        return Response.json(
          {
            error: 'Failed to generate content',
            requestId,
            geminiStatus: geminiResponse.status,
            ...optionalDetails(errorText),
          },
          { status: 502, headers: corsHeaders }
        );
      }

      const geminiData = await geminiResponse.json();
      const finishReason = geminiData.candidates?.[0]?.finishReason || 'UNKNOWN';
      const { content, thoughtSignature } = extractCandidateContent(geminiData.candidates?.[0]);
      const usage = geminiData.usageMetadata || {};

      const emptyOrBlocked = describeEmptyOrBlocked(geminiData, finishReason, content);
      if (emptyOrBlocked) {
        console.error(`[${requestId}] ${emptyOrBlocked}`);
        return Response.json(
          { error: emptyOrBlocked, requestId, finishReason, geminiStatus: 200, permanent: true },
          { status: 502, headers: corsHeaders }
        );
      }

      const totalDuration = Date.now() - startTime;
      const cachedTokens = usage.cachedContentTokenCount || 0;
      console.log(`[${requestId}] Complete: ${geminiDuration}ms, ${content.length} chars${cachedTokens > 0 ? ` (${cachedTokens} cached)` : ''}${thoughtSignature ? ' (has signature)' : ''}`);

      return Response.json({
        success: true,
        content,
        ...(thoughtSignature && { thoughtSignature }),
        usage: {
          promptTokens: usage.promptTokenCount || 0,
          cachedTokens,
          completionTokens: usage.candidatesTokenCount || 0,
          thoughtsTokens: usage.thoughtsTokenCount || 0,
          totalTokens: usage.totalTokenCount || 0,
        },
        finishReason,
        requestId,
        timing: { total: totalDuration, gemini: geminiDuration },
      }, { headers: corsHeaders });

    } catch (error) {
      clearTimeout(timeoutId);
      const isTimeout = error?.name === 'AbortError';
      console.error(`[${requestId}] Error: ${error?.message || error}`);
      return Response.json(
        {
          error: isTimeout ? 'Request timed out' : 'Internal server error',
          requestId,
          ...optionalDetails(error?.message),
        },
        { status: isTimeout ? 504 : 500, headers: corsHeaders }
      );
    }

  } catch (error) {
    const totalDuration = Date.now() - startTime;
    console.error(`[${requestId}] Proxy error after ${totalDuration}ms:`, error?.message || error);
    return Response.json(
      {
        error: 'Internal server error',
        requestId,
        ...optionalDetails(error?.message),
      },
      { status: 500, headers: corsHeaders }
    );
  }
}
