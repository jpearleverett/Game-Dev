import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  Pressable,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ScreenSurface from '../components/ScreenSurface';
import SecondaryButton from '../components/SecondaryButton';
import PrimaryButton from '../components/PrimaryButton';
import ComicPanelCard from '../components/ComicPanelCard';
import ComicPanelLightbox from '../components/ComicPanelLightbox';
import Stagger from '../components/motion/Stagger';
import { getEndingArtAsset } from '../assets/comicAssets';
import { useGame } from '../context/GameContext';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import useResponsiveLayout from '../hooks/useResponsiveLayout';
import { ENDINGS_LIST, ENDING_COUNT } from '../data/endingsData';

const ENDING_ANOMALY = {
  ending_clear: 'bleed',
  ending_half: 'subtle',
  ending_deceived: 'fracture',
  ending_unproven: 'none',
};

function EndingCard({ ending, isUnlocked, discoveredAt, onPress, cardWidth, reducedMotion }) {
  const art = getEndingArtAsset(ending.id);
  const accent = ending.color || COLORS.amberLight;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        {
          width: cardWidth,
          borderColor: isUnlocked ? `${accent}88` : 'rgba(157, 150, 141, 0.22)',
        },
        pressed && styles.cardPressed,
      ]}
      onPress={() => onPress?.(ending)}
      accessibilityRole="button"
      accessibilityLabel={isUnlocked ? ending.title : 'Locked ending'}
    >
      <View style={styles.cardThumbWrap}>
        <Image
          source={art}
          style={[StyleSheet.absoluteFill, !isUnlocked && styles.lockedThumbImg]}
          contentFit="cover"
          transition={reducedMotion ? 0 : 200}
        />
        <LinearGradient
          colors={
            isUnlocked
              ? ['rgba(12,10,8,0.1)', 'rgba(12,10,8,0.75)']
              : ['rgba(12,10,8,0.76)', 'rgba(12,10,8,0.92)']
          }
          style={StyleSheet.absoluteFill}
        />
        {!isUnlocked ? (
          <View style={styles.lockOverlay}>
            <MaterialCommunityIcons name="lock-outline" size={24} color="rgba(246,236,219,0.68)" />
          </View>
        ) : (
          <View style={[styles.unlockedDot, { borderColor: accent }]}>
            <MaterialCommunityIcons name="check" size={12} color={accent} />
          </View>
        )}
      </View>

      <View style={styles.cardBody}>
        <Text style={[styles.cardBadge, { color: isUnlocked ? accent : COLORS.textMuted }]} numberOfLines={1}>
          {isUnlocked ? (ending.superPath || 'WORLDVIEW').toUpperCase() : 'UNDISCOVERED'}
        </Text>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {isUnlocked ? ending.title : 'Sealed Finale'}
        </Text>
        <Text style={styles.cardHint} numberOfLines={2}>
          {isUnlocked
            ? (discoveredAt ? `Discovered ${new Date(discoveredAt).toLocaleDateString()}` : ending.summary)
            : ending.hint}
        </Text>
      </View>
    </Pressable>
  );
}

