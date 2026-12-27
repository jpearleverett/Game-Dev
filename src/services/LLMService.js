/**
 * LLM Service for Dynamic Story Generation
 *
 * This service handles communication with Google Gemini API
 * for generating dynamic story content after Chapter 1.
 *
 * Supports two modes:
 * 1. Proxy mode (secure): Calls your Vercel Edge proxy
 * 2. Direct mode (dev): Calls Gemini API directly with embedded key
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import Constants from 'expo-constants';
import { fetch as expoFetch } from 'expo/fetch';
import EventSource from 'react-native-sse';
import {
  GEMINI_API_BASE,
  GEMINI_MODEL,
  GEMINI_IMAGE_MODEL,
  clampMaxOutputTokens,
  isThinkingModel,
  supportsExplicitCaching,
  normalizeThinkingLevel,
  normalizeImageThinkingLevel,
} from '../constants/gemini';
import { llmTrace, log } from '../utils/llmTrace';

const LLM_CONFIG_KEY = 'dead_letters_llm_config';
const OFFLINE_QUEUE_KEY = 'dead_letters_offline_queue';
const CACHE_STORAGE_KEY = 'dead_letters_llm_caches';

const BLOCKED_FINISH_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'MALFORMED_FUNCTION_CALL',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
]);

const SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
];

// Get configuration from environment lazily (avoid reading Constants.expoConfig at module import time).
// Coerced to a non-empty string, never merely truthy: Expo's config
// normalization used to serialize an unset `extra` value as `{}`, which is
// truthy, so `|| null` kept it and `X-App-Token` went out as
// "[object Object]" on every request. app.config.js now omits unset keys;
// this is the second line of defense, since a manifest cached by an older
// build can still carry the old shape.
const envString = (value) => (typeof value === 'string' && value.trim().length ? value.trim() : null);

function isWebRuntime() {
  try {
    // Lazy require avoids loading react-native native bridges inside pure-Node logic tests.
    // eslint-disable-next-line global-require
    const rn = require('react-native');
    if (rn?.Platform?.OS) {
      return rn.Platform.OS === 'web';
    }
  } catch (_e) {
    // Pure Node environment without react-native
  }
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function getExpoExtra() {
  try {
    return Constants?.expoConfig?.extra
      || Constants?.manifest2?.extra?.expoClient?.extra
      || Constants?.manifest?.extra
      || {};
  } catch (_e) {
    return {};
  }
}

function getEnvConfig() {
  const extra = getExpoExtra();
  return {
    apiKey: envString(extra.geminiApiKey),
    proxyUrl: envString(extra.geminiProxyUrl),
    appToken: envString(extra.appToken),
  };
}

// Base configuration defaults without eager Constants access at module load
const BASE_DEFAULT_CONFIG = {
  provider: 'gemini',
  model: GEMINI_MODEL, // See src/constants/gemini.js for the model contract
  apiKey: null, // Hydrated lazily from Constants; only used in direct mode (dev)
  proxyUrl: null, // Hydrated lazily from Constants; Vercel Edge proxy URL (production)
  appToken: null, // Hydrated lazily from Constants; optional auth token for proxy
  baseUrl: null, // For custom endpoints (direct mode only)
  maxRetries: 4, // 4 retries for mobile network resilience
  timeout: 300000, // 300 seconds (5 min) - matches Vercel maxDuration for long generations
};

function getDefaultConfig() {
  return {
    ...BASE_DEFAULT_CONFIG,
    ...getEnvConfig(),
  };
}

/**
 * HTTP statuses worth retrying. Everything else from the API is deterministic:
 * a bad model id, an unsupported thinkingLevel, a deprecated generationConfig
 * field or a malformed schema will fail identically on every attempt, so
 * retrying one turns a single 400 into a dozen full requests, minutes of
 * backoff, and a burned rate-limit budget before the player sees the failure.
 */
const RETRYABLE_HTTP_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

function isPermanentApiStatus(status) {
  return typeof status === 'number' && status >= 400 && status < 600 && !RETRYABLE_HTTP_STATUSES.has(status);
}

/** +/-25% so concurrent retries spread out instead of synchronizing. */
const withJitter = (ms) => Math.round(ms * (0.75 + Math.random() * 0.5));

/**
 * A bare "Unauthorized" says nothing about what to change, and it arrives
 * identically from every path (stream, cache creation, cache lifecycle), so the
 * logs fill with 401s that look like a server outage. The proxy returns 401 for
 * exactly one reason: APP_TOKEN is set on the deployment and the token this
 * client sent did not match it. Say that once, with the fix.
 */
let explainedAuthFailure = false;
function explainAuthFailureOnce() {
  if (explainedAuthFailure) return;
  explainedAuthFailure = true;
  console.error(
    '[LLMService] The proxy rejected this app (401/403). That means APP_TOKEN is set on '
    + 'the Vercel deployment and this build sent no matching token. Fix: add the same '
    + 'APP_TOKEN=<value> to .env (it reaches the app via app.config.js extra.appToken) '
    + 'and restart with `npx expo start -c`; or set EAS secret APP_TOKEN for a build. '
    + 'Every generation will keep failing until the tokens match.'
  );
}

/** Tag an error with the API status so the retry loop can stop on permanent failures. */
function applicationError(message, { status = null, details = null, permanent = null, retryAfter = null } = {}) {
  const err = new Error(message || 'Server returned error');
  err.isApplicationError = true;
  if (status != null) err.geminiStatus = status;
  if (details) err.details = details;
  if (retryAfter != null) err.retryAfter = retryAfter;
  if (status === 401 || status === 403) explainAuthFailureOnce();
  // `permanent` lets the server mark a refusal that carries a 200: a safety or
  // recitation block is the model's answer, and retrying the same prompt only
  // buys the same refusal again.
  err.isPermanent = permanent === true || isPermanentApiStatus(status);
  return err;
}

