import React, { useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, Animated, Image as RNImage, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ALABASTER, GRADIENTS } from '../constants/colors';

const NOISE = require('../../assets/images/ui/backgrounds/noise-texture.png');

/** A delicate falling coastal rain streak for twilight mist stages. */
function RainStreak({ x, length, delay, duration, height, tint }) {
  const y = useRef(new Animated.Value(-length)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(y, { toValue: height + length, duration, delay, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [y, height, length, duration, delay]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x,
        top: 0,
        width: 1,
        height: length,
        backgroundColor: tint,
        transform: [{ translateY: y }, { rotate: '7deg' }],
      }}
    />
  );
}

/** A slow-drifting soft mist / sunlight bloom with feathered concentric rings. */
function MistVeil({ size, top, left, right, bottom, color, reducedMotion, dx, dy, dur, opacity = 0.24 }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: dur, useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: dur, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t, reducedMotion, dur]);
  const tx = t.interpolate({ inputRange: [0, 1], outputRange: [0, dx] });
  const ty = t.interpolate({ inputRange: [0, 1], outputRange: [0, dy] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: size,
        height: size,
        borderRadius: size / 2,
        top,
        left,
        right,
        bottom,
        backgroundColor: color,
        opacity,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateX: tx }, { translateY: ty }],
      }}
    >
      <View
        style={{
          width: size * 0.64,
          height: size * 0.64,
          borderRadius: (size * 0.64) / 2,
          backgroundColor: color,
          opacity: 0.45,
        }}
      />
    </Animated.View>
  );
}

/**
 * AtmosphereLayer - Pack 1 "Alabaster & Rain" atmospheric backdrops:
 * - `variant="paper"` (default): warm cotton gallery paper (#F7F3EA) with subtle organic grain, zero dark vignettes.
 * - `variant="mist"`: serene coastal twilight mist (#394A5A -> #6D8599 -> #B8C8D5) with soft drifting veil & delicate rain.
 * - `variant="dawn"`: morning champagne coastal mist (#D8E2E9 -> #EFF0EC -> #F6F0E4) with soft sunlit horizon.
 */
export default function AtmosphereLayer({
  reducedMotion = false,
  rain = false,
  glow = 'amber',
  variant,
}) {
  const { width, height } = useWindowDimensions();
  const resolvedVariant = variant
    || (glow === 'violet' || glow === 'cyan' ? 'mist' : 'paper');
  const isMist = resolvedVariant === 'mist';
  const isDawn = resolvedVariant === 'dawn';
  const showRain = Boolean(rain && isMist && !reducedMotion && width > 0);

  const streaks = useMemo(() => {
    if (!showRain) return [];
    const count = 12;
    return Array.from({ length: count }).map((_, i) => ({
      key: i,
      x: Math.round((i / count) * width + ((i * 53) % 37)),
      length: 44 + ((i * 29) % 64),
      delay: (i * 210) % 2800,
      duration: 1800 + ((i * 230) % 1600),
    }));
  }, [showRain, width]);

  const baseColors = isMist
    ? GRADIENTS.mistSky
    : isDawn
      ? GRADIENTS.dawnMist
      : GRADIENTS.galleryPaper;
  const bloom = Math.max(320, Math.round(width * 0.96));

  if (!isMist && !isDawn) {
    // Pure warm cotton gallery paper: serene, airy, zero dark vignette
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: ALABASTER.paper }]}>
        <LinearGradient
          colors={baseColors}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <MistVeil
          size={bloom}
          top={-bloom * 0.45}
          right={-bloom * 0.25}
          color="rgba(242, 194, 73, 0.14)"
          reducedMotion={reducedMotion}
          dx={-12}
          dy={10}
          dur={24000}
          opacity={0.22}
        />
        <RNImage
          source={NOISE}
          style={[StyleSheet.absoluteFill, styles.paperGrain]}
          resizeMode="repeat"
        />
      </View>
    );
  }

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.root,
        { backgroundColor: isDawn ? ALABASTER.dawnTop : ALABASTER.mistTop },
      ]}
    >
      <LinearGradient
        colors={baseColors}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <MistVeil
        size={bloom}
        top={-bloom * 0.4}
        right={-bloom * 0.28}
        color={isDawn ? 'rgba(255, 246, 224, 0.42)' : 'rgba(220, 232, 242, 0.24)'}
        reducedMotion={reducedMotion}
        dx={-18}
        dy={12}
        dur={22000}
        opacity={isDawn ? 0.36 : 0.24}
      />
      <MistVeil
        size={bloom * 1.1}
        bottom={-bloom * 0.45}
        left={-bloom * 0.34}
        color={isDawn ? 'rgba(242, 194, 73, 0.20)' : 'rgba(184, 200, 213, 0.32)'}
        reducedMotion={reducedMotion}
        dx={16}
        dy={-10}
        dur={26000}
        opacity={isDawn ? 0.28 : 0.3}
      />

      <RNImage
        source={NOISE}
        style={[StyleSheet.absoluteFill, styles.mistGrain]}
        resizeMode="repeat"
      />

      {streaks.map((s) => (
        <RainStreak
          key={s.key}
          x={s.x}
          length={s.length}
          delay={s.delay}
          duration={s.duration}
          height={height}
          tint="rgba(240, 245, 250, 0.14)"
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    overflow: 'hidden',
  },
  paperGrain: {
    width: '100%',
    height: '100%',
    opacity: 0.032,
  },
  mistGrain: {
    width: '100%',
    height: '100%',
    opacity: 0.045,
  },
});
