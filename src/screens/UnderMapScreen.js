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
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  CELL,
  TOOL_IDS,
  TOOL_META,
  activateTool,
  buildUnderMapPuzzle,
  cancelDraft,
  cellKey,
  extendDraftTo,
  getBankedToolForDailyBonus,
  handleCellTap,
  isBoardStalled,
  restorePuzzleState,
  serializePuzzleState,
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

const PRIMER_ROWS = [
  {
    id: 'trace',
    icon: 'vector-polyline',
    color: COLORS.underCyan,
    title: 'Trace Lines',
    body: 'Drag or tap matching A → A landmarks without crossing.',
  },
  {
    id: 'threat',
    icon: 'flare',
    color: '#FF5A79',
    title: 'Crimson Threat',
    body: 'Red arrows advance 2 tiles after every locked line. Wall them off to trap the breach.',
  },
  {
    id: 'tools',
    icon: 'toolbox-outline',
    color: COLORS.amberLight,
    title: 'Clue Tools',
    body: 'Pinned story clues charge Bridge, Clear, Freeze, Purge.',
  },
];

function readLocalBoardSync(key) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(key);
      if (raw) return restorePuzzleState(raw);
    }
  } catch (_e) {
    // ignore storage errors
  }
  return null;
}

async function readSavedBoardAsync(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) return restorePuzzleState(raw);
  } catch (_e) {
    // ignore storage errors
  }
  return readLocalBoardSync(key);
}

function writeSavedBoard(key, puzzle) {
  try {
    const payload = serializePuzzleState(puzzle);
    if (!payload) return;
    const raw = JSON.stringify(payload);
    AsyncStorage.setItem(key, raw).catch(() => {});
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      globalThis.localStorage.setItem(key, raw);
    }
  } catch (_e) {
    // ignore storage errors
  }
}

function removeSavedBoard(key) {
  try {
    AsyncStorage.removeItem(key).catch(() => {});
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      globalThis.localStorage.removeItem(key);
    }
  } catch (_e) {
    // ignore storage errors
  }
}

