import React, { useMemo } from 'react';
import { Platform, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ALABASTER, COLORS } from '../constants/colors';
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
 * ScreenSurface - Pack 1 "Alabaster & Rain" shared screen frame.
 * Supports:
 * - `variant="paper"` (default, also maps legacy `'default'` / `'desk'` / `'bright'`): warm cotton gallery paper (#F7F3EA)
 * - `variant="mist"`: serene coastal twilight mist (#394A5A -> #B8C8D5) for 3D diorama stages
 * - `variant="dawn"`: morning champagne coastal mist (#D8E2E9 -> #F6F0E4) for Sealed Finale
 */
export default function ScreenSurface({
  children,
  style,
  contentStyle,
  variant = 'paper',
  overlay,
  accentColor = COLORS.alabasterWax,
  reducedMotion = false,
  frameless = false,
  atmosphere = true,
  rain = false,
  glow,
}) {
  const { containerPadding, surfacePadding, sizeClass, isLandscape } = useResponsiveLayout();
  const gameState = useGameStateOptional();
  const insets = useSafeInsetsOptional();
  const rm = reducedMotion || !!gameState?.progress?.settings?.reducedMotion;

  const resolvedVariant = useMemo(() => {
    if (variant === 'mist' || variant === 'dawn' || variant === 'paper') return variant;
    if (glow === 'violet' || glow === 'cyan') return 'mist';
    return 'paper';
  }, [variant, glow]);

  const bgColor = resolvedVariant === 'mist'
    ? ALABASTER.mistTop
    : resolvedVariant === 'dawn'
      ? ALABASTER.dawnTop
      : ALABASTER.paper;

  const calculatedPaddingBottom = useMemo(() => {
    if (isLandscape && sizeClass !== 'xlarge') return Math.max(containerPadding, 18);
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
    <View style={[styles.root, { backgroundColor: bgColor }, style]}>
      {atmosphere ? (
        <AtmosphereLayer
          reducedMotion={rm}
          variant={resolvedVariant}
          rain={rain}
          glow={glow}
        />
      ) : null}
      <View
        style={[
          styles.frame,
          {
            paddingLeft: frameless ? safeLeftInset : containerPadding + safeLeftInset,
            paddingRight: frameless ? safeRightInset : containerPadding + safeRightInset,
            paddingTop: frameless ? safeTopInset : containerPadding + safeTopInset,
            paddingBottom: frameless
              ? safeBottomInset
              : Math.max(calculatedPaddingBottom, containerPadding + safeBottomInset),
          },
        ]}
      >
        <View
          style={[
            styles.content,
            !frameless && { paddingHorizontal: surfacePadding },
            contentStyle,
          ]}
        >
          {children}
        </View>
      </View>
      {overlay || null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  frame: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
});
