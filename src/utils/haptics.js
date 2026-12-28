/**
 * Throttled, reduced-motion-aware, web-safe haptic feedback utilities.
 *
 * - Prevents haptic queue overflow by rate-limiting calls (80ms window).
 * - Honors `reducedMotion` globally via `setHapticsReducedMotion(flag)`.
 * - No-ops cleanly on Web (`Platform.OS === 'web'`) and guarantees every
 *   `expo-haptics` call swallows synchronous throws and async rejections.
 */
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

// Minimum interval between haptic feedback (ms)
const HAPTIC_THROTTLE_MS = 80;
const FEEDBACK_LOG_CAP = 200;

// Track last haptic time and reducedMotion preference
let lastHapticTime = 0;
let reducedMotionEnabled = false;

/**
 * Append a lightweight, read-only feedback telemetry entry into
 * `globalThis.__DL_FEEDBACK_LOG__` (ring buffer capped at 200 entries).
 */
export function recordFeedbackEvent(type, name) {
  try {
    if (typeof globalThis === 'undefined') return;
    if (!Array.isArray(globalThis.__DL_FEEDBACK_LOG__)) {
      globalThis.__DL_FEEDBACK_LOG__ = [];
    }
    const log = globalThis.__DL_FEEDBACK_LOG__;
    log.push({ ts: Date.now(), type, name });
    if (log.length > FEEDBACK_LOG_CAP) {
      log.splice(0, log.length - FEEDBACK_LOG_CAP);
    }
  } catch (_) {
    // Never allow telemetry ring buffer issues to affect gameplay
  }
}

const getImpactStyles = () => ({
  light: Haptics?.ImpactFeedbackStyle?.Light ?? 'light',
  medium: Haptics?.ImpactFeedbackStyle?.Medium ?? 'medium',
  heavy: Haptics?.ImpactFeedbackStyle?.Heavy ?? 'heavy',
});

const getNotificationTypes = () => ({
  success: Haptics?.NotificationFeedbackType?.Success ?? 'success',
  warning: Haptics?.NotificationFeedbackType?.Warning ?? 'warning',
  error: Haptics?.NotificationFeedbackType?.Error ?? 'error',
});

function isWebPlatform() {
  return Platform?.OS === 'web';
}

function safeInvoke(fn) {
  if (isWebPlatform()) return;
  try {
    const maybePromise = fn();
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch(() => {});
    }
  } catch (_) {
    // Ignore unsupported platform/device haptic errors
  }
}

function canTriggerHaptic() {
  if (reducedMotionEnabled) return false;
  const now = Date.now();
  if (now - lastHapticTime >= HAPTIC_THROTTLE_MS) {
    lastHapticTime = now;
    return true;
  }
  return false;
}

function resolveImpactStyle(style) {
  const styles = getImpactStyles();
  if (!style) return styles.light;
  if (typeof style === 'string') {
    const key = style.toLowerCase();
    if (key in styles) return styles[key];
  }
  return style;
}

function resolveImpactName(style) {
  const styles = getImpactStyles();
  if (!style) return 'light';
  if (style === styles.heavy) return 'heavy';
  if (style === styles.medium) return 'medium';
  if (style === styles.light) return 'light';
  const key = String(style).toLowerCase();
  return key === 'heavy' || key === 'medium' || key === 'light' ? key : 'light';
}

function resolveNotificationType(type) {
  const types = getNotificationTypes();
  if (!type) return types.success;
  if (typeof type === 'string') {
    const key = type.toLowerCase();
    if (key in types) return types[key];
  }
  return type;
}

function resolveNotificationName(type) {
  const types = getNotificationTypes();
  if (!type) return 'success';
  if (type === types.error) return 'error';
  if (type === types.warning) return 'warning';
  if (type === types.success) return 'success';
  const key = String(type).toLowerCase();
  return key === 'error' || key === 'warning' || key === 'success' ? key : 'success';
}

/**
 * Sync the global reduced-motion preference (wired from App.js).
 * When enabled, haptic vibrations are cleanly suppressed.
 */
export function setHapticsReducedMotion(flag) {
  reducedMotionEnabled = Boolean(flag);
}

/**
 * Returns whether haptics are currently suppressed by reducedMotion.
 */
export function isHapticsReducedMotion() {
  return reducedMotionEnabled;
}

/**
 * Throttled selection haptic feedback
 * Use for tap/selection feedback
 */
export function triggerSelection() {
  if (!canTriggerHaptic()) return;
  recordFeedbackEvent('haptic', 'selection');
  safeInvoke(() => Haptics.selectionAsync());
}

/**
 * Throttled impact haptic feedback
 * Use for button presses and impacts
 */
export function triggerImpact(style) {
  if (!canTriggerHaptic()) return;
  const resolved = resolveImpactStyle(style);
  recordFeedbackEvent('haptic', `impact:${resolveImpactName(resolved)}`);
  safeInvoke(() => Haptics.impactAsync(resolved));
}

/**
 * Throttled notification haptic feedback
 * Use for success/warning/error notifications
 */
export function triggerNotification(type) {
  if (!canTriggerHaptic()) return;
  const resolved = resolveNotificationType(type);
  recordFeedbackEvent('haptic', `notification:${resolveNotificationName(resolved)}`);
  safeInvoke(() => Haptics.notificationAsync(resolved));
}

export function triggerLight() {
  triggerImpact(getImpactStyles().light);
}

export function triggerMedium() {
  triggerImpact(getImpactStyles().medium);
}

export function triggerHeavy() {
  triggerImpact(getImpactStyles().heavy);
}

export function triggerSuccess() {
  triggerNotification(getNotificationTypes().success);
}

export function triggerWarning() {
  triggerNotification(getNotificationTypes().warning);
}

export function triggerError() {
  triggerNotification(getNotificationTypes().error);
}

// Legacy aliases kept for backwards compatibility across existing callers
export function selectionHaptic() {
  triggerSelection();
}

export function impactHaptic(style) {
  triggerImpact(style);
}

export function notificationHaptic(type) {
  triggerNotification(type);
}

/**
 * Force notification haptic feedback (bypasses throttle, still honors reducedMotion & Web safety).
 * Use sparingly for critical feedback that must always fire.
 */
export function forceNotificationHaptic(type) {
  if (reducedMotionEnabled) return;
  lastHapticTime = Date.now();
  const resolved = resolveNotificationType(type);
  recordFeedbackEvent('haptic', `notification:${resolveNotificationName(resolved)}`);
  safeInvoke(() => Haptics.notificationAsync(resolved));
}

// Re-export haptic types for convenience
export { Haptics };
