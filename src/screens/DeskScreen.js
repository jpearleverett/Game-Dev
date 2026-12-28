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
import AtmosphereLayer from '../components/AtmosphereLayer';
import AlabasterHubScene from '../components/three/AlabasterHubScene';
import { ALABASTER, COLORS } from '../constants/colors';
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
          : 'A sealed letter waits in the watchtower rain. Follow where the ink leads.')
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
  const [stageLayout, setStageLayout] = useState({ width: 380, height: 340 });
  const [projectedAnchors, setProjectedAnchors] = useState(null);

  useEffect(() => {
    setStartError(null);
  }, [caseNumber]);

  // Also sync asyncCachedTitle immediately whenever a pre-generated chapter lands in storyCacheVersion
  useEffect(() => {
    if (!isDynamicChapter(caseNumber)) return;
    const synced = validTitle(getStoryEntry(caseNumber, pathKey, previousBranchingPath)?.title);
    if (synced && asyncCachedTitle.title !== synced) {
      setAsyncCachedTitle({ caseNumber, title: synced });
    }
  }, [caseNumber, pathKey, previousBranchingPath, storyCacheVersion, asyncCachedTitle.title]);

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

  // Serene Daily Map completion / streak hint on the 3D callout pin
  const effectiveDailyStreak = Math.max(
    mappingStreak,
    Number(underMap?.bestDailyStreak) || 0,
    masteryCounts.dailyCompletedCount || 0,
  );
  const dailyPinLabel = masteryCounts.dailyCompletedToday
    ? (effectiveDailyStreak >= 2 ? `DAILY MAP · ${effectiveDailyStreak}d ✓` : 'DAILY MAP · ✓')
    : effectiveDailyStreak >= 1
      ? `DAILY MAP · ${effectiveDailyStreak}d`
      : 'DAILY MAP';

  const casePinLabel = activeStoryResume
    ? `CASE ${String(storyChapter).padStart(3, '0')} · RESUME MAP`
    : campaignDone
      ? 'SEASON COMPLETE'
      : completedCaseNumbers.length > 0 || caseRead
        ? `CASE ${String(storyChapter).padStart(3, '0')} · CONTINUE`
        : `CASE ${String(storyChapter).padStart(3, '0')} · OPEN`;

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

  const handleAnchorsProjected = useCallback((anchors) => {
    setProjectedAnchors(anchors);
  }, []);

  const stageW = Math.max(280, stageLayout.width || 380);
  const stageH = Math.max(260, stageLayout.height || 340);

  // Subtle leader endpoints from live 3D monuments to the 3 whisper-clean edge callout pins
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const casePt = projectedAnchors?.caseAnchor?.visible
    ? { x: clamp(projectedAnchors.caseAnchor.x, 40, stageW - 40), y: clamp(projectedAnchors.caseAnchor.y, 40, stageH - 40) }
    : { x: stageW * 0.42, y: stageH * 0.28 };
  const dailyPt = projectedAnchors?.dailyAnchor?.visible
    ? { x: clamp(projectedAnchors.dailyAnchor.x, 40, stageW - 40), y: clamp(projectedAnchors.dailyAnchor.y, 40, stageH - 40) }
    : { x: stageW * 0.64, y: stageH * 0.56 };
  const archivePt = projectedAnchors?.archiveAnchor?.visible
    ? { x: clamp(projectedAnchors.archiveAnchor.x, 40, stageW - 40), y: clamp(projectedAnchors.archiveAnchor.y, 40, stageH - 40) }
    : { x: stageW * 0.34, y: stageH * 0.68 };

  const romanIssue = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][Math.max(0, Math.min(11, storyChapter - 1))] || String(storyChapter);
  const topInset = Math.max(insets?.top || 0, 12);
  const bottomInset = Math.max(insets?.bottom || 0, 16);

  return (
    <View style={styles.root}>
      {/* Coastal Twilight Mist Backdrop */}
      <AtmosphereLayer variant="mist" rain reducedMotion={reducedMotion} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.container,
          { paddingTop: topInset + 8, paddingBottom: bottomInset + 16 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Airy Top Editorial Masthead */}
        <View style={styles.mastheadHeader}>
          <View style={styles.clockRow}>
            <Text style={styles.clockTag} numberOfLines={1} testID="desk-clock-tag">
              {`MARDEN · ${deskClockTime}`}
            </Text>
          </View>
          <Text style={styles.issueKicker}>{`ISSUE ${romanIssue} · MARDEN`}</Text>
          <Text style={styles.mastheadTitle}>DEAD LETTERS</Text>
        </View>

        {/* 2. Center Live Interactive 3D Carved Alabaster Watchtower Island + 3 Tethered Mist Pins */}
        <View
          style={styles.islandStage}
          onLayout={(ev) => {
            const { width, height } = ev?.nativeEvent?.layout || {};
            if (width > 0 && height > 0) {
              setStageLayout((prev) => (prev.width === Math.round(width) && prev.height === Math.round(height)
                ? prev
                : { width: Math.round(width), height: Math.round(height) }));
            }
          }}
        >
          <AlabasterHubScene
            sceneName="desk_hub"
            reducedMotion={reducedMotion}
            interactive
            autoRotateSpeed={0.07}
            cameraDistance={13.0}
            cameraY={7.1}
            lookAtY={1.1}
            onAnchorsProjected={handleAnchorsProjected}
            testID="desk-alabaster-3d"
          />

          {/* Thin architectural hairline leader lines connecting monuments to whisper pins */}
          <Svg
            pointerEvents="none"
            width={stageW}
            height={stageH}
            style={StyleSheet.absoluteFill}
          >
            <Line
              x1={casePt.x}
              y1={casePt.y}
              x2={92}
              y2={20}
              stroke="rgba(250, 247, 240, 0.44)"
              strokeWidth="1"
            />
            <Circle cx={casePt.x} cy={casePt.y} r="3" fill={ALABASTER.wax} stroke={ALABASTER.mistIvory} strokeWidth="1" />

            <Line
              x1={dailyPt.x}
              y1={dailyPt.y}
              x2={stageW - 68}
              y2={stageH * 0.64}
              stroke="rgba(250, 247, 240, 0.44)"
              strokeWidth="1"
            />
            <Circle cx={dailyPt.x} cy={dailyPt.y} r="3" fill={ALABASTER.cyan} stroke={ALABASTER.mistIvory} strokeWidth="1" />

            <Line
              x1={archivePt.x}
              y1={archivePt.y}
              x2={64}
              y2={stageH - 22}
              stroke="rgba(250, 247, 240, 0.44)"
              strokeWidth="1"
            />
            <Circle cx={archivePt.x} cy={archivePt.y} r="3" fill={ALABASTER.amber} stroke={ALABASTER.mistIvory} strokeWidth="1" />
          </Svg>

          {/* Pin 1: Watchtower -> Active Case (clean open sky above roof apex) */}
          <Pressable
            onPress={handlePrimaryPress}
            style={[styles.mistPin, styles.pinTopLeft]}
            accessibilityRole="button"
            accessibilityLabel={casePinLabel}
            testID="desk-pin-case"
          >
            <View style={[styles.pinDot, { backgroundColor: ALABASTER.wax }]} />
            <Text style={styles.mistPinText} numberOfLines={1}>{casePinLabel}</Text>
          </Pressable>

          {/* Pin 2: Sea-Glass Reflecting Pool -> Daily Map (clean lower-right open sky) */}
          <Pressable
            onPress={onDailyStirPress}
            style={[styles.mistPin, styles.pinMidRight, { top: Math.round(stageH * 0.64) - 18 }]}
            accessibilityRole="button"
            accessibilityLabel="Open Daily Map"
            testID="desk-daily-map-card"
          >
            <View style={[styles.pinDot, { backgroundColor: ALABASTER.cyan }]} />
            <Text style={styles.mistPinText} numberOfLines={1}>{dailyPinLabel}</Text>
          </Pressable>

          {/* Pin 3: Crimson Obelisk -> Archive / Casebook */}
          <Pressable
            onPress={tap(casebookAction)}
            style={[styles.mistPin, styles.pinBottomLeft]}
            accessibilityRole="button"
            accessibilityLabel="Open Casebook"
            testID="desk-footer-casebook"
          >
            <View style={[styles.pinDot, { backgroundColor: ALABASTER.amber }]} />
            <Text style={styles.mistPinText} numberOfLines={1}>ARCHIVE</Text>
          </Pressable>
        </View>

        {/* 3. Subtle Single-Line Active Case Caption & Sculptural Floating Warm-Ivory Primary Pill */}
        <Stagger reducedMotion={reducedMotion} step={45} style={styles.lowerStack}>
          <View style={styles.caseCaptionWrap} testID="desk-case-dossier-card">
            <View style={styles.caseMetaLine}>
              <Text style={styles.caseCodeText}>{`CASE ${String(storyChapter).padStart(3, '0')}`}</Text>
              <Text style={styles.caseDotSep}>·</Text>
              <Text style={styles.casePartText}>
                {campaignDone
                  ? 'SEASON COMPLETE'
                  : solved
                    ? `PART ${upperLetter} · CLOSED`
                    : storyLocked
                      ? `PART ${upperLetter} · SEALED`
                      : `PART ${upperLetter} · OPEN`}
              </Text>
            </View>

            <Text style={styles.dossierTitle} numberOfLines={1}>
              {dossierTitle}
            </Text>
            <Text style={styles.dossierHook} numberOfLines={2}>
              {teaser}
            </Text>

            <PressableScale
              onPress={handlePrimaryPress}
              disabled={starting}
              reducedMotion={reducedMotion}
              style={[styles.ivoryCta, starting && { opacity: 0.7 }]}
              haptic={false}
              accessibilityRole="button"
              accessibilityLabel={starting ? 'Opening the file' : primaryLabel}
              testID={activeStoryResume ? 'desk-resume-undermap-btn' : 'desk-primary-cta'}
            >
              <View style={styles.ivoryTopLip} pointerEvents="none" />
              <View style={styles.ivoryWaxDot} />
              <Text style={styles.ivoryCtaText}>
                {starting ? 'Opening the file…' : primaryLabel}
              </Text>
              <MaterialCommunityIcons
                name={starting ? 'dots-horizontal' : 'chevron-right'}
                size={19}
                color={ALABASTER.ink}
              />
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

          {/* 4. Minimal Bottom Corner Utility Icons (Audio/Manual & Settings) + Native-Only Build Badge */}
          <View style={styles.cornerBar}>
            <Pressable
              onPress={tap(onOpenMenu || casebookAction)}
              style={styles.cornerBtn}
              accessibilityRole="button"
              accessibilityLabel={onOpenMenu ? 'Audio and Field Manual' : 'Open Casebook'}
              testID="desk-footer-audio"
            >
              <MaterialCommunityIcons
                name={onOpenMenu ? 'volume-high' : 'book-open-page-variant-outline'}
                size={17}
                color={ALABASTER.mistIvory}
              />
              <Text style={styles.cornerBtnText}>{onOpenMenu ? 'Audio' : 'Casebook'}</Text>
            </Pressable>

            <Text style={styles.orbitHint}>Drag to orbit</Text>

            <Pressable
              onPress={tap(onOpenSettings)}
              style={styles.cornerBtn}
              accessibilityRole="button"
              accessibilityLabel="Settings"
              testID="desk-footer-settings"
            >
              <MaterialCommunityIcons name="cog-outline" size={17} color={ALABASTER.mistIvory} />
              <Text style={styles.cornerBtnText}>Settings</Text>
            </Pressable>
          </View>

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
    backgroundColor: ALABASTER.mistTop,
  },
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  mastheadHeader: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 4,
  },
  clockRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 8,
  },
  clockTag: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 2.2,
    color: ALABASTER.mistIvorySoft,
  },
  issueKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 3,
    color: 'rgba(250, 247, 240, 0.84)',
    marginBottom: 3,
  },
  mastheadTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 32,
    letterSpacing: 3.6,
    color: ALABASTER.mistIvory,
    textAlign: 'center',
    textShadowColor: 'rgba(32, 46, 58, 0.3)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
    overflow: 'visible',
  },
  islandStage: {
    position: 'relative',
    width: '100%',
    height: 348,
    marginVertical: 2,
  },
  mistPin: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: ALABASTER.mistGlassStrong,
    borderWidth: 1,
    borderColor: ALABASTER.mistGlassBorder,
    shadowColor: '#25323E',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  pinTopLeft: {
    top: 2,
    left: 14,
  },
  pinMidRight: {
    right: 14,
  },
  pinBottomLeft: {
    bottom: 4,
    left: 14,
  },
  pinDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  mistPinText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.3,
    color: ALABASTER.mistIvory,
  },
  lowerStack: {
    paddingHorizontal: 22,
    gap: 12,
  },
  caseCaptionWrap: {
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 22,
    backgroundColor: 'rgba(250, 247, 240, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(253, 251, 247, 0.28)',
  },
  caseMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  caseCodeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.8,
    color: ALABASTER.mistIvory,
  },
  caseDotSep: {
    color: ALABASTER.mistIvorySoft,
    fontSize: 11,
  },
  casePartText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1.6,
    color: ALABASTER.mistIvorySoft,
  },
  dossierTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 22,
    lineHeight: 27,
    color: ALABASTER.mistIvory,
    textAlign: 'center',
    marginBottom: 4,
  },
  dossierHook: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: 'rgba(250, 247, 240, 0.86)',
    textAlign: 'center',
    marginBottom: 14,
    maxWidth: 310,
  },
  ivoryCta: {
    width: '100%',
    minHeight: 50,
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 13,
    backgroundColor: ALABASTER.card,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.82)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    shadowColor: '#25323E',
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
    overflow: 'hidden',
  },
  ivoryTopLip: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  ivoryWaxDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: ALABASTER.wax,
  },
  ivoryCtaText: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 16,
    letterSpacing: 0.3,
    color: ALABASTER.ink,
  },
  errorBox: {
    marginTop: 12,
    width: '100%',
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(253, 251, 247, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(178, 42, 42, 0.36)',
    gap: 8,
  },
  errorText: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    lineHeight: 18,
    color: ALABASTER.ink,
    textAlign: 'center',
  },
  retryBtn: {
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: ALABASTER.wax,
  },
  retryBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.4,
    color: ALABASTER.card,
  },
  lockNote: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.8,
    color: ALABASTER.mistIvory,
    textAlign: 'center',
    marginTop: 10,
  },
  bribeTouch: {
    marginTop: 6,
    paddingVertical: 4,
    alignItems: 'center',
  },
  bribeNote: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    color: ALABASTER.amber,
    textDecorationLine: 'underline',
  },
  cornerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  cornerBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cornerBtnText: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    letterSpacing: 0.3,
    color: ALABASTER.mistIvory,
  },
  orbitHint: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 1.6,
    color: 'rgba(250, 247, 240, 0.62)',
    textTransform: 'uppercase',
  },
  buildBadge: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1.1,
    color: 'rgba(250, 247, 240, 0.68)',
    textAlign: 'center',
    marginTop: 2,
  },
});
