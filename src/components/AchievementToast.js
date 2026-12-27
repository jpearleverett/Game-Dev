import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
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
  const translateY = useRef(new Animated.Value(reducedMotion ? 0 : -18)).current;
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
      translateY.setValue(-18);
      opacity.setValue(0);
      enterAnim = Animated.parallel([
        Animated.timing(translateY, { toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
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
        Animated.timing(translateY, { toValue: -14, duration: 160, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }),
      ]);
      exitAnim.start(({ finished }) => {
        if (!cancelled && finished) {
          onDismiss?.();
        }
      });
    }, 2000);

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
  const topOffset = Math.max((insets?.top || 0) + 152, 158);
  const iconName = getAchievementIconName(achievement, false);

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
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons name={iconName} size={15} color={COLORS.amberLight} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.kicker} numberOfLines={1}>
            UNLOCKED{count > 1 ? ` +${count - 1}` : ''}
          </Text>
          <Text style={styles.title} numberOfLines={1}>{achievement.title}</Text>
        </View>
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
    width: '100%',
    maxWidth: 268,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.52)',
    backgroundColor: 'rgba(15, 13, 21, 0.94)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 100,
  },
  iconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.35)',
    backgroundColor: 'rgba(212, 168, 87, 0.14)',
  },
  copy: { flex: 1, minWidth: 0 },
  kicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    letterSpacing: 1.4,
    color: COLORS.amberLight,
  },
  title: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: FONT_SIZES.xs + 1,
    color: COLORS.textPrimary,
    marginTop: 0.5,
  },
});
