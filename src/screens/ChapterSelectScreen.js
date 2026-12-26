import React, { useMemo } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  Pressable,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ScreenSurface from '../components/ScreenSurface';
import SecondaryButton from '../components/SecondaryButton';
import Stagger from '../components/motion/Stagger';
import { useGame } from '../context/GameContext';
import { showAlert, showConfirm } from '../utils/crossPlatformAlert';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import useResponsiveLayout from '../hooks/useResponsiveLayout';

// Twelve-chapter Under-Map season milestones
const CHAPTERS = [
  { chapter: 1, title: 'The Letter He Never Wrote', subtitle: 'A matte-black envelope crosses Ray Coyle’s desk in Marden.' },
  { chapter: 2, title: 'The Second Map', subtitle: 'Streets on old municipal plats refuse to stay buried.' },
  { chapter: 3, title: 'Tully’s Ledger', subtitle: 'Neighbors remember corners that no longer stand.' },
  { chapter: 4, title: 'The Fulton Threshold', subtitle: 'Rain runs backward across the old exchange archway.' },
  { chapter: 5, title: 'The Other Reader', subtitle: 'Someone else is drawing the same city from the opposite side.' },
  { chapter: 6, title: 'Margins in Silver', subtitle: 'Margot Perrin’s name surfaces decades before it should.' },
  { chapter: 7, title: 'Underbridge Crossing', subtitle: 'The market beneath the freight viaduct opens at low tide.' },
  { chapter: 8, title: 'The Fractured Glass', subtitle: 'Sealed beliefs begin to bend Marden’s skyline.' },
  { chapter: 9, title: 'The Records Annex', subtitle: 'Erased civic deeds point to the heart of the Under-Map.' },
  { chapter: 10, title: 'Perrin’s Vantage', subtitle: 'High above the harbor, the competing readings collide.' },
  { chapter: 11, title: 'The Thinning Rain', subtitle: 'Two versions of Marden fight to occupy the same street.' },
  { chapter: 12, title: 'The Closing File', subtitle: 'One final reading decides what Ray Coyle walks out with.', isEnding: true },
];

