import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING } from '../constants/layout';

export default function SolvedStampAnimation({ visible, onContinue, reducedMotion = false, intelName }) {
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const stampScale = useRef(new Animated.Value(0)).current;
  const stampRotation = useRef(new Animated.Value(0)).current;
  const stampOpacity = useRef(new Animated.Value(0)).current;
  const tapPromptOpacity = useRef(new Animated.Value(0)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      overlayOpacity.setValue(0);
      stampScale.setValue(0);
      stampRotation.setValue(0);
      stampOpacity.setValue(0);
      tapPromptOpacity.setValue(0);
      shakeAnim.setValue(0);
      return;
    }

    if (reducedMotion) {
      // Reduced motion: show the stamp immediately at full scale and full opacity.
      stampScale.setValue(1);
      stampRotation.setValue(1);
      shakeAnim.setValue(0);
      overlayOpacity.setValue(1);
      stampOpacity.setValue(1);
      tapPromptOpacity.setValue(1);
      return undefined;
    }

    // Full animation sequence
    const entranceAnimation = Animated.sequence([
      // 1. Fade in overlay
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      // 2. Stamp impact animation
      Animated.parallel([
        // Scale: quick expand with bounce
        Animated.sequence([
          Animated.spring(stampScale, {
            toValue: 1.2,
            speed: 50,
            bounciness: 8,
            useNativeDriver: true,
          }),
          Animated.spring(stampScale, {
            toValue: 1,
            speed: 12,
            bounciness: 6,
            useNativeDriver: true,
          }),
          // Trigger shake when scale hits 1 (approx)
          Animated.sequence([
            Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: -8, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: 6, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: -4, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: 2, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
          ]),
        ]),
        // Rotation: slight tilt
        Animated.spring(stampRotation, {
          toValue: 1,
          speed: 30,
          bounciness: 4,
          useNativeDriver: true,
        }),
        // Opacity: fade in quickly
        Animated.timing(stampOpacity, {
          toValue: 1,
          duration: 150,
          useNativeDriver: true,
        }),
      ]),
      // 3. Show tap prompt after stamp settles
      Animated.timing(tapPromptOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
    ]);
    entranceAnimation.start();

    // Pulse animation for tap prompt
    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(tapPromptOpacity, {
          toValue: 0.5,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(tapPromptOpacity, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    );

    // Start pulse after initial animation
    const pulseTimer = setTimeout(() => {
      pulseAnimation.start();
    }, 1000);

    return () => {
      clearTimeout(pulseTimer);
      entranceAnimation.stop();
      pulseAnimation.stop();
    };
  }, [visible, reducedMotion, overlayOpacity, stampScale, stampRotation, stampOpacity, tapPromptOpacity, shakeAnim]);

  if (!visible) {
    return null;
  }

  const rotationInterpolate = stampRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['-8deg', '-5deg'],
  });

  return (
    <Pressable
      style={styles.overlay}
      onPress={onContinue}
      accessibilityRole="button"
      accessibilityLabel="Tap to continue"
    >
      <Animated.View style={[styles.overlayBackground, { opacity: overlayOpacity }]} />
      
      <Animated.View style={[styles.contentContainer, { transform: [{ translateX: shakeAnim }] }]}>
        <Animated.View
          style={[
            styles.stampContainer,
            {
              opacity: stampOpacity,
              transform: [
                { scale: stampScale },
                { rotate: rotationInterpolate },
              ],
            },
          ]}
        >
          {/* Outer stamp border */}
          <View style={styles.stampOuter}>
            {/* Inner stamp border */}
            <View style={styles.stampInner}>
              {/* Stamp text */}
              <Text style={styles.stampText}>INTEL</Text>
              <Text style={styles.subtitleText}>ACQUIRED</Text>
            </View>
          </View>
          
          {/* Ink texture overlay */}
          <View style={styles.inkTexture} />
        </Animated.View>

        {intelName && (
            <Animated.Text style={[styles.intelNameText, { opacity: stampOpacity }]}>
                {intelName}
            </Animated.Text>
        )}

        <Animated.View style={[styles.tapPromptContainer, { opacity: tapPromptOpacity }]}>
          <Text style={styles.tapPromptText}>TAP TO CONTINUE</Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlayBackground: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
  },
  contentContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xxl,
  },
  stampContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stampOuter: {
    width: 280,
    height: 140,
    borderWidth: 8,
    borderColor: '#d32f2f',
    borderRadius: 8,
    backgroundColor: 'rgba(211, 47, 47, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    // Shadow for depth
    shadowColor: '#d32f2f',
    shadowOpacity: 0.6,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  stampInner: {
    width: 256,
    height: 116,
    borderWidth: 4,
    borderColor: '#d32f2f',
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(211, 47, 47, 0.08)',
  },
  stampText: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 48,
    fontWeight: '900',
    letterSpacing: 6,
    color: '#d32f2f',
    textTransform: 'uppercase',
    textShadowColor: 'rgba(211, 47, 47, 0.4)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 8,
    // RN 0.86 defaults every <Text> to overflow:'hidden'
    // (defaultTextToOverflowHidden), which clips this glow to the
    // text box. RN prepends its default, so this wins.
    overflow: 'visible',
    marginBottom: -2,
  },
  subtitleText: {
    fontFamily: FONTS.monoBold,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 4,
    color: '#d32f2f',
    textTransform: 'uppercase',
    textShadowColor: 'rgba(211, 47, 47, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
    overflow: 'visible',
  },
  intelNameText: {
    fontFamily: FONTS.monoBold,
    fontSize: 24,
    color: COLORS.accentSecondary,
    letterSpacing: 2,
    textTransform: 'uppercase',
    textAlign: 'center',
    maxWidth: 300,
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
    overflow: 'visible',
  },
  inkTexture: {
    ...StyleSheet.absoluteFill,
    opacity: 0.15,
    backgroundColor: 'transparent',
    // Simulate ink grain effect with multiple borders
    borderWidth: 1,
    borderColor: 'rgba(211, 47, 47, 0.3)',
    borderRadius: 8,
  },
  tapPromptContainer: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    backgroundColor: 'rgba(21, 24, 32, 0.85)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.accentSecondary,
  },
  tapPromptText: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.md,
    letterSpacing: 3,
    color: COLORS.accentSecondary,
    textTransform: 'uppercase',
  },
});
