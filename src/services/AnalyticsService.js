import { Platform, AppState } from 'react-native';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Analytics with a real (optional) sink: a dependency-free PostHog-compatible
// HTTP transport. With no POSTHOG_API_KEY configured everything degrades to the
// old local facade — the game NEVER blocks on analytics, and every network call
// is fire-and-forget + fully defensive. Retention is an empirical game: this is
// what makes the funnels (first session, gate returns, probe economy, clarity)
// tunable against data instead of vibes.

const DISTINCT_ID_KEY = '@dead_letters/analytics_id';
const FLUSH_INTERVAL_MS = 20000;
const FLUSH_TIMEOUT_MS = 10000;
const FLUSH_BATCH_SIZE = 25;
const MAX_BUFFER = 200; // hard cap so a dead network can't grow memory forever

export class AnalyticsService {
  constructor() {
    this.initialized = false;
    this.queue = [];
    this.userId = null;
    this.userProperties = {};
    // Remote sink state. IMPORTANT: no config reads here — the constructor runs
    // at module load ("runtime not ready"), where touching expo-constants can
    // crash the app before anything renders. Config is read lazily in init().
    this.apiKey = null;
    this.host = 'https://us.i.posthog.com';
    this.distinctId = null;
    this._distinctIdPromise = null;
    this.buffer = [];
    this.flushTimer = null;
    this._appStateSub = null;
  }

  _readRemoteConfig() {
    // Defensive to the point of paranoia: analytics must never crash the game.
    try {
      const extra = (Constants?.expoConfig || Constants?.manifest || {})?.extra || {};
      const key = extra.posthogApiKey;
      this.apiKey = typeof key === 'string' && key.trim().length ? key.trim() : null;
      const host = extra.posthogHost;
      this.host = (typeof host === 'string' && host.trim().length ? host.trim() : 'https://us.i.posthog.com')
        .replace(/\/+$/, '');
    } catch (_e) {
      this.apiKey = null;
      this.host = 'https://us.i.posthog.com';
    }
  }

  init() {
    if (this.initialized) return;

    let deviceInfo = {};
    try {
      deviceInfo = {
        deviceModel: Device.modelName,
        osVersion: Device.osVersion,
        manufacturer: Device.manufacturer
      };
    } catch (_e) { /* device info is nice-to-have */ }

    this.setUserProperties(deviceInfo);
    this._readRemoteConfig();

    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.log(`[Analytics] Initialized (remote sink: ${this.apiKey ? 'PostHog' : 'none'})`);
    }
    this.initialized = true;
    this.flushQueue();

