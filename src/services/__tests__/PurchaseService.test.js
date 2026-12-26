/**
 * Unit tests for PurchaseService:
 * - Lazy Constants.expoConfig reads (never read at module load time)
 * - Lazy react-native-purchases require invariant (never evaluated in __DEV__ or missing key)
 * - Entitlement & bribe verification helpers
 * - Concurrent init() deduplication and production store flows
 */

describe('PurchaseService', () => {
  const originalDev = global.__DEV__;

  afterEach(() => {
    global.__DEV__ = originalDev;
    jest.resetModules();
    jest.restoreAllMocks();
  });

  test('does not read Constants.expoConfig or require react-native-purchases at module import time', () => {
    global.__DEV__ = false;
    let configReads = 0;
    let purchasesRequires = 0;

    jest.doMock('react-native', () => ({ Platform: { OS: 'ios' } }), { virtual: true });
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: {
        get expoConfig() {
          configReads += 1;
          return { extra: {} };
        },
      },
    }), { virtual: true });
    jest.doMock('react-native-purchases', () => {
      purchasesRequires += 1;
      return { default: { configure: jest.fn() } };
    }, { virtual: true });

    const mod = require('../PurchaseService');
    expect(mod.purchaseService).toBeTruthy();
    expect(configReads).toBe(0);
    expect(purchasesRequires).toBe(0);
  });

  test('reads Constants lazily during init() and marks unavailable when key is missing, placeholder, or object', async () => {
    global.__DEV__ = false;
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    let purchasesRequires = 0;

    let extra = { revenueCatAppleKey: {} }; // truthy object bug from Expo manifest serialization
    jest.doMock('react-native', () => ({ Platform: { OS: 'ios' } }), { virtual: true });
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: {
        get expoConfig() {
          return { extra };
        },
      },
    }), { virtual: true });
    jest.doMock('react-native-purchases', () => {
      purchasesRequires += 1;
      return { default: { configure: jest.fn() } };
    }, { virtual: true });

    const { PurchaseService } = require('../PurchaseService');
    const svc1 = new PurchaseService();
    await svc1.init();
    expect(svc1.unavailable).toBe(true);
    expect(purchasesRequires).toBe(0);

    // Placeholder key must also be rejected
    extra = { revenueCatAppleKey: 'apl_your_api_key_here' };
    const svc2 = new PurchaseService();
    await svc2.init();
    expect(svc2.unavailable).toBe(true);
    expect(purchasesRequires).toBe(0);
    expect(await svc2.getOfferings()).toBeNull();
    expect(await svc2.purchasePackage({})).toEqual({ unavailable: true, userCancelled: false });
    expect(await svc2.restorePurchases()).toEqual({ entitlements: { active: {} } });
    warnSpy.mockRestore();
  });

  test('configures real RevenueCat once on valid key, deduplicates concurrent init(), and handles purchase/cancel/restore', async () => {
    global.__DEV__ = false;
    const configure = jest.fn();
    const getOfferings = jest.fn(async () => ({ current: { availablePackages: [{ id: 'pkg' }] } }));
    const purchasePackage = jest.fn(async (pkg) => ({
      customerInfo: { entitlements: { active: { full_unlock: { isActive: true } } } },
      productIdentifier: pkg.product.identifier,
    }));
    const restorePurchases = jest.fn(async () => ({
      entitlements: { active: { full_unlock: { isActive: true } } },
    }));

    jest.doMock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: { expoConfig: { extra: { revenueCatGoogleKey: 'goog_live_key_123' } } },
    }), { virtual: true });
    jest.doMock('react-native-purchases', () => ({
      __esModule: true,
      default: { configure, getOfferings, purchasePackage, restorePurchases },
    }), { virtual: true });

    const { PurchaseService, hasFullUnlockEntitlement, isBribePurchaseVerified } = require('../PurchaseService');
    const svc = new PurchaseService();

    // Concurrent init calls must configure only once
    await Promise.all([svc.init(), svc.init(), svc.init()]);
    expect(configure).toHaveBeenCalledTimes(1);
    expect(configure).toHaveBeenCalledWith({ apiKey: 'goog_live_key_123' });

    const offerings = await svc.getOfferings();
    expect(offerings.current.availablePackages).toHaveLength(1);

    const buyRes = await svc.purchasePackage({ product: { identifier: 'com.deadletters.full_unlock' } });
    expect(hasFullUnlockEntitlement(buyRes.customerInfo)).toBe(true);

    const restored = await svc.restorePurchases();
    expect(hasFullUnlockEntitlement(restored)).toBe(true);

    // User cancellation returns { userCancelled: true } without throwing
    purchasePackage.mockRejectedValueOnce({ userCancelled: true });
    const cancelled = await svc.purchasePackage({ product: { identifier: 'com.deadletters.bribe_clerk' } });
    expect(cancelled).toEqual({ userCancelled: true });
    expect(isBribePurchaseVerified(cancelled)).toBe(false);

    // Bribe verification checks productIdentifier or entitlement
    expect(isBribePurchaseVerified({ productIdentifier: 'com.deadletters.bribe_clerk' })).toBe(true);
    expect(isBribePurchaseVerified({
      customerInfo: { entitlements: { active: { bribe_clerk: { isActive: true } } } },
    })).toBe(true);
    expect(isBribePurchaseVerified({ unavailable: true })).toBe(false);
  });

  test('uses MockPurchaseService in __DEV__ without requiring react-native-purchases', async () => {
    global.__DEV__ = true;
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    let purchasesRequires = 0;

    jest.doMock('react-native', () => ({ Platform: { OS: 'ios' } }), { virtual: true });
    jest.doMock('expo-constants', () => ({ __esModule: true, default: {} }), { virtual: true });
    jest.doMock('react-native-purchases', () => {
      purchasesRequires += 1;
      throw new Error('Should not be loaded in __DEV__');
    }, { virtual: true });

    const { PurchaseService } = require('../PurchaseService');
    const svc = new PurchaseService();
    await svc.init();
    expect(svc.backend?.isMock).toBe(true);
    expect(purchasesRequires).toBe(0);
    logSpy.mockRestore();
  });
});
