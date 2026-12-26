import React from 'react';
import { Animated, Pressable, Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';

import SolvedStampAnimation from '../SolvedStampAnimation';

describe('SolvedStampAnimation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('renders null when not visible', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <SolvedStampAnimation visible={false} onContinue={jest.fn()} reducedMotion />,
      );
    });
    expect(tree.toJSON()).toBeNull();
    act(() => tree.unmount());
  });

  test('remains visible at scale 1 and opacity 1 when reducedMotion is enabled', () => {
    const onContinue = jest.fn();
    let tree;
    act(() => {
      tree = renderer.create(
        <SolvedStampAnimation
          visible
          reducedMotion
          intelName="THE SILVER STAIRCASE"
          onContinue={onContinue}
        />,
      );
    });

    // Find the Animated.View that applies transform: [{ scale }, { rotate }]
    const animatedViews = tree.root.findAllByType(Animated.View);
    const stampView = animatedViews.find((node) => {
      const style = Array.isArray(node.props.style)
        ? Object.assign({}, ...node.props.style.filter(Boolean))
        : node.props.style;
      return Array.isArray(style?.transform) && style.transform.some((t) => t && 'scale' in t);
    });

    expect(stampView).toBeTruthy();
    const flatStyle = Object.assign({}, ...stampView.props.style.filter(Boolean));
    const scaleEntry = flatStyle.transform.find((t) => 'scale' in t);
    // Animated.Value._value must be 1 (never stuck at 0!)
    expect(scaleEntry.scale._value).toBe(1);
    expect(flatStyle.opacity._value).toBe(1);

    const texts = tree.root.findAllByType(Text).map((t) => t.props.children);
    expect(texts).toContain('INTEL');
    expect(texts).toContain('ACQUIRED');
    expect(texts).toContain('THE SILVER STAIRCASE');

    const overlay = tree.root.find(
      (node) =>
        node.props?.accessibilityLabel === 'Tap to continue' &&
        typeof node.props?.onPress === 'function',
    );
    act(() => {
      overlay.props.onPress();
    });
    expect(onContinue).toHaveBeenCalledTimes(1);

    act(() => tree.unmount());
  });

  test('full-motion mode mounts and cleans up timers/animations on unmount without throwing', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <SolvedStampAnimation visible reducedMotion={false} onContinue={jest.fn()} />,
      );
    });
    expect(tree.toJSON()).toBeTruthy();
    act(() => {
      tree.unmount();
      jest.advanceTimersByTime(3000);
    });
  });
});