function deriveRevealedTruths(puz) {
  if (!puz || !Array.isArray(puz.pairs) || !puz.lockedPaths) return [];
  const list = [];
  puz.pairs.forEach((pair) => {
    if (puz.lockedPaths[pair.pairId]) {
      list.unshift({
        pairId: pair.pairId,
        color: pair.color,
        labelA: pair.aLabel,
        labelB: pair.bLabel,
        revelation: pair.revelation,
        scope: pair.scope,
      });
    }
  });
  return list;
}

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
  const [practiceDifficulty, setPracticeDifficulty] = useState('standard');
  const [practiceSalt, setPracticeSalt] = useState(0);
  const boardMode = asPuzzle ? 'story' : deskMode;
  const activeBoardStorageKey = `undermap_active_${boardMode}_${gateCaseNumber}`;

  // Snapshot initial puzzle seed inputs so Retry Board cleanly resets the exact
  // same layout even after Circuit 1 already recorded its story truth!
  const initialMapRef = useRef(map);
  const initialRestoredRef = useRef(null);
  const [puzzle, setPuzzle] = useState(() => {
    const syncSaved = readLocalBoardSync(`undermap_active_${asPuzzle ? 'story' : (hasUnresolvedDailyStir ? 'daily' : 'practice')}_${gateCaseNumber}`);
    if (syncSaved) {
      initialRestoredRef.current = syncSaved;
      return syncSaved;
    }
    return buildUnderMapPuzzle({
      map: initialMapRef.current,
      chapter: currentChapter,
      caseNumber: boardMode === 'daily' ? todayKey : gateCaseNumber,
      mode: boardMode,
      difficulty: practiceDifficulty,
      seedSalt: 0,
      dailyBonus: asPuzzle ? dailyBonus : 0,
    });
  });

  const [inspectedAnchor, setInspectedAnchor] = useState(null);
  const [revealedTruths, setRevealedTruths] = useState(() => (
    initialRestoredRef.current ? deriveRevealedTruths(initialRestoredRef.current) : []
  ));
  const [expandedTruth, setExpandedTruth] = useState(null);
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [dailySettledBanner, setDailySettledBanner] = useState(false);
  const [bankedToolLabel, setBankedToolLabel] = useState(null);
  const [continuing, setContinuing] = useState(false);
  const [genError, setGenError] = useState(null);
  const [fieldNote, setFieldNote] = useState(null);
  const [primerDismissed, setPrimerDismissed] = useState(false);
  const [legendVisible, setLegendVisible] = useState(false);
  const [retryArmed, setRetryArmed] = useState(false);
  const [feedNotice, setFeedNotice] = useState(null);
  const [finishBanner, setFinishBanner] = useState(null);

  const showPrimer = !primerDismissed && !(progress?.seenLessons || {}).underMapBriefing;

  const lockedRecordedRef = useRef(new Set(
    initialRestoredRef.current ? Object.keys(initialRestoredRef.current.lockedPaths || {}) : [],
  ));
  const descentRecordedRef = useRef(false);
  const userActedRef = useRef(false);
  const storageKeyRef = useRef(activeBoardStorageKey);
  storageKeyRef.current = activeBoardStorageKey;
  const puzzleRef = useRef(puzzle);
  puzzleRef.current = puzzle;
  const summaryTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const feedTimerRef = useRef(null);

  useEffect(() => () => {
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
  }, []);

  // Reset residual window scroll on web mount so Under-Map sits flush in viewport
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  }, []);

  // Mark Under-Map visit on mount
  useEffect(() => {
    touchUnderMap?.();
  }, [touchUnderMap]);

  // Hydrate any persisted active mid-board state from AsyncStorage on mount
  useEffect(() => {
    if (initialRestoredRef.current) {
      if (initialRestoredRef.current.difficulty === 'hard' && !asPuzzle) {
        setPracticeDifficulty('hard');
      }
      return undefined;
    }
    let cancelled = false;
    const keyAtMount = activeBoardStorageKey;
    readSavedBoardAsync(keyAtMount).then((restored) => {
      if (cancelled || userActedRef.current || !restored) return;
      puzzleRef.current = restored;
      setPuzzle(restored);
      setRevealedTruths(deriveRevealedTruths(restored));
      Object.keys(restored.lockedPaths || {}).forEach((pid) => lockedRecordedRef.current.add(pid));
      if (restored.difficulty === 'hard' && !asPuzzle) {
        setPracticeDifficulty('hard');
      }
    });
    return () => {
      cancelled = true;
    };
    // Only hydrate on initial mount / storage key identity change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBoardStorageKey]);

  const flashFeedNotice = useCallback((notice, durationMs = 3200) => {
    setFeedNotice(notice);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
    if (durationMs > 0) {
      feedTimerRef.current = setTimeout(() => {
        setFeedNotice((cur) => (cur === notice ? null : cur));
      }, durationMs);
    }
  }, []);

  const handleDismissPrimer = useCallback(() => {
    triggerSelection();
    setPrimerDismissed(true);
    markLessonSeen?.('underMapBriefing');
  }, [markLessonSeen]);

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
    if (next === prev) return false;

    userActedRef.current = true;
    puzzleRef.current = next;
    setPuzzle(next);
    writeSavedBoard(storageKeyRef.current, next);

    // Disarm 2-tap retry confirmation whenever the player makes a move
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setRetryArmed(false);

    const prevLockedKeys = Object.keys(prev.lockedPaths);
    const nextLockedKeys = Object.keys(next.lockedPaths);
    const newlyLocked = nextLockedKeys.filter((id) => !prevLockedKeys.includes(id));

    if (newlyLocked.length > 0) {
      triggerSuccess();
      audio?.playReveal?.();
      setFeedNotice(null);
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
              relayAwarded: next.lastEvent?.relayAwarded || null,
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
      const ev = next.lastEvent;
      if (ev.type === 'rival_claimed') {
        triggerMedium();
        audio?.playFailure?.();
        flashFeedNotice({
          kicker: 'RIVAL INCURSION',
          body: ev.message,
          color: '#FF6B85',
          icon: 'alert-outline',
        }, 3600);
      } else if (ev.type.startsWith('tool_')) {
        triggerLight();
        audio?.playSelect?.();
        if (ev.type !== 'tool_armed' && ev.message) {
          const toolKey = ev.type.replace('tool_', '');
          const meta = TOOL_META[toolKey];
          flashFeedNotice({
            kicker: meta ? `${meta.label} TRIGGERED` : 'CLUE TOOL',
            body: ev.message,
            color: meta?.color || COLORS.amberLight,
            icon: meta?.icon || 'toolbox-outline',
          }, 3200);
        }
      }
    } else if (next.draft?.path?.length !== prev.draft?.path?.length && next.draft) {
      triggerSelection();
    }

    // Trigger 650ms Celebration / Impact Beat before Descent Summary opens!
    if (prev.status === 'playing' && next.status !== 'playing') {
      const nextRivalCount = Object.keys(next.claimedByRival || {}).length;
      if (next.status === 'mastery') {
        audio?.playVictory?.();
        setFinishBanner({
          tone: 'mastery',
          text: '✦ CLEAN MASTERY · EVERY THREAD HELD!',
        });
      } else if (nextRivalCount > 0) {
        setFinishBanner({
          tone: 'danger',
          text: '⚠ RIVAL CLAIMED A LANDMARK',
        });
      } else {
        setFinishBanner({
          tone: 'complete',
          text: '✦ DISTRICT MAPPED · TRUTHS SURFACED!',
        });
      }

      // Settle today's Daily Stir on freeform Daily Grid completion
      if (!asPuzzle && next.status !== 'scarred') {
        const expectedBanked = next.bankedToolLabel || getBankedToolForDailyBonus(dailyBonus).label;
        const firstStory = next.pairs.find((p) => p.isStoryRelation && next.lockedPaths[p.pairId]);
        if (firstStory) {
          resolveUnderMapReading?.(firstStory.aId, firstStory.bId, null, { settlesDailyStir: !asPuzzle });
          if (hasUnresolvedDailyStir) {
            setDailySettledBanner(true);
            setBankedToolLabel(expectedBanked);
          }
        } else if (settleUnderMapDailyStir?.({ dayKey: todayKey })) {
          setDailySettledBanner(true);
          setBankedToolLabel(expectedBanked);
        }
      }
      if (next.status === 'complete' || next.status === 'scarred') {
        maybeNote('incursion');
      }
      if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
      summaryTimerRef.current = setTimeout(
        () => setSummaryVisible(true),
        reducedMotion ? 120 : 650,
      );
    }
    return true;
  }, [
    asPuzzle,
    audio,
    boardMode,
    dailyBonus,
    flashFeedNotice,
    hasUnresolvedDailyStir,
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
    const prev = puzzleRef.current;
    const isRelayCell = prev.cells?.[r]?.[c] === CELL.RELAY;
    const hadDraft = Boolean(prev.draft);
    const hadActiveTool = Boolean(prev.activeTool);
    const changed = applyTransition((cur) => handleCellTap(cur, r, c));

    if (!changed && !hadActiveTool && prev.status === 'playing') {
      if (isRelayCell) {
        triggerSelection();
        const k = cellKey(r, c);
        const alreadyClaimed = Boolean(prev.claimedRelays?.[k]);
        flashFeedNotice({
          kicker: alreadyClaimed ? 'SIGNAL RELAY · DISCHARGED' : 'SIGNAL RELAY · +1 CLUE TOOL',
          body: alreadyClaimed
            ? '⚡ SIGNAL RELAY · Already recharged +1 Clue Tool on this board.'
            : '⚡ SIGNAL RELAY · Route any line through this tile to recharge +1 Clue Tool.',
          color: alreadyClaimed ? COLORS.amberLight : COLORS.underCyan,
          icon: 'lightning-bolt',
        }, 3600);
      } else if (hadDraft) {
        triggerLight();
        flashFeedNotice({
          kicker: 'TAP-ROUTING HINT',
          body: 'Tap an adjacent street or drag from the glowing tip.',
          color: COLORS.underViolet,
          icon: 'gesture-tap',
        }, 2800);
      }
    }
  }, [applyTransition, flashFeedNotice]);

  const handleToolPress = useCallback((toolId) => {
    triggerSelection();
    setInspectedAnchor(null);
    applyTransition((prev) => activateTool(prev, toolId));
  }, [applyTransition]);

  const handleInspectAnchor = useCallback((anchorInfo) => {
    if (feedTimerRef.current) {
      clearTimeout(feedTimerRef.current);
      feedTimerRef.current = null;
    }
    setFeedNotice(null);
    setInspectedAnchor(anchorInfo);
  }, []);

  const executeRetryBoard = useCallback(() => {
    triggerSelection();
    userActedRef.current = true;
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
    removeSavedBoard(storageKeyRef.current);
    setRetryArmed(false);
    setSummaryVisible(false);
    setFinishBanner(null);
    setFeedNotice(null);
    setGenError(null);
    setInspectedAnchor(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map: initialMapRef.current,
      chapter: currentChapter,
      caseNumber: boardMode === 'daily' ? todayKey : gateCaseNumber,
      mode: boardMode,
      difficulty: boardMode === 'practice' ? practiceDifficulty : 'standard',
      seedSalt: practiceSalt,
      dailyBonus: asPuzzle ? dailyBonus : 0,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [asPuzzle, boardMode, currentChapter, dailyBonus, gateCaseNumber, practiceDifficulty, practiceSalt, todayKey]);

  const handleHeaderRetryPress = useCallback(() => {
    const currentLockedCount = Object.keys(puzzleRef.current.lockedPaths || {}).length;
    const needsConfirm = currentLockedCount >= 1 && puzzleRef.current.status === 'playing';
    if (needsConfirm && !retryArmed) {
      triggerSelection();
      setRetryArmed(true);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => setRetryArmed(false), 3000);
      return;
    }
    executeRetryBoard();
  }, [executeRetryBoard, retryArmed]);

  const handleNewPracticeGrid = useCallback(() => {
    triggerSelection();
    userActedRef.current = true;
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
    removeSavedBoard(storageKeyRef.current);
    removeSavedBoard(`undermap_active_practice_${gateCaseNumber}`);
    const nextSalt = practiceSalt + 1;
    setDeskMode('practice');
    setPracticeSalt(nextSalt);
    setRetryArmed(false);
    setSummaryVisible(false);
    setFinishBanner(null);
    setFeedNotice(null);
    setDailySettledBanner(false);
    setBankedToolLabel(null);
    setInspectedAnchor(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map,
      chapter: currentChapter,
      caseNumber: gateCaseNumber,
      mode: 'practice',
      difficulty: practiceDifficulty,
      seedSalt: nextSalt,
      dailyBonus: 0,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [currentChapter, gateCaseNumber, map, practiceDifficulty, practiceSalt]);

  const handleSelectDifficulty = useCallback((nextDiff) => {
    if (asPuzzle || (nextDiff === practiceDifficulty && deskMode === 'practice')) return;
    triggerSelection();
    userActedRef.current = true;
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
    removeSavedBoard(storageKeyRef.current);
    removeSavedBoard(`undermap_active_practice_${gateCaseNumber}`);
    setDeskMode('practice');
    setPracticeDifficulty(nextDiff);
    setRetryArmed(false);
    setSummaryVisible(false);
    setFinishBanner(null);
    setFeedNotice(null);
    setDailySettledBanner(false);
    setBankedToolLabel(null);
    setInspectedAnchor(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map,
      chapter: currentChapter,
      caseNumber: gateCaseNumber,
      mode: 'practice',
      difficulty: nextDiff,
      seedSalt: practiceSalt,
      dailyBonus: 0,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [asPuzzle, currentChapter, deskMode, gateCaseNumber, map, practiceDifficulty, practiceSalt]);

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

    removeSavedBoard(storageKeyRef.current);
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

  // Size board cleanly within 100% viewport height with room for left/right coordinate rails & footer
  const boardSize = Math.max(
    228,
    Math.min(
      Math.floor(width - 44),
      Math.floor(height - 340),
      Math.floor(height * 0.43),
      364,
    ),
  );

  // Honest Rival live status badge text & tone
  const rivalBadge = useMemo(() => {
    if (puzzle.status === 'mastery') {
      return { label: 'CLEAN MASTERY', icon: 'crown-outline', color: COLORS.amberLight, bg: 'rgba(241,197,114,0.14)', border: 'rgba(241,197,114,0.45)' };
    }
    if (rivalCount > 0 && puzzle.status !== 'playing') {
      return {
        label: `SCARRED · ${rivalCount} LOST`,
        icon: 'alert-outline',
        color: '#FF6B85',
        bg: 'rgba(255,77,109,0.18)',
        border: 'rgba(255,77,109,0.52)',
      };
    }
    if (puzzle.rivalFrozenTurns > 0) {
      return { label: 'RIVAL FROZEN', icon: 'snowflake', color: COLORS.underCyan, bg: 'rgba(103,232,249,0.14)', border: 'rgba(103,232,249,0.45)' };
    }
    if (puzzle.telegraph?.contained && rivalCount === 0 && puzzle.status === 'playing') {
      return { label: 'RIVAL CONTAINED', icon: 'shield-check-outline', color: COLORS.amberLight, bg: 'rgba(241,197,114,0.14)', border: 'rgba(241,197,114,0.42)' };
    }
    if (puzzle.telegraph?.contained && rivalCount > 0) {
      return {
        label: `BREACH SEALED · ${rivalCount} LOST`,
        icon: 'shield-alert-outline',
        color: '#FF7A93',
        bg: 'rgba(255,77,109,0.14)',
        border: 'rgba(255,77,109,0.42)',
      };
    }
    const dist = puzzle.telegraph?.distanceToAnchor;
    if (dist != null && dist <= puzzle.surgeSteps) {
      return { label: 'ANCHOR IN RANGE', icon: 'alert-outline', color: '#FF5A79', bg: 'rgba(255,77,109,0.18)', border: 'rgba(255,77,109,0.55)' };
    }
    const away = dist != null ? dist : puzzle.surgeSteps;
    return {
      label: `${puzzle.surgeSteps}/LOCK · ${away} AWAY`,
      icon: 'flare',
      color: '#FF7A93',
      bg: 'rgba(255,77,109,0.12)',
      border: 'rgba(255,77,109,0.34)',
    };
  }, [puzzle.rivalFrozenTurns, puzzle.status, puzzle.surgeSteps, puzzle.telegraph, rivalCount]);

  const latestTruth = revealedTruths[0] || null;
  const activeToolMeta = puzzle.activeTool ? TOOL_META[puzzle.activeTool] : null;
  const summaryScrollMaxH = Math.min(320, Math.max(240, Math.floor(height * 0.36)));

  return (
    <ScreenSurface
      variant="default"
      glow="violet"
      frameless
      style={[
        styles.screenRoot,
        Platform.OS === 'web' ? { height, maxHeight: height } : null,
      ]}
      contentStyle={styles.surface}
    >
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
          <Text style={styles.umTitle} numberOfLines={1}>The Under-Map</Text>

          <View style={styles.headerActions}>
            <Pressable
              testID="undermap-legend-btn"
              onPress={() => {
                triggerSelection();
                setLegendVisible(true);
              }}
              style={({ pressed }) => [styles.helpIconBtn, pressed && { opacity: 0.72 }]}
              accessibilityRole="button"
              accessibilityLabel="Open tactical legend"
            >
              <Text style={styles.helpIconText}>?</Text>
            </Pressable>
            <Pressable
              testID="header-retry-btn"
              onPress={handleHeaderRetryPress}
              style={({ pressed }) => [
                styles.iconPillBtn,
                retryArmed && styles.iconPillBtnConfirm,
                pressed && { opacity: 0.72 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={retryArmed ? 'Confirm retry board' : 'Retry board'}
            >
              <MaterialCommunityIcons
                name={retryArmed ? 'alert-outline' : 'refresh'}
                size={15}
                color={retryArmed ? COLORS.amberLight : COLORS.textSecondary}
              />
              <Text style={[styles.iconPillText, retryArmed && { color: COLORS.amberLight }]}>
                {retryArmed ? 'CONFIRM?' : 'RETRY'}
              </Text>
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

        {/* Compact Mode Badge + Desk Practice 6x6 STD / 7x7 HARD Toggle */}
        <View style={styles.modeRow}>
          <View style={styles.modeChip}>
            <Text style={styles.modeChipText}>
              {asPuzzle ? `${(gateCaseNumber || '001A').slice(0, 3)}·${beatLetter}` : puzzle.actLabel}
            </Text>
          </View>

          {!asPuzzle ? (
            <View style={styles.diffToggleWrap}>
              <Pressable
                testID="difficulty-standard"
                onPress={() => handleSelectDifficulty('standard')}
                accessibilityRole="button"
                accessibilityLabel="Standard 6 by 6 grid"
                accessibilityState={{ selected: practiceDifficulty === 'standard' }}
                style={[
                  styles.diffPillBtn,
                  practiceDifficulty === 'standard' && styles.diffPillBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.diffPillText,
                    practiceDifficulty === 'standard' && styles.diffPillTextActive,
                  ]}
                >
                  6×6 STD
                </Text>
              </Pressable>
              <Pressable
                testID="difficulty-hard"
                onPress={() => handleSelectDifficulty('hard')}
                accessibilityRole="button"
                accessibilityLabel="Hard 7 by 7 grid"
                accessibilityState={{ selected: practiceDifficulty === 'hard' }}
                style={[
                  styles.diffPillBtn,
                  practiceDifficulty === 'hard' && styles.diffPillBtnHardActive,
                ]}
              >
                <Text
                  style={[
                    styles.diffPillText,
                    practiceDifficulty === 'hard' && styles.diffPillTextHardActive,
                  ]}
                >
                  7×7 HARD
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Live Pairs Progress + Honest Into-the-Breach Rival Status */}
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
                    <MaterialCommunityIcons name="check" size={10} color={p.color} />
                  ) : claimed ? (
                    <MaterialCommunityIcons name="close" size={10} color="#FF6B85" />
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
        {finishBanner && !summaryVisible ? (
          <View
            testID="undermap-finish-banner"
            pointerEvents="none"
            style={[
              styles.finishBanner,
              finishBanner.tone === 'mastery'
                ? styles.finishBannerMastery
                : finishBanner.tone === 'danger'
                  ? styles.finishBannerDanger
                  : styles.finishBannerComplete,
            ]}
          >
            <Text
              style={[
                styles.finishBannerText,
                {
                  color: finishBanner.tone === 'mastery'
                    ? COLORS.amberLight
                    : finishBanner.tone === 'danger'
                      ? '#FF6B85'
                      : COLORS.underCyan,
                },
              ]}
              numberOfLines={1}
            >
              {finishBanner.text}
            </Text>
          </View>
        ) : null}

        <UnderMapBoard
          puzzle={puzzle}
          boardSize={boardSize}
          colorBlindMode={colorBlindMode}
          reducedMotion={reducedMotion}
          onStartDrag={handleStartDrag}
          onDragEnter={handleDragEnter}
          onEndDrag={handleEndDrag}
          onCellTap={handleTapCell}
          onInspectAnchor={handleInspectAnchor}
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

        {/* Non-Blocking Live Truth, Tool & Tactical Feedback Strip */}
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
            onPress={executeRetryBoard}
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
        ) : feedNotice ? (
          <View
            testID="undermap-feed-notice"
            style={[styles.feedStrip, { borderColor: `${feedNotice.color || COLORS.underViolet}66` }]}
          >
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name={feedNotice.icon || 'information-outline'} size={14} color={feedNotice.color || COLORS.underViolet} />
              <Text style={[styles.feedKicker, { color: feedNotice.color || COLORS.underViolet }]} numberOfLines={1}>
                {feedNotice.kicker}
              </Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>{feedNotice.body}</Text>
          </View>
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
              <Text style={[styles.feedKicker, { color: COLORS.underCyan }]} numberOfLines={1}>
                {latestTruth.relayAwarded
                  ? `✦ TRUTH ${revealedTruths.length}/${totalPairs} · +1 ${latestTruth.relayAwarded}`
                  : `✦ TRUTH ${revealedTruths.length}/${totalPairs} SURFACED`}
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
              Locked lines wall off crimson arrows. Tap Clue Tools above or ? for the symbol guide.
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

      {/* First-Time 1-Card Tactical Primer Overlay */}
      {showPrimer ? (
        <View testID="undermap-primer-overlay" style={styles.primerOverlay} pointerEvents="auto">
          <View style={styles.primerCard}>
            <View style={styles.primerTopAccent} />
            <Text style={styles.modalKicker}>MARDEN LEY-LINE BRIEFING</Text>
            <Text style={styles.primerTitle}>Map the Hidden Streets</Text>

            <View style={styles.primerRows}>
              {PRIMER_ROWS.map((row) => (
                <View key={row.id} style={styles.primerRow}>
                  <View style={[styles.primerIconBox, { borderColor: `${row.color}55`, backgroundColor: `${row.color}18` }]}>
                    <MaterialCommunityIcons name={row.icon} size={18} color={row.color} />
                  </View>
                  <View style={styles.primerRowText}>
                    <Text style={[styles.primerRowTitle, { color: row.color }]}>{row.title}</Text>
                    <Text style={styles.primerRowBody}>{row.body}</Text>
                  </View>
                </View>
              ))}
            </View>

            <Pressable
              testID="undermap-primer-start"
              onPress={handleDismissPrimer}
              style={({ pressed }) => [styles.modalPrimaryBtn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
              accessibilityLabel="Start Mapping"
            >
              <Text style={styles.modalPrimaryBtnText}>Start Mapping →</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Compact Tactical Legend Modal (? button) */}
      <Modal
        visible={legendVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setLegendVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View testID="undermap-legend-modal" style={styles.legendCard}>
            <View style={styles.summaryHead}>
              <View>
                <Text style={styles.modalKicker}>TACTICAL LEGEND</Text>
                <Text style={styles.legendTitle}>Board Symbols & Clue Tools</Text>
              </View>
              <Pressable
                onPress={() => setLegendVisible(false)}
                style={styles.inspectBoardBtn}
                accessibilityRole="button"
                accessibilityLabel="Dismiss legend"
              >
                <MaterialCommunityIcons name="close" size={16} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.legendScroll}
              contentContainerStyle={styles.legendScrollContent}
              showsVerticalScrollIndicator
              persistentScrollbar
            >
              <Text style={styles.legendSectionLabel}>BLUEPRINT SYMBOLS</Text>

              <View style={styles.legendRow}>
                <View style={[styles.legendIconBox, { borderColor: 'rgba(255,77,109,0.5)', backgroundColor: 'rgba(140,22,52,0.45)' }]}>
                  <MaterialCommunityIcons name="flare" size={16} color="#FF5A79" />
                </View>
                <View style={styles.legendRowText}>
                  <Text style={styles.legendItemTitle}>Crimson Breach</Text>
                  <Text style={styles.legendItemDesc}>Origin fissure where The Other Reader spreads crimson ink.</Text>
                </View>
              </View>

              <View style={styles.legendRow}>
                <View style={[styles.legendIconBox, { borderColor: 'rgba(255,77,109,0.55)', backgroundColor: 'rgba(255,77,109,0.16)' }]}>
                  <Text style={styles.legendStepGlyph}>1→2</Text>
                </View>
                <View style={styles.legendRowText}>
                  <Text style={styles.legendItemTitle}>Numbered 1→2 Threat Arrows</Text>
                  <Text style={styles.legendItemDesc}>Exact 2 tiles crimson claims after every locked line.</Text>
                </View>
              </View>

              <View style={styles.legendRow}>
                <View style={[styles.legendIconBox, { borderColor: 'rgba(148,163,184,0.4)', backgroundColor: 'rgba(26,28,40,0.9)' }]}>
                  <MaterialCommunityIcons name="wall" size={16} color="#94A3B8" />
                </View>
                <View style={styles.legendRowText}>
                  <Text style={styles.legendItemTitle}>Barricade</Text>
                  <Text style={styles.legendItemDesc}>Blocked alley that walls off both conduits and crimson.</Text>
                </View>
              </View>

              <View style={styles.legendRow}>
                <View style={[styles.legendIconBox, { borderColor: 'rgba(103,232,249,0.55)', backgroundColor: 'rgba(103,232,249,0.16)' }]}>
                  <MaterialCommunityIcons name="lightning-bolt" size={16} color={COLORS.underCyan} />
                </View>
                <View style={styles.legendRowText}>
                  <Text style={styles.legendItemTitle}>Signal Relay (+1 Clue Tool)</Text>
                  <Text style={styles.legendItemDesc}>Route any line through this tile to recharge +1 Clue Tool.</Text>
                </View>
              </View>

              <View style={styles.legendRow}>
                <View style={[styles.legendIconBox, { borderColor: 'rgba(241,197,114,0.55)', backgroundColor: 'rgba(241,197,114,0.16)' }]}>
                  <MaterialCommunityIcons name="bridge" size={16} color={COLORS.amberLight} />
                </View>
                <View style={styles.legendRowText}>
                  <Text style={styles.legendItemTitle}>Bridge Overpass</Text>
                  <Text style={styles.legendItemDesc}>Lets two conduits cross perpendicularly on one street.</Text>
                </View>
              </View>

              <Text style={[styles.legendSectionLabel, { marginTop: 8 }]}>CLUE TOOLS</Text>

              {TOOL_IDS.map((tid) => {
                const meta = TOOL_META[tid];
                return (
                  <View key={tid} style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: `${meta.color}55`, backgroundColor: `${meta.color}18` }]}>
                      <MaterialCommunityIcons name={meta.icon} size={16} color={meta.color} />
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={[styles.legendItemTitle, { color: meta.color }]}>{meta.label}</Text>
                      <Text style={styles.legendItemDesc}>{meta.shortDesc}</Text>
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={() => setLegendVisible(false)}
              style={styles.modalPrimaryBtn}
              accessibilityRole="button"
              accessibilityLabel="Close tactical legend"
            >
              <Text style={styles.modalPrimaryBtnText}>Got It</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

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
                <Text style={styles.dailyBonusText}>
                  {`DAILY DRIFT SETTLED · ${bankedToolLabel || puzzle.bankedToolLabel || getBankedToolForDailyBonus(dailyBonus).label} BANKED`}
                </Text>
              </View>
            ) : null}

            {puzzle.zeroToolBonus ? (
              <View style={styles.dailyBonusPill}>
                <MaterialCommunityIcons name="star-four-points-outline" size={14} color={COLORS.underCyan} />
                <Text style={[styles.dailyBonusText, { color: COLORS.underCyan }]}>
                  PURE CARTOGRAPHY · 0 CLUE TOOLS USED
                </Text>
              </View>
            ) : null}

            <ScrollView
              style={[styles.truthListScroll, { maxHeight: summaryScrollMaxH }]}
              contentContainerStyle={styles.truthListContent}
              showsVerticalScrollIndicator
              persistentScrollbar
            >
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
                      <View style={[styles.kdot, styles.summaryKdot, { backgroundColor: claimed ? '#FF4D6D' : pair.color }]} />
                      <Text style={[styles.summaryTruthPair, { color: claimed ? '#FF6B85' : pair.color }]} numberOfLines={2}>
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

            {puzzle.pairs.length >= 3 ? (
              <Text testID="summary-scroll-hint" style={styles.scrollHintText}>
                Scroll for all truths
              </Text>
            ) : null}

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
                    onPress={executeRetryBoard}
                    disabled={continuing}
                    style={styles.modalGhostBtn}
                    accessibilityRole="button"
                    accessibilityLabel={puzzle.status === 'mastery' ? 'Replay Grid' : 'Retry for Clean Mastery'}
                  >
                    <Text style={styles.modalGhostBtnText}>
                      {puzzle.status === 'mastery' ? 'Replay Grid' : 'Retry for Clean Mastery'}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <>
                  {rivalCount > 0 ? (
                    <Pressable
                      onPress={executeRetryBoard}
                      style={styles.modalPrimaryBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Retry for Clean Mastery"
                    >
                      <Text style={styles.modalPrimaryBtnText}>Retry for Clean Mastery</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={handleNewPracticeGrid}
                    style={rivalCount > 0 ? styles.modalGhostBtn : styles.modalPrimaryBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Play another grid"
                  >
                    <Text style={rivalCount > 0 ? styles.modalGhostBtnText : styles.modalPrimaryBtnText}>
                      New Practice Grid →
                    </Text>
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
  screenRoot: {
    flex: 1,
    overflow: 'hidden',
  },
  surface: {
    flex: 1,
    paddingHorizontal: 0,
    paddingVertical: 0,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(167,139,250,0.16)',
    overflow: 'hidden',
    gap: 6,
  },
  headTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  umTitle: {
    overflow: 'visible',
    flexShrink: 1,
    fontFamily: FONTS.secondaryBold,
    fontSize: 20,
    lineHeight: 24,
    color: '#F3EEFF',
    textShadowColor: COLORS.underGlow,
    textShadowRadius: 16,
    textShadowOffset: { width: 0, height: 0 },
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
  diffToggleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.28)',
    backgroundColor: 'rgba(12,14,26,0.9)',
    padding: 2,
    gap: 2,
  },
  diffPillBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  diffPillBtnActive: {
    backgroundColor: 'rgba(103,232,249,0.2)',
  },
  diffPillBtnHardActive: {
    backgroundColor: 'rgba(255,77,109,0.24)',
  },
  diffPillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.9,
    color: COLORS.textMuted,
  },
  diffPillTextActive: {
    color: COLORS.underCyan,
  },
  diffPillTextHardActive: {
    color: '#FF7A93',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  helpIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.36)',
    backgroundColor: 'rgba(167,139,250,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpIconText: {
    fontFamily: FONTS.monoBold,
    fontSize: 14,
    color: '#E9DDFF',
  },
  iconPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    minHeight: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.2)',
    backgroundColor: 'rgba(16,18,32,0.86)',
  },
  iconPillBtnConfirm: {
    borderColor: 'rgba(241,197,114,0.65)',
    backgroundColor: 'rgba(241,197,114,0.16)',
  },
  iconPillBtnAccent: {
    borderColor: 'rgba(103,232,249,0.34)',
    backgroundColor: 'rgba(103,232,249,0.08)',
  },
  iconPillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1,
    color: COLORS.textSecondary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  pairsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  pairChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  pairChipText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
  },
  pairCountText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: COLORS.textMuted,
    marginLeft: 2,
  },
  rivalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 1,
  },
  rivalPillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.9,
  },
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    position: 'relative',
  },
  finishBanner: {
    position: 'absolute',
    top: 6,
    zIndex: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  finishBannerMastery: {
    backgroundColor: 'rgba(28,22,12,0.95)',
    borderColor: 'rgba(241,197,114,0.72)',
  },
  finishBannerDanger: {
    backgroundColor: 'rgba(42,12,22,0.95)',
    borderColor: 'rgba(255,77,109,0.72)',
  },
  finishBannerComplete: {
    backgroundColor: 'rgba(12,24,36,0.95)',
    borderColor: 'rgba(103,232,249,0.68)',
  },
  finishBannerText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.3,
  },
  footer: {
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 7,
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
    paddingVertical: 7,
    minHeight: 52,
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
    paddingVertical: 8,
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
    letterSpacing: 1.2,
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
    lineHeight: 17,
    color: COLORS.textSecondary,
  },
  kdot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  summaryKdot: {
    marginTop: 4,
  },
  bottomActions: {
    gap: 4,
    alignItems: 'center',
  },
  summaryPillBtn: {
    width: '100%',
    minHeight: 44,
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
    minHeight: 34,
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
    minHeight: 34,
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
  primerOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 60,
    backgroundColor: 'rgba(6,5,14,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  primerCard: {
    width: '100%',
    maxWidth: 372,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(103,232,249,0.42)',
    backgroundColor: '#131124',
    padding: 20,
    gap: 14,
    overflow: 'hidden',
    shadowColor: COLORS.underCyan,
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  primerTopAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: 'rgba(103,232,249,0.72)',
  },
  primerTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 21,
    lineHeight: 26,
    color: '#F6F2FF',
  },
  primerRows: {
    gap: 11,
  },
  primerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  primerIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  primerRowText: {
    flex: 1,
    gap: 2,
  },
  primerRowTitle: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1,
  },
  primerRowBody: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 18.5,
    color: COLORS.textSecondary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,5,14,0.84)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: 384,
    maxHeight: '90%',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.42)',
    backgroundColor: '#131122',
    padding: 18,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  legendCard: {
    width: '100%',
    maxWidth: 384,
    maxHeight: '86%',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.42)',
    backgroundColor: '#131122',
    padding: 18,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  legendTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 18,
    lineHeight: 23,
    color: '#F6F2FF',
    marginTop: 2,
  },
  legendScroll: {
    maxHeight: 380,
  },
  legendScrollContent: {
    gap: 9,
    paddingBottom: 6,
  },
  legendSectionLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.8,
    color: COLORS.textMuted,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  legendIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendStepGlyph: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    color: '#FFE4E8',
  },
  legendRowText: {
    flex: 1,
    gap: 1,
  },
  legendItemTitle: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    color: '#F5F0FF',
  },
  legendItemDesc: {
    fontFamily: FONTS.primary,
    fontSize: 12,
    lineHeight: 16.5,
    color: COLORS.textSecondary,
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
    fontSize: 19,
    lineHeight: 24,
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
    letterSpacing: 0.9,
    color: COLORS.amberLight,
    flexShrink: 1,
  },
  truthListScroll: {
    maxHeight: 300,
  },
  truthListContent: {
    paddingBottom: 8,
  },
  scrollHintText: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 1,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: -4,
  },
  summaryTruthRow: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.24)',
    backgroundColor: 'rgba(20,18,36,0.72)',
    padding: 11,
    marginBottom: 8,
    gap: 5,
  },
  summaryTruthRowScarred: {
    borderColor: 'rgba(255,77,109,0.38)',
    backgroundColor: 'rgba(42,14,24,0.55)',
  },
  summaryTruthTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  summaryTruthPair: {
    flex: 1,
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    lineHeight: 15,
  },
  summaryTruthTag: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    marginTop: 2,
  },
  summaryTruthBody: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 18.5,
    color: COLORS.textSecondary,
  },
  summaryBtnStack: {
    gap: 8,
    marginTop: 2,
  },
  modalPrimaryBtn: {
    minHeight: 46,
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
    minHeight: 42,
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
