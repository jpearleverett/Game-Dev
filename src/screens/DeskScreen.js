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
          : 'Tap glowing clues as you read. Your choices shape where the night goes.')
        : upperLetter === 'C'
          ? 'The signs are on the table. Commit the theory Marden must answer next.'
          : 'You pulled clues from the scene. Link them on the Under-Map to uncover what hides beneath.';

  const primaryLabel = campaignDone
    ? 'Revisit the ending'
    : storyLocked
      ? 'Pick up the trail'
      : solved
        ? 'Review the case file'
        : !caseRead
          ? 'Open case file'
          : upperLetter === 'C'
            ? 'Seal your theory'
            : 'Open the Under-Map';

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
  const onDailyStirPress = tap(() => { onOpenCaseBoard?.(); });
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
  const chapterAction = onOpenChapterSelect || onOpenStoryCampaign;
  const hasDailyStir = Boolean(stirFragment && !stir?.resolved);
  const isTheoryPart = upperLetter === 'C';
  const bankedBonusCount = masteryCounts.dailyBonusConsumedToday
    ? 0
    : Math.max(
      pendingProbeBonus(underMap),
      masteryCounts.dailyCompletedToday ? 1 : 0,
    );
  const bankedToolBadge = bankedBonusCount <= 0
    ? null
    : isTheoryPart
      ? (bankedBonusCount % 2 === 1
        ? '+1 PURGE BANKED · READY FOR NEXT UNDER-MAP'
        : '+1 BRIDGE BANKED · READY FOR NEXT UNDER-MAP')
      : (bankedBonusCount % 2 === 1
        ? '+1 PURGE READY'
        : '+1 BRIDGE READY');
  const effectiveDailyStreak = Math.max(
    mappingStreak,
    Number(underMap?.bestDailyStreak) || 0,
    masteryCounts.dailyCompletedCount || 0,
  );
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

  // Exclude non-grid Part C Theory relations from denominator when Parts A & B are mapped
  const prevPartACase = formatCaseNumber(storyChapter, 1);
  const prevPartBCase = formatCaseNumber(storyChapter, 2);
  const effectiveRelationDenominator = isTheoryPart
    && completedCaseNumbers.includes(prevPartACase)
    && completedCaseNumbers.includes(prevPartBCase)
    ? truths
    : Math.max(truths, unlockedRelationCount);

  const topInset = Math.max(insets?.top || 0, 12);
  const bottomInset = Math.max(insets?.bottom || 0, 14);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.container, { paddingBottom: bottomInset + 20 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Clean full-bleed graphic-novel rain window — unobstructed artwork */}
        <View style={styles.heroWindow}>
          <Image
            source={COMIC_SCREENS.desk_window}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            pointerEvents="none"
          />
          <LinearGradient
            colors={['rgba(10,8,8,0.72)', 'rgba(10,8,8,0.12)', 'rgba(10,8,8,0.28)', '#0D0B0A']}
            locations={[0, 0.34, 0.72, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          {/* Top utility bar */}
          <View style={[styles.topBar, { paddingTop: topInset + 6 }]}>
            <Text style={styles.locationTag} numberOfLines={1} testID="desk-clock-tag">
              {`MARDEN · ${deskClockTime}`}
            </Text>
            <View style={styles.topActions}>
              {onOpenMenu ? (
                <Pressable
                  onPress={tap(onOpenMenu)}
                  style={styles.iconBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Field Manual"
                >
                  <MaterialCommunityIcons name="book-open-variant" size={19} color={COLORS.offWhite} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={tap(onOpenSettings)}
                style={styles.iconBtn}
                accessibilityRole="button"
                accessibilityLabel="Settings"
              >
                <MaterialCommunityIcons name="cog-outline" size={19} color={COLORS.offWhite} />
              </Pressable>
            </View>
          </View>

          {/* Editorial cover masthead nestled cleanly at the bottom edge of the art */}
          <View style={styles.masthead} pointerEvents="none">
            <Text style={styles.mastheadKicker}>RAY COYLE · ISSUE {String(storyChapter).padStart(2, '0')}</Text>
            <Text style={styles.mastheadTitle}>DEAD LETTERS</Text>
          </View>
        </View>

        <Stagger reducedMotion={reducedMotion} distance={14}>
          {/* Current Issue Card: dark editorial with tactile brass hairline frame */}
          <View style={styles.sectionPad}>
            <View style={styles.issueCard}>
              <View style={styles.issueAccentBar} pointerEvents="none" />
              <View style={styles.brassInnerFrame} pointerEvents="none" testID="desk-case-brass-frame">
                <View style={[styles.brassCorner, styles.brassCornerTL]} />
                <View style={[styles.brassCorner, styles.brassCornerTR]} />
                <View style={[styles.brassCorner, styles.brassCornerBL]} />
                <View style={[styles.brassCorner, styles.brassCornerBR]} />
              </View>
              <View style={styles.issueHeaderRow}>
                <Text style={styles.issueCode}>CASE {chapterStr} · {letter}</Text>
                <View style={[styles.statusPill, (solved || campaignDone) && styles.statusPillClosed]}>
                  <Text style={[styles.statusPillText, (solved || campaignDone) && styles.statusPillTextClosed]}>
                    {solved || campaignDone ? 'CLOSED' : 'OPEN'}
                  </Text>
                </View>
              </View>

              <Text style={styles.issueTitle}>{dossierTitle}</Text>
              <Text style={styles.issueTeaser}>{teaser}</Text>

              {/* Crystal-clear 3-part Issue rhythm (Part A Map -> Part B Map -> Part C Theory) */}
              <View style={styles.stageRow}>
                {ISSUE_PARTS.map((part, idx) => {
                  const isDone = idx < activePartIndex || (idx === activePartIndex && caseCompleted);
                  const isActive = !campaignDone && idx === activePartIndex && !caseCompleted;
                  return (
                    <View key={part.key} style={styles.stageItem}>
                      <View
                        style={[
                          styles.stageBar,
                          isDone && styles.stageBarDone,
                          isActive && styles.stageBarActive,
                        ]}
                      />
                      <Text
                        style={[
                          styles.stageLabel,
                          isDone && styles.stageLabelDone,
                          isActive && styles.stageLabelActive,
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {part.label}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {bankedBonusCount > 0 && !campaignDone && !isTheoryPart ? (
                <View style={styles.caseBankedBonusPill} testID="desk-case-banked-bonus-pill">
                  <Text style={styles.caseBankedBonusText}>
                    {bankedBonusCount === 1
                      ? '✦ +1 PURGE BANKED FROM DAILY DRIFT'
                      : `✦ +1 PURGE & +1 BRIDGE BANKED FROM DAILY DRIFT`}
                  </Text>
                </View>
              ) : null}

              <PressableScale
                onPress={() => { triggerSelection(); runPrimary(onPrimary); }}
                disabled={starting}
                reducedMotion={reducedMotion}
                style={[styles.primaryCta, starting && { opacity: 0.65 }]}
                haptic={false}
                accessibilityRole="button"
                accessibilityLabel={starting ? 'Opening the file' : primaryLabel}
              >
                <Text style={styles.primaryCtaText}>
                  {starting ? 'Opening the file…' : primaryLabel}
                </Text>
                <MaterialCommunityIcons
                  name={starting ? 'dots-horizontal' : 'arrow-right'}
                  size={18}
                  color="#180D08"
                />
              </PressableScale>

              {masteryCounts.activeBoardSummary ? (
                <Pressable
                  onPress={tap(() => {
                    const active = masteryCounts.activeBoardSummary;
                    if (typeof navigation?.navigate === 'function' && active) {
                      navigation.navigate('UnderMap', {
                        asPuzzle: Boolean(active.asPuzzle),
                        mode: active.mode,
                        caseNumber: active.caseNumber || caseNumber,
                        difficulty: active.difficulty || 'standard',
                        resumeActive: true,
                      });
                    } else {
                      onOpenCaseBoard?.();
                    }
                  })}
                  style={styles.resumeUnderMapCta}
                  accessibilityRole="button"
                  accessibilityLabel={`Resume active Under-Map, ${masteryCounts.activeBoardSummary.lockedCount} of ${masteryCounts.activeBoardSummary.totalPairs} sealed`}
                  testID="desk-resume-undermap-btn"
                >
                  <MaterialCommunityIcons name="vector-polyline" size={16} color={COLORS.underCyan} />
                  <Text style={styles.resumeUnderMapCtaText}>
                    {`RESUME UNDER-MAP · ${masteryCounts.activeBoardSummary.lockedCount}/${masteryCounts.activeBoardSummary.totalPairs} SEALED`}
                  </Text>
                  <MaterialCommunityIcons name="arrow-right" size={16} color={COLORS.underCyan} />
                </Pressable>
              ) : null}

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

          {/* Under-Map Card: absorbs daily stir cleanly when present */}
          <View style={[styles.sectionPad, { marginTop: 10 }]}>
            <PressableScale
              onPress={hasDailyStir ? onDailyStirPress : tap(onOpenCaseBoard)}
              reducedMotion={reducedMotion}
              style={[styles.underMapCard, hasDailyStir && styles.underMapCardStir]}
              haptic={false}
              accessibilityRole="button"
              accessibilityLabel={hasDailyStir ? 'Open Daily Marden Drift Under-Map' : 'Open The Under-Map'}
            >
              <View style={styles.constellationIcon}>
                <Svg width={52} height={44}>
                  <Line x1="10" y1="12" x2="36" y2="22" stroke={COLORS.underViolet} strokeWidth="1.5" opacity="0.85" />
                  <Line x1="36" y1="22" x2="22" y2="36" stroke={COLORS.underCyan} strokeWidth="1.5" opacity="0.85" />
                  <Circle cx="10" cy="12" r="3" fill={COLORS.kindSymbol} />
                  <Circle cx="36" cy="22" r="3.4" fill={COLORS.kindPhenomenon} />
                  <Circle cx="22" cy="36" r="3" fill={COLORS.kindPlace} />
                  <Circle cx="44" cy="11" r="2.2" fill={COLORS.kindPerson} opacity="0.85" />
                </Svg>
              </View>
              <View style={styles.underMapCopy}>
                <View style={styles.underMapKickerRow}>
                  <Text style={[styles.underMapKicker, hasDailyStir && { color: COLORS.underCyan }]} numberOfLines={1}>
                    {hasDailyStir ? '◆ DAILY MARDEN DRIFT' : 'LEY-LINE GRID'}
                  </Text>
                  {effectiveDailyStreak >= 1 ? (
                    <View style={styles.dailyStreakBadge} testID="desk-daily-streak-badge">
                      <Text style={styles.dailyStreakBadgeText}>
                        {`${effectiveDailyStreak} DAY STREAK`}
                      </Text>
                    </View>
                  ) : null}
                  {bankedToolBadge ? (
                    <View style={styles.bankedToolBadge} testID="desk-banked-tool-badge">
                      <Text style={styles.bankedToolBadgeText}>{bankedToolBadge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.underMapTitle}>The Under-Map</Text>
                <Text style={styles.underMapSub} numberOfLines={1}>
                  {hasDailyStir
                    ? '6×6 & 7×7 · +1 bonus tool'
                    : effectiveRelationDenominator > 0
                      ? `${truths}/${effectiveRelationDenominator} truths mapped · Issue ${String(storyChapter).padStart(2, '0')}`
                      : truths > 0
                        ? `${truths} ${truths === 1 ? 'truth' : 'truths'} mapped · Issue ${String(storyChapter).padStart(2, '0')}`
                        : `${fragments} clues pinned · practice open`}
                </Text>
                {(hasDailyStir && dailyModifier?.label) || masteryCounts.dailySizes?.['6x6'] || masteryCounts.dailySizes?.['7x7'] ? (
                  <View style={styles.dailyBadgesRow}>
                    {hasDailyStir && dailyModifier?.label ? (
                      <View style={styles.dailyModifierBadge} testID="desk-daily-modifier-badge">
                        <Text style={styles.dailyModifierText} numberOfLines={1} ellipsizeMode="tail">
                          {String(dailyModifier.label).split(' · ').slice(0, 2).join(' · ')}
                        </Text>
                      </View>
                    ) : null}
                    {masteryCounts.dailySizes?.['6x6'] ? (
                      <View style={styles.dailySizeDoneBadge} testID="desk-daily-6x6-badge">
                        <Text style={styles.dailySizeDoneText}>6×6 ✓</Text>
                      </View>
                    ) : null}
                    {masteryCounts.dailySizes?.['7x7'] ? (
                      <View style={styles.dailySizeDoneBadge} testID="desk-daily-7x7-badge">
                        <Text style={styles.dailySizeDoneText}>7×7 ✓</Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
                {(hasDailyStir || masteryCounts.dailyCompletedToday || effectiveDailyStreak >= 1) ? (
                  <Text style={styles.dailyMutatorTeaser} testID="desk-daily-mutator-teaser" numberOfLines={1}>
                    New mutator rotates daily at midnight
                  </Text>
                ) : null}
                {(masteryCounts.hard > 0 || masteryCounts.pure > 0 || Math.max(masteryCounts.par, parFromStory) > 0 || Math.max(masteryCounts.flawless, flawlessFromStory) > 0) ? (
                  <View style={styles.masteryPillRow} testID="desk-mastery-pills">
                    {Math.max(masteryCounts.flawless, flawlessFromStory) > 0 ? (
                      <View style={styles.masteryPill} testID="desk-gold-mastery-pill">
                        <Text style={styles.masteryPillText}>GOLD ★{Math.max(masteryCounts.flawless, flawlessFromStory)}</Text>
                      </View>
                    ) : null}
                    {Math.max(masteryCounts.par, parFromStory) > 0 ? (
                      <View style={[styles.masteryPill, styles.parMasteryPill]} testID="desk-par-mastery-pill">
                        <Text style={[styles.masteryPillText, styles.parMasteryPillText]}>
                          {`PAR ★${Math.max(masteryCounts.par, parFromStory)}`}
                        </Text>
                      </View>
                    ) : null}
                    {masteryCounts.pure > 0 ? (
                      <View style={styles.masteryPill} testID="desk-purist-mastery-pill">
                        <Text style={styles.masteryPillText}>PURIST ★{masteryCounts.pure}</Text>
                      </View>
                    ) : null}
                    {masteryCounts.hard > 0 ? (
                      <View style={[styles.masteryPill, styles.hardMasteryPill]} testID="desk-hard-mastery-pill">
                        <MaterialCommunityIcons name="shield-check-outline" size={11} color={COLORS.underCyan} />
                        <Text style={[styles.masteryPillText, styles.hardMasteryPillText]}>
                          {`7×7 · ${masteryCounts.hard}`}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={COLORS.underViolet} />
            </PressableScale>
          </View>

          {/* Clean 3-tile quick dock: CLUES and CODEX both open the Dossier/Codex cleanly */}
          <View style={[styles.dockRow, styles.sectionPad]}>
            <Pressable
              style={styles.dockTile}
              onPress={tap(onOpenCodex || onOpenArchive)}
              accessibilityRole="button"
              accessibilityLabel={`${fragments} clues collected. Open Codex`}
            >
              <Text style={styles.dockNum}>{String(fragments).padStart(2, '0')}</Text>
              <Text style={styles.dockLabel}>CLUES</Text>
            </Pressable>

            <Pressable
              style={styles.dockTile}
              onPress={tap(onOpenCodex || onOpenStats)}
              accessibilityRole="button"
              accessibilityLabel={`${truths} truths surfaced. Open Codex`}
            >
              <Text style={[styles.dockNum, { color: COLORS.underCyan }]}>{String(truths).padStart(2, '0')}</Text>
              <Text style={styles.dockLabel}>CODEX</Text>
            </Pressable>

            <Pressable
              style={styles.dockTile}
              onPress={tap(chapterAction)}
              accessibilityRole="button"
              accessibilityLabel={`Chapter ${storyChapter}. Open campaign progress`}
            >
              <Text style={styles.dockNum}>{`${String(storyChapter).padStart(2, '0')}${upperLetter}`}</Text>
              <Text style={styles.dockLabel}>{`PART ${upperLetter}`}</Text>
            </Pressable>
          </View>

          {/* 1-tap Branch Archive shortcut so players discover alternate routes cleanly */}
          {(onOpenArchive || chapterAction) ? (
            <View style={[styles.sectionPad, { marginTop: 8 }]}>
              <Pressable
                style={styles.branchArchiveRow}
                onPress={tap(onOpenArchive || chapterAction)}
                accessibilityRole="button"
                accessibilityLabel="Open Branch Archive to explore alternate routes"
                testID="desk-branch-archive-btn"
              >
                <View style={styles.branchArchiveLeft}>
                  <MaterialCommunityIcons name="source-branch" size={16} color={COLORS.amberLight} />
                  <Text style={styles.branchArchiveLabel}>BRANCH ARCHIVE</Text>
                  <Text style={styles.branchArchiveHint}>· Replay alternate routes</Text>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={18} color={COLORS.textMuted} />
              </Pressable>
            </View>
          ) : null}

          {mappingStreak > 0 && !hasDailyStir ? (
            <Text style={styles.streakFootnote}>
              ◆ {mappingStreak} day{mappingStreak === 1 ? '' : 's'} mapped
            </Text>
          ) : null}

          {nativeBuildBadge ? (
            <Text testID="desk-native-build-badge" style={styles.buildBadge}>
              {nativeBuildBadge}
            </Text>
          ) : null}
        </Stagger>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0B0A',
  },
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
  },
  heroWindow: {
    position: 'relative',
    height: 192,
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
  locationTag: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 2,
    color: 'rgba(246, 236, 219, 0.85)',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
    overflow: 'visible',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(14, 11, 10, 0.68)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  masthead: {
    paddingHorizontal: 22,
    paddingBottom: 12,
    gap: 3,
  },
  mastheadKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.6,
    color: COLORS.underCyan,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
    overflow: 'visible',
  },
  mastheadTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: 3,
    color: COLORS.offWhite,
    textShadowColor: 'rgba(0,0,0,0.92)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
    overflow: 'visible',
  },
  sectionPad: {
    paddingHorizontal: 20,
  },
  issueCard: {
    position: 'relative',
    backgroundColor: '#171310',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.28)',
    padding: 16,
    paddingLeft: 19,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  issueAccentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: COLORS.amberLight,
  },
  brassInnerFrame: {
    position: 'absolute',
    top: 5,
    left: 8,
    right: 5,
    bottom: 5,
    borderRadius: 11,
    borderWidth: 0.75,
    borderColor: 'rgba(212, 168, 87, 0.14)',
  },
  brassCorner: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderColor: 'rgba(241, 197, 114, 0.52)',
  },
  brassCornerTL: { top: -1, left: -1, borderTopWidth: 1.5, borderLeftWidth: 1.5, borderTopLeftRadius: 5 },
  brassCornerTR: { top: -1, right: -1, borderTopWidth: 1.5, borderRightWidth: 1.5, borderTopRightRadius: 5 },
  brassCornerBL: { bottom: -1, left: -1, borderBottomWidth: 1.5, borderLeftWidth: 1.5, borderBottomLeftRadius: 5 },
  brassCornerBR: { bottom: -1, right: -1, borderBottomWidth: 1.5, borderRightWidth: 1.5, borderBottomRightRadius: 5 },
  issueHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  issueCode: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 2,
    color: COLORS.amberLight,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(224, 113, 95, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(224, 113, 95, 0.45)',
  },
  statusPillClosed: {
    backgroundColor: 'rgba(123, 165, 141, 0.16)',
    borderColor: 'rgba(123, 165, 141, 0.45)',
  },
  statusPillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.6,
    color: COLORS.coralBright,
  },
  statusPillTextClosed: {
    color: COLORS.successGreen,
  },
  issueTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 25,
    lineHeight: 30,
    color: COLORS.offWhite,
    marginBottom: 8,
  },
  issueTeaser: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textSecondary,
    marginBottom: 18,
  },
  stageRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  stageItem: {
    flex: 1,
    gap: 6,
  },
  stageBar: {
    height: 3,
    borderRadius: 99,
    backgroundColor: 'rgba(245, 230, 205, 0.14)',
  },
  stageBarDone: {
    backgroundColor: COLORS.successGreen,
  },
  stageBarActive: {
    backgroundColor: COLORS.amberLight,
  },
  stageLabel: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    letterSpacing: 0.6,
    color: COLORS.textMuted,
  },
  stageLabelDone: {
    color: COLORS.successGreen,
  },
  stageLabelActive: {
    color: COLORS.amberLight,
    fontFamily: FONTS.monoBold,
  },
  caseBankedBonusPill: {
    alignSelf: 'flex-start',
    marginTop: -6,
    marginBottom: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(212, 168, 87, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.55)',
  },
  caseBankedBonusText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 0.9,
    color: COLORS.amberLight,
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: COLORS.amberLight,
    paddingHorizontal: 20,
    shadowColor: COLORS.amberLight,
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  primaryCtaText: {
    fontFamily: FONTS.primarySemiBold,
    fontWeight: '700',
    fontSize: 15,
    letterSpacing: 0.4,
    color: '#180D08',
  },
  errorBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(220, 98, 89, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(220, 98, 89, 0.45)',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.offWhite,
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 40,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.coralBright,
    backgroundColor: 'rgba(224, 113, 95, 0.18)',
  },
  retryBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.6,
    color: COLORS.offWhite,
  },
  lockNote: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.amberLight,
    textAlign: 'center',
    marginTop: 12,
  },
  bribeTouch: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  bribeNote: {
    fontFamily: FONTS.monoBold,
    fontSize: 11.5,
    color: COLORS.coralBright,
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  underMapCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 16,
    backgroundColor: '#151221',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.24)',
  },
  underMapCardStir: {
    borderColor: 'rgba(103, 232, 249, 0.48)',
    backgroundColor: '#131826',
  },
  constellationIcon: {
    width: 48,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  underMapCopy: {
    flex: 1,
    minWidth: 0,
    paddingRight: 10,
    gap: 2,
  },
  underMapKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  underMapKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.6,
    color: COLORS.underViolet,
  },
  dailyStreakBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(103, 232, 249, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.45)',
  },
  dailyStreakBadgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.9,
    color: COLORS.underCyan,
  },
  bankedToolBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(212, 168, 87, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.6)',
  },
  bankedToolBadgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.9,
    color: COLORS.amberLight,
  },
  underMapTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 18,
    color: COLORS.offWhite,
  },
  underMapSub: {
    fontFamily: FONTS.primary,
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  dailyBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  dailyModifierBadge: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexShrink: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(103, 232, 249, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.36)',
  },
  dailySizeDoneBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(94, 219, 168, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(94, 219, 168, 0.48)',
  },
  dailySizeDoneText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.7,
    color: '#7CE8BC',
  },
  resumeUnderMapCta: {
    marginTop: 8,
    minHeight: 42,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: 'rgba(19, 28, 42, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.55)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  resumeUnderMapCtaText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: COLORS.underCyan,
  },
  dailyModifierText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.7,
    color: COLORS.underCyan,
  },
  dailyMutatorTeaser: {
    fontFamily: FONTS.primary,
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 3,
  },
  masteryPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  masteryPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(212, 168, 87, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.52)',
  },
  hardMasteryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(103, 232, 249, 0.12)',
    borderColor: 'rgba(103, 232, 249, 0.42)',
  },
  parMasteryPill: {
    backgroundColor: 'rgba(167, 139, 250, 0.14)',
    borderColor: 'rgba(167, 139, 250, 0.48)',
  },
  masteryPillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.8,
    color: COLORS.amberLight,
  },
  hardMasteryPillText: {
    color: COLORS.underCyan,
  },
  parMasteryPillText: {
    color: '#D8CCFF',
  },
  dockRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  dockTile: {
    flex: 1,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#161310',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 1,
  },
  dockNum: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 20,
    color: COLORS.amberLight,
  },
  dockLabel: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1.6,
    color: COLORS.textMuted,
  },
  branchArchiveRow: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#151210',
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.24)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  branchArchiveLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  branchArchiveLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.4,
    color: COLORS.amberLight,
  },
  branchArchiveHint: {
    fontFamily: FONTS.primary,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  streakFootnote: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 1,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 14,
  },
  buildBadge: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1.1,
    color: '#8E8778',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
});