function EndingDetailView({ ending, isUnlocked, discoveredAt, onClose, onSelectEnding, reducedMotion }) {
  const [inspectArt, setInspectArt] = useState(false);

  if (!ending) return null;
  const art = getEndingArtAsset(ending.id);
  const accent = ending.color || COLORS.amberLight;
  const issueTag = `FINALE · ${(ending.superPath || 'WORLDVIEW').toUpperCase()}`;

  return (
    <ScrollView contentContainerStyle={styles.detailContainer} showsVerticalScrollIndicator={false}>
      <View style={styles.detailHeader}>
        <SecondaryButton label="Back" arrow onPress={onClose} />
      </View>

      {isUnlocked ? (
        <ComicPanelCard
          source={art}
          issueTag={issueTag}
          anomalyLevel={ENDING_ANOMALY[ending.id] || 'subtle'}
          aspectRatio={4 / 3}
          fullBleed
          showInspectHint
          reducedMotion={reducedMotion}
          onPress={() => setInspectArt(true)}
        />
      ) : (
        <View style={styles.lockedBanner}>
          <Image source={art} style={[StyleSheet.absoluteFill, styles.lockedThumbImg]} contentFit="cover" />
          <View style={styles.lockedBannerVeil}>
            <MaterialCommunityIcons name="lock-outline" size={34} color={COLORS.amberLight} />
            <Text style={styles.lockedBannerTag}>UNDISCOVERED FINALE</Text>
          </View>
        </View>
      )}

      <View style={[styles.detailCard, { borderColor: isUnlocked ? `${accent}66` : COLORS.panelOutline }]}>
        <View style={styles.detailBadges}>
          <View style={[styles.pathBadge, { borderColor: `${accent}66`, backgroundColor: `${accent}1A` }]}>
            <Text style={[styles.pathBadgeText, { color: accent }]}>
              {ending.superPath || 'Worldview'}
            </Text>
          </View>
          {isUnlocked ? (
            <View style={styles.unlockedBadge}>
              <MaterialCommunityIcons name="check-decagram" size={14} color={COLORS.successGreen} />
              <Text style={styles.unlockedBadgeText}>Discovered</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.detailTitle}>
          {isUnlocked ? ending.title : 'Unknown Ending'}
        </Text>

        <Text style={styles.detailSummary}>
          {isUnlocked
            ? ending.summary
            : 'This finale remains sealed until your readings lead Ray Coyle here.'}
        </Text>

        {isUnlocked ? (
          <>
            <View style={styles.detailDivider} />
            <Text style={styles.detailDescription}>{ending.fullDescription}</Text>
            {discoveredAt ? (
              <Text style={styles.detailDate}>
                Discovered:{' '}
                {new Date(discoveredAt).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </Text>
            ) : null}
            {typeof onSelectEnding === 'function' ? (
              <PrimaryButton
                label="Revisit Closing File"
                onPress={() => onSelectEnding(ending)}
                style={{ marginTop: SPACING.md }}
              />
            ) : null}
          </>
        ) : (
          <View style={styles.lockedHintContainer}>
            <MaterialCommunityIcons name="lightbulb-outline" size={18} color={COLORS.amberLight} />
            <Text style={styles.lockedHintText}>{ending.hint}</Text>
          </View>
        )}
      </View>

      <ComicPanelLightbox
        visible={inspectArt}
        source={art}
        issueTag={issueTag}
        caption={ending.summary || ending.title || ''}
        locationLabel="MARDEN · ENDING ARCHIVE"
        reducedMotion={reducedMotion}
        onClose={() => setInspectArt(false)}
      />
    </ScrollView>
  );
}

export default function EndingGalleryScreen({
  unlockedEndingIds = [],
  endingDetails = {},
  onBack,
  onSelectEnding,
}) {
  const { sizeClass, width, containerPadding, moderateScale, scaleSpacing } = useResponsiveLayout();
  const compact = sizeClass === 'xsmall' || sizeClass === 'small';
  const game = useGame();
  const reducedMotion = !!game?.progress?.settings?.reducedMotion;

  const [selectedEnding, setSelectedEnding] = useState(null);

  const gridPadding = scaleSpacing(SPACING.md);
  const gridGap = scaleSpacing(compact ? SPACING.sm : SPACING.md);
  // Subtract ScreenSurface's horizontal containerPadding*2 in addition to ScrollView's gridPadding*2
  // so 2 cards + gap always fit on 390px and 412px portrait screens.
  const availableWidth = Math.max(240, width - containerPadding * 2 - gridPadding * 2);
  const cardWidth = Math.floor((availableWidth - gridGap) / 2);

  const enrichedEndings = useMemo(() => {
    return ENDINGS_LIST.map((ending) => ({
      ...ending,
      isUnlocked: unlockedEndingIds.includes(ending.id),
      discoveredAt: endingDetails[ending.id]?.unlockedAt || null,
    }));
  }, [unlockedEndingIds, endingDetails]);

  const unlockedCount = enrichedEndings.filter((e) => e.isUnlocked).length;
  const progressPercent = Math.round((unlockedCount / Math.max(1, ENDING_COUNT)) * 100);

  if (selectedEnding) {
    const isUnlocked = unlockedEndingIds.includes(selectedEnding.id);
    const discoveredAt = endingDetails[selectedEnding.id]?.unlockedAt;
    return (
      <ScreenSurface variant="default" accentColor={COLORS.accentPrimary}>
        <EndingDetailView
          ending={selectedEnding}
          isUnlocked={isUnlocked}
          discoveredAt={discoveredAt}
          onClose={() => setSelectedEnding(null)}
          onSelectEnding={onSelectEnding}
          reducedMotion={reducedMotion}
        />
      </ScreenSurface>
    );
  }

  return (
    <ScreenSurface variant="default" accentColor={COLORS.accentPrimary} contentStyle={styles.surface}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingHorizontal: gridPadding }]}
        showsVerticalScrollIndicator={false}
      >
        <SecondaryButton label="Back" arrow onPress={onBack} />

        <Stagger reducedMotion={reducedMotion} distance={14}>
          <View style={styles.header}>
            <Text style={styles.eyebrow}>THE WAYS IT ENDS</Text>
            <Text style={[styles.title, { fontSize: moderateScale(compact ? FONT_SIZES.title : FONT_SIZES.display) }]}>
              ENDING GALLERY
            </Text>
            <Text style={[styles.subtitle, { fontSize: moderateScale(FONT_SIZES.sm) }]}>
              Season 1 · The Under-Map of Marden
            </Text>
          </View>

          <View style={styles.progressContainer}>
            <View style={styles.progressBar}>
              <LinearGradient
                colors={[COLORS.amberLight, COLORS.amberGlow]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.progressFill, { width: `${progressPercent}%` }]}
              />
            </View>
            <Text style={styles.progressText}>
              {unlockedCount}/{ENDING_COUNT} Endings Discovered
            </Text>
          </View>

          <View style={[styles.grid, { gap: gridGap }]}>
            {enrichedEndings.map((ending) => (
              <EndingCard
                key={ending.id}
                ending={ending}
                isUnlocked={ending.isUnlocked}
                discoveredAt={ending.discoveredAt}
                onPress={setSelectedEnding}
                cardWidth={cardWidth}
                reducedMotion={reducedMotion}
              />
            ))}
          </View>

          {unlockedCount < ENDING_COUNT ? (
            <View style={styles.hintSection}>
              <MaterialCommunityIcons name="information-outline" size={18} color={COLORS.textMuted} />
              <Text style={styles.hintText}>
                Tap any issue card to inspect clues. Your sealed beliefs and their verdicts decide which ending Marden leaves you with.
              </Text>
            </View>
          ) : (
            <View style={styles.completionSection}>
              <Text style={styles.completionTitle}>ALL FOUR ENDINGS UNLOCKED</Text>
              <Text style={styles.completionText}>
                You've discovered every worldview the Under-Map can leave Ray Coyle with.
              </Text>
            </View>
          )}
        </Stagger>
      </ScrollView>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: { paddingHorizontal: 0 },
  container: { flexGrow: 1, paddingVertical: SPACING.xl, gap: SPACING.lg },
  header: { gap: 2 },
  eyebrow: { fontFamily: FONTS.monoBold, fontSize: FONT_SIZES.xs, letterSpacing: 4, color: COLORS.underViolet, textTransform: 'uppercase' },
  title: { fontFamily: FONTS.secondaryBold, fontSize: FONT_SIZES.display, color: COLORS.offWhite, letterSpacing: 4, textTransform: 'uppercase' },
  subtitle: { fontFamily: FONTS.mono, fontSize: FONT_SIZES.sm, color: COLORS.textSecondary, letterSpacing: 1.5 },
  progressContainer: { gap: SPACING.sm },
  progressBar: { height: 8, backgroundColor: 'rgba(157, 150, 141, 0.2)', borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  progressText: { fontFamily: FONTS.mono, fontSize: FONT_SIZES.sm, color: COLORS.textSecondary, letterSpacing: 1.2, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: {
    borderRadius: RADIUS.md,
    borderWidth: 1.2,
    backgroundColor: '#17130F',
    overflow: 'hidden',
    marginBottom: SPACING.xs,
  },
  cardPressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  cardThumbWrap: {
    width: '100%',
    aspectRatio: 4 / 3,
    position: 'relative',
    backgroundColor: '#0E0B08',
  },
  lockedThumbImg: { opacity: 0.22 },
  lockOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlockedDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    backgroundColor: 'rgba(12,10,8,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { padding: SPACING.sm, gap: 4 },
  cardBadge: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 1.2 },
  cardTitle: { fontFamily: FONTS.secondaryBold, fontSize: FONT_SIZES.md, color: COLORS.offWhite, lineHeight: 20 },
  cardHint: { fontFamily: FONTS.primary, fontSize: 11.5, color: COLORS.textMuted, lineHeight: 16 },
  hintSection: {
    flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, padding: SPACING.md,
    backgroundColor: 'rgba(157, 150, 141, 0.08)', borderRadius: RADIUS.md, borderWidth: 1, borderColor: 'rgba(157, 150, 141, 0.15)',
  },
  hintText: { flex: 1, fontFamily: FONTS.primary, fontSize: FONT_SIZES.sm, color: COLORS.textMuted, lineHeight: LINE_HEIGHTS.cozy },
  completionSection: {
    alignItems: 'center', padding: SPACING.xl, backgroundColor: 'rgba(241, 197, 114, 0.1)',
    borderRadius: RADIUS.lg, borderWidth: 1, borderColor: 'rgba(241, 197, 114, 0.3)', gap: SPACING.sm,
  },
  completionTitle: { fontFamily: FONTS.monoBold, fontSize: FONT_SIZES.md, color: COLORS.amberLight, letterSpacing: 2 },
  completionText: { fontFamily: FONTS.primary, fontSize: FONT_SIZES.md, color: COLORS.textSecondary, textAlign: 'center', lineHeight: LINE_HEIGHTS.relaxed },
  detailContainer: { flexGrow: 1, padding: SPACING.lg, gap: SPACING.lg },
  detailHeader: { flexDirection: 'row' },
  lockedBanner: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.16)',
    backgroundColor: '#120E0B',
  },
  lockedBannerVeil: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10,8,6,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  lockedBannerTag: { fontFamily: FONTS.monoBold, fontSize: 11, letterSpacing: 2.2, color: COLORS.amberLight },
  detailCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    backgroundColor: 'rgba(24, 19, 15, 0.92)',
    gap: SPACING.sm,
  },
  detailBadges: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  pathBadge: { paddingHorizontal: SPACING.sm, paddingVertical: 4, borderRadius: RADIUS.sm, borderWidth: 1 },
  pathBadgeText: { fontFamily: FONTS.monoBold, fontSize: FONT_SIZES.xs, letterSpacing: 1.2, textTransform: 'uppercase' },
  unlockedBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACING.sm, paddingVertical: 4,
    backgroundColor: 'rgba(123, 165, 141, 0.15)', borderRadius: RADIUS.sm,
  },
  unlockedBadgeText: { fontFamily: FONTS.mono, fontSize: FONT_SIZES.xs, color: COLORS.successGreen, letterSpacing: 1 },
  detailTitle: { fontFamily: FONTS.secondaryBold, fontSize: FONT_SIZES.title, color: COLORS.textPrimary, letterSpacing: 1.5 },
  detailSummary: { fontFamily: FONTS.sansItalic || FONTS.primary, fontSize: FONT_SIZES.md, color: COLORS.textSecondary, lineHeight: LINE_HEIGHTS.relaxed },
  detailDivider: { height: 1, backgroundColor: 'rgba(157, 150, 141, 0.2)', marginVertical: SPACING.xs },
  detailDescription: { fontFamily: FONTS.primary, fontSize: FONT_SIZES.md, color: COLORS.textSecondary, lineHeight: LINE_HEIGHTS.relaxed },
  detailDate: { fontFamily: FONTS.mono, fontSize: FONT_SIZES.xs, color: COLORS.textMuted, marginTop: SPACING.xs },
  lockedHintContainer: {
    flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, padding: SPACING.md,
    backgroundColor: 'rgba(241, 197, 114, 0.1)', borderRadius: RADIUS.md, marginTop: SPACING.xs,
  },
  lockedHintText: { flex: 1, fontFamily: FONTS.sansItalic || FONTS.primary, fontSize: FONT_SIZES.md, color: COLORS.amberLight, lineHeight: LINE_HEIGHTS.cozy },
});
