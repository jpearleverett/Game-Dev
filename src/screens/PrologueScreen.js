import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING } from '../constants/layout';
import { useAudioOptional } from '../context/AudioContext';
import { triggerLight } from '../utils/haptics';

const LINES = [
  "You've read this before.",
  "You just don't remember yet.",
  'When the envelope arrives, it all begins.',
  "When you write this letter, you'll remember.",
];

export default function PrologueScreen({ onBegin, reducedMotion = false }) {
  const insets = useSafeAreaInsets();
  const audio = useAudioOptional?.();
  const [revealedAll, setRevealedAll] = useState(Boolean(reducedMotion));
  const fadeAnims = useRef(LINES.map(() => new Animated.Value(reducedMotion ? 1 : 0))).current;
  const ctaAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const animRef = useRef(null);

  const handleBeginPress = useCallback(() => {
    audio?.playPageFlip?.();
    triggerLight();
    onBegin?.();
  }, [audio, onBegin]);

  const revealAll = useCallback(() => {
    animRef.current?.stop?.();
    fadeAnims.forEach((a) => a.setValue(1));
    ctaAnim.setValue(1);
    setRevealedAll(true);
  }, [ctaAnim, fadeAnims]);

  useEffect(() => {
    if (reducedMotion) {
      revealAll();
      return undefined;
    }

    fadeAnims.forEach((a) => a.setValue(0));
    ctaAnim.setValue(0);
    setRevealedAll(false);

    const sequence = Animated.stagger(
      220,
      [
        ...fadeAnims.map((anim) =>
          Animated.timing(anim, {
            toValue: 1,
            duration: 380,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ),
        Animated.timing(ctaAnim, {
          toValue: 1,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ],
    );
    animRef.current = sequence;
    sequence.start(({ finished }) => {
      if (finished) setRevealedAll(true);
    });

    return () => {
      sequence.stop();
    };
  }, [reducedMotion, fadeAnims, ctaAnim, revealAll]);

  const topPad = Math.max((insets?.top || 0) + 14, 24);
  const bottomPad = Math.max((insets?.bottom || 0) + 20, 28);

  return (
    <View style={styles.container}>
      <Pressable
        testID="prologue-tap-skip"
        style={styles.topTapArea}
        onPress={revealAll}
        disabled={revealedAll}
        accessibilityRole={revealedAll ? undefined : 'button'}
        accessibilityLabel={revealedAll ? undefined : 'Tap to reveal all text'}
      >
        {/* Full-bleed comic cold-open artwork */}
        <View style={styles.artStage} pointerEvents="none">
          <Image
            source={COMIC_SCREENS.prologue_letter}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={0}
            priority="high"
          />
          <LinearGradient
            colors={['rgba(10,8,7,0.68)', 'rgba(10,8,7,0.08)', 'rgba(10,8,7,0.35)', '#0C0A09']}
            locations={[0, 0.28, 0.72, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>

        {/* Subtle issue masthead */}
        <View style={[styles.masthead, { paddingTop: topPad }]} pointerEvents="none">
          <Text style={styles.kicker}>PROLOGUE · MARDEN</Text>
        </View>

        {/* Prose stage */}
        <View style={styles.proseStage}>
          <View style={styles.proseBlock}>
            <Text style={styles.captionBar}>4:47 PM · A BLACK ENVELOPE WAITS AT YOUR THRESHOLD</Text>
            {LINES.map((line, index) => (
              <Animated.Text
                key={index}
                style={[
                  styles.line,
                  index === LINES.length - 1 && styles.lineAccent,
                  { opacity: fadeAnims[index] },
                ]}
              >
                {line}
              </Animated.Text>
            ))}
          </View>
        </View>
      </Pressable>

      {/* Direct action straight into Issue 01 */}
      <Animated.View style={[styles.footer, { paddingBottom: bottomPad, opacity: ctaAnim }]}>
        <Pressable
          onPress={handleBeginPress}
          accessibilityRole="button"
          accessibilityLabel="Begin Investigation"
          style={({ pressed }) => [styles.brassCtaWrap, pressed && styles.brassCtaPressed]}
        >
          {({ pressed }) => (
            <LinearGradient
              colors={pressed ? ['#C99743', '#A37228'] : ['#E3B462', '#D29E47', '#B88433']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.brassCtaGrad}
            >
              <View style={styles.brassCtaGloss} pointerEvents="none" />
              <Text style={styles.brassCtaText} numberOfLines={1}>BEGIN INVESTIGATION</Text>
              <MaterialCommunityIcons name="arrow-right" size={19} color="#140F0A" />
            </LinearGradient>
          )}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#100D0A',
  },
  topTapArea: {
    flex: 1,
  },
  artStage: {
    height: '56%',
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  masthead: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
  },
  kicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 3.2,
    color: '#E3B462',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
    overflow: 'visible',
  },
  proseStage: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  proseBlock: {
    gap: 12,
  },
  captionBar: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 2,
    color: '#D2C8B9',
    marginBottom: 6,
    opacity: 0.9,
  },
  line: {
    fontFamily: FONTS.secondary,
    fontSize: 21,
    lineHeight: 30,
    color: '#F6ECDB',
  },
  lineAccent: {
    color: '#E3B462',
    fontFamily: FONTS.secondaryBold,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: SPACING.md,
  },
  brassCtaWrap: {
    width: '100%',
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#D4A857',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 236, 194, 0.45)',
    shadowColor: '#000000',
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  brassCtaPressed: {
    transform: [{ translateY: 1 }],
    opacity: 0.95,
  },
  brassCtaGrad: {
    minHeight: 52,
    paddingHorizontal: 20,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  brassCtaGloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 11,
    backgroundColor: 'rgba(255, 245, 224, 0.24)',
  },
  brassCtaText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 15,
    letterSpacing: 1.2,
    color: '#140F0A',
  },
});
