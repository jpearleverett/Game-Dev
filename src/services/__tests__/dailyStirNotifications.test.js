/**
 * Unit tests for dailyStirNotifications on native builds (non-Expo-Go):
 * - Verifies Expo SDK 57 Android channelId is placed INSIDE `trigger`, NOT top-level
 * - Verifies channel creation, permission checks, past-date guard, and open listener
 */

describe('dailyStirNotifications (Android native / non-Expo-Go)', () => {
  afterEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
  });

  function setupAndroid({ granted = true, canAskAgain = true } = {}) {
    const setNotificationChannelAsync = jest.fn(async () => {});
    const getPermissionsAsync = jest.fn(async () => ({ granted, canAskAgain }));
    const requestPermissionsAsync = jest.fn(async () => ({ granted }));
    const scheduleNotificationAsync = jest.fn(async () => 'notif-id');
    const cancelScheduledNotificationAsync = jest.fn(async () => {});
    let receivedCb = null;
    const remove = jest.fn();
    const addNotificationResponseReceivedListener = jest.fn((cb) => {
      receivedCb = cb;
      return { remove };
    });
    const getLastNotificationResponseAsync = jest.fn(async () => ({
      notification: { request: { content: { data: { kind: 'chapter-unlock' } } } },
    }));

    jest.doMock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });
    jest.doMock('expo', () => ({ isRunningInExpoGo: () => false }), { virtual: true });
    jest.doMock('expo-notifications', () => ({
      __esModule: true,
      setNotificationChannelAsync,
      getPermissionsAsync,
      requestPermissionsAsync,
      scheduleNotificationAsync,
      cancelScheduledNotificationAsync,
      addNotificationResponseReceivedListener,
      getLastNotificationResponseAsync,
      SchedulableTriggerInputTypes: { DAILY: 'daily', DATE: 'date' },
      AndroidImportance: { HIGH: 4 },
      AndroidNotificationVisibility: { PUBLIC: 1 },
    }), { virtual: true });

    const svc = require('../dailyStirNotifications');
    return {
      svc,
      setNotificationChannelAsync,
      scheduleNotificationAsync,
      cancelScheduledNotificationAsync,
      getLastNotificationResponseAsync,
      remove,
      emitTap: (kind) => receivedCb?.({ notification: { request: { content: { data: { kind } } } } }),
    };
  }

  test('scheduleDailyStirReminder nests channelId inside trigger (not top-level) on Android', async () => {
    const { svc, setNotificationChannelAsync, scheduleNotificationAsync } = setupAndroid();

    expect(svc.notificationsAvailable()).toBe(true);
    const ok = await svc.scheduleDailyStirReminder({ hour: 8, minute: 30 });
    expect(ok).toBe(true);

    expect(setNotificationChannelAsync).toHaveBeenCalledWith('undermap', expect.objectContaining({
      name: 'The Under-Map',
    }));
    expect(scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    const req = scheduleNotificationAsync.mock.calls[0][0];
    expect(req.channelId).toBeUndefined();
    expect(req.trigger).toEqual({
      type: 'daily',
      hour: 8,
      minute: 30,
      channelId: 'undermap',
    });
  });

  test('scheduleUnlockNotification nests channelId inside trigger (not top-level) on Android and rejects past dates', async () => {
    const { svc, scheduleNotificationAsync } = setupAndroid();

    // Past date -> no-op
    const pastOk = await svc.scheduleUnlockNotification(new Date(Date.now() - 60000).toISOString(), 'Stale belief');
    expect(pastOk).toBe(false);
    expect(scheduleNotificationAsync).not.toHaveBeenCalled();

    const futureIso = new Date(Date.now() + 3600000).toISOString();
    const ok = await svc.scheduleUnlockNotification(futureIso, 'The city remembers');
    expect(ok).toBe(true);
    expect(scheduleNotificationAsync).toHaveBeenCalledTimes(1);

    const req = scheduleNotificationAsync.mock.calls[0][0];
    expect(req.channelId).toBeUndefined();
    expect(req.trigger).toEqual({
      type: 'date',
      date: new Date(futureIso),
      channelId: 'undermap',
    });
    expect(req.content.body).toContain('The city remembers');
  });

  test('returns false cleanly when permission is denied', async () => {
    const { svc, scheduleNotificationAsync } = setupAndroid({ granted: false, canAskAgain: false });
    expect(await svc.scheduleDailyStirReminder()).toBe(false);
    expect(scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  test('installNotificationOpenListener handles both live taps and cold-start notifications', async () => {
    const { svc, emitTap, remove } = setupAndroid();
    const onOpen = jest.fn();

    const unsub = svc.installNotificationOpenListener(onOpen);
    emitTap('daily-stir');
    await new Promise((r) => setImmediate(r));

    expect(onOpen).toHaveBeenCalledWith({ kind: 'daily-stir' });
    expect(onOpen).toHaveBeenCalledWith({ kind: 'chapter-unlock', coldStart: true });

    unsub();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
