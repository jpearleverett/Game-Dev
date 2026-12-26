/**
 * Daily on-ramp notification (§8.1): a once-a-day local reminder that "the
 * Under-Map stirred overnight" — the habit hook that brings the player back to
 * trace the day's drifting fragment.
 *
 * Fully defensive: every call is wrapped so a denied permission, the web
 * platform, or an unavailable native module degrades to a silent no-op rather
 * than crashing the app. Scheduling is idempotent (we cancel our own reminder
 * before re-scheduling), keyed by a stable identifier.
 */
import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';

/**
 * ⚠️ expo-notifications is imported LAZILY and must stay that way.
 *
 * Importing it AT ALL crashes the app in Expo Go on Android. The throw is not
 * in any function this service calls — it is a module-scope side effect:
 * `DevicePushTokenAutoRegistration.fx.js` registers a global push-token
 * subscription when it loads (line ~78, `addPushTokenListener(...)` guarded
 * only by the native module existing), `index.js` re-exports from that module,
 * and `addPushTokenListener` calls `warnOfExpoGoPushUsage()`, which THROWS on
 * Android in Expo Go because remote push was removed from Expo Go in SDK 53.
 *
 * So a static `import * as Notifications from 'expo-notifications'` red-screens
 * at boot with "[runtime not ready]" before a single pixel renders — even
 * though this game only ever uses LOCAL notifications and never touches push.
 *
 * Deferring the require means the offending module never evaluates during
 * bundle startup. In Expo Go on Android we skip it entirely and every function
 * below degrades to the same silent no-op it already had for a denied
 * permission: the player loses the reminder and the unlock verdict, and keeps
 * the whole game. A development build has no such restriction and gets both.
 */
let notificationsModule = null;
let notificationsResolved = false;

function getNotifications() {
  if (notificationsResolved) return notificationsModule;
  notificationsResolved = true;
  notificationsModule = null;

  if (Platform.OS === 'web') return null;
  try {
    if (Platform.OS === 'android' && isRunningInExpoGo()) return null;
  } catch (_e) {
    // If we cannot even tell, fall through: the require below is guarded too.
  }
  try {
    // eslint-disable-next-line global-require
    notificationsModule = require('expo-notifications');
  } catch (_e) {
    // Any import-time failure degrades to "notifications unavailable".
    notificationsModule = null;
  }
  return notificationsModule;
}

/** True when local notifications can actually be scheduled on this runtime. */
export function notificationsAvailable() {
  return !!getNotifications();
}

const REMINDER_ID = 'undermap-daily-stir';
const DEFAULT_HOUR = 9; // 9am local
const DEFAULT_MINUTE = 0;

const NOTIF_BODY = 'The Under-Map stirred overnight — a thread has surfaced. Trace it.';
const CHANNEL_ID = 'undermap';

let scheduledThisSession = false;
let channelReady = false;

/**
 * Android needs a notification channel before anything it schedules will be
 * shown at all. Nothing created one, so on Android 8+ every reminder this
 * service scheduled landed in the default channel or was dropped outright.
 * Idempotent and defensive, like everything else here.
 */
async function ensureChannel() {
  if (Platform.OS !== 'android' || channelReady) return;
  const Notifications = getNotifications();
  if (!Notifications) return;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'The Under-Map',
      importance: Notifications.AndroidImportance?.HIGH ?? 4,
      vibrationPattern: [0, 200, 120, 200],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC,
    });
    channelReady = true;
  } catch (_e) {
    // Channel API unavailable — scheduling still degrades to a no-op below.
  }
}

/** Ask for permission once; resolves false on any error / web / denial. */
async function ensurePermission() {
  if (Platform.OS === 'web') return false;
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
    const settings = await Notifications.getPermissionsAsync();
    const provisional = Notifications.IosAuthorizationStatus?.PROVISIONAL;
    if (settings.granted || (provisional !== undefined && settings.ios?.status === provisional)) {
      return true;
    }
    if (settings.canAskAgain === false) return false;
    const req = await Notifications.requestPermissionsAsync();
    return !!req.granted;
  } catch (_e) {
    return false;
  }
}

/**
 * Schedule (or re-schedule) the daily reminder. Safe to call repeatedly; only
 * the first successful call per session does real work.
 * @returns {Promise<boolean>} whether a reminder is now scheduled.
 */
