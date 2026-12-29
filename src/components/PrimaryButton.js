import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as haptics from '../utils/haptics';
import { ALABASTER } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import useResponsiveLayout from '../hooks/useResponsiveLayout';
import { useAudioOptional } from '../context/AudioContext';

const VARIANTS = {
  primary: {
    // Sculptural raised warm-ivory pill matching ref_alabaster_splash & pack1_alabaster_sealed
    idle: ['#F7F3EA', '#EFEAE0'],
    pressed: ['#ECE6DA', '#E3DCD0'],
    disabled: ['#EAE5DC', '#E3DED5'],
    border: 'rgba(255, 255, 255, 0.78)',
    shadow: 'rgba(34, 44, 54, 0.20)',
    text: ALABASTER.ink,
    textDisabled: 'rgba(31, 34, 36, 0.42)',
    glyph: ALABASTER.ink,
    glyphDisabled: 'rgba(31, 34, 36, 0.36)',
    waxDot: ALABASTER.wax,
  },
  wax: {
    idle: ['#C43535', '#A62727'],
    pressed: ['#A62727', '#8A1F1F'],
    disabled: ['#C9A9A6', '#BC9C99'],
    border: 'rgba(178, 42, 42, 0.32)',
    shadow: 'rgba(130, 28, 28, 0.24)',
    text: '#FDFBF7',
    textDisabled: 'rgba(253, 251, 247, 0.65)',
    glyph: '#FDFBF7',
    glyphDisabled: 'rgba(253, 251, 247, 0.55)',
    waxDot: '#F2C249',
  },
};

export default function PrimaryButton({
  label,
  onPress,
  style,
  disabled = false,
  icon,
  arrow = true,
  waxDot = false,
  tone = 'primary',
  fullWidth = false,
  testID,
}) {
  const { moderateScale, sizeClass } = useResponsiveLayout();
  const audio = useAudioOptional();

  const palette = VARIANTS[tone] || VARIANTS.primary;

  const handlePress = useCallback(() => {
    if (disabled) return;
    onPress?.();
  }, [disabled, onPress]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    (haptics.triggerLight || haptics.impactHaptic)?.();
    audio?.playSelect?.();
  }, [disabled, audio]);

  const isArrowIcon = useMemo(() => {
    if (!icon) return false;
    if (typeof icon === 'string') {
      return /[→›»➜➔]/.test(icon) || icon.trim() === '->';
    }
    if (React.isValidElement(icon)) {
      const iconName = String(icon.props?.name || '').toLowerCase();
      return iconName.includes('arrow') || iconName.includes('chevron');
    }
    return false;
  }, [icon]);

  const showTrailingArrow = Boolean(arrow) && !isArrowIcon;
  const normalizedLabel = String(label || '');
  const isLongLabel = normalizedLabel.length >= 22;

  const responsiveStyles = useMemo(() => {
    const paddingVertical = sizeClass === 'xsmall' ? 12 : sizeClass === 'small' ? 13 : 14;
    const paddingHorizontal = sizeClass === 'xsmall' ? 18 : 26;
    const baseFontSize = sizeClass === 'xsmall'
      ? 14
      : isLongLabel
        ? 14.5
        : 16;
    return {
      gradient: {
        paddingVertical,
        paddingHorizontal,
      },
      label: {
        fontSize: moderateScale(baseFontSize),
      },
      icon: {
        fontSize: moderateScale(FONT_SIZES.md),
      },
      arrow: {
        fontSize: moderateScale(16),
      },
    };
  }, [isLongLabel, moderateScale, sizeClass]);

  const iconColor = disabled ? palette.glyphDisabled : palette.glyph;

  const renderedIcon = useMemo(() => {
    if (!icon) return null;
    if (typeof icon === 'string') {
      return (
        <Text style={[styles.icon, responsiveStyles.icon, { color: iconColor }]}>
          {icon}
        </Text>
      );
    }
    if (React.isValidElement(icon)) {
      return (
        <View style={styles.iconWrapper}>
          {React.cloneElement(icon, { color: iconColor })}
        </View>
      );
    }
    return <View style={styles.iconWrapper}>{icon}</View>;
  }, [icon, iconColor, responsiveStyles.icon]);

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={normalizedLabel}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.wrapper,
        { shadowColor: palette.shadow },
        fullWidth && styles.wrapperFull,
        style,
        pressed && !disabled && styles.wrapperPressed,
        disabled && styles.wrapperDisabled,
      ]}
    >
      {({ pressed }) => (
        <LinearGradient
          colors={disabled ? palette.disabled : pressed ? palette.pressed : palette.idle}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[
            styles.gradient,
            responsiveStyles.gradient,
            { borderColor: palette.border },
          ]}
        >
          <View style={styles.topLip} pointerEvents="none" />
          <View style={styles.content}>
            {waxDot && !renderedIcon ? (
              <View
                style={[
                  styles.waxDot,
                  { backgroundColor: disabled ? 'rgba(178, 42, 42, 0.35)' : palette.waxDot },
                ]}
              />
            ) : null}
            {renderedIcon}
            <Text
              style={[
                styles.label,
                responsiveStyles.label,
                { color: disabled ? palette.textDisabled : palette.text },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {normalizedLabel}
            </Text>
            {showTrailingArrow ? (
              <Text
                style={[
                  styles.arrow,
                  responsiveStyles.arrow,
                  { color: disabled ? palette.glyphDisabled : palette.glyph },
                ]}
              >
                ›
              </Text>
            ) : null}
          </View>
        </LinearGradient>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 999,
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 7 },
    elevation: 6,
    alignSelf: 'stretch',
    flexShrink: 1,
    minWidth: 0,
  },
  wrapperFull: {
    width: '100%',
  },
  wrapperPressed: {
    transform: [{ scale: 0.986 }],
    shadowOpacity: 0.14,
  },
  wrapperDisabled: {
    opacity: 0.72,
    elevation: 1,
  },
  gradient: {
    minHeight: 50,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  topLip: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  waxDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  label: {
    fontFamily: FONTS.primary,
    letterSpacing: 0.25,
    textAlign: 'center',
  },
  iconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontFamily: FONTS.primary,
  },
  arrow: {
    fontFamily: FONTS.primary,
    marginLeft: 2,
  },
});
