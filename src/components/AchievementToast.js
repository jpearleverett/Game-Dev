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
 * Compact top-edge achievement notification ribbon.
 * Anchored cleanly inside the top bar gap (y = top + 4, height 36, maxWidth 232)
 * with pointerEvents="none" and crisp 1.8s auto-dismiss so it NEVER overlaps
 * chapter titles, story prose, CaseFile tool pills, or Under-Map cells.
 */
export default function AchievementToast({ toast, onDismiss, reducedMotion = false }) {
  const insets = useSafeInsetsOptional();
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
        Animated.timing(translateY, { toValue: 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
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
        Animated.timing(translateY, { toValue: -12, duration: 150, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 140, useNativeDriver: true }),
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
  const topOffset = Math.max((insets?.top || 0) + 4, 6);
  const suffix = count > 1 ? ` +${count - 1}` : '';

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        styles.wrap,
        { top: topOffset, opacity, transform: [{ translateY }] },
      ]}
    >
      <View
        style={styles.card}
        accessibilityLabel={`Achievement unlocked: ${achievement.title}`}
      >
        <Text style={styles.ribbonText} numberOfLines={1}>
          <Text style={styles.ribbonPrefix}>✦ UNLOCKED · </Text>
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
    alignItems: 'center',
    zIndex: 9999,
    elevation: 100,
  },
  card: {
    height: 36,
    maxWidth: 232,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D4A853',
    backgroundColor: '#10121CEB',
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 100,
  },
  ribbonText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 11.5,
    color: COLORS.textPrimary,
    letterSpacing: 0.2,
  },
  ribbonPrefix: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.0,
    color: '#D4A853',
  },
});
