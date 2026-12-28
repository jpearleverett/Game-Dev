import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { getNativeBuildBadge } from '../utils/buildInfo';

export default function SplashScreen({ onContinue, bootReady, reducedMotion = false }) {
  const insets = useSafeAreaInsets();
  const enter = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const pulse = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const nativeBuildBadge = getNativeBuildBadge();

  useEffect(() => {
    if (reducedMotion) {
      enter.setValue(1);
      return undefined;
    }
    const anim = Animated.timing(enter, {
      toValue: 1,
      duration: 500,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [enter, reducedMotion]);

  useEffect(() => {
    if (!bootReady) return undefined;
    if (reducedMotion) {
      pulse.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bootReady, pulse, reducedMotion]);

  const handlePress = () => {
    if (!bootReady) return;
    onContinue?.();
  };

  const titleOpacity = reducedMotion
    ? 1
    : enter.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });
  const titleRise = reducedMotion
    ? 0
    : enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  const promptOpacity = reducedMotion
    ? (bootReady ? 1 : 0.85)
    : bootReady
      ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] })
      : enter.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.88] });
  const promptScale = reducedMotion || !bootReady
    ? 1
    : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.99, 1.025] });
  const promptRise = reducedMotion ? 0 : enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });

  return (
    <Pressable
      style={styles.container}
      onPress={handlePress}
      disabled={!bootReady}
      accessibilityRole="button"
      accessibilityLabel="Begin Dead Letters"
    >
      <Image
        source={COMIC_SCREENS.splash_cover}
        style={styles.image}
        contentFit="cover"
        transition={0}
        priority="high"
        cachePolicy="memory-disk"
        pointerEvents="none"
      />
      <LinearGradient
        colors={['rgba(7,5,4,0.82)', 'rgba(7,5,4,0.18)', 'rgba(7,5,4,0.20)', 'rgba(7,5,4,0.90)']}
        locations={[0, 0.26, 0.60, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        style={[
          styles.content,
          {
            paddingTop: Math.max((insets?.top || 0) + 28, 72),
            paddingBottom: Math.max((insets?.bottom || 0) + 32, 64),
          },
        ]}
        pointerEvents="none"
      >
        <Animated.View
          style={[
            styles.masthead,
            { opacity: titleOpacity, transform: [{ translateY: titleRise }] },
          ]}
        >
          <Text style={styles.issueKicker}>ISSUE NO. 01 · A MARDEN MYSTERY</Text>
          <Text style={styles.title}>DEAD LETTERS</Text>
          <Text testID="splash-genre-subtitle" style={styles.genreSubtitle}>
            NOIR MYSTERY · TACTICAL LEY‑LINE PUZZLE
          </Text>
        </Animated.View>

        <Animated.View
          testID="splash-enter-cta"
          style={[
            styles.promptContainer,
            !bootReady && styles.promptContainerDisabled,
            { opacity: promptOpacity, transform: [{ scale: promptScale }, { translateY: promptRise }] },
          ]}
        >
          <Text
            style={[styles.promptText, !bootReady && styles.promptTextDisabled]}
            accessibilityRole="text"
          >
            {bootReady ? 'Tap to Enter the Case' : 'Opening the case…'}
          </Text>
        </Animated.View>
      </View>
      {nativeBuildBadge ? (
        <Text
          testID="splash-native-build-badge"
          pointerEvents="none"
          style={[styles.buildBadge, { bottom: Math.max((insets?.bottom || 0) + 10, 14) }]}
        >
          {nativeBuildBadge}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  image: {
    ...StyleSheet.absoluteFill,
    opacity: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  masthead: {
    alignItems: 'center',
    gap: 6,
  },
  issueKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 3,
    color: COLORS.underCyan,
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
    overflow: 'visible',
  },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 40,
    letterSpacing: 4,
    color: COLORS.offWhite,
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 12,
    overflow: 'visible',
  },
  genreSubtitle: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.1,
    color: '#F1C572',
    textAlign: 'center',
    marginTop: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
    overflow: 'visible',
  },
  promptContainer: {
    paddingHorizontal: 28,
    paddingVertical: 16,
    borderRadius: 18,
    backgroundColor: 'rgba(11, 13, 19, 0.84)',
    borderWidth: 1.5,
    borderColor: 'rgba(241, 197, 114, 0.82)',
    shadowColor: '#000000',
    shadowOpacity: 0.82,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 24,
    elevation: 14,
  },
  promptContainerDisabled: {
    borderColor: 'rgba(157, 150, 141, 0.35)',
    shadowOpacity: 0.2,
    elevation: 2,
  },
  promptText: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.lg,
    letterSpacing: 2.2,
    color: '#F9DF9F',
    textTransform: 'uppercase',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
    overflow: 'visible',
  },
  promptTextDisabled: {
    color: COLORS.textMuted,
    textShadowColor: 'transparent',
  },
  buildBadge: {
    position: 'absolute',
    left: 16,
    right: 16,
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1.2,
    color: '#9A9282',
    opacity: 0.78,
    textAlign: 'center',
  },
});
