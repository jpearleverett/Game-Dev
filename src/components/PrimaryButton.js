import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as haptics from '../utils/haptics';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { RADIUS } from '../constants/layout';
import useResponsiveLayout from '../hooks/useResponsiveLayout';
import { useAudioOptional } from '../context/AudioContext';

const VARIANTS = {
  primary: {
    // btn-coral from the design: coral-bright -> coral, dark-ink label.
    idle: [COLORS.coralBright, COLORS.coral],
    pressed: [COLORS.coral, '#b14e3f'],
    disabled: ['#2b2a32', '#242329'],
    shadow: 'rgba(224,113,95,0.34)',
    text: '#2a120c',
    textDisabled: 'rgba(246, 236, 219, 0.5)',
    glyph: '#2a120c',
    glyphDisabled: 'rgba(214, 201, 186, 0.52)',
  },
};

export default function PrimaryButton({
  label,
  onPress,
  style,
  disabled = false,
  icon,
  arrow = true,
  tone = 'primary',
  fullWidth = false,
}) {
  const { moderateScale, scaleRadius, sizeClass } = useResponsiveLayout();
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
  const isLongLabel = normalizedLabel.length >= 18;

  const responsiveStyles = useMemo(() => {
    const paddingVertical = sizeClass === 'xsmall' ? 12 : sizeClass === 'small' ? 13 : sizeClass === 'medium' ? 14 : 16;
    const paddingHorizontal = sizeClass === 'xsmall' ? 12 : sizeClass === 'small' ? 13 : sizeClass === 'medium' ? 14 : 20;
    const arrowSpacing = showTrailingArrow ? (sizeClass === 'xsmall' ? 3 : 5) : 0;
    const contentGap = sizeClass === 'xsmall' ? 5 : sizeClass === 'small' ? 6 : 7;

    const baseFontSize =
      sizeClass === 'xsmall'
        ? 13
        : sizeClass === 'small'
          ? (isLongLabel ? 13 : 14)
          : sizeClass === 'medium'
            ? (isLongLabel ? 13.5 : 14.5)
            : (isLongLabel ? 15 : 16);
    const letterSpacing =
      sizeClass === 'xsmall'
        ? 0.5
        : sizeClass === 'small'
          ? (isLongLabel ? 0.5 : 0.7)
          : sizeClass === 'medium'
            ? (isLongLabel ? 0.55 : 0.8)
            : (isLongLabel ? 0.8 : 1.1);

    return {
      wrapper: {
        borderRadius: scaleRadius(RADIUS.lg),
        shadowRadius: sizeClass === 'xsmall' ? 8 : 14,
        shadowOffset: { width: 0, height: sizeClass === 'xsmall' ? 6 : 10 },
      },
      gradient: {
        paddingVertical,
        paddingHorizontal,
        borderRadius: scaleRadius(RADIUS.lg),
      },
      label: {
        fontSize: moderateScale(baseFontSize),
        letterSpacing,
      },
      icon: {
        fontSize: moderateScale(isLongLabel ? FONT_SIZES.md : FONT_SIZES.lg),
      },
      arrow: {
        fontSize: moderateScale(isLongLabel ? FONT_SIZES.md : FONT_SIZES.lg),
        marginLeft: arrowSpacing,
      },
      content: {
        gap: contentGap,
      },
    };
  }, [showTrailingArrow, isLongLabel, moderateScale, scaleRadius, sizeClass]);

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
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.wrapper,
        responsiveStyles.wrapper,
        style,
        fullWidth && styles.wrapperFull,
        { shadowColor: palette.shadow },
        pressed && !disabled && styles.wrapperPressed,
        disabled && styles.wrapperDisabled,
      ]}
    >
      {({ pressed }) => {
        const colors = disabled ? palette.disabled : pressed ? palette.pressed : palette.idle;
        return (
          <LinearGradient
            colors={colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.gradient, responsiveStyles.gradient]}
          >
            <View style={styles.gloss} pointerEvents="none" />
            <View style={[styles.content, responsiveStyles.content]}>
              {renderedIcon}
              <Text
                style={[styles.label, responsiveStyles.label, { color: disabled ? palette.textDisabled : palette.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.68}
              >
                {String(label || '').toUpperCase()}
              </Text>
              {showTrailingArrow ? (
                <Text
                  style={[styles.arrow, responsiveStyles.arrow, { color: iconColor }]}
                >
                  ›
                </Text>
              ) : null}
            </View>
          </LinearGradient>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    elevation: 6,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    minHeight: 44,
  },
  wrapperFull: {
    alignSelf: 'stretch',
    flexGrow: 1,
  },
  wrapperPressed: {
    transform: [{ translateY: 1 }],
    opacity: 0.96,
  },
  wrapperDisabled: {
    elevation: 0,
  },
  gradient: {
    borderRadius: RADIUS.lg,
    justifyContent: 'center',
    minWidth: 0,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  iconWrapper: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: FONTS.primaryBold,
    flexShrink: 1,
  },
  icon: {
    fontFamily: FONTS.primaryBold,
    flexShrink: 0,
  },
  arrow: {
    fontFamily: FONTS.primaryBold,
    flexShrink: 0,
  },
  gloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 10,
    backgroundColor: 'rgba(255, 240, 222, 0.18)',
  },
});
