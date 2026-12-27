import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ScreenSurface from '../components/ScreenSurface';
import SecondaryButton from '../components/SecondaryButton';
import ComicPanelCard from '../components/ComicPanelCard';
import { COMIC_LOCATIONS } from '../assets/comicAssets';
import Reveal from '../components/motion/Reveal';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import { formatCaseOutlierThemes } from '../utils/themeDisplay';

export default function ArchiveScreen({ cases = [], progress, onSelectCase, onBack }) {
  const completedCaseNumbers = progress?.storyCampaign?.completedCaseNumbers || [];
  const activeCaseNumber = progress?.storyCampaign?.activeCaseNumber || '001A';
  const enrichedCases = useMemo(
    () =>
      cases
        .map((caseData) => {
          const unlockedIds = progress?.unlockedCaseIds || [];
          const solvedIds = progress?.solvedCaseIds || [];
          const failedIds = progress?.failedCaseIds || [];
          const unlocked = unlockedIds.includes(caseData.id)
            || completedCaseNumbers.includes(caseData.caseNumber)
            || caseData.caseNumber === activeCaseNumber;
          const solved = solvedIds.includes(caseData.id)
            || completedCaseNumbers.includes(caseData.caseNumber);
          const failed = failedIds.includes(caseData.id);
          return { ...caseData, unlocked, solved, failed };
        })
        .filter((c) => c.unlocked || c.solved || c.caseNumber === '001A'),
    [cases, progress, completedCaseNumbers, activeCaseNumber],
  );

  const reducedMotion = !!progress?.settings?.reducedMotion;

  return (
    <ScreenSurface variant="default" accentColor={COLORS.accentPrimary} contentStyle={styles.surface}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <SecondaryButton label="Back" arrow onPress={onBack} />
        <View style={styles.titleBlock}>
          <Text style={styles.eyebrow}>MARDEN RECORDS ANNEX</Text>
          <Text style={styles.title}>CASE ARCHIVE</Text>
          <Text style={styles.subtitle}>Season 1 · The Under-Map of Marden</Text>
        </View>

        <ComicPanelCard
          source={COMIC_LOCATIONS.civic_archive}
          issueTag="RECORDS ANNEX · OPEN DOSSIERS"
          anomalyLevel="subtle"
          aspectRatio={4 / 3}
          fullBleed
          compact
          reducedMotion={reducedMotion}
        />

        <View style={styles.caseStack}>
          {enrichedCases.map((item, idx) => (
            <Reveal key={item.id} index={Math.min(idx, 8)} reducedMotion={reducedMotion} distance={12} style={[styles.caseCard, !item.unlocked && styles.caseCardLocked]}>
              <View style={styles.caseHeader}>
                <Text style={styles.caseNumber}>#{item.caseNumber}</Text>
                <View style={[
                  styles.caseStatus,
                  item.solved && styles.caseStatusSolved,
                  item.failed && styles.caseStatusFailed,
                  !item.unlocked && styles.caseStatusLocked,
                ]}
                >
                  <Text style={styles.caseStatusText}>
                    {item.solved ? 'Closed' : item.failed ? 'Failed' : item.unlocked ? 'Open' : 'Locked'}
                  </Text>
                </View>
              </View>
              <Text style={styles.caseTitle}>{item.title}</Text>
              {item.mainTheme?.name ? (
                <Text style={styles.caseThemes}>
                  ◆ {item.mainTheme.name} · {formatCaseOutlierThemes(item, { includeIcon: false, separator: ' · ' }) || 'Under-Map File'}
                </Text>
              ) : null}
              {item.unlocked ? (
                <SecondaryButton
                  label={item.solved || item.failed ? 'Review Case' : 'Investigate'}
                  icon={item.solved
                    ? <MaterialCommunityIcons name="check" size={18} color={COLORS.textSecondary} />
                    : item.failed
                      ? <MaterialCommunityIcons name="close" size={18} color={COLORS.textSecondary} />
                      : <MaterialCommunityIcons name="magnify" size={18} color={COLORS.textSecondary} />
                  }
                  onPress={() => onSelectCase?.(item.id)}
                />
              ) : (
                <Text style={styles.lockedCopy}>Unlocks as the investigation progresses.</Text>
              )}
            </Reveal>
          ))}
        </View>

        <View style={styles.futureBlock}>
          <Text style={styles.futureTitle}>12-Chapter Living Chronicle</Text>
          <Text style={styles.futureMeta}>
            {completedCaseNumbers.length} of 36 subchapters filed in this playthrough
          </Text>
          <Text style={styles.futureCopy}>
            Each new chapter takes shape from the anomalies Ray Coyle pins and the beliefs you seal at every threshold.
          </Text>
        </View>
      </ScrollView>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
    surface: {
      paddingHorizontal: SPACING.sm,
    },
    container: {
      flexGrow: 1,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xl,
      gap: SPACING.lg,
    },
  titleBlock: { gap: 2 },
  eyebrow: { fontFamily: FONTS.monoBold, fontSize: FONT_SIZES.xs, letterSpacing: 4, color: COLORS.accentSecondary, textTransform: 'uppercase' },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.display,
    color: COLORS.offWhite,
    letterSpacing: 4,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    letterSpacing: 2,
  },
  caseStack: {
    gap: SPACING.md,
  },
  caseCard: {
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderColor: COLORS.panelOutline,
    borderLeftColor: COLORS.accentSecondary,
    backgroundColor: 'rgba(0,0,0,0.30)',
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  caseCardLocked: {
    opacity: 0.6,
  },
  caseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  caseNumber: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    letterSpacing: 1.6,
  },
  caseStatus: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.panelOutline,
    backgroundColor: 'rgba(21, 24, 32, 0.8)',
  },
  caseStatusSolved: {
    borderColor: 'rgba(241, 197, 114, 0.4)',
    backgroundColor: 'rgba(241, 197, 114, 0.18)',
  },
  caseStatusFailed: {
    borderColor: 'rgba(196, 92, 92, 0.4)',
    backgroundColor: 'rgba(196, 92, 92, 0.18)',
  },
  caseStatusLocked: {
    borderColor: 'rgba(90, 90, 90, 0.4)',
    backgroundColor: 'rgba(40, 42, 48, 0.4)',
  },
  caseStatusText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textPrimary,
    letterSpacing: 1.4,
  },
  caseTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.textPrimary,
    letterSpacing: 2,
  },
  caseThemes: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    letterSpacing: 1.2,
  },
  lockedCopy: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    letterSpacing: 1.2,
  },
  futureBlock: {
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderColor: COLORS.panelOutline,
    borderLeftColor: COLORS.textMuted,
    backgroundColor: 'rgba(0,0,0,0.28)',
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  futureTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.textPrimary,
    letterSpacing: 2,
  },
  futureMeta: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    letterSpacing: 1.2,
  },
  futureCopy: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: FONT_SIZES.md * 1.4,
  },
});
