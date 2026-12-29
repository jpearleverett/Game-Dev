/**
 * UnderMapScreen - Pack 1 "Alabaster & Rain" 3D Isometric Pipe Investigation.
 *
 * Visual Aesthetic: Monument Valley x Hitman GO
 *  - Full-bleed coastal twilight mist sky (#394A5A -> #6D8599 -> #B8C8D5).
 *  - Whisper-minimal ivory top header (< back, Playfair title, rotate 3D, undo, guide).
 *  - Center real-time Three.js carved alabaster diorama with 90-deg orbit & gyro tilt.
 *  - Progressive 4-tier learning curve:
 *      Tier 1 (001A): 0 breaches, 0 tools - pure sculptural glowing pipes + pair dots.
 *      Tier 2 (001B): 1 slow breach (1 tile/move) + ONE Freeze pill.
 *      Tier 3 (002+ / Daily Standard): Adds Bridge arched aqueducts (Freeze + Bridge).
 *      Tier 4 (Daily Hard 7x7): Full 4-tool sandbox + Signal Relays (Bridge, Clear, Freeze, Purge).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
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
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import AtmosphereLayer from '../components/AtmosphereLayer';
import UnderMapBoard from '../components/UnderMapBoard';
import { ALABASTER_ASSETS } from '../assets/alabasterAssets';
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
  handleCellTap,
  restorePuzzleState,
  serializePuzzleState,
  startDraftAt,
  undoLastMove,
} from '../utils/underMapGrid';
import * as gridApi from '../utils/underMapGrid';
import { FONTS } from '../constants/typography';

const IVORY_PAPER = '#FDFBF7';
const CHARCOAL_INK = '#1F2224';
const SLATE_INK = '#525B63';
const CRIMSON_WAX = '#B22A2A';
const AMBER_GOLD = '#C89228';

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
  freeze: { label: 'Freeze', icon: 'snowflake', color: '#2B8F8A', hint: 'Tap to pause red ink for 1 move.' },
  bridge: { label: 'Bridge', icon: 'bridge', color: '#B07B1A', hint: 'Tap a straight channel to raise an alabaster arch over it.' },
  clear: { label: 'Clear', icon: 'pickaxe', color: '#C06E18', hint: 'Tap any stone tower to open a passage.' },
  purge: { label: 'Purge', icon: 'fire', color: '#7C4DBC', hint: 'Tap red ink, a breach spire, or a claimed monument to clear it.' },
};

function HairlineHeaderIcon({ kind, color = 'rgba(247,243,234,0.88)', size = 22 }) {
  if (kind === 'back') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M15 5.5L8.5 12L15 18.5" stroke={color} strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (kind === 'rotate') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M19.5 10.5A7.5 7.5 0 0 0 6.8 6.8L5 8.5" stroke={color} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M5 4.5V8.5H9" stroke={color} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M4.5 13.5A7.5 7.5 0 0 0 17.2 17.2L19 15.5" stroke={color} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M19 19.5V15.5H15" stroke={color} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (kind === 'undo') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M9.5 6.5L5.5 10.5L9.5 14.5" stroke={color} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M6 10.5H15.2A4.3 4.3 0 0 1 15.2 19H11.5" stroke={color} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="8.5" stroke={color} strokeWidth={1.25} />
      <Path d="M9.6 9.6A2.5 2.5 0 0 1 14.4 10.3C14.4 11.9 12 12.2 12 13.8" stroke={color} strokeWidth={1.3} strokeLinecap="round" />
      <Circle cx="12" cy="16.5" r="0.85" fill={color} />
    </Svg>
  );
}

/**
 * Custom 1.55px hairline bronze architectural SVGs matching ref_alabaster_undermap_hard:
 * Bridge (Roman stone arch), Clear (delicate sweeping broom), Freeze (6-point crystal), Purge (crossed flame).
 */
