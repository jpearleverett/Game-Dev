const mockAlert = jest.fn();
const mockPlatform = { OS: 'ios' };

jest.mock('react-native', () => ({
  Alert: { alert: (...args) => mockAlert(...args) },
  Platform: mockPlatform,
}));

const { showAlert, showConfirm } = require('../crossPlatformAlert');

describe('crossPlatformAlert', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPlatform.OS = 'ios';
  });

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  test('delegates to Alert.alert on native platforms', () => {
    mockPlatform.OS = 'ios';
    const onConfirm = jest.fn();

    showConfirm('Reset', 'Erase save?', onConfirm, { confirmText: 'Erase', destructive: true });

    expect(mockAlert).toHaveBeenCalledWith(
      'Reset',
      'Erase save?',
      expect.arrayContaining([
        expect.objectContaining({ text: 'Cancel', style: 'cancel' }),
        expect.objectContaining({ text: 'Erase', style: 'destructive', onPress: onConfirm }),
      ]),
    );
  });

  test('uses window.confirm on web and invokes matching button handler', () => {
    mockPlatform.OS = 'web';
    const confirmMock = jest.fn(() => true);
    globalThis.window = { confirm: confirmMock, alert: jest.fn() };
    const onConfirm = jest.fn();
    const onCancel = jest.fn();

    showConfirm('Reset Case Files', 'Are you sure?', onConfirm, { onCancel });

    expect(confirmMock).toHaveBeenCalledWith('Reset Case Files\n\nAre you sure?');
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    confirmMock.mockReturnValue(false);
    showConfirm('Reset Case Files', 'Are you sure?', onConfirm, { onCancel });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test('uses window.alert on web for single-button info alerts', () => {
    mockPlatform.OS = 'web';
    const alertMock = jest.fn();
    globalThis.window = { alert: alertMock, confirm: jest.fn() };
    const onOk = jest.fn();

    showAlert('Notice', 'Wire restored.', [{ text: 'OK', onPress: onOk }]);

    expect(alertMock).toHaveBeenCalledWith('Notice\n\nWire restored.');
    expect(onOk).toHaveBeenCalledTimes(1);
  });
});
