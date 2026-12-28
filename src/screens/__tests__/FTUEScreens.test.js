import React from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('expo-image', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return {
    Image: (props) => ReactLib.createElement(RNView, { ...props, testID: props.testID || 'expo-image' }),
  };
});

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
    Ellipse: Stub,
    Defs: Stub,
    LinearGradient: Stub,
    Stop: Stub,
    Circle: Stub,
    Line: Stub,
    Rect: Stub,
  };
});

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return function MockMaterialCommunityIcons({ name, color, size }) {
    return ReactLib.createElement(RNView, {
      testID: 'mci-icon',
      accessibilityLabel: `${name}:${color}:${size}`,
    });
  };
});

let mockSettings = { reducedMotion: true, colorBlindMode: false, highContrast: false };
jest.mock('../../context/GameContext', () => ({
  useGame: () => ({ progress: { settings: mockSettings } }),
  useGameStateOptional: () => ({ progress: { settings: mockSettings } }),
}));

jest.mock('../../context/AudioContext', () => ({
  useAudioOptional: () => ({
    playSelect: jest.fn(),
    playPageFlip: jest.fn(),
  }),
}));

const mockTriggerSelection = jest.fn();
const mockTriggerLight = jest.fn();
jest.mock('../../utils/haptics', () => ({
  triggerLight: (...args) => mockTriggerLight(...args),
  triggerMedium: jest.fn(),
  triggerHeavy: jest.fn(),
  triggerSuccess: jest.fn(),
  triggerSelection: (...args) => mockTriggerSelection(...args),
  impactHaptic: jest.fn(),
  notificationHaptic: jest.fn(),
  selectionHaptic: jest.fn(),
}));

import SplashScreen from '../SplashScreen';
import PrologueScreen from '../PrologueScreen';
import TutorialScreen from '../TutorialScreen';

const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 412, height: 915 },
  insets: { top: 50, left: 0, right: 0, bottom: 34 },
};

