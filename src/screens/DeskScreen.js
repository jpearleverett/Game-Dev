import React, { useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContext } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Line, Circle } from 'react-native-svg';

import PressableScale from '../components/PressableScale';
import Stagger from '../components/motion/Stagger';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';
import {
  normalizeUnderMap,
  mapDepth,
  foilPresence,
  dailyStirFragment,
  dailyStreak,
  pendingProbeBonus,
  bestFlawlessStreak,
} from '../data/underMap';
import * as underMapGrid from '../utils/underMapGrid';
import {
  getStoryEntry,
  getStoryEntryAsync,
  isDynamicChapter,
  parseCaseNumber,
  resolveStoryPathKey,
  subscribeGeneratedCache,
  getGeneratedCacheVersion,
} from '../data/storyContent';
import { formatCountdown } from '../utils/caseFileHelpers';
import { formatCaseNumber, getCaseByNumber, hasFullUnlock } from '../utils/gameLogic';
import { triggerSelection } from '../utils/haptics';
import { getNativeBuildBadge } from '../utils/buildInfo';

const HARD_MASTERY_STORAGE_KEY = 'undermap_hard_mastery_count_v1';
const PURE_MASTERY_STORAGE_KEY = 'undermap_pure_mastery_count_v1';
const FLAWLESS_MASTERY_STORAGE_KEY = 'undermap_flawless_mastery_count_v1';
const PAR_MASTERY_STORAGE_KEY = 'undermap_par_mastery_count_v1';
const DAILY_COMPLETED_DATES_KEY = 'undermap_daily_completed_dates_v1';
const DAILY_COMPLETED_SIZES_KEY = 'undermap_daily_completed_sizes_v1';
const ACTIVE_UNDERMAP_SUMMARY_KEY = 'undermap_active_summary_v1';
const DAILY_BONUS_CONSUMED_KEY = 'undermap_daily_bonus_consumed_date_v1';
const PINNED_CLUES_STORAGE_KEY = 'dead_letters_pinned_clues_v1';
const CASE_PERKS_STORAGE_KEY = 'dead_letters_case_perks_v1';
const STORY_TRUTHS_STORAGE_KEY = 'dead_letters_story_truths_v1';
const CASE_MASTERY_STORAGE_KEY = 'dead_letters_case_mastery_v1';

function extractCampaignStoryTruths(record, campaignStartedAt) {
  if (!record || typeof record !== 'object' || !Array.isArray(record.entries)) return [];
  const recStart = record.startedAt ?? null;
  const campStart = campaignStartedAt ?? null;
  if (campStart != null && recStart != null && String(recStart) !== String(campStart)) {
    return [];
  }
  return record.entries.filter((e) => e && typeof e === 'object' && String(e.revelation || '').trim());
}

function readSyncStoryTruths(campaignStartedAt) {
  try {
    const fromGlobal = extractCampaignStoryTruths(globalThis?.__DEAD_LETTERS_STORY_TRUTHS__, campaignStartedAt);
    if (fromGlobal.length > 0) return fromGlobal;
  } catch (_e) {
    // Ignore unavailable global
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORY_TRUTHS_STORAGE_KEY);
      if (raw) {
        const fromStorage = extractCampaignStoryTruths(JSON.parse(raw), campaignStartedAt);
        if (fromStorage.length > 0) return fromStorage;
      }
    }
  } catch (_e) {
    // Ignore restricted/malformed storage
  }
  return [];
}

function countMergedStoryTruths(nodes, persistedEntries) {
  const seenCasePair = new Set();
  const seenLabelPair = new Set();
  const seenRev = new Set();
  let count = 0;

  const norm = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const normCase = (cn) => String(cn || '').replace(/[^a-z0-9]/gi, '').toUpperCase();

  const tryAdd = ({ caseNumber, pairId, aLabel, bLabel, revelation }) => {
    const rev = norm(revelation);
    if (!rev) return;
    const cn = normCase(caseNumber);
    const cpKey = cn && pairId ? `${cn}::${norm(pairId)}` : '';
    const lpKey = cn && aLabel && bLabel ? `${cn}::${[norm(aLabel), norm(bLabel)].sort().join('::')}` : '';
    if ((cpKey && seenCasePair.has(cpKey)) || (lpKey && seenLabelPair.has(lpKey)) || seenRev.has(rev)) {
      return;
    }
    if (cpKey) seenCasePair.add(cpKey);
    if (lpKey) seenLabelPair.add(lpKey);
    seenRev.add(rev);
    count += 1;
  };

  (Array.isArray(persistedEntries) ? persistedEntries : []).forEach((e) => {
    tryAdd(e);
  });
  (Array.isArray(nodes) ? nodes : []).forEach((n) => {
    if (!n || n.unresolvedReading || n.foilClaimed) return;
    tryAdd({
      caseNumber: n.caseNumber,
      pairId: n.pairId,
      aLabel: n.aLabel,
      bLabel: n.bLabel,
      revelation: n.revelation || n.label,
    });
  });

  return count;
}

function extractCaseMasterySummary(record, campaignStartedAt) {
  if (!record || typeof record !== 'object' || !record.byCase || typeof record.byCase !== 'object') {
    return { goldCount: 0, parCount: 0, completedKeys: [] };
  }
  const recStart = record.startedAt ?? null;
  const campStart = campaignStartedAt ?? null;
  if (campStart != null && recStart != null && String(recStart) !== String(campStart)) {
    return { goldCount: 0, parCount: 0, completedKeys: [] };
  }
  let goldCount = 0;
  let parCount = 0;
  const completedKeys = [];
  Object.entries(record.byCase).forEach(([cn, entry]) => {
    if (!entry || typeof entry !== 'object') return;
    if (entry.gold === true) goldCount += 1;
    if (entry.parBonus === true || entry.underPar === true) parCount += 1;
    if (cn && (entry.completed === true || entry.gold === true || entry.purist === true || entry.scarred === true || entry.updatedAt)) {
      completedKeys.push(String(cn).trim().toUpperCase());
    }
  });
  return { goldCount, parCount, completedKeys };
}

function readSyncCaseMasterySummary(campaignStartedAt) {
  let best = { goldCount: 0, parCount: 0, completedKeys: [] };
  const merge = (next) => {
    best = {
      goldCount: Math.max(best.goldCount, next.goldCount),
      parCount: Math.max(best.parCount, next.parCount),
      completedKeys: Array.from(new Set([...best.completedKeys, ...next.completedKeys])),
    };
  };
  try {
    merge(extractCaseMasterySummary(globalThis?.__DEAD_LETTERS_CASE_MASTERY__, campaignStartedAt));
  } catch (_e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CASE_MASTERY_STORAGE_KEY);
      if (raw) merge(extractCaseMasterySummary(JSON.parse(raw), campaignStartedAt));
    }
  } catch (_e) { /* ignore */ }
  return best;
}

