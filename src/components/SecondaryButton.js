import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as haptics from '../utils/haptics';
import { ALABASTER } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import useResponsiveLayout from '../hooks/useResponsiveLayout';
import { useAudioOptional } from '../context/AudioContext';

export default function SecondaryButton({
  label,
  onPress,
  style,
  icon,
  arrow = false,
  size = 'default',
  variant = 'paper',
  disabled = false,
  fullWidth = false,
  testID,
}) {
  const { moderateScale, sizeClass } = useResponsiveLayout();
  const audio = useAudioOptional();
  const isMist = variant === 'mist';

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
    const paddingVerticalBase = sizeClass === 'xsmall' ? 9 : 11;
    const paddingHorizontalBase = sizeClass === 'xsmall' ? 14 : 18;
    const sizeFactor = size === 'compact' ? 0.85 : 1;
    return {
      inner: {
        paddingVertical: paddingVerticalBase * sizeFactor,
        paddingHorizontal: paddingHorizontalBase * sizeFactor,
        gap: size === 'compact' ? 6 : 8,
      },
      label: {
        fontSize: moderateScale(FONT_SIZES.sm) * sizeFactor,
      },
      glyph: {
        fontSize: moderateScale(15) * sizeFactor,
      },
    };
  }, [moderateScale, sizeClass, size]);

  const fgColor = isMist ? ALABASTER.mistIvory : ALABASTER.inkSlate;
  const fgGlyph = isMist ? ALABASTER.mistIvorySoft : ALABASTER.inkMuted;

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.wrapper,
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
            isMist
              ? {
                backgroundColor: pressed && !disabled ? ALABASTER.mistGlassStrong : ALABASTER.mistGlass,
                borderColor: ALABASTER.mistGlassBorder,
              }
              : {
                backgroundColor: pressed && !disabled ? '#EFE9DD' : 'rgba(253, 251, 247, 0.82)',
                borderColor: pressed && !disabled ? 'rgba(31, 34, 36, 0.22)' : 'rgba(31, 34, 36, 0.12)',
              },
          ]}
        >
          {arrow ? (
            <Text
              style={[styles.glyph, responsiveStyles.glyph, { color: fgGlyph }]}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              ‹
            </Text>
          ) : null}
          {icon ? (
            typeof icon === 'string' ? (
              <Text style={[styles.glyph, responsiveStyles.glyph, { color: fgColor }]}>{icon}</Text>
            ) : (
              <View style={styles.iconWrapper}>{icon}</View>
            )
          ) : null}
          <Text
            style={[styles.label, responsiveStyles.label, { color: fgColor }]}
            adjustsFontSizeToFit
            numberOfLines={1}
            minimumFontScale={0.78}
          >
            {String(label || '')}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 999,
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
    transform: [{ scale: 0.98 }],
  },
  inner: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerFull: {
    width: '100%',
  },
  iconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    fontFamily: FONTS.primaryBold,
  },
  label: {
    fontFamily: FONTS.secondaryBold,
    letterSpacing: 0.4,
    textAlign: 'center',
  },
});