function ChapterTimelineRow({
  chapter,
  isFirst,
  isLast,
  isCompleted,
  isCurrent,
  isLocked,
  hasCheckpoint,
  sealedBelief,
  onConfirmSelect,
}) {
  const canJump = !isLocked && (isCompleted || isCurrent || hasCheckpoint);
  const statusColor = isCompleted
    ? COLORS.successGreen
    : isCurrent
      ? COLORS.amberLight
      : COLORS.textMuted;

  return (
    <View style={styles.timelineRow}>
      {/* Left vertical spine + status node */}
      <View style={styles.spineRail}>
        <View
          style={[
            styles.spineSegment,
            styles.spineSegmentTop,
            isFirst && styles.spineSegmentHidden,
            isCompleted && styles.spineSegmentCompleted,
          ]}
        />
        <View
          style={[
            styles.nodeCircle,
            {
              borderColor: statusColor,
              backgroundColor: isCompleted
                ? `${statusColor}28`
                : isCurrent
                  ? `${statusColor}22`
                  : 'rgba(20,16,14,0.9)',
            },
          ]}
        >
          {isCompleted ? (
            <MaterialCommunityIcons name="check" size={16} color={statusColor} />
          ) : isCurrent ? (
            <View style={[styles.currentDot, { backgroundColor: statusColor }]} />
          ) : (
            <MaterialCommunityIcons name="lock-outline" size={14} color={COLORS.textMuted} />
          )}
        </View>
        <View
          style={[
            styles.spineSegment,
            styles.spineSegmentBottom,
            isLast && styles.spineSegmentHidden,
            isCompleted && styles.spineSegmentCompleted,
          ]}
        />
      </View>

      {/* Right chapter dossier card */}
      <Pressable
        style={({ pressed }) => [
          styles.chapterCard,
          isCompleted && styles.chapterCardCompleted,
          isCurrent && styles.chapterCardCurrent,
          !canJump && styles.chapterCardLocked,
          pressed && styles.chapterCardPressed,
        ]}
        onPress={() => onConfirmSelect(chapter, { isCompleted, isCurrent, isLocked, hasCheckpoint })}
        accessibilityRole="button"
        accessibilityLabel={`Chapter ${chapter.chapter}: ${chapter.title}, ${isLocked ? 'Locked' : isCompleted ? 'Completed' : isCurrent ? 'Current' : hasCheckpoint ? 'Checkpoint Saved' : 'Unreached'}`}
      >
        <View style={styles.chapterHeader}>
          <View style={styles.chapterNumberContainer}>
            <Text style={[styles.chapterNumber, { color: statusColor }]}>
              {String(chapter.chapter).padStart(2, '0')}
            </Text>
          </View>
          <View style={styles.chapterInfo}>
            <Text style={styles.chapterTitle}>{chapter.title}</Text>
            <Text style={[styles.chapterStatus, { color: statusColor }]}>
              {isLocked ? 'Locked' : isCompleted ? 'Completed' : isCurrent ? 'Current' : hasCheckpoint ? 'Checkpoint Saved' : 'Unreached'}
            </Text>
          </View>
          {hasCheckpoint && !chapter.isEnding ? (
            <View style={styles.branchBadge}>
              <MaterialCommunityIcons name="bookmark-check-outline" size={14} color={COLORS.underCyan} />
            </View>
          ) : null}
          {chapter.isEnding ? (
            <View style={[styles.branchBadge, styles.endingBadge]}>
              <MaterialCommunityIcons name="flag-checkered" size={14} color={COLORS.amberLight} />
            </View>
          ) : null}
        </View>

        <Text style={styles.pathLabel}>{chapter.subtitle}</Text>

        {sealedBelief ? (
          <View style={styles.superPathInfo}>
            <Text style={styles.superPathText} numberOfLines={2}>
              ◆ Sealed reading: “{sealedBelief}”
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

export default function ChapterSelectScreen({
  storyCampaign,
  checkpoints = [],
  isUnlocked = false,
  onSelectChapter,
  onBack,
}) {
  const { sizeClass, moderateScale } = useResponsiveLayout();
  const compact = sizeClass === 'xsmall' || sizeClass === 'small';
  const game = useGame();
  const reducedMotion = !!game?.progress?.settings?.reducedMotion;

  const checkpointByChapter = useMemo(() => {
    const map = {};
    (Array.isArray(checkpoints) ? checkpoints : []).forEach((cp) => {
      if (cp?.chapter != null) map[cp.chapter] = cp;
    });
    return map;
  }, [checkpoints]);

  const theoryByChapter = useMemo(() => {
    const map = {};
    const theories = storyCampaign?.underMap?.theories || [];
    theories.forEach((t) => {
      if (t?.chapter != null && t?.interpretation) map[t.chapter] = t.interpretation;
    });
    return map;
  }, [storyCampaign?.underMap?.theories]);

  const enrichedChapters = useMemo(() => {
    const currentChapter = storyCampaign?.chapter || 1;
    const pathHistory = storyCampaign?.pathHistory || {};

    return CHAPTERS.map((chapter) => {
      const isCompleted = chapter.chapter < currentChapter ||
        (Boolean(storyCampaign?.completed) && chapter.chapter <= currentChapter);
      const isCurrent = chapter.chapter === currentChapter;
      const checkpoint = checkpointByChapter[chapter.chapter] || null;
      const pathKey = checkpoint?.pathKey || pathHistory[chapter.chapter] || null;

      return {
        ...chapter,
        isCompleted,
        isCurrent,
        isLocked: !isUnlocked,
        hasCheckpoint: Boolean(checkpoint),
        sealedBelief: theoryByChapter[chapter.chapter] || null,
        pathKey,
      };
    });
  }, [storyCampaign, isUnlocked, checkpointByChapter, theoryByChapter]);

  const confirmJump = (chapter, { isCompleted, isCurrent, isLocked, hasCheckpoint }) => {
    if (isLocked) {
      showAlert(
        'Chapter Select Locked',
        'Complete the 12-chapter story campaign once to unlock jumping back to any chapter.',
      );
      return;
    }
    if (!isCompleted && !isCurrent && !hasCheckpoint) {
      showAlert(
        'Not Yet Reached',
        "You haven't reached this chapter in your current playthrough yet.",
      );
      return;
    }
    showConfirm(
      `Start from Chapter ${chapter.chapter}: ${chapter.title}?`,
      'This reopens the investigation from this chapter checkpoint. Your unlocked endings remain preserved in the Ending Gallery.',
      () => onSelectChapter?.(chapter),
      {
        confirmText: 'Start Here',
        cancelText: 'Cancel',
      },
    );
  };

  return (
    <ScreenSurface variant="default" accentColor={COLORS.accentPrimary} contentStyle={styles.surface}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <SecondaryButton label="Back" arrow onPress={onBack} />

        <Stagger reducedMotion={reducedMotion} distance={14}>
          <View style={styles.header}>
            <Text style={styles.eyebrow}>MARDEN CHRONICLE</Text>
            <Text style={[styles.title, { fontSize: moderateScale(compact ? FONT_SIZES.title : FONT_SIZES.display) }]}>
              CHAPTER SELECT
            </Text>
            <Text style={[styles.subtitle, { fontSize: moderateScale(FONT_SIZES.sm) }]}>
              Revisit saved chapter checkpoints
            </Text>
          </View>

          {!isUnlocked && (
            <View style={styles.lockedBanner}>
              <MaterialCommunityIcons name="lock" size={24} color={COLORS.amberLight} />
              <View style={styles.lockedBannerText}>
                <Text style={styles.lockedTitle}>Chapter Select Locked</Text>
                <Text style={styles.lockedDescription}>
                  Complete the 12-chapter story campaign once to unlock replaying from any saved chapter checkpoint.
                </Text>
              </View>
            </View>
          )}

          {/* Legend */}
          <View style={styles.legend}>
            <Text style={styles.legendTitle}>Legend</Text>
            <View style={styles.legendItems}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: COLORS.successGreen }]} />
                <Text style={styles.legendText}>Completed</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: COLORS.amberLight }]} />
                <Text style={styles.legendText}>Current</Text>
              </View>
              <View style={styles.legendItem}>
                <MaterialCommunityIcons name="bookmark-check-outline" size={14} color={COLORS.underCyan} />
                <Text style={styles.legendText}>Checkpoint</Text>
              </View>
              <View style={styles.legendItem}>
                <MaterialCommunityIcons name="flag-checkered" size={14} color={COLORS.amberLight} />
                <Text style={styles.legendText}>Finale</Text>
              </View>
            </View>
          </View>

          {/* Clean vertical spine + chapter cards */}
          <View style={styles.chapterList}>
            {enrichedChapters.map((chapter, index) => (
              <ChapterTimelineRow
                key={chapter.chapter}
                chapter={chapter}
                isFirst={index === 0}
                isLast={index === enrichedChapters.length - 1}
                isCompleted={chapter.isCompleted}
                isCurrent={chapter.isCurrent}
                isLocked={chapter.isLocked}
                hasCheckpoint={chapter.hasCheckpoint}
                sealedBelief={chapter.sealedBelief}
                onConfirmSelect={confirmJump}
              />
            ))}
          </View>

          {/* Warning */}
          <View style={styles.warningBox}>
            <MaterialCommunityIcons name="alert-outline" size={18} color={COLORS.amberLight} />
            <Text style={styles.warningText}>
              Starting from a previous chapter will create a new playthrough branch. Your original progress is preserved in the Ending Gallery.
            </Text>
          </View>
        </Stagger>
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
  header: {
    gap: 2,
  },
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
  lockedBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    padding: SPACING.lg,
    backgroundColor: 'rgba(241, 197, 114, 0.1)',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.3)',
  },
  lockedBannerText: {
    flex: 1,
    gap: SPACING.xs,
  },
  lockedTitle: {
    fontFamily: FONTS.primaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.amberLight,
  },
  lockedDescription: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: LINE_HEIGHTS.cozy,
  },
  chapterList: {
    gap: 0,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: SPACING.sm,
  },
  spineRail: {
    width: 34,
    alignItems: 'center',
  },
  spineSegment: {
    width: 2,
    backgroundColor: 'rgba(157, 150, 141, 0.28)',
  },
  spineSegmentTop: {
    height: 22,
  },
  spineSegmentBottom: {
    flex: 1,
    minHeight: 16,
  },
  spineSegmentCompleted: {
    backgroundColor: `${COLORS.successGreen}88`,
  },
  spineSegmentHidden: {
    backgroundColor: 'transparent',
  },
  nodeCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chapterCard: {
    flex: 1,
    marginBottom: SPACING.md,
    padding: SPACING.md + 2,
    backgroundColor: 'rgba(31, 27, 24, 0.9)',
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: 'rgba(157, 150, 141, 0.15)',
    gap: SPACING.sm,
  },
  chapterCardCompleted: {
    borderColor: 'rgba(123, 165, 141, 0.3)',
  },
  chapterCardCurrent: {
    borderColor: 'rgba(241, 197, 114, 0.4)',
    backgroundColor: 'rgba(241, 197, 114, 0.05)',
  },
  chapterCardLocked: {
    opacity: 0.65,
  },
  chapterCardPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.99 }],
  },
  chapterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
  chapterNumberContainer: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(157, 150, 141, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chapterNumber: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.sm,
  },
  chapterInfo: {
    flex: 1,
    gap: 2,
  },
  chapterTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.md,
    color: COLORS.textPrimary,
    letterSpacing: 0.6,
  },
  chapterStatus: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  branchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    backgroundColor: 'rgba(103, 232, 249, 0.14)',
    borderRadius: RADIUS.sm,
  },
  endingBadge: {
    backgroundColor: 'rgba(241, 197, 114, 0.15)',
  },
  pathLabel: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  superPathInfo: {
    paddingTop: SPACING.xs,
  },
  superPathText: {
    fontFamily: FONTS.sansItalic || FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.amberLight,
  },
  legend: {
    padding: SPACING.md,
    backgroundColor: 'rgba(157, 150, 141, 0.08)',
    borderRadius: RADIUS.md,
    gap: SPACING.sm,
  },
  legendTitle: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  legendItems: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    padding: SPACING.md,
    backgroundColor: 'rgba(241, 197, 114, 0.08)',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.2)',
  },
  warningText: {
    flex: 1,
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: LINE_HEIGHTS.cozy,
  },
});
