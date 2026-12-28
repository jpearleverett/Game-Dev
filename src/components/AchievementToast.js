import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

/**
 * Kept exported for backwards-compatibility with screens that previously lifted
 * bottom-anchored toasts. In Wave 14+, AchievementToast occupies a dedicated
 * compact top-edge safe ribbon (`top: topInset + 6`) so it never overlaps
 * Under-Map Surfaced Truth banners or Story tool bars / reading areas.
 */
export function setAchievementToastBottomOffset(_px) {
  // no-op: top-edge safe lane prevents overlap across all screens
}

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}

/**
 * Dedicated non-occluding top-edge floating achievement ribbon (ZERO flex layout
 * shift, ZERO overlap with bottom Under-Map Surfaced Truth banner or Story prose).
 * Positioned absolutely at top: topInset + 6, left: 16, right: 16, zIndex: 1000,
 * pointerEvents="none".
 */
export default function AchievementToast({
  toast,
  onDismiss,
  reducedMotion = false,
}) {
  const insets = useSafeInsetsOptional();
  const topInset = Math.max(0, Math.min(insets?.top || 0, 48));
  const resolvedTop = topInset + 6;

  const translateY = useRef(new Animated.Value(reducedMotion ? 0 : -16)).current;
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
      translateY.setValue(-16);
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
          toValue: -12,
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
          top: resolvedTop,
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
          <Text style={styles.ribbonPrefix}>✦ ACHIEVEMENT · </Text>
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
    borderRadius: 10,
    backgroundColor: 'rgba(18, 21, 33, 0.96)',
    borderWidth: 1,
    borderColor: '#D4A853',
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    overflow: 'hidden',
  },
  inner: {
    minHeight: 30,
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ribbonText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 11.5,
    lineHeight: 15,
    color: COLORS.textPrimary,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  ribbonPrefix: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.85,
    color: '#D4A853',
  },
});
