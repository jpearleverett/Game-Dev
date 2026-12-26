import React, { useMemo } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  Pressable,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Line, Circle, Path } from 'react-native-svg';

import ScreenSurface from '../components/ScreenSurface';
import SecondaryButton from '../components/SecondaryButton';
import PrimaryButton from '../components/PrimaryButton';
import Stagger from '../components/motion/Stagger';
import { useGame } from '../context/GameContext';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import useResponsiveLayout from '../hooks/useResponsiveLayout';

// Twelve-chapter Under-Map season milestones
const CHAPTERS = [
  { chapter: 1, title: 'The Visitor', subtitle: 'A matte-black envelope crosses Ray Coyle’s desk in Marden.' },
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

function TimelineNode({
  chapter,
  isCompleted,
  isCurrent,
  isLocked,
  hasCheckpoint,
  onSelect,
  compact,
  nodeSize,
}) {
  const canJump = !isLocked && (isCompleted || isCurrent || hasCheckpoint);
  const nodeColor = isCompleted
    ? COLORS.successGreen
    : isCurrent
      ? COLORS.amberLight
      : COLORS.fogGray;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.node,
        { width: nodeSize, height: nodeSize },
        pressed && canJump && styles.nodePressed,
        !canJump && styles.nodeLocked,
      ]}
      onPress={() => canJump && onSelect?.(chapter)}
      disabled={!canJump}
    >
      <View
        style={[
          styles.nodeCircle,
          {
            width: nodeSize - 8,
            height: nodeSize - 8,
            borderRadius: (nodeSize - 8) / 2,
            borderColor: nodeColor,
            backgroundColor: isCompleted
              ? `${nodeColor}30`
              : isCurrent
                ? `${nodeColor}20`
                : 'transparent',
          },
        ]}
      >
        {isCompleted ? (
          <MaterialCommunityIcons name="check" size={compact ? 14 : 18} color={nodeColor} />
        ) : isCurrent ? (
          <View style={[styles.currentDot, { backgroundColor: nodeColor }]} />
        ) : (
          <MaterialCommunityIcons name="lock" size={compact ? 12 : 14} color={COLORS.textMuted} />
        )}
      </View>
    </Pressable>
  );
}

function ChapterCard({
  chapter,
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
    <Pressable
      style={({ pressed }) => [
        styles.chapterCard,
        isCompleted && styles.chapterCardCompleted,
        isCurrent && styles.chapterCardCurrent,
        !canJump && styles.chapterCardLocked,
        pressed && styles.chapterCardPressed,
      ]}
      onPress={() => onConfirmSelect(chapter, { isCompleted, isCurrent, isLocked, hasCheckpoint })}
    >
      <View style={styles.chapterHeader}>
        <View style={styles.chapterNumberContainer}>
          <Text style={[styles.chapterNumber, { color: statusColor }]}>
            {chapter.chapter}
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
      Alert.alert(
        'Chapter Select Locked',
        'Complete the 12-chapter story campaign once to unlock jumping back to any chapter.',
        [{ text: 'OK' }],
      );
      return;
    }
    if (!isCompleted && !isCurrent && !hasCheckpoint) {
      Alert.alert(
        'Not Yet Reached',
        "You haven't reached this chapter in your current playthrough yet.",
        [{ text: 'OK' }],
      );
      return;
    }
    Alert.alert(
      `Start from Chapter ${chapter.chapter}: ${chapter.title}?`,
      'This reopens the investigation from this chapter checkpoint. Your unlocked endings remain preserved in the Ending Gallery.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Start Here', onPress: () => onSelectChapter?.(chapter) },
      ],
    );
  };

  const nodeSize = compact ? 44 : 56;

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

        {/* Timeline Visualization */}
        <View style={styles.timeline}>
          <View style={styles.timelineLine} />
          <View style={styles.timelineNodes}>
            {enrichedChapters.map((chapter, index) => (
              <View key={chapter.chapter} style={styles.timelineNodeWrapper}>
                <TimelineNode
                  chapter={chapter}
                  isCompleted={chapter.isCompleted}
                  isCurrent={chapter.isCurrent}
                  isLocked={chapter.isLocked}
                  hasCheckpoint={chapter.hasCheckpoint}
                  onSelect={(ch) => confirmJump(ch, chapter)}
                  compact={compact}
                  nodeSize={nodeSize}
                />
                {index < enrichedChapters.length - 1 && (
                  <View
                    style={[
                      styles.timelineConnector,
                      chapter.isCompleted && styles.timelineConnectorCompleted,
                    ]}
                  />
                )}
              </View>
            ))}
          </View>
        </View>

        {/* Chapter Cards */}
        <View style={styles.chapterList}>
          {enrichedChapters.map((chapter) => (
            <ChapterCard
              key={chapter.chapter}
              chapter={chapter}
              isCompleted={chapter.isCompleted}
              isCurrent={chapter.isCurrent}
              isLocked={chapter.isLocked}
              hasCheckpoint={chapter.hasCheckpoint}
              sealedBelief={chapter.sealedBelief}
              onConfirmSelect={confirmJump}
            />
          ))}
        </View>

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
              <MaterialCommunityIcons name="source-branch" size={14} color={COLORS.rainBlue} />
              <Text style={styles.legendText}>Branch Point</Text>
            </View>
            <View style={styles.legendItem}>
              <MaterialCommunityIcons name="flag-checkered" size={14} color={COLORS.amberLight} />
              <Text style={styles.legendText}>Endings</Text>
            </View>
          </View>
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
  timeline: {
    position: 'relative',
    paddingVertical: SPACING.md,
  },
  timelineLine: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: 'rgba(157, 150, 141, 0.3)',
    marginLeft: -1,
  },
  timelineNodes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  timelineNodeWrapper: {
    alignItems: 'center',
  },
  timelineConnector: {
    width: 20,
    height: 2,
    backgroundColor: 'rgba(157, 150, 141, 0.3)',
    marginTop: -20,
  },
  timelineConnectorCompleted: {
    backgroundColor: COLORS.successGreen + '60',
  },
  node: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeCircle: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodePressed: {
    opacity: 0.7,
    transform: [{ scale: 0.95 }],
  },
  nodeLocked: {
    opacity: 0.5,
  },
  currentDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  branchIndicator: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chapterList: {
    gap: SPACING.md,
  },
  chapterCard: {
    padding: SPACING.lg,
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
    opacity: 0.6,
  },
  chapterCardPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.99 }],
  },
  chapterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  chapterNumberContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(157, 150, 141, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chapterNumber: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.lg,
  },
  chapterInfo: {
    flex: 1,
    gap: 2,
  },
  chapterTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.textPrimary,
    letterSpacing: 1,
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
    backgroundColor: 'rgba(111, 170, 213, 0.15)',
    borderRadius: RADIUS.sm,
  },
  endingBadge: {
    backgroundColor: 'rgba(241, 197, 114, 0.15)',
  },
  branchCount: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.xs,
    color: COLORS.rainBlue,
  },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  pathLabel: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
  },
  pathTag: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  pathTagText: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 1,
  },
  superPathInfo: {
    paddingTop: SPACING.xs,
  },
  superPathText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.amberLight,
    fontStyle: 'italic',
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
    color: COLORS.textMuted,
    lineHeight: LINE_HEIGHTS.cozy,
  },
});
