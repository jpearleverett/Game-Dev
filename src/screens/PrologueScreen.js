import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import PrimaryButton from '../components/PrimaryButton';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING } from '../constants/layout';

const LINES = [
  "You've read this before.",
  "You just don't remember yet.",
  'When the envelope arrives, it all begins.',
  "When you write this letter, you'll remember.",
];

export default function PrologueScreen({ onBegin, reducedMotion = false }) {
  const insets = useSafeAreaInsets();
  const [revealedAll, setRevealedAll] = useState(Boolean(reducedMotion));
  const fadeAnims = useRef(LINES.map(() => new Animated.Value(reducedMotion ? 1 : 0))).current;
  const ctaAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const animRef = useRef(null);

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

      {/* Tap-anywhere prose stage */}
      <Pressable
        style={styles.proseStage}
        onPress={revealAll}
        disabled={revealedAll}
        accessibilityRole={revealedAll ? undefined : 'button'}
        accessibilityLabel={revealedAll ? undefined : 'Tap to reveal all text'}
      >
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
      </Pressable>

      {/* Direct action straight into Issue 01 */}
      <Animated.View style={[styles.footer, { paddingBottom: bottomPad, opacity: ctaAnim }]}>
        <PrimaryButton
          label="Begin Investigation"
          onPress={onBegin}
          fullWidth
          icon={<MaterialCommunityIcons name="arrow-right" size={20} color="#2a120c" />}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0C0A09',
  },
  artStage: {
    height: '52%',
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
    color: COLORS.underCyan,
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
    color: COLORS.amberLight,
    marginBottom: 6,
    opacity: 0.9,
  },
  line: {
    fontFamily: FONTS.secondary,
    fontSize: 21,
    lineHeight: 30,
    color: COLORS.offWhite,
  },
  lineAccent: {
    color: COLORS.amberLight,
    fontFamily: FONTS.secondaryBold,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: SPACING.md,
  },
});
