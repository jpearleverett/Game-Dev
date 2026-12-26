import { Alert, Platform } from 'react-native';

/**
 * Cross-platform alert & confirmation helper.
 *
 * `Alert.alert` is a silent no-op on `react-native-web`, which broke every
 * destructive confirmation and info alert on Expo Web. On native platforms this
 * delegates directly to `Alert.alert`; on Web it falls back cleanly to
 * `window.confirm` / `window.alert` and invokes the matching button handler.
 */
export function showAlert(title, message, buttons) {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons);
    return;
  }

  const promptText = [title, message].filter(Boolean).join('\n\n');
  const validButtons = Array.isArray(buttons) ? buttons.filter(Boolean) : [];
  const win = typeof globalThis !== 'undefined' ? globalThis.window : undefined;

  if (validButtons.length >= 2) {
    const cancelButton =
      validButtons.find((b) => b.style === 'cancel') || validButtons[0];
    const actionButton =
      validButtons.find((b) => b !== cancelButton && b.style === 'destructive') ||
      validButtons.find((b) => b !== cancelButton) ||
      validButtons[validButtons.length - 1];

    const confirmed =
      typeof win?.confirm === 'function' ? win.confirm(promptText) : false;

    if (confirmed) {
      actionButton?.onPress?.();
    } else {
      cancelButton?.onPress?.();
    }
    return;
  }

  if (typeof win?.alert === 'function') {
    win.alert(promptText);
  }
  validButtons[0]?.onPress?.();
}

/**
 * Cross-platform confirmation dialog with sensible defaults.
 */
export function showConfirm(
  title,
  message,
  onConfirm,
  {
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    destructive = false,
    onCancel,
  } = {},
) {
  showAlert(title, message, [
    {
      text: cancelText,
      style: 'cancel',
      onPress: onCancel,
    },
    {
      text: confirmText,
      style: destructive ? 'destructive' : 'default',
      onPress: onConfirm,
    },
  ]);
}

export default {
  showAlert,
  showConfirm,
};
