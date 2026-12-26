import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { COLORS } from '../constants/colors';

const EFFECT_COLORS = {
  'word-found-burst': COLORS.underCyan,
  'achievement-unlock': COLORS.amberLight,
  'combo-streak': COLORS.underViolet,
  'cell-decay': COLORS.bloodRed,
};

/**
 * LottieEffect — lightweight native React Native animated ring payoff.
 * Replaces empty legacy Lottie JSON stubs with a crisp, zero-asset animated
 * burst ring that works identically on iOS, Android, and Web while honoring reducedMotion.
 */
export default function LottieEffect({
  name,
  active = true,
  loop = false,
  speed = 1,
  size = 220,
  reducedMotion = false,
  onFinish,
  style,
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const accent = EFFECT_COLORS[name];

  useEffect(() => {
    if (!accent || !active || reducedMotion) {
      progress.setValue(0);
      return undefined;
    }

    const duration = Math.max(240, Math.round(780 / Math.max(0.25, speed || 1)));
    progress.setValue(0);

    const pulse = Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });

    if (loop) {
      const looped = Animated.loop(pulse);
      looped.start();
      return () => looped.stop();
    }

    pulse.start(({ finished }) => {
      if (finished) onFinish?.();
    });
    return () => pulse.stop();
  }, [accent, active, loop, speed, reducedMotion, progress, onFinish]);

  if (!accent || !active || reducedMotion) return null;

  const ringScale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1.15] });
  const ringOpacity = progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.85, 0] });
  const innerScale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.88] });
  const innerOpacity = progress.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.5, 0] });

  return (
    <View pointerEvents="none" style={[styles.wrap, { width: size, height: size }, style]}>
      <Animated.View
        style={[
          styles.ring,
          {
            width: size * 0.72,
            height: size * 0.72,
            borderRadius: (size * 0.72) / 2,
            borderColor: accent,
            opacity: ringOpacity,
            transform: [{ scale: ringScale }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.ringInner,
          {
            width: size * 0.48,
            height: size * 0.48,
            borderRadius: (size * 0.48) / 2,
            borderColor: accent,
            opacity: innerOpacity,
            transform: [{ scale: innerScale }],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    borderWidth: 2,
  },
  ringInner: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
  },
});
