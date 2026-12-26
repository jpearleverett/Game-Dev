import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { COMIC_SCREENS } from '../assets/comicAssets';

export default function SplashScreen({ onContinue, bootReady }) {
  const enter = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.timing(enter, {
      toValue: 1,
      duration: 700,
      delay: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [enter]);

  useEffect(() => {
    if (!bootReady) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bootReady, pulse]);

  const handlePress = () => {
    if (!bootReady) return;
    onContinue?.();
  };

  const promptOpacity = bootReady
    ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] })
    : enter.interpolate({ inputRange: [0, 1], outputRange: [0, 0.85] });
  const promptScale = bootReady ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1.03] }) : 1;
  const promptRise = enter.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });

  return (
    <Pressable
      style={styles.container}
      onPress={handlePress}
      disabled={!bootReady}
      accessibilityRole="button"
      accessibilityLabel="Begin Dead Letters"
    >
      <Image source={COMIC_SCREENS.splash_cover} style={styles.image} contentFit="cover" pointerEvents="none" />
      <LinearGradient
        colors={['rgba(7,5,4,0.82)', 'rgba(7,5,4,0.18)', 'rgba(7,5,4,0.12)', 'rgba(7,5,4,0.88)']}
        locations={[0, 0.28, 0.62, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.content} pointerEvents="none">
        <View style={styles.masthead}>
          <Text style={styles.issueKicker}>ISSUE NO. 01 · A MARDEN MYSTERY</Text>
          <Text style={styles.title}>DEAD LETTERS</Text>
        </View>

        <Animated.View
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
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 72,
    paddingBottom: 64,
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
  promptContainer: {
    paddingHorizontal: 28,
    paddingVertical: 16,
    borderRadius: 18,
    backgroundColor: COLORS.overlayDark,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.35)',
    shadowColor: COLORS.shadowStrong,
    shadowOpacity: 0.65,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 22,
    elevation: 10,
  },
  promptContainerDisabled: {
    borderColor: 'rgba(157, 150, 141, 0.35)',
    shadowOpacity: 0.2,
    elevation: 2,
  },
  promptText: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.lg,
    letterSpacing: 2,
    color: COLORS.accentSecondary,
    textTransform: 'uppercase',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
    overflow: 'visible',
  },
  promptTextDisabled: {
    color: COLORS.textMuted,
    textShadowColor: 'transparent',
  },
});
