import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, Image as RNImage } from 'react-native';
import { Image } from 'expo-image';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Line, Circle } from 'react-native-svg';

import ScreenSurface from '../components/ScreenSurface';
import NeonSign from '../components/NeonSign';
import PressableScale from '../components/PressableScale';
import Stagger from '../components/motion/Stagger';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';
import { createCasePalette } from '../theme/casePalette';
import { mapDepth, foilPresence, dailyStirFragment, dailyStreak } from '../data/underMap';
// One implementation of the gate countdown, shared with the Case File.
import { formatCountdown } from '../utils/caseFileHelpers';
import { hasFullUnlock } from '../utils/gameLogic';
import { triggerSelection } from '../utils/haptics';

const NOISE = require('../../assets/images/ui/backgrounds/noise-texture.png');
const DEAD_LETTERS_LOGO = require('../../assets/images/ui/branding/logo.png');

const BEATS = ['Read', 'Examine', 'Connect', 'Theory'];

export default function DeskScreen({
  activeCase,
  progress,
  onStartCase,
  onOpenArchive,
  onOpenStats,
  onOpenSettings,
  onOpenMenu,
  onOpenStoryCampaign,
  onOpenChapterSelect,
  onOpenCaseBoard,
  onOpenCodex,
  onPickUpTrail,
  onBribe,
  onDrawDailyStir,
  onViewEnding,
}) {
  const storyCampaign = progress?.storyCampaign || {};
  const reducedMotion = !!progress?.settings?.reducedMotion;
  const underMap = storyCampaign?.underMap || {};
  const fragments = underMap?.fragments?.length || 0;
  const truths = (underMap?.nodes || [])
    .filter((n) => n && !n.unresolvedReading && !n.foilClaimed).length;
  const totalRelations = underMap?.relations?.length || 0;
  const depth = mapDepth(underMap);
  const depthPct = Math.round(depth.ratio * 100);
  const foilHeat = foilPresence(underMap);
  const stir = underMap?.dailyStir || null;
  const stirFragment = dailyStirFragment(underMap);
  const mappingStreak = dailyStreak(underMap);
  const dailyPacingEnabled = Boolean(progress?.settings?.dailyPacingEnabled);
  const fullUnlockOwned = hasFullUnlock(progress);
  const nextStoryUnlockAt = storyCampaign?.nextStoryUnlockAt;
  const [countdown, setCountdown] = useState(formatCountdown(nextStoryUnlockAt));

  useEffect(() => {
    onDrawDailyStir?.();
  }, [onDrawDailyStir]);

  useEffect(() => {
    if (!nextStoryUnlockAt || !dailyPacingEnabled || fullUnlockOwned) {
      setCountdown(null);
      return undefined;
    }
    const update = () => setCountdown(formatCountdown(nextStoryUnlockAt));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [nextStoryUnlockAt, dailyPacingEnabled, fullUnlockOwned]);

  const caseNumber = activeCase?.caseNumber || storyCampaign?.activeCaseNumber || '001A';
  const chapterStr = caseNumber.slice(0, 3);
  const letter = caseNumber.slice(3, 4) || 'A';
  const storyChapter = storyCampaign.chapter || 1;
  const awaitingDecision = Boolean(storyCampaign.awaitingDecision && storyCampaign.pendingDecisionCase);
  const unlockMs = nextStoryUnlockAt ? new Date(nextStoryUnlockAt).getTime() : 0;
  const storyLocked = Boolean(
    !awaitingDecision &&
    dailyPacingEnabled &&
    !fullUnlockOwned &&
    Number.isFinite(unlockMs) &&
    unlockMs > Date.now(),
  );
  const completedCaseNumbers = Array.isArray(storyCampaign.completedCaseNumbers) ? storyCampaign.completedCaseNumbers : [];
  const branchingChoices = Array.isArray(storyCampaign.branchingChoices) ? storyCampaign.branchingChoices : [];
  const caseRead = branchingChoices.some((bc) => bc?.caseNumber === caseNumber && bc?.isComplete !== false)
    || completedCaseNumbers.includes(caseNumber);
  const caseCompleted = completedCaseNumbers.includes(caseNumber);
  const activeBeatIndex = caseCompleted
    ? 0
    : !caseRead
      ? 0
      : letter.toUpperCase() === 'C'
        ? 3
        : 2;
  const beatStates = BEATS.map((beat, index) => ({
    label: beat,
    active: index === activeBeatIndex || (!caseRead && index === 1),
    done: caseRead && index < activeBeatIndex,
  }));

  // Story dossier completion comes strictly from storyCampaign, never from Daily solvedCaseIds.
  const solved = caseCompleted;
  const campaignDone = Boolean(storyCampaign.completed);
  const latestTheory = Array.isArray(underMap?.theories) && underMap.theories.length ? underMap.theories[0] : null;
  const teaser = campaignDone
    ? 'Twelve chapters mapped. The file is closed, yet Marden keeps what you read into it, and the map remembers you.'
    : storyLocked && latestTheory?.interpretation
      ? `Your reading is sealed: "${latestTheory.interpretation}". When the lock lifts, the city answers it.`
      : !caseRead
        ? 'Read the next letter. Sense the phrases that do not belong, and pin them to the Under-Map.'
        : letter.toUpperCase() === 'C'
          ? 'The chapter has shown its signs. Commit the belief the hidden world will answer.'
          : 'The scene left fragments behind. Descend and connect them before they sink out of sight.';

  const primaryLabel = campaignDone
    ? 'Revisit the ending'
    : storyLocked
      ? 'Pick up the trail'
      : solved
        ? 'Review the case file'
        : !caseRead
          ? 'Read & sense anomalies'
          : letter.toUpperCase() === 'C'
            ? 'Seal your belief'
            : 'Descend into the Under-Map';

  const tap = (cb) => () => { triggerSelection(); cb?.(); };

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(null);
  const startingRef = useRef(false);

  useEffect(() => {
    setStartError(null);
  }, [caseNumber]);

  const runPrimary = useCallback(async (cb) => {
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    setStartError(null);
    try {
      const res = await cb?.();
      if (res && res.ok === false) {
        setStartError(
          res.error || 'The line to Marden cut out before the next file arrived. Check your connection and try again.',
        );
      }
    } catch (err) {
      setStartError(
        err?.message || 'The line to Marden cut out before the next file arrived. Check your connection and try again.',
      );
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, []);
  const onPrimary = campaignDone && onViewEnding
    ? onViewEnding
    : storyLocked && onPickUpTrail ? onPickUpTrail : onStartCase;
  const onDailyStirPress = tap(() => { onOpenCaseBoard?.(); });

  const palette = useMemo(() => createCasePalette(activeCase), [activeCase]);
  const dossierTitle = activeCase?.title || 'Untitled Case File';
  const chapterAction = onOpenChapterSelect || onOpenStoryCampaign;

  return (
    <ScreenSurface variant="desk" glow="amber" frameless contentStyle={styles.surface} accentColor={palette.accent}>
      {/* lamp pool */}
      <View pointerEvents="none" style={styles.lampPool} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>

        {/* rain-glass graphic-novel window with neon */}
        <View style={styles.window}>
          <Image
            source={COMIC_SCREENS.desk_window}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            pointerEvents="none"
          />
          <LinearGradient
            colors={['rgba(10,8,12,0.58)', 'rgba(12,10,16,0.34)', 'rgba(10,8,10,0.72)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <Text style={styles.windowIdLeft} pointerEvents="none">MARDEN · 2:14 AM</Text>
          <View style={styles.windowNeon} pointerEvents="none">
            <NeonSign logoSource={DEAD_LETTERS_LOGO} style={styles.neon} reducedMotion={reducedMotion} />
          </View>
          <Pressable
            onPress={tap(onOpenSettings)}
            style={styles.settingsBtn}
            accessibilityRole="button"
            accessibilityLabel="Settings"
          >
            <MaterialCommunityIcons name="cog-outline" size={20} color={COLORS.accentCyan} />
          </Pressable>
          {onOpenMenu ? (
            <Pressable
              onPress={tap(onOpenMenu)}
              style={styles.manualBtn}
              accessibilityRole="button"
              accessibilityLabel="Field Manual"
            >
              <MaterialCommunityIcons name="book-open-variant" size={20} color={COLORS.amberLight} />
            </Pressable>
          ) : null}
          <View style={styles.windowSill} pointerEvents="none" />
        </View>

        <Text style={styles.idStrip}>RAY COYLE · PRIVATE INVESTIGATOR</Text>

        <Stagger reducedMotion={reducedMotion} distance={16}>
          {/* the case dossier: aged paper folder */}
          <View style={styles.folder}>
            <View style={styles.folderTab}><Text style={styles.folderTabText}>CASE {chapterStr} · {letter}</Text></View>
            <View style={styles.paper}>
              <RNImage source={NOISE} style={styles.paperGrain} resizeMode="repeat" pointerEvents="none" />
              <View style={styles.clip} pointerEvents="none" />
              <View style={styles.stampOpen}><Text style={styles.stampOpenText}>{solved || campaignDone ? 'CLOSED' : 'OPEN'}</Text></View>
              <Text style={styles.typed}>CURRENT CASE FILE</Text>
              <Text style={styles.inkTitle}>{dossierTitle}</Text>
              <Text style={styles.teaser}>{teaser}</Text>

              <View style={styles.beatTrack}>
                {beatStates.map((b, i) => (
                  <React.Fragment key={b.label}>
                    <View style={styles.beatNode}>
                      <View style={[styles.beatDot, b.done && styles.beatDotDone, b.active && styles.beatDotOn]} />
                      <Text style={[styles.beatName, b.done && styles.beatNameDone, b.active && styles.beatNameOn]}>{b.label.toUpperCase()}</Text>
                    </View>
                    {i < BEATS.length - 1 ? <View style={styles.beatLine} /> : null}
                  </React.Fragment>
                ))}
              </View>

              <PressableScale
                onPress={() => { triggerSelection(); runPrimary(onPrimary); }}
                disabled={starting}
                reducedMotion={reducedMotion}
                style={[styles.btnStamp, starting && { opacity: 0.6 }]}
                haptic={false}
              >
                <Text style={styles.btnStampText}>{starting ? 'The city is answering…' : primaryLabel}</Text>
                <Text style={styles.btnStampArrow}>{starting ? '·' : '▸'}</Text>
              </PressableScale>
              {startError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{startError}</Text>
                  <Pressable
                    onPress={() => { triggerSelection(); runPrimary(onPrimary); }}
                    style={styles.retryBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Retry opening case file"
                  >
                    <Text style={styles.retryBtnText}>RETRY</Text>
                  </Pressable>
                </View>
              ) : null}
              {storyLocked && countdown ? (
                <Text style={styles.lockNote}>
                  {latestTheory?.interpretation ? `The city answers in ${countdown}` : `Next chapter unlocks in ${countdown}`}
                </Text>
              ) : null}
              {storyLocked && !fullUnlockOwned && onBribe ? (
                <Pressable
                  onPress={tap(onBribe)}
                  style={styles.bribeTouch}
                  accessibilityRole="button"
                  accessibilityLabel="Bribe the clerk to rush it for 99 cents"
                >
                  <Text style={styles.bribeNote}>Bribe the clerk to rush it ($0.99)</Text>
                </Pressable>
              ) : null}
              {depth.total > 0 ? (
                <Text style={styles.mapPulse}>
                  Under-Map {depthPct}% drawn{foilHeat >= 2 ? ' · The Other Reader has a face' : foilHeat >= 1 ? ' · another reading stirs' : ''}
                </Text>
              ) : null}
            </View>
          </View>

          {stirFragment && !stir?.resolved ? (
            <PressableScale
              onPress={onDailyStirPress}
              reducedMotion={reducedMotion}
              style={styles.dailyStir}
              containerStyle={styles.dailyStirWrap}
              haptic={false}
            >
              <View style={styles.dailyStirGlow} pointerEvents="none" />
              <View style={styles.dailyStirMark}><Text style={styles.dailyStirGlyph}>◆</Text></View>
              <View style={styles.dailyStirText}>
                <Text style={styles.dailyStirKicker}>THE MAP REMEMBERS</Text>
                <Text style={styles.dailyStirTitle}>“{stirFragment.label}” drifted back up.</Text>
                <Text style={styles.dailyStirSub}>
                  Map today’s thread{mappingStreak > 0 ? ` · ${mappingStreak} day${mappingStreak === 1 ? '' : 's'} mapped` : ''}
                </Text>
              </View>
              <Text style={styles.dailyStirArrow}>↓</Text>
            </PressableScale>
          ) : mappingStreak > 0 ? (
            <View style={styles.dailyStirResolved}>
              <Text style={styles.dailyStirResolvedText}>◆ {mappingStreak} day{mappingStreak === 1 ? '' : 's'} mapped · today’s thread settled</Text>
            </View>
          ) : null}

          {/* Under-Map descent aperture */}
          <PressableScale
            onPress={tap(onOpenCaseBoard)}
            reducedMotion={reducedMotion}
            style={styles.aperture}
            containerStyle={styles.apertureWrap}
            haptic={false}
          >
            <View style={styles.apertureGlow} pointerEvents="none" />
            <Svg width={60} height={50} style={{ flexShrink: 0 }}>
              <Line x1="12" y1="14" x2="42" y2="24" stroke={COLORS.underViolet} strokeWidth="1.4" opacity="0.8" />
              <Line x1="42" y1="24" x2="26" y2="40" stroke={COLORS.underCyan} strokeWidth="1.4" opacity="0.8" />
              <Circle cx="12" cy="14" r="3" fill={COLORS.kindSymbol} />
              <Circle cx="42" cy="24" r="3.4" fill={COLORS.kindPhenomenon} />
              <Circle cx="26" cy="40" r="3" fill={COLORS.kindPlace} />
              <Circle cx="50" cy="13" r="2.4" fill={COLORS.kindPerson} opacity="0.85" />
            </Svg>
            <View style={styles.apertureText}>
              <Text style={styles.apertureKicker}>DESCEND ▾</Text>
              <Text style={styles.apertureTitle}>The Under-Map</Text>
              <Text style={styles.apertureSub}>
                {truths} / {totalRelations} truths surfaced
              </Text>
            </View>
            <Text style={styles.apertureArrow}>↓</Text>
          </PressableScale>

          {/* Codex: your reading of the hidden world */}
          {onOpenCodex ? (
            <Pressable
              onPress={tap(onOpenCodex)}
              style={styles.codexLink}
              accessibilityRole="button"
              accessibilityLabel="Open Codex Hidden World"
            >
              <MaterialCommunityIcons name="book-open-variant" size={15} color={COLORS.underViolet} />
              <Text style={styles.codexLinkText}>CODEX · HIDDEN WORLD</Text>
              <Text style={styles.codexLinkArrow}>→</Text>
            </Pressable>
          ) : null}

          {/* Story campaign: ghost entry */}
          <Pressable
            onPress={tap(onOpenStoryCampaign)}
            style={styles.storyLink}
            accessibilityRole="button"
            accessibilityLabel="Open Story Campaign History"
          >
            <MaterialCommunityIcons name="book-open-page-variant-outline" size={16} color={COLORS.coral} />
            <Text style={styles.storyLinkText}>HISTORY</Text>
            <Text style={styles.storyLinkArrow}>→</Text>
          </Pressable>

          {/* stat tags: Fragments (Under-Map) / Truths (Codex) / Chapter (Story Campaign) */}
          <View style={styles.statRow}>
            <Pressable
              style={styles.statTag}
              onPress={tap(onOpenCaseBoard || onOpenArchive)}
              accessibilityRole="button"
              accessibilityLabel={`${fragments} fragments collected. Open Under-Map`}
            >
              <Text style={styles.statNum}>{String(fragments).padStart(2, '0')}</Text>
              <Text style={styles.statLabel}>FRAGMENTS</Text>
            </Pressable>
            <Pressable
              style={styles.statTag}
              onPress={tap(onOpenCodex || onOpenStats)}
              accessibilityRole="button"
              accessibilityLabel={`${truths} truths surfaced. Open Codex`}
            >
              <Text style={styles.statNum}>{String(truths).padStart(2, '0')}</Text>
              <Text style={styles.statLabel}>TRUTHS</Text>
            </Pressable>
            <Pressable
              style={styles.statTag}
              onPress={tap(chapterAction)}
              accessibilityRole="button"
              accessibilityLabel={`Chapter ${storyChapter}. Open campaign progress`}
            >
              <Text style={styles.statNum}>{String(storyChapter).padStart(2, '0')}</Text>
              <Text style={styles.statLabel}>CHAPTER</Text>
            </Pressable>
          </View>
        </Stagger>
      </ScrollView>
    </ScreenSurface>
  );
}

const PAPER = '#e7dcc2';

const styles = StyleSheet.create({
  surface: { paddingHorizontal: 0, paddingVertical: 0 },
  scroll: { flex: 1 },
  container: { paddingBottom: 36 },
  lampPool: { ...StyleSheet.absoluteFill, zIndex: 0 },

  // Rain-glass window
  window: { position: 'relative', height: 210, overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: 'rgba(245,230,205,0.1)' },
  windowTint: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10,9,14,0.36)',
  },
  windowNeon: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  neon: { transform: [{ rotate: '-2deg' }] },
  windowIdLeft: { position: 'absolute', top: 18, left: 16, fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.4, color: COLORS.textSecondary, zIndex: 5 },
  settingsBtn: { position: 'absolute', top: 10, right: 10, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  manualBtn: { position: 'absolute', top: 10, right: 62, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  windowSill: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 14, backgroundColor: '#1c150e' },

  idStrip: { fontFamily: FONTS.mono, fontSize: 11, letterSpacing: 2.4, color: COLORS.textMuted, textAlign: 'center', paddingTop: 16, paddingHorizontal: 24 },

  // Paper dossier
  folder: { paddingTop: 20, paddingHorizontal: 20, marginTop: 18 },
  folderTab: {
    position: 'absolute', top: 0, left: 44, zIndex: 3,
    backgroundColor: '#cdb988', paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10,
    borderTopLeftRadius: 9, borderTopRightRadius: 9,
  },
  folderTabText: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.6, color: '#2e2114' },
  paper: {
    position: 'relative', backgroundColor: PAPER, borderRadius: 4, padding: 24, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 22, shadowOffset: { width: 0, height: 18 }, elevation: 14,
  },
  paperGrain: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', opacity: 0.10 },
  clip: {
    position: 'absolute', top: -6, right: 20, width: 16, height: 36, zIndex: 3,
    borderWidth: 3, borderBottomWidth: 0, borderColor: '#ad9472', borderTopLeftRadius: 9, borderTopRightRadius: 9,
  },
  stampOpen: { position: 'absolute', top: 38, right: 16, zIndex: 3, transform: [{ rotate: '8deg' }], borderWidth: 2, borderColor: '#8c2f23', borderRadius: 5, paddingHorizontal: 8, paddingVertical: 3, opacity: 0.72 },
  stampOpenText: { fontFamily: FONTS.monoBold, fontSize: 12, letterSpacing: 2, color: '#8c2f23' },
  typed: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.6, color: '#8c2f23', paddingRight: 88 },
  inkTitle: { fontFamily: FONTS.secondaryBold, fontSize: 28, lineHeight: 32, color: '#241a12', marginTop: 8, marginBottom: 10, paddingRight: 88 },
  teaser: { fontFamily: FONTS.primary, fontSize: 13.5, lineHeight: 21, color: '#3b2d1f', marginBottom: 18 },

  beatTrack: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  beatNode: { alignItems: 'center', gap: 6 },
  beatDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#c4af86', borderWidth: 1, borderColor: '#786446' },
  beatDotDone: { backgroundColor: '#4c6340', borderColor: '#3b5031' },
  beatDotOn: { backgroundColor: '#a83e2b', borderColor: '#a83e2b' },
  beatName: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.4, color: '#5a4a33' },
  beatNameDone: { color: '#3c5230', fontFamily: FONTS.monoBold },
  beatNameOn: { color: '#8c2f23', fontFamily: FONTS.monoBold },
  beatLine: { flex: 1, height: 1, marginBottom: 16, marginHorizontal: 2, backgroundColor: 'rgba(130,108,74,0.5)' },

  btnStamp: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minHeight: 48, paddingVertical: 14, borderRadius: 10, backgroundColor: '#a33926',
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  btnStampText: { fontFamily: FONTS.primarySemiBold, fontWeight: '700', fontSize: 14, letterSpacing: 0.3, color: '#fce7d9' },
  btnStampArrow: { fontFamily: FONTS.mono, fontSize: 14, color: '#fce7d9' },
  errorBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(140,47,35,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(140,47,35,0.45)',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#6e2017',
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#8c2f23',
    backgroundColor: 'rgba(140,47,35,0.14)',
  },
  retryBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.6,
    color: '#7a2419',
  },
  lockNote: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.8, color: '#5b4128', textAlign: 'center', marginTop: 10 },
  bribeTouch: { minHeight: 44, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  bribeNote: { fontFamily: FONTS.monoBold, fontSize: 11.5, color: '#8c2f23', textAlign: 'center', textDecorationLine: 'underline' },
  mapPulse: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.6, color: '#523869', textAlign: 'center', marginTop: 10 },

  // Daily return hook
  dailyStirWrap: { paddingHorizontal: 20, marginTop: 14 },
  dailyStir: {
    flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: 16, overflow: 'hidden',
    backgroundColor: 'rgba(18,14,30,0.78)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.3)',
  },
  dailyStirGlow: {
    position: 'absolute', right: -24, top: '50%', width: 130, height: 130, borderRadius: 130,
    transform: [{ translateY: -65 }], backgroundColor: 'rgba(167, 139, 250, 0.08)',
  },
  dailyStirMark: {
    width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(125,211,252,0.14)', borderWidth: 1, borderColor: 'rgba(125,211,252,0.38)',
  },
  dailyStirGlyph: { color: COLORS.underCyan, fontFamily: FONTS.monoBold, fontSize: 15 },
  dailyStirText: { flex: 1 },
  dailyStirKicker: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.8, color: COLORS.underCyan },
  dailyStirTitle: { fontFamily: FONTS.secondaryBold, fontSize: 17, lineHeight: 20, color: COLORS.textPrimary, marginTop: 3 },
  dailyStirSub: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.5, color: COLORS.textSecondary, marginTop: 5 },
  dailyStirArrow: { fontFamily: FONTS.mono, fontSize: 16, color: COLORS.underCyan },
  dailyStirResolved: { paddingHorizontal: 20, marginTop: 12, alignItems: 'center' },
  dailyStirResolvedText: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.6, color: COLORS.textMuted },

  // Aperture
  apertureWrap: { paddingHorizontal: 20, marginTop: 18 },
  aperture: {
    flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, borderRadius: 18, overflow: 'hidden',
    backgroundColor: 'rgba(20,16,30,0.7)', borderWidth: 1, borderColor: 'rgba(167,139,250,0.28)',
  },
  apertureGlow: {
    position: 'absolute', right: -34, top: '50%', width: 170, height: 170, borderRadius: 170,
    transform: [{ translateY: -85 }], backgroundColor: 'rgba(167, 139, 250, 0.08)',
  },
  apertureText: { flex: 1 },
  apertureKicker: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 3, color: COLORS.underViolet, marginBottom: 5 },
  apertureTitle: { fontFamily: FONTS.secondaryBold, fontSize: 19, color: COLORS.textPrimary },
  apertureSub: { fontFamily: FONTS.mono, fontSize: 10.5, color: COLORS.textSecondary, marginTop: 3 },
  apertureArrow: { color: COLORS.underViolet, fontSize: 20 },

  storyLink: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', paddingHorizontal: 20, minHeight: 44, marginTop: 4 },
  storyLinkText: { fontFamily: FONTS.mono, fontSize: 11, lineHeight: 16, letterSpacing: 2.4, color: COLORS.coral },
  storyLinkArrow: { fontFamily: FONTS.mono, fontSize: 13, color: COLORS.coral },

  codexLink: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', paddingHorizontal: 20, minHeight: 44, marginTop: 10 },
  codexLinkText: { fontFamily: FONTS.mono, fontSize: 10.5, lineHeight: 16, letterSpacing: 2, color: COLORS.underViolet },
  codexLinkArrow: { fontFamily: FONTS.mono, fontSize: 13, color: COLORS.underViolet },

  // Stat tags
  statRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, marginTop: 14 },
  statTag: {
    flex: 1, minHeight: 68, paddingVertical: 14, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 12,
    backgroundColor: 'rgba(30,25,20,0.72)', borderWidth: 1, borderColor: COLORS.hair,
  },
  statNum: { fontFamily: FONTS.secondaryBold, fontSize: 24, color: COLORS.amberLight },
  statLabel: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.2, color: COLORS.textMuted, marginTop: 2 },
});
