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
  const branchingChoices = Array.isArray(progress?.storyCampaign?.branchingChoices)
    ? progress.storyCampaign.branchingChoices
    : [];
  const underMap = progress?.storyCampaign?.underMap || null;

  const truthsByCase = useMemo(() => {
    const counts = {};
    if (!underMap || !Array.isArray(underMap.nodes)) return counts;
    const confirmed = underMap.nodes.filter(
      (n) => n && (n.revelation || n.label) && !n.unresolvedReading && !n.foilClaimed,
    );
    const fragments = Array.isArray(underMap.fragments) ? underMap.fragments : [];
    const connections = Array.isArray(underMap.connections) ? underMap.connections : [];
    const fragById = new Map(fragments.map((f) => [f.id, f]));
    const connByNodeId = new Map();
    connections.forEach((c) => {
      if (c?.relationId && !connByNodeId.has(`node_${c.relationId}`)) {
        connByNodeId.set(`node_${c.relationId}`, c);
      }
    });

    const bump = (cn) => {
      if (!cn) return;
      counts[cn] = (counts[cn] || 0) + 1;
    };

    confirmed.forEach((node) => {
      const seen = new Set();
      if (node.caseNumber) seen.add(node.caseNumber);
      const conn = connByNodeId.get(node.id);
      if (conn) {
        const fa = fragById.get(conn.a);
        const fb = fragById.get(conn.b);
        [fa, fb].forEach((f) => {
          if (!f) return;
          if (f.caseNumber) seen.add(f.caseNumber);
          if (f.lastCaseNumber) seen.add(f.lastCaseNumber);
          if (Array.isArray(f.discoveredInCases)) {
            f.discoveredInCases.forEach((c) => { if (c) seen.add(c); });
          }
        });
      }
      seen.forEach(bump);
    });
    return counts;
  }, [underMap]);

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
          const branchEntry = branchingChoices.find(
            (bc) => bc?.caseNumber === caseData.caseNumber && bc?.isComplete !== false,
          );
          const truthsMapped = truthsByCase[caseData.caseNumber] || 0;
          const branchLabel = branchEntry?.secondChoice
            ? `Branch ${branchEntry.secondChoice} explored`
            : solved
              ? 'Branch explored'
              : 'Branch open';
          const coverageLabel = `${truthsMapped} ${truthsMapped === 1 ? 'truth' : 'truths'} mapped · ${branchLabel}`;
          return { ...caseData, unlocked, solved, failed, coverageLabel };
        })
        .filter((c) => c.unlocked || c.solved || c.caseNumber === '001A'),
    [cases, progress, completedCaseNumbers, activeCaseNumber, branchingChoices, truthsByCase],
  );

  const reducedMotion = !!progress?.settings?.reducedMotion;

  return (
    <ScreenSurface variant="default" accentColor={COLORS.accentPrimary} contentStyle={styles.surface}>
      <View style={styles.stickyHeader} testID="archive-sticky-header">
        <SecondaryButton label="Back" arrow size="compact" onPress={onBack} />
        <Text style={styles.stickyHeaderTitle} numberOfLines={1}>CASE ARCHIVE</Text>
        <View style={styles.stickyHeaderSpacer} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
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
                <View style={styles.coverageBadge} testID={`archive-coverage-${item.caseNumber}`}>
                  <MaterialCommunityIcons name="source-branch" size={13} color={COLORS.amberLight} />
                  <Text style={styles.coverageText}>{item.coverageLabel}</Text>
                </View>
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
    paddingTop: 0,
  },
  stickyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 230, 205, 0.12)',
    backgroundColor: 'rgba(13, 11, 10, 0.88)',
    zIndex: 10,
  },
  stickyHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 3,
    color: COLORS.accentSecondary,
  },
  stickyHeaderSpacer: {
    width: 68,
  },
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: SPACING.sm,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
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
  coverageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.35)',
    backgroundColor: 'rgba(212, 168, 87, 0.12)',
  },
  coverageText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.5,
    color: COLORS.amberLight,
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
