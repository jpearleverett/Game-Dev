import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ALABASTER } from '../constants/colors';
import { FONTS } from '../constants/typography';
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
        Animated.timing(pulse, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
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
      ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] })
      : enter.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.85] });
  const promptScale = reducedMotion || !bootReady
    ? 1
    : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.992, 1.018] });
  const promptRise = reducedMotion ? 0 : enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });

  return (
    <Pressable
      style={styles.container}
      onPress={handlePress}
      disabled={!bootReady}
      accessibilityRole="button"
      accessibilityLabel="Begin Dead Letters"
    >
      {/* Serene twilight coastal mist sky */}
      <AtmosphereLayer variant="mist" rain reducedMotion={reducedMotion} />

      {/* Center live gently orbiting carved alabaster watchtower island */}
      <View style={styles.stageWrap} pointerEvents="none">
        <AlabasterHubScene
          sceneName="splash_hub"
          reducedMotion={reducedMotion}
          interactive={false}
          autoRotateSpeed={0.14}
          cameraDistance={16.6}
          cameraY={7.6}
          lookAtY={1.55}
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
          <Text style={styles.issueKicker}>ISSUE NO. 01 · MARDEN</Text>
          <Text style={styles.title}>DEAD LETTERS</Text>
          <Text testID="splash-genre-subtitle" style={styles.genreSubtitle}>
            A MARDEN DETECTIVE MYSTERY
          </Text>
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
          <View style={[styles.waxDot, !bootReady && styles.waxDotDisabled]} />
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
    backgroundColor: ALABASTER.mistTop,
  },
  stageWrap: {
    ...StyleSheet.absoluteFill,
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
    fontSize: 10.5,
    letterSpacing: 3.2,
    color: ALABASTER.mistIvorySoft,
    overflow: 'visible',
  },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 40,
    letterSpacing: 4.2,
    color: ALABASTER.mistIvory,
    textAlign: 'center',
    textShadowColor: 'rgba(34, 48, 60, 0.35)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 12,
    overflow: 'visible',
  },
  genreSubtitle: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 2.6,
    color: 'rgba(250, 247, 240, 0.72)',
    textAlign: 'center',
    marginTop: 2,
    overflow: 'visible',
  },
  promptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 28,
    paddingVertical: 15,
    borderRadius: 999,
    backgroundColor: ALABASTER.card,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.75)',
    shadowColor: '#25323E',
    shadowOpacity: 0.24,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 22,
    elevation: 10,
    overflow: 'hidden',
  },
  promptPillDisabled: {
    backgroundColor: 'rgba(253, 251, 247, 0.7)',
    shadowOpacity: 0.1,
    elevation: 2,
  },
  promptTopLip: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  waxDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: ALABASTER.wax,
  },
  waxDotDisabled: {
    backgroundColor: 'rgba(178, 42, 42, 0.38)',
  },
  promptText: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 16,
    letterSpacing: 0.6,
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
    color: 'rgba(250, 247, 240, 0.72)',
    textAlign: 'center',
  },
});
