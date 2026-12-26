/**
 * Lightweight crash/error visibility — the floor under "no crash reporter".
 *
 * Captures uncaught JS errors and unhandled promise rejections into a small
 * persisted ring buffer (AsyncStorage), so production failures are diagnosable
 * after the fact instead of vanishing into console.error. This is deliberately
 * dependency-free; when a real reporter (e.g. Sentry) is added, point
 * `recordError` at it and everything already flows through here.
 *
 * Fully defensive: every entry point is wrapped so the reporter itself can
 * never crash the app or break tests.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { analytics } from './AnalyticsService';

const STORAGE_KEY = '@dead_letters/error_log';
const MAX_ENTRIES = 20;

let installed = false;
let writeChain = Promise.resolve();
let webRejectionHandler = null;
let startupCheckTimer = null;

const serialize = (error) => {
  try {
    if (error instanceof Error) {
      return { message: error.message, stack: String(error.stack || '').split('\n').slice(0, 12).join('\n') };
    }
    return { message: typeof error === 'string' ? error : JSON.stringify(error)?.slice(0, 500) || 'unknown', stack: null };
  } catch (_e) {
    return { message: 'unserializable error', stack: null };
  }
};

/** Append an error to the persisted ring buffer. Never throws. */
export function recordError(error, { fatal = false, source = 'manual', componentStack = null } = {}) {
  const cleanComponentStack = typeof componentStack === 'string' && componentStack.trim()
    ? componentStack.trim().split('\n').slice(0, 12).join('\n')
    : null;
  const entry = {
    ...serialize(error),
    ...(cleanComponentStack ? { componentStack: cleanComponentStack } : {}),
    fatal: !!fatal,
    source,
    at: new Date().toISOString(),
  };
  // Also surface through the analytics sink (no-op without a configured key) so
  // production failure rates are visible in the same place as the funnels.
  try {
    analytics.logEvent('app_error', {
      message: entry.message,
      source,
      fatal: !!fatal,
      ...(cleanComponentStack ? { hasComponentStack: true } : {}),
    });
  } catch (_e) { /* never recurse */ }
  // Serialize writes so concurrent errors can't clobber each other's read-modify-write.
  writeChain = writeChain
    .then(async () => {
      let list = [];
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          list = Array.isArray(parsed) ? parsed : [];
        } catch (_parseErr) {
          // Self-heal corrupt JSON so future error logs are not permanently dropped.
          list = [];
          try { await AsyncStorage.removeItem(STORAGE_KEY); } catch (_rmErr) { /* noop */ }
        }
      }
      const next = [entry, ...list].slice(0, MAX_ENTRIES);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    })
    .catch(() => {});
  return writeChain;
}

/** The recent persisted errors (newest first). Never throws; [] on any failure. */
export async function getRecentErrors() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    try {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) return list;
    } catch (_parseErr) {
      // Corrupt JSON — clear so subsequent writes succeed cleanly.
    }
    try { await AsyncStorage.removeItem(STORAGE_KEY); } catch (_rmErr) { /* noop */ }
    return [];
  } catch (_e) {
    return [];
  }
}

export async function clearRecentErrors() {
  try { await AsyncStorage.removeItem(STORAGE_KEY); } catch (_e) { /* noop */ }
}

/**
 * Install the global handlers (idempotent). Call once at app start. Chains the
 * previous handler so default crash behavior (dev redbox, native crash) is kept.
 */
export function installGlobalErrorReporting() {
  if (installed) return;
  installed = true;

  // Uncaught JS errors (the RN global handler).
  try {
    const ErrorUtils = global.ErrorUtils;
    const prev = ErrorUtils?.getGlobalHandler?.();
    ErrorUtils?.setGlobalHandler?.((error, isFatal) => {
      recordError(error, { fatal: !!isFatal, source: 'uncaught' });
      if (typeof prev === 'function') prev(error, isFatal);
    });
  } catch (_e) { /* reporter must never break startup */ }

  // Unhandled promise rejections (RN's promise polyfill tracker, when present).
  try {
    // eslint-disable-next-line global-require
    const tracking = require('promise/setimmediate/rejection-tracking');
    tracking.enable({
      // RN's own default. With this true every rejection was recorded the moment
      // it was created, including ones handled a tick later, so the ring buffer
      // filled with non-errors and pushed real crashes out of it.
      allRejections: false,
      onUnhandled: (_id, error) => { recordError(error, { source: 'unhandledrejection' }); },
      onHandled: () => {},
    });
  } catch (_e) { /* Hermes without the polyfill — skip silently */ }

  // Unhandled promise rejections on Web (browser / Expo Web).
  try {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      webRejectionHandler = (event) => {
        const reason = event && 'reason' in event ? event.reason : event;
        recordError(reason, { source: 'unhandledrejection' });
      };
      window.addEventListener('unhandledrejection', webRejectionHandler);
    }
  } catch (_e) { /* non-browser environment */ }

  // Defer reading AsyncStorage until after synchronous module import completes
  // so boot never hits native storage before the runtime bridge is ready.
  startupCheckTimer = setTimeout(() => {
    startupCheckTimer = null;
    getRecentErrors()
      .then((errors) => {
        if (errors.length) {
          console.warn(`[ErrorReporting] ${errors.length} stored error(s) from previous sessions; latest: ${errors[0]?.message}`);
        }
      })
      .catch(() => {});
  }, 0);
  if (startupCheckTimer && typeof startupCheckTimer.unref === 'function') {
    startupCheckTimer.unref();
  }
}

/** Remove Web listener and reset installation state (useful in tests/teardown). */
export function uninstallGlobalErrorReporting() {
  if (startupCheckTimer) {
    clearTimeout(startupCheckTimer);
    startupCheckTimer = null;
  }
  try {
    if (webRejectionHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('unhandledrejection', webRejectionHandler);
    }
  } catch (_e) { /* noop */ }
  webRejectionHandler = null;
  installed = false;
}
