import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenSurface from '../components/ScreenSurface';
import { ALABASTER_ASSETS } from '../assets/alabasterAssets';
import { useGame } from '../context/GameContext';
import { triggerMedium } from '../utils/haptics';
import { FONTS } from '../constants/typography';
import { SPACING } from '../constants/layout';

const LINES = [
  'You’ve read this before.',
  'You just don’t remember yet.',
  'When the envelope arrives, it all begins.',
  'When you write this letter, you’ll remember.',
];

export default function PrologueScreen({ onBegin, reducedMotion = false }) {
  const insets = useSafeAreaInsets();
  const { progress } = useGame();
  const effectiveReducedMotion = Boolean(reducedMotion || progress?.settings?.reducedMotion);
  const fadeAnims = useRef(LINES.map(() => new Animated.Value(effectiveReducedMotion ? 1 : 0))).current;
  const ctaAnim = useRef(new Animated.Value(effectiveReducedMotion ? 1 : 0)).current;
  const [revealedAll, setRevealedAll] = useState(effectiveReducedMotion);
  const animsRef = useRef([]);

  const revealAll = useCallback(() => {
    animsRef.current.forEach((a) => a?.stop?.());
    animsRef.current = [];
    fadeAnims.forEach((a) => a.setValue(1));
    ctaAnim.setValue(1);
    setRevealedAll(true);
  }, [fadeAnims, ctaAnim]);

  useEffect(() => {
    if (effectiveReducedMotion) {
      revealAll();
      return undefined;
    }

    const seq = LINES.map((_, index) =>
      Animated.timing(fadeAnims[index], {
        toValue: 1,
        duration: 720,
        delay: index === 0 ? 220 : 0,
        useNativeDriver: true,
      }),
    );

    const ctaFade = Animated.timing(ctaAnim, {
      toValue: 1,
      duration: 540,
      useNativeDriver: true,
    });

    const master = Animated.sequence([
      Animated.stagger(520, seq),
      ctaFade,
    ]);
    animsRef.current = [master];
    master.start(({ finished }) => {
      if (finished) setRevealedAll(true);
    });

    return () => {
      animsRef.current.forEach((a) => a?.stop?.());
      animsRef.current = [];
    };
  }, [effectiveReducedMotion, fadeAnims, ctaAnim, revealAll]);

  const handleBeginPress = useCallback(() => {
    triggerMedium();
    onBegin?.();
  }, [onBegin]);

  const topPad = Math.max((insets?.top || 0) + 14, 24);
  const bottomPad = Math.max((insets?.bottom || 0) + 38, 48);

  return (
    <ScreenSurface variant="paper" frameless contentStyle={styles.surface}>
      <View style={styles.container}>
        <Pressable
          testID="prologue-tap-skip"
          style={[styles.topTapArea, { paddingTop: topPad }]}
          onPress={revealAll}
          disabled={revealedAll}
          accessibilityRole={revealedAll ? undefined : 'button'}
          accessibilityLabel={revealedAll ? undefined : 'Tap to reveal all text'}
        >
          {/* Tiny tracked serif DEAD LETTERS masthead */}
          <View style={styles.masthead} pointerEvents="none">
            <Text style={styles.wordmark}>DEAD LETTERS</Text>
          </View>

          {/* Bold true-alpha attic-window watercolor floating seamlessly on warm cotton paper */}
          <View style={styles.artStage} pointerEvents="none">
            <Image
              source={ALABASTER_ASSETS.prologue_desk}
              style={styles.artImage}
              contentFit="contain"
              transition={0}
              priority="high"
            />
          </View>

          {/* Centered editorial Playfair verse — 4 crisp single unwrapped lines */}
          <View style={styles.proseStage}>
            <Text style={styles.kicker}>PROLOGUE · MARDEN</Text>
            <View style={styles.proseBlock}>
              <View style={styles.couplet}>
                <Animated.Text maxFontSizeMultiplier={1.1} style={[styles.line, { opacity: fadeAnims[0] }]}>
                  {LINES[0]}
                </Animated.Text>
                <Animated.Text maxFontSizeMultiplier={1.1} style={[styles.line, { opacity: fadeAnims[1] }]}>
                  {LINES[1]}
                </Animated.Text>
              </View>
              <Animated.Text maxFontSizeMultiplier={1.1} style={[styles.line, styles.lineSpaced, { opacity: fadeAnims[2] }]}>
                {LINES[2]}
              </Animated.Text>
              <Animated.Text maxFontSizeMultiplier={1.1} style={[styles.line, styles.lineSpaced, styles.lineAccent, { opacity: fadeAnims[3] }]}>
                {LINES[3]}
              </Animated.Text>
            </View>
          </View>
        </Pressable>

        {/* Sculptural floating warm-ivory pill flanked by two 3D embossed deep-crimson wax dots */}
        <Animated.View style={[styles.footer, { paddingBottom: bottomPad, opacity: ctaAnim }]}>
          <Pressable
            onPress={handleBeginPress}
            accessibilityRole="button"
            accessibilityLabel="Begin Investigation"
            style={({ pressed }) => [styles.ivoryCtaPill, pressed && styles.ivoryCtaPressed]}
          >
            <View style={styles.waxDot}>
              <View style={styles.waxDotHighlight} />
            </View>
            <Text style={styles.ivoryCtaText} numberOfLines={1}>Begin Investigation</Text>
            <View style={styles.waxDot}>
              <View style={styles.waxDotHighlight} />
            </View>
          </Pressable>
        </Animated.View>
      </View>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
  },
  topTapArea: {
    flex: 1,
    justifyContent: 'space-evenly',
    paddingBottom: 8,
  },
  masthead: {
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
  },
  wordmark: {
    fontFamily: FONTS.secondary,
    fontSize: 15,
    letterSpacing: 2.6,
    color: '#464A4E',
    overflow: 'visible',
  },
  artStage: {
    width: '100%',
    height: 326,
    maxHeight: '44%',
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  artImage: {
    width: '92%',
    height: '100%',
  },
  proseStage: {
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  kicker: {
    fontFamily: FONTS.primary,
    fontSize: 12,
    letterSpacing: 2.6,
    color: '#7A8085',
    marginBottom: 18,
    textAlign: 'center',
    overflow: 'visible',
  },
  proseBlock: {
    alignItems: 'center',
    width: '100%',
  },
  couplet: {
    alignItems: 'center',
    gap: 2,
  },
  line: {
    fontFamily: FONTS.secondary,
    fontSize: 16.5,
    lineHeight: 26,
    color: '#1F2224',
    textAlign: 'center',
  },
  lineSpaced: {
    marginTop: 14,
  },
  lineAccent: {
    color: '#A9741A',
    fontFamily: FONTS.secondary,
  },
  footer: {
    paddingHorizontal: 28,
    paddingTop: 16,
    alignItems: 'center',
  },
  ivoryCtaPill: {
    minWidth: 256,
    minHeight: 54,
    borderRadius: 999,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    paddingHorizontal: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    shadowColor: '#1F2224',
    shadowOpacity: 0.13,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  ivoryCtaPressed: {
    transform: [{ translateY: 1 }],
    backgroundColor: '#F4EFE4',
  },
  waxDot: {
    width: 9.5,
    height: 9.5,
    borderRadius: 4.75,
    backgroundColor: '#A82626',
    borderWidth: 1,
    borderColor: '#741818',
    shadowColor: '#5A1010',
    shadowOpacity: 0.28,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1.5 },
    elevation: 2,
    paddingTop: 1.5,
    paddingLeft: 1.5,
  },
  waxDotHighlight: {
    width: 2.5,
    height: 2.5,
    borderRadius: 1.25,
    backgroundColor: 'rgba(212, 92, 92, 0.45)',
  },
  ivoryCtaText: {
    fontFamily: FONTS.secondary,
    fontSize: 18.5,
    letterSpacing: 0.3,
    color: '#1F2224',
  },
});
