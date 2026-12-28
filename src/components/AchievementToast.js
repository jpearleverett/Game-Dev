import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 24, bottom: 16, left: 0, right: 0 };
  }
}

/**
 * 100% opaque full-width top-edge slide-in achievement banner.
 * Spans the full viewport width (top: 0, left: 0, right: 0) with solid obsidian fill (#121521)
 * and a thin brass bottom rule (#D4A853), pointerEvents="none", and crisp 1.8s auto-dismiss
 * so zero header text or utility buttons bleed through and zero achievement titles truncate.
 */
export default function AchievementToast({ toast, onDismiss, reducedMotion = false }) {
  const insets = useSafeInsetsOptional();
  const translateY = useRef(new Animated.Value(reducedMotion ? 0 : -56)).current;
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
      translateY.setValue(-56);
      opacity.setValue(0);
      enterAnim = Animated.parallel([
        Animated.timing(translateY, { toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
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
        Animated.timing(translateY, { toValue: -56, duration: 170, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }),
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
  }, [toast, onDismiss, opacity, reducedMotion, translateY]);

  if (!toast?.achievement) return null;
  const { achievement, count } = toast;
  const paddingTop = Math.max(insets?.top || 0, 8);
  const suffix = count > 1 ? ` (+${count - 1})` : '';

  return (
    <Animated.View
      testID="achievement-toast-banner"
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        styles.wrap,
        {
          paddingTop,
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
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: '#121521',
    borderBottomWidth: 1.5,
    borderBottomColor: '#D4A853',
    paddingBottom: 10,
    paddingHorizontal: 16,
    zIndex: 9999,
    elevation: 100,
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  inner: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 24,
  },
  ribbonText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textPrimary,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  ribbonPrefix: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.0,
    color: '#D4A853',
  },
});