function isMatchingCampaignStart(recStart, campStart) {
  if (campStart == null || recStart == null) return true;
  const a = String(recStart).trim();
  const b = String(campStart).trim();
  if (!a || !b || a === 'default' || b === 'default') return true;
  return a === b;
}

function extractCumulativePinnedLabels(pinnedRecord, perksStore, campaignStartedAt) {
  let hasAuthoritativeStore = false;
  const unique = new Set();

  if (pinnedRecord && typeof pinnedRecord === 'object' && Array.isArray(pinnedRecord.labels)) {
    if (isMatchingCampaignStart(pinnedRecord.startedAt, campaignStartedAt)) {
      hasAuthoritativeStore = true;
      pinnedRecord.labels.forEach((l) => {
        const clean = String(l || '').trim().toLowerCase();
        if (clean) unique.add(clean);
      });
    }
  }

  if (perksStore && typeof perksStore === 'object') {
    Object.values(perksStore).forEach((entry) => {
      if (!entry || typeof entry !== 'object' || !Array.isArray(entry.pinnedClueLabels)) return;
      if (!isMatchingCampaignStart(entry.campaignStartedAt ?? entry.startedAt, campaignStartedAt)) return;
      hasAuthoritativeStore = true;
      entry.pinnedClueLabels.forEach((l) => {
        const clean = String(l || '').trim().toLowerCase();
        if (clean) unique.add(clean);
      });
    });
  }

  return hasAuthoritativeStore ? unique.size : null;
}

function readSyncPinnedClueCount(campaignStartedAt) {
  let pinnedRecord = null;
  let perksStore = null;
  try {
    if (globalThis?.__DEAD_LETTERS_PINNED_CLUES__) pinnedRecord = globalThis.__DEAD_LETTERS_PINNED_CLUES__;
    if (globalThis?.__DEAD_LETTERS_CASE_PERKS__) perksStore = globalThis.__DEAD_LETTERS_CASE_PERKS__;
  } catch (_e) {
    // Ignore unavailable globals
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (!pinnedRecord) {
        const rawPinned = window.localStorage.getItem(PINNED_CLUES_STORAGE_KEY);
        if (rawPinned) pinnedRecord = JSON.parse(rawPinned);
      }
      if (!perksStore) {
        const rawPerks = window.localStorage.getItem(CASE_PERKS_STORAGE_KEY);
        if (rawPerks) perksStore = JSON.parse(rawPerks);
      }
    }
  } catch (_e) {
    // Ignore restricted/malformed storage
  }
  return extractCumulativePinnedLabels(pinnedRecord, perksStore, campaignStartedAt);
}

function readSyncDailyBonusConsumedToday(dateKey) {
  const key = String(dateKey || '').trim();
  if (!key) return false;
  try {
    if (String(globalThis?.__DEAD_LETTERS_DAILY_CONSUMED__ || '').trim() === key) return true;
  } catch (_e) {
    // Ignore unavailable global
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (String(window.localStorage.getItem(DAILY_BONUS_CONSUMED_KEY) || '').trim() === key) return true;
    }
  } catch (_e) {
    // Ignore restricted storage
  }
  return false;
}

function extractDailySizesForDate(record, dateKey) {
  const key = String(dateKey || '').trim();
  if (!key || !record || typeof record !== 'object') return { '6x6': false, '7x7': false };
  const entry = record[key];
  if (!entry || typeof entry !== 'object') return { '6x6': false, '7x7': false };
  return {
    '6x6': Boolean(entry['6x6']),
    '7x7': Boolean(entry['7x7']),
  };
}

function readSyncDailyCompletedSizes(dateKey) {
  let sizes = { '6x6': false, '7x7': false };
  const merge = (next) => {
    sizes = {
      '6x6': sizes['6x6'] || Boolean(next?.['6x6']),
      '7x7': sizes['7x7'] || Boolean(next?.['7x7']),
    };
  };
  try {
    merge(extractDailySizesForDate(globalThis?.__DEAD_LETTERS_DAILY_SIZES__, dateKey));
  } catch (_e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DAILY_COMPLETED_SIZES_KEY);
      if (raw) merge(extractDailySizesForDate(JSON.parse(raw), dateKey));
    }
  } catch (_e) { /* ignore */ }
  return sizes;
}

function normalizeActiveBoardSummary(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const totalPairs = Number(raw.totalPairs) || 0;
  const lockedCount = Number(raw.lockedCount) || 0;
  if (totalPairs <= 0 || lockedCount >= totalPairs) return null;
  return {
    mode: raw.mode === 'story' || raw.mode === 'daily' || raw.mode === 'practice' ? raw.mode : (raw.asPuzzle ? 'story' : 'daily'),
    asPuzzle: Boolean(raw.asPuzzle || raw.mode === 'story'),
    caseNumber: String(raw.caseNumber || '').trim().toUpperCase(),
    difficulty: raw.difficulty === 'hard' ? 'hard' : 'standard',
    lockedCount: Math.max(0, lockedCount),
    totalPairs,
    updatedAt: Number(raw.updatedAt) || 0,
  };
}

function readSyncActiveUnderMapSummary() {
  try {
    const fromGlobal = normalizeActiveBoardSummary(globalThis?.__DEAD_LETTERS_ACTIVE_SUMMARY__);
    if (fromGlobal) return fromGlobal;
  } catch (_e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(ACTIVE_UNDERMAP_SUMMARY_KEY);
      if (raw) {
        const parsed = normalizeActiveBoardSummary(JSON.parse(raw));
        if (parsed) return parsed;
      }
    }
  } catch (_e) { /* ignore */ }
  return null;
}

function readSyncDailyCompletedDates() {
  const out = new Set();
  const addList = (arr) => {
    if (Array.isArray(arr)) {
      arr.forEach((d) => {
        const clean = String(d || '').trim();
        if (clean) out.add(clean);
      });
    }
  };
  try {
    addList(globalThis?.__DEAD_LETTERS_DAILY_DATES__);
  } catch (_e) {
    // Ignore unavailable global
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DAILY_COMPLETED_DATES_KEY);
      if (raw) addList(JSON.parse(raw));
    }
  } catch (_e) {
    // Ignore restricted/malformed storage
  }
  return Array.from(out);
}

