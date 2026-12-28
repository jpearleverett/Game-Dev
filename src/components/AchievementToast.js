import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const DEFAULT_TOP_OFFSET = 58;
let sharedTopOffset = DEFAULT_TOP_OFFSET;
const topOffsetListeners = new Set();

/**
 * Allows screens with taller sticky headers (e.g. CaseFileScreen at 152px or
 * UnderMapScreen at 168px) to dock the floating AchievementToast cleanly inside
 * their empty dark safe margin with 0px overlap on any button, pill, or board.
 */
export function setAchievementToastTopOffset(px) {
  const next = Number.isFinite(Number(px)) && Number(px) >= 0
    ? Number(px)
    : DEFAULT_TOP_OFFSET;
  if (next === sharedTopOffset) return;
  sharedTopOffset = next;
  topOffsetListeners.forEach((fn) => {
    try { fn(next); } catch (_e) { /* ignore */ }
  });
}

/**
 * Kept exported for backwards-compatibility with legacy callers.
 */
export function setAchievementToastBottomOffset(_px) {
  // no-op: top safe lane controlled via setAchievementToastTopOffset
}

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}

/**
 * Dedicated non-occluding below-header floating achievement ribbon (ZERO flex layout
 * shift, ZERO overlap with < DESK / ? / UNDO / RETRY, tool bar, Under-Map grid,
 * or bottom Surfaced Truth banner).
 * Positioned absolutely at top: topInset + topOffset, left: 16, right: 16, zIndex: 1000,
 * pointerEvents="none".
 */
export default function AchievementToast({
  toast,
  onDismiss,
  reducedMotion = false,
  topOffset = null,
}) {
  const insets = useSafeInsetsOptional();
  const topInset = Math.max(0, Math.min(insets?.top || 0, 48));
  const [dynamicTop, setDynamicTop] = useState(sharedTopOffset);

  useEffect(() => {
    topOffsetListeners.add(setDynamicTop);
    setDynamicTop(sharedTopOffset);
    return () => {
      topOffsetListeners.delete(setDynamicTop);
    };
  }, []);

  const effectiveTopOffset = Number.isFinite(Number(topOffset)) && topOffset !== null
    ? Number(topOffset)
    : dynamicTop;
  const resolvedTop = topInset + effectiveTopOffset;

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