function getAllText(tree) {
  return tree.root.findAllByType(Text).map((node) => {
    const ch = node.props.children;
    if (Array.isArray(ch)) {
      return ch.map((part) => (typeof part === 'object' && part?.props ? part.props.children : part)).join('');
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

function flattenStyle(style) {
  const resolved = typeof style === 'function' ? style({ pressed: false }) : style;
  return StyleSheet.flatten(resolved) || {};
}

describe('FTUE Screens', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSettings = { reducedMotion: true, colorBlindMode: false, highContrast: false };
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('SplashScreen', () => {
    test('mounts inside SafeAreaProvider, applies safe-area padding, honors reducedMotion, and triggers enter callback when bootReady', () => {
      const loopSpy = jest.spyOn(Animated, 'loop');
      const timingSpy = jest.spyOn(Animated, 'timing');
      const onContinue = jest.fn();

      let tree;
      act(() => {
        tree = renderer.create(
          <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
            <SplashScreen onContinue={onContinue} bootReady reducedMotion />
          </SafeAreaProvider>,
        );
      });

      const texts = getAllText(tree);
      expect(texts).toContain('ISSUE NO. 01 · MARDEN');
      expect(texts).toContain('DEAD LETTERS');
      expect(texts).toContain('A MARDEN DETECTIVE MYSTERY');
      expect(texts).toContain('Tap to Enter the Case');

      // Reduced motion skips Animated.loop and Animated.timing entirely
      expect(loopSpy).not.toHaveBeenCalled();
      expect(timingSpy).not.toHaveBeenCalled();

      // Safe-area insets (top: 50 -> 50 + 28 = 78, bottom: 34 -> 34 + 32 = 66) flow into layout padding
      const paddedContent = tree.root.findAllByType(View).find((v) => {
        const s = flattenStyle(v.props.style);
        return s.paddingTop === 78 && s.paddingBottom === 66;
      });
      expect(paddedContent).toBeTruthy();

      // Pressing triggers enter callback
      const enterPressable = findButton(tree, 'Begin Dead Letters');
      expect(enterPressable.props.disabled).toBe(false);
      act(() => {
        enterPressable.props.onPress();
      });
      expect(onContinue).toHaveBeenCalledTimes(1);

      act(() => tree.unmount());
    });

    test('blocks enter callback while bootReady is false and cleans up animations cleanly when reducedMotion is false', () => {
      jest.useFakeTimers();
      const onContinue = jest.fn();
      let tree;
      act(() => {
        tree = renderer.create(
          <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
            <SplashScreen onContinue={onContinue} bootReady={false} reducedMotion={false} />
          </SafeAreaProvider>,
        );
      });

      expect(getAllText(tree)).toContain('Opening the case…');
      // Cover artwork renders immediately visible at opacity 1 with zero fade-in delay
      const coverImage = tree.root.findByProps({ testID: 'expo-image' });
      expect(coverImage.props.transition).toBe(0);
      expect(flattenStyle(coverImage.props.style).opacity).toBe(1);

      const enterPressable = findButton(tree, 'Begin Dead Letters');
      expect(enterPressable.props.disabled).toBe(true);
      act(() => {
        enterPressable.props.onPress();
      });
      expect(onContinue).not.toHaveBeenCalled();

      // Transition to bootReady starts pulse loop and enables callback
      act(() => {
        tree.update(
          <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
            <SplashScreen onContinue={onContinue} bootReady reducedMotion={false} />
          </SafeAreaProvider>,
        );
      });
      expect(getAllText(tree)).toContain('Tap to Enter the Case');
      act(() => {
        findButton(tree, 'Begin Dead Letters').props.onPress();
      });
      expect(onContinue).toHaveBeenCalledTimes(1);

      act(() => {
        tree.unmount();
        jest.clearAllTimers();
      });
    });

    test('renders subtle native-only build badge on Android/iOS and omits it completely on web', () => {
      const { Platform } = require('react-native');
      const originalOS = Platform.OS;
      try {
        Platform.OS = 'android';
        let nativeTree;
        act(() => {
          nativeTree = renderer.create(
            <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
              <SplashScreen onContinue={jest.fn()} bootReady reducedMotion />
            </SafeAreaProvider>,
          );
        });
        const badge = nativeTree.root.findByProps({ testID: 'splash-native-build-badge' });
        expect(String(badge.props.children)).toMatch(/^BUILD [A-Z0-9-]+ · /);
        act(() => nativeTree.unmount());

        Platform.OS = 'web';
        let webTree;
        act(() => {
          webTree = renderer.create(
            <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
              <SplashScreen onContinue={jest.fn()} bootReady reducedMotion />
            </SafeAreaProvider>,
          );
        });
        expect(webTree.root.findAllByProps({ testID: 'splash-native-build-badge' })).toHaveLength(0);
        act(() => webTree.unmount());
      } finally {
        Platform.OS = originalOS;
      }
    });
  });

  describe('PrologueScreen', () => {
    test('mounts, renders graphic-novel cold open, tap-to-reveal finishes smoothly, and Begin Investigation invokes callback', () => {
      jest.useFakeTimers();
      mockSettings = { reducedMotion: false };
      const onBegin = jest.fn();

      let tree;
      act(() => {
        tree = renderer.create(
          <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
            <PrologueScreen onBegin={onBegin} reducedMotion={false} />
          </SafeAreaProvider>,
        );
      });

      const texts = getAllText(tree);
      expect(texts).toContain('PROLOGUE · MARDEN');
      expect(texts).toContain('4:47 PM · A BLACK ENVELOPE WAITS AT YOUR THRESHOLD');
      expect(texts.join(' ')).not.toContain('ON YOUR DESK');
      expect(texts).toContain("You've read this before.");
      expect(texts).toContain("You just don't remember yet.");
      expect(texts).toContain('When the envelope arrives, it all begins.');
      expect(texts).toContain("When you write this letter, you'll remember.");
      expect(tree.root.findAllByProps({ testID: 'prologue-genre-whisper' })).toHaveLength(0);
      expect(texts.join(' ')).not.toContain('CRIMSON');

      // Tap anywhere above CTA to complete fade reveal immediately
      const revealBtn = findButton(tree, 'Tap to reveal all text');
      act(() => {
        revealBtn.props.onPress();
      });

      // Begin Investigation brass-gold CTA button has accessible label, palette harmony, and fires onBegin
      const beginBtn = findButton(tree, 'Begin Investigation');
      expect(beginBtn.props.accessibilityRole).toBe('button');
      expect(flattenStyle(beginBtn.props.style).backgroundColor).toBe('#D4A857');
      const beginLabelNode = beginBtn.findAllByType(Text).find((n) => n.props.children === 'BEGIN INVESTIGATION');
      expect(flattenStyle(beginLabelNode.props.style).color).toBe('#140F0A');
      act(() => {
        beginBtn.props.onPress();
      });
      expect(onBegin).toHaveBeenCalledTimes(1);

      act(() => {
        tree.unmount();
        jest.runOnlyPendingTimers();
      });
    });

    test('renders full prose immediately when reducedMotion is true', () => {
      const onBegin = jest.fn();
      let tree;
      act(() => {
        tree = renderer.create(
          <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
            <PrologueScreen onBegin={onBegin} reducedMotion />
          </SafeAreaProvider>,
        );
      });

      const texts = getAllText(tree);
      expect(texts).toContain("You've read this before.");
      expect(texts).toContain("When you write this letter, you'll remember.");
      expect(texts).not.toContain('Tap anywhere to reveal');

      act(() => tree.unmount());
    });

    test('completes all paragraphs automatically when typewriter timers run to finish', () => {
      jest.useFakeTimers();
      mockSettings = { reducedMotion: false };

      let tree;
      act(() => {
        tree = renderer.create(
          <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
            <PrologueScreen onBegin={jest.fn()} reducedMotion={false} />
          </SafeAreaProvider>,
        );
      });

      // Step at TYPE_DELAY (28ms) granularity so React flushes each character updater before paragraphIndex advances
      for (let step = 0; step < 240; step += 1) {
        act(() => {
          jest.advanceTimersByTime(28);
        });
      }

      const texts = getAllText(tree);
      expect(texts).toContain("You've read this before.");
      expect(texts).toContain("You just don't remember yet.");
      expect(texts).toContain('When the envelope arrives, it all begins.');
      expect(texts).toContain("When you write this letter, you'll remember.");
      expect(texts).not.toContain('Tap anywhere to reveal');

      act(() => {
        tree.unmount();
        jest.clearAllTimers();
      });
    });
  });

  describe('TutorialScreen', () => {
    test('navigates all 5 steps: Step 2 interactive "wrong rain" pins fragment, Step 3 READ CONNECTION demo solves & unlocks Next, Step 5 completes tutorial, and Skip has >= 44px target', () => {
      const onComplete = jest.fn();
      const onSkip = jest.fn();

      let tree;
      act(() => {
        tree = renderer.create(
          <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
            <TutorialScreen onComplete={onComplete} onSkip={onSkip} reducedMotion />
          </SafeAreaProvider>,
        );
      });

      // Skip button has >= 44x44 minimum touch target
      const skipBtn = findButton(tree, 'Skip tutorial');
      const skipStyle = flattenStyle(skipBtn.props.style);
      expect(skipStyle.minWidth).toBeGreaterThanOrEqual(44);
      expect(skipStyle.minHeight).toBeGreaterThanOrEqual(44);

      // Step 1: Intro
      expect(getAllText(tree)).toContain('Welcome to the Under-Map');
      act(() => {
        findButton(tree, 'Next').props.onPress();
      });

      // Step 2: Sense Anomalies — interactive "wrong rain" tap pins fragment
      expect(getAllText(tree)).toContain('Sense Anomalies');
      expect(getAllText(tree)).toContain('TAP "WRONG RAIN" TO PIN IT');

      const inlineWrongRain = tree.root.find(
        (node) => node.type === Text && node.props?.accessibilityLabel === 'Tap anomaly phrase wrong rain',
      );
      act(() => {
        inlineWrongRain.props.onPress();
      });
      expect(mockTriggerSelection).toHaveBeenCalled();
      expect(getAllText(tree)).toContain('PINNED · WRONG RAIN (PURGE TOOL +1)');

      act(() => {
        findButton(tree, 'Next').props.onPress();
      });

      // Step 3: Trace the Ley-Lines — Next disabled until A -> A circuit is routed around barricade
      expect(getAllText(tree)).toContain('Trace the Ley-Lines');
      expect(findButton(tree, 'Next').props.disabled).toBe(true);

      // Route A (0,0) -> (0,1) -> (0,2) -> (0,3) -> (1,3) -> A (2,3)
      const demoPath = [
        [0, 0],
        [0, 1],
        [0, 2],
        [0, 3],
        [1, 3],
        [2, 3],
      ];
      demoPath.forEach(([r, c]) => {
        act(() => {
          tree.root.findByProps({ testID: `grid-cell-${r}-${c}` }).props.onPress();
        });
      });

      const solvedTexts = getAllText(tree);
      expect(solvedTexts).toContain('✦ CIRCUIT LOCKED · TRUTH SURFACED');
      expect(solvedTexts).toContain('The rain is drawing the map, not falling from the sky.');
      expect(findButton(tree, 'Next').props.disabled).toBe(false);

      // Advance to Step 4: Outmaneuver The Other Reader
      act(() => {
        findButton(tree, 'Next').props.onPress();
      });
      expect(getAllText(tree)).toContain('Outmaneuver The Other Reader');

      // Back button returns to Step 3 cleanly, Next returns to Step 4
      act(() => {
        findButton(tree, 'Back').props.onPress();
      });
      expect(getAllText(tree)).toContain('Trace the Ley-Lines');
      act(() => {
        findButton(tree, 'Next').props.onPress();
      });

      // Advance to Step 5: Seal What You Believe
      act(() => {
        findButton(tree, 'Next').props.onPress();
      });
      expect(getAllText(tree)).toContain('Seal What You Believe');

      // Step 5 CTA becomes Begin Investigation and calls onComplete
      const finishBtn = findButton(tree, 'Begin Investigation');
      act(() => {
        finishBtn.props.onPress();
      });
      expect(onComplete).toHaveBeenCalledTimes(1);

      // Verify Skip invokes onSkip
      act(() => {
        findButton(tree, 'Skip tutorial').props.onPress();
      });
      expect(onSkip).toHaveBeenCalledTimes(1);

      act(() => tree.unmount());
    });

    test('Skip falls back to onComplete when onSkip is omitted, and DustLayer unmounts cleanly without reducedMotion', () => {
      jest.useFakeTimers();
      mockSettings = { reducedMotion: false };
      const onComplete = jest.fn();

      let tree;
      act(() => {
        tree = renderer.create(
          <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
            <TutorialScreen onComplete={onComplete} reducedMotion={false} />
          </SafeAreaProvider>,
        );
      });

      act(() => {
        findButton(tree, 'Skip tutorial').props.onPress();
      });
      expect(onComplete).toHaveBeenCalledTimes(1);

      act(() => {
        tree.unmount();
        jest.runOnlyPendingTimers();
      });
    });
  });
});
