import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ALABASTER } from '../constants/colors';
import { FONTS } from '../constants/typography';
import { ALABASTER_ASSETS } from '../assets/alabasterAssets';
import AtmosphereLayer from '../components/AtmosphereLayer';
import AlabasterHubScene from '../components/three/AlabasterHubScene';
import { getNativeBuildBadge } from '../utils/buildInfo';
import { useAudioOptional } from '../context/AudioContext';
import { triggerMedium } from '../utils/haptics';

export default function SplashScreen({ onContinue, bootReady, reducedMotion = false }) {
  const insets = useSafeAreaInsets();
  const audio = useAudioOptional?.();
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
      duration: 560,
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
        Animated.timing(pulse, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bootReady, pulse, reducedMotion]);

  const handlePress = () => {
    if (!bootReady) return;
    audio?.playSelect?.();
    triggerMedium();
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
      ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] })
      : enter.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.85] });
  const promptScale = reducedMotion || !bootReady
    ? 1
    : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.994, 1.014] });
  const promptRise = reducedMotion ? 0 : enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });

  return (
    <Pressable
      style={styles.container}
      onPress={handlePress}
      disabled={!bootReady}
      accessibilityRole="button"
      accessibilityLabel="Begin Dead Letters"
    >
      {/* Seamless twilight coastal mist sky with warm dusk rose-taupe/cream horizon blush */}
      <AtmosphereLayer variant="splash" reducedMotion={reducedMotion} />

      {/* Full-screen 100% absoluteFill Blender 3D Splash Sanctuary responsively framed at 65% viewport width */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <AlabasterHubScene
          variant="splash"
          sceneName="splash_hub"
          reducedMotion={reducedMotion}
          interactive={false}
          autoRotateSpeed={0.045}
          showClouds
          targetWidthFill={0.65}
          lookAtY={1.08}
          cameraFov={24}
          testID="splash-alabaster-3d"
        />
      </View>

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
          <Text style={styles.issueKicker}>ISSUE I · MARDEN</Text>
          <Text style={styles.title}>DEAD LETTERS</Text>
        </Animated.View>

        <Animated.View
          testID="splash-enter-cta"
          style={[
            styles.promptPill,
            !bootReady && styles.promptPillDisabled,
            { opacity: promptOpacity, transform: [{ scale: promptScale }, { translateY: promptRise }] },
          ]}
        >
          <View style={styles.promptTopLip} pointerEvents="none" />
          <Image
            source={ALABASTER_ASSETS.wax_seal}
            style={[styles.waxSealImg, !bootReady && styles.waxSealDisabled]}
            contentFit="contain"
            cachePolicy="memory-disk"
          />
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
    backgroundColor: '#35485B',
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  masthead: {
    alignItems: 'center',
    gap: 8,
    marginTop: 22,
  },
  issueKicker: {
    fontFamily: FONTS.secondary,
    fontSize: 12.5,
    letterSpacing: 3.6,
    color: 'rgba(245, 241, 232, 0.88)',
    overflow: 'visible',
  },
  title: {
    fontFamily: FONTS.secondary,
    fontWeight: '500',
    fontSize: 40,
    letterSpacing: 4.8,
    color: '#EDE8DE',
    textAlign: 'center',
    textShadowColor: 'rgba(28, 42, 54, 0.18)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
    overflow: 'visible',
  },
  promptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 11,
    paddingLeft: 14,
    paddingRight: 26,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: '#F5F1E8',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.86)',
    shadowColor: '#253340',
    shadowOpacity: 0.22,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 22,
    elevation: 9,
    marginBottom: 18,
  },
  promptPillDisabled: {
    backgroundColor: 'rgba(245, 241, 232, 0.72)',
    shadowOpacity: 0.1,
    elevation: 2,
  },
  promptTopLip: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
  },
  waxSealImg: {
    width: 28,
    height: 28,
  },
  waxSealDisabled: {
    opacity: 0.45,
  },
  promptText: {
    fontFamily: FONTS.primary,
    fontSize: 16,
    letterSpacing: 0.2,
    color: ALABASTER.ink,
    textAlign: 'center',
    overflow: 'visible',
  },
  promptTextDisabled: {
    color: ALABASTER.inkMuted,
  },
  buildBadge: {
    position: 'absolute',
    left: 16,
    right: 16,
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1.2,
    color: 'rgba(62, 76, 88, 0.72)',
    textAlign: 'center',
  },
});
