import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import ScreenSurface from '../components/ScreenSurface';
import PrimaryButton from '../components/PrimaryButton';
import ComicPanelCard from '../components/ComicPanelCard';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING } from '../constants/layout';

const MESSAGE = [
  "You've read this before.",
  "You just don't remember yet.",
  "When the envelope arrives, it all begins.",
  "When you write this letter, you'll remember.",
];

const TYPE_DELAY = 28;
const PARAGRAPH_DELAY = 260;

export default function PrologueScreen({ onBegin, reducedMotion = false }) {
  const timersRef = useRef([]);
  const [displayedParagraphs, setDisplayedParagraphs] = useState(() => (reducedMotion ? MESSAGE : MESSAGE.map(() => '')));
  const [revealedAll, setRevealedAll] = useState(Boolean(reducedMotion));

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const revealAll = useCallback(() => {
    if (revealedAll) return;
    clearAllTimers();
    setDisplayedParagraphs(MESSAGE);
    setRevealedAll(true);
  }, [clearAllTimers, revealedAll]);

  useEffect(() => {
    setDisplayedParagraphs(reducedMotion ? MESSAGE : MESSAGE.map(() => ''));
    setRevealedAll(Boolean(reducedMotion));
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion) {
      return undefined;
    }

    clearAllTimers();

    let paragraphIndex = 0;
    let charIndex = 0;

    const schedule = (cb, delay) => {
      const id = setTimeout(cb, delay);
      timersRef.current.push(id);
    };

    const typeNext = () => {
      if (paragraphIndex >= MESSAGE.length) {
        setRevealedAll(true);
        return;
      }

      const currentIdx = paragraphIndex;
      const target = MESSAGE[currentIdx];

      if (charIndex < target.length) {
        const nextSlice = target.slice(0, charIndex + 1);
        setDisplayedParagraphs((prev) =>
          prev.map((p, idx) => (idx === currentIdx ? nextSlice : p))
        );
        charIndex += 1;
        schedule(typeNext, TYPE_DELAY);
      } else {
        paragraphIndex += 1;
        charIndex = 0;
        if (paragraphIndex < MESSAGE.length) {
          schedule(typeNext, PARAGRAPH_DELAY);
        } else {
          setRevealedAll(true);
        }
      }
    };

    schedule(typeNext, 400);

    return () => {
      clearAllTimers();
    };
  }, [reducedMotion, clearAllTimers]);

  return (
    <ScreenSurface variant="default" glow="violet">
      <Pressable
        style={styles.header}
        onPress={revealAll}
        disabled={revealedAll}
        accessibilityRole={revealedAll ? undefined : 'button'}
        accessibilityLabel={revealedAll ? undefined : 'Tap to reveal full prologue'}
      >
        <View style={styles.headerRow}>
          <MaterialCommunityIcons name="email-alert-outline" size={24} color={COLORS.cigaretteSmoke} />
          <Text style={styles.envelope}>NEW MESSAGE</Text>
        </View>
        <View style={styles.divider} />
        <Text style={styles.meta}>From: Unknown</Text>
        <Text style={styles.meta}>Subject: Remember?</Text>
      </Pressable>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Pressable
          onPress={revealAll}
          disabled={revealedAll}
          style={styles.bodyTap}
          accessibilityRole={revealedAll ? undefined : 'button'}
          accessibilityLabel={revealedAll ? undefined : 'Tap to reveal all text'}
        >
          <ComicPanelCard
            source={COMIC_SCREENS.prologue_letter}
            issueTag="PROLOGUE · MARDEN"
            caption="The black envelope waited before the rain began."
            anomalyLevel="subtle"
            aspectRatio={4 / 3}
            reducedMotion={reducedMotion}
            style={{ marginBottom: SPACING.lg }}
          />
          {displayedParagraphs.map((paragraph, index) =>
            paragraph ? (
              <Text key={index} style={styles.paragraph}>
                {paragraph}
              </Text>
            ) : null
          )}
          {!revealedAll ? (
            <Text style={styles.skipHint}>Tap anywhere to reveal</Text>
          ) : null}
        </Pressable>
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton
          label="Begin Investigation"
          onPress={onBegin}
          icon={<MaterialCommunityIcons name="arrow-right" size={20} color="#2a120c" />}
        />
      </View>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  envelope: {
    fontFamily: FONTS.primaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.cigaretteSmoke,
    letterSpacing: 3,
  },
  divider: {
    marginTop: SPACING.sm,
    marginBottom: SPACING.sm,
    height: 1,
    backgroundColor: COLORS.fogGray,
  },
  meta: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    letterSpacing: 2,
    color: COLORS.fogGrayLight,
  },
  body: {
    flexGrow: 1,
    paddingVertical: SPACING.lg,
  },
  bodyTap: {
    flexGrow: 1,
  },
  paragraph: {
    fontFamily: FONTS.secondary,
    fontSize: FONT_SIZES.md,
    lineHeight: LINE_HEIGHTS.relaxed,
    color: COLORS.offWhite,
    marginBottom: SPACING.md,
  },
  skipHint: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 1.4,
    color: COLORS.textMuted,
    marginTop: SPACING.sm,
  },
  footer: {
    marginTop: SPACING.lg,
  },
});
