import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import { getAchievementIconName } from '../data/achievementsData';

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
        Animated.timing(translateY, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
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
    }, 2500);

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
  const topOffset = Math.max((insets?.top || 0) + 60, 74);
  const iconName = getAchievementIconName(achievement, false);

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
          <MaterialCommunityIcons name={iconName} size={18} color={COLORS.amberLight} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.kicker}>ACHIEVEMENT UNLOCKED{count > 1 ? ` +${count - 1}` : ''}</Text>
          <Text style={styles.title} numberOfLines={1}>{achievement.title}</Text>
        </View>
        <MaterialCommunityIcons name="chevron-up" size={16} color={COLORS.textMuted} />
      </Pressable>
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
    width: '100%',
    maxWidth: 348,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.48)',
    backgroundColor: '#13101A',
    paddingHorizontal: 14,
    paddingVertical: 9,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 100,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.3)',
    backgroundColor: 'rgba(241,197,114,0.12)',
  },
  copy: { flex: 1, minWidth: 0 },
  kicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.6,
    color: COLORS.amberLight,
  },
  title: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textPrimary,
    marginTop: 1,
  },
});