/**
 * Join the answer text across every part of a candidate.
 *
 * A thinking model can return the answer split over several text parts, and can
 * put a thought part first. Reading parts[0].text alone therefore yields either
 * a fragment or an empty string — and a truncated fragment only gets JSON repair
 * when finishReason says MAX_TOKENS, so the loss is silent. Thought parts are
 * skipped; the thought signature is taken from whichever part carries one.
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

class LLMService {
  constructor() {
    this.config = { ...BASE_DEFAULT_CONFIG };
    this._envHydrated = false;
    this.initialized = false;
    this._initPromise = null;

    // ========== RATE LIMITING ==========
    // Prevents burst requests from overwhelming the API during preloading
    this.requestQueue = [];
    this.isProcessingQueue = false;
    this._queueTimer = null;
    this.lastRequestTime = 0;
    this.minRequestInterval = 500; // Minimum 500ms between requests
    this.maxConcurrentRequests = 2; // Max concurrent API calls
    this.activeRequests = 0;

    // ========== OFFLINE HANDLING ==========
    this.isOnline = true;
    this.offlineQueue = []; // Queue of requests to retry when back online
    this.offlineListeners = new Set(); // Callbacks for offline/online state changes
    // Callbacks cannot be persisted; keep a best-effort in-memory registry for this session.
    this.offlineCallbackRegistry = new Map(); // callbackId -> function
    this.networkUnsubscribe = null;
    this._setupNetworkListener();

    // ========== CONTEXT CACHING ==========
    // Explicit context caching for cost optimization
    this.caches = new Map(); // In-memory cache registry: cacheKey -> { name, expireTime, metadata }
    this.cacheInitialized = false;
  }

  /**
   * Lazily hydrate build-time environment config from expo-constants on first use
   * (rather than at module import time). Preserves any values already set in memory.
   */
  _hydrateEnvConfig() {
    if (this._envHydrated) return;
    const env = getEnvConfig();
    if (this.config.apiKey == null && env.apiKey) this.config.apiKey = env.apiKey;
    if (this.config.proxyUrl == null && env.proxyUrl) this.config.proxyUrl = env.proxyUrl;
    if (this.config.appToken == null && env.appToken) this.config.appToken = env.appToken;
    this._envHydrated = true;
  }

  /**
   * Setup network state listener for offline handling
   */
  _setupNetworkListener() {
    try {
      this.networkUnsubscribe = NetInfo.addEventListener(state => {
        const wasOnline = this.isOnline;
        this.isOnline = state.isConnected && state.isInternetReachable !== false;

        console.log(`[LLMService] Network state changed: ${this.isOnline ? 'ONLINE' : 'OFFLINE'}`);

        // Notify listeners of state change
        this.offlineListeners.forEach(listener => {
          try {
            listener(this.isOnline);
          } catch (e) {
            console.warn('[LLMService] Error in offline listener:', e);
          }
        });

        // Process offline queue when coming back online
        if (!wasOnline && this.isOnline) {
          console.log('[LLMService] Back online, processing offline queue...');
          this._processOfflineQueue();
        }
      });
    } catch (error) {
      console.warn('[LLMService] Failed to setup network listener:', error);
      // Assume online if we can't detect network state
      this.isOnline = true;
    }
  }

  /**
   * Subscribe to offline/online state changes
   * @param {Function} callback - Called with (isOnline: boolean)
   * @returns {Function} Unsubscribe function
   */
  onNetworkStateChange(callback) {
    this.offlineListeners.add(callback);
    // Immediately call with current state
    callback(this.isOnline);
    return () => this.offlineListeners.delete(callback);
  }

  /**
   * Check if device is currently online
   */
  async checkOnline() {
    try {
      const state = await NetInfo.fetch();
      this.isOnline = state.isConnected && state.isInternetReachable !== false;
      return this.isOnline;
    } catch {
      return this.isOnline;
    }
  }

  /**
   * Add a request to the offline queue for later processing
   */
  async _queueOfflineRequest(requestData) {
    // Never persist function references (AsyncStorage JSON cannot serialize them).
    const safeData = { ...(requestData || {}) };
    if (typeof safeData.callback === 'function') {
      // Register callback for this session and persist only an id.
      const callbackId = safeData.callbackId || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      this.offlineCallbackRegistry.set(callbackId, safeData.callback);
      safeData.callbackId = callbackId;
      delete safeData.callback;
    } else if (safeData.callback) {
      // If something non-function was provided, drop it (avoid persisting junk).
      delete safeData.callback;
    }

    const queueItem = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
      timestamp: Date.now(),
      data: safeData,
      retryCount: 0,
    };

    // Bounded. Nothing ever trimmed this: a long offline stretch pushed an entry
    // per attempt and persisted the whole array to AsyncStorage each time, so the
    // write cost grew with the queue and the oldest requests (least likely to
    // still be wanted) were the ones kept.
    const MAX_OFFLINE_QUEUE = 20;
    this.offlineQueue.push(queueItem);
    if (this.offlineQueue.length > MAX_OFFLINE_QUEUE) {
      this.offlineQueue = this.offlineQueue.slice(-MAX_OFFLINE_QUEUE);
    }

    // Persist queue to storage
    try {
      await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(this.offlineQueue));
    } catch (error) {
      console.warn('[LLMService] Failed to persist offline queue:', error);
    }

    console.log(`[LLMService] Request queued for offline retry (${this.offlineQueue.length} items in queue)`);
    return queueItem.id;
  }

  /**
   * Load offline queue from storage on init
   */
  async _loadOfflineQueue() {
    try {
      const saved = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      if (saved) {
        this.offlineQueue = JSON.parse(saved);
        // Filter out stale requests (older than 24 hours)
        const cutoff = Date.now() - (24 * 60 * 60 * 1000);
        this.offlineQueue = this.offlineQueue.filter(item => item.timestamp > cutoff);
        console.log(`[LLMService] Loaded ${this.offlineQueue.length} items from offline queue`);
      }
    } catch (error) {
      console.warn('[LLMService] Failed to load offline queue:', error);
      this.offlineQueue = [];
    }
  }

  /**
   * Process offline queue when back online
   */
  async _processOfflineQueue() {
    if (this.offlineQueue.length === 0) return;

    console.log(`[LLMService] Processing ${this.offlineQueue.length} queued offline requests...`);

    const itemsToProcess = [...this.offlineQueue];
    this.offlineQueue = [];

    for (const item of itemsToProcess) {
      if (!this.isOnline) {
        // Went offline again, re-queue remaining items
        this.offlineQueue.push(item);
        continue;
      }

      try {
        // Attempt to process the queued request
        // Note: callbacks are best-effort and only available within the same app session.
        const callbackId = item?.data?.callbackId;
        if (callbackId) {
          const cb = this.offlineCallbackRegistry.get(callbackId);
          if (typeof cb === 'function') {
            await cb();
            // Callback succeeded; remove it so we don't repeat work.
            this.offlineCallbackRegistry.delete(callbackId);
          } else {
            console.warn('[LLMService] Offline queue item has callbackId but no in-memory callback (likely app restart). Dropping item.');
          }
        }
      } catch (error) {
        console.warn(`[LLMService] Failed to process offline queue item:`, error);
        // Re-queue if still has retries left
        if (item.retryCount < 3) {
          item.retryCount++;
          this.offlineQueue.push(item);
        }
      }
    }

    // Update persisted queue
    try {
      await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(this.offlineQueue));
    } catch (error) {
      console.warn('[LLMService] Failed to update offline queue:', error);
    }
  }

  /**
   * Get current offline queue status
   */
  getOfflineQueueStatus() {
    return {
      isOnline: this.isOnline,
      queuedRequests: this.offlineQueue.length,
      oldestRequest: this.offlineQueue.length > 0
        ? new Date(this.offlineQueue[0].timestamp).toISOString()
        : null,
    };
  }

  /**
   * Clear the offline queue
   */
  async clearOfflineQueue() {
    this.offlineQueue = [];
    this.offlineCallbackRegistry.clear();
    try {
      await AsyncStorage.removeItem(OFFLINE_QUEUE_KEY);
    } catch (error) {
      console.warn('[LLMService] Failed to clear offline queue:', error);
    }
  }

  /**
   * Cleanup on service destruction
   */
  destroy() {
    if (this._queueTimer) {
      clearTimeout(this._queueTimer);
      this._queueTimer = null;
    }
    if (this.networkUnsubscribe) {
      this.networkUnsubscribe();
      this.networkUnsubscribe = null;
    }
    this.offlineListeners.clear();
    this.offlineCallbackRegistry.clear();
  }

  /**
   * Rate-limited request wrapper
   * Ensures requests are spaced out to avoid 429 errors during preloading bursts
   */
  async _rateLimitedRequest(requestFn) {
    return new Promise((resolve, reject) => {
      this.requestQueue.push({ requestFn, resolve, reject });
      this._processQueue();
    });
  }

  /**
   * Event-driven queue drainer (no 100ms busy-polling).
   * Dispatches up to maxConcurrentRequests, spacing starts by minRequestInterval,
   * and immediately drains the next queued item when an active request settles.
   */
  _processQueue() {
    if (this.isProcessingQueue) return;
    if (this.requestQueue.length === 0) return;
    if (this.activeRequests >= this.maxConcurrentRequests) return;

    const timeSinceLastRequest = Date.now() - this.lastRequestTime;
    if (this.minRequestInterval > 0 && timeSinceLastRequest < this.minRequestInterval) {
      if (!this._queueTimer) {
        const delay = this.minRequestInterval - timeSinceLastRequest;
        this._queueTimer = setTimeout(() => {
          this._queueTimer = null;
          this._processQueue();
        }, delay);
      }
      return;
    }

    this.isProcessingQueue = true;
    try {
      while (this.requestQueue.length > 0 && this.activeRequests < this.maxConcurrentRequests) {
        const elapsed = Date.now() - this.lastRequestTime;
        if (this.minRequestInterval > 0 && elapsed < this.minRequestInterval) {
          if (!this._queueTimer) {
            this._queueTimer = setTimeout(() => {
              this._queueTimer = null;
              this._processQueue();
            }, this.minRequestInterval - elapsed);
          }
          break;
        }

        const { requestFn, resolve, reject } = this.requestQueue.shift();
        this.activeRequests++;
        this.lastRequestTime = Date.now();

        Promise.resolve()
          .then(() => requestFn())
          .then(
            (result) => {
              this.activeRequests = Math.max(0, this.activeRequests - 1);
              resolve(result);
              this._processQueue();
            },
            (error) => {
              this.activeRequests = Math.max(0, this.activeRequests - 1);
              reject(error);
              this._processQueue();
            },
          );
      }
    } finally {
      this.isProcessingQueue = false;
    }
  }

  /**
   * Initialize the service with saved configuration.
   * Deduplicates concurrent callers with an in-flight promise.
   */
  async init() {
    if (this.initialized) return;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      try {
        this._hydrateEnvConfig();
        const envDefaults = getDefaultConfig();
        const savedConfig = await AsyncStorage.getItem(LLM_CONFIG_KEY);
        if (savedConfig) {
          const parsed = JSON.parse(savedConfig);
          const { apiKey: _ignoredKey, appToken: _ignoredToken, ...safeSaved } =
            parsed && typeof parsed === 'object' ? parsed : {};
          this.config = {
            ...envDefaults,
            ...safeSaved,
            // Never restore plaintext secrets from AsyncStorage; keep build-time env or explicit in-memory overrides
            apiKey: this.config.apiKey ?? envDefaults.apiKey,
            appToken: this.config.appToken ?? envDefaults.appToken,
            proxyUrl: safeSaved.proxyUrl || this.config.proxyUrl || envDefaults.proxyUrl,
          };
        }

        // Enforce Gemini-only configuration for this app.
        if (this.config.provider !== 'gemini') {
          console.warn('[LLMService] Non-gemini provider found in saved config. Forcing provider="gemini".');
          this.config.provider = 'gemini';
        }
        // The model id is owned by src/constants/gemini.js, not by the save file.
        // A persisted id from a previous build would otherwise outlive a model
        // upgrade and split the app across two models — the uncached calls on the
        // stale one, the cached ones on the new one.
        if (this.config.model !== GEMINI_MODEL) {
          if (this.config.model) {
            console.warn(`[LLMService] Persisted model "${this.config.model}" != "${GEMINI_MODEL}"; using the current model.`);
          }
          this.config.model = GEMINI_MODEL;
        }

        // Load any persisted offline queue
        await this._loadOfflineQueue();

        // Check initial network state
        await this.checkOnline();

        this.initialized = true;

        // Sweep the local cache registry. Nothing called this, so the persisted
        // map of context caches only ever grew: entries whose remote cache expired
        // hours ago stayed on disk and were still offered to completeWithCache,
        // which then had to discover the 404 the slow way.
        this.cleanExpiredCaches().catch((e) => {
          log.debug('LLMService', `Cache sweep skipped: ${e?.message}`);
        });
      } catch (error) {
        console.warn('[LLMService] Failed to load config:', error);
        this.initialized = true;
      } finally {
        this._initPromise = null;
      }
    })();

    return this._initPromise;
  }

  /**
   * Update configuration (strips secrets before persisting to AsyncStorage)
   */
  async setConfig(newConfig) {
    this._hydrateEnvConfig();
    this.config = { ...this.config, ...newConfig };
    // The model id is owned by src/constants/gemini.js. init() enforces this
    // against the save file, but setConfig could put any id straight on the
    // wire AND persist it, which is how a stale id would survive the next
    // upgrade. Same rule, both doors.
    if (this.config.model !== GEMINI_MODEL) {
      if (newConfig && 'model' in newConfig) {
        console.warn(`[LLMService] Ignoring model override "${newConfig.model}"; the model is pinned to "${GEMINI_MODEL}".`);
      }
      this.config.model = GEMINI_MODEL;
    }
    try {
      // Never persist API keys or app tokens in plain text in AsyncStorage
      const { apiKey: _apiKey, appToken: _appToken, ...configToSave } = this.config;
      await AsyncStorage.setItem(LLM_CONFIG_KEY, JSON.stringify(configToSave));
    } catch (error) {
      console.warn('[LLMService] Failed to save config:', error);
    }
  }

  /**
   * Set API key (in memory only)
   */
  setApiKey(apiKey) {
    this._hydrateEnvConfig();
    this.config.apiKey = apiKey;
  }

  /**
   * Check if service is configured and ready
   */
  isConfigured() {
    this._hydrateEnvConfig();
    // Proxy mode (production) does not require an API key on-device.
    // Direct mode requires a key.
    return !!this.config.proxyUrl || !!this.config.apiKey;
  }

  /**
   * Make a completion request to the LLM
   * @param {Array} messages - Array of message objects with role and content
   * @param {Object} options - Generation options
   * @param {number} options.maxTokens - Maximum tokens to generate
   * @param {string} options.systemPrompt - System prompt to prepend
   * @param {Object} options.responseSchema - JSON schema for structured output (Gemini)
   * @param {('low'|'medium'|'high')} [options.thinkingLevel] - Reasoning depth; omit for Gemini's 'medium' default
   */
  async complete(messages, options = {}) {
    await this.init();

    if (!this.isConfigured()) {
      throw new Error('LLM Service not configured. Please set a Gemini API key.');
    }

    // Check network connectivity before attempting request
    const isOnline = await this.checkOnline();
    if (!isOnline) {
      const error = new Error('OFFLINE: No internet connection. Story generation requires network access. Please check your connection and try again.');
      error.isOffline = true;
      error.canRetry = true;

      // Optionally queue the request for later if a callback is provided
      if (options.offlineCallback) {
        await this._queueOfflineRequest({
          callback: options.offlineCallback,
          chapter: options.chapter,
          subchapter: options.subchapter,
        });
        error.queued = true;
        error.message = 'OFFLINE: Request queued. Will automatically retry when back online.';
      }

      throw error;
    }

    const {
      maxTokens = null,  // null = let Gemini decide based on prompt instructions
      systemPrompt = null,
      responseSchema = null,
      traceId = null,
      requestContext = null,
      thinkingLevel: requestedThinkingLevel = null,  // null = use Gemini's default ('medium'); override per-task when needed
    } = options;

    // Gemini 3.8 Flash accepts only low|medium|high. Anything else (notably
    // 'minimal', which older Gemini 3 models allowed) is a hard API validation
    // error, so fold it into the nearest supported level instead of failing.
    const thinkingLevel = normalizeThinkingLevel(requestedThinkingLevel);

    if (this.config.provider === 'gemini') {
      // Use rate-limited request wrapper to prevent API overload during preloading bursts
      return this._rateLimitedRequest(() =>
        this._geminiComplete(messages, { maxTokens, systemPrompt, responseSchema, traceId, requestContext, thinkingLevel })
      );
    }

    throw new Error(`Unknown LLM provider: ${this.config.provider}`);
  }

  /**
   * Google Gemini API completion
   * Supports structured output via responseSchema for guaranteed valid JSON responses
   * Per Gemini 3.x guidance we do not set sampling params (temperature/topP/topK/
   * candidateCount) — they are deprecated for this model family and lowering
   * temperature degrades reasoning. thinkingConfig is only sent when a task
   * explicitly requests a level (else Gemini's own 'medium' default applies).
   *
   * Routes through proxy if configured (production), otherwise direct API (dev)
   */
  async _geminiComplete(messages, { maxTokens, systemPrompt, responseSchema, traceId, requestContext, thinkingLevel }) {
    const model = this.config.model || GEMINI_MODEL;

    // Deliberately does not print the proxy URL. This was an unconditional
    // console.log at module scope and again per generation, so release builds
    // wrote the backend endpoint into device logs before the app had done
    // anything at all.
    log.debug('LLMService', `mode=${this.config.proxyUrl ? 'proxy' : 'direct'} model=${model}`);

    // Check if using a Gemini thinking model (3.x or 4.x / Helium)
    const thinkingModel = isThinkingModel(model);

    // ========== PROXY MODE (Production - Secure) ==========
    if (this.config.proxyUrl) {
      return this._callViaProxy(messages, {
        model,
        maxTokens,
        systemPrompt,
        responseSchema,
        traceId,
        requestContext,
        thinkingLevel,
      });
    }

    // ========== DIRECT MODE (Development) ==========
    const baseUrl = this.config.baseUrl || GEMINI_API_BASE;

    // Convert messages to Gemini format with top-level systemInstruction so
    // Helium's implicit prefix cache sees a clean, stable system prefix.
    const { contents, systemInstruction } = this._convertToGeminiFormat(messages, systemPrompt);

    // Build generation config.
    // Per Gemini 3.x / 4.x guidance, sampling params (temperature/topP/topK/candidateCount)
    // are omitted so the model uses its tuned defaults.
    // maxOutputTokens is omitted entirely when unset and clamped to the model ceiling.
    const clampedMaxTokens = clampMaxOutputTokens(maxTokens);
    const generationConfig = {
      ...(clampedMaxTokens != null && { maxOutputTokens: clampedMaxTokens }),
    };

    if (thinkingModel && thinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel };
    }

    // Add structured output configuration if schema provided
    if (responseSchema) {
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseSchema = responseSchema;
    }

    const requestPayload = {
      ...(systemInstruction ? { systemInstruction } : {}),
      contents,
      generationConfig,
      safetySettings: [
        {
          category: 'HARM_CATEGORY_HARASSMENT',
          threshold: 'BLOCK_ONLY_HIGH',
        },
        {
          category: 'HARM_CATEGORY_HATE_SPEECH',
          threshold: 'BLOCK_ONLY_HIGH',
        },
        {
          category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT',
          threshold: 'BLOCK_ONLY_HIGH',
        },
        {
          category: 'HARM_CATEGORY_DANGEROUS_CONTENT',
          threshold: 'BLOCK_ONLY_HIGH',
        },
      ],
    };

    if (traceId) {
      llmTrace('LLMService', traceId, 'llm.direct.request.plan', {
        provider: 'gemini',
        mode: 'direct',
        model,
        messageCount: messages?.length || 0,
        maxTokens,
        hasSchema: !!responseSchema,
        thinkingLevel: thinkingLevel || 'default',
        requestContext,
      }, 'debug');
    }

    let lastError = null;
    const MAX_RATE_LIMIT_WAITS = 3; // Maximum times we'll wait for rate limits before failing
    let rateLimitWaitCount = 0;
    let attempt = 0;

    // Use while loop to avoid infinite loop from attempt-- going negative
    while (attempt < this.config.maxRetries) {
      let controller;
      let timeoutId;
      try {
        controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

        const response = await fetch(
          `${baseUrl}/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': this.config.apiKey,
            },
            body: JSON.stringify(requestPayload),
            signal: controller.signal,
          }
        );

        clearTimeout(timeoutId);

        // Handle rate limiting specifically (429 errors)
        if (response.status === 429) {
          rateLimitWaitCount++;
          if (rateLimitWaitCount > MAX_RATE_LIMIT_WAITS) {
            throw applicationError(
              `API rate limit exceeded after ${MAX_RATE_LIMIT_WAITS} waits. Please try again later or check your API quota.`,
              { status: 429, permanent: true }
            );
          }
          const retryAfterHeader = response.headers?.get?.('Retry-After');
          const parsedRetry = parseInt(retryAfterHeader || '60', 10);
          const retryAfter = Math.min(Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 60, 120);
          console.warn(`[LLMService] Rate limited (429), waiting ${retryAfter}s before retry (${rateLimitWaitCount}/${MAX_RATE_LIMIT_WAITS})...`);
          await this._sleep(retryAfter * 1000);
          continue;
        }

        // Handle quota exhaustion (403 with quota message)
        if (response.status === 403) {
          const errorData = await response.json().catch(() => ({}));
          const errorMessage = errorData.error?.message || '';
          if (errorMessage.toLowerCase().includes('quota') || errorMessage.toLowerCase().includes('limit')) {
            rateLimitWaitCount++;
            if (rateLimitWaitCount > MAX_RATE_LIMIT_WAITS) {
              throw applicationError(
                `API quota exhausted after ${MAX_RATE_LIMIT_WAITS} waits. Please check your API quota and try again later.`,
                { status: 403, permanent: true }
              );
            }
            console.warn(`[LLMService] API quota exhausted, waiting 60s before retry (${rateLimitWaitCount}/${MAX_RATE_LIMIT_WAITS})...`);
            await this._sleep(60000);
            continue;
          }
          throw applicationError(`Gemini API access denied: ${errorMessage || 'Forbidden'}`, { status: 403 });
        }

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          const errorMessage = errorData.error?.message || `HTTP ${response.status}`;
          throw applicationError(`Gemini API error: ${errorMessage}`, { status: response.status });
        }

        const data = await response.json();

        // Check for blocked prompt
        if (data.promptFeedback?.blockReason) {
          throw applicationError(`Content blocked: ${data.promptFeedback.blockReason}`, { permanent: true });
        }

        // Extract the generated text
        const candidate = data.candidates?.[0];
        if (!candidate) {
          throw applicationError('No response generated', { permanent: true });
        }

        const finishReason = candidate.finishReason;
        if (BLOCKED_FINISH_REASONS.has(finishReason)) {
          throw applicationError(`Response blocked (${finishReason})`, {
            details: { finishReason },
            permanent: true,
          });
        }

        // Check for truncated responses - this is critical for JSON responses
        const isTruncated = finishReason === 'MAX_TOKENS' || finishReason === 'LENGTH';

        const extracted = extractCandidateContent(candidate);
        let content = extracted.content;
        const thoughtSignature = extracted.thoughtSignature;

        if (!content) {
          throw applicationError(`Empty response from Gemini (finishReason ${finishReason || 'unknown'})`, {
            details: { finishReason: finishReason || 'unknown' },
            permanent: true,
          });
        }

        // If response was truncated and we expect JSON, try to repair it
        if (isTruncated && responseSchema) {
          console.warn(`[LLMService] Response truncated (${finishReason}), attempting JSON repair...`);
          content = this._repairTruncatedJson(content);
        }

        const usage = {
          promptTokens: data.usageMetadata?.promptTokenCount || 0,
          cachedTokens: data.usageMetadata?.cachedContentTokenCount || 0,
          completionTokens: data.usageMetadata?.candidatesTokenCount || 0,
          totalTokens: data.usageMetadata?.totalTokenCount || 0,
        };

        if (traceId) {
          llmTrace('LLMService', traceId, 'llm.direct.response.ok', {
            model,
            finishReason,
            isTruncated,
            contentLength: content?.length || 0,
            hasThoughtSignature: !!thoughtSignature,
            usage,
            requestContext,
          }, 'debug');
        }

        return {
          content,
          usage,
          model,
          finishReason,
          isTruncated,
          thoughtSignature,
        };
      } catch (error) {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }

        lastError = error;
        if (traceId) {
          llmTrace('LLMService', traceId, 'llm.direct.response.error', {
            model,
            attempt,
            error: error?.message,
            name: error?.name,
            requestContext,
          }, 'warn');
        }
        if (error.name === 'AbortError') {
          throw new Error('Request timed out');
        }
        if (error.isPermanent) {
          throw error;
        }
        attempt++;
        if (attempt < this.config.maxRetries) {
          await this._sleep(withJitter(Math.pow(2, attempt - 1) * 2000));
        }
      }
    }

    throw lastError || new Error('Failed to complete request');
  }

  /**
   * Read response.text() while honoring an AbortSignal so a stalled body read
   * cannot hang indefinitely after headers arrive.
   */
  _readResponseTextWithSignal(response, signal) {
    if (!signal) return response.text();
    if (signal.aborted) {
      const abortErr = new Error('Request timed out');
      abortErr.name = 'AbortError';
      abortErr.isTimeout = true;
      return Promise.reject(abortErr);
    }
    if (typeof signal.addEventListener !== 'function') {
      return response.text();
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        const abortErr = new Error('Request timed out');
        abortErr.name = 'AbortError';
        abortErr.isTimeout = true;
        reject(abortErr);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve()
        .then(() => response.text())
        .then(
          (text) => {
            signal.removeEventListener('abort', onAbort);
            resolve(text);
          },
          (err) => {
            signal.removeEventListener('abort', onAbort);
            reject(err);
          },
        );
    });
  }

  /**
   * Try SSE streaming using react-native-sse (XMLHttpRequest-based)
   * More reliable on Android than fetch-based streaming
   */
  async _trySSEStreaming(url, requestBody, headers, localRequestId, bodyReadStart, overallTimeoutMs = null) {
    if (typeof XMLHttpRequest === 'undefined') {
      const err = new Error('XMLHttpRequest is not defined');
      err.isTransportIncompatible = true;
      throw err;
    }

    return new Promise((resolve, reject) => {
      const chunks = [];
      let heartbeatCount = 0;
      let hasCompleted = false;
      let lastDataTime = Date.now();

      console.log(`[LLMService] [${localRequestId}] Starting SSE stream (react-native-sse)...`);

      const bodyStr = typeof requestBody === 'string' ? requestBody : JSON.stringify(requestBody);
      const sseHeaders = { ...headers, 'Accept': 'text/event-stream' };
      if (isWebRuntime()) {
        delete sseHeaders.Connection;
        delete sseHeaders.connection;
      }

      // react-native-sse supports POST with body via options
      const es = new EventSource(url, {
        method: 'POST',
        headers: sseHeaders,
        body: bodyStr,
        pollingInterval: 0, // Disable auto-reconnect - we handle retries ourselves
      });

      // Timeout if no data received for 90 seconds (tolerates proxy/network jitter while catching dead sockets)
      const SSE_IDLE_TIMEOUT_MS = 90000;
      const dataTimeout = setInterval(() => {
        const timeSinceData = Date.now() - lastDataTime;
        if (timeSinceData > SSE_IDLE_TIMEOUT_MS && !hasCompleted) {
          console.error(`[LLMService] [${localRequestId}] SSE timeout: no data for ${Math.round(timeSinceData/1000)}s`);
          cleanup();
          const timeoutErr = new Error(`SSE stream timeout: no data received for ${Math.round(SSE_IDLE_TIMEOUT_MS / 1000)} seconds`);
          timeoutErr.isTimeout = true;
          reject(timeoutErr);
        }
      }, 5000);

      // Overall deadline. The AbortController the caller sets up is never wired
      // into react-native-sse (it takes no signal and defaults its own timeout to
      // 0), and the only other guard is the 45s idle timer, which the proxy's
      // 10s heartbeats keep resetting forever. Without this a single stuck
      // generation could hold the player past the proxy's whole budget.
      const deadline = Number.isFinite(overallTimeoutMs) && overallTimeoutMs > 0
        ? setTimeout(() => {
            if (hasCompleted) return;
            console.error(`[LLMService] [${localRequestId}] SSE deadline reached after ${Math.round(overallTimeoutMs / 1000)}s`);
            cleanup();
            const timeoutErr = new Error('Request timed out');
            timeoutErr.name = 'AbortError';
            timeoutErr.isTimeout = true;
            reject(timeoutErr);
          }, overallTimeoutMs)
        : null;

      const cleanupHooks = [];
      const cleanup = () => {
        if (!hasCompleted) {
          hasCompleted = true;
          clearInterval(dataTimeout);
          if (deadline) clearTimeout(deadline);
          cleanupHooks.forEach((fn) => { try { fn(); } catch (_e) { /* best effort */ } });
          try {
            es.close();
          } catch (e) {
            // Ignore close errors
          }
        }
      };

      es.addEventListener('open', () => {
        console.log(`[LLMService] [${localRequestId}] SSE connection opened`);
        lastDataTime = Date.now();
      });

      es.addEventListener('message', (event) => {
        lastDataTime = Date.now();
        const data = event.data;

        if (!data) return;

        chunks.push(data);

        try {
          const parsed = JSON.parse(data);

          if (parsed.type === 'heartbeat') {
            heartbeatCount++;
            // Heartbeat logging is very spammy - only in verbose mode
            log.debug('LLMService', `[${localRequestId}] Heartbeat via SSE (${heartbeatCount})`);
          } else if (parsed.type === 'response' || parsed.success !== undefined) {
            // This is the actual response - resolve immediately!
            const elapsed = Date.now() - bodyReadStart;
            console.log(`[LLMService] [${localRequestId}] SSE response received at ${elapsed}ms, completing stream`);

            cleanup();

            // Build response text from all chunks including this one
            const responseText = chunks.join('\n');

            resolve({
              responseText,
              heartbeatCount,
              streamingMethod: 'sse',
              response: null,
            });
          } else if (parsed.type === 'error') {
            console.error(`[LLMService] [${localRequestId}] SSE error event: ${parsed.error}`);
            cleanup();
            reject(applicationError(parsed.error, {
              status: parsed.geminiStatus ?? null,
              details: parsed.details ?? null,
              permanent: parsed.permanent === true,
              retryAfter: parsed.retryAfter ?? null,
            }));
          }
        } catch (parseErr) {
          // Not JSON, just collect it - only log in verbose mode
          log.debug('LLMService', `[${localRequestId}] SSE raw data: ${data.substring(0, 100)}`);
        }
      });

      es.addEventListener('error', (event) => {
        if (hasCompleted) return;

        const elapsed = Date.now() - bodyReadStart;
        console.error(`[LLMService] [${localRequestId}] SSE error at ${elapsed}ms:`, event.message || event);

        cleanup();

        const status = event?.xhrStatus;
        if (typeof status === 'number' && status >= 400) {
          let parsed = null;
          try { parsed = JSON.parse(event.message); } catch (_e) { /* not JSON */ }
          reject(applicationError(parsed?.error || `Proxy HTTP ${status}`, {
            status: parsed?.geminiStatus ?? status,
            details: parsed?.details ?? (typeof event.message === 'string' ? event.message.slice(0, 200) : null),
            permanent: parsed?.permanent === true,
            retryAfter: parsed?.retryAfter ?? null,
          }));
          return;
        }

        reject(new Error(event.message || 'SSE connection error'));
      });

      let xhrWatch = setInterval(() => {
        const xhr = es?._xhr;
        if (!xhr) return;
        clearInterval(xhrWatch);
        xhrWatch = null;
        const onEnd = () => {
          if (hasCompleted) return;
          const elapsed = Date.now() - bodyReadStart;
          console.log(`[LLMService] [${localRequestId}] SSE stream ended at ${elapsed}ms without a response frame, ${heartbeatCount} heartbeats`);
          cleanup();
          const hasNonHeartbeatChunk = chunks.some((chunk) => {
            const trimmed = typeof chunk === 'string' ? chunk.trim() : '';
            if (!trimmed) return false;
            try {
              const p = JSON.parse(trimmed);
              return p.type !== 'heartbeat';
            } catch {
              return true;
            }
          });
          const responseText = chunks.join('\n');
          if (!hasNonHeartbeatChunk || !responseText.trim()) {
            reject(new Error('SSE stream ended without a response'));
            return;
          }
          resolve({
            responseText,
            heartbeatCount,
            streamingMethod: 'sse',
            response: null,
          });
        };
        try {
          xhr.addEventListener('loadend', onEnd);
        } catch (_e) {
          const prior = xhr.onloadend;
          xhr.onloadend = (...args) => { try { prior?.(...args); } finally { onEnd(); } };
        }
      }, 100);
      const clearXhrWatch = () => { if (xhrWatch) { clearInterval(xhrWatch); xhrWatch = null; } };
      cleanupHooks.push(clearXhrWatch);
    });
  }

  /**
   * Try to read response body using expo/fetch streaming (or response.text() on the
   * same HTTP response when ReadableStream is unsupported, avoiding duplicate upstream calls).
   */
  async _tryExpoFetchStreaming(url, requestBody, headers, signal, localRequestId, bodyReadStart) {
    console.log(`[LLMService] [${localRequestId}] Trying expo/fetch streaming...`);

    const bodyStr = typeof requestBody === 'string' ? requestBody : JSON.stringify(requestBody);

    // Use Headers object for cross-platform compatibility (Android and iOS)
    const headersObj = new Headers(headers);

    const response = await expoFetch(url, {
      method: 'POST',
      headers: headersObj,
      body: bodyStr,
      signal,
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      const headerRetry = response.headers?.get?.('Retry-After');
      throw applicationError(errBody.error || `Proxy HTTP ${response.status}`, {
        status: errBody.geminiStatus ?? response.status,
        details: errBody.details ?? response.statusText ?? null,
        permanent: errBody.permanent === true,
        retryAfter: errBody.retryAfter ?? (headerRetry ? parseInt(headerRetry, 10) : null),
      });
    }

    // Check if streaming is available; if not, read the already-fetched response via text()
    // without launching a duplicate request to the proxy.
    const reader = response.body?.getReader?.();
    if (!reader) {
      log.debug('LLMService', `[${localRequestId}] expo/fetch streaming unavailable, reading body with response.text()...`);
      const progressInterval = setInterval(() => {
        const elapsed = Date.now() - bodyReadStart;
        log.debug('LLMService', `[${localRequestId}] Still waiting for response body... (${Math.round(elapsed/1000)}s elapsed)`);
      }, 10000);
      try {
        const responseText = await this._readResponseTextWithSignal(response, signal);
        return {
          responseText,
          heartbeatCount: 0,
          streamingMethod: 'expoFetch-text',
          response,
        };
      } finally {
        clearInterval(progressInterval);
      }
    }

    console.log(`[LLMService] [${localRequestId}] expo/fetch streaming available, reading...`);

    const chunks = [];
    const decoder = new TextDecoder();
    let heartbeatCount = 0;
    const chunkTimeout = 90000; // 90s without data = timeout

    try {
      while (true) {
        let timeoutHandle;
        let onAbort = null;
        const readPromise = reader.read();
        const timeoutPromise = new Promise((_, reject) => {
          timeoutHandle = setTimeout(() => {
            const err = new Error('No data received for 90 seconds');
            err.isTimeout = true;
            reject(err);
          }, chunkTimeout);
          if (signal && typeof signal.addEventListener === 'function') {
            if (signal.aborted) {
              const abortErr = new Error('Request timed out');
              abortErr.name = 'AbortError';
              abortErr.isTimeout = true;
              reject(abortErr);
              return;
            }
            onAbort = () => {
              const abortErr = new Error('Request timed out');
              abortErr.name = 'AbortError';
              abortErr.isTimeout = true;
              reject(abortErr);
            };
            signal.addEventListener('abort', onAbort, { once: true });
          }
        });

        let result;
        try {
          result = await Promise.race([readPromise, timeoutPromise]);
        } finally {
          clearTimeout(timeoutHandle);
          if (onAbort && signal && typeof signal.removeEventListener === 'function') {
            signal.removeEventListener('abort', onAbort);
          }
        }

        const { done, value } = result;
        if (done) {
          const tail = decoder.decode();
          if (tail) chunks.push(tail);
          break;
        }

        const text = decoder.decode(value, { stream: true });
        chunks.push(text);

        if (text.includes('"type":"heartbeat"')) {
          heartbeatCount++;
          log.debug('LLMService', `[${localRequestId}] Heartbeat via expo/fetch (${heartbeatCount})`);
        }
      }

      const elapsed = Date.now() - bodyReadStart;
      log.debug('LLMService', `[${localRequestId}] expo/fetch complete: ${chunks.length} chunks, ${heartbeatCount} heartbeats in ${elapsed}ms`);

      return {
        responseText: chunks.join(''),
        heartbeatCount,
        streamingMethod: 'expoFetch',
        response,
      };
    } catch (streamError) {
      reader.cancel().catch(() => {});
      throw streamError;
    }
  }

  /**
   * Browser-native fetch transport for web (Platform.OS === 'web').
   * Avoids react-native-sse (which sets forbidden/CORS-breaking headers like
   * Connection, Cache-Control, and X-Requested-With and stalls behind buffering
   * dev proxies). Handles both streaming SSE and direct JSON responses cleanly.
   */
  async _tryWebFetch(url, requestBodyStr, headers, signal, localRequestId, bodyReadStart) {
    const safeHeaders = { ...headers };
    delete safeHeaders.Connection;
    delete safeHeaders.connection;

    const response = await fetch(url, {
      method: 'POST',
      headers: safeHeaders,
      body: requestBodyStr,
      signal,
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      const headerRetry = response.headers?.get?.('Retry-After');
      throw applicationError(errBody.error || `Proxy HTTP ${response.status}`, {
        status: errBody.geminiStatus ?? response.status,
        details: errBody.details ?? response.statusText ?? null,
        permanent: errBody.permanent === true,
        retryAfter: errBody.retryAfter ?? (headerRetry ? parseInt(headerRetry, 10) : null),
      });
    }

    const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
    const reader = contentType.includes('text/event-stream') ? response.body?.getReader?.() : null;

    if (!reader) {
      const responseText = await this._readResponseTextWithSignal(response, signal);
      return {
        responseText,
        heartbeatCount: 0,
        streamingMethod: 'web-fetch',
        response,
      };
    }

    const chunks = [];
    const decoder = new TextDecoder();
    let heartbeatCount = 0;
    let accumulated = '';
    const WEB_STREAM_IDLE_TIMEOUT_MS = 120000;

    try {
      while (true) {
        let timeoutHandle;
        let onAbort = null;
        const readPromise = reader.read();
        const timeoutPromise = new Promise((_, reject) => {
          timeoutHandle = setTimeout(() => {
            const err = new Error('Web stream idle timeout: no data received for 120 seconds');
            err.isTimeout = true;
            reject(err);
          }, WEB_STREAM_IDLE_TIMEOUT_MS);
          if (signal && typeof signal.addEventListener === 'function') {
            if (signal.aborted) {
              const abortErr = new Error('Request timed out');
              abortErr.name = 'AbortError';
              abortErr.isTimeout = true;
              reject(abortErr);
              return;
            }
            onAbort = () => {
              const abortErr = new Error('Request timed out');
              abortErr.name = 'AbortError';
              abortErr.isTimeout = true;
              reject(abortErr);
            };
            signal.addEventListener('abort', onAbort, { once: true });
          }
        });

        let result;
        try {
          result = await Promise.race([readPromise, timeoutPromise]);
        } finally {
          clearTimeout(timeoutHandle);
          if (onAbort && signal && typeof signal.removeEventListener === 'function') {
            signal.removeEventListener('abort', onAbort);
          }
        }

        const { done, value } = result;
        if (done) {
          const tail = decoder.decode();
          if (tail) {
            chunks.push(tail);
            accumulated += tail;
          }
          break;
        }

        const text = decoder.decode(value, { stream: true });
        chunks.push(text);
        accumulated += text;

        if (text.includes('"type":"heartbeat"')) {
          heartbeatCount++;
          log.debug('LLMService', `[${localRequestId}] Heartbeat via web-fetch (${heartbeatCount})`);
        }

        // Resolve promptly once a complete terminal SSE frame arrives even if a proxy holds the socket open.
        if (accumulated.includes('\n\n') && (accumulated.includes('"type":"response"') || accumulated.includes('"type":"error"') || accumulated.includes('"success":'))) {
          const frames = accumulated.split('\n\n');
          const completeFrames = frames.slice(0, -1);
          const hasTerminal = completeFrames.some((frame) => {
            const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
            if (!dataLine) return false;
            try {
              const parsed = JSON.parse(dataLine.substring(6));
              return parsed && (parsed.type === 'response' || parsed.type === 'error' || parsed.success !== undefined);
            } catch (_e) {
              return false;
            }
          });
          if (hasTerminal) {
            reader.cancel().catch(() => {});
            break;
          }
        }
      }

      const elapsed = Date.now() - bodyReadStart;
      log.debug('LLMService', `[${localRequestId}] web-fetch stream complete: ${chunks.length} chunks, ${heartbeatCount} heartbeats in ${elapsed}ms`);

      return {
        responseText: chunks.join(''),
        heartbeatCount,
        streamingMethod: 'web-fetch-stream',
        response,
      };
    } catch (streamError) {
      reader.cancel().catch(() => {});
      throw streamError;
    }
  }

  /**
   * Call Gemini API via secure Vercel Edge proxy
   * Used in production to keep API key secure
   */
  async _callViaProxy(messages, { model, maxTokens, systemPrompt, responseSchema, traceId, requestContext, cachedContent, thinkingLevel }) {
    let lastError = null;
    let attempt = 0;
    const MAX_RATE_LIMIT_WAITS = 3;
    const MAX_TIMEOUT_RETRIES = 1;
    let rateLimitWaits = 0;
    let timeoutRetries = 0;
    const operationStart = Date.now();
    const localRequestId = `llm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const isWeb = isWebRuntime();

    console.log(`[LLMService] [${localRequestId}] Starting: ${model}, ${messages.length} msgs${responseSchema ? ', structured' : ''}`);

    if (traceId) {
      llmTrace('LLMService', traceId, 'llm.proxy.request.plan', {
        provider: 'gemini',
        mode: 'proxy',
        model,
        messageCount: messages?.length || 0,
        maxTokens,
        hasSchema: !!responseSchema,
        thinkingLevel: thinkingLevel || 'default',
        localRequestId,
        requestContext,
      }, 'debug');
    }

    while (attempt < this.config.maxRetries) {
      let controller;
      let timeoutId;
      const attemptStart = Date.now();

      try {
        controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

        const headers = {
          'Content-Type': 'application/json',
          ...(!isWeb ? { 'Connection': 'keep-alive' } : {}),
        };

        if (this.config.appToken) {
          headers['X-App-Token'] = this.config.appToken;
        }

        if (attempt > 0) {
          console.log(`[LLMService] [${localRequestId}] Retry ${attempt + 1}/${this.config.maxRetries}...`);
        }

        if (traceId) {
          llmTrace('LLMService', traceId, 'llm.proxy.request.start', {
            attempt: attempt + 1,
            maxRetries: this.config.maxRetries,
            proxyHost: (() => { try { return new URL(this.config.proxyUrl).host; } catch (_e) { return 'unknown'; } })(),
            timeout: this.config.timeout,
            localRequestId,
            streaming: true,
          }, 'info');
        }

        const effectiveCachedContent = supportsExplicitCaching(model) ? cachedContent : undefined;

        const requestBody = {
          messages: messages.map((m) => ({
            role: m.role,
            content: m.content,
            ...(m.thoughtSignature ? { thoughtSignature: m.thoughtSignature } : {}),
          })),
          model,
          maxTokens: clampMaxOutputTokens(maxTokens) ?? undefined,
          systemPrompt,
          responseSchema,
          ...(effectiveCachedContent ? { cachedContent: effectiveCachedContent } : {}),
          thinkingLevel: normalizeThinkingLevel(thinkingLevel) ?? undefined,
          stream: true,
          clientTraceId: traceId || null,
          clientRequestContext: requestContext || null,
        };

        const requestBodyStr = JSON.stringify(requestBody);
        log.debug('LLMService', `[${localRequestId}] Request size: ${requestBodyStr.length} bytes, hasSchema: ${!!responseSchema}, hasCachedContent: ${!!effectiveCachedContent}`);

        const bodyReadStart = Date.now();
        let responseText;
        let heartbeatCount = 0;
        let streamingMethod = 'unknown';
        let response = null;

        if (isWeb) {
          // On web, use native browser fetch directly (no unsafe Connection header, no XHR SSE polyfill).
          const result = await this._tryWebFetch(
            this.config.proxyUrl,
            requestBodyStr,
            headers,
            controller.signal,
            localRequestId,
            bodyReadStart
          );
          responseText = result.responseText;
          heartbeatCount = result.heartbeatCount;
          streamingMethod = result.streamingMethod;
          response = result.response;
          clearTimeout(timeoutId);
        } else {
          // Method 1: Try react-native-sse (XMLHttpRequest-based, most reliable on Android)
          try {
            const result = await this._trySSEStreaming(
              this.config.proxyUrl,
              requestBody,
              headers,
              localRequestId,
              bodyReadStart,
              this.config.timeout
            );
            responseText = result.responseText;
            heartbeatCount = result.heartbeatCount;
            streamingMethod = result.streamingMethod;
            response = result.response;
            clearTimeout(timeoutId);
          } catch (sseError) {
            // Never fall through to Method 2/3 on application errors or deadline/AbortError timeouts
            // (falling through on timeout would launch a duplicate upstream Gemini call).
            if (sseError.isApplicationError || sseError.isTimeout || sseError.name === 'AbortError') {
              clearTimeout(timeoutId);
              throw sseError;
            }

            console.warn(`[LLMService] [${localRequestId}] SSE streaming failed: ${sseError.message}, trying expo/fetch...`);

            // Method 2: Try expo/fetch streaming (falls back to response.text() on the SAME
            // response when ReadableStream is unavailable, keeping timeoutId armed through body read).
            try {
              const result = await this._tryExpoFetchStreaming(
                this.config.proxyUrl,
                requestBody,
                headers,
                controller.signal,
                localRequestId,
                bodyReadStart
              );
              responseText = result.responseText;
              heartbeatCount = result.heartbeatCount;
              streamingMethod = result.streamingMethod;
              response = result.response;
              clearTimeout(timeoutId);
            } catch (expoError) {
              if (expoError.isApplicationError || expoError.isTimeout || expoError.name === 'AbortError') {
                clearTimeout(timeoutId);
                throw expoError;
              }

              console.warn(`[LLMService] [${localRequestId}] expo/fetch streaming failed: ${expoError.message}, using response.text() fallback...`);

              // Method 3: Fallback to expoFetch with response.text() (keep timeoutId armed until body read finishes)
              streamingMethod = 'expoFetch-text';

              const headersObj = new Headers(headers);
              response = await expoFetch(this.config.proxyUrl, {
                method: 'POST',
                headers: headersObj,
                body: requestBodyStr,
                signal: controller.signal,
              });

              if (!response.ok) {
                clearTimeout(timeoutId);
                const errBody = await response.json().catch(() => ({}));
                const headerRetry = response.headers?.get?.('Retry-After');
                throw applicationError(errBody.error || `Proxy HTTP ${response.status}`, {
                  status: errBody.geminiStatus ?? response.status,
                  details: errBody.details ?? response.statusText ?? null,
                  permanent: errBody.permanent === true,
                  retryAfter: errBody.retryAfter ?? (headerRetry ? parseInt(headerRetry, 10) : null),
                });
              }

              log.debug('LLMService', `[${localRequestId}] Response received (status=${response.status}), waiting for body...`);

              const progressInterval = setInterval(() => {
                const elapsed = Date.now() - bodyReadStart;
                log.debug('LLMService', `[${localRequestId}] Still waiting for response body... (${Math.round(elapsed/1000)}s elapsed)`);
              }, 10000);

              try {
                responseText = await this._readResponseTextWithSignal(response, controller.signal);
              } finally {
                clearInterval(progressInterval);
                clearTimeout(timeoutId);
              }
            }
          }
        }

        const networkTime = Date.now() - attemptStart;
        log.debug('LLMService', `[${localRequestId}] Body read complete via ${streamingMethod}: ${responseText.length} bytes in ${networkTime}ms`);

        // Parse response - supports SSE (data: {...}\n\n), plain JSON ({...}), and NDJSON ({...}\n)
        let data = null;
        let parsedHeartbeatCount = 0;

        const isSSE = streamingMethod !== 'sse'
          && responseText.split('\n').some((line) => line.startsWith('data: '));

        const handleParsedFrame = (parsed) => {
          if (parsed.type === 'heartbeat') {
            parsedHeartbeatCount++;
            return false;
          }
          if (parsed.type === 'error') {
            console.error(`[LLMService] [${localRequestId}] Proxy stream error: ${parsed.error}`);
            throw applicationError(parsed.error || 'Proxy returned error in stream', {
              status: parsed.geminiStatus ?? null,
              details: parsed.details ?? null,
              permanent: parsed.permanent === true,
              retryAfter: parsed.retryAfter ?? null,
            });
          }
          if (parsed.type === 'response' || parsed.success !== undefined) {
            data = parsed;
            return true;
          }
          return false;
        };

        if (isSSE) {
          const sseMessages = responseText.split('\n\n').filter(msg => msg.trim());
          for (const msg of sseMessages) {
            const lines = msg.split('\n');
            for (const line of lines) {
              if (line.startsWith('data: ')) {
                const jsonStr = line.substring(6);
                let parsed = null;
                try {
                  parsed = JSON.parse(jsonStr);
                } catch (_parseErr) {
                  console.warn(`[LLMService] [${localRequestId}] Failed to parse SSE data: ${jsonStr.substring(0, 100)}`);
                  continue;
                }
                if (handleParsedFrame(parsed)) break;
              }
            }
            if (data) break;
          }
        } else {
          let parsedWhole = false;
          try {
            const whole = JSON.parse(responseText);
            if (whole && typeof whole === 'object') {
              parsedWhole = true;
              handleParsedFrame(whole);
            }
          } catch (_wholeErr) {
            // Fall back to NDJSON line-by-line parsing below
          }
          if (!parsedWhole) {
            const lines = responseText.split('\n').filter(line => line.trim());
            for (const line of lines) {
              let parsed = null;
              try {
                parsed = JSON.parse(line);
              } catch (_parseErr) {
                console.warn(`[LLMService] [${localRequestId}] Failed to parse NDJSON line: ${line.substring(0, 100)}`);
                continue;
              }
              if (handleParsedFrame(parsed)) break;
            }
          }
        }

        if (parsedHeartbeatCount > heartbeatCount) {
          heartbeatCount = parsedHeartbeatCount;
        }

        // Handle rate limiting (check response status if available, or data.status)
        const httpStatus = response?.status || data?.httpStatus;
        if (httpStatus === 429) {
          rateLimitWaits += 1;
          if (rateLimitWaits > MAX_RATE_LIMIT_WAITS) {
            throw applicationError('Proxy rate limit exceeded', { status: 429, permanent: true });
          }
          const retryAfter = Math.min(Number(data?.retryAfter) || 60, 120);
          console.warn(`[LLMService] [${localRequestId}] Rate limited (429), waiting ${retryAfter}s before retry...`);
          if (traceId) {
            llmTrace('LLMService', traceId, 'llm.proxy.rate_limited', {
              retryAfter,
              attempt: attempt + 1,
              localRequestId,
            }, 'warn');
          }
          await this._sleep(retryAfter * 1000);
          continue;
        }

        if (response && !response.ok) {
          const errorMsg = data?.error || `Proxy error: ${response.status}`;
          const proxyRequestId = data?.requestId || 'unknown';
          console.error(`[LLMService] [${localRequestId}] Proxy error: ${errorMsg} (proxy requestId: ${proxyRequestId})`);
          if (traceId) {
            llmTrace('LLMService', traceId, 'llm.proxy.error', {
              status: response.status,
              error: errorMsg,
              proxyRequestId,
              attempt: attempt + 1,
              localRequestId,
            }, 'error');
          }
          throw applicationError(errorMsg, {
            status: data?.geminiStatus ?? response.status,
            details: data?.details ?? null,
            permanent: data?.permanent === true,
            retryAfter: data?.retryAfter ?? null,
          });
        }

        if (data && data.success && !data.content) {
          throw applicationError(
            `Proxy returned an empty response (finishReason ${data.finishReason || 'unknown'})`,
            { status: data.geminiStatus ?? null, permanent: true },
          );
        }
        if (!data || !data.success) {
          console.error(`[LLMService] [${localRequestId}] No valid response in stream`);
          throw applicationError(data?.error || 'No valid response received from proxy', {
            status: data?.geminiStatus ?? null,
            details: data?.details ?? null,
            permanent: data?.permanent === true,
            retryAfter: data?.retryAfter ?? null,
          });
        }

        const isTruncated = data.finishReason === 'MAX_TOKENS' ||
                           data.finishReason === 'LENGTH';

        let content = data.content || '';
        const contentLength = content.length;

        if (isTruncated && responseSchema) {
          console.warn(`[LLMService] [${localRequestId}] Truncated response, repairing JSON...`);
          content = this._repairTruncatedJson(content);
        }

        let jsonValid = true;
        if (responseSchema && content) {
          try {
            JSON.parse(content);
          } catch (parseErr) {
            jsonValid = false;
            console.warn(`[LLMService] [${localRequestId}] JSON invalid - StoryGenerationService will repair`);
          }
        }

        const totalTime = Date.now() - operationStart;
        const thoughtSignature = data.thoughtSignature || null;
        console.log(`[LLMService] [${localRequestId}] Complete via ${streamingMethod}: ${totalTime}ms, ${contentLength} chars${heartbeatCount > 0 ? `, ${heartbeatCount} heartbeats` : ''}${!jsonValid ? ' (needs repair)' : ''}${thoughtSignature ? ' (has thought signature)' : ''}`);

        if (traceId) {
          llmTrace('LLMService', traceId, 'llm.proxy.response.ok', {
            model,
            finishReason: data.finishReason || 'STOP',
            isTruncated,
            contentLength: content?.length || 0,
            proxyRequestId: data.requestId,
            timing: data.timing,
            totalTimeMs: totalTime,
            attempt: attempt + 1,
            localRequestId,
            heartbeatCount,
            streamingMethod,
            hasThoughtSignature: !!thoughtSignature,
            requestContext,
          }, 'debug');
        }

        return {
          content,
          usage: data.usage || {},
          model,
          finishReason: data.finishReason || 'STOP',
          isTruncated,
          requestId: data.requestId,
          timing: data.timing,
          thoughtSignature,
        };

      } catch (error) {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }

        lastError = error;
        const attemptTime = Date.now() - attemptStart;

        if (traceId) {
          llmTrace('LLMService', traceId, 'llm.proxy.response.error', {
            model,
            attempt: attempt + 1,
            attemptTimeMs: attemptTime,
            error: error?.message,
            name: error?.name,
            localRequestId,
            requestContext,
          }, 'warn');
        }

        if (error.name === 'AbortError') {
          console.error(`[LLMService] [${localRequestId}] Request timed out after ${attemptTime}ms (timeout: ${this.config.timeout}ms)`);
          if (traceId) {
            llmTrace('LLMService', traceId, 'llm.proxy.timeout', {
              timeoutMs: this.config.timeout,
              attemptTimeMs: attemptTime,
              attempt: attempt + 1,
              localRequestId,
            }, 'error');
          }
          throw new Error('Request timed out');
        }

        if (error.isApplicationError && error.geminiStatus === 429) {
          rateLimitWaits += 1;
          if (rateLimitWaits > MAX_RATE_LIMIT_WAITS) {
            console.error(`[LLMService] [${localRequestId}] Rate limited ${rateLimitWaits} times; giving up.`);
            throw error;
          }
          const rawRetry = error.retryAfter ?? error.details?.retryAfter;
          const retryAfter = Math.min(Number(rawRetry) || 60, 120);
          console.warn(`[LLMService] [${localRequestId}] Rate limited (429), waiting ${retryAfter}s (${rateLimitWaits}/${MAX_RATE_LIMIT_WAITS})...`);
          await this._sleep(retryAfter * 1000);
          continue;
        }

        if (error.isPermanent) {
          console.error(`[LLMService] [${localRequestId}] Permanent API error (${error.geminiStatus}), not retrying: ${error.message}${error.details ? ` — ${error.details}` : ''}`);
          if (traceId) {
            llmTrace('LLMService', traceId, 'llm.proxy.permanent_error', {
              status: error.geminiStatus,
              error: error.message,
              details: error.details || null,
              localRequestId,
            }, 'error');
          }
          throw error;
        }

        if (error.isTimeout) {
          timeoutRetries += 1;
          if (timeoutRetries > MAX_TIMEOUT_RETRIES) {
            console.error(`[LLMService] [${localRequestId}] Stream timed out ${timeoutRetries} times after ${attemptTime}ms; stopping to prevent retry storm.`);
            if (traceId) {
              llmTrace('LLMService', traceId, 'llm.proxy.timeout', {
                timeoutMs: this.config.timeout,
                attemptTimeMs: attemptTime,
                attempt: attempt + 1,
                timeoutRetries,
                localRequestId,
              }, 'error');
            }
            throw error;
          }
        }

        attempt++;
        if (attempt < this.config.maxRetries) {
          // Longer backoff for mobile network resilience: 2s, 4s, 8s, 16s
          const backoffDelay = withJitter(Math.pow(2, attempt - 1) * 2000);
          console.warn(`[LLMService] [${localRequestId}] Attempt ${attempt} failed after ${attemptTime}ms: ${error.message}. Retrying in ${backoffDelay/1000}s...`);
          if (traceId) {
            llmTrace('LLMService', traceId, 'llm.proxy.retry', {
              attempt: attempt + 1,
              maxRetries: this.config.maxRetries,
              backoffMs: backoffDelay,
              previousError: error.message,
              localRequestId,
            }, 'warn');
          }
          await this._sleep(backoffDelay);

          // Re-check network connectivity before retry
          const isOnline = await this.checkOnline();
          if (!isOnline) {
            console.warn(`[LLMService] [${localRequestId}] Device offline before retry, waiting additional 5s...`);
            await this._sleep(5000);
          }
        } else {
          console.error(`[LLMService] [${localRequestId}] All ${this.config.maxRetries} attempts failed. Last error: ${error.message}`);
          if (traceId) {
            llmTrace('LLMService', traceId, 'llm.proxy.all_retries_exhausted', {
              totalAttempts: this.config.maxRetries,
              lastError: error.message,
              localRequestId,
            }, 'error');
          }
        }
      }
    }

    const totalTime = Date.now() - operationStart;
    console.error(`[LLMService] [${localRequestId}] Request failed after ${totalTime}ms and ${this.config.maxRetries} attempts`);
    throw lastError || new Error('Failed to complete proxy request');
  }

  /**
   * Convert standard messages format to Gemini format with top-level systemInstruction.
   * Keeping systemInstruction separate from contents preserves Gemini 4 Helium's
   * automatic durable implicit prefix cache.
   */
  _convertToGeminiFormat(messages, systemPrompt) {
    const contents = [];
    let systemText = systemPrompt || '';

    const nonSystemMessages = (messages || []).filter((m) => {
      if (m.role === 'system') {
        systemText = systemText ? `${systemText}\n\n${m.content}` : m.content;
        return false;
      }
      return true;
    });

    for (let i = 0; i < nonSystemMessages.length; i++) {
      const msg = nonSystemMessages[i];
      const part = { text: msg.content };
      if (msg.thoughtSignature) {
        part.thoughtSignature = msg.thoughtSignature;
      }

      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [part],
      });
    }

    if (contents.length === 0 && systemText) {
      contents.push({
        role: 'user',
        parts: [{ text: systemText }],
      });
      return { contents, systemInstruction: null };
    }

    return {
      contents,
      systemInstruction: systemText ? { parts: [{ text: systemText }] } : null,
    };
  }

  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Attempt to repair truncated JSON responses using a LIFO stack for nested
   * braces and brackets so structures like `{"options":[{"key":"1A"` close as `}]}`.
   */
  _repairTruncatedJson(content) {
    if (!content || typeof content !== 'string') {
      return content;
    }

    let json = content.trim();

    try {
      JSON.parse(json);
      return json;
    } catch {
      // Continue with repair
    }

    const scanStructure = (str) => {
      const stack = [];
      let inString = false;
      let escapeNext = false;

      for (let i = 0; i < str.length; i++) {
        const char = str[i];
        if (escapeNext) {
          escapeNext = false;
          continue;
        }
        if (char === '\\' && inString) {
          escapeNext = true;
          continue;
        }
        if (char === '"') {
          inString = !inString;
          continue;
        }
        if (!inString) {
          if (char === '{' || char === '[') {
            stack.push(char);
          } else if (char === '}' && stack[stack.length - 1] === '{') {
            stack.pop();
          } else if (char === ']' && stack[stack.length - 1] === '[') {
            stack.pop();
          }
        }
      }
      return { stack, inString, escapeNext };
    };

    let state = scanStructure(json);

    if (state.inString) {
      // Strip a dangling trailing backslash so our closing quote isn't escaped.
      if (state.escapeNext) {
        json = json.slice(0, -1);
      }
      json += '"';
      state = scanStructure(json);
    }

    // Remove dangling colons or incomplete trailing property keys before closing.
    json = json.replace(/,\s*$/, '');
    if (/:\s*$/.test(json)) {
      json = json.replace(/,?\s*"[^"]*"\s*:\s*$/, '');
    } else if (/,\s*"[^"]*"\s*$/.test(json)) {
      json = json.replace(/,\s*"[^"]*"\s*$/, '');
    }

    // Re-scan after trimming so the LIFO stack matches the cleaned string.
    state = scanStructure(json);
    for (let i = state.stack.length - 1; i >= 0; i--) {
      json = json.replace(/,\s*$/, '');
      json += state.stack[i] === '{' ? '}' : ']';
    }

    // Final cleanup: remove trailing commas before closing brackets/braces
    json = json.replace(/,(\s*[\]}])/g, '$1');

    // Verify the repaired JSON is valid and has required content
    try {
      const parsed = JSON.parse(json);

      // Validate required fields exist and have meaningful content
      const validationIssues = [];

      // Check for branchingNarrative field (most critical)
      if (!parsed.branchingNarrative?.opening?.text) {
        validationIssues.push('Missing branchingNarrative.opening.text field');
      } else if (parsed.branchingNarrative.opening.text.length < 200) {
        validationIssues.push(`Opening text too short after repair: ${parsed.branchingNarrative.opening.text.length} chars`);
      }

      // Check for title field
      if (!parsed.title || parsed.title.length < 3) {
        validationIssues.push('Missing or invalid title field');
      }

      // If this appears to be a decision point, check decision structure
      // Decision points have stricter requirements - truncation here is critical
      if (parsed.decision) {
        if (!parsed.decision.intro) {
          validationIssues.push('Decision missing intro');
          // Try to add a placeholder intro if missing
          parsed.decision.intro = 'A critical choice lies ahead.';
        }
        if (!parsed.decision.optionA?.title) {
          validationIssues.push('Decision missing optionA title');
          // Create placeholder optionA if missing
          if (!parsed.decision.optionA) parsed.decision.optionA = {};
          parsed.decision.optionA.key = 'A';
          parsed.decision.optionA.title = 'Take direct action';
          parsed.decision.optionA.focus = 'Prioritizes immediate resolution. Risks escalation.';
        }
        if (!parsed.decision.optionA?.focus) {
          validationIssues.push('Decision optionA missing focus');
          parsed.decision.optionA.focus = 'Prioritizes decisive action. Risks unforeseen consequences.';
        }
        if (!parsed.decision.optionB?.title) {
          validationIssues.push('Decision missing optionB title');
          // Create placeholder optionB if missing
          if (!parsed.decision.optionB) parsed.decision.optionB = {};
          parsed.decision.optionB.key = 'B';
          parsed.decision.optionB.title = 'Proceed with caution';
          parsed.decision.optionB.focus = 'Prioritizes careful approach. Risks losing momentum.';
        }
        if (!parsed.decision.optionB?.focus) {
          validationIssues.push('Decision optionB missing focus');
          parsed.decision.optionB.focus = 'Prioritizes careful analysis. Risks delay.';
        }
        // Re-serialize with repaired decision
        json = JSON.stringify(parsed);
      }

      // Log any validation issues as warnings (don't fail the repair)
      if (validationIssues.length > 0) {
        console.warn('[LLMService] JSON repair succeeded but with issues:', validationIssues);
      } else {
        console.log('[LLMService] JSON repair successful with all required fields');
      }

      return json;
    } catch (error) {
      console.warn('[LLMService] JSON repair failed, returning original:', error.message);
      // Return original content and let the parser handle the fallback
      return content;
    }
  }

  /**
   * Truncate text to the last complete sentence
   */
  _truncateToLastSentence(text) {
    if (!text) return '';

    // Find the last sentence-ending punctuation
    const lastPeriod = text.lastIndexOf('.');
    const lastExclamation = text.lastIndexOf('!');
    const lastQuestion = text.lastIndexOf('?');

    const lastEnd = Math.max(lastPeriod, lastExclamation, lastQuestion);

    if (lastEnd > text.length * 0.5) {
      // Only truncate if we're keeping at least half the content
      return text.substring(0, lastEnd + 1);
    }

    return text;
  }

  // ========== CONTEXT CACHING METHODS ==========

  /**
   * Initialize cache storage (load existing caches from AsyncStorage)
   */
  async _initializeCacheStorage() {
    if (this.cacheInitialized) return;

    try {
      const stored = await AsyncStorage.getItem(CACHE_STORAGE_KEY);
      if (stored) {
        const cacheData = JSON.parse(stored);
        // Only restore non-expired caches
        const now = Date.now();
        for (const [key, value] of Object.entries(cacheData)) {
          const expireTime = new Date(value.expireTime).getTime();
          if (expireTime > now) {
            this.caches.set(key, value);
          } else {
            log.debug('LLMService', `Cache expired during load: ${key}`);
          }
        }
        log.debug('LLMService', `Loaded ${this.caches.size} active caches from storage`);
      }
    } catch (error) {
      console.warn('[LLMService] Failed to load cache storage:', error);
    }

    this.cacheInitialized = true;
  }

  /**
   * Save cache registry to AsyncStorage
   */
  async _saveCacheStorage() {
    try {
      const cacheData = Object.fromEntries(this.caches);
      await AsyncStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cacheData));
    } catch (error) {
      console.warn('[LLMService] Failed to save cache storage:', error);
    }
  }

  /**
   * Create a new cache for static content
   * @param {Object} config - Cache configuration
   * @param {string} config.key - Unique cache key
   * @param {string} config.model - Model to use
   * @param {string} config.systemInstruction - System prompt
   * @param {string} config.content - Static content to cache
   * @param {string} config.ttl - Time to live (e.g., '3600s' for 1 hour)
   * @param {Object} config.metadata - Optional metadata for cache identification
   * @returns {Promise<Object>} Cache object with name and expireTime
   */
  async createCache({ key, model, systemInstruction, content, ttl = '3600s', metadata = {} }) {
    const effectiveModel = model || this.config.model || GEMINI_MODEL;
    if (!supportsExplicitCaching(effectiveModel)) {
      log.debug('LLMService', `Skipping explicit createCache("${key}"): ${effectiveModel} uses automatic durable implicit prefix caching.`);
      return null;
    }

    await this._initializeCacheStorage();

    // Check if cache already exists and is valid
    const existing = this.caches.get(key);
    if (existing) {
      const expireTime = new Date(existing.expireTime).getTime();
      if (expireTime > Date.now()) {
        log.debug('LLMService', `♻️ Reusing existing cache: ${key}`);
        return existing;
      } else {
        log.debug('LLMService', `Cache expired, creating new: ${key}`);
      }
    }

    log.debug('LLMService', `🔧 Creating new cache: ${key} (ttl: ${ttl})`);

    try {
      let cache;

      if (this.config.proxyUrl) {
        log.debug('LLMService', 'Creating cache via proxy');

        const headers = {
          'Content-Type': 'application/json',
        };

        if (this.config.appToken) {
          headers['X-App-Token'] = this.config.appToken;
        }

        const response = await fetch(this.config.proxyUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            operation: 'createCache',
            cacheKey: key,
            model: effectiveModel,
            systemInstruction,
            content,
            ttl,
          }),
        });

        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(`Cache creation failed: ${response.status} - ${error.error || error.details || 'Unknown error'}`);
        }

        const result = await response.json();
        cache = result.cache;

      } else {
        log.debug('LLMService', 'Creating cache via direct API');

        const baseUrl = this.config.baseUrl || GEMINI_API_BASE;

        const response = await fetch(`${baseUrl}/cachedContents`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.config.apiKey,
          },
          body: JSON.stringify({
            model: `models/${effectiveModel}`,
            system_instruction: {
              parts: [{ text: systemInstruction }],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: content }],
              },
            ],
            ttl,
            display_name: key,
          }),
        });

        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(`Cache creation failed: ${response.status} - ${error.error?.message || 'Unknown error'}`);
        }

        cache = await response.json();
      }

      const cacheInfo = {
        name: cache.name,
        expireTime: cache.expireTime,
        createTime: cache.createTime,
        updateTime: cache.updateTime,
        key,
        model: effectiveModel,
        metadata,
      };

      this.caches.set(key, cacheInfo);
      await this._saveCacheStorage();

      log.debug('LLMService', `✅ Cache created: ${cache.name} (expires: ${cache.expireTime}, tokens: ${cache.usageMetadata?.totalTokenCount || 'unknown'})`);

      return cacheInfo;
    } catch (error) {
      console.error('[LLMService] Failed to create cache:', error);
      throw error;
    }
  }

  /**
   * Get cache by key
   * @param {string} key - Cache key
   * @returns {Object|null} Cache info or null if not found/expired
   */
  async getCache(key) {
    if (!supportsExplicitCaching(this.config.model || GEMINI_MODEL)) {
      return null;
    }

    await this._initializeCacheStorage();

    const cache = this.caches.get(key);
    if (!cache) return null;

    const expireTime = new Date(cache.expireTime).getTime();
    const CACHE_SAFETY_MARGIN_MS = 120000;
    if (expireTime - CACHE_SAFETY_MARGIN_MS <= Date.now()) {
      console.log(`[LLMService] Cache expired: ${key}`);
      this.caches.delete(key);
      await this._saveCacheStorage();
      return null;
    }

    return cache;
  }

  async _cacheLifecycleRequest(operation, cache, ttl) {
    if (this.config.proxyUrl) {
      const headers = { 'Content-Type': 'application/json' };
      if (this.config.appToken) headers['X-App-Token'] = this.config.appToken;
      const response = await fetch(this.config.proxyUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({ operation, name: cache.name, ...(ttl ? { ttl } : {}) }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(`Cache ${operation} failed: ${response.status} - ${error.error || error.details || 'Unknown error'}`);
      }
      const result = await response.json().catch(() => ({}));
      return result?.cache || null;
    }

    const baseUrl = this.config.baseUrl || GEMINI_API_BASE;
    const isDelete = operation === 'deleteCache';
    const response = await fetch(`${baseUrl}/${cache.name}`, {
      method: isDelete ? 'DELETE' : 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.config.apiKey,
      },
      ...(isDelete ? {} : { body: JSON.stringify({ ttl }) }),
    });
    if (!response.ok && !(isDelete && response.status === 404)) {
      const error = await response.json().catch(() => ({}));
      throw new Error(`Cache ${operation} failed: ${response.status} - ${error.error?.message || 'Unknown error'}`);
    }
    return isDelete ? null : await response.json().catch(() => null);
  }

  async updateCache(key, ttl) {
    await this._initializeCacheStorage();

    const cache = this.caches.get(key);
    if (!cache) {
      throw new Error(`Cache not found: ${key}`);
    }

    try {
      const updated = await this._cacheLifecycleRequest('updateCache', cache, ttl);
      if (updated) {
        cache.expireTime = updated.expireTime;
        cache.updateTime = updated.updateTime;
      }

      this.caches.set(key, cache);
      await this._saveCacheStorage();

      console.log(`[LLMService] ✅ Cache updated: ${cache.name}, new expiry: ${cache.expireTime}`);
    } catch (error) {
      console.error('[LLMService] Failed to update cache:', error);
      throw error;
    }
  }

  async deleteCache(key) {
    await this._initializeCacheStorage();

    const cache = this.caches.get(key);
    if (!cache) {
      console.warn(`[LLMService] Cache not found for deletion: ${key}`);
      return;
    }

    try {
      await this._cacheLifecycleRequest('deleteCache', cache);
    } catch (error) {
      console.warn('[LLMService] Cache deletion warning:', error.message);
    }

    this.caches.delete(key);
    await this._saveCacheStorage();
    console.log(`[LLMService] ✅ Cache deleted: ${key}`);
  }

  async listCaches() {
    await this._initializeCacheStorage();
    return Array.from(this.caches.values());
  }

  async cleanExpiredCaches() {
    await this._initializeCacheStorage();

    const now = Date.now();
    const expired = [];

    for (const [key, cache] of this.caches.entries()) {
      const expireTime = new Date(cache.expireTime).getTime();
      if (expireTime <= now) {
        expired.push(key);
      }
    }

    for (const key of expired) {
      await this.deleteCache(key);
    }

    console.log(`[LLMService] Cleaned ${expired.length} expired caches`);
  }

  /**
   * Generate content using cached context (legacy explicit caching only;
   * Gemini 4 Helium uses automatic durable implicit prefix caching via complete()).
   */
  async completeWithCache({ cacheKey, dynamicPrompt, options = {}, priorMessages = [] }) {
    await this.init();

    if (!this.isConfigured()) {
      throw new Error('LLM Service not configured. Please set a Gemini API key.');
    }

    const isOnline = await this.checkOnline();
    if (!isOnline) {
      const error = new Error('OFFLINE: No internet connection. Story generation requires network access. Please check your connection and try again.');
      error.isOffline = true;
      error.canRetry = true;
      throw error;
    }

    const model = options.model || this.config.model || GEMINI_MODEL;
    if (!supportsExplicitCaching(model)) {
      throw new Error(`Explicit cached context is not supported on ${model}; use complete() for automatic implicit prefix caching.`);
    }

    await this._initializeCacheStorage();

    const cache = await this.getCache(cacheKey);
    if (!cache) {
      throw new Error(`Cache not found or expired: ${cacheKey}`);
    }

    log.debug('LLMService', `🎯 Generating with cache: ${cacheKey}`);

    if (this.config.proxyUrl) {
      log.debug('LLMService', 'Using proxy mode for cached generation');

      const messages = [...priorMessages, { role: 'user', content: dynamicPrompt }];

      const response = await this._rateLimitedRequest(() => this._callViaProxy(
        messages,
        {
          model,
          maxTokens: clampMaxOutputTokens(options.maxTokens) || 8192,
          systemPrompt: null,
          responseSchema: options.responseSchema,
          cachedContent: cache.name,
          thinkingLevel: options.thinkingLevel,
          traceId: options.traceId,
          requestContext: options.requestContext,
        }
      ));

      this._logCachedTokenUsage({
        promptTokenCount: response.usage.promptTokens,
        cachedContentTokenCount: response.usage.cachedTokens,
        candidatesTokenCount: response.usage.completionTokens,
        totalTokenCount: response.usage.totalTokens,
      }, cacheKey);

      return response;
    }

    log.debug('LLMService', 'Using direct mode for cached generation');

    const thinkingModel = isThinkingModel(model);
    const generationConfig = {
      maxOutputTokens: clampMaxOutputTokens(options.maxTokens) || 8192,
    };

    const cachedThinkingLevel = normalizeThinkingLevel(options.thinkingLevel);
    if (thinkingModel && cachedThinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel: cachedThinkingLevel };
    }

    if (options.responseSchema) {
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseSchema = options.responseSchema;
    }

    const baseUrl = this.config.baseUrl || GEMINI_API_BASE;

    const contents = [];
    for (const msg of priorMessages) {
      const parts = [{ text: msg.content }];
      if (msg.thoughtSignature) {
        parts[0].thoughtSignature = msg.thoughtSignature;
      }
      contents.push({ role: msg.role === 'assistant' ? 'model' : 'user', parts });
    }
    contents.push({ role: 'user', parts: [{ text: dynamicPrompt }] });

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

      const response = await fetch(
        `${baseUrl}/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.config.apiKey,
          },
          body: JSON.stringify({
            cached_content: cache.name,
            contents,
            generationConfig,
            safetySettings: [
              { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
              { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
              { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
              { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
            ],
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeoutId);

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw applicationError(`Generation failed: ${response.status} - ${error.error?.message || 'Unknown error'}`, { status: response.status });
      }

      const data = await response.json();
      const candidate = data.candidates?.[0];
      if (!candidate) {
        throw applicationError('No candidate in response', { permanent: true });
      }

      const { content, thoughtSignature } = extractCandidateContent(candidate);
      const usage = data.usageMetadata || {};

      this._logCachedTokenUsage(usage, cacheKey);

      return {
        content,
        model: data.modelVersion || model,
        finishReason: candidate.finishReason,
        isTruncated: candidate.finishReason === 'MAX_TOKENS',
        usage: {
          promptTokens: usage.promptTokenCount || 0,
          cachedTokens: usage.cachedContentTokenCount || 0,
          completionTokens: usage.candidatesTokenCount || 0,
          totalTokens: usage.totalTokenCount || 0,
        },
        thoughtSignature,
      };
    } catch (error) {
      console.error('[LLMService] Cached generation failed:', error);
      throw error;
    }
  }

  /**
   * Generate a graphic-novel panel image using Gemini Nano Banana 3 (gemini-nano-banana-3).
   * Supports both proxy mode (`operation: 'generateImage'`) and direct dev mode (`x-goog-api-key`).
   *
   * @param {Object} params
   * @param {string} params.prompt - Art direction prompt
   * @param {Array<{mimeType?: string, data: string}>} [params.referenceImages] - Up to 6 reference sheets
   * @param {string} [params.aspectRatio='3:4'] - '3:4', '4:3', '16:9', '9:16', '1:1'
   * @param {string} [params.imageSize='1K'] - '1K', '2K', '4K'
   * @param {('minimal'|'medium'|'high')} [params.thinkingLevel='minimal']
   * @param {string} [params.model] - Defaults to GEMINI_IMAGE_MODEL ('gemini-nano-banana-3')
   * @param {string|null} [params.traceId]
   * @returns {Promise<{mimeType: string, base64: string, model: string, usage: Object}>}
   */
  async generateImage({
    prompt,
    referenceImages = [],
    aspectRatio = '3:4',
    imageSize = '1K',
    thinkingLevel = 'minimal',
    model = GEMINI_IMAGE_MODEL,
    traceId = null,
  } = {}) {
    await this.init();

    if (!this.isConfigured()) {
      throw new Error('LLM Service not configured. Please set a Gemini API key or proxy URL.');
    }

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      throw applicationError('Image generation requires a non-empty prompt', { status: 400, permanent: true });
    }

    const isOnline = await this.checkOnline();
    if (!isOnline) {
      const error = new Error('OFFLINE: No internet connection for panel illustration.');
      error.isOffline = true;
      error.canRetry = true;
      throw error;
    }

    const normalizedThinking = normalizeImageThinkingLevel(thinkingLevel) || 'minimal';
    const trimmedRefs = Array.isArray(referenceImages)
      ? referenceImages
          .filter((img) => img && typeof img.data === 'string' && img.data.length > 0)
          .slice(0, 6)
          .map((img) => ({ mimeType: img.mimeType || 'image/jpeg', data: img.data }))
      : [];

    return this._rateLimitedRequest(() => this._geminiGenerateImage({
      prompt: prompt.trim(),
      referenceImages: trimmedRefs,
      aspectRatio,
      imageSize,
      thinkingLevel: normalizedThinking,
      model: model || GEMINI_IMAGE_MODEL,
      traceId,
    }));
  }

  async _geminiGenerateImage({ prompt, referenceImages, aspectRatio, imageSize, thinkingLevel, model, traceId }) {
    const IMAGE_TIMEOUT_MS = 90000;
    const maxAttempts = 2;
    let lastError = null;

    const extractRetryAfter = (response, errBody) => {
      if (errBody && Number.isFinite(Number(errBody.retryAfter)) && Number(errBody.retryAfter) > 0) {
        return Number(errBody.retryAfter);
      }
      const headerVal = response?.headers?.get?.('Retry-After');
      if (headerVal) {
        const parsed = parseInt(headerVal, 10);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
      return null;
    };

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let controller;
      let timeoutId;
      try {
        controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);

        if (this.config.proxyUrl) {
          const headers = { 'Content-Type': 'application/json' };
          if (this.config.appToken) {
            headers['X-App-Token'] = this.config.appToken;
          }

          const response = await fetch(this.config.proxyUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              operation: 'generateImage',
              model,
              prompt,
              referenceImages,
              aspectRatio,
              imageSize,
              thinkingLevel,
              clientTraceId: traceId || null,
            }),
            signal: controller.signal,
          });

          if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            clearTimeout(timeoutId);
            throw applicationError(errBody.error || `Image proxy HTTP ${response.status}`, {
              status: errBody.geminiStatus ?? response.status,
              details: errBody.details ?? null,
              permanent: errBody.permanent === true,
              retryAfter: extractRetryAfter(response, errBody),
            });
          }

          const result = await response.json();
          clearTimeout(timeoutId);
          const imageBase64 = result?.base64 || result?.data;
          if (!result?.success || !imageBase64) {
            throw applicationError(result?.error || 'Proxy returned no image data', {
              status: result?.geminiStatus ?? null,
              permanent: result?.permanent === true,
            });
          }

          return {
            mimeType: result.mimeType || 'image/jpeg',
            base64: imageBase64,
            model: result.model || model,
            usage: result.usage || {},
          };
        }

        // Direct mode (development)
        const baseUrl = this.config.baseUrl || GEMINI_API_BASE;
        const parts = [
          ...referenceImages.map((img) => ({
            inlineData: {
              mimeType: img.mimeType || 'image/jpeg',
              data: img.data,
            },
          })),
          { text: prompt },
        ];

        const response = await fetch(
          `${baseUrl}/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': this.config.apiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts }],
              generationConfig: {
                responseModalities: ['IMAGE'],
                imageConfig: {
                  aspectRatio,
                  imageSize,
                },
                thinkingConfig: {
                  thinkingLevel,
                },
              },
              safetySettings: SAFETY_SETTINGS,
            }),
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          const errBody = await response.json().catch(() => ({}));
          clearTimeout(timeoutId);
          throw applicationError(
            `Gemini image API error: ${errBody.error?.message || `HTTP ${response.status}`}`,
            {
              status: response.status,
              retryAfter: extractRetryAfter(response, errBody),
            }
          );
        }

        const data = await response.json();
        clearTimeout(timeoutId);
        if (data.promptFeedback?.blockReason) {
          throw applicationError(`Image blocked: ${data.promptFeedback.blockReason}`, { permanent: true });
        }

        const candidate = data.candidates?.[0];
        if (!candidate) {
          throw applicationError('No image candidate returned', { permanent: true });
        }
        if (BLOCKED_FINISH_REASONS.has(candidate.finishReason)) {
          throw applicationError(`Image generation blocked (${candidate.finishReason})`, { permanent: true });
        }

        const candidateParts = candidate.content?.parts || [];
        // Always skip thought parts — Nano Banana 3 may emit intermediate thought images.
        const imagePart = candidateParts.find((p) => p && p.thought !== true && p.inlineData?.data);
        if (!imagePart) {
          throw applicationError('No image returned by Gemini Nano Banana 3', { permanent: true });
        }

        const usage = data.usageMetadata || {};
        return {
          mimeType: imagePart.inlineData.mimeType || 'image/jpeg',
          base64: imagePart.inlineData.data,
          model,
          usage: {
            promptTokens: usage.promptTokenCount || 0,
            completionTokens: usage.candidatesTokenCount || 0,
            totalTokens: usage.totalTokenCount || 0,
          },
        };
      } catch (error) {
        if (timeoutId) clearTimeout(timeoutId);
        lastError = error;
        if (error.name === 'AbortError') {
          throw new Error('Image generation timed out');
        }
        if (error.isPermanent) {
          throw error;
        }
        if (attempt + 1 < maxAttempts) {
          const retryAfterSec = Number(error.retryAfter);
          const delayMs = error.geminiStatus === 429 && Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec, 60) * 1000
            : (error.geminiStatus === 429 ? withJitter(5000) : withJitter(1500));
          await this._sleep(delayMs);
        }
      }
    }

    throw lastError || new Error('Failed to generate comic panel');
  }

  /**
   * Log token usage with cache metrics (Gemini 4 Helium pricing: 95% implicit cache discount).
   */
  _logCachedTokenUsage(usage, cacheKey) {
    const promptTokens = usage.promptTokenCount || 0;
    const cachedTokens = usage.cachedContentTokenCount || 0;
    const newTokens = promptTokens - cachedTokens;
    const outputTokens = usage.candidatesTokenCount || 0;
    const totalTokens = usage.totalTokenCount || 0;

    const cacheHitRate = promptTokens > 0 ? ((cachedTokens / promptTokens) * 100).toFixed(1) : '0.0';

    const INPUT_RATE = 1.50 / 1_000_000;   // $1.50 per 1M input tokens
    const CACHED_RATE = 0.075 / 1_000_000; // $0.075 per 1M cached tokens (95% discount)
    const OUTPUT_RATE = 7.50 / 1_000_000;  // $7.50 per 1M output tokens

    const newTokensCost = newTokens * INPUT_RATE;
    const cachedTokensCost = cachedTokens * CACHED_RATE;
    const outputTokensCost = outputTokens * OUTPUT_RATE;
    const totalCost = newTokensCost + cachedTokensCost + outputTokensCost;

    const noCacheCost = promptTokens * INPUT_RATE + outputTokensCost;
    const savings = noCacheCost - totalCost;

    log.debug('LLMService', `📊 Token Usage (${cacheKey}): ${totalTokens.toLocaleString()} total, ${cacheHitRate}% cached, $${totalCost.toFixed(4)} cost, $${savings.toFixed(4)} saved`);
  }
}

// Singleton instance
export const llmService = new LLMService();
export default llmService;
