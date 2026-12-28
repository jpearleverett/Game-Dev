/**
 * Tests for src/utils/haptics.js:
 * - setHapticsReducedMotion / isHapticsReducedMotion global suppression
 * - 80ms throttle behavior & forceNotificationHaptic bypass
 * - Web platform no-op safety (zero unhandled rejections)
 * - Async rejection & synchronous throw swallowing across all wrappers
 * - Full trigger* API and backwards-compatible legacy exports
 */

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }), { virtual: true });

import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  setHapticsReducedMotion,
  isHapticsReducedMotion,
  triggerSelection,
  triggerImpact,
  triggerNotification,
  triggerLight,
  triggerMedium,
  triggerHeavy,
  triggerSuccess,
  triggerWarning,
  triggerError,
  selectionHaptic,
  impactHaptic,
  notificationHaptic,
  forceNotificationHaptic,
} from '../haptics';

describe('utils/haptics', () => {
  const originalOS = Platform.OS;
  let now = 10000;
  let nowSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    Platform.OS = 'ios';
    setHapticsReducedMotion(false);
    now += 1000;
    nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    Haptics.selectionAsync.mockImplementation(() => Promise.resolve());
    Haptics.impactAsync.mockImplementation(() => Promise.resolve());
    Haptics.notificationAsync.mockImplementation(() => Promise.resolve());
  });

  afterEach(() => {
    nowSpy?.mockRestore();
    Platform.OS = originalOS;
    setHapticsReducedMotion(false);
  });

  it('tracks reducedMotion state via setHapticsReducedMotion and isHapticsReducedMotion', () => {
    expect(isHapticsReducedMotion()).toBe(false);
    setHapticsReducedMotion(true);
    expect(isHapticsReducedMotion()).toBe(true);
    setHapticsReducedMotion(0);
    expect(isHapticsReducedMotion()).toBe(false);
    setHapticsReducedMotion('yes');
    expect(isHapticsReducedMotion()).toBe(true);
  });

  it('fires all trigger* wrappers and legacy aliases on native when reducedMotion is false', () => {
    triggerSelection();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);

    now += 100;
    triggerLight();
    expect(Haptics.impactAsync).toHaveBeenLastCalledWith('light');

    now += 100;
    triggerMedium();
    expect(Haptics.impactAsync).toHaveBeenLastCalledWith('medium');

    now += 100;
    triggerHeavy();
    expect(Haptics.impactAsync).toHaveBeenLastCalledWith('heavy');

    now += 100;
    triggerImpact('medium');
    expect(Haptics.impactAsync).toHaveBeenLastCalledWith('medium');

    now += 100;
    triggerSuccess();
    expect(Haptics.notificationAsync).toHaveBeenLastCalledWith('success');

    now += 100;
    triggerWarning();
    expect(Haptics.notificationAsync).toHaveBeenLastCalledWith('warning');

    now += 100;
    triggerError();
    expect(Haptics.notificationAsync).toHaveBeenLastCalledWith('error');

    now += 100;
    triggerNotification('error');
    expect(Haptics.notificationAsync).toHaveBeenLastCalledWith('error');

    // Legacy aliases
    now += 100;
    selectionHaptic();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);

    now += 100;
    impactHaptic('medium');
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(5);

    now += 100;
    notificationHaptic('success');
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(5);
  });

  it('throttles rapid haptic calls within 80ms and allows forceNotificationHaptic to bypass throttle', () => {
    triggerSelection();
    now += 30;
    triggerLight();
    now += 30;
    triggerSuccess();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();

    // Force bypasses throttle
    forceNotificationHaptic('error');
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenLastCalledWith('error');

    // After >= 80ms, normal calls fire again
    now += 85;
    triggerMedium();
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it('suppresses all haptics cleanly when reducedMotion is enabled', () => {
    setHapticsReducedMotion(true);

    triggerSelection();
    now += 100;
    triggerImpact('medium');
    now += 100;
    triggerLight();
    now += 100;
    triggerMedium();
    now += 100;
    triggerHeavy();
    now += 100;
    triggerNotification('success');
    now += 100;
    triggerSuccess();
    now += 100;
    triggerWarning();
    now += 100;
    triggerError();
    now += 100;
    selectionHaptic();
    now += 100;
    impactHaptic('medium');
    now += 100;
    notificationHaptic('success');
    now += 100;
    forceNotificationHaptic('success');

    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('no-ops cleanly on Web without calling native expo-haptics', () => {
    Platform.OS = 'web';

    triggerSelection();
    now += 100;
    triggerLight();
    now += 100;
    triggerMedium();
    now += 100;
    triggerHeavy();
    now += 100;
    triggerSuccess();
    now += 100;
    triggerWarning();
    now += 100;
    triggerError();
    now += 100;
    forceNotificationHaptic('error');

    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('swallows rejected promises, undefined returns, and synchronous throws safely', async () => {
    Haptics.selectionAsync.mockImplementation(() => Promise.reject(new Error('UnavailabilityError')));
    Haptics.impactAsync.mockImplementation(() => { throw new Error('Native module missing'); });
    Haptics.notificationAsync.mockImplementation(() => undefined);

    expect(() => {
      triggerSelection();
      now += 100;
      triggerMedium();
      now += 100;
      triggerSuccess();
      now += 100;
      forceNotificationHaptic('error');
    }).not.toThrow();

    // Flush microtask queue to ensure zero unhandled rejections
    await Promise.resolve();
    await Promise.resolve();

    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(2);
  });

  it('records throttled haptic telemetry in globalThis.__DL_FEEDBACK_LOG__ on native and web (capped at 200)', () => {
    globalThis.__DL_FEEDBACK_LOG__ = [];
    Platform.OS = 'web';

    triggerSelection();
    now += 30;
    triggerLight(); // throttled (< 80ms) -> not logged
    now += 100;
    triggerMedium();
    now += 100;
    forceNotificationHaptic('success');

    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    expect(globalThis.__DL_FEEDBACK_LOG__.map((e) => `${e.type}:${e.name}`)).toEqual([
      'haptic:selection',
      'haptic:impact:medium',
      'haptic:notification:success',
    ]);

    // Ring buffer stays strictly capped at 200 entries
    for (let i = 0; i < 210; i += 1) {
      now += 100;
      triggerLight();
    }
    expect(globalThis.__DL_FEEDBACK_LOG__).toHaveLength(200);
    expect(globalThis.__DL_FEEDBACK_LOG__[199]).toMatchObject({ type: 'haptic', name: 'impact:light' });
  });

  it('suppresses globalThis.__DL_FEEDBACK_LOG__ haptic entries when reducedMotion is enabled', () => {
    globalThis.__DL_FEEDBACK_LOG__ = [];
    setHapticsReducedMotion(true);

    triggerSelection();
    now += 100;
    triggerHeavy();
    now += 100;
    triggerError();
    now += 100;
    forceNotificationHaptic('warning');

    expect(globalThis.__DL_FEEDBACK_LOG__).toHaveLength(0);
  });
});
