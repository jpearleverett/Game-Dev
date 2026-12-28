/**
 * UnderMapScreen - Calm, Tactile Walnut-and-Brass Noir Pipe Investigation.
 *
 * Progressive 4-Tier Learning Curve:
 *  - Tier 1 (001A): Pure connect-the-pipes (5x5, 3 pairs, 2 stone walls, 0 threats, 0 tools).
 *  - Tier 2 (001B): Slow 1-tile crimson ink + ONE tactile brass tool (Freeze).
 *  - Tier 3 (002+ / Daily Standard): Adds Bridge overpasses (Freeze + Bridge).
 *  - Tier 4 (Daily Hard 7x7): Full 4-tool sandbox (Bridge, Clear, Freeze, Purge).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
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
import { LinearGradient } from 'expo-linear-gradient';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ScreenSurface from '../components/ScreenSurface';
import UnderMapBoard from '../components/UnderMapBoard';
import { setAchievementToastSuppressed } from '../components/AchievementToast';
import { useGame } from '../context/GameContext';
import { useAudio } from '../context/AudioContext';
import {
  forceNotificationHaptic,
  triggerLight,
  triggerMedium,
  triggerSelection,
  triggerWarning,
} from '../utils/haptics';
import { getCaseByNumber } from '../data/cases';
import { formatCaseNumber, parseCaseNumber } from '../data/storyContent';
import {
  normalizeUnderMap,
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
  computeDraftPreviewTelegraph,
  detectDeadlock,
  extendDraftTo,
  findContainedCleanupPath,
  finishScarredBoard,
  getBankedToolForDailyBonus,
  handleCellTap,
  restorePuzzleState,
  serializePuzzleState,
  startDraftAt,
  undoLastMove,
} from '../utils/underMapGrid';
import * as gridApi from '../utils/underMapGrid';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const BRASS_START = '#E3B462';
const BRASS_END = '#B88433';
const BRASS_INK = '#140F0A';

const HARD_MASTERY_STORAGE_KEY = 'undermap_hard_mastery_count_v1';
const PURE_MASTERY_STORAGE_KEY = 'undermap_pure_mastery_count_v1';
const FLAWLESS_MASTERY_STORAGE_KEY = 'undermap_flawless_mastery_count_v1';
const PAR_MASTERY_STORAGE_KEY = 'undermap_par_mastery_count_v1';
const DAILY_COMPLETED_DATES_KEY = 'undermap_daily_completed_dates_v1';
const DAILY_COMPLETED_SIZES_KEY = 'undermap_daily_completed_sizes_v1';
const ACTIVE_SUMMARY_KEY = 'undermap_active_summary_v1';
const DAILY_BONUS_CONSUMED_KEY = 'undermap_daily_bonus_consumed_date_v1';
const CURRENT_STREAK_KEY = 'undermap_current_streak_v1';
const BEST_STREAK_KEY = 'undermap_best_streak_v1';
const CASE_PERKS_STORAGE_KEY = 'dead_letters_case_perks_v1';
const CASE_MASTERY_STORAGE_KEY = 'dead_letters_case_mastery_v1';

const HOLD_STEPS = [
  'Cross-referencing mapped truths...',
  'Inking next dossier...',
  'Developing harbor evidence...',
  'Unsealing the next file...',
];

const TOOL_LABELS = {
  freeze: { label: 'Freeze', icon: 'snowflake', color: '#5CE1E6', hint: 'Tap to pause red ink for 1 move.' },
  bridge: { label: 'Bridge', icon: 'bridge', color: '#F5C463', hint: 'Tap a straight pipe to cross another line over it.' },
  clear: { label: 'Clear', icon: 'pickaxe', color: '#F59E0B', hint: 'Tap any stone wall to clear a passage.' },
  purge: { label: 'Purge', icon: 'fire', color: '#C4B5FD', hint: 'Tap red ink, a breach, or a claimed symbol to clear it.' },
};

function normalizeCaseCode(caseNumber) {
  return String(caseNumber || '').replace(/[\s-]+/g, '').toUpperCase();
}

function resolveFallbackTier({ caseNumber, asPuzzle, difficulty }) {
  if (!asPuzzle) {
    return difficulty === 'hard' ? 4 : 3;
  }
  const code = normalizeCaseCode(caseNumber || '001A');
  if (code === '001A') return 1;
  if (code === '001B') return 2;
  return 3;
}

function resolveTierActiveTools(puzzle, { caseNumber, asPuzzle, difficulty }) {
  if (Array.isArray(puzzle?.activeTools)) {
    return puzzle.activeTools;
  }
  const tier = Number(puzzle?.progressionTier || resolveFallbackTier({ caseNumber, asPuzzle, difficulty }));
  if (tier <= 1) return [];
  if (tier === 2) return ['freeze'];
  if (tier === 3) return ['freeze', 'bridge'];
  return TOOL_IDS;
}

function resolveTierGuideHint(puzzle, tier) {
  if (typeof puzzle?.guideHint === 'string' && puzzle.guideHint.trim()) {
    return puzzle.guideHint.trim();
  }
  if (tier <= 1) return 'Drag from one matching symbol to its twin without crossing paths.';
  if (tier === 2) return 'Red ink spreads 1 tile after each pipe. Block its path, or tap Freeze.';
  if (tier === 3) return 'Tap Bridge on a straight pipe to cross another line right over it.';
  return 'Dual breaches spread fast. Combine Bridge, Freeze, Clear, and Purge.';
}

function truncateWords(text, maxChars = 136) {
  const str = String(text || '').trim().replace(/\s+/g, ' ');
  if (str.length <= maxChars) return str;
  const slice = str.slice(0, maxChars - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxChars * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[.,;:!?\-\s]+$/, '')}…`;
}

function readCasePerksSync(caseNumber, campaignStartedAt) {
  const code = normalizeCaseCode(caseNumber);
  if (!code) return null;
  try {
    let parsed = null;
    if (typeof globalThis !== 'undefined' && globalThis.__DEAD_LETTERS_CASE_PERKS__) {
      parsed = globalThis.__DEAD_LETTERS_CASE_PERKS__;
    } else if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(CASE_PERKS_STORAGE_KEY);
      if (raw) parsed = JSON.parse(raw);
    }
    if (!parsed || typeof parsed !== 'object') return null;
    const entry = parsed.byCase ? parsed.byCase[code] : parsed[code];
    if (!entry || typeof entry !== 'object') return null;
    if (campaignStartedAt && parsed.startedAt && parsed.startedAt !== campaignStartedAt) return null;
    return entry;
  } catch (_e) {
    return null;
  }
}

function readCounterSync(key) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const v = Number(globalThis.localStorage.getItem(key));
      if (Number.isFinite(v) && v > 0) return Math.floor(v);
    }
  } catch (_e) { /* ignore */ }
  return 0;
}

function writeCounterValue(key, count) {
  try {
    const str = String(Math.max(0, Math.floor(count)));
    AsyncStorage.setItem(key, str).catch(() => {});
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      globalThis.localStorage.setItem(key, str);
    }
  } catch (_e) { /* ignore */ }
}

function recordMasteryStreak(earnedGold) {
  try {
    const prevCurrent = readCounterSync(CURRENT_STREAK_KEY);
    const prevBest = readCounterSync(BEST_STREAK_KEY);
    const nextCurrent = earnedGold ? prevCurrent + 1 : 0;
    const nextBest = Math.max(prevBest, nextCurrent);
    writeCounterValue(CURRENT_STREAK_KEY, nextCurrent);
    writeCounterValue(BEST_STREAK_KEY, nextBest);
  } catch (_e) { /* ignore */ }
}

function recordDailyCompletedDate(dayKey) {
  if (!dayKey) return;
  try {
    const set = new Set();
    if (typeof globalThis !== 'undefined' && Array.isArray(globalThis.__DEAD_LETTERS_DAILY_DATES__)) {
      globalThis.__DEAD_LETTERS_DAILY_DATES__.forEach((d) => { if (d) set.add(String(d)); });
    }
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(DAILY_COMPLETED_DATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) parsed.forEach((d) => { if (d) set.add(String(d)); });
      }
    }
    set.add(String(dayKey));
    const list = Array.from(set).sort();
    const encoded = JSON.stringify(list);
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_DAILY_DATES__ = list;
      if (globalThis.localStorage) globalThis.localStorage.setItem(DAILY_COMPLETED_DATES_KEY, encoded);
    }
    AsyncStorage.setItem(DAILY_COMPLETED_DATES_KEY, encoded).catch(() => {});
  } catch (_e) { /* ignore */ }
}

function recordDailySizeCompleted(dayKey, size) {
  if (!dayKey) return;
  const bucket = Number(size) >= 7 ? '7x7' : '6x6';
  try {
    let store = {};
    if (typeof globalThis !== 'undefined' && globalThis.__DEAD_LETTERS_DAILY_SIZES__ && typeof globalThis.__DEAD_LETTERS_DAILY_SIZES__ === 'object') {
      store = { ...globalThis.__DEAD_LETTERS_DAILY_SIZES__ };
    } else if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(DAILY_COMPLETED_SIZES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') store = parsed;
      }
    }
    const prevDay = store[dayKey] && typeof store[dayKey] === 'object' ? store[dayKey] : {};
    const nextStore = {
      ...store,
      [dayKey]: {
        '6x6': Boolean(prevDay['6x6'] || bucket === '6x6'),
        '7x7': Boolean(prevDay['7x7'] || bucket === '7x7'),
      },
    };
    const encoded = JSON.stringify(nextStore);
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_DAILY_SIZES__ = nextStore;
      if (globalThis.localStorage) globalThis.localStorage.setItem(DAILY_COMPLETED_SIZES_KEY, encoded);
    }
    AsyncStorage.setItem(DAILY_COMPLETED_SIZES_KEY, encoded).catch(() => {});
  } catch (_e) { /* ignore */ }
}