    if (this.apiKey) {
      this._ensureDistinctId();
      if (!this.flushTimer) {
        this.flushTimer = setInterval(() => { this._flushRemote(); }, FLUSH_INTERVAL_MS);
        if (this.flushTimer && typeof this.flushTimer.unref === 'function') {
          this.flushTimer.unref();
        }
      }
      if (!this._appStateSub) {
        try {
          if (AppState && typeof AppState.addEventListener === 'function') {
            this._appStateSub = AppState.addEventListener('change', (nextState) => {
              if (nextState === 'inactive' || nextState === 'background') {
                this._flushRemote();
              }
            });
          }
        } catch (_e) { /* AppState unavailable in some test environments */ }
      }
    }
  }

  destroy() {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this._appStateSub) {
      try { this._appStateSub.remove?.(); } catch (_e) { /* noop */ }
      this._appStateSub = null;
    }
    if (this.apiKey && this.buffer.length) {
      this._flushRemote();
    }
    this.initialized = false;
  }

  async _ensureDistinctId() {
    if (this.distinctId) return this.distinctId;
    if (this._distinctIdPromise) return this._distinctIdPromise;

    this._distinctIdPromise = (async () => {
      try {
        let id = await AsyncStorage.getItem(DISTINCT_ID_KEY);
        if (!id) {
          id = `dl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
          await AsyncStorage.setItem(DISTINCT_ID_KEY, id);
        }
        this.distinctId = id;
      } catch (_e) {
        this.distinctId = `dl_session_${Math.random().toString(36).slice(2, 10)}`;
      }
      return this.distinctId;
    })();

    try {
      return await this._distinctIdPromise;
    } finally {
      this._distinctIdPromise = null;
    }
  }

  _enqueueRemote(eventName, properties) {
    if (!this.apiKey) return;
    this.buffer.push({
      event: eventName,
      properties: { ...properties, $lib: 'dead-letters' },
      timestamp: new Date().toISOString(),
    });
    if (this.buffer.length > MAX_BUFFER) this.buffer = this.buffer.slice(-MAX_BUFFER);
    if (this.buffer.length >= FLUSH_BATCH_SIZE) this._flushRemote();
  }

  async _flushRemote() {
    if (!this.apiKey || !this.buffer.length) return;
    const batch = this.buffer.splice(0, this.buffer.length);
    let controller = null;
    let timeoutId = null;
    try {
      const distinctId = await this._ensureDistinctId();
      if (typeof AbortController === 'function') {
        controller = new AbortController();
        timeoutId = setTimeout(() => {
          try { controller.abort(); } catch (_e) { /* noop */ }
        }, FLUSH_TIMEOUT_MS);
        if (timeoutId && typeof timeoutId.unref === 'function') timeoutId.unref();
      }
      const response = await fetch(`${this.host}/batch/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: this.apiKey,
          batch: batch.map((e) => ({ ...e, distinct_id: distinctId })),
        }),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!response || !response.ok) {
        const status = response?.status;
        const isPermanentClientError =
          typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429;
        if (!isPermanentClientError) {
          this.buffer = [...batch, ...this.buffer].slice(-MAX_BUFFER);
        }
      }
    } catch (_e) {
      // Network failure / timeout: requeue (bounded) and try again on the next flush.
      this.buffer = [...batch, ...this.buffer].slice(-MAX_BUFFER);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  identify(userId, properties = {}) {
    this.userId = userId;
    this.userProperties = { ...this.userProperties, ...properties };
    this.logEvent('user_identified', { userId, ...properties });
  }

  setUserProperties(properties) {
    this.userProperties = { ...this.userProperties, ...properties };
  }

  logEvent(eventName, params = {}) {
    if (!this.initialized) {
      this.queue.push({ eventName, params });
      if (this.queue.length > MAX_BUFFER) {
        this.queue = this.queue.slice(-MAX_BUFFER);
      }
      return;
    }

    // Explicit event params take precedence over ambient userProperties/platform.
    const properties = {
      ...this.userProperties,
      platform: Platform.OS,
      ...params,
    };

    this._enqueueRemote(eventName, properties);
    if (__DEV__) {
      // console.log(`[Analytics Event]: ${eventName}`, JSON.stringify(params, null, 2));
    }
  }

  flushQueue() {
    const pending = this.queue.splice(0, this.queue.length);
    pending.forEach(({ eventName, params }) => {
      this.logEvent(eventName, params);
    });
  }

  // Specific Game Events
  logLevelStart(caseId, mode, pathKey = 'ROOT') {
    this.logEvent('level_start', { caseId, mode, pathKey });
  }

  logLevelComplete(caseId, mode, attemptsUsed, success, pathKey = 'ROOT') {
    this.logEvent('level_complete', {
      caseId,
      mode,
      attemptsUsed,
      success,
      result: success ? 'solved' : 'failed',
      pathKey
    });
  }

  logDecision(caseId, decisionKey) {
    this.logEvent('story_decision', { caseId, decisionKey });
  }

  logWordSelected(word, isCorrect) {
    this.logEvent('word_selected', { word, isCorrect });
  }

  logScreenView(screenName) {
      this.logEvent('screen_view', { screen_name: screenName });
  }
}

export const analytics = new AnalyticsService();
