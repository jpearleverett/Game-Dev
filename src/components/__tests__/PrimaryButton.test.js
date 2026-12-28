import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';

const mockTriggerLight = jest.fn();
const mockTriggerSelection = jest.fn();
jest.mock('../../utils/haptics', () => ({
  triggerLight: (...args) => mockTriggerLight(...args),
  triggerSelection: (...args) => mockTriggerSelection(...args),
  impactHaptic: jest.fn(),
  selectionHaptic: jest.fn(),
}));

const mockPlaySelect = jest.fn();
jest.mock('../../context/AudioContext', () => ({
  useAudioOptional: () => ({ playSelect: mockPlaySelect }),
}));

import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import { COLORS } from '../../constants/colors';

function MockIcon({ name, color, size }) {
  return <View testID="mock-icon" accessibilityLabel={`${name}:${color}:${size}`} />;
}

const findButtonNode = (root, label) =>
  root.find(
    (node) =>
      node.props?.accessibilityRole === 'button' &&
      node.props?.accessibilityLabel === label &&
      typeof node.props?.onPress === 'function',
  );

describe('PrimaryButton & SecondaryButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('PrimaryButton enforces dark ink color on passed React element icons and shrinks gracefully', () => {
    const onPress = jest.fn();
    let tree;
    act(() => {
      tree = renderer.create(
        <PrimaryButton
          label="Cross the threshold"
          onPress={onPress}
          icon={<MockIcon name="compass" size={18} color={COLORS.textSecondary} />}
        />,
      );
    });

    // Passed icon must be cloned to charcoal ink #1F2224 for high contrast on sculptural warm-ivory pill
    const clonedIcon = tree.root.findByProps({ testID: 'mock-icon' });
    expect(clonedIcon.props.accessibilityLabel).toBe('compass:#1F2224:18');

    const pressable = findButtonNode(tree.root, 'Cross the threshold');
    const resolvedStyle = StyleSheet.flatten(
      typeof pressable.props.style === 'function'
        ? pressable.props.style({ pressed: false })
        : pressable.props.style,
    );
    expect(resolvedStyle.flexShrink).toBe(1);
    expect(resolvedStyle.minWidth).toBe(0);

    const texts = tree.root.findAllByType(Text);
    const labelText = texts.find((t) => t.props.children === 'Cross the threshold');
    expect(labelText).toBeTruthy();
    expect(labelText.props.numberOfLines).toBe(1);
    expect(labelText.props.adjustsFontSizeToFit).toBe(true);
    // Non-arrow icon keeps trailing chevron ›
    expect(texts.some((t) => t.props.children === '›')).toBe(true);

    act(() => {
      pressable.props.onPressIn();
      pressable.props.onPress();
    });
    expect(mockTriggerLight).toHaveBeenCalledTimes(1);
    expect(mockPlaySelect).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);

    act(() => tree.unmount());
  });

  test('PrimaryButton suppresses duplicate trailing chevron when left icon is an arrow', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <PrimaryButton
          label="Begin Investigation"
          onPress={jest.fn()}
          icon={<MockIcon name="arrow-right" size={18} color={COLORS.textSecondary} />}
        />,
      );
    });

    const texts = tree.root.findAllByType(Text);
    expect(texts.map((t) => t.props.children)).toContain('Begin Investigation');
    expect(texts.map((t) => t.props.children)).not.toContain('›');
    const labelNode = texts.find((t) => t.props.children === 'Begin Investigation');
    const labelStyle = StyleSheet.flatten(labelNode.props.style);
    expect(labelStyle.letterSpacing).toBeLessThanOrEqual(0.8);

    act(() => tree.unmount());
  });

  test('SecondaryButton supports fullWidth and routes press-in haptics through src/utils/haptics.js', () => {
    const onPress = jest.fn();
    let tree;
    act(() => {
      tree = renderer.create(
        <SecondaryButton label="Come Back Tomorrow" onPress={onPress} fullWidth />,
      );
    });

    const pressable = findButtonNode(tree.root, 'Come Back Tomorrow');
    const resolvedStyle = StyleSheet.flatten(
      typeof pressable.props.style === 'function'
        ? pressable.props.style({ pressed: false })
        : pressable.props.style,
    );
    expect(resolvedStyle.width).toBe('100%');
    expect(resolvedStyle.alignSelf).toBe('stretch');

    act(() => {
      pressable.props.onPressIn();
      pressable.props.onPress();
    });
    expect(mockTriggerSelection).toHaveBeenCalledTimes(1);
    expect(mockPlaySelect).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);

    act(() => tree.unmount());
  });
});