function markDailyBonusConsumed(dayKey) {
  if (!dayKey) return;
  try {
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_DAILY_CONSUMED__ = dayKey;
      if (globalThis.localStorage) globalThis.localStorage.setItem(DAILY_BONUS_CONSUMED_KEY, dayKey);
    }
    AsyncStorage.setItem(DAILY_BONUS_CONSUMED_KEY, dayKey).catch(() => {});
  } catch (_e) { /* ignore */ }
}

function clearDailyBonusConsumed() {
  try {
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_DAILY_CONSUMED__ = null;
      if (globalThis.localStorage) globalThis.localStorage.removeItem(DAILY_BONUS_CONSUMED_KEY);
    }
    AsyncStorage.removeItem(DAILY_BONUS_CONSUMED_KEY).catch(() => {});
  } catch (_e) { /* ignore */ }
}

function recordCaseMastery({ startedAt = null, caseNumber, gold = false, purist = false, parBonus = false } = {}) {
  const normalizedCase = normalizeCaseCode(caseNumber);
  if (!normalizedCase) return;
  try {
    let store = null;
    if (typeof globalThis !== 'undefined' && globalThis.__DEAD_LETTERS_CASE_MASTERY__ && typeof globalThis.__DEAD_LETTERS_CASE_MASTERY__ === 'object') {
      store = globalThis.__DEAD_LETTERS_CASE_MASTERY__;
    } else if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(CASE_MASTERY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') store = parsed;
      }
    }
    const storeStarted = store?.startedAt ?? null;
    const sameCampaign = !startedAt || !storeStarted || storeStarted === startedAt;
    const prevByCase = sameCampaign && store?.byCase && typeof store.byCase === 'object' ? store.byCase : {};
    const prevEntry = prevByCase[normalizedCase] || {};
    const nextStore = {
      startedAt: startedAt ?? storeStarted ?? null,
      byCase: {
        ...prevByCase,
        [normalizedCase]: {
          gold: Boolean(prevEntry.gold || gold),
          purist: Boolean(prevEntry.purist || purist),
          parBonus: Boolean(prevEntry.parBonus || prevEntry.underPar || parBonus),
          underPar: Boolean(prevEntry.underPar || prevEntry.parBonus || parBonus),
        },
      },
    };
    const encoded = JSON.stringify(nextStore);
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_CASE_MASTERY__ = nextStore;
      if (globalThis.localStorage) globalThis.localStorage.setItem(CASE_MASTERY_STORAGE_KEY, encoded);
    }
    AsyncStorage.setItem(CASE_MASTERY_STORAGE_KEY, encoded).catch(() => {});
  } catch (_e) { /* ignore */ }
}

function readLocalBoardSync(key) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(key);
      if (raw) return restorePuzzleState(raw);
    }
  } catch (_e) { /* ignore */ }
  return null;
}

async function readSavedBoardAsync(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) return restorePuzzleState(raw);
  } catch (_e) { /* ignore */ }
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
    const lockedCount = Object.keys(puzzle?.lockedPaths || {}).length;
    const totalPairs = Array.isArray(puzzle?.pairs) ? puzzle.pairs.length : 0;
    const isStoryKey = String(key || '').startsWith('undermap_active_story_');
    const summary = {
      mode: puzzle?.mode || (isStoryKey ? 'story' : 'daily'),
      asPuzzle: isStoryKey,
      caseNumber: String(key || '').replace(/^undermap_active_(?:story|daily|practice)_/, '') || '001A',
      difficulty: puzzle?.size >= 7 || puzzle?.difficulty === 'hard' ? 'hard' : 'standard',
      lockedCount,
      totalPairs,
      updatedAt: Date.now(),
    };
    const encodedSummary = JSON.stringify(summary);
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_ACTIVE_SUMMARY__ = summary;
      if (globalThis.localStorage) globalThis.localStorage.setItem(ACTIVE_SUMMARY_KEY, encodedSummary);
    }
    AsyncStorage.setItem(ACTIVE_SUMMARY_KEY, encodedSummary).catch(() => {});
  } catch (_e) { /* ignore */ }
}

function removeSavedBoard(key) {
  try {
    AsyncStorage.removeItem(key).catch(() => {});
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      globalThis.localStorage.removeItem(key);
    }
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_ACTIVE_SUMMARY__ = null;
      if (globalThis.localStorage) globalThis.localStorage.removeItem(ACTIVE_SUMMARY_KEY);
    }
    AsyncStorage.removeItem(ACTIVE_SUMMARY_KEY).catch(() => {});
  } catch (_e) { /* ignore */ }
}

function deriveRevealedTruths(puz) {
  if (!puz || !Array.isArray(puz.pairs) || !puz.lockedPaths) return [];
  const pairMap = new Map(puz.pairs.map((p) => [p.pairId, p]));
  const list = [];
  Object.keys(puz.lockedPaths).forEach((pairId) => {
    const pair = pairMap.get(pairId);
    if (!pair) return;
    list.unshift({
      pairId: pair.pairId,
      glyph: pair.glyph,
      color: pair.color,
      labelA: pair.aLabel,
      labelB: pair.bLabel,
      revelation: pair.revelation,
    });
  });
  return list;
}

