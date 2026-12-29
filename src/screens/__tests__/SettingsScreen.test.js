import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';

jest.mock('expo-linear-gradient', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return {
    LinearGradient: (props) => ReactLib.createElement(RNView, { ...props, testID: props.testID || 'linear-gradient' }),
  };
});

jest.mock('react-native-svg', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  const Stub = (props) => ReactLib.createElement(RNView, props);
  return {
    __esModule: true,
    default: Stub,
    Svg: Stub,
    Path: Stub,
    Circle: Stub,
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

jest.mock('../../utils/haptics', () => ({
  triggerLight: jest.fn(),
  triggerMedium: jest.fn(),
  triggerHeavy: jest.fn(),
  triggerSuccess: jest.fn(),
  triggerWarning: jest.fn(),
  triggerSelection: jest.fn(),
}));

const mockPlaySelect = jest.fn();
jest.mock('../../context/AudioContext', () => ({
  useAudioOptional: () => ({ playSelect: mockPlaySelect }),
}));

jest.mock('../../context/GameContext', () => ({
  useGameStateOptional: () => ({ progress: { settings: { reducedMotion: true } } }),
}));

const mockShowConfirm = jest.fn();
jest.mock('../../utils/crossPlatformAlert', () => ({
  showConfirm: (...args) => mockShowConfirm(...args),
  showAlert: jest.fn(),
}));

const mockNotificationsAvailable = jest.fn(() => true);
const mockScheduleDailyStirReminder = jest.fn(async () => true);
const mockCancelDailyStirReminder = jest.fn(async () => {});
jest.mock('../../services/dailyStirNotifications', () => ({
  notificationsAvailable: (...args) => mockNotificationsAvailable(...args),
  scheduleDailyStirReminder: (...args) => mockScheduleDailyStirReminder(...args),
  cancelDailyStirReminder: (...args) => mockCancelDailyStirReminder(...args),
}));

import SettingsScreen from '../SettingsScreen';

function makeSettings(overrides = {}) {
  return {
    sfxVolume: 0.5,
    musicVolume: 0.5,
    ambienceVolume: 0.4,
    dailyPacingEnabled: false,
    hintsEnabled: false,
    reducedMotion: true,
    colorBlindMode: false,
    highContrast: false,
    notificationsEnabled: false,
    ...overrides,
  };
}

function getAllText(tree) {
  return tree.root.findAllByType(Text).map((node) => {
    const ch = node.props.children;
    if (Array.isArray(ch)) {
      return ch.filter((c) => c !== null && c !== undefined && c !== false).join('');
    }
    return ch == null ? '' : String(ch);
  });
}

function findButton(tree, label) {
  return tree.root.find(
    (node) =>
      node.props?.accessibilityRole === 'button' &&
      node.props?.accessibilityLabel === label &&
      typeof node.props?.onPress === 'function',
  );
}

function findSwitch(tree, label) {
  return tree.root.find(
    (node) =>
      node.props?.accessibilityRole === 'switch' &&
      node.props?.accessibilityLabel === label &&
      typeof node.props?.onPress === 'function',
  );
}

function mountSettings(props = {}) {
  const handlers = {
    onUpdateSettings: jest.fn(),
    onResetProgress: jest.fn(),
    onReplayTutorial: jest.fn(),
    onPurchasePremium: jest.fn(async () => true),
    onRestorePremium: jest.fn(async () => true),
    onBack: jest.fn(),
    ...props,
  };
  let tree;
  act(() => {
    tree = renderer.create(
      <SettingsScreen
        settings={makeSettings(props.settings)}
        premiumUnlocked={props.premiumUnlocked ?? false}
        llmConfigured={props.llmConfigured ?? true}
        {...handlers}
      />,
    );
  });
  return { tree, handlers };
}

describe('SettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNotificationsAvailable.mockReturnValue(true);
    mockScheduleDailyStirReminder.mockResolvedValue(true);
  });

  test('Reset Progress invokes Web-safe showConfirm and executes onResetProgress upon confirmation', () => {
    const { tree, handlers } = mountSettings();
    const resetBtn = findButton(tree, 'Reset Progress');

    act(() => {
      resetBtn.props.onPress();
    });

    expect(mockShowConfirm).toHaveBeenCalledTimes(1);
    const [title, message, onConfirm, options] = mockShowConfirm.mock.calls[0];
    expect(title).toBe('Reset All Progress');
    expect(message).toContain('cannot be undone');
    expect(options).toMatchObject({
      confirmText: 'Reset Everything',
      cancelText: 'Cancel',
      destructive: true,
    });
    expect(handlers.onResetProgress).not.toHaveBeenCalled();

    act(() => {
      onConfirm();
    });
    expect(handlers.onResetProgress).toHaveBeenCalledTimes(1);

    act(() => tree.unmount());
  });

  test('SFX volume adjustment triggers audio.playSelect() only when sfxVolume > 0, and not for Music/Ambience', () => {
    const { tree, handlers } = mountSettings({ settings: { sfxVolume: 0.5, musicVolume: 0.5 } });

    const incSfx = findButton(tree, 'Increase Sound Effects');
    act(() => {
      incSfx.props.onPress();
    });
    expect(handlers.onUpdateSettings).toHaveBeenCalledWith({ sfxVolume: 0.55 });
    expect(mockPlaySelect).toHaveBeenCalledTimes(1);

    mockPlaySelect.mockClear();
    const incMusic = findButton(tree, 'Increase Music');
    act(() => {
      incMusic.props.onPress();
    });
    expect(handlers.onUpdateSettings).toHaveBeenCalledWith({ musicVolume: 0.55 });
    expect(mockPlaySelect).not.toHaveBeenCalled();

    act(() => tree.unmount());

    // Decreasing SFX to 0 does not play preview sound
    const zeroCase = mountSettings({ settings: { sfxVolume: 0.05 } });
    mockPlaySelect.mockClear();
    act(() => {
      findButton(zeroCase.tree, 'Decrease Sound Effects').props.onPress();
    });
    expect(zeroCase.handlers.onUpdateSettings).toHaveBeenCalledWith({ sfxVolume: 0 });
    expect(mockPlaySelect).not.toHaveBeenCalled();

    act(() => zeroCase.tree.unmount());
  });

  test('SettingToggle exposes accessibilityRole="switch" and accessibilityState.checked and toggles dailyPacingEnabled', () => {
    const { tree, handlers } = mountSettings({
      settings: { dailyPacingEnabled: false, reducedMotion: true, colorBlindMode: false },
      premiumUnlocked: false,
    });

    const pacingSwitch = findSwitch(tree, 'Daily Noir Pacing (6h/12h)');
    expect(pacingSwitch.props.accessibilityRole).toBe('switch');
    expect(pacingSwitch.props.accessibilityState).toEqual({ checked: false, disabled: false });

    const reducedMotionSwitch = findSwitch(tree, 'Reduced Motion');
    expect(reducedMotionSwitch.props.accessibilityState).toEqual({ checked: true, disabled: false });

    // Hints toggle is free and immediately toggleable even when !premiumUnlocked
    const hintsSwitch = findSwitch(tree, 'Hints Enabled');
    expect(hintsSwitch.props.accessibilityRole).toBe('switch');
    expect(hintsSwitch.props.accessibilityState).toEqual({ checked: false, disabled: false });
    expect(getAllText(tree)).not.toContain('Locked');

    // Tapping dailyPacingEnabled and hintsEnabled updates settings cleanly
    act(() => {
      pacingSwitch.props.onPress();
      hintsSwitch.props.onPress();
    });
    expect(handlers.onUpdateSettings).toHaveBeenCalledWith({ dailyPacingEnabled: true });
    expect(handlers.onUpdateSettings).toHaveBeenCalledWith({ hintsEnabled: true });

    act(() => tree.unmount());
  });

  test('notification toggle shows honest inline feedback when unavailable, denied, or throwing', async () => {
    // 1. Unavailable on web / Expo Go
    mockNotificationsAvailable.mockReturnValue(false);
    const unavail = mountSettings({ settings: { notificationsEnabled: false } });
    await act(async () => {
      await findSwitch(unavail.tree, 'Daily Reminders').props.onPress();
    });
    expect(unavail.handlers.onUpdateSettings).toHaveBeenCalledWith({ notificationsEnabled: false });
    expect(
      getAllText(unavail.tree).some((t) => t.includes('Daily reminders are unavailable on web or Expo Go')),
    ).toBe(true);
    act(() => unavail.tree.unmount());

    // 2. Permission denied (scheduleDailyStirReminder returns false)
    mockNotificationsAvailable.mockReturnValue(true);
    mockScheduleDailyStirReminder.mockResolvedValueOnce(false);
    const denied = mountSettings({ settings: { notificationsEnabled: false } });
    await act(async () => {
      await findSwitch(denied.tree, 'Daily Reminders').props.onPress();
    });
    expect(denied.handlers.onUpdateSettings).toHaveBeenCalledWith({ notificationsEnabled: false });
    expect(
      getAllText(denied.tree).some((t) => t.includes('Notification permission was not granted')),
    ).toBe(true);
    act(() => denied.tree.unmount());

    // 3. Unexpected rejection
    mockScheduleDailyStirReminder.mockRejectedValueOnce(new Error('OS scheduler error'));
    const failed = mountSettings({ settings: { notificationsEnabled: false } });
    await act(async () => {
      await findSwitch(failed.tree, 'Daily Reminders').props.onPress();
    });
    expect(
      getAllText(failed.tree).some((t) => t.includes('Could not enable daily reminders right now')),
    ).toBe(true);
    act(() => failed.tree.unmount());
  });

  test('IAP purchase and restore failures display honest inline status feedback', async () => {
    const onPurchasePremium = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('Store unreachable'));
    const onRestorePremium = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('Network offline'));

    const { tree } = mountSettings({
      premiumUnlocked: false,
      onPurchasePremium,
      onRestorePremium,
    });

    // Purchase returns false
    await act(async () => {
      await findButton(tree, 'Unlock Full Season ($6.99)').props.onPress();
    });
    expect(getAllText(tree).some((t) => t.includes('Purchase could not be completed'))).toBe(true);

    // Purchase throws
    await act(async () => {
      await findButton(tree, 'Unlock Full Season ($6.99)').props.onPress();
    });
    expect(getAllText(tree).some((t) => t.includes('Store purchase failed'))).toBe(true);

    // Restore returns false
    await act(async () => {
      await findButton(tree, 'Restore Purchase').props.onPress();
    });
    expect(
      getAllText(tree).some((t) => t.includes('No previous Full Season purchase was found')),
    ).toBe(true);

    // Restore throws
    await act(async () => {
      await findButton(tree, 'Restore Purchase').props.onPress();
    });
    expect(
      getAllText(tree).some((t) => t.includes('Could not reach the store to restore purchases')),
    ).toBe(true);

    act(() => tree.unmount());
  });
});