function readSyncDailyCompletedToday(dateKey) {
  const key = String(dateKey || '').trim();
  if (!key) return false;
  return readSyncDailyCompletedDates().includes(key);
}

const FALLBACK_DAILY_MODIFIERS = [
  { id: 'crossing_night', label: 'CROSSING NIGHT · +1 BRIDGE · EXTRA CROSSINGS' },
  { id: 'iron_blockade', label: 'IRON BLOCKADE · +1 CLEAR · EXTRA BARRICADES' },
  { id: 'cold_snap', label: 'COLD SNAP · +1 FREEZE · TWIN SURGE' },
  { id: 'relay_surge', label: 'RELAY SURGE · RELAYS RECHARGE +2' },
];

function extractClockTimeFromEntry(entry) {
  const TIME_RE = /\b(1[0-2]|0?[1-9]:[0-5]\d\s*(?:AM|PM))\b/i;
  const fullRe = /\b(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)\b/i;
  const check = (str) => {
    if (typeof str !== 'string' || !str) return null;
    const m = str.match(fullRe);
    return m ? `${m[1]}:${m[2]} ${m[3].toUpperCase()}` : null;
  };
  if (!entry || typeof entry !== 'object') return null;
  const bn = entry.branchingNarrative;
  return (
    check(bn?.opening?.visualBeat?.caption)
    || check(bn?.opening?.text?.slice(0, 220))
    || check(entry.openingCaption)
    || check(entry.timeLabel)
    || (TIME_RE.test(String(entry.subtitle || '')) ? check(entry.subtitle) : null)
  );
}

function resolveDailyModifier(dateKey) {
  if (typeof underMapGrid?.getDailyDriftModifier === 'function') {
    const mod = underMapGrid.getDailyDriftModifier(dateKey);
    if (mod?.label) return mod;
  }
  const str = String(dateKey || '2026-01-01');
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return FALLBACK_DAILY_MODIFIERS[(h >>> 0) % FALLBACK_DAILY_MODIFIERS.length];
}

function readSyncMasteryCount(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const parsed = parseInt(window.localStorage.getItem(key) || '0', 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
  } catch (_e) {
    // Ignore restricted storage environments
  }
  return 0;
}

const ISSUE_PARTS = [
  { key: 'A', label: 'PART A · MAP' },
  { key: 'B', label: 'PART B · MAP' },
  { key: 'C', label: 'PART C · THEORY' },
];

function validTitle(value) {
  return typeof value === 'string' && value.trim() && value.trim() !== 'Untitled' ? value.trim() : null;
}