function DescentHold({ active, reducedMotion, onReturnToDesk }) {
  const [idx, setIdx] = useState(0);
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return undefined;
    setIdx(0);
    const t = setInterval(() => setIdx((n) => (n + 1) % HOLD_STEPS.length), reducedMotion ? 4400 : 2600);
    return () => clearInterval(t);
  }, [active, reducedMotion]);

  useEffect(() => {
    if (!active || reducedMotion) {
      spin.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 4200, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, reducedMotion, spin]);

  if (!active) return null;
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View testID="descent-hold-overlay" style={styles.holdOverlay} pointerEvents="auto">
      <View style={styles.holdCard}>
        <View style={styles.holdTopBar} />
        <Animated.View style={[styles.holdIconWrap, { transform: [{ rotate }] }]}>
          <MaterialCommunityIcons name="compass-rose" size={28} color="#F5C463" />
        </Animated.View>
        <Text style={styles.holdKicker}>PREPARING NEXT SCENE</Text>
        <Text style={styles.holdLine}>{HOLD_STEPS[idx]}</Text>
        {onReturnToDesk ? (
          <Pressable
            testID="descent-hold-desk-btn"
            onPress={onReturnToDesk}
            style={styles.holdDeskBtn}
            accessibilityRole="button"
            accessibilityLabel="Return to Desk"
          >
            <Text style={styles.holdDeskText}>Return to Desk</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export default function UnderMapScreen({ navigation, route }) {
  const { width, height } = useWindowDimensions();
  const game = useGame();
  const audio = useAudio();
  const {
    progress,
    resolveUnderMapReading,
    recordUnderMapRivalClaim,
    recordUnderMapDescent,
    settleUnderMapDailyStir,
  } = game;

  const settings = progress?.settings || {};
  const colorBlindMode = Boolean(settings.colorBlindMode);
  const reducedMotion = Boolean(settings.reducedMotion);

  const asPuzzle = Boolean(route?.params?.asPuzzle);
  const gateCaseNumber = route?.params?.caseNumber || null;
  const gateCaseId = route?.params?.caseId || null;
  const routeMode = route?.params?.mode || null;
  const currentChapter = progress?.storyCampaign?.chapter || 1;
  const campaignStartedAt = progress?.storyCampaign?.startedAt ?? null;
  const todayKey = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const map = useMemo(
    () => normalizeUnderMap(progress?.storyCampaign?.underMap),
    [progress?.storyCampaign?.underMap],
  );
  const dailyBonus = useMemo(() => pendingProbeBonus(map, todayKey), [map, todayKey]);
  const initialMapRef = useRef(map);

  const [deskMode, setDeskMode] = useState(
    asPuzzle ? 'story' : (routeMode === 'practice' ? 'practice' : 'daily'),
  );
  const [gridDifficulty, setGridDifficulty] = useState(
    route?.params?.difficulty === 'hard' ? 'hard' : 'standard',
  );
  const [practiceSalt, setPracticeSalt] = useState(0);

  const activeStorageKey = useMemo(() => {
    if (asPuzzle) return `undermap_active_story_${gateCaseNumber || '001A'}`;
    if (deskMode === 'daily') return `undermap_active_daily_${todayKey}_${gridDifficulty}`;
    return `undermap_active_practice_${gridDifficulty}_${practiceSalt}`;
  }, [asPuzzle, deskMode, gateCaseNumber, gridDifficulty, practiceSalt, todayKey]);
  const storageKeyRef = useRef(activeStorageKey);
  storageKeyRef.current = activeStorageKey;

  const storyPerks = useMemo(() => {
    if (!asPuzzle) return null;
    return route?.params?.casePerks || readCasePerksSync(gateCaseNumber, campaignStartedAt);
  }, [asPuzzle, campaignStartedAt, gateCaseNumber, route?.params?.casePerks]);

  const [puzzle, setPuzzle] = useState(() => {
    const saved = readLocalBoardSync(activeStorageKey);
    if (saved && saved.status === 'playing') return saved;
    return buildUnderMapPuzzle({
      map,
      chapter: currentChapter,
      chapterId: asPuzzle ? gateCaseId : '',
      caseNumber: asPuzzle ? gateCaseNumber : todayKey,
      mode: asPuzzle ? 'story' : deskMode,
      difficulty: gridDifficulty,
      seedSalt: practiceSalt,
      dailyBonus: asPuzzle ? dailyBonus : 0,
      storyPerks: asPuzzle ? storyPerks : null,
    });
  });

  const puzzleRef = useRef(puzzle);
  puzzleRef.current = puzzle;

  const [revealedTruths, setRevealedTruths] = useState(() => deriveRevealedTruths(puzzle));
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [legendVisible, setLegendVisible] = useState(false);
  const [retryConfirmVisible, setRetryConfirmVisible] = useState(false);
  const [expandedTruth, setExpandedTruth] = useState(null);
  const [inspectedAnchor, setInspectedAnchor] = useState(null);
  const [feedNotice, setFeedNotice] = useState(null);
  const [lockedPulsePairId, setLockedPulsePairId] = useState(null);
  const [toolImpact, setToolImpact] = useState(null);
  const [crimsonSurge, setCrimsonSurge] = useState(null);
  const [continuing, setContinuing] = useState(false);
  const [genError, setGenError] = useState(null);

  const pulseTimerRef = useRef(null);
  const impactTimerRef = useRef(null);
  const surgeTimerRef = useRef(null);
  const noticeTimerRef = useRef(null);
  const summaryTimerRef = useRef(null);
  const impactSeqRef = useRef(0);
  const surgeSeqRef = useRef(0);
  const fastFinishRef = useRef(false);
  const descentRecordedRef = useRef(false);
  const cancelledHoldRef = useRef(false);
  const lastDragEnterCellRef = useRef(null);
  const warnedDeadlockRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    if (surgeTimerRef.current) clearTimeout(surgeTimerRef.current);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
  }, []);

  // Suppress noisy floating AchievementToast popups on UnderMapScreen & reset scroll
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
    setAchievementToastSuppressed?.(true);
    return () => {
      clearTimers();
      setAchievementToastSuppressed?.(false);
    };
  }, [clearTimers]);

  // AsyncStorage hydration fallback for native reload persistence
  useEffect(() => {
    let alive = true;
    const key = activeStorageKey;
    readSavedBoardAsync(key).then((saved) => {
      if (!alive || !saved || saved.status !== 'playing') return;
      if (Object.keys(puzzleRef.current.lockedPaths || {}).length === 0 && (puzzleRef.current.toolsUsed || 0) === 0) {
        puzzleRef.current = saved;
        setPuzzle(saved);
        setRevealedTruths(deriveRevealedTruths(saved));
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, [activeStorageKey]);

  const flashFeedNotice = useCallback((notice, durationMs = 2800) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setFeedNotice(notice);
    noticeTimerRef.current = setTimeout(() => {
      setFeedNotice(null);
    }, durationMs);
  }, []);

  const triggerToolImpact = useCallback((cellsList, color, toolId = 'clear', opts = {}) => {
    if (!Array.isArray(cellsList) || cellsList.length === 0) return;
    if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    impactSeqRef.current += 1;
    const duration = toolId === 'freeze' ? 420 : toolId === 'purge' ? 400 : 340;
    setToolImpact({
      cells: cellsList,
      color: color || '#F5C463',
      toolId,
      rescued: Boolean(opts?.rescued),
      key: impactSeqRef.current,
    });
    impactTimerRef.current = setTimeout(() => {
      setToolImpact(null);
    }, reducedMotion ? 180 : duration);
  }, [reducedMotion]);

  const applyTransition = useCallback((updater) => {
    const prev = puzzleRef.current;
    const next = updater(prev);
    if (!next || next === prev) return false;
    puzzleRef.current = next;
    setPuzzle(next);

    if (next.status === 'playing') {
      writeSavedBoard(storageKeyRef.current, next);
    } else {
      removeSavedBoard(storageKeyRef.current);
    }

    const prevLockedCount = Object.keys(prev.lockedPaths || {}).length;
    const nextLockedCount = Object.keys(next.lockedPaths || {}).length;
    const prevRivalCount = Object.keys(prev.claimedByRival || {}).length;
    const nextRivalCount = Object.keys(next.claimedByRival || {}).length;

    // Staggered 2-step Crimson Drift Surge FX
    if (Array.isArray(prev.cells) && Array.isArray(next.cells)) {
      const surgedCells = [];
      const seenKeys = new Set();
      const eventSteps = Array.isArray(next.lastEvent?.claimedSteps)
        ? next.lastEvent.claimedSteps
        : Array.isArray(next.lastEvent?.surgeCells)
          ? next.lastEvent.surgeCells
          : [];
      eventSteps.forEach((pt, idx) => {
        if (!pt || pt.r == null || pt.c == null) return;
        const k = cellKey(pt.r, pt.c);
        if (seenKeys.has(k)) return;
        seenKeys.add(k);
        surgedCells.push({ r: pt.r, c: pt.c, step: Number(pt.step || (idx + 1)) });
      });
      for (let r = 0; r < next.cells.length; r += 1) {
        const nextRow = next.cells[r];
        const prevRow = prev.cells[r];
        if (!nextRow || !prevRow) continue;
        for (let c = 0; c < nextRow.length; c += 1) {
          if (nextRow[c] === CELL.CRIMSON && prevRow[c] !== CELL.CRIMSON) {
            const k = cellKey(r, c);
            if (!seenKeys.has(k)) {
              seenKeys.add(k);
              surgedCells.push({ r, c, step: surgedCells.length + 1 });
            }
          }
        }
      }
      if (surgedCells.length > 0) {
        if (surgeTimerRef.current) clearTimeout(surgeTimerRef.current);
        surgeSeqRef.current += 1;
        setCrimsonSurge({ cells: surgedCells, key: surgeSeqRef.current });
        surgeTimerRef.current = setTimeout(() => {
          setCrimsonSurge(null);
        }, reducedMotion ? 180 : 720);
      }
    }

    // ACCURATE NEGATIVE AUDIO & HAPTICS: Crimson Landmark Claim ALWAYS triggers playFailure + error haptic!
    const crimsonClaimedThisTurn = nextRivalCount > prevRivalCount;
    if (crimsonClaimedThisTurn) {
      audio?.playFailure?.();
      forceNotificationHaptic('error');
      flashFeedNotice({
        kicker: 'SYMBOL CLAIMED',
        body: 'Red ink reached a symbol. Tap Undo to try another route.',
        color: '#FF5A79',
      }, 3200);
    }

    // Pair lock feedback (suppress celebratory audio/haptics if Crimson simultaneously claimed a symbol!)
    if (nextLockedCount > prevLockedCount) {
      setInspectedAnchor(null);
      const newlyLockedIds = Object.keys(next.lockedPaths || {}).filter((pid) => !prev.lockedPaths?.[pid]);
      if (newlyLockedIds.length > 0) {
        if (!crimsonClaimedThisTurn && next.status === 'playing') {
          audio?.playReveal?.();
          triggerMedium();
        }
        const latestLockedId = newlyLockedIds[newlyLockedIds.length - 1];
        if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
        setLockedPulsePairId(latestLockedId);
        pulseTimerRef.current = setTimeout(() => setLockedPulsePairId(null), 400);

        newlyLockedIds.forEach((lockedId) => {
          const pair = (next.pairs || []).find((p) => p.pairId === lockedId);
          if (!pair) return;
          setRevealedTruths((old) => [
            {
              pairId: pair.pairId,
              glyph: pair.glyph,
              color: pair.color,
              labelA: pair.aLabel,
              labelB: pair.bLabel,
              revelation: pair.revelation,
            },
            ...old.filter((t) => t.pairId !== pair.pairId),
          ]);
          if (pair.isStoryRelation) {
            resolveUnderMapReading?.(pair.aId, pair.bId, null, { settlesDailyStir: !asPuzzle });
          }
        });
      }
    } else if (nextLockedCount < prevLockedCount) {
      // Undo reverted a locked pair
      setRevealedTruths(deriveRevealedTruths(next));
    } else if ((next.toolsUsed || 0) > (prev.toolsUsed || 0)) {
      triggerMedium();
      audio?.playSelect?.();
    } else if ((next.draft?.path?.length || 0) !== (prev.draft?.path?.length || 0) && next.draft) {
      triggerLight();
    }

    // Victory / Board Completion Choreography
    if (prev.status === 'playing' && next.status !== 'playing') {
      setRetryConfirmVisible(false);
      const isFast = fastFinishRef.current;
      fastFinishRef.current = false;
      const delayMs = reducedMotion ? 180 : isFast ? 680 : 900;

      if (next.status === 'mastery') {
        audio?.playVictory?.();
        forceNotificationHaptic('success');

        if (!asPuzzle && (next.difficulty === 'hard' || next.size >= 7)) {
          writeCounterValue(HARD_MASTERY_STORAGE_KEY, readCounterSync(HARD_MASTERY_STORAGE_KEY) + 1);
        }
        const earnedGold = Boolean(next.goldMastery ?? ((next.undosUsed || 0) === 0 && !next.everClaimedLandmark));
        const earnedPurist = Boolean(next.puristBonus ?? (earnedGold && (next.toolsUsed || 0) === 0));
        const parCap = Number(next.parTools ?? (next.size <= 5 ? 1 : next.size === 6 ? 2 : 3));
        const earnedPar = Number(next.toolsUsed || 0) <= parCap;
        if (earnedPar) writeCounterValue(PAR_MASTERY_STORAGE_KEY, readCounterSync(PAR_MASTERY_STORAGE_KEY) + 1);
        recordMasteryStreak(earnedGold);
        if (asPuzzle) {
          recordCaseMastery({
            startedAt: campaignStartedAt,
            caseNumber: gateCaseNumber,
            gold: earnedGold,
            purist: earnedPurist,
            parBonus: earnedPar,
          });
        }
        if (earnedGold) writeCounterValue(FLAWLESS_MASTERY_STORAGE_KEY, readCounterSync(FLAWLESS_MASTERY_STORAGE_KEY) + 1);
        if (earnedPurist) writeCounterValue(PURE_MASTERY_STORAGE_KEY, readCounterSync(PURE_MASTERY_STORAGE_KEY) + 1);
      } else {
        if (!crimsonClaimedThisTurn) {
          audio?.playFailure?.();
          forceNotificationHaptic('error');
        }
      }

      if (asPuzzle && (dailyBonus > 0 || Boolean(next.dailyBonusAppliedLabel))) {
        markDailyBonusConsumed(todayKey);
      }

      if (!asPuzzle && next.status !== 'scarred') {
        clearDailyBonusConsumed();
        recordDailyCompletedDate(todayKey);
        if (next.mode === 'daily') {
          recordDailySizeCompleted(todayKey, next.size);
        }
        const firstStory = (next.pairs || []).find((p) => p.isStoryRelation && next.lockedPaths?.[p.pairId]);
        if (firstStory) {
          resolveUnderMapReading?.(firstStory.aId, firstStory.bId, null, { settlesDailyStir: !asPuzzle });
        } else {
          settleUnderMapDailyStir?.({ dayKey: todayKey });
        }
      }

      if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
      summaryTimerRef.current = setTimeout(() => setSummaryVisible(true), delayMs);
    }

    return true;
  }, [
    asPuzzle,
    audio,
    campaignStartedAt,
    dailyBonus,
    flashFeedNotice,
    gateCaseNumber,
    reducedMotion,
    resolveUnderMapReading,
    settleUnderMapDailyStir,
    todayKey,
  ]);

  const handleStartDrag = useCallback((r, c) => {
    lastDragEnterCellRef.current = cellKey(r, c);
    applyTransition((prev) => startDraftAt(prev, r, c));
  }, [applyTransition]);

  const handleDragEnter = useCallback((r, c) => {
    const ck = cellKey(r, c);
    if (ck === lastDragEnterCellRef.current) return;
    lastDragEnterCellRef.current = ck;
    applyTransition((prev) => extendDraftTo(prev, r, c));
  }, [applyTransition]);

  const handleEndDrag = useCallback(() => {
    lastDragEnterCellRef.current = null;
    applyTransition((prev) => (prev.draft ? cancelDraft(prev) : prev));
  }, [applyTransition]);

  const handleTapCell = useCallback((r, c) => {
    const prev = puzzleRef.current;
    const armedTool = prev.activeTool || null;
    const prevToolsUsed = prev.toolsUsed || 0;
    const prevClaimedCount = Object.keys(prev.claimedByRival || {}).length;
    const changed = applyTransition((cur) => handleCellTap(cur, r, c));

    if (changed && armedTool && (puzzleRef.current.toolsUsed || 0) > prevToolsUsed) {
      const meta = TOOL_META[armedTool];
      const nextClaimedCount = Object.keys(puzzleRef.current.claimedByRival || {}).length;
      const didRescue = armedTool === 'purge' && nextClaimedCount < prevClaimedCount;
      setInspectedAnchor(null);
      triggerToolImpact([{ r, c }], meta?.color || '#F5C463', armedTool, { rescued: didRescue });
    }
  }, [applyTransition, triggerToolImpact]);

  const handleInspectAnchor = useCallback((info) => {
    if (!info?.pair) return;
    setInspectedAnchor(info);
  }, []);

  const handleToolPress = useCallback((toolId) => {
    triggerSelection();
    setInspectedAnchor(null);
    const prev = puzzleRef.current;
    if (toolId === 'freeze' && Number(prev.freezeCooldownLocks || 0) > 0 && prev.status === 'playing') {
      flashFeedNotice({
        kicker: 'FREEZE COOLING DOWN',
        body: 'Connect one more pair to ready Freeze again.',
        color: '#5CE1E6',
      }, 2600);
      return;
    }
    const prevToolsUsed = prev.toolsUsed || 0;
    const changed = applyTransition((cur) => activateTool(cur, toolId));
    if (changed && toolId === 'freeze' && (puzzleRef.current.toolsUsed || 0) > prevToolsUsed) {
      const breachPts = Array.isArray(puzzleRef.current.breaches) && puzzleRef.current.breaches.length > 0
        ? puzzleRef.current.breaches
        : [{ r: Math.floor((puzzleRef.current.size || 5) / 2), c: Math.floor((puzzleRef.current.size || 5) / 2) }];
      triggerToolImpact(breachPts, '#5CE1E6', 'freeze');
    }
  }, [applyTransition, flashFeedNotice, triggerToolImpact]);

  const handleUndo = useCallback(() => {
    triggerSelection();
    setRetryConfirmVisible(false);
    setInspectedAnchor(null);
    if (!puzzleRef.current.canUndo) {
      setRetryConfirmVisible(true);
      return;
    }
    applyTransition((cur) => undoLastMove(cur));
  }, [applyTransition]);

  const executeRetryBoard = useCallback(() => {
    triggerMedium();
    clearTimers();
    removeSavedBoard(storageKeyRef.current);
    setSummaryVisible(false);
    setRetryConfirmVisible(false);
    setInspectedAnchor(null);
    setFeedNotice(null);
    setLockedPulsePairId(null);
    setToolImpact(null);
    setCrimsonSurge(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map: asPuzzle ? map : initialMapRef.current,
      chapter: currentChapter,
      chapterId: asPuzzle ? gateCaseId : '',
      caseNumber: asPuzzle ? gateCaseNumber : todayKey,
      mode: asPuzzle ? 'story' : deskMode,
      difficulty: gridDifficulty,
      seedSalt: practiceSalt,
      dailyBonus: asPuzzle ? dailyBonus : 0,
      storyPerks: asPuzzle ? storyPerks : null,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [asPuzzle, clearTimers, currentChapter, dailyBonus, deskMode, gateCaseId, gateCaseNumber, gridDifficulty, map, practiceSalt, storyPerks, todayKey]);

  const handleSelectDifficulty = useCallback((nextDiff) => {
    if (asPuzzle || nextDiff === gridDifficulty) return;
    triggerSelection();
    clearTimers();
    setGridDifficulty(nextDiff);
    setSummaryVisible(false);
    setRetryConfirmVisible(false);
    setInspectedAnchor(null);
    setFeedNotice(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map: deskMode === 'daily' ? initialMapRef.current : map,
      chapter: currentChapter,
      caseNumber: deskMode === 'daily' ? todayKey : gateCaseNumber,
      mode: deskMode,
      difficulty: nextDiff,
      seedSalt: deskMode === 'daily' ? 0 : practiceSalt,
      dailyBonus: 0,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [asPuzzle, clearTimers, currentChapter, deskMode, gateCaseNumber, gridDifficulty, map, practiceSalt, todayKey]);

  const handleNewPracticeGrid = useCallback(() => {
    triggerSelection();
    clearTimers();
    const nextSalt = practiceSalt + 1;
    setDeskMode('practice');
    setPracticeSalt(nextSalt);
    setSummaryVisible(false);
    setRetryConfirmVisible(false);
    setInspectedAnchor(null);
    setFeedNotice(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map,
      chapter: currentChapter,
      caseNumber: todayKey,
      mode: 'practice',
      difficulty: gridDifficulty,
      seedSalt: nextSalt,
      dailyBonus: 0,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [clearTimers, currentChapter, gridDifficulty, map, practiceSalt, todayKey]);

  const handleFinishScarred = useCallback(() => {
    triggerSelection();
    fastFinishRef.current = true;
    applyTransition((cur) => finishScarredBoard(cur));
  }, [applyTransition]);

  const handleContinueStory = useCallback(async (opts = {}) => {
    const returnToDesk = Boolean(opts && opts.returnToDesk);
    if (continuing || !asPuzzle || !gateCaseNumber) return;
    cancelledHoldRef.current = false;
    setSummaryVisible(false);
    if (!returnToDesk) setContinuing(true);
    setGenError(null);

    const claimedPairIds = Object.keys(puzzle.claimedByRival || {});
    claimedPairIds.forEach((pid) => {
      const pair = (puzzle.pairs || []).find((p) => p.pairId === pid);
      if (pair?.isStoryRelation) {
        recordUnderMapRivalClaim?.(pair.aId, pair.bId, currentChapter);
      }
    });

    const { chapter, subchapter } = parseCaseNumber(gateCaseNumber);
    const nextCase = subchapter >= 3 ? null : formatCaseNumber(chapter, subchapter + 1);
    const nextPathKey = progress?.storyCampaign?.currentPathKey || 'ROOT';
    if (!returnToDesk && nextCase) {
      try {
        const ensured = await game.ensureStoryContent?.(nextCase, nextPathKey, null, null, {
          underMap: map,
          requireFreshUnderMap: true,
        });
        if (cancelledHoldRef.current) return;
        if (ensured && ensured.ok === false) {
          setContinuing(false);
          setGenError('Could not prepare the next scene. Tap to try again.');
          setSummaryVisible(true);
          return;
        }
      } catch (_e) {
        if (cancelledHoldRef.current) return;
        setContinuing(false);
        setGenError('Could not prepare the next scene. Tap to try again.');
        setSummaryVisible(true);
        return;
      }
    }

    const hadRivalLoss = claimedPairIds.length > 0;
    const lockedCountNow = Object.keys(puzzle.lockedPaths || {}).length;
    const earnedGoldNow = Boolean(
      puzzle.status === 'mastery'
      && (puzzle.goldMastery ?? ((puzzle.undosUsed || 0) === 0 && !puzzle.everClaimedLandmark)),
    );
    if (!descentRecordedRef.current) {
      descentRecordedRef.current = true;
      recordUnderMapDescent?.({
        caseNumber: gateCaseNumber,
        hadMisstep: hadRivalLoss || !earnedGoldNow,
        goldMastery: earnedGoldNow,
        used: lockedCountNow > 0 || hadRivalLoss,
      });
    }

    if (asPuzzle && (dailyBonus > 0 || Boolean(puzzle.dailyBonusAppliedLabel))) {
      markDailyBonusConsumed(todayKey);
    }

    removeSavedBoard(storageKeyRef.current);
    const resolvedCaseId = gateCaseId || game.activeCase?.id || getCaseByNumber(gateCaseNumber)?.id || null;
    game.completeLogicPuzzle?.({
      caseId: resolvedCaseId,
      caseNumber: gateCaseNumber,
      mistakes: claimedPairIds.length,
      goldMastery: earnedGoldNow,
    });
    if (returnToDesk) {
      if (typeof navigation.navigate === 'function') navigation.navigate('Desk');
      else navigation.goBack?.();
      return;
    }
    navigation.replace('CaseFile', nextCase ? { caseNumber: nextCase } : undefined);
  }, [
    asPuzzle,
    continuing,
    currentChapter,
    dailyBonus,
    game,
    gateCaseId,
    gateCaseNumber,
    map,
    navigation,
    progress?.storyCampaign?.currentPathKey,
    puzzle.claimedByRival,
    puzzle.dailyBonusAppliedLabel,
    puzzle.everClaimedLandmark,
    puzzle.goldMastery,
    puzzle.lockedPaths,
    puzzle.pairs,
    puzzle.status,
    puzzle.undosUsed,
    recordUnderMapDescent,
    recordUnderMapRivalClaim,
    todayKey,
  ]);

  const handleReturnToDeskFromHold = useCallback(() => {
    triggerSelection();
    cancelledHoldRef.current = true;
    setContinuing(false);
    if (typeof navigation.navigate === 'function') navigation.navigate('Desk');
    else navigation.goBack?.();
  }, [navigation]);

  // Derived progressive-tier state
  const progressionTier = Number(
    puzzle.progressionTier || resolveFallbackTier({ caseNumber: gateCaseNumber, asPuzzle, difficulty: gridDifficulty }),
  );
  const activeTools = useMemo(
    () => resolveTierActiveTools(puzzle, { caseNumber: gateCaseNumber, asPuzzle, difficulty: gridDifficulty }),
    [puzzle, gateCaseNumber, asPuzzle, gridDifficulty],
  );
  const guideHint = useMemo(() => resolveTierGuideHint(puzzle, progressionTier), [puzzle, progressionTier]);

  const lockedCount = Object.keys(puzzle.lockedPaths || {}).length;
  const rivalCount = Object.keys(puzzle.claimedByRival || {}).length;
  const totalPairs = (puzzle.pairs || []).length;
  const canUndo = Boolean(puzzle.canUndo) && puzzle.status === 'playing';
  const awaitingRescue = Boolean(puzzle.awaitingRescueDecision) && puzzle.status === 'playing';
  const hasActiveTools = activeTools.length > 0;

  const deadlock = useMemo(() => (
    typeof gridApi.getDeadlockDetails === 'function'
      ? gridApi.getDeadlockDetails(puzzle)
      : detectDeadlock(puzzle)
  ), [puzzle]);
  const isDeadlocked = Boolean(deadlock?.deadlocked) && puzzle.status === 'playing';

  useEffect(() => {
    if (isDeadlocked && !warnedDeadlockRef.current) {
      warnedDeadlockRef.current = true;
      triggerWarning();
    } else if (!isDeadlocked) {
      warnedDeadlockRef.current = false;
    }
  }, [isDeadlocked]);

  const cleanupPaths = useMemo(() => {
    if (puzzle.status !== 'playing') return null;
    if (typeof gridApi.findContainedCleanupPaths === 'function') {
      const multi = gridApi.findContainedCleanupPaths(puzzle);
      if (Array.isArray(multi) && multi.length > 0) return multi;
    }
    if (typeof findContainedCleanupPath === 'function') {
      const single = findContainedCleanupPath(puzzle);
      if (single) return [single];
    }
    return null;
  }, [puzzle]);

  const handleFastSeal = useCallback(() => {
    if (!Array.isArray(cleanupPaths) || cleanupPaths.length === 0) return;
    triggerSelection();
    fastFinishRef.current = true;
    applyTransition((cur) => {
      if (cur.status !== 'playing') return cur;
      let nextState = cur;
      for (let pIdx = 0; pIdx < cleanupPaths.length; pIdx += 1) {
        const pts = cleanupPaths[pIdx]?.path;
        if (!Array.isArray(pts) || pts.length < 2 || nextState.status !== 'playing') break;
        nextState = startDraftAt(nextState, pts[0].r, pts[0].c);
        for (let i = 1; i < pts.length; i += 1) {
          if (nextState.status !== 'playing' || !nextState.draft) break;
          nextState = extendDraftTo(nextState, pts[i].r, pts[i].c);
        }
      }
      return nextState;
    });
  }, [applyTransition, cleanupPaths]);

  // Only recompute draft preview telegraph when the draft path cells actually change!
  const draftPathKey = useMemo(() => {
    if (!puzzle.draft || !Array.isArray(puzzle.draft.path) || puzzle.draft.path.length < 2) return '';
    return `${puzzle.draft.pairId}:${puzzle.draft.path.map((pt) => `${pt.r},${pt.c}`).join(';')}`;
  }, [puzzle.draft]);

  const previewTelegraph = useMemo(() => {
    if (puzzle.status !== 'playing' || !draftPathKey) return null;
    return computeDraftPreviewTelegraph(puzzle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftPathKey, puzzle.status]);

  const latestTruth = revealedTruths[0] || null;
  const activeToolInfo = puzzle.activeTool ? (TOOL_LABELS[puzzle.activeTool] || TOOL_META[puzzle.activeTool]) : null;
  const sortedSummaryPairs = useMemo(
    () => [...(puzzle.pairs || [])].sort((a, b) => String(a.glyph || '').localeCompare(String(b.glyph || ''))),
    [puzzle.pairs],
  );

  // Quiet 1-line contextual whisper above the board (fixed 28px slot, 0px layout shift!)
  const whisperText = useMemo(() => {
    if (puzzle.status === 'mastery') return 'All paths sealed.';
    if (puzzle.status === 'scarred') return 'Crimson reached the symbols first.';
    if (awaitingRescue) return 'Tap Purge to rescue a symbol, or Finish below.';
    if (lockedCount === 0) return guideHint;
    if (puzzle.rivalFrozenTurns > 0) {
      return `Red ink frozen · ${lockedCount} of ${totalPairs} paths linked`;
    }
    return `${lockedCount} of ${totalPairs} paths linked`;
  }, [awaitingRescue, guideHint, lockedCount, puzzle.rivalFrozenTurns, puzzle.status, totalPairs]);

  // Hero tactile board sizing: expands generously (~65-70% of viewport) especially on Tier 1!
  const reservedChromeH = 48 + (!asPuzzle ? 44 : 0) + 38 + 86 + (hasActiveTools ? 64 : 12) + 56;
  const boardSize = Math.max(
    240,
    Math.min(
      Math.floor(width - 36),
      Math.floor(height - reservedChromeH),
      384,
    ),
  );

  // Concise tier-aware 3-line guide rows for the `?` sheet
  const guideRows = useMemo(() => {
    const rows = [
      {
        icon: 'vector-polyline',
        color: '#F5C463',
        title: 'Connect Matching Symbols',
        body: 'Drag from one glowing brass seal to its twin without crossing lines.',
      },
      {
        icon: 'wall',
        color: '#B8A894',
        title: 'Stone Walls',
        body: 'Solid blocks you must route around.',
      },
    ];
    if (progressionTier >= 2) {
      rows.push({
        icon: 'flare',
        color: '#FF5A79',
        title: 'Red Ink & Freeze',
        body: progressionTier === 2
          ? 'Red ink spreads 1 tile after each lock. Wall it off, or tap Freeze to pause it.'
          : 'Red ink spreads along numbered arrows. Wall it off or tap Freeze to stall it.',
      });
    }
    if (progressionTier >= 3) {
      rows.push({
        icon: 'bridge',
        color: '#F5C463',
        title: 'Bridge Overpass',
        body: 'Tap Bridge on any straight pipe so another path can cross right over it.',
      });
    }
    if (progressionTier >= 4) {
      rows.push({
        icon: 'fire',
        color: '#C4B5FD',
        title: 'Clear & Purge',
        body: 'Clear removes a stone wall. Purge wipes red ink, stuns a breach, or rescues a claimed symbol.',
      });
    }
    return rows;
  }, [progressionTier]);

  const showFastSealBtn = Array.isArray(cleanupPaths) && cleanupPaths.length > 0 && puzzle.status === 'playing' && !awaitingRescue;
  const showSummaryBtn = puzzle.status !== 'playing';

  return (
    <ScreenSurface style={styles.surface}>
      <View style={styles.screenRoot}>
        {/* 1. Minimal Warm Espresso-Walnut Top Bar (48px) */}
        <View style={styles.topBar}>
          <Pressable
            testID="undermap-back-btn"
            onPress={() => {
              triggerSelection();
              navigation.goBack();
            }}
            style={({ pressed }) => [styles.topIconBtn, pressed && styles.pressedFade]}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <MaterialCommunityIcons name="arrow-left" size={22} color="#F6ECDB" />
          </Pressable>

          <Text style={styles.screenTitle} numberOfLines={1}>The Under-Map</Text>

          <View style={styles.topRightActions}>
            <Pressable
              testID="header-undo-btn"
              onPress={handleUndo}
              disabled={!canUndo && lockedCount === 0 && (puzzle.toolsUsed || 0) === 0}
              style={({ pressed }) => [
                styles.topIconBtn,
                !canUndo && lockedCount === 0 && (puzzle.toolsUsed || 0) === 0 && styles.iconDisabled,
                pressed && styles.pressedFade,
              ]}
              accessibilityRole="button"
              accessibilityLabel={canUndo ? 'Undo last move' : 'Reset board'}
            >
              <MaterialCommunityIcons name="undo-variant" size={21} color="#E8D8BE" />
            </Pressable>

            <Pressable
              testID="undermap-legend-btn"
              onPress={() => {
                triggerSelection();
                setLegendVisible(true);
              }}
              style={({ pressed }) => [styles.topIconBtn, pressed && styles.pressedFade]}
              accessibilityRole="button"
              accessibilityLabel="How to play"
            >
              <MaterialCommunityIcons name="help-circle-outline" size={21} color="#E3B462" />
            </Pressable>
          </View>
        </View>

        {/* Daily / Practice ONLY: Sleek Warm-Brass Standard | Hard Segmented Toggle */}
        {!asPuzzle ? (
          <View style={styles.diffRow}>
            <View style={styles.diffTrack}>
              <Pressable
                testID="difficulty-standard"
                onPress={() => handleSelectDifficulty('standard')}
                accessibilityRole="button"
                accessibilityLabel="Standard map"
                accessibilityState={{ selected: gridDifficulty === 'standard' }}
                style={[styles.diffBtn, gridDifficulty === 'standard' && styles.diffBtnActive]}
              >
                <Text style={[styles.diffText, gridDifficulty === 'standard' && styles.diffTextActive]}>
                  Standard
                </Text>
              </Pressable>
              <Pressable
                testID="difficulty-hard"
                onPress={() => handleSelectDifficulty('hard')}
                accessibilityRole="button"
                accessibilityLabel="Hard map"
                accessibilityState={{ selected: gridDifficulty === 'hard' }}
                style={[styles.diffBtn, gridDifficulty === 'hard' && styles.diffBtnActive]}
              >
                <Text style={[styles.diffText, gridDifficulty === 'hard' && styles.diffTextActive]}>
                  Hard
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* 2. Quiet Contextual Whisper (Fixed 38px 2-line slot, 0px layout shift!) */}
        <View style={styles.whisperSlot}>
          <Text testID="undermap-whisper" style={styles.whisperText} numberOfLines={2}>
            {whisperText}
          </Text>
        </View>

        {/* 3. Hero Tactile Nocturnal Map Board (~65-70% of viewport!) */}
        <View style={styles.stageWrap}>
          <UnderMapBoard
            puzzle={puzzle}
            boardSize={boardSize}
            colorBlindMode={colorBlindMode}
            reducedMotion={reducedMotion}
            celebrateMastery={puzzle.status === 'mastery'}
            previewTelegraph={previewTelegraph}
            lockedPulsePairId={lockedPulsePairId}
            toolImpact={toolImpact}
            crimsonSurge={crimsonSurge}
            blockedAnchorCells={isDeadlocked ? (deadlock?.blockedAnchorCells || []) : []}
            onStartDrag={handleStartDrag}
            onDragEnter={handleDragEnter}
            onEndDrag={handleEndDrag}
            onCellTap={handleTapCell}
            onInspectAnchor={handleInspectAnchor}
          />
        </View>

        {/* Clean Fixed-Height Bottom Area (0px jolt!) */}
        <View style={styles.bottomArea}>
          {/* Progressive Tactile Brass Tool Buttons - ONLY render tools active in current tier! */}
          {hasActiveTools ? (
            <View testID="undermap-tool-tray" style={[styles.toolTray, activeTools.length > 2 && styles.toolTrayCompact]}>
              {activeTools.map((tid) => {
                const info = TOOL_LABELS[tid] || {
                  label: TOOL_META[tid]?.label || tid,
                  icon: TOOL_META[tid]?.icon || 'toolbox-outline',
                  color: TOOL_META[tid]?.color || '#F5C463',
                };
                const charges = Number(puzzle.tools?.[tid] || 0);
                const armed = puzzle.activeTool === tid;
                const onFreezeCooldown = tid === 'freeze' && Number(puzzle.freezeCooldownLocks || 0) > 0 && puzzle.status === 'playing';
                const disabled = (!onFreezeCooldown && charges <= 0) || puzzle.status !== 'playing';
                const compactFour = activeTools.length > 2;
                const iconColor = armed ? BRASS_INK : disabled || onFreezeCooldown ? '#7D7265' : info.color;
                return (
                  <Pressable
                    key={tid}
                    testID={`tool-btn-${tid}`}
                    onPress={() => handleToolPress(tid)}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel={`${info.label}, ${charges} left`}
                    accessibilityState={{ disabled: disabled || onFreezeCooldown, selected: armed }}
                    style={({ pressed }) => [
                      styles.toolBtn,
                      compactFour && styles.toolBtnCompact,
                      armed && styles.toolBtnArmed,
                      (disabled || onFreezeCooldown) && styles.toolBtnDisabled,
                      pressed && !disabled && styles.pressedFade,
                    ]}
                  >
                    {compactFour ? (
                      <>
                        <View style={styles.toolCompactTop}>
                          <MaterialCommunityIcons name={info.icon} size={16} color={iconColor} />
                          <Text
                            style={[
                              styles.toolCompactCount,
                              armed && styles.toolBtnLabelArmed,
                              (disabled || onFreezeCooldown) && styles.toolBtnLabelDisabled,
                            ]}
                            numberOfLines={1}
                          >
                            {onFreezeCooldown ? '1L' : String(charges)}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.toolCompactLabel,
                            armed && styles.toolBtnLabelArmed,
                            (disabled || onFreezeCooldown) && styles.toolBtnLabelDisabled,
                          ]}
                          numberOfLines={1}
                        >
                          {info.label}
                        </Text>
                      </>
                    ) : (
                      <>
                        <MaterialCommunityIcons name={info.icon} size={18} color={iconColor} />
                        <Text
                          style={[
                            styles.toolBtnLabel,
                            armed && styles.toolBtnLabelArmed,
                            (disabled || onFreezeCooldown) && styles.toolBtnLabelDisabled,
                          ]}
                          numberOfLines={1}
                        >
                          {onFreezeCooldown ? `${info.label} · 1` : `${info.label} · ${charges}`}
                        </Text>
                      </>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Warm Dark-Espresso Truth / Guidance Strip (Fixed height, subtle brass top line) */}
          {activeToolInfo ? (
            <View style={[styles.truthStrip, styles.truthStripActive]}>
              <Text style={styles.truthKicker}>{activeToolInfo.label.toUpperCase()} READY</Text>
              <Text style={styles.truthBody} numberOfLines={2}>
                {activeToolInfo.hint || TOOL_META[puzzle.activeTool]?.shortDesc || 'Tap a highlighted street.'}
              </Text>
            </View>
          ) : awaitingRescue ? (
            <View testID="undermap-rescue-window" style={[styles.truthStrip, styles.truthStripDanger]}>
              <View style={styles.truthInlineRow}>
                <View style={styles.truthInlineCopy}>
                  <Text style={[styles.truthKicker, { color: '#FF8095' }]}>LAST CHANCE</Text>
                  <Text style={styles.truthBody} numberOfLines={2}>
                    Tap Purge on a claimed symbol, or finish now.
                  </Text>
                </View>
                <Pressable
                  testID="finish-scarred-btn"
                  onPress={handleFinishScarred}
                  style={styles.inlineGhostBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Finish"
                >
                  <Text style={styles.inlineGhostText}>Finish</Text>
                </Pressable>
              </View>
            </View>
          ) : isDeadlocked ? (
            <View testID="undermap-deadlock-card" style={[styles.truthStrip, styles.truthStripDanger]}>
              <View style={styles.truthInlineRow}>
                <View style={styles.truthInlineCopy}>
                  <Text style={[styles.truthKicker, { color: '#FF8095' }]}>PATH BLOCKED</Text>
                  <Text style={styles.truthBody} numberOfLines={2}>
                    {Array.isArray(deadlock?.usableRescueTools) && deadlock.usableRescueTools.length > 0
                      ? `Undo a pipe, or use ${deadlock.usableRescueTools.map((t) => TOOL_LABELS[t]?.label || t).join(' / ')}.`
                      : 'A symbol is cut off. Tap Undo or Reset to try another route.'}
                  </Text>
                </View>
                <Pressable
                  onPress={executeRetryBoard}
                  style={styles.inlineGhostBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Reset board"
                >
                  <Text style={styles.inlineGhostText}>Reset</Text>
                </Pressable>
              </View>
            </View>
          ) : feedNotice ? (
            <View style={styles.truthStrip}>
              <Text style={[styles.truthKicker, { color: feedNotice.color || '#E3B462' }]} numberOfLines={1}>
                {feedNotice.kicker}
              </Text>
              <Text style={styles.truthBody} numberOfLines={2}>{feedNotice.body}</Text>
            </View>
          ) : inspectedAnchor ? (
            <View testID="inspected-anchor-card" style={styles.truthStrip}>
              <Text style={styles.truthKicker} numberOfLines={1}>
                {inspectedAnchor.end === 'a' ? inspectedAnchor.pair.aLabel : inspectedAnchor.pair.bLabel}
              </Text>
              <Text style={styles.truthBody} numberOfLines={2}>
                {truncateWords(
                  (inspectedAnchor.end === 'a' ? inspectedAnchor.pair.aDetail : inspectedAnchor.pair.bDetail)
                    || `Connect to ${inspectedAnchor.end === 'a' ? inspectedAnchor.pair.bLabel : inspectedAnchor.pair.aLabel}.`,
                  132,
                )}
              </Text>
            </View>
          ) : latestTruth ? (
            <Pressable
              testID="surfaced-truth-banner"
              onPress={() => {
                if (String(latestTruth.revelation || '').trim().length > 88) setExpandedTruth(latestTruth);
              }}
              style={styles.truthStrip}
              accessibilityRole="button"
              accessibilityLabel="Uncovered truth"
            >
              <Text style={styles.truthKicker} numberOfLines={1}>
                {latestTruth.labelA} · {latestTruth.labelB}
              </Text>
              <Text style={styles.truthBody} numberOfLines={2}>
                {truncateWords(latestTruth.revelation, 88)}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.truthStrip}>
              <Text style={styles.truthKicker}>MARDEN UNDER-MAP</Text>
              <Text style={styles.truthBody} numberOfLines={2}>
                Drag from any glowing symbol to its match.
              </Text>
            </View>
          )}

          {/* Fixed-Height Action Slot (Prevents any layout jolt when Fast-Seal or Summary appears!) */}
          <View style={styles.actionSlot}>
            {showFastSealBtn ? (
              <Pressable
                testID="fast-seal-final-btn"
                onPress={handleFastSeal}
                style={({ pressed }) => [styles.brassBtnWrap, pressed && styles.pressedFade]}
                accessibilityRole="button"
                accessibilityLabel={cleanupPaths.length > 1 ? `Seal Remaining (${cleanupPaths.length})` : 'Seal Final Path'}
              >
                <LinearGradient
                  colors={[BRASS_START, BRASS_END]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.brassBtnGrad}
                >
                  <Text style={styles.brassBtnText}>
                    {cleanupPaths.length > 1 ? `Seal Remaining (${cleanupPaths.length})` : 'Seal Final Path'}
                  </Text>
                </LinearGradient>
              </Pressable>
            ) : showSummaryBtn ? (
              <Pressable
                onPress={() => setSummaryVisible(true)}
                style={({ pressed }) => [styles.brassBtnWrap, pressed && styles.pressedFade]}
                accessibilityRole="button"
                accessibilityLabel="View uncovered truths"
              >
                <LinearGradient
                  colors={[BRASS_START, BRASS_END]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.brassBtnGrad}
                >
                  <Text style={styles.brassBtnText}>View Uncovered Truths</Text>
                </LinearGradient>
              </Pressable>
            ) : (
              <View style={styles.quietFooterRow}>
                <Pressable
                  testID="header-retry-btn"
                  onPress={() => {
                    triggerSelection();
                    if (lockedCount === 0 && (puzzle.toolsUsed || 0) === 0) {
                      executeRetryBoard();
                    } else {
                      setRetryConfirmVisible(true);
                    }
                  }}
                  style={styles.quietFooterBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Reset map"
                >
                  <Text style={styles.quietFooterText}>Reset Map</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>

        {/* Super Concise Tier-Aware `?` Visual Guide Modal */}
        <Modal
          visible={legendVisible}
          transparent
          animationType={reducedMotion ? 'none' : 'fade'}
          onRequestClose={() => setLegendVisible(false)}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setLegendVisible(false)}>
            <View testID="undermap-legend-modal" style={styles.walnutCard} onStartShouldSetResponder={() => true}>
              <View style={styles.cardTopAccent} />
              <Text style={styles.cardKicker}>FIELD GUIDE</Text>
              <Text style={styles.cardTitle}>How This Map Works</Text>
              <View style={styles.guideList}>
                {guideRows.map((row) => (
                  <View key={row.title} style={styles.guideRow}>
                    <View style={[styles.guideIconWrap, { borderColor: `${row.color}55` }]}>
                      <MaterialCommunityIcons name={row.icon} size={18} color={row.color} />
                    </View>
                    <View style={styles.guideCopy}>
                      <Text style={styles.guideRowTitle}>{row.title}</Text>
                      <Text style={styles.guideRowBody}>{row.body}</Text>
                    </View>
                  </View>
                ))}
              </View>
              <Pressable
                onPress={() => setLegendVisible(false)}
                style={({ pressed }) => [styles.brassBtnWrap, pressed && styles.pressedFade]}
                accessibilityRole="button"
                accessibilityLabel="Close guide"
              >
                <LinearGradient colors={[BRASS_START, BRASS_END]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.brassBtnGrad}>
                  <Text style={styles.brassBtnText}>Got It</Text>
                </LinearGradient>
              </Pressable>
            </View>
          </Pressable>
        </Modal>

        {/* Full Truth Reader Modal (only when player taps a long truth) */}
        <Modal
          visible={Boolean(expandedTruth)}
          transparent
          animationType={reducedMotion ? 'none' : 'fade'}
          onRequestClose={() => setExpandedTruth(null)}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setExpandedTruth(null)}>
            <View style={styles.walnutCard} onStartShouldSetResponder={() => true}>
              <View style={styles.cardTopAccent} />
              <Text style={styles.cardKicker}>UNCOVERED CONNECTION</Text>
              <Text style={styles.cardTitle}>
                {expandedTruth?.labelA} · {expandedTruth?.labelB}
              </Text>
              <Text style={styles.expandedBody}>{expandedTruth?.revelation}</Text>
              <Pressable
                onPress={() => setExpandedTruth(null)}
                style={({ pressed }) => [styles.brassBtnWrap, pressed && styles.pressedFade]}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <LinearGradient colors={[BRASS_START, BRASS_END]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.brassBtnGrad}>
                  <Text style={styles.brassBtnText}>Close</Text>
                </LinearGradient>
              </Pressable>
            </View>
          </Pressable>
        </Modal>

        {/* Clean Warm Tactile Summary Card (Zero Medal/Purist/Par Jargon Walls!) */}
        <Modal
          visible={summaryVisible}
          transparent
          animationType={reducedMotion ? 'none' : 'fade'}
          onRequestClose={() => setSummaryVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View testID="descent-summary-card" style={styles.summaryCard}>
              <View style={styles.cardTopAccent} />
              <Text style={styles.cardKicker}>
                {puzzle.status === 'mastery' ? 'ALL PATHS CONNECTED' : 'MAP CLOSED'}
              </Text>
              <Text style={styles.cardTitle}>
                {puzzle.status === 'mastery'
                  ? 'Every connection held.'
                  : rivalCount > 0
                    ? 'Red ink reached the symbols first.'
                    : 'District mapped.'}
              </Text>

              <ScrollView
                testID="summary-truth-scroll"
                style={styles.summaryScroll}
                contentContainerStyle={styles.summaryScrollContent}
                showsVerticalScrollIndicator
              >
                {sortedSummaryPairs.map((pair) => {
                  const claimed = Boolean(puzzle.claimedByRival?.[pair.pairId]);
                  return (
                    <View
                      key={pair.pairId}
                      testID={`summary-truth-pair-${pair.glyph}`}
                      style={[styles.summaryTruthRow, claimed && styles.summaryTruthRowClaimed]}
                    >
                      <Text style={styles.summaryPairHead}>
                        {pair.aLabel} · {pair.bLabel}
                      </Text>
                      <Text style={styles.summaryTruthBody}>
                        {claimed
                          ? 'Crimson ink claimed this symbol before the path closed.'
                          : pair.revelation}
                      </Text>
                    </View>
                  );
                })}
              </ScrollView>

              {genError ? <Text style={styles.genError}>{genError}</Text> : null}

              <View style={styles.summaryActions}>
                {asPuzzle ? (
                  <>
                    <Pressable
                      onPress={() => handleContinueStory()}
                      disabled={continuing}
                      style={({ pressed }) => [styles.brassBtnWrap, continuing && { opacity: 0.6 }, pressed && styles.pressedFade]}
                      accessibilityRole="button"
                      accessibilityLabel="Continue Story"
                    >
                      <LinearGradient colors={[BRASS_START, BRASS_END]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.brassBtnGrad}>
                        <Text style={styles.brassBtnText}>
                          {continuing ? 'Opening next scene…' : 'Continue Story →'}
                        </Text>
                      </LinearGradient>
                    </Pressable>
                    <View style={styles.summarySecondaryRow}>
                      <Pressable
                        onPress={executeRetryBoard}
                        disabled={continuing}
                        style={styles.quietFooterBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Replay Map"
                      >
                        <Text style={styles.quietFooterText}>Replay Map</Text>
                      </Pressable>
                      <Pressable
                        testID="summary-return-desk-btn"
                        onPress={() => handleContinueStory({ returnToDesk: true })}
                        disabled={continuing}
                        style={styles.quietFooterBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Return to Desk"
                      >
                        <Text style={styles.quietFooterText}>Return to Desk</Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <>
                    <Pressable
                      onPress={rivalCount > 0 ? executeRetryBoard : handleNewPracticeGrid}
                      style={({ pressed }) => [styles.brassBtnWrap, pressed && styles.pressedFade]}
                      accessibilityRole="button"
                      accessibilityLabel={rivalCount > 0 ? 'Try Again' : 'New Map'}
                    >
                      <LinearGradient colors={[BRASS_START, BRASS_END]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.brassBtnGrad}>
                        <Text style={styles.brassBtnText}>
                          {rivalCount > 0 ? 'Try Again' : 'New Map →'}
                        </Text>
                      </LinearGradient>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setSummaryVisible(false);
                        navigation.goBack();
                      }}
                      style={styles.quietFooterBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Return to Desk"
                    >
                      <Text style={styles.quietFooterText}>Return to Desk</Text>
                    </Pressable>
                  </>
                )}
              </View>
            </View>
          </View>
        </Modal>

        {/* Centered Dimmed Reset Confirmation */}
        {retryConfirmVisible ? (
          <View style={styles.confirmBackdrop} pointerEvents="auto">
            <View testID="retry-confirm-bar" style={styles.walnutCard}>
              <View style={styles.cardTopAccent} />
              <Text style={styles.cardKicker}>RESET MAP</Text>
              <Text style={styles.confirmBody}>Clear your pipes and start this map over?</Text>
              <View style={styles.confirmActions}>
                <Pressable
                  onPress={() => {
                    triggerSelection();
                    setRetryConfirmVisible(false);
                  }}
                  style={styles.inlineGhostBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                >
                  <Text style={styles.inlineGhostText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={executeRetryBoard}
                  style={styles.confirmResetBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Reset Map"
                >
                  <Text style={styles.confirmResetText}>Reset</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}

        <DescentHold
          active={continuing}
          reducedMotion={reducedMotion}
          onReturnToDesk={handleReturnToDeskFromHold}
        />
      </View>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: {
    flex: 1,
    paddingHorizontal: 0,
    paddingVertical: 0,
    backgroundColor: '#100D0A',
  },
  screenRoot: {
    flex: 1,
    backgroundColor: '#100D0A',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 10,
  },
  pressedFade: {
    opacity: 0.78,
  },
  topBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDisabled: {
    opacity: 0.34,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  screenTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.secondaryBold,
    fontSize: 20,
    color: '#F6ECDB',
    letterSpacing: 0.3,
  },
  diffRow: {
    alignItems: 'center',
    marginTop: 2,
    marginBottom: 4,
  },
  diffTrack: {
    flexDirection: 'row',
    backgroundColor: '#1A1511',
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.24)',
    gap: 4,
  },
  diffBtn: {
    minHeight: 36,
    minWidth: 96,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  diffBtnActive: {
    backgroundColor: '#2B2219',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.5)',
  },
  diffText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13,
    color: '#9C8F7E',
  },
  diffTextActive: {
    color: '#F5C463',
  },
  whisperSlot: {
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  whisperText: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 17,
    color: '#D2C8B9',
    textAlign: 'center',
  },
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomArea: {
    gap: 10,
    paddingTop: 6,
  },
  toolTray: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  toolTrayCompact: {
    gap: 7,
  },
  toolBtn: {
    flex: 1,
    maxWidth: 164,
    height: 48,
    borderRadius: 13,
    backgroundColor: '#1E1914',
    borderWidth: 1.2,
    borderColor: 'rgba(241, 197, 114, 0.34)',
    borderTopColor: 'rgba(245, 222, 165, 0.42)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  toolBtnCompact: {
    maxWidth: 100,
    height: 50,
    flexDirection: 'column',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 5,
  },
  toolCompactTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  toolCompactCount: {
    fontFamily: FONTS.monoBold,
    fontSize: 11.5,
    color: '#F5C463',
  },
  toolCompactLabel: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 11,
    lineHeight: 13,
    color: '#F6ECDB',
    textAlign: 'center',
  },
  toolBtnArmed: {
    backgroundColor: '#E3B462',
    borderColor: '#FFF0C7',
  },
  toolBtnDisabled: {
    opacity: 0.42,
    borderColor: 'rgba(241, 197, 114, 0.14)',
  },
  toolBtnLabel: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13.5,
    color: '#F6ECDB',
  },
  toolBtnLabelArmed: {
    color: BRASS_INK,
    fontFamily: FONTS.primaryBold,
  },
  toolBtnLabelDisabled: {
    color: '#8C8072',
  },
  truthStrip: {
    height: 76,
    borderRadius: 14,
    backgroundColor: '#181410',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.22)',
    borderTopColor: 'rgba(241, 197, 114, 0.36)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
    gap: 3,
  },
  truthStripActive: {
    borderColor: 'rgba(245, 196, 99, 0.56)',
    backgroundColor: '#211B14',
  },
  truthStripDanger: {
    borderColor: 'rgba(212, 66, 82, 0.6)',
    backgroundColor: '#251215',
  },
  truthInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  truthInlineCopy: {
    flex: 1,
    gap: 2,
  },
  truthKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: '#E3B462',
  },
  truthBody: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 18,
    color: '#F2E7D5',
  },
  actionSlot: {
    height: 48,
    justifyContent: 'center',
  },
  brassBtnWrap: {
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  },
  brassBtnGrad: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 246, 220, 0.45)',
  },
  brassBtnText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 15,
    letterSpacing: 0.3,
    color: BRASS_INK,
  },
  quietFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietFooterBtn: {
    minHeight: 40,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietFooterText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13,
    color: '#A89B8B',
  },
  inlineGhostBtn: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.34)',
    backgroundColor: 'rgba(241, 197, 114, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineGhostText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13,
    color: '#F6ECDB',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 8, 6, 0.84)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  confirmBackdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 80,
    backgroundColor: 'rgba(10, 8, 6, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  walnutCard: {
    width: '100%',
    maxWidth: 368,
    borderRadius: 18,
    backgroundColor: '#1C1712',
    borderWidth: 1.2,
    borderColor: 'rgba(241, 197, 114, 0.38)',
    padding: 20,
    gap: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.72,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 20,
  },
  summaryCard: {
    width: '100%',
    maxWidth: 376,
    maxHeight: '86%',
    borderRadius: 18,
    backgroundColor: '#1C1712',
    borderWidth: 1.2,
    borderColor: 'rgba(241, 197, 114, 0.42)',
    padding: 20,
    gap: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.75,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 12 },
    elevation: 22,
  },
  cardTopAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: 'rgba(245, 196, 99, 0.58)',
  },
  cardKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.6,
    color: '#E3B462',
  },
  cardTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 22,
    lineHeight: 27,
    color: '#F6ECDB',
  },
  guideList: {
    gap: 12,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  guideIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: '#14100C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideCopy: {
    flex: 1,
    gap: 2,
  },
  guideRowTitle: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 14,
    color: '#F6ECDB',
  },
  guideRowBody: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#C7BBA8',
  },
  expandedBody: {
    fontFamily: FONTS.primary,
    fontSize: 15,
    lineHeight: 22,
    color: '#EFE4CE',
  },
  summaryScroll: {
    maxHeight: 290,
  },
  summaryScrollContent: {
    gap: 10,
    paddingBottom: 6,
  },
  summaryTruthRow: {
    borderRadius: 12,
    backgroundColor: '#14100C',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.2)',
    padding: 12,
    gap: 4,
  },
  summaryTruthRowClaimed: {
    borderColor: 'rgba(212, 66, 82, 0.44)',
    backgroundColor: '#211013',
  },
  summaryPairHead: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1,
    color: '#E3B462',
  },
  summaryTruthBody: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    lineHeight: 20,
    color: '#F2E7D5',
  },
  summaryActions: {
    gap: 6,
    marginTop: 4,
  },
  summarySecondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  confirmBody: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    lineHeight: 21,
    color: '#EFE4CE',
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  confirmResetBtn: {
    minHeight: 38,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: '#A62B2B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmResetText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 13.5,
    color: '#FFFDF5',
  },
  genError: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    color: '#FF8095',
    textAlign: 'center',
  },
  holdOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 90,
    backgroundColor: 'rgba(10, 8, 6, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  holdCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: 'rgba(241, 197, 114, 0.38)',
    backgroundColor: '#1C1712',
    padding: 24,
    alignItems: 'center',
    gap: 12,
    overflow: 'hidden',
  },
  holdTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: BRASS_START,
  },
  holdIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.45)',
    backgroundColor: 'rgba(241, 197, 114, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2,
    color: '#E3B462',
  },
  holdLine: {
    fontFamily: FONTS.secondaryItalic || FONTS.primary,
    fontSize: 15.5,
    lineHeight: 22,
    color: '#F6ECDB',
    textAlign: 'center',
  },
  holdDeskBtn: {
    marginTop: 6,
    minHeight: 40,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdDeskText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13,
    color: '#A89B8B',
  },
});
