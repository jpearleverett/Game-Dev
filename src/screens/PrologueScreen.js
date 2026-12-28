import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ALABASTER_ASSETS } from '../assets/alabasterAssets';
import { FONTS } from '../constants/typography';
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
  const bottomPad = Math.max((insets?.bottom || 0) + 22, 30);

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
        {/* Borderless feathered attic-window watercolor illustration */}
        <View style={styles.artStage} pointerEvents="none">
          <Image
            source={ALABASTER_ASSETS.prologue_desk}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={0}
            priority="high"
          />
          <LinearGradient
            colors={[
              'rgba(247, 243, 234, 0.35)',
              'rgba(247, 243, 234, 0)',
              'rgba(247, 243, 234, 0.65)',
              '#F7F3EA',
            ]}
            locations={[0, 0.24, 0.78, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>

        {/* Airy editorial masthead */}
        <View style={[styles.masthead, { paddingTop: topPad }]} pointerEvents="none">
          <Text style={styles.kicker}>PROLOGUE · MARDEN</Text>
        </View>

        {/* Warm gallery-paper literary prose stage */}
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

      {/* Sculptural warm-ivory paper pill CTA tipped with crimson wax dot */}
      <Animated.View style={[styles.footer, { paddingBottom: bottomPad, opacity: ctaAnim }]}>
        <Pressable
          onPress={handleBeginPress}
          accessibilityRole="button"
          accessibilityLabel="Begin Investigation"
          style={({ pressed }) => [styles.ivoryCtaPill, pressed && styles.ivoryCtaPressed]}
        >
          <View style={styles.waxDot} />
          <Text style={styles.ivoryCtaText} numberOfLines={1}>BEGIN INVESTIGATION</Text>
          <MaterialCommunityIcons name="arrow-right" size={18} color="#1F2224" />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F3EA',
  },
  topTapArea: {
    flex: 1,
  },
  artStage: {
    height: '54%',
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
    fontSize: 10.5,
    letterSpacing: 3.2,
    color: '#1F2224',
    opacity: 0.78,
    overflow: 'visible',
  },
  proseStage: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  proseBlock: {
    gap: 11,
  },
  captionBar: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1.8,
    color: '#525B63',
    marginBottom: 6,
  },
  line: {
    fontFamily: FONTS.secondary,
    fontSize: 21,
    lineHeight: 30,
    color: '#1F2224',
  },
  lineAccent: {
    color: '#A9741A',
    fontFamily: FONTS.secondaryBold,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: SPACING.md,
  },
  ivoryCtaPill: {
    width: '100%',
    minHeight: 54,
    borderRadius: 999,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.10)',
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#1F2224',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  ivoryCtaPressed: {
    transform: [{ translateY: 1 }],
    backgroundColor: '#F4EFE4',
  },
  waxDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#B22A2A',
  },
  ivoryCtaText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 14.5,
    letterSpacing: 1.4,
    color: '#1F2224',
  },
});
