import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const DEFAULT_BOTTOM_OFFSET = 18;
let sharedBottomOffset = DEFAULT_BOTTOM_OFFSET;
const bottomOffsetListeners = new Set();

/**
 * Allows screens with bottom-docked cards (e.g. CaseFileScreen open clue card or
 * UnderMapScreen bottom bar) to lift the floating AchievementToast cleanly above
 * active bottom controls without editing App.js or shifting layout.
 */
export function setAchievementToastBottomOffset(px) {
  const next = Number.isFinite(Number(px)) && Number(px) >= 0
    ? Number(px)
    : DEFAULT_BOTTOM_OFFSET;
  if (next === sharedBottomOffset) return;
  sharedBottomOffset = next;
  bottomOffsetListeners.forEach((fn) => {
    try { fn(next); } catch (_e) { /* ignore */ }
  });
}

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}

/**
 * True floating bottom-safe overlay achievement pill (ZERO flex layout shift,
 * ZERO header / tool-bar / ? / UNDO / RETRY overlap!).
 * Positioned absolutely at bottom: Math.max(insets.bottom + 8, bottomOffset),
 * left: 16, right: 16, zIndex: 1000, pointerEvents="none".
 */
export default function AchievementToast({
  toast,
  onDismiss,
  reducedMotion = false,
  bottomOffset = null,
}) {
  const insets = useSafeInsetsOptional();
  const bottomInset = Math.max(0, Math.min(insets?.bottom || 0, 40));
  const [dynamicBottom, setDynamicBottom] = useState(sharedBottomOffset);

  useEffect(() => {
    bottomOffsetListeners.add(setDynamicBottom);
    setDynamicBottom(sharedBottomOffset);
    return () => {
      bottomOffsetListeners.delete(setDynamicBottom);
    };
  }, []);

  const effectiveBottomOffset = Number.isFinite(Number(bottomOffset)) && bottomOffset !== null
    ? Number(bottomOffset)
    : dynamicBottom;
  const resolvedBottom = Math.max(bottomInset + 8, effectiveBottomOffset);

  const translateY = useRef(new Animated.Value(reducedMotion ? 0 : 14)).current;
  const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    if (!toast) return undefined;
    let cancelled = false;
    let enterAnim = null;
    let exitAnim = null;

    if (reducedMotion) {
      translateY.setValue(0);
      opacity.setValue(1);
    } else {
      translateY.setValue(14);
      opacity.setValue(0);
      enterAnim = Animated.parallel([
        Animated.timing(translateY, {
          toValue: 0,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]);
      enterAnim.start();
    }

    const timer = setTimeout(() => {
      if (cancelled) return;
      if (reducedMotion) {
        onDismiss?.();
        return;
      }
      exitAnim = Animated.parallel([
        Animated.timing(translateY, {
          toValue: 10,
          duration: 170,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
      ]);
      exitAnim.start(({ finished }) => {
        if (!cancelled && finished) {
          onDismiss?.();
        }
      });
    }, 1800);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      enterAnim?.stop();
      exitAnim?.stop();
      translateY.stopAnimation();
      opacity.stopAnimation();
    };
  }, [toast, onDismiss, opacity, translateY, reducedMotion]);

  if (!toast?.achievement) return null;
  const { achievement, count } = toast;
  const suffix = count > 1 ? ` (+${count - 1})` : '';

  return (
    <Animated.View
      testID="achievement-toast-banner"
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        styles.wrap,
        {
          bottom: resolvedBottom,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <View
        style={styles.inner}
        accessibilityLabel={`Achievement unlocked: ${achievement.title}`}
      >
        <Text style={styles.ribbonText} numberOfLines={1}>
          <Text style={styles.ribbonPrefix}>✦ ACHIEVEMENT UNLOCKED · </Text>
          {achievement.title}
          {suffix}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 1000,
    elevation: 50,
    borderRadius: 12,
    backgroundColor: '#121521',
    borderWidth: 1,
    borderColor: '#D4A853',
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    overflow: 'hidden',
  },
  inner: {
    minHeight: 36,
    width: '100%',
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ribbonText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.textPrimary,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  ribbonPrefix: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 0.9,
    color: '#D4A853',
  },
});
