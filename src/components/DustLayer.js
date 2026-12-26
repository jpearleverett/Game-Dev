import React, { useEffect, useRef, useMemo } from 'react';
import { Animated, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useGameStateOptional } from '../context/GameContext';

const PARTICLE_COUNT = 12;

// Pre-generate normalized particle seeds once so layout resizes stay deterministic
const PARTICLE_SEEDS = Array.from({ length: PARTICLE_COUNT }).map((_, i) => ({
  key: i,
  delay: i * 800,
  xFrac: ((i * 37 + 13) % 97) / 97,
  yFrac: ((i * 53 + 29) % 89) / 89,
  size: 1.5 + ((i * 17) % 25) / 10,
  fadeDuration: 4000 + ((i * 719) % 4000),
  driftDuration: 10000 + ((i * 1013) % 5000),
}));

const Particle = ({ delay, initialX, initialY, size, fadeDuration, driftDuration }) => {
  const anim = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(initialX)).current;
  const translateY = useRef(new Animated.Value(initialY)).current;

  const fadeLoopRef = useRef(null);
  const driftLoopRef = useRef(null);

  useEffect(() => {
    let timer = null;

    const runAnimation = () => {
      translateX.setValue(initialX);
      translateY.setValue(initialY);

      fadeLoopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(anim, {
            toValue: 1,
            duration: fadeDuration,
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: fadeDuration,
            useNativeDriver: true,
          }),
        ]),
      );
      fadeLoopRef.current.start();

      driftLoopRef.current = Animated.loop(
        Animated.timing(translateY, {
          toValue: initialY - 100,
          duration: driftDuration,
          useNativeDriver: true,
        }),
      );
      driftLoopRef.current.start();
    };

    timer = setTimeout(runAnimation, delay);

    return () => {
      if (timer) clearTimeout(timer);
      if (fadeLoopRef.current) fadeLoopRef.current.stop();
      if (driftLoopRef.current) driftLoopRef.current.stop();
      anim.stopAnimation();
      translateY.stopAnimation();
    };
  }, [delay, initialX, initialY, fadeDuration, driftDuration, anim, translateX, translateY]);

  const opacity = useMemo(
    () =>
      anim.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0, 0.4, 0],
      }),
    [anim],
  );

  return (
    <Animated.View
      style={[
        styles.particle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          opacity,
          transform: [{ translateX }, { translateY }],
        },
      ]}
    />
  );
};

export default function DustLayer({ reducedMotion = false }) {
  const { width, height } = useWindowDimensions();
  const gameState = useGameStateOptional();
  const rm = reducedMotion || Boolean(gameState?.progress?.settings?.reducedMotion);

  const particles = useMemo(
    () =>
      PARTICLE_SEEDS.map((seed) => ({
        ...seed,
        initialX: Math.round(seed.xFrac * width),
        initialY: Math.round(seed.yFrac * height),
      })),
    [width, height],
  );

  if (rm || width <= 0 || height <= 0) {
    return null;
  }

  return (
    <View style={styles.container} pointerEvents="none">
      {particles.map((config) => (
        <Particle
          key={config.key}
          delay={config.delay}
          initialX={config.initialX}
          initialY={config.initialY}
          size={config.size}
          fadeDuration={config.fadeDuration}
          driftDuration={config.driftDuration}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
    overflow: 'hidden',
  },
  particle: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 245, 220, 0.3)', // Warm dust color
  },
});
