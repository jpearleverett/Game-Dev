import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import ScreenSurface from '../components/ScreenSurface';
import PrimaryButton from '../components/PrimaryButton';
import SecondaryButton from '../components/SecondaryButton';
import BribeModal from '../components/BribeModal';
import Reveal from '../components/motion/Reveal';
import { useGame } from '../context/GameContext';
import { COLORS } from '../constants/colors';
import { formatCountdown } from '../utils/caseFileHelpers';
import { hasFullUnlock } from '../utils/gameLogic';
import { showAlert, showConfirm } from '../utils/crossPlatformAlert';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import useResponsiveLayout from '../hooks/useResponsiveLayout';


function useUnlockCountdown(target) {
  const [value, setValue] = useState(formatCountdown(target));
  useEffect(() => {
    if (!target) {
      setValue(null);
      return undefined;
    }
    const tick = () => setValue(formatCountdown(target));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [target]);
  return value;
}

export default function StoryCampaignScreen({
  storyCampaign,
  onContinueStory,
  onStartStory,
  onRestartStory,
  onBack,
  onExitToDesk,
  onBribe,
  onPurchaseFullUnlock,
  premiumUnlocked,
}) {
  const { moderateScale, sizeClass, scaleSpacing } = useResponsiveLayout();
  const compact = sizeClass === 'xsmall' || sizeClass === 'small';
  const medium = sizeClass === 'medium';
  const game = useGame();
  const reducedMotion = !!game?.progress?.settings?.reducedMotion;

  const [bribeModalVisible, setBribeModalVisible] = useState(false);
  const timersRef = useRef([]);

  useEffect(() => () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const scheduleAlert = (title, message, delay = 300) => {
    const id = setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      showAlert(title, message);
    }, delay);
    timersRef.current.push(id);
  };

  const campaign = useMemo(
    () => ({
      active: false,
      chapter: 1,
      subchapter: 1,
      currentPathKey: 'ROOT',
      choiceHistory: [],
      ...storyCampaign,
    }),
    [storyCampaign],
  );

  const dailyPacingEnabled = Boolean(game?.progress?.settings?.dailyPacingEnabled);
  const fullUnlockOwned = Boolean(premiumUnlocked || hasFullUnlock(game?.progress));
  const awaitingDecision = Boolean(campaign.awaitingDecision);
  const rawCountdown = useUnlockCountdown(campaign.nextStoryUnlockAt);
  const countdown = dailyPacingEnabled && !fullUnlockOwned ? rawCountdown : null;
  const hasHistory = Array.isArray(campaign.choiceHistory) && campaign.choiceHistory.length > 0;
  const hasBranching = Array.isArray(campaign.branchingChoices) && campaign.branchingChoices.length > 0;
  const hasCompletedAny = Array.isArray(campaign.completedCaseNumbers) && campaign.completedCaseNumbers.length > 0;
  const hasFragments = Array.isArray(campaign.underMap?.fragments) && campaign.underMap.fragments.length > 0;
  const hasStarted = Boolean(campaign.startedAt || hasHistory || hasBranching || hasCompletedAny || hasFragments);
  const completed = Boolean(campaign.completed);
  const resumeAvailable = hasStarted && !awaitingDecision && !countdown && !completed;
  const subLetter = ['A', 'B', 'C'][Math.max(0, (campaign.subchapter || 1) - 1)] || 'A';
  const historyEntries = hasHistory ? [...campaign.choiceHistory].reverse() : [];

  const heroStatusLine = completed
    ? 'The file is closed. Every chapter is read and the map is sealed. Begin a new reading to walk it again.'
    : awaitingDecision
    ? 'Branching choice required. Open the current case file to choose your path.'
    : countdown
      ? `Next chapter unlocks in ${countdown}.`
      : hasStarted
        ? `Ready for Chapter ${campaign.chapter}, Part ${subLetter}`
        : 'Begin the branching investigation with Chapter 1.';

  const handleRestart = () => {
    if (!onRestartStory) return;
    showConfirm(
      'Restart Story Campaign',
      'This will reset your story progress and take you back to Chapter 1. Are you sure?',
      () => onRestartStory?.(),
      {
        confirmText: 'Restart',
        cancelText: 'Cancel',
        destructive: true,
      },
    );
  };

  const handleReturnToDesk = onBack || onExitToDesk;

  return (
    <ScreenSurface variant="default">
      <View style={styles.headerRow}>
        <SecondaryButton label="Desk" arrow onPress={handleReturnToDesk} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { gap: scaleSpacing(SPACING.lg) }]}
        showsVerticalScrollIndicator={false}
      >
        <Reveal reducedMotion={reducedMotion} distance={16} style={[styles.heroCard, compact && styles.heroCardCompact]}>
          <Text style={styles.heroEyebrow}>THE FULL INVESTIGATION</Text>
          <Text
            style={[
              styles.heroTitle,
              { fontSize: moderateScale(compact ? 26 : 30), letterSpacing: compact ? 2.5 : 4 },
            ]}
          >
            Story Campaign
          </Text>
          <Text
            style={[
              styles.heroSubtitle,
              { fontSize: moderateScale(FONT_SIZES.md), letterSpacing: 0.2 },
            ]}
          >
            Twelve chapters. Branching letters, impossible fragments, and beliefs Marden answers.
          </Text>
          <Text
            style={[
              styles.heroStatus,
              {
                fontSize: moderateScale(FONT_SIZES.md),
                lineHeight: moderateScale(LINE_HEIGHTS.relaxed),
              },
            ]}
          >
            {heroStatusLine}
          </Text>

          <View style={[styles.heroActions, (compact || medium) && styles.heroActionsStack]}>
            <PrimaryButton
              label={completed ? 'Begin a New Reading' : resumeAvailable ? 'Continue Story' : hasStarted ? 'Resume Story' : 'Start Story'}
              icon={completed
                ? <MaterialCommunityIcons name="refresh" size={20} color="#2a120c" />
                : resumeAvailable
                  ? <MaterialCommunityIcons name="play-circle-outline" size={20} color="#2a120c" />
                  : hasStarted
                    ? <MaterialCommunityIcons name="play" size={20} color="#2a120c" />
                    : <MaterialCommunityIcons name="star" size={20} color="#2a120c" />
              }
              disabled={awaitingDecision}
              onPress={() => {
                if (completed) {
                  handleRestart();
                } else if (resumeAvailable) {
                  onContinueStory?.();
                } else if (!hasStarted) {
                  onStartStory?.();
                } else if (countdown) {
                  setBribeModalVisible(true);
                }
              }}
            />
            {hasStarted ? (
              <SecondaryButton
                label="Restart Campaign"
                icon={<MaterialCommunityIcons name="refresh" size={20} color={COLORS.textSecondary} />}
                onPress={handleRestart}
                style={compact ? { alignSelf: 'stretch' } : null}
              />
            ) : null}
            {!fullUnlockOwned && dailyPacingEnabled && (
              <SecondaryButton
                label="Unlock All ($6.99)"
                icon={<MaterialCommunityIcons name="lock-open-variant" size={20} color={COLORS.textSecondary} />}
                onPress={async () => {
                  const success = await onPurchaseFullUnlock?.();
                  if (success) {
                    scheduleAlert('Access Granted', 'All chapters are now available.');
                  }
                }}
                style={compact ? { alignSelf: 'stretch' } : null}
              />
            )}
          </View>
        </Reveal>

        <Text
          style={[
            styles.sectionTitle,
            { fontSize: moderateScale(FONT_SIZES.lg), letterSpacing: compact ? 2.2 : 3 },
          ]}
        >
          Sealed Readings
        </Text>
        {historyEntries.length ? (
          historyEntries.map((entry, index) => {
            if (!entry?.nextChapter && !entry?.caseNumber) return null;
            const sealedChapter = parseInt(String(entry.caseNumber || '').slice(0, 3), 10) || Math.max(1, (entry.nextChapter || 2) - 1);
            const timestamp = entry.selectedAt
              ? new Date(entry.selectedAt).toLocaleString()
              : 'Recently';
            const beliefLine = entry.optionTitle || entry.optionFocus || `Choice ${entry.optionKey}`;
            return (
              <Reveal
                key={`${entry.caseNumber}-${entry.optionKey}-${index}`}
                index={Math.min(index, 8)}
                reducedMotion={reducedMotion}
                distance={12}
                style={[
                  styles.historyCard,
                  {
                    borderRadius: 16,
                    padding: scaleSpacing(SPACING.md),
                    borderColor: 'rgba(203,167,113,0.24)',
                  },
                ]}
              >
                <Text style={styles.historyChapter}>{`Chapter ${sealedChapter} Threshold`}</Text>
                <Text style={styles.historyOption}>
                  {`“${beliefLine}”`}
                </Text>
                <Text style={styles.historyTimestamp}>{timestamp}</Text>
              </Reveal>
            );
          })
        ) : (
          <Text style={styles.historyEmpty}>
            No threshold readings sealed yet. Finish Chapter 1 to begin the chronicle.
          </Text>
        )}
      </ScrollView>

      <BribeModal
        visible={bribeModalVisible}
        onClose={() => setBribeModalVisible(false)}
        onBribe={async () => {
          if (onBribe) {
            const success = await onBribe();
            if (success) {
              setBribeModalVisible(false);
              scheduleAlert('Clerk Bribed', 'The file is yours.');
            } else {
              showAlert('Transaction Failed', 'The clerk refused your money.');
            }
          }
        }}
      />
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  heroCard: {
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderRadius: RADIUS.sm,
    padding: SPACING.xl,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderColor: 'rgba(203,167,113,0.18)',
    borderLeftColor: COLORS.accentSecondary,
    gap: SPACING.md,
  },
  heroCardCompact: {
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  heroEyebrow: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 4,
    color: COLORS.accentSecondary,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 30,
    letterSpacing: 4,
    color: COLORS.offWhite,
    textTransform: 'uppercase',
  },
  heroSubtitle: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.md,
    letterSpacing: 2,
    color: COLORS.cigaretteSmoke,
  },
  heroStatus: {
    fontFamily: FONTS.secondary,
    fontSize: FONT_SIZES.md,
    lineHeight: LINE_HEIGHTS.relaxed,
    color: COLORS.cigaretteSmoke,
  },
  heroActions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  heroActionsStack: {
    flexDirection: 'column',
    gap: SPACING.sm,
  },
  scroll: {
    paddingBottom: SPACING.xxl,
    gap: SPACING.lg,
  },
  sectionTitle: {
    fontFamily: FONTS.primaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.offWhite,
    letterSpacing: 3,
  },
  caseGrid: {
    gap: SPACING.md,
  },
  caseGridTablet: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    justifyContent: 'space-between',
  },
  caseCard: {
    backgroundColor: 'rgba(34,28,25,0.92)',
    borderRadius: 16,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: 'rgba(203,167,113,0.18)',
    gap: SPACING.sm,
  },
  caseCardCompact: {
    padding: SPACING.md,
    borderRadius: 14,
  },
  caseCardTablet: {
    width: '48%',
  },
  caseCardStatus_locked: {
    opacity: 0.45,
  },
  caseCardStatus_current: {
    borderColor: 'rgba(215,178,108,0.42)',
  },
  caseCardStatus_next: {
    borderColor: 'rgba(140,114,88,0.34)',
  },
  caseCardStatus_solved: {
    borderColor: 'rgba(215,178,108,0.24)',
  },
  caseCardStatus_failed: {
    borderColor: 'rgba(159,79,68,0.32)',
  },
  caseCardDisabled: {
    opacity: 0.4,
  },
  caseHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  caseHeaderRowCompact: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: SPACING.xs,
  },
  caseNumber: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    letterSpacing: 2,
    color: COLORS.fogGrayLight,
  },
  caseStatus: {
    fontFamily: FONTS.primaryBold,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  caseStatus_current: {
    color: COLORS.amberLight,
  },
  caseStatus_next: {
    color: COLORS.cigaretteSmoke,
  },
  caseStatus_solved: {
    color: COLORS.amberGlow,
  },
  caseStatus_failed: {
    color: COLORS.bloodRed,
  },
  caseStatus_locked: {
    color: COLORS.fogGray,
  },
  caseStatus_available: {
    color: COLORS.cigaretteSmoke,
  },
  caseTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.offWhite,
    letterSpacing: 2,
  },
  caseMeta: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.fogGrayLight,
    letterSpacing: 1.5,
  },
    historyCard: {
      borderWidth: 1,
      backgroundColor: 'rgba(34,28,25,0.92)',
      gap: SPACING.xs,
    },
    historyChapter: {
      fontFamily: FONTS.secondaryBold,
      color: COLORS.offWhite,
      letterSpacing: 2,
    },
    historyOption: {
      fontFamily: FONTS.primary,
      color: COLORS.cigaretteSmoke,
    },
    historyTimestamp: {
      fontFamily: FONTS.mono,
      color: COLORS.fogGrayLight,
      fontSize: FONT_SIZES.xs,
    },
    historyEmpty: {
      fontFamily: FONTS.primary,
      color: COLORS.cigaretteSmoke,
    },
});

