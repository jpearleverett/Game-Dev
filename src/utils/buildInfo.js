/**
 * Native-only build / OTA diagnostic badge helper.
 *
 * Strictly returns `null` on Web (`Platform.OS === 'web'`) so web builds
 * never expose build/version labels, while native iOS/Android test devices
 * clearly display which build or EAS OTA update is active.
 */
import { Platform } from 'react-native';

export const DEFAULT_BUILD_TAG = 'W20-B20';

function safeLoadExpoConstants() {
  try {
    // eslint-disable-next-line global-require
    const mod = require('expo-constants');
    return mod?.default || mod || null;
  } catch (_e) {
    return null;
  }
}

function safeLoadExpoUpdates() {
  try {
    // eslint-disable-next-line global-require
    return require('expo-updates') || null;
  } catch (_e) {
    return null;
  }
}

/**
 * Resolve the compact native-only build/OTA badge label, or `null` on Web.
 */
export function getNativeBuildBadge({ platform = Platform?.OS, updates, extra } = {}) {
  if (platform === 'web') return null;

  const constantsMod = extra !== undefined ? null : safeLoadExpoConstants();
  const resolvedExtra = extra !== undefined
    ? extra
    : (constantsMod?.expoConfig?.extra || constantsMod?.manifest2?.extra?.expoClient?.extra || null);
  const resolvedUpdates = updates !== undefined ? updates : safeLoadExpoUpdates();

  const rawLabel = resolvedExtra?.buildLabel;
  const tag = rawLabel != null && String(rawLabel).trim()
    ? String(rawLabel).trim()
    : DEFAULT_BUILD_TAG;

  const updateId = resolvedUpdates?.updateId ? String(resolvedUpdates.updateId).trim() : '';
  const isEmbedded = Boolean(resolvedUpdates?.isEmbeddedLaunch);

  if (updateId) {
    const shortId = updateId.slice(0, 8);
    return isEmbedded
      ? `BUILD ${tag} · EMBEDDED (${shortId})`
      : `BUILD ${tag} · OTA ${shortId}`;
  }
  if (isEmbedded) {
    return `BUILD ${tag} · EMBEDDED`;
  }
  return `BUILD ${tag} · LOCAL`;
}

export default {
  DEFAULT_BUILD_TAG,
  getNativeBuildBadge,
};
