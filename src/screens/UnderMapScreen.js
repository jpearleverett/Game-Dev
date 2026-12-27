/**
 * THE UNDER-MAP — Marden Ley-Line Cartography.
 *
 * Tactile spatial puzzle where Ray Coyle traces non-crossing glowing ley-lines
 * across Marden's hidden street grid to link anomaly landmarks before The Other
 * Reader's crimson breach reaches them.
 *
 * Key mechanics:
 *  - 1-thumb drag-to-route + tap-to-step fallback
 *  - Into-the-Breach telegraphed crimson surges after each locked circuit
 *  - 4 story-fueled Clue Tools (BRIDGE, CLEAR, FREEZE, PURGE)
 *  - Non-blocking Truth Strip + Descent Complete Mastery summary
 *  - Desk mode: Daily Marden Grid (settles Daily Stir + banks bonus tool)
 *    plus unlimited Practice Grids
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ScreenSurface from '../components/ScreenSurface';
import UnderMapBoard from '../components/UnderMapBoard';
import FieldNoteCard from '../components/FieldNoteCard';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { useGame } from '../context/GameContext';
import { useAudio } from '../context/AudioContext';
import { triggerLight, triggerMedium, triggerSelection, triggerSuccess } from '../utils/haptics';
import { getCaseByNumber } from '../utils/gameLogic';
import { parseCaseNumber, formatCaseNumber } from '../data/storyContent';
import {
  normalizeUnderMap,
  mapDepth,
  undiscoveredRelationCount,
  pendingProbeBonus,
} from '../data/underMap';
import {
  TOOL_IDS,
  TOOL_META,
  activateTool,
  buildUnderMapPuzzle,
  cancelDraft,
  extendDraftTo,
  handleCellTap,
  isBoardStalled,
  startDraftAt,
} from '../utils/underMapGrid';
import { FIELD_NOTES } from '../data/fieldNotes';
import { analytics } from '../services/AnalyticsService';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const HOLD_LINES = [
  'The ley-lines settle beneath the harbor…',
  'Marden is answering the route you drew.',
  'Ink is drying on the next dossier…',
  'Something under the streets shifted.',
];

function DescentHold({ active, reducedMotion }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    setIdx(0);
    const t = setInterval(
      () => setIdx((n) => (n + 1) % HOLD_LINES.length),
      reducedMotion ? 5200 : 3200,
    );
    return () => clearInterval(t);
  }, [active, reducedMotion]);
  if (!active) return null;
  return (
    <View style={styles.holdOverlay} pointerEvents="auto">
      <View style={styles.holdCard}>
        <MaterialCommunityIcons name="compass-outline" size={26} color={COLORS.underCyan} />
        <Text style={styles.holdKicker}>UNSEALING NEXT SCENE</Text>
        <Text style={styles.holdLine}>{HOLD_LINES[idx]}</Text>
      </View>
    </View>
  );
}

export default function UnderMapScreen({ navigation, route }) {
  const game = useGame();
  const audio = useAudio();
  const { width, height } = useWindowDimensions();

  const {
    progress,
    resolveUnderMapReading,
    recordUnderMapRivalClaim,
    recordUnderMapDescent,
    settleUnderMapDailyStir,
    markLessonSeen,
    touchUnderMap,
  } = game;

  const reducedMotion = Boolean(progress?.settings?.reducedMotion);
  const colorBlindMode = Boolean(progress?.settings?.colorBlindMode);

  const asPuzzle = Boolean(route?.params?.asPuzzle);
  const gateCaseNumber = route?.params?.caseNumber || progress?.storyCampaign?.activeCaseNumber || '001A';
  const gateCaseId = route?.params?.caseId || null;
  const currentChapter = (gateCaseNumber ? parseCaseNumber(gateCaseNumber).chapter : null)
    ?? progress?.storyCampaign?.chapter
    ?? 1;
  const beatLetter = (gateCaseNumber || '001A').slice(3, 4) || 'A';

  const map = useMemo(
    () => normalizeUnderMap(progress?.storyCampaign?.underMap),
    [progress?.storyCampaign?.underMap],
  );
  const depth = useMemo(() => mapDepth(map), [map]);
  const remainingStoryRelations = useMemo(() => undiscoveredRelationCount(map), [map]);
  const dailyBonus = useMemo(() => pendingProbeBonus(map), [map]);
  const todayKey = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const hasUnresolvedDailyStir = Boolean(
    !asPuzzle && map.dailyStir && !map.dailyStir.resolved,
  );

  // Desk mode starts on today's Daily Grid (or Practice Grid if stir already settled)
  const [deskMode, setDeskMode] = useState(() => (hasUnresolvedDailyStir ? 'daily' : 'practice'));
  const [practiceSalt, setPracticeSalt] = useState(0);
  const boardMode = asPuzzle ? 'story' : deskMode;

  // Snapshot initial puzzle seed inputs so Retry Board cleanly resets the exact
  // same layout even after Circuit 1 already recorded its story truth!
  const initialMapRef = useRef(map);
  const [puzzle, setPuzzle] = useState(() => buildUnderMapPuzzle({
    map: initialMapRef.current,
    chapter: currentChapter,
    caseNumber: boardMode === 'daily' ? todayKey : gateCaseNumber,
    mode: boardMode,
    seedSalt: 0,
    dailyBonus: asPuzzle ? dailyBonus : 0,
  }));

  const [inspectedAnchor, setInspectedAnchor] = useState(null);
  const [revealedTruths, setRevealedTruths] = useState([]); // [{ pairId, color, labelA, labelB, revelation, scope }]
  const [expandedTruth, setExpandedTruth] = useState(null);
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [dailySettledBanner, setDailySettledBanner] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [genError, setGenError] = useState(null);
  const [fieldNote, setFieldNote] = useState(null);

  const lockedRecordedRef = useRef(new Set());
  const descentRecordedRef = useRef(false);
  const puzzleRef = useRef(puzzle);
  puzzleRef.current = puzzle;
  const summaryTimerRef = useRef(null);

  useEffect(() => () => {
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
  }, []);

  // Mark Under-Map visit on mount
  useEffect(() => {
    touchUnderMap?.();
  }, [touchUnderMap]);

  // Show one-time crisp tactical Field Note on first rival incursion
  const maybeNote = useCallback((key) => {
    const note = FIELD_NOTES[key];
    if (!note) return;
    if ((progress?.seenLessons || {})[note.key]) return;
    setFieldNote(note);
    markLessonSeen?.(note.key);
  }, [progress?.seenLessons, markLessonSeen]);

  // Process board transitions cleanly OUTSIDE React's setState updater so side
  // effects (audio, haptics, truth commits, modal timers) never double-fire.
  const applyTransition = useCallback((updater) => {
    const prev = puzzleRef.current;
    const next = updater(prev);
    if (next === prev) return;

    puzzleRef.current = next;
    setPuzzle(next);

    const prevLockedKeys = Object.keys(prev.lockedPaths);
    const nextLockedKeys = Object.keys(next.lockedPaths);
    const newlyLocked = nextLockedKeys.filter((id) => !prevLockedKeys.includes(id));

    if (newlyLocked.length > 0) {
      triggerSuccess();
      audio?.playReveal?.();
      newlyLocked.forEach((pairId) => {
        const pair = next.pairs.find((p) => p.pairId === pairId);
        if (!pair) return;

        setRevealedTruths((list) => {
          if (list.some((item) => item.pairId === pairId)) return list;
          return [
            {
              pairId,
              color: pair.color,
              labelA: pair.aLabel,
              labelB: pair.bLabel,
              revelation: pair.revelation,
              scope: pair.scope,
            },
            ...list,
          ];
        });
        setInspectedAnchor(null);

        if (pair.isStoryRelation && !lockedRecordedRef.current.has(pairId)) {
          lockedRecordedRef.current.add(pairId);
          resolveUnderMapReading?.(pair.aId, pair.bId, null, { settlesDailyStir: !asPuzzle });
          analytics.logEvent('node_revealed', {
            mode: boardMode,
            pairId,
            reclaimed: Boolean(pair.wasFoilClaimed),
          });
        }
      });
    } else if (next.lastEvent && next.lastEvent !== prev.lastEvent) {
      if (next.lastEvent.type === 'rival_claimed') {
        triggerMedium();
        audio?.playFailure?.();
      } else if (next.lastEvent.type.startsWith('tool_')) {
        triggerLight();
        audio?.playSelect?.();
      }
    } else if (next.draft?.path?.length !== prev.draft?.path?.length && next.draft) {
      triggerSelection();
    }

    // Trigger Descent Summary & Daily Stir settlement when board finishes!
    if (prev.status === 'playing' && next.status !== 'playing') {
      if (next.status === 'mastery') {
        audio?.playVictory?.();
      }
      // Settle today's Daily Stir on freeform Daily Grid completion
      if (!asPuzzle && next.status !== 'scarred') {
        const firstStory = next.pairs.find((p) => p.isStoryRelation && next.lockedPaths[p.pairId]);
        if (firstStory) {
          resolveUnderMapReading?.(firstStory.aId, firstStory.bId, null, { settlesDailyStir: !asPuzzle });
        } else if (settleUnderMapDailyStir?.({ dayKey: todayKey })) {
          setDailySettledBanner(true);
        }
      }
      if (next.status === 'complete' || next.status === 'scarred') {
        maybeNote('incursion');
      }
      if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
      summaryTimerRef.current = setTimeout(() => setSummaryVisible(true), reducedMotion ? 80 : 320);
    }
  }, [
    asPuzzle,
    audio,
    boardMode,
    maybeNote,
    reducedMotion,
    resolveUnderMapReading,
    settleUnderMapDailyStir,
    todayKey,
  ]);

  const handleStartDrag = useCallback((r, c) => {
    applyTransition((prev) => startDraftAt(prev, r, c));
  }, [applyTransition]);

  const handleDragEnter = useCallback((r, c) => {
    applyTransition((prev) => extendDraftTo(prev, r, c));
  }, [applyTransition]);

  const handleEndDrag = useCallback(() => {
    // Keep partial draft only if user tapped; on drag release without finishing, cancel cleanly so screen stays tidy
    applyTransition((prev) => (prev.draft && prev.draft.path.length > 1 ? cancelDraft(prev) : prev));
  }, [applyTransition]);

  const handleTapCell = useCallback((r, c) => {
    applyTransition((prev) => handleCellTap(prev, r, c));
  }, [applyTransition]);

  const handleToolPress = useCallback((toolId) => {
    triggerSelection();
    applyTransition((prev) => activateTool(prev, toolId));
  }, [applyTransition]);

  const handleRetryBoard = useCallback(() => {
    triggerSelection();
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    setSummaryVisible(false);
    setGenError(null);
    setInspectedAnchor(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map: initialMapRef.current,
      chapter: currentChapter,
      caseNumber: boardMode === 'daily' ? todayKey : gateCaseNumber,
      mode: boardMode,
      seedSalt: practiceSalt,
      dailyBonus: asPuzzle ? dailyBonus : 0,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [asPuzzle, boardMode, currentChapter, dailyBonus, gateCaseNumber, practiceSalt, todayKey]);

  const handleNewPracticeGrid = useCallback(() => {
    triggerSelection();
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    const nextSalt = practiceSalt + 1;
    setDeskMode('practice');
    setPracticeSalt(nextSalt);
    setSummaryVisible(false);
    setDailySettledBanner(false);
    setInspectedAnchor(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map,
      chapter: currentChapter,
      caseNumber: gateCaseNumber,
      mode: 'practice',
      seedSalt: nextSalt,
      dailyBonus: 0,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [currentChapter, gateCaseNumber, map, practiceSalt]);

  const handleContinueStory = useCallback(async () => {
    if (continuing || !asPuzzle || !gateCaseNumber) return;
    setContinuing(true);
    setGenError(null);

    // Commit any accepted rival claims to persistent campaign state NOW
    const claimedPairIds = Object.keys(puzzle.claimedByRival || {});
    claimedPairIds.forEach((pid) => {
      const pair = puzzle.pairs.find((p) => p.pairId === pid);
      if (pair?.isStoryRelation) {
        recordUnderMapRivalClaim?.(pair.aId, pair.bId, currentChapter);
      }
    });

    const { chapter, subchapter } = parseCaseNumber(gateCaseNumber);
    const nextCase = subchapter >= 3 ? null : formatCaseNumber(chapter, subchapter + 1);
    const nextPathKey = progress?.storyCampaign?.currentPathKey || 'ROOT';
    const waitStart = Date.now();
    let ensured;
    try {
      if (nextCase) {
        ensured = await game.ensureStoryContent?.(nextCase, nextPathKey, null, null, {
          underMap: map,
          requireFreshUnderMap: true,
        });
      }
    } catch (_e) {
      setContinuing(false);
      setGenError('The descent stalled before the next scene took shape. Tap to try again.');
      return;
    }
    if (ensured && ensured.ok === false) {
      setContinuing(false);
      setGenError('The descent stalled before the next scene took shape. Tap to try again.');
      return;
    }

    const hadRivalLoss = claimedPairIds.length > 0;
    const lockedCount = Object.keys(puzzle.lockedPaths || {}).length;
    if (!descentRecordedRef.current) {
      descentRecordedRef.current = true;
      recordUnderMapDescent?.({
        caseNumber: gateCaseNumber,
        hadMisstep: hadRivalLoss,
        used: lockedCount > 0 || hadRivalLoss,
      });
    }
    analytics.logEvent('descent_complete', {
      caseNumber: gateCaseNumber,
      reveals: lockedCount,
      rivalClaims: claimedPairIds.length,
      toolsUsed: puzzle.toolsUsed,
      flawless: !hadRivalLoss && lockedCount >= puzzle.pairs.length,
    });
    analytics.logEvent('generation_wait', { where: 'descent-continue', ms: Date.now() - waitStart });

    const resolvedCaseId = gateCaseId || game.activeCase?.id || getCaseByNumber(gateCaseNumber)?.id || null;
    game.completeLogicPuzzle?.({ caseId: resolvedCaseId, caseNumber: gateCaseNumber, mistakes: claimedPairIds.length });
    navigation.replace('CaseFile', nextCase ? { caseNumber: nextCase } : undefined);
  }, [
    asPuzzle,
    continuing,
    currentChapter,
    game,
    gateCaseId,
    gateCaseNumber,
    map,
    navigation,
    progress?.storyCampaign?.currentPathKey,
    puzzle.claimedByRival,
    puzzle.lockedPaths,
    puzzle.pairs,
    puzzle.toolsUsed,
    recordUnderMapDescent,
    recordUnderMapRivalClaim,
  ]);

  const lockedCount = Object.keys(puzzle.lockedPaths).length;
  const rivalCount = Object.keys(puzzle.claimedByRival).length;
  const totalPairs = puzzle.pairs.length;
  const stalled = useMemo(() => isBoardStalled(puzzle), [puzzle]);
  const canContinueNow = asPuzzle && (lockedCount > 0 || puzzle.status !== 'playing' || remainingStoryRelations === 0);

  // Fit board cleanly on 412x915 phone portrait without requiring scroll!
  const boardSize = Math.max(
    248,
    Math.min(Math.floor(width - 28), Math.floor(height * 0.435), 372),
  );

  // Rival live status badge text & tone
  const rivalBadge = useMemo(() => {
    if (puzzle.status === 'mastery') {
      return { label: 'CLEAN MASTERY', icon: 'crown-outline', color: COLORS.amberLight, bg: 'rgba(241,197,114,0.14)', border: 'rgba(241,197,114,0.45)' };
    }
    if (puzzle.rivalFrozenTurns > 0) {
      return { label: `RIVAL FROZEN (${puzzle.rivalFrozenTurns})`, icon: 'snowflake', color: COLORS.underCyan, bg: 'rgba(103,232,249,0.14)', border: 'rgba(103,232,249,0.45)' };
    }
    if (puzzle.telegraph?.contained) {
      return { label: 'RIVAL CONTAINED', icon: 'shield-check-outline', color: COLORS.amberLight, bg: 'rgba(241,197,114,0.14)', border: 'rgba(241,197,114,0.42)' };
    }
    const dist = puzzle.telegraph?.distanceToAnchor;
    if (dist != null && dist <= puzzle.surgeSteps) {
      return { label: 'ANCHOR AT RISK', icon: 'alert-outline', color: '#FF5A79', bg: 'rgba(255,77,109,0.18)', border: 'rgba(255,77,109,0.55)' };
    }
    return {
      label: `SURGE IN ${dist || puzzle.surgeSteps}`,
      icon: 'flare',
      color: '#FF7A93',
      bg: 'rgba(255,77,109,0.12)',
      border: 'rgba(255,77,109,0.34)',
    };
  }, [puzzle.rivalFrozenTurns, puzzle.status, puzzle.surgeSteps, puzzle.telegraph]);

  const latestTruth = revealedTruths[0] || null;
  const activeToolMeta = puzzle.activeTool ? TOOL_META[puzzle.activeTool] : null;

  return (
    <ScreenSurface variant="default" glow="violet" frameless contentStyle={styles.surface}>
      {/* Compact Nocturnal Header */}
      <View style={styles.header}>
        <Image
          source={COMIC_SCREENS.undermap_header}
          style={[StyleSheet.absoluteFill, { opacity: 0.24 }]}
          contentFit="cover"
          pointerEvents="none"
        />
        <LinearGradient
          colors={['rgba(10,8,20,0.58)', 'rgba(10,8,20,0.92)', 'rgba(8,8,16,0.98)']}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <View style={styles.headTopRow}>
          <View style={styles.titleCluster}>
            <Text style={styles.umTitle} numberOfLines={1}>The Under-Map</Text>
            <View style={styles.modeChip}>
              <Text style={styles.modeChipText}>
                {asPuzzle ? `${(gateCaseNumber || '001A').slice(0, 3)}·${beatLetter}` : puzzle.actLabel}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={handleRetryBoard}
              style={({ pressed }) => [styles.iconPillBtn, pressed && { opacity: 0.72 }]}
              accessibilityRole="button"
              accessibilityLabel="Retry board"
            >
              <MaterialCommunityIcons name="refresh" size={16} color={COLORS.textSecondary} />
              <Text style={styles.iconPillText}>RETRY</Text>
            </Pressable>
            {!asPuzzle ? (
              <Pressable
                onPress={handleNewPracticeGrid}
                style={({ pressed }) => [styles.iconPillBtn, styles.iconPillBtnAccent, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel="New practice grid"
              >
                <MaterialCommunityIcons name="shuffle-variant" size={15} color={COLORS.underCyan} />
                <Text style={[styles.iconPillText, { color: COLORS.underCyan }]}>NEW</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Live Pairs Progress + Into-the-Breach Rival Status */}
        <View style={styles.statusRow}>
          <View style={styles.pairsStrip}>
            {puzzle.pairs.map((p) => {
              const locked = Boolean(puzzle.lockedPaths[p.pairId]);
              const claimed = Boolean(puzzle.claimedByRival[p.pairId]);
              return (
                <View
                  key={p.pairId}
                  style={[
                    styles.pairChip,
                    {
                      borderColor: claimed ? '#FF4D6D' : locked ? p.color : `${p.color}66`,
                      backgroundColor: claimed ? 'rgba(255,77,109,0.2)' : locked ? `${p.color}28` : 'rgba(18,20,34,0.8)',
                    },
                  ]}
                >
                  <Text style={[styles.pairChipText, { color: claimed ? '#FF6B85' : p.color }]}>
                    {p.glyph}
                  </Text>
                  {locked ? (
                    <MaterialCommunityIcons name="check" size={11} color={p.color} />
                  ) : claimed ? (
                    <MaterialCommunityIcons name="close" size={11} color="#FF6B85" />
                  ) : null}
                </View>
              );
            })}
            <Text style={styles.pairCountText}>
              {lockedCount}/{totalPairs}
            </Text>
          </View>

          <View style={[styles.rivalPill, { backgroundColor: rivalBadge.bg, borderColor: rivalBadge.border }]}>
            <MaterialCommunityIcons name={rivalBadge.icon} size={13} color={rivalBadge.color} />
            <Text style={[styles.rivalPillText, { color: rivalBadge.color }]} numberOfLines={1}>
              {rivalBadge.label}
            </Text>
          </View>
        </View>
      </View>

      {/* Center Stage: Illuminated Noir Blueprint Grid */}
      <View style={styles.stageWrap}>
        <UnderMapBoard
          puzzle={puzzle}
          boardSize={boardSize}
          colorBlindMode={colorBlindMode}
          reducedMotion={reducedMotion}
          onStartDrag={handleStartDrag}
          onDragEnter={handleDragEnter}
          onEndDrag={handleEndDrag}
          onCellTap={handleTapCell}
          onInspectAnchor={setInspectedAnchor}
        />
      </View>

      {/* Bottom Dock: 4 Tactical Clue Tools + Non-Blocking Truth Strip + Actions */}
      <View style={styles.footer}>
        {/* 4 Clue Tools Row */}
        <View style={styles.toolTray}>
          {TOOL_IDS.map((tid) => {
            const meta = TOOL_META[tid];
            const charges = puzzle.tools[tid] || 0;
            const armed = puzzle.activeTool === tid;
            const disabled = charges <= 0 || puzzle.status !== 'playing';
            return (
              <Pressable
                key={tid}
                testID={`tool-btn-${tid}`}
                onPress={() => handleToolPress(tid)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={`${meta.label} tool, ${charges} charges remaining. ${meta.shortDesc}`}
                accessibilityState={{ disabled, selected: armed }}
                style={({ pressed }) => [
                  styles.toolBtn,
                  armed && { borderColor: meta.color, backgroundColor: `${meta.color}22` },
                  disabled && styles.toolBtnDisabled,
                  pressed && !disabled && { opacity: 0.8 },
                ]}
              >
                <View style={styles.toolTop}>
                  <MaterialCommunityIcons
                    name={meta.icon}
                    size={16}
                    color={disabled ? COLORS.textMuted : armed ? '#FFFBF5' : meta.color}
                  />
                  <View style={[styles.chargeBadge, { backgroundColor: disabled ? 'rgba(148,163,184,0.16)' : `${meta.color}2A` }]}>
                    <Text style={[styles.chargeText, { color: disabled ? COLORS.textMuted : meta.color }]}>
                      {charges}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.toolLabel, armed && { color: '#FFFBF5' }, disabled && { color: COLORS.textMuted }]}>
                  {meta.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Non-Blocking Live Truth & Clue Strip */}
        {activeToolMeta ? (
          <View style={[styles.feedStrip, { borderColor: `${activeToolMeta.color}66` }]}>
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name={activeToolMeta.icon} size={14} color={activeToolMeta.color} />
              <Text style={[styles.feedKicker, { color: activeToolMeta.color }]}>
                {activeToolMeta.label} ARMED · TAP HIGHLIGHTED TILE
              </Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>{activeToolMeta.shortDesc}</Text>
          </View>
        ) : stalled ? (
          <Pressable
            onPress={handleRetryBoard}
            style={[styles.feedStrip, { borderColor: 'rgba(255,77,109,0.55)', backgroundColor: 'rgba(42,14,22,0.72)' }]}
            accessibilityRole="button"
            accessibilityLabel="Corridor sealed. Tap to retry board"
          >
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name="alert-circle-outline" size={14} color="#FF6B85" />
              <Text style={[styles.feedKicker, { color: '#FF6B85' }]}>CORRIDOR SEALED · TAP TO RETRY</Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>
              Your routes trapped the remaining landmark. Retry cleanly to keep your streak.
            </Text>
          </Pressable>
        ) : inspectedAnchor ? (
          <View style={[styles.feedStrip, { borderColor: `${inspectedAnchor.pair.color}55` }]}>
            <View style={styles.feedHead}>
              <View style={[styles.kdot, { backgroundColor: inspectedAnchor.pair.color }]} />
              <Text style={[styles.feedKicker, { color: inspectedAnchor.pair.color }]} numberOfLines={1}>
                PAIR {inspectedAnchor.pair.glyph} · {inspectedAnchor.end === 'a' ? inspectedAnchor.pair.aLabel : inspectedAnchor.pair.bLabel}
              </Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>
              {(inspectedAnchor.end === 'a' ? inspectedAnchor.pair.aDetail : inspectedAnchor.pair.bDetail)
                || `Drag to connect ${inspectedAnchor.pair.aLabel} with ${inspectedAnchor.pair.bLabel}.`}
            </Text>
          </View>
        ) : latestTruth ? (
          <Pressable
            onPress={() => setExpandedTruth(latestTruth)}
            style={[styles.feedStrip, { borderColor: `${latestTruth.color}55` }]}
            accessibilityRole="button"
            accessibilityLabel="Read surfaced truth in full"
          >
            <View style={styles.feedHead}>
              <Text style={[styles.feedKicker, { color: COLORS.underCyan }]}>
                ✦ TRUTH {revealedTruths.length}/{totalPairs} SURFACED
              </Text>
              <Text style={styles.feedExpandHint}>TAP TO READ ›</Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>{latestTruth.revelation}</Text>
          </Pressable>
        ) : (
          <View style={styles.feedStrip}>
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name="gesture-swipe" size={14} color={COLORS.underViolet} />
              <Text style={[styles.feedKicker, { color: COLORS.underViolet }]}>
                DRAG OR TAP STREETS TO LINK MATCHING PAIRS
              </Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>
              Locked lines wall off crimson arrows. Tap Clue Tools above to bridge, clear, freeze, or purge.
            </Text>
          </View>
        )}

        {/* Bottom Action Row */}
        {genError ? <Text style={styles.genError}>{genError}</Text> : null}

        <View style={styles.bottomActions}>
          {puzzle.status !== 'playing' ? (
            <Pressable
              onPress={() => setSummaryVisible(true)}
              style={styles.summaryPillBtn}
              accessibilityRole="button"
              accessibilityLabel="View descent summary"
            >
              <MaterialCommunityIcons name="card-text-outline" size={16} color="#120E1E" />
              <Text style={styles.summaryPillText}>View Descent Summary</Text>
            </Pressable>
          ) : null}

          <View style={styles.bottomLinkRow}>
            <Pressable
              onPress={() => navigation.goBack()}
              style={styles.backLink}
              accessibilityRole="button"
              accessibilityLabel={asPuzzle ? 'Re-read the scene' : 'Close Under-Map'}
            >
              <Text style={styles.backLinkText}>
                {asPuzzle ? '‹ Re-read the scene' : `‹ Back to Desk · ${Math.round(depth.ratio * 100)}% mapped`}
              </Text>
            </Pressable>

            {puzzle.status === 'playing' && canContinueNow ? (
              <Pressable
                onPress={handleContinueStory}
                disabled={continuing}
                style={[styles.earlyContinueLink, continuing && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel="Continue Story"
              >
                <Text style={styles.earlyContinueText}>
                  {continuing ? 'Opening…' : 'Continue early ›'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      {/* Expanded Single-Truth Reader Modal */}
      <Modal
        visible={Boolean(expandedTruth)}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setExpandedTruth(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setExpandedTruth(null)}>
          {expandedTruth ? (
            <View style={styles.modalCard} onStartShouldSetResponder={() => true}>
              <Text style={styles.modalKicker}>✦ TRUTH SURFACED</Text>
              <Text style={styles.modalTitle}>{expandedTruth.revelation}</Text>
              <View style={styles.modalPairRow}>
                <View style={[styles.modalFragPill, { borderColor: `${expandedTruth.color}55` }]}>
                  <View style={[styles.kdot, { backgroundColor: expandedTruth.color }]} />
                  <Text style={styles.modalFragText}>{expandedTruth.labelA}</Text>
                </View>
                <View style={[styles.modalFragPill, { borderColor: `${expandedTruth.color}55` }]}>
                  <View style={[styles.kdot, { backgroundColor: expandedTruth.color }]} />
                  <Text style={styles.modalFragText}>{expandedTruth.labelB}</Text>
                </View>
              </View>
              <Pressable
                onPress={() => setExpandedTruth(null)}
                style={styles.modalGhostBtn}
                accessibilityRole="button"
                accessibilityLabel="Back to board"
              >
                <Text style={styles.modalGhostBtnText}>Back to Board</Text>
              </Pressable>
            </View>
          ) : null}
        </Pressable>
      </Modal>

      {/* End-of-Board Descent Complete Summary Modal */}
      <Modal
        visible={summaryVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setSummaryVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.summaryHead}>
              <View
                style={[
                  styles.rankBadge,
                  puzzle.status === 'mastery'
                    ? styles.rankBadgeMastery
                    : puzzle.status === 'scarred'
                      ? styles.rankBadgeScarred
                      : styles.rankBadgeComplete,
                ]}
              >
                <MaterialCommunityIcons
                  name={puzzle.status === 'mastery' ? 'crown-outline' : puzzle.status === 'scarred' ? 'alert-outline' : 'map-check-outline'}
                  size={16}
                  color={puzzle.status === 'mastery' ? COLORS.amberLight : puzzle.status === 'scarred' ? '#FF6B85' : COLORS.underCyan}
                />
                <Text
                  style={[
                    styles.rankBadgeText,
                    {
                      color: puzzle.status === 'mastery'
                        ? COLORS.amberLight
                        : puzzle.status === 'scarred'
                          ? '#FF6B85'
                          : COLORS.underCyan,
                    },
                  ]}
                >
                  {puzzle.status === 'mastery'
                    ? 'CLEAN MASTERY'
                    : puzzle.status === 'scarred'
                      ? 'RIVAL INCURSION'
                      : 'TRUTHS SURFACED'}
                </Text>
              </View>
              <Pressable
                onPress={() => setSummaryVisible(false)}
                style={styles.inspectBoardBtn}
                accessibilityRole="button"
                accessibilityLabel="Inspect finished board"
              >
                <Text style={styles.inspectBoardText}>VIEW GRID</Text>
              </Pressable>
            </View>

            <Text style={styles.summaryTitle}>
              {puzzle.status === 'mastery'
                ? 'Every thread in this district held.'
                : rivalCount > 0 && lockedCount > 0
                  ? `${lockedCount} truth${lockedCount === 1 ? '' : 's'} secured. The Other Reader claimed ${rivalCount}.`
                  : 'The Other Reader reached the landmarks first.'}
            </Text>

            {dailySettledBanner ? (
              <View style={styles.dailyBonusPill}>
                <MaterialCommunityIcons name="calendar-star" size={14} color={COLORS.amberLight} />
                <Text style={styles.dailyBonusText}>DAILY DRIFT SETTLED · +1 BONUS TOOL BANKED</Text>
              </View>
            ) : null}

            <ScrollView style={styles.truthListScroll} showsVerticalScrollIndicator={false}>
              {puzzle.pairs.map((pair) => {
                const locked = Boolean(puzzle.lockedPaths[pair.pairId]);
                const claimed = Boolean(puzzle.claimedByRival[pair.pairId]);
                return (
                  <View
                    key={pair.pairId}
                    style={[
                      styles.summaryTruthRow,
                      claimed && styles.summaryTruthRowScarred,
                    ]}
                  >
                    <View style={styles.summaryTruthTop}>
                      <View style={[styles.kdot, { backgroundColor: claimed ? '#FF4D6D' : pair.color }]} />
                      <Text style={[styles.summaryTruthPair, { color: claimed ? '#FF6B85' : pair.color }]} numberOfLines={1}>
                        {pair.aLabel} ↔ {pair.bLabel}
                      </Text>
                      <Text style={[styles.summaryTruthTag, { color: claimed ? '#FF6B85' : COLORS.underCyan }]}>
                        {locked ? 'MAPPED' : claimed ? 'RIVAL CLAIMED' : 'OPEN'}
                      </Text>
                    </View>
                    <Text style={styles.summaryTruthBody}>
                      {claimed
                        ? 'Accepting this board lets The Other Reader gain ground in Marden. Retry cleanly to reclaim it.'
                        : pair.revelation}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>

            {genError ? <Text style={styles.genError}>{genError}</Text> : null}

            <View style={styles.summaryBtnStack}>
              {asPuzzle ? (
                <>
                  <Pressable
                    onPress={handleContinueStory}
                    disabled={continuing}
                    style={[styles.modalPrimaryBtn, continuing && { opacity: 0.6 }]}
                    accessibilityRole="button"
                    accessibilityLabel={rivalCount > 0 ? 'Accept and continue story' : 'Continue Story'}
                  >
                    <Text style={styles.modalPrimaryBtnText}>
                      {continuing
                        ? 'Opening next scene…'
                        : rivalCount > 0
                          ? 'Accept Scars & Continue →'
                          : 'Continue Story →'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={handleRetryBoard}
                    disabled={continuing}
                    style={styles.modalGhostBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Retry for Clean Mastery"
                  >
                    <Text style={styles.modalGhostBtnText}>
                      {puzzle.status === 'mastery' ? 'Replay Grid' : 'Retry for Clean Mastery'}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable
                    onPress={handleNewPracticeGrid}
                    style={styles.modalPrimaryBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Play another grid"
                  >
                    <Text style={styles.modalPrimaryBtnText}>New Practice Grid →</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setSummaryVisible(false);
                      navigation.goBack();
                    }}
                    style={styles.modalGhostBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Return to Desk"
                  >
                    <Text style={styles.modalGhostBtnText}>Return to Desk</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        </View>
      </Modal>

      <DescentHold active={continuing} reducedMotion={reducedMotion} />
      <FieldNoteCard
        note={fieldNote}
        visible={Boolean(fieldNote)}
        onDismiss={() => setFieldNote(null)}
        reducedMotion={reducedMotion}
      />
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: { paddingHorizontal: 0, paddingVertical: 0 },
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(167,139,250,0.16)',
    overflow: 'hidden',
    gap: 8,
  },
  headTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleCluster: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 3,
    flexShrink: 1,
  },
  umTitle: {
    overflow: 'visible',
    fontFamily: FONTS.secondaryBold,
    fontSize: 21,
    lineHeight: 24,
    color: '#F3EEFF',
    textShadowColor: COLORS.underGlow,
    textShadowRadius: 16,
    textShadowOffset: { width: 0, height: 0 },
  },
  modeChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(103,232,249,0.34)',
    backgroundColor: 'rgba(103,232,249,0.1)',
  },
  modeChipText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.2,
    color: COLORS.underCyan,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.2)',
    backgroundColor: 'rgba(16,18,32,0.86)',
  },
  iconPillBtnAccent: {
    borderColor: 'rgba(103,232,249,0.34)',
    backgroundColor: 'rgba(103,232,249,0.08)',
  },
  iconPillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: COLORS.textSecondary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pairsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pairChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  pairChipText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
  },
  pairCountText: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    color: COLORS.textMuted,
    marginLeft: 2,
  },
  rivalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  rivalPillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1,
  },
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  footer: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 8,
  },
  toolTray: {
    flexDirection: 'row',
    gap: 8,
  },
  toolBtn: {
    flex: 1,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.22)',
    backgroundColor: '#121322',
    paddingHorizontal: 8,
    paddingVertical: 8,
    minHeight: 54,
    justifyContent: 'space-between',
    gap: 4,
  },
  toolBtnDisabled: {
    opacity: 0.42,
    borderColor: 'rgba(148,163,184,0.14)',
  },
  toolTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chargeBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  chargeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
  },
  toolLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1,
    color: COLORS.textPrimary,
  },
  feedStrip: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.24)',
    backgroundColor: 'rgba(15,16,30,0.9)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  feedHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  feedKicker: {
    flex: 1,
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.3,
  },
  feedExpandHint: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1,
    color: COLORS.amberLight,
  },
  feedBody: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    lineHeight: 17.5,
    color: COLORS.textSecondary,
  },
  kdot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  bottomActions: {
    gap: 4,
    alignItems: 'center',
  },
  summaryPillBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: COLORS.underViolet,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: COLORS.underViolet,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  summaryPillText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 14,
    color: '#120E1E',
    letterSpacing: 0.5,
  },
  backLink: {
    minHeight: 36,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backLinkText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.textMuted,
  },
  bottomLinkRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  earlyContinueLink: {
    minHeight: 36,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  earlyContinueText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.underCyan,
  },
  genError: {
    fontFamily: FONTS.mono,
    fontSize: 11.5,
    color: '#FF6B85',
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,5,14,0.84)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '84%',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.42)',
    backgroundColor: '#131122',
    padding: 20,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  modalKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.2,
    color: COLORS.underCyan,
  },
  modalTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 19,
    lineHeight: 26,
    color: '#F6F2FF',
  },
  modalPairRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  modalFragPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  modalFragText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  summaryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rankBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  rankBadgeMastery: {
    borderColor: 'rgba(241,197,114,0.55)',
    backgroundColor: 'rgba(241,197,114,0.14)',
  },
  rankBadgeComplete: {
    borderColor: 'rgba(103,232,249,0.48)',
    backgroundColor: 'rgba(103,232,249,0.12)',
  },
  rankBadgeScarred: {
    borderColor: 'rgba(255,77,109,0.55)',
    backgroundColor: 'rgba(255,77,109,0.14)',
  },
  rankBadgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.5,
  },
  inspectBoardBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.22)',
  },
  inspectBoardText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: COLORS.textSecondary,
  },
  summaryTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 20,
    lineHeight: 26,
    color: '#F5F0FF',
  },
  dailyBonusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.4)',
    backgroundColor: 'rgba(241,197,114,0.12)',
  },
  dailyBonusText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1,
    color: COLORS.amberLight,
  },
  truthListScroll: {
    maxHeight: 230,
  },
  summaryTruthRow: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.24)',
    backgroundColor: 'rgba(20,18,36,0.72)',
    padding: 12,
    marginBottom: 8,
    gap: 5,
  },
  summaryTruthRowScarred: {
    borderColor: 'rgba(255,77,109,0.38)',
    backgroundColor: 'rgba(42,14,24,0.55)',
  },
  summaryTruthTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryTruthPair: {
    flex: 1,
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
  },
  summaryTruthTag: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1,
  },
  summaryTruthBody: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  summaryBtnStack: {
    gap: 8,
    marginTop: 2,
  },
  modalPrimaryBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: COLORS.underViolet,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  modalPrimaryBtnText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 14.5,
    color: '#120E1E',
  },
  modalGhostBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.26)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  modalGhostBtnText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13.5,
    color: COLORS.textPrimary,
  },
  holdOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 90,
    backgroundColor: 'rgba(6,5,14,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  holdCard: {
    alignItems: 'center',
    gap: 10,
    maxWidth: 300,
  },
  holdKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 2.6,
    color: COLORS.underCyan,
  },
  holdLine: {
    fontFamily: FONTS.secondaryItalic || FONTS.primary,
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
});
