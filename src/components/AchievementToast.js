import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
}

export default function AchievementToast({ toast, onDismiss, reducedMotion = false }) {
  const insets = useSafeInsetsOptional();
  const translateY = useRef(new Animated.Value(reducedMotion ? 0 : -40)).current;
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
      translateY.setValue(-40);
      opacity.setValue(0);
      enterAnim = Animated.parallel([
        Animated.timing(translateY, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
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
        Animated.timing(translateY, { toValue: -24, duration: 180, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]);
      exitAnim.start(({ finished }) => {
        if (!cancelled && finished) {
          onDismiss?.();
        }
      });
    }, 3200);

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
  const topOffset = Math.max(12, (insets?.top || 0) + 8);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { top: topOffset, opacity, transform: [{ translateY }] },
      ]}
    >
      <Pressable
        onPress={onDismiss}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={`Achievement unlocked: ${achievement.title}. Tap to dismiss.`}
      >
        <View style={styles.iconWrap}>
          <Text style={styles.icon}>{achievement.icon}</Text>
        </View>
        <View style={styles.copy}>
          <Text style={styles.kicker}>ACHIEVEMENT UNLOCKED{count > 1 ? ` +${count - 1}` : ''}</Text>
          <Text style={styles.title} numberOfLines={1}>{achievement.title}</Text>
          <Text style={styles.desc} numberOfLines={2}>{achievement.description}</Text>
        </View>
        <MaterialCommunityIcons name="chevron-up" size={20} color={COLORS.textMuted} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 100,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.45)',
    backgroundColor: 'rgba(15,12,20,0.96)',
    padding: SPACING.md,
    shadowColor: COLORS.amberLight,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(241,197,114,0.16)',
  },
  icon: { fontSize: 24 },
  copy: { flex: 1 },
  kicker: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 1.8,
    color: COLORS.amberLight,
  },
  title: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: FONT_SIZES.md,
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  desc: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.xs,
    lineHeight: 16,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});
