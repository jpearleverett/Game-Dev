import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const RIBBON_HEIGHT = 40;

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}

/**
 * Zero-overlap IN-FLOW top achievement banner.
 * Rendered directly above AppNavigator inside App.js's root flex column (NO position: 'absolute').
 * Smoothly animates height 0 -> 40 (plus safe-area top inset when present) with solid #121521 fill
 * and #D4A853 bottom hairline, pointerEvents="none", and crisp 1.8s auto-dismiss so it NEVER covers
 * a single pixel of < DESK, ?, UNDO, RETRY, chapter titles, or prose on any screen.
 */
export default function AchievementToast({ toast, onDismiss, reducedMotion = false }) {
  const insets = useSafeInsetsOptional();
  const topInset = Math.max(0, Math.min(insets?.top || 0, 48));
  const targetHeight = RIBBON_HEIGHT + topInset;
  const heightAnim = useRef(new Animated.Value(reducedMotion ? targetHeight : 0)).current;
  const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    if (!toast) return undefined;
    let cancelled = false;
    let enterAnim = null;
    let exitAnim = null;

    if (reducedMotion) {
      heightAnim.setValue(targetHeight);
      opacity.setValue(1);
    } else {
      heightAnim.setValue(0);
      opacity.setValue(0);
      enterAnim = Animated.parallel([
        Animated.timing(heightAnim, {
          toValue: targetHeight,
          duration: 190,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 160,
          useNativeDriver: false,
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
        Animated.timing(heightAnim, {
          toValue: 0,
          duration: 160,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 140,
          useNativeDriver: false,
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
      heightAnim.stopAnimation();
      opacity.stopAnimation();
    };
  }, [toast, onDismiss, opacity, heightAnim, targetHeight, reducedMotion]);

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
          height: heightAnim,
          paddingTop: topInset,
          opacity,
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
    width: '100%',
    backgroundColor: '#121521',
    borderBottomWidth: 1,
    borderBottomColor: '#D4A853',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  inner: {
    height: RIBBON_HEIGHT,
    width: '100%',
    paddingHorizontal: 14,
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
