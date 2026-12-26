/**
 * Unit tests for ErrorReporting:
 * - Does not synchronously call AsyncStorage.getItem at import/install time
 * - Auto-heals corrupt JSON in @dead_letters/error_log
 * - Preserves componentStack on persisted entries and caps ring buffer at 20
 * - Hooks Web window unhandledrejection listener safely and cleans up on uninstall
 */

describe('ErrorReporting', () => {
  afterEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
    delete global.window;
  });

  function setupModule() {
    const store = {};
    const getItem = jest.fn(async (k) => (k in store ? store[k] : null));
    const setItem = jest.fn(async (k, v) => { store[k] = v; });
    const removeItem = jest.fn(async (k) => { delete store[k]; });
    const logEvent = jest.fn();

    jest.doMock('@react-native-async-storage/async-storage', () => ({
      __esModule: true,
      default: { getItem, setItem, removeItem },
    }), { virtual: true });
    jest.doMock('../AnalyticsService', () => ({
      analytics: { logEvent },
    }));

    const mod = require('../ErrorReporting');
    return { mod, store, getItem, setItem, removeItem, logEvent };
  }

  test('installGlobalErrorReporting does not fire AsyncStorage.getItem synchronously', () => {
    const { mod, getItem } = setupModule();
    mod.installGlobalErrorReporting();
    expect(getItem).not.toHaveBeenCalled();
    mod.uninstallGlobalErrorReporting();
  });

  test('preserves componentStack and caps persisted ring buffer at 20 entries', async () => {
    const { mod, logEvent } = setupModule();

    await mod.recordError(new Error('Render crash'), {
      fatal: true,
      source: 'ErrorBoundary',
      componentStack: '\n    at DeskScreen\n    at AppNavigator',
    });

    const entries = await mod.getRecentErrors();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      message: 'Render crash',
      fatal: true,
      source: 'ErrorBoundary',
      componentStack: 'at DeskScreen\n    at AppNavigator',
    });
    expect(logEvent).toHaveBeenCalledWith('app_error', expect.objectContaining({
      message: 'Render crash',
      source: 'ErrorBoundary',
      fatal: true,
      hasComponentStack: true,
    }));

    for (let i = 0; i < 25; i += 1) {
      await mod.recordError(new Error(`err_${i}`));
    }
    const capped = await mod.getRecentErrors();
    expect(capped).toHaveLength(20);
    expect(capped[0].message).toBe('err_24');
  });

  test('auto-resets corrupt JSON in @dead_letters/error_log so future logging recovers', async () => {
    const { mod, store, removeItem } = setupModule();
    store['@dead_letters/error_log'] = '{corrupt json[[[';

    // getRecentErrors heals corrupt JSON and returns []
    expect(await mod.getRecentErrors()).toEqual([]);
    expect(removeItem).toHaveBeenCalledWith('@dead_letters/error_log');

    // recordError also recovers if storage was corrupted before write
    store['@dead_letters/error_log'] = 'not-valid-json';
    await mod.recordError(new Error('Fresh error after corruption'), { source: 'test' });
    const recovered = await mod.getRecentErrors();
    expect(recovered).toHaveLength(1);
    expect(recovered[0].message).toBe('Fresh error after corruption');
  });

  test('hooks Web window unhandledrejection safely and removes listener on uninstall', async () => {
    const listeners = {};
    global.window = {
      addEventListener: jest.fn((type, fn) => { listeners[type] = fn; }),
      removeEventListener: jest.fn((type, fn) => {
        if (listeners[type] === fn) delete listeners[type];
      }),
    };

    const { mod } = setupModule();
    mod.installGlobalErrorReporting();
    expect(global.window.addEventListener).toHaveBeenCalledWith('unhandledrejection', expect.any(Function));

    listeners.unhandledrejection({ reason: new Error('Promise blew up') });
    // Flush writeChain
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    const errors = await mod.getRecentErrors();
    expect(errors.some((e) => e.message === 'Promise blew up' && e.source === 'unhandledrejection')).toBe(true);

    mod.uninstallGlobalErrorReporting();
    expect(global.window.removeEventListener).toHaveBeenCalledWith('unhandledrejection', expect.any(Function));
  });
});