function HairlineToolIcon({ toolId, color = '#8E7550', size = 30 }) {
  if (toolId === 'bridge') {
    return (
      <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
        <Path d="M3.5 9H24.5" stroke={color} strokeWidth={1.55} strokeLinecap="round" />
        <Path d="M4.5 11.8H23.5" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
        <Path d="M5 9V21.5H9.5V16.6C9.5 14 11.5 12.2 14 12.2C16.5 12.2 18.5 14 18.5 16.6V21.5H23V9" stroke={color} strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (toolId === 'clear') {
    return (
      <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
        <Line x1="22" y1="6" x2="14.2" y2="14" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
        <Path d="M12 12.4L16 16.4L11.4 22C9.2 21.2 7.2 19.5 6 17.3L12 12.4Z" stroke={color} strokeWidth={1.55} strokeLinejoin="round" />
        <Line x1="11" y1="16.8" x2="8.5" y2="19.8" stroke={color} strokeWidth={1.3} strokeLinecap="round" />
        <Line x1="13.2" y1="18.2" x2="10.6" y2="21" stroke={color} strokeWidth={1.3} strokeLinecap="round" />
        <Path d="M6.5 11.2C7.4 9.8 9 9.1 10.6 9.5" stroke={color} strokeWidth={1.25} strokeLinecap="round" />
      </Svg>
    );
  }
  if (toolId === 'freeze') {
    return (
      <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
        <Line x1="14" y1="3.8" x2="14" y2="24.2" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        <Line x1="5.2" y1="8.9" x2="22.8" y2="19.1" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        <Line x1="22.8" y1="8.9" x2="5.2" y2="19.1" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        <Path d="M11.3 6.5L14 9L16.7 6.5" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M11.3 21.5L14 19L16.7 21.5" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M6.8 12.4L9.7 11.3L8.9 8.4" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M21.2 15.6L18.3 16.7L19.1 19.6" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <Path d="M14 4.8C14 4.8 20.2 10 20.2 15.4C20.2 19 17.4 21.6 14 21.6C10.6 21.6 7.8 19 7.8 15.4C7.8 12.8 9.6 10.1 11.3 8.6C11.3 10.2 12.2 11.3 13 11.6C12.7 9.2 13.3 6.5 14 4.8Z" stroke={color} strokeWidth={1.55} strokeLinejoin="round" />
      <Line x1="10.8" y1="15" x2="17.2" y2="21.4" stroke={color} strokeWidth={1.45} strokeLinecap="round" />
      <Line x1="17.2" y1="15" x2="10.8" y2="21.4" stroke={color} strokeWidth={1.45} strokeLinecap="round" />
    </Svg>
  );
}

function normalizeCaseCode(caseNumber) {
  return String(caseNumber || '').replace(/[\s-]+/g, '').toUpperCase();
}

function resolveFallbackTier({ caseNumber, asPuzzle, difficulty }) {
  if (!asPuzzle) return difficulty === 'hard' ? 4 : 3;
  const code = normalizeCaseCode(caseNumber || '001A');
  if (code === '001A') return 1;
  if (code === '001B') return 2;
  return 3;
}

function resolveTierActiveTools(puzzle, { caseNumber, asPuzzle, difficulty }) {
  if (Array.isArray(puzzle?.activeTools)) return puzzle.activeTools;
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

function truncateWords(text, maxChars = 104) {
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

/**
 * Ensures Daily/Practice Standard starts with a crisp balanced kit (Bridge capped cleanly at 2
 * on fresh boards, and New Map always resets every charge cleanly with zero carryover).
 */
function normalizeFreshDeskBoard(built, { mode, difficulty }) {
  if (!built || mode === 'story') return built;
  if (difficulty === 'standard' && built.tools && Number(built.tools.bridge || 0) > 2) {
    return {
      ...built,
      tools: {
        ...built.tools,
        bridge: 2,
      },
    };
  }
  return built;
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
      <View style={styles.paperCard}>
        <Animated.View style={[styles.holdIconWrap, { transform: [{ rotate }] }]}>
          <MaterialCommunityIcons name="compass-rose" size={28} color={AMBER_GOLD} />
        </Animated.View>
        <Text style={styles.paperKicker}>PREPARING NEXT SCENE</Text>
        <Text style={styles.holdLine}>{HOLD_STEPS[idx]}</Text>
        {onReturnToDesk ? (
          <Pressable
            testID="descent-hold-desk-btn"
            onPress={onReturnToDesk}
            style={styles.quietBtn}
            accessibilityRole="button"
            accessibilityLabel="Return to Desk"
          >
            <Text style={styles.quietPaperLink}>Return to Desk</Text>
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
  const [cameraQuarterTurn, setCameraQuarterTurn] = useState(0);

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
    const built = buildUnderMapPuzzle({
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
    return normalizeFreshDeskBoard(built, { mode: asPuzzle ? 'story' : deskMode, difficulty: gridDifficulty });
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
  const [blockedBumpCell, setBlockedBumpCell] = useState(null);
  const [continuing, setContinuing] = useState(false);
  const [genError, setGenError] = useState(null);

  const pulseTimerRef = useRef(null);
  const impactTimerRef = useRef(null);
  const surgeTimerRef = useRef(null);
  const bumpTimerRef = useRef(null);
  const noticeTimerRef = useRef(null);
  const summaryTimerRef = useRef(null);
  const impactSeqRef = useRef(0);
  const surgeSeqRef = useRef(0);
  const bumpSeqRef = useRef(0);
  const fastFinishRef = useRef(false);
  const descentRecordedRef = useRef(false);
  const cancelledHoldRef = useRef(false);
  const lastDragEnterCellRef = useRef(null);
  const warnedDeadlockRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    if (surgeTimerRef.current) clearTimeout(surgeTimerRef.current);
    if (bumpTimerRef.current) clearTimeout(bumpTimerRef.current);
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

  const triggerBlockedBump = useCallback((r, c) => {
    if (bumpTimerRef.current) clearTimeout(bumpTimerRef.current);
    bumpSeqRef.current += 1;
    setBlockedBumpCell({ r, c, key: bumpSeqRef.current });
    triggerLight();
    bumpTimerRef.current = setTimeout(() => {
      setBlockedBumpCell(null);
    }, 220);
  }, []);

  const triggerToolImpact = useCallback((cellsList, color, toolId = 'clear', opts = {}) => {
    if (!Array.isArray(cellsList) || cellsList.length === 0) return;
    if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    impactSeqRef.current += 1;
    const duration = toolId === 'freeze' ? 420 : toolId === 'purge' ? 400 : 340;
    setToolImpact({
      cells: cellsList,
      color: color || AMBER_GOLD,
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
    const prevRelayCount = Object.keys(prev.claimedRelays || {}).length;
    const nextRelayCount = Object.keys(next.claimedRelays || {}).length;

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
      const hasPurgeLeft = Number(next.tools?.purge || 0) > 0;
      flashFeedNotice({
        kicker: 'SYMBOL CLAIMED',
        body: hasPurgeLeft
          ? 'Symbol claimed · Tap Purge to rescue, or Undo.'
          : 'Red ink reached a symbol. Tap Undo to try another route.',
        color: CRIMSON_WAX,
      }, 3400);
    }

    // Signal Relay recharge whisper (Addendum #2)
    if (nextRelayCount > prevRelayCount && !crimsonClaimedThisTurn) {
      const gainedTool = TOOL_IDS.find((tid) => Number(next.tools?.[tid] || 0) > Number(prev.tools?.[tid] || 0));
      const gainedName = gainedTool ? (TOOL_LABELS[gainedTool]?.label || gainedTool) : 'Tool';
      flashFeedNotice({
        kicker: `SIGNAL RELAY · +1 ${gainedName.toUpperCase()}`,
        body: `Compass relay recharged +1 ${gainedName}.`,
        color: '#2B8F8A',
      }, 2800);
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
      } else if (!crimsonClaimedThisTurn) {
        audio?.playFailure?.();
        forceNotificationHaptic('error');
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
    const prev = puzzleRef.current;
    const changed = applyTransition((cur) => extendDraftTo(cur, r, c));
    // Subtle blocked-drag feedback when dragging into a stone tower or locked pipe!
    if (!changed && prev?.draft?.path?.length >= 1) {
      const tip = prev.draft.path[prev.draft.path.length - 1];
      if (Math.abs(tip.r - r) + Math.abs(tip.c - c) === 1) {
        triggerBlockedBump(r, c);
      }
    }
  }, [applyTransition, triggerBlockedBump]);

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
      triggerToolImpact([{ r, c }], meta?.color || AMBER_GOLD, armedTool, { rescued: didRescue });
    } else if (!changed && !armedTool && prev?.draft?.path?.length >= 1) {
      const tip = prev.draft.path[prev.draft.path.length - 1];
      if (Math.abs(tip.r - r) + Math.abs(tip.c - c) === 1) {
        triggerBlockedBump(r, c);
      }
    }
  }, [applyTransition, triggerBlockedBump, triggerToolImpact]);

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
        color: '#2B8F8A',
      }, 2600);
      return;
    }
    const prevToolsUsed = prev.toolsUsed || 0;
    const changed = applyTransition((cur) => activateTool(cur, toolId));
    if (changed && toolId === 'freeze' && (puzzleRef.current.toolsUsed || 0) > prevToolsUsed) {
      const breachPts = Array.isArray(puzzleRef.current.breaches) && puzzleRef.current.breaches.length > 0
        ? puzzleRef.current.breaches
        : [{ r: Math.floor((puzzleRef.current.size || 5) / 2), c: Math.floor((puzzleRef.current.size || 5) / 2) }];
      triggerToolImpact(breachPts, '#44E2D9', 'freeze');
    }
  }, [applyTransition, flashFeedNotice, triggerToolImpact]);

  const handleUndo = useCallback(() => {
    if (!puzzleRef.current.canUndo) return;
    triggerSelection();
    setRetryConfirmVisible(false);
    setInspectedAnchor(null);
    applyTransition((cur) => undoLastMove(cur));
  }, [applyTransition]);

  const handleRotateBoard = useCallback(() => {
    triggerSelection();
    setCameraQuarterTurn((q) => (q + 1) % 4);
  }, []);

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
    setBlockedBumpCell(null);
    setRevealedTruths([]);
    const built = buildUnderMapPuzzle({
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
    const fresh = normalizeFreshDeskBoard(built, { mode: asPuzzle ? 'story' : deskMode, difficulty: gridDifficulty });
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
    const built = buildUnderMapPuzzle({
      map: deskMode === 'daily' ? initialMapRef.current : map,
      chapter: currentChapter,
      caseNumber: deskMode === 'daily' ? todayKey : gateCaseNumber,
      mode: deskMode,
      difficulty: nextDiff,
      seedSalt: deskMode === 'daily' ? 0 : practiceSalt,
      dailyBonus: 0,
    });
    const fresh = normalizeFreshDeskBoard(built, { mode: deskMode, difficulty: nextDiff });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [asPuzzle, clearTimers, currentChapter, deskMode, gateCaseNumber, gridDifficulty, map, practiceSalt, todayKey]);

  const handleNewPracticeGrid = useCallback(() => {
    triggerSelection();
    clearTimers();
    removeSavedBoard(storageKeyRef.current);
    const nextSalt = practiceSalt + 1;
    setDeskMode('practice');
    setPracticeSalt(nextSalt);
    setSummaryVisible(false);
    setRetryConfirmVisible(false);
    setInspectedAnchor(null);
    setFeedNotice(null);
    setRevealedTruths([]);
    // Always construct with fresh tier/mode starting tool charges (zero carryover!)
    const built = buildUnderMapPuzzle({
      map: initialMapRef.current,
      chapter: currentChapter,
      caseNumber: todayKey,
      mode: 'practice',
      difficulty: gridDifficulty,
      seedSalt: nextSalt,
      dailyBonus: 0,
      storyPerks: null,
    });
    const fresh = normalizeFreshDeskBoard(built, { mode: 'practice', difficulty: gridDifficulty });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [clearTimers, currentChapter, gridDifficulty, practiceSalt, todayKey]);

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
  const spreadPerLock = Number(puzzle.spreadPerLock ?? puzzle.surgeSteps ?? (progressionTier <= 1 ? 0 : progressionTier === 2 ? 1 : 2));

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

  // Quiet contextual whisper above the 3D diorama (fixed 38px 2-line slot, 0px layout shift!)
  const whisperText = useMemo(() => {
    if (puzzle.status === 'mastery') return 'All paths sealed.';
    if (puzzle.status === 'scarred') return 'Red ink reached the symbols first.';
    if (awaitingRescue) return 'Tap Purge to rescue a symbol, or Finish below.';
    if (lockedCount === 0) return guideHint;
    if (puzzle.rivalFrozenTurns > 0) {
      return `Red ink frozen · ${lockedCount} of ${totalPairs} paths linked`;
    }
    return `${lockedCount} of ${totalPairs} paths linked`;
  }, [awaitingRescue, guideHint, lockedCount, puzzle.rivalFrozenTurns, puzzle.status, totalPairs]);

  // Generous 3D stage sizing with coastal mist breathing room matching reference renders
  const reservedChromeH = 104 + (!asPuzzle ? 66 : 0) + (hasActiveTools ? 124 : 58) + 46;
  const stageH = Math.max(270, Math.min(Math.floor(height - reservedChromeH), 460));
  const boardSize = Math.max(260, Math.min(Math.floor(width - 24), stageH, 392));

  // Concise tier-aware Field Guide rows (includes Signal Relay on Hard Tier 4!)
  const guideRows = useMemo(() => {
    const rows = [
      {
        icon: 'vector-polyline',
        color: AMBER_GOLD,
        title: 'Connect Matching Symbols',
        body: 'Drag from one glowing monument to its twin without crossing channels.',
      },
      {
        icon: 'office-building-outline',
        color: SLATE_INK,
        title: 'Alabaster Towers',
        body: 'Carved stone towers you must route around.',
      },
    ];
    if (progressionTier >= 2) {
      rows.push({
        icon: 'flare',
        color: CRIMSON_WAX,
        title: 'Red Ink & Freeze',
        body: progressionTier === 2
          ? 'Red ink spreads 1 tile after each lock. Wall it off, or tap Freeze to pause it.'
          : `Red ink spreads ${spreadPerLock} tiles per lock along numbered arrows. Wall it off or tap Freeze.`,
      });
    }
    if (progressionTier >= 3) {
      rows.push({
        icon: 'bridge',
        color: AMBER_GOLD,
        title: 'Arched Bridge',
        body: 'Tap Bridge on any straight channel so another path can cross right over it.',
      });
    }
    if (progressionTier >= 4) {
      rows.push({
        icon: 'fire',
        color: '#7C4DBC',
        title: 'Clear & Purge',
        body: 'Clear removes an alabaster tower. Purge wipes red ink, stuns a spire, or rescues a claimed symbol.',
      });
      rows.push({
        icon: 'compass-outline',
        color: '#2B8F8A',
        title: 'Signal Relay',
        body: 'Route any channel across a brass compass disc to recharge +1 tool.',
      });
    }
    return rows;
  }, [progressionTier, spreadPerLock]);

  const showFastSealBtn = Array.isArray(cleanupPaths) && cleanupPaths.length > 0 && puzzle.status === 'playing' && !awaitingRescue;
  const showSummaryBtn = puzzle.status !== 'playing';
  const latestTruthStr = String(latestTruth?.revelation || '').trim();
  const hasUrgentAlert = Boolean(awaitingRescue || isDeadlocked);
  const remainingPairs = Math.max(0, totalPairs - lockedCount - rivalCount);

  const isPureStory5x5 = asPuzzle && !hasActiveTools;
  const insets = React.useContext(SafeAreaInsetsContext);
  const safeTop = insets ? Math.max(insets.top, Platform.OS === 'web' ? 10 : 8) : (Platform.OS === 'web' ? 10 : 24);
  const safeBottom = insets ? Math.max(insets.bottom, 8) : 12;
  const cloudSource = ALABASTER_ASSETS?.cloud_mist_cool || null;

  return (
    <View style={styles.surface}>
      <View style={styles.screenRoot}>
        {/* 100% SEAMLESS EDGE-TO-EDGE COOL SLATE-TO-MIST SKY FROM y = 0 (ZERO status-bar band!) */}
        <AtmosphereLayer variant="undermap" reducedMotion={reducedMotion} rain={false} />

        {/* FEATHERY LOWER CLOUD WISPS ON BOTH STORY 5x5 (delicate mist bed) & HARD 7x7 (soft cloud bank) */}
        {cloudSource ? (
          <View
            style={[
              styles.cloudBackdropWrap,
              asPuzzle
                ? { bottom: '-2%', height: '38%' }
                : { bottom: '8%', height: '44%' },
            ]}
            pointerEvents="none"
          >
            <Image
              source={cloudSource}
              resizeMode="cover"
              style={[styles.cloudMistLayer, { opacity: asPuzzle ? 0.28 : 0.34 }]}
            />
          </View>
        ) : null}

        {/* FULL-SCREEN 100% EDGE-TO-EDGE 3D ALABASTER SANCTUARY CANVAS (ZERO horizontal seam!) */}
        <UnderMapBoard
          fullScreen
          puzzle={puzzle}
          boardSize={boardSize}
          stageWidth={width}
          stageHeight={height}
          cameraQuarterTurn={cameraQuarterTurn}
          colorBlindMode={colorBlindMode}
          reducedMotion={reducedMotion}
          celebrateMastery={puzzle.status === 'mastery'}
          previewTelegraph={previewTelegraph}
          lockedPulsePairId={lockedPulsePairId}
          toolImpact={toolImpact}
          crimsonSurge={crimsonSurge}
          blockedAnchorCells={isDeadlocked ? (deadlock?.blockedAnchorCells || []) : []}
          blockedBumpCell={blockedBumpCell}
          onStartDrag={handleStartDrag}
          onDragEnter={handleDragEnter}
          onEndDrag={handleEndDrag}
          onCellTap={handleTapCell}
          onInspectAnchor={handleInspectAnchor}
        />

        {/* FLOATING TOP & BOTTOM CHROME OVERLAY (respects safe-area insets without splitting sky at y=0!) */}
        <View
          style={[styles.floatingOverlay, { paddingTop: safeTop, paddingBottom: safeBottom + 6 }]}
          pointerEvents="box-none"
        >
          <View pointerEvents="box-none">
            <View style={[styles.topIconRow, styles.paddedRow]}>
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
                <HairlineHeaderIcon kind="back" size={24} />
              </Pressable>

              <View style={styles.topRightActions}>
                {!isPureStory5x5 ? (
                  <Pressable
                    testID="header-rotate-btn"
                    onPress={handleRotateBoard}
                    style={({ pressed }) => [styles.topIconBtn, pressed && styles.pressedFade]}
                    accessibilityRole="button"
                    accessibilityLabel="Rotate map 90 degrees"
                  >
                    <HairlineHeaderIcon kind="rotate" size={22} color="rgba(247,243,234,0.88)" />
                  </Pressable>
                ) : null}

                <Pressable
                  testID="header-undo-btn"
                  onPress={handleUndo}
                  disabled={!canUndo}
                  style={({ pressed }) => [
                    styles.topIconBtn,
                    !canUndo && styles.iconDisabled,
                    pressed && canUndo && styles.pressedFade,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Undo last move"
                >
                  <HairlineHeaderIcon kind="undo" size={23} />
                </Pressable>

                {!isPureStory5x5 ? (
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
                    <HairlineHeaderIcon kind="help" size={22} color="rgba(247,243,234,0.88)" />
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View style={styles.mastheadWrap} pointerEvents="none">
              <Text style={styles.mastheadKicker}>DEAD LETTERS</Text>
              <Text style={[styles.screenTitle, !asPuzzle && styles.screenTitleUpper]} numberOfLines={1}>
                {asPuzzle ? 'The Under-Map' : 'THE UNDER-MAP'}
              </Text>
            </View>

            {/* Daily / Practice ONLY: Soft Frosted Slate Standard | HARD Capsule + Tiny Speed Pill */}
            {!asPuzzle ? (
              <View style={[styles.diffCol, styles.paddedRow]}>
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
                  <View style={styles.diffDivider} />
                  <Pressable
                    testID="difficulty-hard"
                    onPress={() => handleSelectDifficulty('hard')}
                    accessibilityRole="button"
                    accessibilityLabel="Hard map"
                    accessibilityState={{ selected: gridDifficulty === 'hard' }}
                    style={[styles.diffBtn, gridDifficulty === 'hard' && styles.diffBtnActive]}
                  >
                    <Text style={[styles.diffText, gridDifficulty === 'hard' && styles.diffTextActive]}>
                      HARD
                    </Text>
                  </Pressable>
                </View>
                {spreadPerLock > 1 ? (
                  <View testID="breach-speed-pill" style={styles.speedPill}>
                    <Text style={styles.speedPillText}>{`${spreadPerLock} TILES / TURN`}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* FLOATING BOTTOM OVERLAY (100% pure open coastal mist on Story 5x5; Frosted Bronze Dock on Tiers 2-4!) */}
          <View style={[styles.bottomArea, styles.paddedRow]} pointerEvents="box-none">
            {hasActiveTools ? (
              <View testID="undermap-tool-tray" style={styles.frostedDock}>
                {activeTools.map((tid) => {
                  const info = TOOL_LABELS[tid] || {
                    label: TOOL_META[tid]?.label || tid,
                    color: AMBER_GOLD,
                  };
                  const charges = Number(puzzle.tools?.[tid] || 0);
                  const armed = puzzle.activeTool === tid;
                  const onFreezeCooldown = tid === 'freeze' && Number(puzzle.freezeCooldownLocks || 0) > 0 && puzzle.status === 'playing';
                  const disabled = (!onFreezeCooldown && charges <= 0) || puzzle.status !== 'playing';
                  const isFourTools = activeTools.length > 2;
                  const iconColor = armed ? IVORY_PAPER : disabled || onFreezeCooldown ? '#ABA08E' : '#8E7550';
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
                        styles.dockTileOuter,
                        !isFourTools && styles.dockTileWide,
                        armed && styles.dockTileArmed,
                        (disabled || onFreezeCooldown) && styles.dockTileDisabled,
                        pressed && !disabled && styles.pressedFade,
                      ]}
                    >
                      <View style={[styles.dockTileInset, armed && styles.dockTileInsetArmed]}>
                        {isFourTools ? (
                          <>
                            <HairlineToolIcon toolId={tid} size={30} color={iconColor} />
                            <Text
                              style={[
                                styles.dockTileLabel,
                                armed && styles.toolTextArmed,
                                (disabled || onFreezeCooldown) && styles.toolTextDisabled,
                              ]}
                              numberOfLines={1}
                            >
                              {info.label}
                              <Text style={[styles.dockTileCountInline, armed && styles.toolTextArmed]}>
                                {` ${charges}`}
                              </Text>
                            </Text>
                          </>
                        ) : (
                          <View style={styles.dockTileWideRow}>
                            <HairlineToolIcon toolId={tid} size={24} color={iconColor} />
                            <Text
                              style={[
                                styles.dockTileWideLabel,
                                armed && styles.toolTextArmed,
                                (disabled || onFreezeCooldown) && styles.toolTextDisabled,
                              ]}
                              numberOfLines={1}
                            >
                              {`${info.label} · ${charges}`}
                            </Text>
                          </View>
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {/* Only mount translucent alert card for genuine urgent alerts (deadlock / last-chance rescue) */}
            {hasUrgentAlert ? (
              awaitingRescue ? (
                <View testID="undermap-rescue-window" style={[styles.truthStrip, styles.truthStripDanger]}>
                  <View style={styles.truthInlineRow}>
                    <View style={styles.truthInlineCopy}>
                      <Text style={[styles.truthKicker, { color: CRIMSON_WAX }]}>LAST CHANCE</Text>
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
              ) : (
                <View testID="undermap-deadlock-card" style={[styles.truthStrip, styles.truthStripDanger]}>
                  <View style={styles.truthInlineRow}>
                    <View style={styles.truthInlineCopy}>
                      <Text style={[styles.truthKicker, { color: CRIMSON_WAX }]}>PATH BLOCKED</Text>
                      <Text style={styles.truthBody} numberOfLines={2}>
                        {Array.isArray(deadlock?.usableRescueTools) && deadlock.usableRescueTools.length > 0
                          ? `Undo a channel, or use ${deadlock.usableRescueTools.map((t) => TOOL_LABELS[t]?.label || t).join(' / ')}.`
                          : 'A monument is cut off. Tap Undo or Reset to try another route.'}
                      </Text>
                    </View>
                    <Pressable
                      testID="header-retry-btn"
                      onPress={executeRetryBoard}
                      style={styles.inlineGhostBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Reset board"
                    >
                      <Text style={styles.inlineGhostText}>Reset</Text>
                    </Pressable>
                  </View>
                </View>
              )
            ) : null}

            {/* Primary Finish CTA or Quiet Caption (100% pure open coastal mist on Story 5x5!) */}
            {showFastSealBtn || showSummaryBtn || !isPureStory5x5 ? (
              <View style={styles.actionSlot}>
                {showFastSealBtn ? (
                  <Pressable
                    testID="fast-seal-final-btn"
                    onPress={handleFastSeal}
                    style={({ pressed }) => [styles.ivoryPrimaryBtn, pressed && styles.pressedFade]}
                    accessibilityRole="button"
                    accessibilityLabel={cleanupPaths.length > 1 ? `Seal Remaining (${cleanupPaths.length})` : 'Seal Final Path'}
                  >
                    <View style={styles.waxDot} />
                    <Text style={styles.ivoryPrimaryText}>
                      {cleanupPaths.length > 1 ? `Seal Remaining (${cleanupPaths.length})` : 'Seal Final Path'}
                    </Text>
                  </Pressable>
                ) : showSummaryBtn ? (
                  <Pressable
                    onPress={() => setSummaryVisible(true)}
                    style={({ pressed }) => [styles.ivoryPrimaryBtn, pressed && styles.pressedFade]}
                    accessibilityRole="button"
                    accessibilityLabel="View uncovered truths"
                  >
                    <View style={styles.waxDot} />
                    <Text style={styles.ivoryPrimaryText}>View Uncovered Truths</Text>
                  </Pressable>
                ) : activeToolInfo ? (
                  <Text testID="undermap-whisper" style={styles.bottomWhisperText} numberOfLines={1}>
                    {activeToolInfo.hint || 'Tap a highlighted stone tile.'}
                  </Text>
                ) : feedNotice ? (
                  <Text testID="undermap-whisper" style={styles.bottomWhisperText} numberOfLines={1}>
                    {feedNotice.body}
                  </Text>
                ) : (
                  <Text testID="undermap-whisper" style={styles.bottomWhisperText} numberOfLines={1}>
                    {`Drag matching monuments · ${remainingPairs} ${remainingPairs === 1 ? 'path' : 'paths'} remaining`}
                  </Text>
                )}
              </View>
            ) : null}
          </View>
        </View>

          {/* Concise Tier-Aware `?` Field Guide Modal (Gallery Paper Ivory Card) */}
          <Modal
            visible={legendVisible}
            transparent
            animationType={reducedMotion ? 'none' : 'fade'}
            onRequestClose={() => setLegendVisible(false)}
          >
            <Pressable style={styles.modalBackdrop} onPress={() => setLegendVisible(false)}>
              <View testID="undermap-legend-modal" style={styles.paperCard} onStartShouldSetResponder={() => true}>
                <Text style={styles.paperKicker}>FIELD GUIDE</Text>
                <Text style={styles.paperTitle}>How This Map Works</Text>
                <View style={styles.guideList}>
                  {guideRows.map((row) => (
                    <View key={row.title} style={styles.guideRow}>
                      <View style={[styles.guideIconWrap, { borderColor: `${row.color}44` }]}>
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
                  style={({ pressed }) => [styles.ivoryPrimaryBtn, styles.paperBtnBorder, pressed && styles.pressedFade]}
                  accessibilityRole="button"
                  accessibilityLabel="Close guide"
                >
                  <View style={styles.waxDot} />
                  <Text style={styles.ivoryPrimaryText}>Got It</Text>
                </Pressable>
              </View>
            </Pressable>
          </Modal>

          {/* Full Truth Reader Modal */}
          <Modal
            visible={Boolean(expandedTruth)}
            transparent
            animationType={reducedMotion ? 'none' : 'fade'}
            onRequestClose={() => setExpandedTruth(null)}
          >
            <Pressable style={styles.modalBackdrop} onPress={() => setExpandedTruth(null)}>
              <View style={styles.paperCard} onStartShouldSetResponder={() => true}>
                <Text style={styles.paperKicker}>UNCOVERED CONNECTION</Text>
                <Text style={styles.paperTitle}>
                  {expandedTruth?.labelA} · {expandedTruth?.labelB}
                </Text>
                <Text style={styles.expandedBody}>{expandedTruth?.revelation}</Text>
                <Pressable
                  onPress={() => setExpandedTruth(null)}
                  style={({ pressed }) => [styles.ivoryPrimaryBtn, styles.paperBtnBorder, pressed && styles.pressedFade]}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <Text style={styles.ivoryPrimaryText}>Close</Text>
                </Pressable>
              </View>
            </Pressable>
          </Modal>

          {/* Raised Gallery-Paper Victory / Summary Card */}
          <Modal
            visible={summaryVisible}
            transparent
            animationType={reducedMotion ? 'none' : 'fade'}
            onRequestClose={() => setSummaryVisible(false)}
          >
            <View style={styles.modalBackdrop}>
              <View testID="descent-summary-card" style={styles.summaryCard}>
                <Text style={styles.paperKicker}>
                  {puzzle.status === 'mastery' ? 'ALL PATHS CONNECTED' : 'MAP CLOSED'}
                </Text>
                <Text style={styles.paperTitle}>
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
                            ? 'Crimson ink claimed this monument before the channel closed.'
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
                        style={({ pressed }) => [styles.ivoryPrimaryBtn, styles.paperBtnBorder, continuing && { opacity: 0.6 }, pressed && styles.pressedFade]}
                        accessibilityRole="button"
                        accessibilityLabel="Continue Story"
                      >
                        <View style={styles.waxDot} />
                        <Text style={styles.ivoryPrimaryText}>
                          {continuing ? 'Opening next scene…' : 'Continue Story →'}
                        </Text>
                      </Pressable>
                      <View style={styles.summarySecondaryRow}>
                        <Pressable
                          onPress={executeRetryBoard}
                          disabled={continuing}
                          style={styles.quietBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Replay Map"
                        >
                          <Text style={styles.quietPaperLink}>Replay Map</Text>
                        </Pressable>
                        <Pressable
                          testID="summary-return-desk-btn"
                          onPress={() => handleContinueStory({ returnToDesk: true })}
                          disabled={continuing}
                          style={styles.quietBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Return to Desk"
                        >
                          <Text style={styles.quietPaperLink}>Return to Desk</Text>
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <>
                      <Pressable
                        onPress={rivalCount > 0 ? executeRetryBoard : handleNewPracticeGrid}
                        style={({ pressed }) => [styles.ivoryPrimaryBtn, styles.paperBtnBorder, pressed && styles.pressedFade]}
                        accessibilityRole="button"
                        accessibilityLabel={rivalCount > 0 ? 'Try Again' : 'New Map'}
                      >
                        <View style={styles.waxDot} />
                        <Text style={styles.ivoryPrimaryText}>
                          {rivalCount > 0 ? 'Try Again' : 'New Map →'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setSummaryVisible(false);
                          navigation.goBack();
                        }}
                        style={styles.quietBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Return to Desk"
                      >
                        <Text style={styles.quietPaperLink}>Return to Desk</Text>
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
              <View testID="retry-confirm-bar" style={styles.paperCard}>
                <Text style={styles.paperKicker}>RESET MAP</Text>
                <Text style={styles.confirmBody}>Clear your channels and start this map over?</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    flex: 1,
    paddingHorizontal: 0,
    paddingVertical: 0,
    backgroundColor: '#32475C',
  },
  screenRoot: {
    flex: 1,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
  },
  cloudBackdropWrap: {
    position: 'absolute',
    left: -24,
    right: -24,
    bottom: '10%',
    height: '44%',
    overflow: 'hidden',
  },
  cloudMistLayer: {
    width: '100%',
    height: '100%',
  },
  paddedRow: {
    paddingHorizontal: 16,
  },
  pressedFade: {
    opacity: 0.78,
  },
  floatingOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
    paddingTop: 4,
    paddingBottom: 14,
    zIndex: 10,
  },
  topIconRow: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topIconBtn: {
    width: 38,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDisabled: {
    opacity: 0.66,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  mastheadWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 4,
    gap: 2,
  },
  mastheadKicker: {
    fontFamily: FONTS.primary,
    fontSize: 11,
    letterSpacing: 3.6,
    color: 'rgba(253, 251, 247, 0.8)',
  },
  screenTitle: {
    textAlign: 'center',
    fontFamily: FONTS.secondary,
    fontSize: 34,
    lineHeight: 40,
    color: '#F8F4EC',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(25, 38, 50, 0.24)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
    overflow: 'visible',
  },
  screenTitleUpper: {
    fontSize: 31,
    letterSpacing: 2.0,
  },
  diffCol: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 6,
    marginBottom: 2,
  },
  diffTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(154, 174, 192, 0.24)',
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  diffDivider: {
    width: 1,
    height: 16,
    backgroundColor: 'rgba(253, 251, 247, 0.22)',
    marginHorizontal: 2,
  },
  diffBtn: {
    minHeight: 30,
    minWidth: 88,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  diffBtnActive: {
    backgroundColor: 'rgba(253, 251, 247, 0.22)',
  },
  diffText: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    letterSpacing: 0.4,
    color: 'rgba(253, 251, 247, 0.76)',
  },
  diffTextActive: {
    fontFamily: FONTS.primarySemiBold,
    color: '#FBF8F2',
  },
  speedPill: {
    paddingHorizontal: 12,
    paddingVertical: 3.5,
    borderRadius: 7,
    backgroundColor: 'rgba(154, 174, 192, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  speedPillText: {
    fontFamily: FONTS.primary,
    fontSize: 10.5,
    letterSpacing: 1.2,
    color: 'rgba(253, 251, 247, 0.86)',
  },
  bottomArea: {
    gap: 10,
    paddingTop: 2,
    paddingBottom: 6,
  },
  frostedDock: {
    width: '84%',
    maxWidth: 348,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(244, 248, 252, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.34)',
    shadowColor: '#1E2B36',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  dockTileOuter: {
    flex: 1,
    height: 74,
    borderRadius: 13,
    backgroundColor: '#F3ECE0',
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.94)',
    shadowColor: '#1E2B36',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  dockTileWide: {
    height: 52,
    maxWidth: 166,
  },
  dockTileInset: {
    flex: 1,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(180, 166, 144, 0.48)',
    backgroundColor: '#F8F4EA',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 1,
  },
  dockTileInsetArmed: {
    borderColor: 'rgba(242, 194, 73, 0.72)',
    backgroundColor: '#394A5A',
  },
  dockTileArmed: {
    backgroundColor: '#485C6E',
    borderColor: '#F2C249',
  },
  dockTileDisabled: {
    opacity: 0.88,
  },
  dockTileWideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  dockTileWideLabel: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    color: CHARCOAL_INK,
  },
  dockTileLabel: {
    fontFamily: FONTS.primary,
    fontSize: 11.2,
    lineHeight: 14,
    color: CHARCOAL_INK,
    textAlign: 'center',
  },
  dockTileCountInline: {
    fontFamily: FONTS.primary,
    fontSize: 11.2,
    color: '#7E6A4B',
  },
  toolTextArmed: {
    color: IVORY_PAPER,
  },
  toolTextDisabled: {
    color: '#8B8275',
  },
  bottomWhisperText: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(31, 34, 36, 0.78)',
    textAlign: 'center',
  },
  bottomWhisperSubtle: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    lineHeight: 17,
    color: 'rgba(31, 34, 36, 0.48)',
    textAlign: 'center',
  },
  whisperTruthBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomWhisperTruth: {
    fontFamily: FONTS.secondaryItalic || FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: 'rgba(31, 34, 36, 0.84)',
    textAlign: 'center',
  },
  truthStrip: {
    minHeight: 84,
    borderRadius: 16,
    backgroundColor: 'rgba(253, 251, 247, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.82)',
    paddingHorizontal: 15,
    paddingVertical: 12,
    justifyContent: 'center',
    gap: 3,
    shadowColor: '#1E2B36',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  truthStripActive: {
    borderColor: AMBER_GOLD,
    backgroundColor: '#FFFDF7',
  },
  truthStripDanger: {
    borderColor: 'rgba(178, 42, 42, 0.52)',
    backgroundColor: '#FFF6F6',
  },
  truthHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
    color: '#8E6618',
    flexShrink: 1,
  },
  truthBody: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    lineHeight: 19.5,
    color: CHARCOAL_INK,
  },
  actionSlot: {
    height: 48,
    justifyContent: 'center',
  },
  ivoryPrimaryBtn: {
    height: 48,
    borderRadius: 24,
    backgroundColor: IVORY_PAPER,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingHorizontal: 22,
    shadowColor: '#1E2B36',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  paperBtnBorder: {
    borderWidth: 1,
    borderColor: 'rgba(165, 154, 137, 0.45)',
  },
  waxDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: CRIMSON_WAX,
  },
  ivoryPrimaryText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 15,
    letterSpacing: 0.25,
    color: CHARCOAL_INK,
  },
  quietFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietBtn: {
    minHeight: 40,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietMistLink: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13,
    color: 'rgba(253, 251, 247, 0.88)',
  },
  quietPaperLink: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13.5,
    color: SLATE_INK,
  },
  inlineGhostBtn: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.18)',
    backgroundColor: '#F4EFE4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineGhostText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13,
    color: CHARCOAL_INK,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(35, 48, 60, 0.54)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  confirmBackdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 80,
    backgroundColor: 'rgba(35, 48, 60, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  paperCard: {
    width: '100%',
    maxWidth: 368,
    borderRadius: 20,
    backgroundColor: IVORY_PAPER,
    borderWidth: 1,
    borderColor: 'rgba(165, 154, 137, 0.38)',
    padding: 22,
    gap: 14,
    shadowColor: '#1E2B36',
    shadowOpacity: 0.24,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  summaryCard: {
    width: '100%',
    maxWidth: 378,
    maxHeight: '86%',
    borderRadius: 22,
    backgroundColor: IVORY_PAPER,
    borderWidth: 1,
    borderColor: 'rgba(165, 154, 137, 0.4)',
    padding: 22,
    gap: 12,
    shadowColor: '#1E2B36',
    shadowOpacity: 0.24,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 12 },
    elevation: 18,
  },
  paperKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.6,
    color: '#8E6618',
  },
  paperTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 22,
    lineHeight: 28,
    color: CHARCOAL_INK,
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
    backgroundColor: '#F5EFE3',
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
    color: CHARCOAL_INK,
  },
  guideRowBody: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: SLATE_INK,
  },
  expandedBody: {
    fontFamily: FONTS.primary,
    fontSize: 15.5,
    lineHeight: 23,
    color: CHARCOAL_INK,
  },
  summaryScroll: {
    maxHeight: 330,
  },
  summaryScrollContent: {
    gap: 10,
    paddingBottom: 8,
  },
  summaryTruthRow: {
    borderRadius: 14,
    backgroundColor: '#F5EFE3',
    borderWidth: 1,
    borderColor: 'rgba(165, 154, 137, 0.34)',
    padding: 13,
    gap: 4,
  },
  summaryTruthRowClaimed: {
    borderColor: 'rgba(178, 42, 42, 0.38)',
    backgroundColor: '#FDF2F2',
  },
  summaryPairHead: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1,
    color: '#8E6618',
  },
  summaryTruthBody: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    lineHeight: 21,
    color: CHARCOAL_INK,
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
    color: CHARCOAL_INK,
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  confirmResetBtn: {
    minHeight: 38,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: CRIMSON_WAX,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmResetText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 13.5,
    color: IVORY_PAPER,
  },
  genError: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    color: CRIMSON_WAX,
    textAlign: 'center',
  },
  holdOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 90,
    backgroundColor: 'rgba(57, 74, 90, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  holdIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(200, 146, 40, 0.45)',
    backgroundColor: '#F5EFE3',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  holdLine: {
    fontFamily: FONTS.secondaryItalic || FONTS.primary,
    fontSize: 15.5,
    lineHeight: 22,
    color: CHARCOAL_INK,
    textAlign: 'center',
  },
});