export function truncateAtWordBoundary(text, maxLen = 96) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean || clean.length <= maxLen) return clean;
  const slice = clean.slice(0, Math.max(1, maxLen - 1));
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.45) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s,.;:!?-]+$/, '')}…`;
}

function nextSequentialCaseNumber(caseNumber) {
  const { chapter, subchapter } = parseCaseNumber(caseNumber);
  if (subchapter < 3) return formatCaseNumber(chapter, subchapter + 1);
  if (chapter < 12) return formatCaseNumber(chapter + 1, 1);
  return caseNumber;
}

function getPreviousBranchingPath(caseNumber, branchingChoices) {
  if (!caseNumber || !Array.isArray(branchingChoices)) return null;
  const letter = String(caseNumber).slice(3, 4).toUpperCase();
  if (letter !== 'B' && letter !== 'C') return null;
  const prevLetter = letter === 'B' ? 'A' : 'B';
  const prevCaseNumber = `${String(caseNumber).slice(0, 3)}${prevLetter}`;
  const prevChoice = branchingChoices.find((bc) => bc?.caseNumber === prevCaseNumber);
  return prevChoice?.secondChoice || null;
}

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 24, bottom: 16, left: 0, right: 0 };
  }
}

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
  const insets = useSafeInsetsOptional();
  const navigation = useContext(NavigationContext);
  const storyCacheVersion = useSyncExternalStore(
    subscribeGeneratedCache,
    getGeneratedCacheVersion,
    getGeneratedCacheVersion,
  );
  const storyCampaign = progress?.storyCampaign || {};
  const campaignStartedAt = storyCampaign?.startedAt ?? null;
  const reducedMotion = !!progress?.settings?.reducedMotion;
  const underMap = useMemo(
    () => normalizeUnderMap(storyCampaign?.underMap),
    [storyCampaign?.underMap],
  );
  // Fallback count excluding explicitly flagged unpinned/synthetic fragments
  const fallbackPinnedCount = useMemo(
    () => underMap.fragments.filter(
      (f) => f && !f.synthetic && !f.autoAdded && !f.unpinned && (f.seen == null || f.seen >= 1),
    ).length,
    [underMap.fragments],
  );
  const unlockedRelationCount = useMemo(() => {
    const frags = underMap.fragments;
    const rels = underMap.relations;
    if (!rels.length) return 0;
    const isPartCOnly = (cn) => /C$/i.test(String(cn || '').trim());
    const fragById = new Map();
    frags.forEach((f) => {
      if (f?.id) fragById.set(f.id, f);
    });
    const isNonGridPartCFrag = (f) => {
      if (!f) return false;
      const cases = [];
      if (f.caseNumber) cases.push(f.caseNumber);
      if (Array.isArray(f.discoveredInCases)) cases.push(...f.discoveredInCases);
      return cases.length > 0 && cases.every(isPartCOnly);
    };
    const uniquePairs = new Set();
    rels.forEach((r) => {
      if (!r) return;
      if (r.caseNumber && isPartCOnly(r.caseNumber)) return;
      const fa = fragById.get(r.a);
      const fb = fragById.get(r.b);
      if (!fa || !fb) return;
      // Exclude non-grid Part C Theory relations so Part A (3) + Part B (4) shows 7/7, never 7/8
      if (isNonGridPartCFrag(fa) || isNonGridPartCFrag(fb)) return;
      uniquePairs.add([String(r.a), String(r.b)].sort().join('::'));
    });
    return uniquePairs.size;
  }, [underMap.fragments, underMap.relations]);
  // Count ONLY genuine goldMastery / parBonus descents (NEVER generic hadMisstep/completed clears!)
  const { flawlessFromStory, parFromStory, completedDescentCases } = useMemo(() => {
    const descentsObj = underMap?.descents && typeof underMap.descents === 'object'
      ? underMap.descents
      : {};
    let gold = 0;
    let par = 0;
    const done = [];
    Object.entries(descentsObj).forEach(([cn, d]) => {
      if (!d || typeof d !== 'object') return;
      if (d.goldMastery === true) gold += 1;
      if (d.parBonus === true || d.underPar === true) par += 1;
      if (
        cn
        && (d.completed === true || d.solved === true || d.status === 'mastery' || d.status === 'scarred' || d.completedAt)
      ) {
        done.push(String(cn).trim().toUpperCase());
      }
    });
    return { flawlessFromStory: gold, parFromStory: par, completedDescentCases: done };
  }, [underMap?.descents]);
  const depth = mapDepth(underMap);
  const depthPct = Math.round(depth.ratio * 100);
  const foilHeat = foilPresence(underMap);
  const stir = underMap?.dailyStir || null;
  const stirFragment = dailyStirFragment(underMap);
  const mappingStreak = dailyStreak(underMap);
  const todayDateKey = stir?.date || new Date().toISOString().slice(0, 10);
  const dailyModifier = useMemo(() => resolveDailyModifier(todayDateKey), [todayDateKey]);
  const dailyPacingEnabled = Boolean(progress?.settings?.dailyPacingEnabled);
  const fullUnlockOwned = hasFullUnlock(progress);
  const nextStoryUnlockAt = storyCampaign?.nextStoryUnlockAt;
  const [countdown, setCountdown] = useState(formatCountdown(nextStoryUnlockAt));
  const [masteryCounts, setMasteryCounts] = useState(() => {
    const syncDailyDates = readSyncDailyCompletedDates();
    const syncCaseMastery = readSyncCaseMasterySummary(campaignStartedAt);
    const syncDailySizes = readSyncDailyCompletedSizes(todayDateKey);
    return {
      hard: readSyncMasteryCount(HARD_MASTERY_STORAGE_KEY),
      pure: readSyncMasteryCount(PURE_MASTERY_STORAGE_KEY),
      flawless: Math.max(
        readSyncMasteryCount(FLAWLESS_MASTERY_STORAGE_KEY),
        syncCaseMastery.goldCount,
      ),
      par: Math.max(
        readSyncMasteryCount(PAR_MASTERY_STORAGE_KEY),
        syncCaseMastery.parCount,
      ),
      completedCaseKeys: syncCaseMastery.completedKeys,
      dailyCompletedToday: syncDailyDates.includes(todayDateKey) || syncDailySizes['6x6'] || syncDailySizes['7x7'],
      dailyCompletedCount: syncDailyDates.length,
      dailySizes: syncDailySizes,
      activeBoardSummary: readSyncActiveUnderMapSummary(),
      dailyBonusConsumedToday: readSyncDailyBonusConsumedToday(todayDateKey),
      pinnedClueCount: readSyncPinnedClueCount(campaignStartedAt),
      storyTruthEntries: readSyncStoryTruths(campaignStartedAt),
    };
  });

  useEffect(() => {
    let cancelled = false;
    const loadMastery = async () => {
      const syncCaseMastery = readSyncCaseMasterySummary(campaignStartedAt);
      let hard = readSyncMasteryCount(HARD_MASTERY_STORAGE_KEY);
      let pure = readSyncMasteryCount(PURE_MASTERY_STORAGE_KEY);
      let flawless = Math.max(
        readSyncMasteryCount(FLAWLESS_MASTERY_STORAGE_KEY),
        syncCaseMastery.goldCount,
      );
      let par = Math.max(
        readSyncMasteryCount(PAR_MASTERY_STORAGE_KEY),
        syncCaseMastery.parCount,
      );
      const completedCaseKeySet = new Set(syncCaseMastery.completedKeys);
      const dailyDateSet = new Set(readSyncDailyCompletedDates());
      let dailySizes = readSyncDailyCompletedSizes(todayDateKey);
      let activeBoardSummary = readSyncActiveUnderMapSummary();
      let dailyBonusConsumedToday = readSyncDailyBonusConsumedToday(todayDateKey);
      let pinnedClueCount = readSyncPinnedClueCount(campaignStartedAt);
      let storyTruthEntries = readSyncStoryTruths(campaignStartedAt);
      try {
        const [
          rawHard,
          rawPure,
          rawFlawless,
          rawPar,
          rawDates,
          rawDailySizes,
          rawActiveSummary,
          rawConsumed,
          rawPinned,
          rawPerks,
          rawStoryTruths,
          rawCaseMastery,
        ] = await Promise.all([
          AsyncStorage.getItem(HARD_MASTERY_STORAGE_KEY),
          AsyncStorage.getItem(PURE_MASTERY_STORAGE_KEY),
          AsyncStorage.getItem(FLAWLESS_MASTERY_STORAGE_KEY),
          AsyncStorage.getItem(PAR_MASTERY_STORAGE_KEY),
          AsyncStorage.getItem(DAILY_COMPLETED_DATES_KEY),
          AsyncStorage.getItem(DAILY_COMPLETED_SIZES_KEY),
          AsyncStorage.getItem(ACTIVE_UNDERMAP_SUMMARY_KEY),
          AsyncStorage.getItem(DAILY_BONUS_CONSUMED_KEY),
          AsyncStorage.getItem(PINNED_CLUES_STORAGE_KEY),
          AsyncStorage.getItem(CASE_PERKS_STORAGE_KEY),
          AsyncStorage.getItem(STORY_TRUTHS_STORAGE_KEY),
          AsyncStorage.getItem(CASE_MASTERY_STORAGE_KEY),
        ]);
        const parsedHard = parseInt(rawHard || '0', 10);
        const parsedPure = parseInt(rawPure || '0', 10);
        const parsedFlawless = parseInt(rawFlawless || '0', 10);
        const parsedPar = parseInt(rawPar || '0', 10);
        if (Number.isFinite(parsedHard) && parsedHard > hard) hard = parsedHard;
        if (Number.isFinite(parsedPure) && parsedPure > pure) pure = parsedPure;
        if (Number.isFinite(parsedFlawless) && parsedFlawless > flawless) flawless = parsedFlawless;
        if (Number.isFinite(parsedPar) && parsedPar > par) par = parsedPar;
        if (rawCaseMastery) {
          const parsedSummary = extractCaseMasterySummary(JSON.parse(rawCaseMastery), campaignStartedAt);
          if (parsedSummary.goldCount > flawless) flawless = parsedSummary.goldCount;
          if (parsedSummary.parCount > par) par = parsedSummary.parCount;
          parsedSummary.completedKeys.forEach((k) => completedCaseKeySet.add(k));
        }
        if (rawDates) {
          const parsedDates = JSON.parse(rawDates);
          if (Array.isArray(parsedDates)) {
            parsedDates.forEach((d) => {
              const clean = String(d || '').trim();
              if (clean) dailyDateSet.add(clean);
            });
          }
        }
        if (rawDailySizes) {
          const parsedSizes = extractDailySizesForDate(JSON.parse(rawDailySizes), todayDateKey);
          dailySizes = {
            '6x6': dailySizes['6x6'] || parsedSizes['6x6'],
            '7x7': dailySizes['7x7'] || parsedSizes['7x7'],
          };
        }
        if (!activeBoardSummary && rawActiveSummary) {
          activeBoardSummary = normalizeActiveBoardSummary(JSON.parse(rawActiveSummary));
        }
        if (!dailyBonusConsumedToday && String(rawConsumed || '').trim() === todayDateKey) {
          dailyBonusConsumedToday = true;
        }
        const asyncPinnedRecord = rawPinned ? JSON.parse(rawPinned) : null;
        const asyncPerksStore = rawPerks ? JSON.parse(rawPerks) : null;
        const asyncCumulativePinned = extractCumulativePinnedLabels(
          asyncPinnedRecord,
          asyncPerksStore,
          campaignStartedAt,
        );
        if (asyncCumulativePinned != null && (pinnedClueCount == null || asyncCumulativePinned > pinnedClueCount)) {
          pinnedClueCount = asyncCumulativePinned;
        }
        if (storyTruthEntries.length === 0 && rawStoryTruths) {
          const parsedTruths = extractCampaignStoryTruths(JSON.parse(rawStoryTruths), campaignStartedAt);
          if (parsedTruths.length > 0) storyTruthEntries = parsedTruths;
        }
      } catch (_e) {
        // Ignore unavailable AsyncStorage
      }
      const dailyCompletedToday = dailyDateSet.has(todayDateKey) || dailySizes['6x6'] || dailySizes['7x7'];
      const dailyCompletedCount = dailyDateSet.size;
      const completedCaseKeys = Array.from(completedCaseKeySet);
      if (!cancelled) {
        setMasteryCounts((prev) => (
          prev.hard === hard
          && prev.pure === pure
          && prev.flawless === flawless
          && prev.par === par
          && prev.completedCaseKeys.length === completedCaseKeys.length
          && prev.dailyCompletedToday === dailyCompletedToday
          && prev.dailyCompletedCount === dailyCompletedCount
          && prev.dailySizes?.['6x6'] === dailySizes['6x6']
          && prev.dailySizes?.['7x7'] === dailySizes['7x7']
          && prev.activeBoardSummary?.lockedCount === activeBoardSummary?.lockedCount
          && prev.activeBoardSummary?.totalPairs === activeBoardSummary?.totalPairs
          && prev.activeBoardSummary?.caseNumber === activeBoardSummary?.caseNumber
          && prev.dailyBonusConsumedToday === dailyBonusConsumedToday
          && prev.pinnedClueCount === pinnedClueCount
          && prev.storyTruthEntries.length === storyTruthEntries.length
            ? prev
            : {
              hard,
              pure,
              flawless,
              par,
              completedCaseKeys,
              dailyCompletedToday,
              dailyCompletedCount,
              dailySizes,
              activeBoardSummary,
              dailyBonusConsumedToday,
              pinnedClueCount,
              storyTruthEntries,
            }
        ));
      }
    };
    loadMastery();
    const unsubscribe = typeof navigation?.addListener === 'function'
      ? navigation.addListener('focus', loadMastery)
      : null;
    return () => {
      cancelled = true;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [navigation, storyCacheVersion, underMap.nodes.length, fallbackPinnedCount, todayDateKey, campaignStartedAt]);

  const truths = useMemo(
    () => countMergedStoryTruths(underMap.nodes, masteryCounts.storyTruthEntries),
    [underMap.nodes, masteryCounts.storyTruthEntries],
  );

  // Cumulative unique tapped clues across active Issue/campaign (never resets on Part B)
  const fragments = masteryCounts.pinnedClueCount != null
    ? masteryCounts.pinnedClueCount
    : fallbackPinnedCount;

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

  const campaignDone = Boolean(storyCampaign.completed);
  const awaitingDecision = Boolean(storyCampaign.awaitingDecision && storyCampaign.pendingDecisionCase);
  const rawCompletedCaseNumbers = Array.isArray(storyCampaign.completedCaseNumbers) ? storyCampaign.completedCaseNumbers : [];
  const completedCaseNumbers = useMemo(
    () => Array.from(new Set([
      ...rawCompletedCaseNumbers.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean),
      ...completedDescentCases,
      ...(Array.isArray(masteryCounts.completedCaseKeys) ? masteryCounts.completedCaseKeys : []),
    ])),
    [rawCompletedCaseNumbers, completedDescentCases, masteryCounts.completedCaseKeys],
  );
  const branchingChoices = Array.isArray(storyCampaign.branchingChoices) ? storyCampaign.branchingChoices : [];

  // Always follow storyCampaign's authoritative open subchapter so returning from
  // 001B -> 001C (or any stale activeCaseId / completed descent) immediately advances to next Part.
  const caseNumber = useMemo(() => {
    let resolved = awaitingDecision
      ? storyCampaign.pendingDecisionCase
      : (storyCampaign?.currentCaseNumber || storyCampaign?.activeCaseNumber || activeCase?.caseNumber || '001A');

    if (!campaignDone && !awaitingDecision && resolved) {
      let guard = 0;
      while (completedCaseNumbers.includes(String(resolved).trim().toUpperCase()) && resolved !== '012C' && guard < 36) {
        const nextNum = nextSequentialCaseNumber(resolved);
        if (nextNum === resolved) break;
        resolved = nextNum;
        guard += 1;
      }
    }
    return resolved || '001A';
  }, [
    awaitingDecision,
    campaignDone,
    storyCampaign?.pendingDecisionCase,
    storyCampaign?.activeCaseNumber,
    activeCase?.caseNumber,
    completedCaseNumbers,
  ]);

  const chapterStr = caseNumber.slice(0, 3);
  const letter = caseNumber.slice(3, 4) || 'A';
  const parsedCaseChapter = parseInt(chapterStr, 10);
  const storyChapter = Number.isFinite(parsedCaseChapter) ? parsedCaseChapter : (storyCampaign.chapter || 1);
  const unlockMs = nextStoryUnlockAt ? new Date(nextStoryUnlockAt).getTime() : 0;
  const storyLocked = Boolean(
    !awaitingDecision &&
    dailyPacingEnabled &&
    !fullUnlockOwned &&
    Number.isFinite(unlockMs) &&
    unlockMs > Date.now(),
  );
  const caseCompleted = !awaitingDecision && completedCaseNumbers.includes(caseNumber);
  const caseRead = awaitingDecision
    || branchingChoices.some((bc) => bc?.caseNumber === caseNumber && bc?.isComplete !== false)
    || caseCompleted;

  // Pull cached generated chapter title when available so Desk matches CaseFileScreen.
  const pathKey = useMemo(
    () => resolveStoryPathKey(caseNumber, storyCampaign),
    [caseNumber, storyCampaign],
  );
  const previousBranchingPath = useMemo(
    () => getPreviousBranchingPath(caseNumber, branchingChoices),
    [caseNumber, branchingChoices],
  );
  const cachedStoryEntry = useMemo(
    () => getStoryEntry(caseNumber, pathKey, previousBranchingPath),
    [caseNumber, pathKey, previousBranchingPath, storyCacheVersion],
  );
  const [asyncCachedTitle, setAsyncCachedTitle] = useState({ caseNumber: null, title: null });

  useEffect(() => {
    if (!isDynamicChapter(caseNumber) || validTitle(cachedStoryEntry?.title)) {
      return undefined;
    }
    let cancelled = false;
    getStoryEntryAsync(caseNumber, pathKey, previousBranchingPath)
      .then((entry) => {
        if (cancelled) return;
        const resolved = validTitle(entry?.title);
        if (resolved) {
          setAsyncCachedTitle({ caseNumber, title: resolved });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [caseNumber, pathKey, previousBranchingPath, cachedStoryEntry?.title]);

  // Crisp 3-part Issue arc: PART A · MAP -> PART B · MAP -> PART C · THEORY
  const upperLetter = letter.toUpperCase();
  const activePartIndex = campaignDone
    ? 3
    : upperLetter === 'C'
      ? 2
      : upperLetter === 'B'
        ? 1
        : 0;

  const solved = caseCompleted;
  const latestTheory = Array.isArray(underMap?.theories) && underMap.theories.length ? underMap.theories[0] : null;
  const latestConfirmedNode = useMemo(() => {
    const nodes = Array.isArray(underMap?.nodes) ? underMap.nodes : [];
    return nodes.find((n) => n && (n.revelation || n.label) && !n.unresolvedReading && !n.foilClaimed) || null;
  }, [underMap?.nodes]);
  const latestChoiceEntry = useMemo(() => {
    const history = Array.isArray(storyCampaign?.choiceHistory) ? storyCampaign.choiceHistory : [];
    return history.length > 0 ? history[history.length - 1] : null;
  }, [storyCampaign?.choiceHistory]);
  const latestFragmentLabel = useMemo(() => {
    const frags = Array.isArray(underMap?.fragments) ? underMap.fragments : [];
    return frags[0]?.label || null;
  }, [underMap?.fragments]);

  const returningRecap = useMemo(() => {
    if (latestConfirmedNode) {
      const raw = String(latestConfirmedNode.revelation || latestConfirmedNode.label)
        .trim()
        .replace(/[.!?…]+$/, '')
        .replace(
          /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?\s+(future\s+date|date|postmark|entry|letter|note|stamp|ledger|sheet|mark|seal)\b/i,
          'The $&',
        );
      const clipped = truncateAtWordBoundary(raw, 96);
      const endsEllipsis = clipped.endsWith('…');
      return `Mapped: “${clipped}${endsEllipsis ? '' : '.'}” Follow where the trail breaks next.`;
    }
    if (latestChoiceEntry?.optionTitle) {
      const clippedChoice = truncateAtWordBoundary(latestChoiceEntry.optionTitle, 72);
      return `After “${clippedChoice}”, Marden shifts around your next lead.`;
    }
    if (latestFragmentLabel) {
      const extraCount = Math.max(0, fragments - 1);
      return extraCount > 0
        ? `Pinned “${latestFragmentLabel}” and ${extraCount} other ${extraCount === 1 ? 'clue' : 'clues'}. Open the dossier to follow the lead.`
        : `Pinned “${latestFragmentLabel}” to the board. Open the dossier to see where it leads.`;
    }
    return null;
  }, [latestConfirmedNode, latestChoiceEntry, latestFragmentLabel, fragments]);

  const sealedTheoryClipped = latestTheory?.interpretation
    ? truncateAtWordBoundary(String(latestTheory.interpretation).trim().replace(/[.!?…]+$/, ''), 96)
    : null;
  const teaser = campaignDone
    ? 'Twelve chapters mapped. The file is closed, yet Marden keeps what you read into it.'
    : storyLocked && sealedTheoryClipped
      ? `Sealed: “${sealedTheoryClipped}${sealedTheoryClipped.endsWith('…') ? '' : '.'}” When the lock lifts, Marden answers.`
      : !caseRead
        ? ((fragments > 0 || truths > 0) && returningRecap
          ? returningRecap
          : 'A sealed letter waits under the desk lamp. Follow where the ink leads.')
        : upperLetter === 'C'
          ? 'The signs are on the table. Commit the theory Marden must answer next.'
          : 'You pulled clues from the scene. Link matching symbols on the Under-Map.';

  const activeStoryResume = Boolean(
    masteryCounts.activeBoardSummary?.asPuzzle
    && (!masteryCounts.activeBoardSummary.caseNumber || masteryCounts.activeBoardSummary.caseNumber === caseNumber),
  );

  const primaryLabel = activeStoryResume
    ? 'Resume the Map'
    : campaignDone
      ? 'Revisit the ending'
      : storyLocked
        ? 'Pick up the trail'
        : solved
          ? 'Review the case'
          : !caseRead
            ? (completedCaseNumbers.length > 0 ? 'Continue Case' : 'Open Case')
            : upperLetter === 'C'
              ? 'Seal your theory'
              : 'Open the Map';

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
          res.error || 'The line to Marden cut out. Check your connection and try again.',
        );
      }
    } catch (err) {
      setStartError(
        err?.message || 'The line to Marden cut out. Check your connection and try again.',
      );
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, []);

  const onPrimary = campaignDone && onViewEnding
    ? onViewEnding
    : storyLocked && onPickUpTrail ? onPickUpTrail : onStartCase;
  const nativeBuildBadge = getNativeBuildBadge();

  const matchedActiveTitle = activeCase?.caseNumber === caseNumber ? validTitle(activeCase?.title) : null;
  const hydratedTitle = asyncCachedTitle.caseNumber === caseNumber ? validTitle(asyncCachedTitle.title) : null;
  const dossierTitle =
    validTitle(cachedStoryEntry?.title)
    || hydratedTitle
    || matchedActiveTitle
    || validTitle(getCaseByNumber(caseNumber)?.title)
    || validTitle(activeCase?.title)
    || 'Untitled Case File';
  const casebookAction = onOpenArchive || onOpenCodex || onOpenChapterSelect || onOpenStoryCampaign;

  // Sync header clock to active chapter's in-story timestamp (falls back to 2:14 AM only on fresh start)
  const deskClockTime = useMemo(() => {
    const fromEntry = extractClockTimeFromEntry(cachedStoryEntry)
      || extractClockTimeFromEntry(activeCase)
      || extractClockTimeFromEntry(getCaseByNumber(caseNumber));
    if (fromEntry) return fromEntry;
    const hasProgress = completedCaseNumbers.length > 0 || fragments > 0 || truths > 0 || caseRead;
    if (!hasProgress) return '2:14 AM';
    if (upperLetter === 'C') return '5:49 PM';
    if (upperLetter === 'B') return '5:04 PM';
    return '4:47 PM';
  }, [cachedStoryEntry, activeCase, caseNumber, completedCaseNumbers.length, fragments, truths, caseRead, upperLetter]);

  const handlePrimaryPress = () => {
    if (activeStoryResume) {
      const active = masteryCounts.activeBoardSummary;
      triggerSelection();
      if (typeof navigation?.navigate === 'function' && active) {
        navigation.navigate('UnderMap', {
          asPuzzle: true,
          mode: active.mode || 'story',
          caseNumber: active.caseNumber || caseNumber,
          difficulty: active.difficulty || 'standard',
          resumeActive: true,
        });
      } else {
        onOpenCaseBoard?.();
      }
      return;
    }
    triggerSelection();
    runPrimary(onPrimary);
  };

  const onDailyStirPress = tap(() => {
    const active = masteryCounts.activeBoardSummary;
    if (active && !active.asPuzzle && typeof navigation?.navigate === 'function') {
      navigation.navigate('UnderMap', { asPuzzle: false, mode: active.mode || 'daily', difficulty: active.difficulty || 'standard', resumeActive: true });
      return;
    }
    onOpenCaseBoard?.();
  });

  const topInset = Math.max(insets?.top || 0, 12);
  const bottomInset = Math.max(insets?.bottom || 0, 16);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.container, { paddingBottom: bottomInset + 20 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Atmospheric Noir Desk Artwork Header */}
        <View style={styles.heroWindow}>
          <Image
            source={COMIC_SCREENS.desk_window}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            pointerEvents="none"
          />
          <LinearGradient
            colors={['rgba(16,13,10,0.72)', 'rgba(16,13,10,0.16)', 'rgba(16,13,10,0.52)', '#100D0A']}
            locations={[0, 0.34, 0.74, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          <View style={[styles.topBar, { paddingTop: topInset + 6 }]}>
            <View style={styles.locationTagScrim}>
              <Text style={styles.locationTag} numberOfLines={1} testID="desk-clock-tag">
                {`MARDEN · ${deskClockTime}`}
              </Text>
            </View>
          </View>

          <View style={styles.masthead} pointerEvents="none">
            <Text style={styles.mastheadKicker}>
              {`ISSUE ${String(storyChapter).padStart(2, '0')} · RAY COYLE`}
            </Text>
            <Text style={styles.mastheadTitle}>Dead Letters</Text>
          </View>
        </View>

        <Stagger reducedMotion={reducedMotion} step={55} style={styles.bodyStack}>
          {/* 2. Hero Active Case Dossier Card */}
          <View style={styles.sectionPad}>
            <View style={styles.dossierCard} testID="desk-case-dossier-card">
              <View style={styles.dossierTopHighlight} pointerEvents="none" />
              <View style={styles.dossierHeader}>
                <View style={styles.waxStamp}>
                  <Text style={styles.waxStampText}>
                    {`CASE ${String(storyChapter).padStart(3, '0')}`}
                  </Text>
                </View>
                <Text style={styles.dossierPartLabel}>
                  {campaignDone
                    ? 'SEASON COMPLETE'
                    : solved
                      ? `PART ${upperLetter} · CLOSED`
                      : storyLocked
                        ? `PART ${upperLetter} · SEALED`
                        : `PART ${upperLetter} · OPEN`}
                </Text>
              </View>

              <Text style={styles.dossierTitle} numberOfLines={2}>
                {dossierTitle}
              </Text>
              <Text style={styles.dossierHook} numberOfLines={2}>
                {teaser}
              </Text>

              <PressableScale
                onPress={handlePrimaryPress}
                disabled={starting}
                reducedMotion={reducedMotion}
                style={[styles.brassCtaWrap, starting && { opacity: 0.65 }]}
                haptic={false}
                accessibilityRole="button"
                accessibilityLabel={starting ? 'Opening the file' : primaryLabel}
                testID={activeStoryResume ? 'desk-resume-undermap-btn' : 'desk-primary-cta'}
              >
                <LinearGradient
                  colors={['#E9BE6E', '#D4A24E', '#B48030']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={styles.brassCta}
                >
                  <View style={styles.brassCtaHighlight} pointerEvents="none" />
                  <Text style={styles.brassCtaText}>
                    {starting ? 'Opening the file…' : primaryLabel}
                  </Text>
                  <MaterialCommunityIcons
                    name={starting ? 'dots-horizontal' : 'arrow-right'}
                    size={19}
                    color="#140F0A"
                  />
                </LinearGradient>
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
                  {latestTheory?.interpretation
                    ? `The city answers in ${countdown}`
                    : `Next chapter unlocks in ${countdown}`}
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
            </View>
          </View>

          {/* 3. Tactile Daily Map Card */}
          <View style={styles.sectionPad}>
            <PressableScale
              onPress={onDailyStirPress}
              reducedMotion={reducedMotion}
              style={styles.dailyMapCard}
              haptic={false}
              accessibilityRole="button"
              accessibilityLabel="Open Daily Map"
              testID="desk-daily-map-card"
            >
              <View style={styles.dailyMapTopHighlight} pointerEvents="none" />
              <View style={styles.pipeEmblem}>
                <Svg width={48} height={44}>
                  <Line x1="12" y1="31" x2="24" y2="31" stroke="rgba(227, 180, 98, 0.32)" strokeWidth="8" strokeLinecap="round" />
                  <Line x1="24" y1="31" x2="24" y2="13" stroke="rgba(227, 180, 98, 0.32)" strokeWidth="8" strokeLinecap="round" />
                  <Line x1="24" y1="13" x2="36" y2="13" stroke="rgba(227, 180, 98, 0.32)" strokeWidth="8" strokeLinecap="round" />
                  <Line x1="12" y1="31" x2="24" y2="31" stroke="#E3B462" strokeWidth="3.5" strokeLinecap="round" />
                  <Line x1="24" y1="31" x2="24" y2="13" stroke="#E3B462" strokeWidth="3.5" strokeLinecap="round" />
                  <Line x1="24" y1="13" x2="36" y2="13" stroke="#E3B462" strokeWidth="3.5" strokeLinecap="round" />
                  <Circle cx="12" cy="31" r="6" fill="#181410" stroke="#E3B462" strokeWidth="2" />
                  <Circle cx="12" cy="31" r="2.6" fill="#F5C463" />
                  <Circle cx="36" cy="13" r="6" fill="#181410" stroke="#E3B462" strokeWidth="2" />
                  <Circle cx="36" cy="13" r="2.6" fill="#F5C463" />
                </Svg>
              </View>
              <View style={styles.dailyMapCopy}>
                <Text style={styles.dailyMapTitle}>Daily Map</Text>
                <Text style={styles.dailyMapSub} numberOfLines={1}>
                  Daily grid · Standard & Hard
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color="#D4A857" />
            </PressableScale>
          </View>

          {/* 4. Quiet Minimal Footer Links Row */}
          <View style={styles.footerWrap}>
            <View style={styles.footerRule} />
            <View style={styles.footerRow}>
              <Pressable
                onPress={tap(casebookAction)}
                style={styles.footerLink}
                accessibilityRole="button"
                accessibilityLabel="Open Casebook"
                testID="desk-footer-casebook"
              >
                <MaterialCommunityIcons name="book-open-page-variant-outline" size={16} color="#C8BEB0" />
                <Text style={styles.footerLinkText}>Casebook</Text>
              </Pressable>

              <View style={styles.footerDot} />

              <Pressable
                onPress={tap(onOpenSettings)}
                style={styles.footerLink}
                accessibilityRole="button"
                accessibilityLabel="Settings"
                testID="desk-footer-settings"
              >
                <MaterialCommunityIcons name="cog-outline" size={16} color="#C8BEB0" />
                <Text style={styles.footerLinkText}>Settings</Text>
              </Pressable>
            </View>

            {nativeBuildBadge ? (
              <Text testID="desk-native-build-badge" style={styles.buildBadge}>
                {nativeBuildBadge}
              </Text>
            ) : null}
          </View>
        </Stagger>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#100D0A',
  },
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
  },
  heroWindow: {
    position: 'relative',
    height: 236,
    width: '100%',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    zIndex: 5,
  },
  locationTagScrim: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(16, 13, 10, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.2)',
  },
  locationTag: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 1.9,
    color: '#F1E5D0',
    overflow: 'visible',
  },
  masthead: {
    paddingHorizontal: 22,
    paddingBottom: 18,
    zIndex: 4,
  },
  mastheadKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.6,
    color: '#E3B462',
    marginBottom: 4,
  },
  mastheadTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 34,
    lineHeight: 38,
    color: '#F6ECDB',
    textShadowColor: 'rgba(0, 0, 0, 0.78)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 12,
    overflow: 'visible',
  },
  bodyStack: {
    gap: 16,
    paddingTop: 6,
  },
  sectionPad: {
    paddingHorizontal: 20,
  },
  dossierCard: {
    position: 'relative',
    backgroundColor: '#1E1914',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.18)',
    borderTopColor: 'rgba(241, 197, 114, 0.34)',
    padding: 22,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.52,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  dossierTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: 1.5,
    backgroundColor: 'rgba(248, 224, 174, 0.28)',
  },
  dossierHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  waxStamp: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#A62B2B',
    borderWidth: 1,
    borderColor: 'rgba(248, 210, 175, 0.34)',
    shadowColor: '#5B1111',
    shadowOpacity: 0.45,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  waxStampText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.6,
    color: '#F9ECE4',
  },
  dossierPartLabel: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 1.8,
    color: '#B8AD9E',
  },
  dossierTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 25,
    lineHeight: 31,
    color: '#F6ECDB',
    marginBottom: 8,
  },
  dossierHook: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    lineHeight: 22,
    color: '#C8BEB0',
    marginBottom: 20,
  },
  brassCtaWrap: {
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.42,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  brassCta: {
    minHeight: 52,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 236, 184, 0.42)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  brassCtaHighlight: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    height: 1,
    backgroundColor: 'rgba(255, 248, 224, 0.6)',
  },
  brassCtaText: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 16.5,
    letterSpacing: 0.3,
    color: '#140F0A',
  },
  errorBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(166, 43, 43, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(224, 108, 92, 0.42)',
    gap: 8,
  },
  errorText: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#F5CFC8',
  },
  retryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#E3B462',
  },
  retryBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.4,
    color: '#140F0A',
  },
  lockNote: {
    fontFamily: FONTS.mono,
    fontSize: 11.5,
    letterSpacing: 0.8,
    color: '#D4A857',
    textAlign: 'center',
    marginTop: 14,
  },
  bribeTouch: {
    marginTop: 8,
    paddingVertical: 6,
    alignItems: 'center',
  },
  bribeNote: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    color: '#E07A5F',
    textDecorationLine: 'underline',
  },
  dailyMapCard: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 16,
    backgroundColor: '#17151C',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.16)',
    borderTopColor: 'rgba(241, 197, 114, 0.28)',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  dailyMapTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 18,
    right: 18,
    height: 1,
    backgroundColor: 'rgba(248, 224, 174, 0.22)',
  },
  pipeEmblem: {
    width: 48,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#110E14',
    borderWidth: 1,
    borderColor: 'rgba(227, 180, 98, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dailyMapCopy: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
    gap: 3,
  },
  dailyMapTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 19,
    color: '#F6ECDB',
  },
  dailyMapSub: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    color: '#B8AD9E',
  },
  footerWrap: {
    paddingHorizontal: 28,
    paddingTop: 10,
    alignItems: 'center',
  },
  footerRule: {
    width: '100%',
    height: 1,
    backgroundColor: 'rgba(241, 197, 114, 0.14)',
    marginBottom: 12,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  footerLink: {
    minHeight: 44,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  footerLinkText: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    letterSpacing: 0.4,
    color: '#C8BEB0',
  },
  footerDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(227, 180, 98, 0.45)',
  },
  buildBadge: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1.1,
    color: '#8E8778',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
});
