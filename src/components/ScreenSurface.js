import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, StatusBar, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import useResponsiveLayout from '../hooks/useResponsiveLayout';
import AtmosphereLayer from './AtmosphereLayer';
import { useGameStateOptional } from '../context/GameContext';

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return null;
  }
}

/**
 * ScreenSurface — the shared frame every screen sits in. As of the Inkbleed Noir
 * re-skin its backdrop IS the cinematic AtmosphereLayer (deep ink gradient, grain,
 * glow blooms, drifting rain, vignette), so the whole app reads as one
 * atmospheric place. A faint accent light-sweep drifts over the top.
 *
 * `glow`: 'amber' (the daily noir world, default) | 'violet'/'cyan' (the Under-Map's
 * supernatural layer). Reduced motion is honored globally (read from settings).
 */
export default function ScreenSurface({
  children,
  style,
  contentStyle,
  variant = 'default',
  overlay,
  accentColor = COLORS.accentPrimary,
  reducedMotion = false,
  frameless = false,
  atmosphere = true,
  glow,
}) {
  const sweepAnim = useRef(new Animated.Value(0)).current;
  const { containerPadding, surfacePadding, sizeClass, isLandscape } = useResponsiveLayout();
  const gameState = useGameStateOptional();
  const insets = useSafeInsetsOptional();
  const rm = reducedMotion || !!gameState?.progress?.settings?.reducedMotion;
  const glowTone = glow || (variant === 'bright' ? 'amber' : 'amber');

  useEffect(() => {
    if (rm) {
      sweepAnim.setValue(0.5);
      return undefined;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(sweepAnim, { toValue: 1, duration: 7000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(sweepAnim, { toValue: 0, duration: 7000, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [sweepAnim, rm]);

  const highlightColor = useMemo(
    () => (variant === 'desk' ? COLORS.accentPrimary : accentColor),
    [variant, accentColor],
  );

  const sweepTranslate = sweepAnim.interpolate({ inputRange: [0, 1], outputRange: [-220, 220] });
  const sweepOpacity = sweepAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.12, 0] });

  const calculatedPaddingBottom = useMemo(() => {
    if (isLandscape && sizeClass !== 'xlarge') return Math.max(containerPadding, 20);
    return containerPadding + 8;
  }, [containerPadding, isLandscape, sizeClass]);

  const fallbackTopInset = Platform.select({
    ios: 44,
    android: StatusBar.currentHeight || 24,
    default: 12,
  });
  const fallbackBottomInset = Platform.select({
    ios: 20,
    android: 12,
    default: 8,
  });

  const safeTopInset = insets
    ? Math.max(insets.top, Platform.OS === 'web' ? 12 : 8)
    : fallbackTopInset;
  const safeBottomInset = insets
    ? Math.max(insets.bottom, 8)
    : fallbackBottomInset;
  const safeLeftInset = insets?.left || 0;
  const safeRightInset = insets?.right || 0;

  return (
    <View style={[styles.root, style]}>
      {atmosphere ? <AtmosphereLayer reducedMotion={rm} glow={glowTone} /> : null}
      <View
        style={[
          styles.frame,
          {
            paddingLeft: containerPadding + safeLeftInset,
            paddingRight: containerPadding + safeRightInset,
            paddingTop: containerPadding + safeTopInset,
            paddingBottom: Math.max(calculatedPaddingBottom, containerPadding + safeBottomInset),
          },
        ]}
      >
        <View pointerEvents="none" style={styles.lightSweepClip}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.lightSweep,
              {
                opacity: sweepOpacity,
                transform: [{ translateX: sweepTranslate }, { rotate: '10deg' }],
              },
            ]}
          >
            <LinearGradient
              colors={['transparent', highlightColor, 'transparent']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
        <View
          style={[
            styles.inner,
            !frameless && { paddingHorizontal: surfacePadding, paddingVertical: surfacePadding },
            contentStyle,
          ]}
        >
          {children}
        </View>
      </View>
      {overlay}
    </View>
  );
}

const CLIP_OVERFLOW = Platform.OS === 'web' ? 'clip' : 'hidden';

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.ink,
    overflow: CLIP_OVERFLOW,
  },
  frame: {
    flex: 1,
    justifyContent: 'flex-start',
    overflow: CLIP_OVERFLOW,
  },
  inner: {
    flex: 1,
  },
  lightSweepClip: {
    ...StyleSheet.absoluteFill,
    overflow: CLIP_OVERFLOW,
  },
  lightSweep: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 240,
    opacity: 0,
  },
});
