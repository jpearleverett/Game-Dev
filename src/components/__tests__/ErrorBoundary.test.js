import React from 'react';
import { Pressable, Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockRecordError = jest.fn();
jest.mock('../../services/ErrorReporting', () => ({
  recordError: (...args) => mockRecordError(...args),
}));

const mockReloadAsync = jest.fn(async () => {});
jest.mock('expo-updates', () => ({
  reloadAsync: (...args) => mockReloadAsync(...args),
}));

const mockClearStoredProgress = jest.fn(async () => {});
jest.mock('../../storage/progressStorage', () => ({
  clearStoredProgress: (...args) => mockClearStoredProgress(...args),
}));

const mockClearGeneratedStory = jest.fn(async () => {});
jest.mock('../../storage/generatedStoryStorage', () => ({
  clearGeneratedStory: (...args) => mockClearGeneratedStory(...args),
}));

const mockResetGeneratedContent = jest.fn(async () => {});
jest.mock('../../services/StoryGenerationService', () => ({
  storyGenerationService: {
    resetGeneratedContent: (...args) => mockResetGeneratedContent(...args),
  },
  default: {
    resetGeneratedContent: (...args) => mockResetGeneratedContent(...args),
  },
}));

const mockClearComicPanelCache = jest.fn(async () => {});
jest.mock('../../services/ComicPanelService', () => ({
  clearComicPanelCache: (...args) => mockClearComicPanelCache(...args),
}));

const mockShowConfirm = jest.fn();
jest.mock('../../utils/crossPlatformAlert', () => ({
  showConfirm: (...args) => mockShowConfirm(...args),
}));

import { ErrorBoundary } from '../ErrorBoundary';

function Boom() {
  throw new Error('Synthetic render failure');
}

const initialMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, right: 0, bottom: 34, left: 0 },
};

describe('ErrorBoundary', () => {
  let consoleErrorSpy;
  const origDev = global.__DEV__;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    global.__DEV__ = false;
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    global.__DEV__ = origDev;
  });

  test('renders children cleanly when no error occurs', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <ErrorBoundary>
            <Text>Healthy tree</Text>
          </ErrorBoundary>
        </SafeAreaProvider>,
      );
    });
    expect(tree.root.findByType(Text).props.children).toBe('Healthy tree');
    act(() => tree.unmount());
  });

  test('catches render errors inside SafeAreaProvider, logs componentStack, and hides raw error text in prod', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <ErrorBoundary>
            <Boom />
          </ErrorBoundary>
        </SafeAreaProvider>,
      );
    });

    expect(mockRecordError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        fatal: true,
        source: 'error-boundary',
        componentStack: expect.any(String),
      }),
    );

    const allText = tree.root
      .findAllByType(Text)
      .map((t) => String(t.props.children))
      .join(' ');
    expect(allText).toContain('CASE FILE CORRUPTED');
    expect(allText).not.toContain('Synthetic render failure');
    act(() => tree.unmount());
  });

  test('renders safely even WITHOUT SafeAreaProvider (Web / fallback safety) and shows error in __DEV__', () => {
    global.__DEV__ = true;
    let tree;
    act(() => {
      tree = renderer.create(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      );
    });

    const allText = tree.root
      .findAllByType(Text)
      .map((t) => String(t.props.children))
      .join(' ');
    expect(allText).toContain('CASE FILE CORRUPTED');
    expect(allText).toContain('Synthetic render failure');
    act(() => tree.unmount());
  });

  test('reset escape hatch uses showConfirm and clears progress, storyGenerationService, generatedStory, and comic panel cache', async () => {
    mockShowConfirm.mockImplementation((_title, _msg, onConfirm) => {
      onConfirm();
    });

    let tree;
    act(() => {
      tree = renderer.create(
        <SafeAreaProvider initialMetrics={initialMetrics}>
          <ErrorBoundary>
            <Boom />
          </ErrorBoundary>
        </SafeAreaProvider>,
      );
    });

    const resetBtn = tree.root
      .findAll(
        (p) =>
          p.props?.accessibilityLabel === 'Reset case files' &&
          typeof p.props?.onPress === 'function',
      )[0];
    expect(resetBtn).toBeTruthy();

    await act(async () => {
      resetBtn.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockShowConfirm).toHaveBeenCalled();
    expect(mockClearStoredProgress).toHaveBeenCalled();
    expect(mockResetGeneratedContent).toHaveBeenCalled();
    expect(mockClearGeneratedStory).toHaveBeenCalled();
    expect(mockClearComicPanelCache).toHaveBeenCalled();
    expect(mockReloadAsync).toHaveBeenCalled();
    act(() => tree.unmount());
  });
});
