import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as haptics from '../utils/haptics';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { RADIUS } from '../constants/layout';
import useResponsiveLayout from '../hooks/useResponsiveLayout';
import { useAudioOptional } from '../context/AudioContext';

export default function SecondaryButton({
  label,
  onPress,
  style,
  icon,
  arrow = false,
  size = 'default',
  disabled = false,
  fullWidth = false,
}) {
  const { moderateScale, scaleRadius, sizeClass } = useResponsiveLayout();
  const audio = useAudioOptional();

  const handlePress = useCallback(() => {
    if (disabled) return;
    onPress?.();
  }, [onPress, disabled]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    (haptics.triggerSelection || haptics.selectionHaptic)?.();
    audio?.playSelect?.();
  }, [disabled, audio]);

  const responsiveStyles = useMemo(() => {
    const paddingVerticalBase =
      sizeClass === 'xsmall' ? 10 : sizeClass === 'small' ? 11 : 12;
    const paddingHorizontalBase =
      sizeClass === 'xsmall' ? 12 : sizeClass === 'small' ? 14 : 18;
    const letterSpacingBase = sizeClass === 'xsmall' ? 1.0 : 1.4;

    const sizeFactor = size === 'compact' ? 0.85 : 1;
    const fontSize = moderateScale(FONT_SIZES.sm) * sizeFactor;
    const paddingVertical = paddingVerticalBase * sizeFactor;
    const paddingHorizontal = paddingHorizontalBase * sizeFactor;
    const letterSpacing = letterSpacingBase * (size === 'compact' ? 0.9 : 1);
    const gap = size === 'compact' ? 6 : 8;

    return {
      wrapper: {
        borderRadius: scaleRadius(RADIUS.md),
      },
      inner: {
        borderRadius: scaleRadius(RADIUS.md),
        paddingVertical,
        paddingHorizontal,
        gap,
      },
      label: {
        fontSize,
        letterSpacing,
      },
      glyph: {
        fontSize,
      },
    };
  }, [moderateScale, scaleRadius, sizeClass, size]);

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.wrapper,
        responsiveStyles.wrapper,
        fullWidth && styles.wrapperFull,
        style,
        pressed && !disabled && styles.wrapperPressed,
        disabled && { opacity: 0.5 },
      ]}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.inner,
            responsiveStyles.inner,
            fullWidth && styles.innerFull,
            {
              backgroundColor: pressed && !disabled ? 'rgba(30, 33, 42, 0.9)' : 'rgba(21, 24, 32, 0.85)',
              borderColor: pressed && !disabled ? COLORS.panelOutline : COLORS.panelAperture,
            },
          ]}
        >
          {arrow ? (
            <Text
              style={[styles.glyph, responsiveStyles.glyph, { color: COLORS.textMuted }]}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              ‹
            </Text>
          ) : null}
          {icon ? (
            typeof icon === 'string' ? (
              <Text style={[styles.glyph, responsiveStyles.glyph, { color: COLORS.textSecondary }]}>{icon}</Text>
            ) : (
              <View style={styles.iconWrapper}>{icon}</View>
            )
          ) : null}
          <Text
            style={[styles.label, responsiveStyles.label]}
            adjustsFontSizeToFit
            numberOfLines={1}
            minimumFontScale={0.72}
          >
            {String(label || '').toUpperCase()}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: RADIUS.md,
    alignSelf: 'flex-start',
    overflow: 'hidden',
    flexShrink: 1,
    minWidth: 0,
    minHeight: 44,
  },
  wrapperFull: {
    alignSelf: 'stretch',
    width: '100%',
  },
  wrapperPressed: {
    transform: [{ translateY: 1 }],
  },
  inner: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(21, 24, 32, 0.85)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 0,
    gap: 8,
  },
  innerFull: {
    width: '100%',
    justifyContent: 'center',
  },
  iconWrapper: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: FONTS.primarySemiBold,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  glyph: {
    fontFamily: FONTS.primaryBold,
    color: COLORS.textMuted,
    flexShrink: 0,
  },
});