export async function scheduleDailyStirReminder({ hour = DEFAULT_HOUR, minute = DEFAULT_MINUTE, force = false } = {}) {
  if (Platform.OS === 'web') return false;
  if (scheduledThisSession && !force) return true;
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
    const ok = await ensurePermission();
    if (!ok) return false;
    await ensureChannel();
    // Clear any prior copy of our reminder so we never stack duplicates.
    await cancelDailyStirReminder();
    await Notifications.scheduleNotificationAsync({
      identifier: REMINDER_ID,
      content: {
        title: 'Dead Letters',
        body: NOTIF_BODY,
        data: { kind: 'daily-stir' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes?.DAILY ?? 'daily',
        hour,
        minute,
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
      },
    });
    scheduledThisSession = true;
    return true;
  } catch (_e) {
    return false;
  }
}

/** Cancel our daily reminder (e.g. when the player opts out). Never throws. */
export async function cancelDailyStirReminder() {
  if (Platform.OS === 'web') return;
  const Notifications = getNotifications();
  if (!Notifications) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
  } catch (_e) {
    // Not scheduled / unavailable — nothing to do.
  }
  scheduledThisSession = false;
}

// ---------------------------------------------------------------------------
// Chapter-unlock verdict notification: the strongest re-entry hook the game has
// is not "next chapter available" — it's the VERDICT on the player's own sealed
// reading. Fired once at nextStoryUnlockAt. Same defensive posture as above.
// ---------------------------------------------------------------------------

const UNLOCK_ID = 'undermap-chapter-unlock';

/**
 * Schedule the one-shot "the city answers" notification for the unlock moment.
 * Re-scheduling replaces any prior copy. No-op for past/invalid times.
 * @returns {Promise<boolean>} whether it is now scheduled.
 */
export async function scheduleUnlockNotification(unlockAtIso, beliefText = null) {
  if (Platform.OS === 'web') return false;
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
    const at = new Date(unlockAtIso);
    if (!Number.isFinite(at.getTime()) || at.getTime() <= Date.now()) return false;
    const ok = await ensurePermission();
    if (!ok) return false;
    await ensureChannel();
    await cancelUnlockNotification();
    const belief = String(beliefText || '').trim();
    await Notifications.scheduleNotificationAsync({
      identifier: UNLOCK_ID,
      content: {
        title: 'The Under-Map has answered',
        body: belief
          ? `Your reading — “${belief}” — is about to be tested. The next chapter is open.`
          : 'The next chapter is open. Pick up the trail.',
        data: { kind: 'chapter-unlock' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes?.DATE ?? 'date',
        date: at,
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
      },
    });
    return true;
  } catch (_e) {
    return false;
  }
}

/** Cancel the unlock notification (unlock consumed early, bribe, campaign end). */
export async function cancelUnlockNotification() {
  if (Platform.OS === 'web') return;
  const Notifications = getNotifications();
  if (!Notifications) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(UNLOCK_ID);
  } catch (_e) {
    // Not scheduled / unavailable — nothing to do.
  }
}

/**
 * Listen for the player OPENING the app from one of our notifications — the
 * measurement that tells us whether the verdict hook actually brings people
 * back. `onOpen({ kind })` receives the notification's data.kind. Returns an
 * unsubscribe fn; safe no-op on web / unavailable module.
 */
export function installNotificationOpenListener(onOpen) {
  if (Platform.OS === 'web' || typeof onOpen !== 'function') return () => {};
  const Notifications = getNotifications();
  if (!Notifications) return () => {};
  try {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      try {
        const kind = response?.notification?.request?.content?.data?.kind || 'unknown';
        onOpen({ kind });
      } catch (_e) { /* never crash on a tap */ }
    });
    // The listener only sees taps that arrive while the app is running. A tap
    // that COLD-STARTS the app is delivered before anything subscribes, so the
    // one notification the retention hooks exist to be opened from was the one
    // open never recorded. Ask for it explicitly, once.
    Notifications.getLastNotificationResponseAsync?.()
      .then((response) => {
        if (!response) return;
        const kind = response?.notification?.request?.content?.data?.kind || 'unknown';
        onOpen({ kind, coldStart: true });
      })
      .catch(() => {});
    return () => { try { sub.remove(); } catch (_e) { /* noop */ } };
  } catch (_e) {
    return () => {};
  }
}
