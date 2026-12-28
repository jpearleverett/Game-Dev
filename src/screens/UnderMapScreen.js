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
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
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
import {
  setAchievementToastPlacement,
  subscribeAchievementToastVisible,
} from '../components/AchievementToast';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { useGame } from '../context/GameContext';
import { useAudio } from '../context/AudioContext';
import { triggerLight, triggerMedium, triggerSelection, triggerSuccess } from '../utils/haptics';
import { getCaseByNumber } from '../utils/gameLogic';
import { parseCaseNumber, formatCaseNumber } from '../data/storyContent';
import {
  normalizeUnderMap,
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
import { FIELD_NOTES } from '../data/fieldNotes';
import { analytics } from '../services/AnalyticsService';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const BRASS_BG = '#D4A857';
const BRASS_INK = '#12101A';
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
const STORY_TRUTHS_STORAGE_KEY = 'dead_letters_story_truths_v1';
const CASE_MASTERY_STORAGE_KEY = 'dead_letters_case_mastery_v1';

const HOLD_STEPS = [
  'Cross-referencing mapped truths...',
  'Inking next dossier...',
  'Developing harbor evidence...',
  'Unsealing the next file...',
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
    title: 'Crimson Drift',
    body: 'Crimson Drift claims 2 tiles per lock along the red 1→2 arrows. Locking a line walls it off and makes arrows pivot immediately.',
  },
  {
    id: 'tools',
    icon: 'toolbox-outline',
    color: COLORS.amberLight,
    title: 'Clue Tools',
    body: 'Pinned story clues charge Bridge, Clear, Freeze, Purge.',
  },
  {
    id: 'relay',
    icon: 'lightning-bolt',
    color: COLORS.underCyan,
    title: 'Signal Relay',
    body: 'Route any line through ⚡ to recharge +1 Clue Tool.',
  },
];

function extractCasePerkFromMap(rawMap, caseNumber, campaignStartedAt) {
  if (!rawMap || typeof rawMap !== 'object' || !caseNumber) return null;
  const upper = String(caseNumber).toUpperCase();
  const scopedKey = campaignStartedAt ? `${campaignStartedAt}:${upper}` : null;
  if (scopedKey && rawMap[scopedKey] && typeof rawMap[scopedKey] === 'object') {
    return rawMap[scopedKey];
  }
  if (rawMap[upper] && typeof rawMap[upper] === 'object') {
    return rawMap[upper];
  }
  return null;
}

function readCasePerksSync(caseNumber, campaignStartedAt) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.__DEAD_LETTERS_CASE_PERKS__) {
      const mem = extractCasePerkFromMap(globalThis.__DEAD_LETTERS_CASE_PERKS__, caseNumber, campaignStartedAt);
      if (mem) return mem;
    }
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(CASE_PERKS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const found = extractCasePerkFromMap(parsed, caseNumber, campaignStartedAt);
        if (found) return found;
      }
    }
  } catch (_e) {
    // ignore storage errors
  }
  return null;
}

async function readCasePerksAsync(caseNumber, campaignStartedAt) {
  const syncFound = readCasePerksSync(caseNumber, campaignStartedAt);
  if (syncFound) return syncFound;
  try {
    const raw = await AsyncStorage.getItem(CASE_PERKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return extractCasePerkFromMap(parsed, caseNumber, campaignStartedAt);
    }
  } catch (_e) {
    // ignore storage errors
  }
  return null;
}

function normalizeCaseCode(caseNumber) {
  return String(caseNumber || '').replace(/[\s-]+/g, '').toUpperCase();
}

function findBranchingChoice(storyCampaign, caseNumber) {
  if (!storyCampaign || !caseNumber) return null;
  const target = normalizeCaseCode(caseNumber);
  const list = Array.isArray(storyCampaign.branchingChoices) ? storyCampaign.branchingChoices : [];
  return list.find((bc) => normalizeCaseCode(bc?.caseNumber) === target) || null;
}

function extractChoiceLetter(rawChoice, prefixDigit) {
  if (!rawChoice) return null;
  const upper = String(rawChoice).toUpperCase();
  const re = new RegExp(`(?:^|[^A-Z])${prefixDigit}?([ABC])(?:$|[^A-Z])`);
  const match = upper.match(re);
  return match?.[1] || (upper.match(/[ABC]/)?.[0] ?? null);
}

const VALID_STORY_EDGES = new Set([
  'methodical',
  'bold',
  'observant',
  'barricade_breach',
  'fortified',
  'stalled',
  'scouted',
]);

function deriveStoryEdge(storyCampaign, caseNumber, casePerks) {
  const entry = findBranchingChoice(storyCampaign, caseNumber);
  const explicit = String(casePerks?.firstApproach || entry?.firstApproach || '').trim().toLowerCase();
  if (VALID_STORY_EDGES.has(explicit)) {
    return explicit;
  }
  const rawChoice = entry?.firstChoice || entry?.path || '';
  const letter = extractChoiceLetter(rawChoice, '1');
  const isPartB = normalizeCaseCode(caseNumber).endsWith('B');
  if (isPartB) {
    if (letter === 'A') return 'barricade_breach';
    if (letter === 'B') return 'fortified';
    if (letter === 'C') return 'stalled';
    return null;
  }
  if (letter === 'A') return 'methodical';
  if (letter === 'B') return 'bold';
  if (letter === 'C') return 'observant';
  return null;
}

const VALID_STORY_PREPS = new Set([
  'bridge',
  'clear',
  'freeze',
  'purge',
  'relay_surge',
  'double_freeze',
  'purge_ready',
]);

function deriveStoryPrep(storyCampaign, caseNumber, casePerks) {
  const entry = findBranchingChoice(storyCampaign, caseNumber);
  const explicit = String(casePerks?.secondPrep || entry?.secondPrep || '').trim().toLowerCase();
  if (VALID_STORY_PREPS.has(explicit)) {
    return explicit;
  }
  const rawChoice = entry?.secondChoice || '';
  if (!rawChoice) return null;
  const parts = String(rawChoice).split('-');
  const secondToken = parts.length > 1 ? parts[parts.length - 1] : rawChoice;
  const letter = extractChoiceLetter(secondToken, '2');
  const isPartB = normalizeCaseCode(caseNumber).endsWith('B');
  if (isPartB) {
    if (letter === 'A') return 'relay_surge';
    if (letter === 'B') return 'double_freeze';
    if (letter === 'C') return 'purge_ready';
    return null;
  }
  if (letter === 'A') return 'bridge';
  if (letter === 'B') return 'clear';
  if (letter === 'C') return 'purge';
  return null;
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
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(DAILY_COMPLETED_DATES_KEY, encoded);
      }
    }
    AsyncStorage.setItem(DAILY_COMPLETED_DATES_KEY, encoded).catch(() => {});
  } catch (_e) {
    // ignore storage errors
  }
}

function isDailyCompletedToday(dayKey) {
  if (!dayKey) return false;
  try {
    if (typeof globalThis !== 'undefined' && Array.isArray(globalThis.__DEAD_LETTERS_DAILY_DATES__)) {
      if (globalThis.__DEAD_LETTERS_DAILY_DATES__.includes(dayKey)) return true;
    }
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(DAILY_COMPLETED_DATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.includes(dayKey)) return true;
      }
    }
  } catch (_e) {
    // ignore storage errors
  }
  return false;
}

function recordStoryTruth({ startedAt = null, caseNumber, pairId, aLabel, bLabel, revelation, glyph = null } = {}) {
  const normalizedCase = normalizeCaseCode(caseNumber);
  const rev = String(revelation || '').trim();
  if (!normalizedCase || !pairId || !rev) return;
  try {
    let store = null;
    if (typeof globalThis !== 'undefined' && globalThis.__DEAD_LETTERS_STORY_TRUTHS__ && typeof globalThis.__DEAD_LETTERS_STORY_TRUTHS__ === 'object') {
      store = globalThis.__DEAD_LETTERS_STORY_TRUTHS__;
    } else if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(STORY_TRUTHS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') store = parsed;
      }
    }
    const storeStarted = store?.startedAt ?? null;
    const sameCampaign = !startedAt || !storeStarted || storeStarted === startedAt;
    const prevEntries = sameCampaign && Array.isArray(store?.entries) ? store.entries : [];
    const entryKey = `${normalizedCase}::${String(pairId)}`;
    const revNorm = rev.toLowerCase();
    const deduped = prevEntries.filter((e) => {
      if (!e) return false;
      const eKey = `${normalizeCaseCode(e.caseNumber)}::${String(e.pairId || '')}`;
      if (eKey === entryKey) return false;
      if (normalizeCaseCode(e.caseNumber) === normalizedCase && String(e.revelation || '').trim().toLowerCase() === revNorm) {
        return false;
      }
      return true;
    });
    const nextStore = {
      startedAt: startedAt ?? storeStarted ?? null,
      entries: [
        ...deduped,
        {
          caseNumber: normalizedCase,
          pairId: String(pairId),
          aLabel: String(aLabel || ''),
          bLabel: String(bLabel || ''),
          revelation: rev,
          glyph: glyph ? String(glyph) : null,
        },
      ],
    };
    const encoded = JSON.stringify(nextStore);
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_STORY_TRUTHS__ = nextStore;
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(STORY_TRUTHS_STORAGE_KEY, encoded);
      }
    }
    AsyncStorage.setItem(STORY_TRUTHS_STORAGE_KEY, encoded).catch(() => {});
  } catch (_e) {
    // ignore storage errors
  }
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
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(CASE_MASTERY_STORAGE_KEY, encoded);
      }
    }
    AsyncStorage.setItem(CASE_MASTERY_STORAGE_KEY, encoded).catch(() => {});
  } catch (_e) {
    // ignore storage errors
  }
}

function isDailyBonusConsumedToday(dayKey) {
  if (!dayKey) return false;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.__DEAD_LETTERS_DAILY_CONSUMED__ === dayKey) {
      return true;
    }
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage.getItem(DAILY_BONUS_CONSUMED_KEY) === dayKey;
    }
  } catch (_e) {
    // ignore storage errors
  }
  return false;
}

function markDailyBonusConsumed(dayKey) {
  if (!dayKey) return;
  try {
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_DAILY_CONSUMED__ = String(dayKey);
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(DAILY_BONUS_CONSUMED_KEY, String(dayKey));
      }
    }
    AsyncStorage.setItem(DAILY_BONUS_CONSUMED_KEY, String(dayKey)).catch(() => {});
  } catch (_e) {
    // ignore storage errors
  }
}

function clearDailyBonusConsumed() {
  try {
    if (typeof globalThis !== 'undefined') {
      delete globalThis.__DEAD_LETTERS_DAILY_CONSUMED__;
      if (globalThis.localStorage) {
        globalThis.localStorage.removeItem(DAILY_BONUS_CONSUMED_KEY);
      }
    }
    AsyncStorage.removeItem(DAILY_BONUS_CONSUMED_KEY).catch(() => {});
  } catch (_e) {
    // ignore storage errors
  }
}

function recordMasteryStreak(isGoldWin) {
  try {
    const prevCurrent = readCounterSync(CURRENT_STREAK_KEY);
    const prevBest = readCounterSync(BEST_STREAK_KEY);
    const nextCurrent = isGoldWin ? prevCurrent + 1 : 0;
    const nextBest = Math.max(prevBest, nextCurrent);
    writeCounterValue(CURRENT_STREAK_KEY, nextCurrent);
    writeCounterValue(BEST_STREAK_KEY, nextBest);
  } catch (_e) {
    // ignore storage errors
  }
}

function deriveDeductionBonusTool(routeParams, storyCampaign, caseNumber, casePerks) {
  const upper = normalizeCaseCode(caseNumber);
  const fromRoute = routeParams?.deductionBonusTool;
  const fromCampaign = storyCampaign?.deductionsByCase?.[caseNumber]?.bonusTool
    || storyCampaign?.deductionsByCase?.[upper]?.bonusTool;
  const fromPerks = casePerks?.deductionBonusTool;
  const raw = String(fromRoute || fromCampaign || fromPerks || '').toLowerCase();
  if (raw === 'bridge' || raw === 'clear' || raw === 'freeze' || raw === 'purge') {
    return raw;
  }
  return null;
}

function truncateWords(text, maxChars = 104) {
  const str = String(text || '').trim().replace(/\s+/g, ' ');
  if (str.length <= maxChars) return str;
  const slice = str.slice(0, maxChars - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxChars * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[.,;:!?\-\s]+$/, '')}…`;
}

function cloneCanonicalPairs(pairs) {
  if (!Array.isArray(pairs)) return [];
  return pairs.map((p) => ({
    ...p,
    a: p.a ? { r: p.a.r, c: p.a.c } : p.a,
    b: p.b ? { r: p.b.r, c: p.b.c } : p.b,
    solutionRoute: Array.isArray(p.solutionRoute)
      ? p.solutionRoute.map((pt) => ({ r: pt.r, c: pt.c }))
      : p.solutionRoute,
  }));
}

function cloneMapSnapshot(m) {
  try {
    return JSON.parse(JSON.stringify(m));
  } catch (_e) {
    return m;
  }
}

function readCounterSync(key) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const v = Number(globalThis.localStorage.getItem(key));
      if (Number.isFinite(v) && v > 0) return Math.floor(v);
    }
  } catch (_e) {
    // ignore
  }
  return 0;
}

async function readCounterAsync(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    const v = Number(raw);
    if (Number.isFinite(v) && v > 0) return Math.floor(v);
  } catch (_e) {
    // ignore
  }
  return readCounterSync(key);
}

function writeCounterValue(key, count) {
  try {
    const str = String(Math.max(0, Math.floor(count)));
    AsyncStorage.setItem(key, str).catch(() => {});
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      globalThis.localStorage.setItem(key, str);
    }
  } catch (_e) {
    // ignore
  }
}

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
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(ACTIVE_SUMMARY_KEY, encodedSummary);
      }
    }
    AsyncStorage.setItem(ACTIVE_SUMMARY_KEY, encodedSummary).catch(() => {});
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
    if (typeof globalThis !== 'undefined') {
      globalThis.__DEAD_LETTERS_ACTIVE_SUMMARY__ = null;
      if (globalThis.localStorage) {
        globalThis.localStorage.removeItem(ACTIVE_SUMMARY_KEY);
      }
    }
    AsyncStorage.removeItem(ACTIVE_SUMMARY_KEY).catch(() => {});
  } catch (_e) {
    // ignore storage errors
  }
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
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(DAILY_COMPLETED_SIZES_KEY, encoded);
      }
    }
    AsyncStorage.setItem(DAILY_COMPLETED_SIZES_KEY, encoded).catch(() => {});
  } catch (_e) {
    // ignore storage errors
  }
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
      color: pair.color,
      labelA: pair.aLabel,
      labelB: pair.bLabel,
      revelation: pair.revelation,
      scope: pair.scope,
    });
  });
  return list;
}

function DescentHold({ active, reducedMotion, onReturnToDesk }) {
  const [idx, setIdx] = useState(0);
  const spin = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    if (!active) return undefined;
    setIdx(0);
    const t = setInterval(
      () => setIdx((n) => (n + 1) % HOLD_STEPS.length),
      reducedMotion ? 4400 : 2600,
    );
    return () => clearInterval(t);
  }, [active, reducedMotion]);

  useEffect(() => {
    if (!active || reducedMotion) {
      spin.setValue(0);
      glow.setValue(0.85);
      return undefined;
    }
    const spinLoop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 4200,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 950, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0.45, duration: 950, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    spinLoop.start();
    glowLoop.start();
    return () => {
      spinLoop.stop();
      glowLoop.stop();
    };
  }, [active, glow, reducedMotion, spin]);

  if (!active) return null;

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View testID="descent-hold-overlay" style={styles.holdOverlay} pointerEvents="auto">
      <View style={styles.holdCard}>
        <View style={styles.holdTopBar} />
        <Animated.View style={[styles.holdIconWrap, { opacity: glow, transform: [{ rotate }] }]}>
          <MaterialCommunityIcons name="compass-outline" size={30} color={BRASS_BG} />
        </Animated.View>
        <Text style={styles.holdKicker}>DARKROOM · DEVELOPING SCENE</Text>
        <Text style={styles.holdLine}>{HOLD_STEPS[idx]}</Text>
        <View style={styles.holdStepDots}>
          {HOLD_STEPS.map((step, i) => (
            <View
              key={step}
              style={[
                styles.holdDot,
                i === idx && styles.holdDotActive,
              ]}
            />
          ))}
        </View>
        <Pressable
          testID="hold-return-desk-btn"
          onPress={onReturnToDesk}
          style={({ pressed }) => [styles.holdDeskBtn, pressed && { opacity: 0.78 }]}
          accessibilityRole="button"
          accessibilityLabel="Return to Desk while developing"
        >
          <Text style={styles.holdDeskBtnText}>Return to Desk while developing</Text>
        </Pressable>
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
  const rawCaseNumber = route?.params?.caseNumber || progress?.storyCampaign?.activeCaseNumber || '001A';
  const gateCaseNumber = normalizeCaseCode(rawCaseNumber) || '001A';
  const gateCaseId = route?.params?.caseId || null;
  const currentChapter = (gateCaseNumber ? parseCaseNumber(gateCaseNumber).chapter : null)
    ?? progress?.storyCampaign?.chapter
    ?? 1;
  const beatLetter = (gateCaseNumber || '001A').slice(3, 4) || 'A';
  const useCrimsonDriftName = !asPuzzle || currentChapter <= 1;
  const rivalDisplayName = useCrimsonDriftName ? 'Crimson Drift' : 'The Other Reader';
  const campaignStartedAt = progress?.storyCampaign?.startedAt || null;
  const [casePerks, setCasePerks] = useState(() => (
    asPuzzle ? readCasePerksSync(gateCaseNumber, campaignStartedAt) : null
  ));
  const storyEdge = useMemo(
    () => (asPuzzle ? deriveStoryEdge(progress?.storyCampaign, gateCaseNumber, casePerks) : null),
    [asPuzzle, casePerks, gateCaseNumber, progress?.storyCampaign],
  );
  const storyPrep = useMemo(
    () => (asPuzzle ? deriveStoryPrep(progress?.storyCampaign, gateCaseNumber, casePerks) : null),
    [asPuzzle, casePerks, gateCaseNumber, progress?.storyCampaign],
  );
  const deductionBonusTool = useMemo(
    () => (asPuzzle ? deriveDeductionBonusTool(route?.params, progress?.storyCampaign, gateCaseNumber, casePerks) : null),
    [asPuzzle, casePerks, gateCaseNumber, progress?.storyCampaign, route?.params],
  );
  const pinnedLabels = useMemo(
    () => (asPuzzle && Array.isArray(casePerks?.pinnedClueLabels) ? casePerks.pinnedClueLabels : null),
    [asPuzzle, casePerks],
  );
  const allCluesFound = Boolean(asPuzzle && casePerks?.allCluesFound);

  const formatRivalMessage = useCallback((msg) => {
    if (!msg) return '';
    let out = String(msg)
      .replace(/\bconduits\b/gi, 'lines')
      .replace(/\bconduit\b/gi, 'line')
      .replace(/\b1 locks\b/gi, '1 lock');
    if (useCrimsonDriftName) {
      out = out.replace(/The Other Reader/g, 'Crimson Drift');
    }
    return out;
  }, [useCrimsonDriftName]);

  const map = useMemo(
    () => normalizeUnderMap(progress?.storyCampaign?.underMap),
    [progress?.storyCampaign?.underMap],
  );
  const remainingStoryRelations = useMemo(() => undiscoveredRelationCount(map), [map]);
  const todayKey = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const rawDailyBonus = useMemo(() => pendingProbeBonus(map), [map]);
  const dailyCompletedToday = isDailyCompletedToday(todayKey);
  const dailyBonus = isDailyBonusConsumedToday(todayKey)
    ? 0
    : Math.max(rawDailyBonus, dailyCompletedToday ? 1 : 0);
  const hasUnresolvedDailyStir = Boolean(
    !asPuzzle && map.dailyStir && !map.dailyStir.resolved,
  );

  // Desk mode starts on today's Daily Grid (or Practice Grid if stir already settled)
  const [deskMode, setDeskMode] = useState(() => (hasUnresolvedDailyStir ? 'daily' : 'practice'));
  const [gridDifficulty, setGridDifficulty] = useState('standard');
  const [practiceSalt, setPracticeSalt] = useState(0);
  const [hardMasteryCount, setHardMasteryCount] = useState(() => readCounterSync(HARD_MASTERY_STORAGE_KEY));
  const [pureMasteryCount, setPureMasteryCount] = useState(() => readCounterSync(PURE_MASTERY_STORAGE_KEY));
  const [flawlessMasteryCount, setFlawlessMasteryCount] = useState(() => readCounterSync(FLAWLESS_MASTERY_STORAGE_KEY));
  const boardMode = asPuzzle ? 'story' : deskMode;
  const activeBoardStorageKey = `undermap_active_${boardMode}_${gateCaseNumber}`;

  // Deep-snapshot initial map & canonical pairs so RETRY preserves exact story pairs
  // with zero reshuffling or duplication even after locking truths on attempt 1!
  const initialMapRef = useRef(cloneMapSnapshot(map));
  const initialRestoredRef = useRef(null);
  const initialPairsRef = useRef(null);
  const [puzzle, setPuzzle] = useState(() => {
    const syncSaved = readLocalBoardSync(`undermap_active_${asPuzzle ? 'story' : (hasUnresolvedDailyStir ? 'daily' : 'practice')}_${gateCaseNumber}`);
    if (syncSaved) {
      initialRestoredRef.current = syncSaved;
      initialPairsRef.current = cloneCanonicalPairs(syncSaved.pairs);
      return syncSaved;
    }
    const built = buildUnderMapPuzzle({
      map: initialMapRef.current,
      chapter: currentChapter,
      caseNumber: boardMode === 'daily' ? todayKey : gateCaseNumber,
      mode: boardMode,
      difficulty: gridDifficulty,
      seedSalt: 0,
      dailyBonus: asPuzzle ? dailyBonus : 0,
      storyEdge: asPuzzle ? storyEdge : null,
      storyPrep: asPuzzle ? storyPrep : null,
      deductionBonusTool: asPuzzle ? deductionBonusTool : null,
      pinnedLabels: asPuzzle ? pinnedLabels : null,
      allCluesFound,
    });
    initialPairsRef.current = cloneCanonicalPairs(built.pairs);
    return built;
  });

  const [inspectedAnchor, setInspectedAnchor] = useState(null);
  const [expandedAnchor, setExpandedAnchor] = useState(null);
  const [revealedTruths, setRevealedTruths] = useState(() => (
    initialRestoredRef.current ? deriveRevealedTruths(initialRestoredRef.current) : []
  ));
  const [expandedTruth, setExpandedTruth] = useState(null);
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [truthListScroll, setTruthListScroll] = useState({ viewportH: 0, contentH: 0, scrollY: 0 });
  const [legendListScroll, setLegendListScroll] = useState({ viewportH: 0, contentH: 0, scrollY: 0 });
  const [dailySettledBanner, setDailySettledBanner] = useState(false);
  const [bankedToolLabel, setBankedToolLabel] = useState(null);
  const [continuing, setContinuing] = useState(false);
  const [genError, setGenError] = useState(null);
  const [fieldNote, setFieldNote] = useState(null);
  const [primerDismissed, setPrimerDismissed] = useState(false);
  const [legendVisible, setLegendVisible] = useState(false);
  const [legendTab, setLegendTab] = useState('board');
  const [toastActive, setToastActive] = useState(false);
  const [retryConfirmVisible, setRetryConfirmVisible] = useState(false);
  const [undoConfirmVisible, setUndoConfirmVisible] = useState(false);
  const [skipConfirmVisible, setSkipConfirmVisible] = useState(false);
  const [activeHudTip, setActiveHudTip] = useState(null);
  const [dispatchCopied, setDispatchCopied] = useState(false);
  const [perksExpanded, setPerksExpanded] = useState(false);
  const [feedNotice, setFeedNotice] = useState(null);
  const [finishBanner, setFinishBanner] = useState(null);
  const [lockedPulsePairId, setLockedPulsePairId] = useState(null);
  const [containedPulse, setContainedPulse] = useState(false);
  const [toolImpact, setToolImpact] = useState(null);
  const [crimsonSurge, setCrimsonSurge] = useState(null);

  const entranceAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reducedMotion) {
      entranceAnim.setValue(1);
      return undefined;
    }
    entranceAnim.setValue(0);
    const anim = Animated.timing(entranceAnim, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [entranceAnim, reducedMotion]);
  const entranceOpacity = entranceAnim.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] });
  const entranceTranslateY = entranceAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });

  const summaryScaleAnim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!summaryVisible || reducedMotion) {
      summaryScaleAnim.setValue(1);
      return undefined;
    }
    summaryScaleAnim.setValue(0.94);
    const anim = Animated.timing(summaryScaleAnim, {
      toValue: 1,
      duration: 140,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [reducedMotion, summaryScaleAnim, summaryVisible]);

  const showPrimer = !primerDismissed && !(progress?.seenLessons || {}).underMapBriefing;

  const lockedRecordedRef = useRef(new Set([
    ...(initialRestoredRef.current ? Object.keys(initialRestoredRef.current.lockedPaths || {}) : []),
    ...((map.connections || [])
      .filter((c) => c && !c.unresolvedReading && !c.foilClaimed && c.a && c.b)
      .map((c) => [c.a, c.b].sort().join('::'))),
  ]));
  const dailyBonusAlreadyBankedRef = useRef(
    !asPuzzle && isDailyCompletedToday(todayKey) && !isDailyBonusConsumedToday(todayKey),
  );
  const fastFinishRef = useRef(false);
  const descentRecordedRef = useRef(false);
  const cancelledHoldRef = useRef(false);
  const userActedRef = useRef(false);
  const storageKeyRef = useRef(activeBoardStorageKey);
  storageKeyRef.current = activeBoardStorageKey;
  const puzzleRef = useRef(puzzle);
  puzzleRef.current = puzzle;
  const summaryTimerRef = useRef(null);
  const feedTimerRef = useRef(null);
  const fieldNoteTimerRef = useRef(null);
  const pulseTimerRef = useRef(null);
  const impactTimerRef = useRef(null);
  const impactSeqRef = useRef(0);
  const surgeTimerRef = useRef(null);
  const surgeSeqRef = useRef(0);
  const dispatchTimerRef = useRef(null);

  useEffect(() => () => {
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
    if (fieldNoteTimerRef.current) clearTimeout(fieldNoteTimerRef.current);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    if (surgeTimerRef.current) clearTimeout(surgeTimerRef.current);
    if (dispatchTimerRef.current) clearTimeout(dispatchTimerRef.current);
  }, []);

  // Reset residual window scroll on web mount & dock AchievementToast cleanly in the bottom footer rail (0px overlap!)
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
    setAchievementToastPlacement?.({ bottomOffset: 6, horizontalInset: 16 });
    const unsub = subscribeAchievementToastVisible?.(setToastActive);
    return () => {
      if (typeof unsub === 'function') unsub();
      setToastActive(false);
      setAchievementToastPlacement?.({ topOffset: 58, bottomOffset: null, horizontalInset: 16 });
    };
  }, []);

  // Mark Under-Map visit on mount & hydrate mastery counters + cross-screen case perks
  useEffect(() => {
    touchUnderMap?.();
    let cancelled = false;
    readCounterAsync(HARD_MASTERY_STORAGE_KEY).then((cnt) => {
      if (!cancelled && cnt > 0) setHardMasteryCount(cnt);
    });
    readCounterAsync(PURE_MASTERY_STORAGE_KEY).then((cnt) => {
      if (!cancelled && cnt > 0) setPureMasteryCount(cnt);
    });
    readCounterAsync(FLAWLESS_MASTERY_STORAGE_KEY).then((cnt) => {
      if (!cancelled && cnt > 0) setFlawlessMasteryCount(cnt);
    });
    if (asPuzzle && !casePerks) {
      readCasePerksAsync(gateCaseNumber, campaignStartedAt).then((loadedPerks) => {
        if (cancelled || !loadedPerks) return;
        setCasePerks(loadedPerks);
        if (!userActedRef.current && !initialRestoredRef.current) {
          const nextEdge = deriveStoryEdge(progress?.storyCampaign, gateCaseNumber, loadedPerks);
          const nextPrep = deriveStoryPrep(progress?.storyCampaign, gateCaseNumber, loadedPerks);
          const nextDeduction = deriveDeductionBonusTool(route?.params, progress?.storyCampaign, gateCaseNumber, loadedPerks);
          const nextPinnedLabels = Array.isArray(loadedPerks.pinnedClueLabels) ? loadedPerks.pinnedClueLabels : null;
          const nextAllCluesFound = Boolean(loadedPerks.allCluesFound);
          const cur = puzzleRef.current;
          if (
            nextEdge !== (cur.storyEdge || null)
            || nextPrep !== (cur.storyPrep || null)
            || nextDeduction !== (cur.deductionBonusTool || null)
            || nextPinnedLabels !== null
            || nextAllCluesFound
          ) {
            const rebuilt = buildUnderMapPuzzle({
              map: initialMapRef.current,
              chapter: currentChapter,
              caseNumber: gateCaseNumber,
              mode: 'story',
              difficulty: 'standard',
              seedSalt: 0,
              dailyBonus,
              storyEdge: nextEdge,
              storyPrep: nextPrep,
              deductionBonusTool: nextDeduction,
              pinnedLabels: nextPinnedLabels,
              allCluesFound: nextAllCluesFound,
            });
            initialPairsRef.current = cloneCanonicalPairs(rebuilt.pairs);
            puzzleRef.current = rebuilt;
            setPuzzle(rebuilt);
          }
        }
      });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touchUnderMap]);

  // Hydrate any persisted active mid-board state from AsyncStorage on mount
  useEffect(() => {
    if (initialRestoredRef.current) {
      if (initialRestoredRef.current.difficulty === 'hard' && !asPuzzle) {
        setGridDifficulty('hard');
      }
      return undefined;
    }
    let cancelled = false;
    const keyAtMount = activeBoardStorageKey;
    readSavedBoardAsync(keyAtMount).then((restored) => {
      if (cancelled || userActedRef.current || !restored) return;
      puzzleRef.current = restored;
      if (Array.isArray(restored.pairs) && restored.pairs.length > 0) {
        initialPairsRef.current = cloneCanonicalPairs(restored.pairs);
      }
      setPuzzle(restored);
      setRevealedTruths(deriveRevealedTruths(restored));
      Object.keys(restored.lockedPaths || {}).forEach((pid) => lockedRecordedRef.current.add(pid));
      if (restored.difficulty === 'hard' && !asPuzzle) {
        setGridDifficulty('hard');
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
    setRetryConfirmVisible(false);

    const prevLockedKeys = Object.keys(prev.lockedPaths || {});
    const nextLockedKeys = Object.keys(next.lockedPaths || {});
    const newlyLocked = nextLockedKeys.filter((id) => !prevLockedKeys.includes(id));

    const prevRivalCount = Object.keys(prev.claimedByRival || {}).length;
    const nextRivalCount = Object.keys(next.claimedByRival || {}).length;

    // Detect newly crimson tiles & newly claimed landmark endpoints -> sequential 0ms -> 220ms Crimson Drift Surge FX!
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
      if (nextRivalCount > prevRivalCount) {
        Object.keys(next.claimedByRival || {}).forEach((pid) => {
          if (!prev.claimedByRival?.[pid]) {
            const claimedP = (next.pairs || []).find((p) => p.pairId === pid);
            if (claimedP?.a && !seenKeys.has(cellKey(claimedP.a.r, claimedP.a.c))) {
              seenKeys.add(cellKey(claimedP.a.r, claimedP.a.c));
              surgedCells.push({ r: claimedP.a.r, c: claimedP.a.c, step: 2 });
            }
            if (claimedP?.b && !seenKeys.has(cellKey(claimedP.b.r, claimedP.b.c))) {
              seenKeys.add(cellKey(claimedP.b.r, claimedP.b.c));
              surgedCells.push({ r: claimedP.b.r, c: claimedP.b.c, step: 2 });
            }
          }
        });
      }
      if (surgedCells.length > 0) {
        if (surgeTimerRef.current) clearTimeout(surgeTimerRef.current);
        surgeSeqRef.current += 1;
        setCrimsonSurge({ cells: surgedCells, key: surgeSeqRef.current });
        surgeTimerRef.current = setTimeout(() => {
          setCrimsonSurge(null);
        }, reducedMotion ? 200 : 820);
      }
    }

    // Hold 650ms (180ms reducedMotion) crimson fracture impact beat before "Their Ink on Your Map" Field Note opens
    if (nextRivalCount > prevRivalCount) {
      const note = FIELD_NOTES.incursion;
      if (note && !(progress?.seenLessons || {})[note.key]) {
        if (fieldNoteTimerRef.current) clearTimeout(fieldNoteTimerRef.current);
        fieldNoteTimerRef.current = setTimeout(() => {
          maybeNote('incursion');
        }, reducedMotion ? 180 : 650);
      }
    }

    const newlyContained = !prev.telegraph?.contained
      && Boolean(next.telegraph?.contained)
      && nextRivalCount === 0
      && next.status === 'playing';

    if (newlyLocked.length > 0 || newlyContained) {
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      if (newlyLocked.length > 0) setLockedPulsePairId(newlyLocked[newlyLocked.length - 1]);
      if (newlyContained) setContainedPulse(true);
      pulseTimerRef.current = setTimeout(() => {
        setLockedPulsePairId(null);
        setContainedPulse(false);
      }, reducedMotion ? 110 : 350);
    }

    if (newlyLocked.length > 0) {
      triggerSuccess();
      audio?.playReveal?.();
      setFeedNotice(null);
      setUndoConfirmVisible(false);
      const relaySkippedFreeze = Boolean(
        next.lastEvent?.relaySkippedFreezeCooldown
        || next.relaySkippedFreezeCooldown
        || next.lastLockRelaySkippedFreeze,
      );
      const relaySkippedPurge = Boolean(
        next.lastEvent?.relaySkippedPurgeCooldown
        || next.relaySkippedPurgeCooldown,
      );
      const relayCooldownNote = relaySkippedPurge
        ? 'PURGE COOLDOWN'
        : relaySkippedFreeze
          ? 'FREEZE COOLDOWN'
          : null;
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
              relayCooldownNote,
              containedOnLock: newlyContained,
            },
            ...list,
          ];
        });
        setInspectedAnchor(null);

        // Persist EVERY locked story pair (both authored & Tier-2 synthesized 001B Pair D!) for 1:1 Desk/Codex/Archive/Recap parity
        if (asPuzzle) {
          recordStoryTruth({
            startedAt: campaignStartedAt,
            caseNumber: gateCaseNumber,
            pairId,
            aLabel: pair.aLabel,
            bLabel: pair.bLabel,
            revelation: pair.revelation,
            glyph: pair.glyph,
          });
        }

        const endpointKey = pair.aId && pair.bId ? [pair.aId, pair.bId].sort().join('::') : null;
        if (
          pair.isStoryRelation
          && !lockedRecordedRef.current.has(pairId)
          && (!endpointKey || !lockedRecordedRef.current.has(endpointKey))
        ) {
          lockedRecordedRef.current.add(pairId);
          if (endpointKey) lockedRecordedRef.current.add(endpointKey);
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
      if (ev.type === 'rescue' || nextRivalCount < prevRivalCount) {
        triggerSuccess();
        audio?.playReveal?.();
        const rescuedPair = next.pairs.find((p) => p.pairId === ev.pairId);
        const glyph = rescuedPair?.glyph || '';
        const autoClearedLane = Boolean(ev.autoClearedLane || next.lastActionMeta?.autoClearedLane);
        flashFeedNotice({
          kicker: autoClearedLane
            ? '✦ LANDMARK RESCUED · LANE CLEARED'
            : glyph
              ? `✦ LANDMARK RESCUED · PAIR ${glyph} BACK IN PLAY`
              : '✦ LANDMARK RESCUED',
          body: autoClearedLane && glyph
            ? `Pair ${glyph} is open again with an entry lane cleared!`
            : glyph
              ? `Pair ${glyph} is open again! Link it before Crimson returns.`
              : formatRivalMessage(ev.message || 'Pair is open again!'),
          color: '#34D399',
          icon: 'fire',
        }, 4200);
      } else if (ev.type === 'rival_claimed') {
        triggerMedium();
        audio?.playFailure?.();
        flashFeedNotice({
          kicker: 'RIVAL INCURSION',
          body: formatRivalMessage(ev.message),
          color: '#FF6B85',
          icon: 'alert-outline',
        }, 3600);
      } else if (ev.type.startsWith('tool_')) {
        triggerLight();
        audio?.playSelect?.();
        if (ev.type !== 'tool_armed' && ev.message) {
          const toolKey = ev.type.replace('tool_', '');
          const meta = TOOL_META[toolKey];
          const kicker = toolKey === 'clear'
            ? '✦ BARRICADE SHATTERED'
            : toolKey === 'bridge'
              ? '✦ OVERPASS BUILT'
              : toolKey === 'purge'
                ? '✦ CRIMSON PURGED'
                : meta
                  ? `${meta.label} TRIGGERED`
                  : 'CLUE TOOL';
          flashFeedNotice({
            kicker,
            body: formatRivalMessage(ev.message),
            color: toolKey === 'purge' ? '#34D399' : meta?.color || COLORS.amberLight,
            icon: meta?.icon || 'toolbox-outline',
          }, 3200);
        }
      }
    } else if (next.draft?.path?.length !== prev.draft?.path?.length && next.draft) {
      triggerSelection();
    }

    // Choreographed 600ms climax beat on Fast-Seal/Finish Scarred & 1400ms mastery celebration before Descent Summary!
    if (prev.status === 'playing' && next.status !== 'playing') {
      setUndoConfirmVisible(false);
      setRetryConfirmVisible(false);
      setSkipConfirmVisible(false);
      setActiveHudTip(null);
      setDispatchCopied(false);
      const isFastFinish = fastFinishRef.current;
      fastFinishRef.current = false;
      let summaryDelayMs = isFastFinish
        ? (reducedMotion ? 180 : 850)
        : (reducedMotion ? 260 : 1400);
      if (next.status === 'mastery') {
        audio?.playVictory?.();
        setFinishBanner({
          tone: 'mastery',
          text: '✦ ALL THREADS SEALED',
        });
        if (!asPuzzle && (next.difficulty === 'hard' || next.size >= 7)) {
          setHardMasteryCount((prevCount) => {
            const nextCount = prevCount + 1;
            writeCounterValue(HARD_MASTERY_STORAGE_KEY, nextCount);
            return nextCount;
          });
        }
        const earnedGold = Boolean(
          next.goldMastery ?? ((next.undosUsed || 0) === 0 && !next.everClaimedLandmark),
        );
        const earnedPurist = Boolean(
          next.puristBonus ?? (earnedGold && (next.toolsUsed || 0) === 0),
        );
        const nextParTools = Number(next.parTools ?? (next.size <= 5 ? 1 : next.size === 6 ? 2 : 3));
        const earnedPar = Number(next.toolsUsed || 0) <= nextParTools;
        if (earnedPar) {
          writeCounterValue(PAR_MASTERY_STORAGE_KEY, readCounterSync(PAR_MASTERY_STORAGE_KEY) + 1);
        }
        // BEST STREAK counts strictly true Gold / 0-claim runs (non-Gold clears reset streak cleanly!)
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
        if (earnedGold) {
          setFlawlessMasteryCount((prevCount) => {
            const nextCount = prevCount + 1;
            writeCounterValue(FLAWLESS_MASTERY_STORAGE_KEY, nextCount);
            return nextCount;
          });
        }
        if (earnedPurist) {
          setPureMasteryCount((prevCount) => {
            const nextCount = prevCount + 1;
            writeCounterValue(PURE_MASTERY_STORAGE_KEY, nextCount);
            return nextCount;
          });
        }
      } else if (nextRivalCount > 0) {
        recordMasteryStreak(false);
        if (asPuzzle) {
          recordCaseMastery({
            startedAt: campaignStartedAt,
            caseNumber: gateCaseNumber,
            gold: false,
            purist: false,
          });
        }
        summaryDelayMs = isFastFinish
          ? (reducedMotion ? 180 : 600)
          : (reducedMotion ? 240 : 1050);
        setFinishBanner({
          tone: 'danger',
          text: 'CASE SEALED · SCARRED',
        });
      } else {
        recordMasteryStreak(false);
        summaryDelayMs = isFastFinish
          ? (reducedMotion ? 180 : 600)
          : (reducedMotion ? 240 : 1050);
        setFinishBanner({
          tone: 'complete',
          text: '✦ DISTRICT MAPPED · TRUTHS SURFACED!',
        });
      }

      // Mark today's banked Daily Drift bonus consumed once spent on a completed Story board
      if (asPuzzle && (dailyBonus > 0 || Boolean(next.dailyBonusAppliedLabel))) {
        markDailyBonusConsumed(todayKey);
      }

      // Settle today's Daily Stir on freeform Daily Grid completion & record separate 6x6 / 7x7 daily completion
      if (!asPuzzle && next.status !== 'scarred') {
        clearDailyBonusConsumed();
        recordDailyCompletedDate(todayKey);
        if (next.mode === 'daily') {
          recordDailySizeCompleted(todayKey, next.size);
        }
        const expectedBanked = next.bankedToolLabel || getBankedToolForDailyBonus(dailyBonus).label;
        const firstStory = next.pairs.find((p) => p.isStoryRelation && next.lockedPaths[p.pairId]);
        if (firstStory) {
          resolveUnderMapReading?.(firstStory.aId, firstStory.bId, null, { settlesDailyStir: !asPuzzle });
          if (hasUnresolvedDailyStir || next.mode === 'daily') {
            setDailySettledBanner(true);
            setBankedToolLabel(expectedBanked);
          }
        } else if (settleUnderMapDailyStir?.({ dayKey: todayKey }) || next.mode === 'daily') {
          setDailySettledBanner(true);
          setBankedToolLabel(expectedBanked);
        }
      }
      setTruthListScroll({ viewportH: 0, contentH: 0, scrollY: 0 });
      if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
      summaryTimerRef.current = setTimeout(
        () => setSummaryVisible(true),
        summaryDelayMs,
      );
    }
    return true;
  }, [
    asPuzzle,
    audio,
    boardMode,
    campaignStartedAt,
    dailyBonus,
    flashFeedNotice,
    formatRivalMessage,
    gateCaseNumber,
    hasUnresolvedDailyStir,
    maybeNote,
    progress?.seenLessons,
    reducedMotion,
    resolveUnderMapReading,
    settleUnderMapDailyStir,
    todayKey,
  ]);

  const triggerToolImpact = useCallback((cellsList, color, toolId = 'clear', opts = {}) => {
    if (!Array.isArray(cellsList) || cellsList.length === 0) return;
    if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    impactSeqRef.current += 1;
    const duration = toolId === 'freeze' ? 420 : toolId === 'purge' ? 400 : 340;
    setToolImpact({
      cells: cellsList,
      color: color || COLORS.amberLight,
      toolId,
      rescued: Boolean(opts?.rescued),
      key: impactSeqRef.current,
    });
    impactTimerRef.current = setTimeout(() => {
      setToolImpact(null);
    }, reducedMotion ? 200 : duration);
  }, [reducedMotion]);

  const handleStartDrag = useCallback((r, c) => {
    setActiveHudTip(null);
    applyTransition((prev) => startDraftAt(prev, r, c));
  }, [applyTransition]);

  const handleDragEnter = useCallback((r, c) => {
    applyTransition((prev) => extendDraftTo(prev, r, c));
  }, [applyTransition]);

  const handleEndDrag = useCallback(() => {
    // Cancel any unfinished drag cleanly (even 1-cell drags) so no stale white ring lingers before tap-to-route
    applyTransition((prev) => (prev.draft ? cancelDraft(prev) : prev));
  }, [applyTransition]);

  const handleTapCell = useCallback((r, c) => {
    setActiveHudTip(null);
    const prev = puzzleRef.current;
    const isRelayCell = prev.cells?.[r]?.[c] === CELL.RELAY;
    const hadDraft = Boolean(prev.draft);
    const armedTool = prev.activeTool || null;
    const prevToolsUsed = prev.toolsUsed || 0;
    const prevClaimedCount = Object.keys(prev.claimedByRival || {}).length;
    const changed = applyTransition((cur) => handleCellTap(cur, r, c));

    if (changed && armedTool && (puzzleRef.current.toolsUsed || 0) > prevToolsUsed) {
      const meta = TOOL_META[armedTool];
      const nextClaimedCount = Object.keys(puzzleRef.current.claimedByRival || {}).length;
      const didRescue = armedTool === 'purge' && nextClaimedCount < prevClaimedCount;
      setInspectedAnchor(null);
      triggerToolImpact([{ r, c }], meta?.color || COLORS.amberLight, armedTool, { rescued: didRescue });
      return;
    }

    if (!changed && !armedTool && prev.status === 'playing') {
      if (isRelayCell) {
        triggerSelection();
        const k = cellKey(r, c);
        const alreadyClaimed = Boolean(prev.claimedRelays?.[k]);
        const nextRelayId = typeof gridApi.getNextRelayToolId === 'function' ? gridApi.getNextRelayToolId(prev) : null;
        const nextRelayLabel = nextRelayId && TOOL_META[nextRelayId] ? TOOL_META[nextRelayId].label : 'Clue Tool';
        flashFeedNotice({
          kicker: alreadyClaimed ? 'SIGNAL RELAY · DISCHARGED' : `SIGNAL RELAY · +1 ${nextRelayLabel}`,
          body: alreadyClaimed
            ? '✦ SIGNAL RELAY · Already recharged +1 Clue Tool on this board.'
            : `✦ SIGNAL RELAY · Route any line through this tile to recharge +1 ${nextRelayLabel}.`,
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
  }, [applyTransition, flashFeedNotice, triggerToolImpact]);

  const handleToolPress = useCallback((toolId) => {
    triggerSelection();
    setActiveHudTip(null);
    setInspectedAnchor(null);
    setUndoConfirmVisible(false);
    const prev = puzzleRef.current;
    if (toolId === 'freeze' && Number(prev.freezeCooldownLocks || 0) > 0 && prev.status === 'playing') {
      const rem = Number(prev.freezeCooldownLocks || 1);
      flashFeedNotice({
        kicker: `FREEZE COOLDOWN · ${rem} ${rem === 1 ? 'LOCK' : 'LOCKS'}`,
        body: 'FREEZE cools down for 1 lock after casting. Lock a pair to ready it again.',
        color: COLORS.underCyan,
        icon: 'snowflake',
      }, 3200);
      return;
    }
    const prevToolsUsed = prev.toolsUsed || 0;
    const changed = applyTransition((cur) => activateTool(cur, toolId));
    if (changed && toolId === 'freeze' && (puzzleRef.current.toolsUsed || 0) > prevToolsUsed) {
      const breachPts = Array.isArray(puzzleRef.current.breaches) && puzzleRef.current.breaches.length > 0
        ? puzzleRef.current.breaches
        : [{ r: Math.floor((puzzleRef.current.size || 5) / 2), c: Math.floor((puzzleRef.current.size || 5) / 2) }];
      triggerToolImpact(breachPts, TOOL_META.freeze?.color || COLORS.underCyan, 'freeze');
    }
  }, [applyTransition, flashFeedNotice, triggerToolImpact]);

  const handleFinishScarred = useCallback(() => {
    triggerSelection();
    setActiveHudTip(null);
    fastFinishRef.current = true;
    applyTransition((prev) => finishScarredBoard(prev));
  }, [applyTransition]);

  const handleInspectAnchor = useCallback((anchorInfo) => {
    setActiveHudTip(null);
    // Never overwrite tool-rescue feedback (e.g. ✦ LANDMARK RESCUED) while an active tool is armed
    if (puzzleRef.current?.activeTool) return;
    if (feedTimerRef.current) {
      clearTimeout(feedTimerRef.current);
      feedTimerRef.current = null;
    }
    setFeedNotice(null);
    setInspectedAnchor(anchorInfo);
  }, []);

  const executeUndoMove = useCallback(() => {
    const prev = puzzleRef.current;
    if (prev.status !== 'playing' || !prev.canUndo) return;
    triggerSelection();
    const next = undoLastMove(prev);
    if (next === prev) return;
    userActedRef.current = true;
    puzzleRef.current = next;
    setPuzzle(next);
    writeSavedBoard(storageKeyRef.current, next);
    setRetryConfirmVisible(false);
    setUndoConfirmVisible(false);
    setSkipConfirmVisible(false);
    setInspectedAnchor(null);
    setRevealedTruths(deriveRevealedTruths(next));
    flashFeedNotice({
      kicker: 'MOVE UNDONE',
      body: 'Rewound your last move.',
      color: COLORS.underCyan,
      icon: 'undo-variant',
    }, 2400);
  }, [flashFeedNotice]);

  const handleUndoMove = useCallback(() => {
    const prev = puzzleRef.current;
    if (prev.status !== 'playing' || !prev.canUndo) return;
    const claimedCnt = Object.keys(prev.claimedByRival || {}).length;
    const goldCurrentlyLive = !prev.everClaimedLandmark
      && claimedCnt === 0
      && (prev.undosUsed || 0) === 0;
    if (goldCurrentlyLive) {
      triggerSelection();
      setRetryConfirmVisible(false);
      setSkipConfirmVisible(false);
      setUndoConfirmVisible((vis) => !vis);
      return;
    }
    executeUndoMove();
  }, [executeUndoMove]);

  const executeRetryBoard = useCallback(() => {
    triggerSelection();
    userActedRef.current = true;
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
    if (fieldNoteTimerRef.current) clearTimeout(fieldNoteTimerRef.current);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    if (surgeTimerRef.current) clearTimeout(surgeTimerRef.current);
    removeSavedBoard(storageKeyRef.current);
    setRetryConfirmVisible(false);
    setUndoConfirmVisible(false);
    setSummaryVisible(false);
    setTruthListScroll({ viewportH: 0, contentH: 0, scrollY: 0 });
    setFinishBanner(null);
    setLockedPulsePairId(null);
    setContainedPulse(false);
    setToolImpact(null);
    setCrimsonSurge(null);
    setFeedNotice(null);
    setGenError(null);
    setInspectedAnchor(null);
    setExpandedAnchor(null);
    setRevealedTruths([]);
    const fresh = buildUnderMapPuzzle({
      map: initialMapRef.current,
      chapter: currentChapter,
      caseNumber: boardMode === 'daily' ? todayKey : gateCaseNumber,
      mode: boardMode,
      difficulty: asPuzzle ? 'standard' : gridDifficulty,
      seedSalt: practiceSalt,
      dailyBonus: asPuzzle ? dailyBonus : 0,
      storyEdge: asPuzzle ? storyEdge : null,
      storyPrep: asPuzzle ? storyPrep : null,
      deductionBonusTool: asPuzzle ? deductionBonusTool : null,
      pinnedLabels: asPuzzle ? pinnedLabels : null,
      allCluesFound,
      pinnedPairs: asPuzzle && Array.isArray(initialPairsRef.current) && initialPairsRef.current.length > 0
        ? cloneCanonicalPairs(initialPairsRef.current)
        : undefined,
    });
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [
    allCluesFound,
    asPuzzle,
    boardMode,
    currentChapter,
    dailyBonus,
    deductionBonusTool,
    gateCaseNumber,
    gridDifficulty,
    pinnedLabels,
    practiceSalt,
    storyEdge,
    storyPrep,
    todayKey,
  ]);

  const handleHeaderRetryPress = useCallback(() => {
    const currentLockedCount = Object.keys(puzzleRef.current.lockedPaths || {}).length;
    const needsConfirm = currentLockedCount >= 1 && puzzleRef.current.status === 'playing';
    if (needsConfirm) {
      triggerSelection();
      setUndoConfirmVisible(false);
      setRetryConfirmVisible((vis) => !vis);
      return;
    }
    executeRetryBoard();
  }, [executeRetryBoard]);

  const handleNewPracticeGrid = useCallback(() => {
    triggerSelection();
    userActedRef.current = true;
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
    if (fieldNoteTimerRef.current) clearTimeout(fieldNoteTimerRef.current);
    removeSavedBoard(storageKeyRef.current);
    removeSavedBoard(`undermap_active_practice_${gateCaseNumber}`);
    const nextSalt = practiceSalt + 1;
    setDeskMode('practice');
    setPracticeSalt(nextSalt);
    setRetryConfirmVisible(false);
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
      difficulty: gridDifficulty,
      seedSalt: nextSalt,
      dailyBonus: 0,
    });
    initialPairsRef.current = cloneCanonicalPairs(fresh.pairs);
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [currentChapter, gateCaseNumber, gridDifficulty, map, practiceSalt]);

  const handleSelectDifficulty = useCallback((nextDiff) => {
    if (asPuzzle || nextDiff === gridDifficulty) return;
    triggerSelection();
    userActedRef.current = true;
    if (summaryTimerRef.current) clearTimeout(summaryTimerRef.current);
    if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
    if (fieldNoteTimerRef.current) clearTimeout(fieldNoteTimerRef.current);
    removeSavedBoard(storageKeyRef.current);
    setGridDifficulty(nextDiff);
    setRetryConfirmVisible(false);
    setSummaryVisible(false);
    setFinishBanner(null);
    setFeedNotice(null);
    setDailySettledBanner(false);
    setBankedToolLabel(null);
    setInspectedAnchor(null);
    setRevealedTruths([]);
    const targetMode = deskMode;
    const fresh = buildUnderMapPuzzle({
      map: targetMode === 'daily' ? initialMapRef.current : map,
      chapter: currentChapter,
      caseNumber: targetMode === 'daily' ? todayKey : gateCaseNumber,
      mode: targetMode,
      difficulty: nextDiff,
      seedSalt: targetMode === 'daily' ? 0 : practiceSalt,
      dailyBonus: 0,
    });
    initialPairsRef.current = cloneCanonicalPairs(fresh.pairs);
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, [asPuzzle, currentChapter, deskMode, gateCaseNumber, gridDifficulty, map, practiceSalt, todayKey]);

  const handleReturnToDeskFromHold = useCallback(() => {
    triggerSelection();
    cancelledHoldRef.current = true;
    setContinuing(false);
    if (typeof navigation.navigate === 'function') {
      navigation.navigate('Desk');
    } else {
      navigation.goBack?.();
    }
  }, [navigation]);

  const handleContinueStory = useCallback(async (opts = {}) => {
    const returnToDesk = Boolean(opts && opts.returnToDesk);
    if (continuing || !asPuzzle || !gateCaseNumber) return;
    cancelledHoldRef.current = false;
    setSummaryVisible(false);
    if (!returnToDesk) {
      setContinuing(true);
    }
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
    if (!returnToDesk) {
      try {
        if (nextCase) {
          ensured = await game.ensureStoryContent?.(nextCase, nextPathKey, null, null, {
            underMap: map,
            requireFreshUnderMap: true,
          });
        }
      } catch (_e) {
        if (cancelledHoldRef.current) return;
        setContinuing(false);
        setGenError('The descent stalled before the next scene took shape. Tap to try again.');
        setSummaryVisible(true);
        return;
      }
      if (cancelledHoldRef.current) return;
      if (ensured && ensured.ok === false) {
        setContinuing(false);
        setGenError('The descent stalled before the next scene took shape. Tap to try again.');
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
    analytics.logEvent('descent_complete', {
      caseNumber: gateCaseNumber,
      reveals: lockedCountNow,
      rivalClaims: claimedPairIds.length,
      toolsUsed: puzzle.toolsUsed,
      goldMastery: earnedGoldNow,
      flawless: earnedGoldNow,
    });
    if (!returnToDesk) {
      analytics.logEvent('generation_wait', { where: 'descent-continue', ms: Date.now() - waitStart });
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
      if (typeof navigation.navigate === 'function') {
        navigation.navigate('Desk');
      } else {
        navigation.goBack?.();
      }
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
    puzzle.toolsUsed,
    puzzle.undosUsed,
    recordUnderMapDescent,
    recordUnderMapRivalClaim,
    todayKey,
  ]);

  const lockedCount = Object.keys(puzzle.lockedPaths).length;
  const rivalCount = Object.keys(puzzle.claimedByRival).length;
  const totalPairs = puzzle.pairs.length;
  const canUndo = Boolean(puzzle.canUndo) && puzzle.status === 'playing';
  const deadlock = useMemo(() => (
    typeof gridApi.getDeadlockDetails === 'function'
      ? gridApi.getDeadlockDetails(puzzle)
      : detectDeadlock(puzzle)
  ), [puzzle]);
  const isDeadlocked = Boolean(deadlock?.deadlocked) && puzzle.status === 'playing';
  const awaitingRescue = Boolean(puzzle.awaitingRescueDecision) && puzzle.status === 'playing';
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

  const handleFastSealFinalPair = useCallback(() => {
    if (!Array.isArray(cleanupPaths) || cleanupPaths.length === 0) return;
    triggerSelection();
    setActiveHudTip(null);
    fastFinishRef.current = true;
    applyTransition((cur) => {
      if (cur.status !== 'playing') return cur;
      let nextState = cur;
      for (let pIdx = 0; pIdx < cleanupPaths.length; pIdx += 1) {
        const entry = cleanupPaths[pIdx];
        const pts = entry?.path;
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
  const previewTelegraph = useMemo(() => {
    if (puzzle.status !== 'playing' || !puzzle.draft || (puzzle.draft.path?.length || 0) < 2) {
      return null;
    }
    return computeDraftPreviewTelegraph(puzzle);
  }, [puzzle]);
  const previewClaimGlyphs = useMemo(() => {
    if (!previewTelegraph?.active) return [];
    if (Array.isArray(previewTelegraph.threatenedPairGlyphs) && previewTelegraph.threatenedPairGlyphs.length > 0) {
      return [...new Set(previewTelegraph.threatenedPairGlyphs)].sort();
    }
    const ids = new Set();
    if (Array.isArray(previewTelegraph.threatenedPairIds)) {
      previewTelegraph.threatenedPairIds.forEach((id) => { if (id) ids.add(id); });
    }
    if (previewTelegraph.willClaimPairId) ids.add(previewTelegraph.willClaimPairId);
    const steps = previewTelegraph.allSteps || previewTelegraph.steps || [];
    steps.forEach((s) => {
      if (s?.willClaimPairId) ids.add(s.willClaimPairId);
    });
    if (ids.size === 0 && previewTelegraph.willClaimGlyph) {
      return [previewTelegraph.willClaimGlyph];
    }
    const glyphs = [];
    puzzle.pairs.forEach((p) => {
      if (ids.has(p.pairId) && !glyphs.includes(p.glyph)) {
        glyphs.push(p.glyph);
      }
    });
    return glyphs.sort();
  }, [previewTelegraph, puzzle.pairs]);
  const previewThreatWarningText = useMemo(() => {
    const isOverextended = Boolean(previewTelegraph?.overextendedDraft);
    const approachingOverextend = !isOverextended
      && puzzle.size >= 6
      && (puzzle.draft?.path?.length || 0) === 8
      && !puzzle.telegraph?.contained;
    if (previewClaimGlyphs.length === 0) {
      if (isOverextended) return 'OVEREXTENDED (9+ TILES) · +1 CRIMSON SURGE!';
      if (approachingOverextend) return '8 TILES · 1 MORE TILE TRIGGERS +1 CRIMSON SURGE!';
      return null;
    }
    let claimText;
    if (previewClaimGlyphs.length === 1) {
      claimText = `IF LOCKED HERE · Crimson claims Pair ${previewClaimGlyphs[0]}!`;
    } else {
      const head = previewClaimGlyphs.slice(0, -1).map((g) => `Pair ${g}`).join(', ');
      const tail = `Pair ${previewClaimGlyphs[previewClaimGlyphs.length - 1]}`;
      claimText = `IF LOCKED HERE · Crimson claims ${head} & ${tail}!`;
    }
    if (isOverextended) return `OVEREXTENDED (9+ TILES) · +1 SURGE · ${claimText}`;
    if (approachingOverextend) return `8 TILES (9+ = +1 SURGE) · ${claimText}`;
    return claimText;
  }, [previewClaimGlyphs, previewTelegraph?.overextendedDraft, puzzle.draft?.path?.length, puzzle.size, puzzle.telegraph?.contained]);
  const canContinueNow = asPuzzle && (
    lockedCount >= 1
    || rivalCount > 0
    || puzzle.status !== 'playing'
    || remainingStoryRelations === 0
  );

  // Size board cleanly within 100% viewport height with room for compact 2-row header & footer
  const boardSize = Math.max(
    220,
    Math.min(
      Math.floor(width - 44),
      Math.floor(height - 344),
      Math.floor(height * 0.43),
      356,
    ),
  );

  const toolsUsedCount = Number(puzzle.toolsUsed || 0);
  const undosUsedCount = Number(puzzle.undosUsed || 0);
  const parTools = Number(puzzle.parTools ?? (puzzle.size <= 5 ? 1 : puzzle.size === 6 ? 2 : 3));
  const everClaimed = Boolean(puzzle.everClaimedLandmark);
  const goldStillLive = !everClaimed && rivalCount === 0 && undosUsedCount === 0;
  const isGoldMastery = Boolean(
    puzzle.status === 'mastery'
    && (puzzle.goldMastery ?? (undosUsedCount === 0 && !everClaimed)),
  );
  const isPuristBonus = Boolean(
    puzzle.status === 'mastery'
    && (puzzle.puristBonus ?? (isGoldMastery && toolsUsedCount === 0)),
  );
  const isUnderParBonus = Boolean(
    puzzle.status === 'mastery'
    && !isPuristBonus
    && toolsUsedCount <= parTools,
  );
  const isMajorityLost = Boolean(
    puzzle.status !== 'mastery'
    && totalPairs > 0
    && rivalCount >= Math.ceil(totalPairs / 2),
  );
  const noUnlinkedPairsLeft = lockedCount + rivalCount >= totalPairs && rivalCount > 0 && puzzle.status === 'playing';

  // Honest Rival live status badge text & tone (accurately shows multi-breach tilesPerLock even when IN RANGE!)
  const rivalBadge = useMemo(() => {
    if (puzzle.status === 'mastery') {
      if (isGoldMastery) {
        return { label: '★ GOLD MASTERY', icon: 'crown-outline', color: COLORS.amberLight, bg: 'rgba(241,197,114,0.16)', border: 'rgba(241,197,114,0.5)' };
      }
      return { label: '✓ CASE SEALED', icon: 'map-check-outline', color: COLORS.underCyan, bg: 'rgba(103,232,249,0.14)', border: 'rgba(103,232,249,0.45)' };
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
    if (awaitingRescue || noUnlinkedPairsLeft) {
      return {
        label: 'LAST CHANCE · PURGE RESCUE',
        icon: 'fire',
        color: '#E9DDFF',
        bg: 'rgba(167,139,250,0.22)',
        border: 'rgba(167,139,250,0.58)',
      };
    }
    if (puzzle.rivalFrozenTurns > 0) {
      const n = puzzle.rivalFrozenTurns;
      const lockWord = n === 1 ? 'LOCK' : 'LOCKS';
      if (lockedCount === 0 && (puzzle.storyEdge === 'observant' || puzzle.storyEdge === 'stalled')) {
        return { label: `BREACH DELAYED · ${n} ${lockWord}`, icon: 'snowflake', color: COLORS.underCyan, bg: 'rgba(103,232,249,0.16)', border: 'rgba(103,232,249,0.52)' };
      }
      return { label: `RIVAL FROZEN · ${n} ${lockWord}`, icon: 'snowflake', color: COLORS.underCyan, bg: 'rgba(103,232,249,0.14)', border: 'rgba(103,232,249,0.45)' };
    }
    const breachEntries = puzzle.telegraph?.breachTelegraphs || [];
    const stunnedEntries = breachEntries.filter((bt) => bt && bt.stunned);
    const activeEntries = breachEntries.filter((bt) => bt && !bt.stunned && !bt.contained && bt.steps?.length > 0);
    if (stunnedEntries.length > 0 && activeEntries.length === 0 && puzzle.status === 'playing') {
      const maxStun = Math.max(...stunnedEntries.map((bt) => bt.stunnedTurns || 0));
      return {
        label: `BREACH STUNNED (${maxStun})`,
        icon: 'flash-off',
        color: COLORS.underViolet,
        bg: 'rgba(167,139,250,0.16)',
        border: 'rgba(167,139,250,0.48)',
      };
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
    const perBreachSurge = Number(puzzle.surgeSteps || 2);
    const totalBreachCount = Number(
      puzzle.telegraph?.totalBreachCount ?? (Array.isArray(puzzle.breaches) ? puzzle.breaches.length : breachEntries.length),
    );
    const activeBreachCount = Number(puzzle.telegraph?.activeBreachCount ?? activeEntries.length);
    const blockedBreachCount = Number(
      puzzle.telegraph?.blockedBreachCount
      ?? breachEntries.filter((bt) => bt && !bt.stunned && (bt.contained || (bt.steps?.length || 0) === 0)).length,
    );
    const tilesPerLock = Number(
      puzzle.telegraph?.tilesPerLock
      || (Math.max(1, activeBreachCount) * perBreachSurge),
    );
    const anyInRange = dist != null && dist <= perBreachSurge;
    if (activeBreachCount >= 2 || tilesPerLock > perBreachSurge) {
      if (anyInRange) {
        return {
          label: `${tilesPerLock}/LOCK · IN RANGE`,
          icon: 'alert-outline',
          color: '#FF5A79',
          bg: 'rgba(255,77,109,0.18)',
          border: 'rgba(255,77,109,0.55)',
        };
      }
      return {
        label: `${tilesPerLock}/LOCK · ${Math.max(2, activeBreachCount)} BREACHES`,
        icon: 'flare',
        color: '#FF7A93',
        bg: 'rgba(255,77,109,0.12)',
        border: 'rgba(255,77,109,0.34)',
      };
    }
    if (totalBreachCount >= 2 && activeBreachCount === 1 && blockedBreachCount >= 1) {
      return {
        label: `${tilesPerLock}/LOCK · ${blockedBreachCount} BLOCKED`,
        icon: anyInRange ? 'alert-outline' : 'shield-check-outline',
        color: anyInRange ? '#FF5A79' : COLORS.amberLight,
        bg: anyInRange ? 'rgba(255,77,109,0.18)' : 'rgba(241,197,114,0.14)',
        border: anyInRange ? 'rgba(255,77,109,0.55)' : 'rgba(241,197,114,0.44)',
      };
    }
    if (anyInRange) {
      return { label: `${tilesPerLock}/LOCK · IN RANGE`, icon: 'alert-outline', color: '#FF5A79', bg: 'rgba(255,77,109,0.18)', border: 'rgba(255,77,109,0.55)' };
    }
    const away = dist != null ? dist : perBreachSurge;
    return {
      label: `${tilesPerLock}/LOCK · ${away} AWAY`,
      icon: 'flare',
      color: '#FF7A93',
      bg: 'rgba(255,77,109,0.12)',
      border: 'rgba(255,77,109,0.34)',
    };
  }, [awaitingRescue, isGoldMastery, lockedCount, noUnlinkedPairsLeft, puzzle.breaches, puzzle.rivalFrozenTurns, puzzle.status, puzzle.storyEdge, puzzle.surgeSteps, puzzle.telegraph, rivalCount]);

  const latestTruth = revealedTruths[0] || null;
  const revealedByPairId = useMemo(() => {
    const mapById = new Map();
    revealedTruths.forEach((item) => {
      if (item && item.pairId) mapById.set(item.pairId, item);
    });
    return mapById;
  }, [revealedTruths]);
  const activeToolMeta = puzzle.activeTool ? TOOL_META[puzzle.activeTool] : null;
  const showDailyDispatchCard = Boolean(!asPuzzle && puzzle.mode === 'daily');
  const summaryExtraBudget = (showDailyDispatchCard ? 54 : 0) + (!asPuzzle && rivalCount > 0 ? 48 : 0);
  const summaryScrollMaxH = Math.max(
    180,
    Math.min(340 - summaryExtraBudget, Math.floor(height * 0.37) - summaryExtraBudget),
  );
  const legendScrollMaxH = Math.min(720, Math.max(420, Math.floor(height * 0.78)));
  const showLegendScrollCue = useMemo(() => {
    const { viewportH, contentH, scrollY } = legendListScroll;
    if (viewportH <= 0 || contentH <= 0) return false;
    if (contentH <= viewportH + 6) return false;
    return scrollY + viewportH < contentH - 10;
  }, [legendListScroll]);
  const showDailyBonusCard = Boolean(
    !asPuzzle
    && puzzle.status !== 'scarred'
    && (dailySettledBanner || puzzle.mode === 'daily'),
  );
  const resolvedDailyBankedLabel = bankedToolLabel
    || puzzle.bankedToolLabel
    || getBankedToolForDailyBonus(dailyBonus).label;
  const masteryMedalLabel = isGoldMastery
    ? `0 LANDMARK CLAIMS · 0 UNDOS · ${toolsUsedCount} ${toolsUsedCount === 1 ? 'TOOL' : 'TOOLS'}`
    : `${toolsUsedCount} ${toolsUsedCount === 1 ? 'TOOL' : 'TOOLS'} · ${undosUsedCount} ${undosUsedCount === 1 ? 'UNDO' : 'UNDOS'}`;
  const storyPerkChips = useMemo(() => {
    const chips = [];
    if (puzzle.storyEdgeLabel) {
      const isOneShotDelay = puzzle.storyEdge === 'observant' || puzzle.storyEdge === 'stalled';
      const delayConsumed = isOneShotDelay && lockedCount > 0;
      chips.push({
        id: 'edge',
        icon: delayConsumed ? 'check-circle-outline' : 'compass-rose',
        text: delayConsumed ? 'BREACH DELAYED · USED' : String(puzzle.storyEdgeLabel),
        used: delayConsumed,
      });
    }
    if (puzzle.storyPrepLabel) {
      const compactPrep = chips.length > 0
        ? String(puzzle.storyPrepLabel).replace(/^PREP\s*·\s*/i, '')
        : String(puzzle.storyPrepLabel);
      chips.push({ id: 'prep', icon: 'toolbox-outline', text: compactPrep, used: false });
    }
    if (puzzle.deductionBonusTool) {
      chips.push({
        id: 'deduction',
        icon: 'star-four-points-outline',
        text: `DEDUCTION +1 ${String(puzzle.deductionBonusTool).toUpperCase()}`,
        used: false,
      });
    }
    if (puzzle.bonusRelayFromClues && !puzzle.fullDossierBonusLabel) {
      chips.push({
        id: 'clue_relay',
        testID: 'bonus-clue-relay-chip',
        icon: 'lightning-bolt',
        text: '+1 CLUE RELAY',
        used: false,
      });
    }
    if (puzzle.dailyBonusAppliedLabel) {
      chips.push({
        id: 'daily_bonus',
        testID: 'daily-bonus-applied-chip',
        icon: 'calendar-star',
        text: String(puzzle.dailyBonusAppliedLabel),
        used: false,
      });
    }
    if (puzzle.fullDossierBonusLabel) {
      chips.push({
        id: 'full_dossier',
        testID: 'full-dossier-bonus-chip',
        icon: 'folder-star-outline',
        text: String(puzzle.fullDossierBonusLabel),
        used: false,
      });
    }
    return chips;
  }, [
    lockedCount,
    puzzle.bonusRelayFromClues,
    puzzle.dailyBonusAppliedLabel,
    puzzle.deductionBonusTool,
    puzzle.fullDossierBonusLabel,
    puzzle.storyEdge,
    puzzle.storyEdgeLabel,
    puzzle.storyPrepLabel,
  ]);
  const dailyModifierRibbon = !asPuzzle && puzzle.mode === 'daily' && puzzle.dailyModifierLabel
    ? String(puzzle.dailyModifierLabel)
      .split(' · ')
      .slice(0, 2)
      .join(' · ')
      .replace(/RELAYS RECHARGE \+2/i, 'RELAYS +2')
    : null;
  const showSummaryScrollHint = useMemo(() => {
    if (puzzle.pairs.length < 3) return false;
    const { viewportH, contentH, scrollY } = truthListScroll;
    if (viewportH <= 0 || contentH <= 0) return true;
    if (contentH <= viewportH + 6) return false;
    return scrollY + viewportH < contentH - 10;
  }, [puzzle.pairs.length, truthListScroll]);

  const sortedSummaryPairs = useMemo(
    () => [...puzzle.pairs].sort((a, b) => String(a?.glyph || '').localeCompare(String(b?.glyph || ''))),
    [puzzle.pairs],
  );

  const handleCopyDailyDispatch = useCallback(async () => {
    triggerSelection();
    const modName = puzzle.dailyModifierLabel || 'DAILY DRIFT';
    const pipsText = sortedSummaryPairs
      .map((p) => {
        if (puzzle.lockedPaths?.[p.pairId]) return `[${p.glyph}:✓]`;
        if (puzzle.claimedByRival?.[p.pairId]) return `[${p.glyph}:✕]`;
        return `[${p.glyph}:·]`;
      })
      .join(' ');
    const rankLine = isGoldMastery
      ? (isPuristBonus ? '★ GOLD MASTERY · NO-TOOL PURIST' : '★ GOLD MASTERY')
      : puzzle.status === 'mastery'
        ? '✓ CASE SEALED'
        : `SCARRED CLEAR (${lockedCount}/${totalPairs})`;
    const payload = [
      `DEAD LETTERS · DAILY DRIFT (${todayKey})`,
      modName,
      pipsText,
      `${rankLine} · TOOLS: ${toolsUsedCount}/${parTools}`,
    ].join('\n');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(payload);
      } else if (typeof Share !== 'undefined' && typeof Share.share === 'function') {
        await Share.share({ message: payload });
      }
    } catch (_e) {
      // Clipboard may be restricted in headless contexts; still mark copied cleanly
    }
    setDispatchCopied(true);
    if (dispatchTimerRef.current) clearTimeout(dispatchTimerRef.current);
    dispatchTimerRef.current = setTimeout(() => {
      setDispatchCopied(false);
    }, 2600);
  }, [
    isGoldMastery,
    isPuristBonus,
    lockedCount,
    parTools,
    puzzle.claimedByRival,
    puzzle.dailyModifierLabel,
    puzzle.lockedPaths,
    puzzle.status,
    sortedSummaryPairs,
    todayKey,
    toolsUsedCount,
    totalPairs,
  ]);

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
      <Animated.View
        testID="undermap-entrance-wrap"
        style={[
          styles.entranceWrap,
          { opacity: entranceOpacity, transform: [{ translateY: entranceTranslateY }] },
        ]}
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
              testID="header-undo-btn"
              onPress={handleUndoMove}
              disabled={!canUndo}
              style={({ pressed }) => [
                styles.iconPillBtn,
                !canUndo && styles.iconPillBtnDisabled,
                pressed && canUndo && { opacity: 0.72 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Undo last move"
              accessibilityState={{ disabled: !canUndo }}
            >
              <MaterialCommunityIcons
                name="undo-variant"
                size={14}
                color={canUndo ? COLORS.underCyan : COLORS.textMuted}
              />
              <Text style={[styles.iconPillText, { color: canUndo ? COLORS.underCyan : COLORS.textMuted }]}>
                UNDO
              </Text>
            </Pressable>
            <Pressable
              testID="header-retry-btn"
              onPress={handleHeaderRetryPress}
              style={({ pressed }) => [
                styles.iconPillBtn,
                retryConfirmVisible && styles.iconPillBtnConfirm,
                pressed && { opacity: 0.72 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Retry board"
            >
              <MaterialCommunityIcons
                name="refresh"
                size={14}
                color={retryConfirmVisible ? COLORS.amberLight : COLORS.textSecondary}
              />
              <Text style={[styles.iconPillText, retryConfirmVisible && { color: COLORS.amberLight }]}>
                RETRY
              </Text>
            </Pressable>
            {!asPuzzle ? (
              <Pressable
                onPress={handleNewPracticeGrid}
                style={({ pressed }) => [styles.iconPillBtn, styles.iconPillBtnAccent, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel="New practice grid"
              >
                <MaterialCommunityIcons name="shuffle-variant" size={14} color={COLORS.underCyan} />
                <Text style={[styles.iconPillText, { color: COLORS.underCyan }]}>NEW</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Compact Mode Badge + Live Gold & Tools Par Tracker (always 1 crisp non-wrapping row!) */}
        <View style={styles.modeRow}>
          <View style={styles.modeLeftGroup}>
            <View style={styles.modeChip}>
              <Text style={styles.modeChipText} numberOfLines={1}>
                {asPuzzle ? `${(gateCaseNumber || '001A').slice(0, 3)}·${beatLetter}` : puzzle.actLabel}
              </Text>
            </View>
            <Pressable
              testID="hud-gold-pill"
              onPress={() => {
                triggerSelection();
                setActiveHudTip((cur) => (cur === 'gold' ? null : 'gold'));
              }}
              accessibilityRole="button"
              accessibilityLabel="Gold mastery criteria"
              style={styles.hitPadPillBtn}
            >
              <View
                style={[
                  styles.parTrackerPill,
                  goldStillLive ? styles.parTrackerGold : styles.parTrackerSlate,
                ]}
              >
                <Text
                  style={[
                    styles.parTrackerText,
                    goldStillLive ? styles.parTrackerTextGold : styles.parTrackerTextSlate,
                  ]}
                  numberOfLines={1}
                >
                  {goldStillLive ? '★ GOLD' : 'NO GOLD'}
                </Text>
              </View>
            </Pressable>
            <Pressable
              testID="hud-par-tracker"
              onPress={() => {
                triggerSelection();
                setActiveHudTip((cur) => (cur === 'par' ? null : 'par'));
              }}
              accessibilityRole="button"
              accessibilityLabel="Under Par medal criteria"
              style={styles.hitPadPillBtn}
            >
              <View
                style={[
                  styles.parTrackerPill,
                  toolsUsedCount <= parTools ? styles.parTrackerCyan : styles.parTrackerSlate,
                ]}
              >
                <Text
                  style={[
                    styles.parTrackerText,
                    toolsUsedCount <= parTools ? styles.parTrackerTextCyan : styles.parTrackerTextSlate,
                  ]}
                  numberOfLines={1}
                >
                  {`TOOLS ${toolsUsedCount}/${parTools} PAR`}
                </Text>
              </View>
            </Pressable>
          </View>
        </View>

        {/* Tappable Focused Inline HUD Tooltip (Gold Mastery or Under Par, auto-dismisses on board/tool tap!) */}
        {activeHudTip ? (
          <View testID="gold-par-tooltip" style={styles.goldTooltipBar}>
            <View style={styles.goldTooltipTextWrap}>
              <Text style={styles.goldTooltipText}>
                {activeHudTip === 'gold'
                  ? 'GOLD MASTERY: 0 Landmark Claims · 0 Undos'
                  : `UNDER PAR MEDAL: Clear using ≤ ${parTools} ${parTools === 1 ? 'tool' : 'tools'}`}
              </Text>
              <Text style={styles.goldTooltipSubText}>
                {activeHudTip === 'gold'
                  ? 'Spend earned Clue Tools freely without losing ★ Gold!'
                  : 'Bonus efficiency medal (0 tools = No-Tool Purist).'}
              </Text>
            </View>
            <Pressable
              testID="gold-par-tooltip-close"
              onPress={() => setActiveHudTip(null)}
              style={styles.goldTooltipCloseBtn}
              accessibilityRole="button"
              accessibilityLabel="Dismiss mastery hint"
            >
              <MaterialCommunityIcons name="close" size={16} color="#F5E7C8" />
            </Pressable>
          </View>
        ) : null}

        {/* Compact 1-Row Tappable Route & Prep Perk Strip (>2 chips collapse cleanly into +N PERKS ▾) */}
        {asPuzzle && storyPerkChips.length > 0 ? (
          <View testID="story-edge-ribbon" style={styles.storyPerkWrap}>
            {(storyPerkChips.length > 2 && !perksExpanded ? storyPerkChips.slice(0, 1) : storyPerkChips).map((chip) => (
              <View
                key={chip.id}
                testID={chip.testID}
                style={[styles.storyPerkChip, chip.used && styles.storyPerkChipUsed]}
              >
                <MaterialCommunityIcons
                  name={chip.icon}
                  size={11}
                  color={chip.used ? COLORS.textMuted : COLORS.amberLight}
                />
                <Text style={[styles.storyEdgeText, chip.used && styles.storyEdgeTextUsed]}>
                  {chip.text}
                </Text>
              </View>
            ))}
            {storyPerkChips.length > 2 && !perksExpanded ? (
              <Pressable
                testID="expand-perks-chip"
                onPress={() => {
                  triggerSelection();
                  setPerksExpanded(true);
                }}
                style={styles.hitPadPillBtn}
                accessibilityRole="button"
                accessibilityLabel="Show all active perks"
              >
                <View style={styles.expandPerksChip}>
                  <Text style={styles.expandPerksText}>{`+${storyPerkChips.length - 1} PERKS ▾`}</Text>
                </View>
              </Pressable>
            ) : storyPerkChips.length > 2 && perksExpanded ? (
              <Pressable
                testID="collapse-perks-chip"
                onPress={() => {
                  triggerSelection();
                  setPerksExpanded(false);
                }}
                style={styles.hitPadPillBtn}
                accessibilityRole="button"
                accessibilityLabel="Collapse active perks"
              >
                <View style={styles.expandPerksChip}>
                  <Text style={styles.expandPerksText}>LESS ▴</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Desk Mode Sub-Row: Compact 6x6 STD / 7x7 HARD Toggle + Daily Modifier Ribbon (0 orphan pill wrap!) */}
        {!asPuzzle ? (
          <View style={styles.dailySubHeaderRow}>
            {dailyModifierRibbon ? (
              <View testID="daily-modifier-ribbon" style={styles.dailyModifierRibbon}>
                <MaterialCommunityIcons name="weather-fog" size={12} color={COLORS.amberLight} />
                <Text style={styles.dailyModifierText} numberOfLines={1}>{dailyModifierRibbon}</Text>
              </View>
            ) : <View style={{ flex: 1 }} />}
            <View style={styles.diffToggleWrap}>
              <Pressable
                testID="difficulty-standard"
                onPress={() => handleSelectDifficulty('standard')}
                accessibilityRole="button"
                accessibilityLabel="Standard 6 by 6 grid"
                accessibilityState={{ selected: gridDifficulty === 'standard' }}
                style={[
                  styles.diffPillBtn,
                  gridDifficulty === 'standard' && styles.diffPillBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.diffPillText,
                    gridDifficulty === 'standard' && styles.diffPillTextActive,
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
                accessibilityState={{ selected: gridDifficulty === 'hard' }}
                style={[
                  styles.diffPillBtn,
                  gridDifficulty === 'hard' && styles.diffPillBtnHardActive,
                ]}
              >
                <Text
                  style={[
                    styles.diffPillText,
                    gridDifficulty === 'hard' && styles.diffPillTextHardActive,
                  ]}
                >
                  7×7 HARD
                </Text>
                {hardMasteryCount > 0 ? (
                  <View testID="hard-mastery-badge" style={styles.hardMasteryPill}>
                    <Text style={styles.hardMasteryText}>{`✓${hardMasteryCount}`}</Text>
                  </View>
                ) : null}
              </Pressable>
            </View>
          </View>
        ) : null}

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
            testID="board-victory-banner"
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
          celebrateMastery={finishBanner?.tone === 'mastery' && !summaryVisible}
          previewTelegraph={previewTelegraph}
          lockedPulsePairId={lockedPulsePairId}
          containedPulse={containedPulse}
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

      {/* Bottom Dock: 4 Tactical Clue Tools + Non-Blocking Truth Strip + Actions */}
      <View style={styles.footer}>
        {/* 4 Clue Tools Row */}
        <View style={styles.toolTray}>
          {TOOL_IDS.map((tid) => {
            const meta = TOOL_META[tid];
            const charges = puzzle.tools[tid] || 0;
            const armed = puzzle.activeTool === tid;
            const onFreezeCooldown = tid === 'freeze' && Number(puzzle.freezeCooldownLocks || 0) > 0 && puzzle.status === 'playing';
            const disabled = (!onFreezeCooldown && charges <= 0) || puzzle.status !== 'playing';
            return (
              <Pressable
                key={tid}
                testID={`tool-btn-${tid}`}
                onPress={() => handleToolPress(tid)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={
                  onFreezeCooldown
                    ? `${meta.label} tool cooling down for 1 lock, ${charges} charges remaining.`
                    : `${meta.label} tool, ${charges} charges remaining. ${formatRivalMessage(meta.shortDesc)}`
                }
                accessibilityState={{ disabled: disabled || onFreezeCooldown, selected: armed }}
                style={({ pressed }) => [
                  styles.toolBtn,
                  armed && { borderColor: meta.color, backgroundColor: `${meta.color}22` },
                  (disabled || onFreezeCooldown) && styles.toolBtnDisabled,
                  pressed && !disabled && { opacity: 0.8 },
                ]}
              >
                <View style={styles.toolTop}>
                  <MaterialCommunityIcons
                    name={meta.icon}
                    size={16}
                    color={disabled || onFreezeCooldown ? COLORS.textMuted : armed ? '#FFFBF5' : meta.color}
                  />
                  <View
                    style={[
                      styles.chargeBadge,
                      onFreezeCooldown && styles.chargeBadgeCooldown,
                      {
                        backgroundColor: onFreezeCooldown
                          ? 'rgba(103,232,249,0.18)'
                          : disabled
                            ? 'rgba(148,163,184,0.16)'
                            : `${meta.color}2A`,
                      },
                    ]}
                  >
                    {onFreezeCooldown ? (
                      <MaterialCommunityIcons name="timer-sand" size={9.5} color={COLORS.underCyan} />
                    ) : null}
                    <Text
                      style={[styles.chargeText, { color: onFreezeCooldown ? COLORS.underCyan : disabled ? COLORS.textMuted : meta.color }]}
                      numberOfLines={1}
                    >
                      {onFreezeCooldown ? `${Number(puzzle.freezeCooldownLocks || 1)}L` : charges}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.toolLabel, armed && { color: '#FFFBF5' }, (disabled || onFreezeCooldown) && { color: COLORS.textMuted }]}>
                  {meta.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Non-Blocking Live Truth, Rescue Window, Drag Preview, Tool & Deadlock Strip */}
        {activeToolMeta ? (
          <View style={[styles.feedStrip, styles.feedStripFixed, { borderColor: `${activeToolMeta.color}66` }]}>
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name={activeToolMeta.icon} size={14} color={activeToolMeta.color} />
              <Text style={[styles.feedKicker, { color: activeToolMeta.color }]} numberOfLines={1}>
                {activeToolMeta.label} ARMED · TAP HIGHLIGHTED TILE
              </Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>
              {truncateWords(formatRivalMessage(activeToolMeta.shortDesc), 112)}
            </Text>
          </View>
        ) : awaitingRescue ? (
          <View
            testID="undermap-rescue-window"
            style={[styles.feedStrip, styles.rescueWindowCard]}
          >
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name="fire" size={14} color="#C4B5FD" />
              <Text style={[styles.feedKicker, { color: '#E9DDFF' }]}>LAST CHANCE · PURGE RESCUE</Text>
            </View>
            <Text style={styles.feedBody}>
              LAST CHANCE · Tap PURGE to rescue a red ✕ landmark, or Finish Scarred
            </Text>
            <View style={styles.feedActionRow}>
              <Pressable
                testID="finish-scarred-btn"
                onPress={handleFinishScarred}
                style={({ pressed }) => [styles.finishScarredBtn, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                accessibilityLabel="Finish Scarred"
              >
                <Text style={styles.finishScarredBtnText}>Finish Scarred</Text>
              </Pressable>
            </View>
          </View>
        ) : previewTelegraph?.active && previewThreatWarningText ? (
          <View
            testID="undermap-preview-warning"
            style={[styles.feedStrip, styles.feedStripFixed, styles.previewWarningCard]}
          >
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name="alert-outline" size={14} color="#FBBF24" />
              <Text style={[styles.feedKicker, { color: '#FBBF24' }]}>LIVE THREAT PREVIEW</Text>
            </View>
            <Text style={[styles.feedBody, { color: '#FEF3C7' }]} numberOfLines={2}>
              {previewThreatWarningText}
            </Text>
          </View>
        ) : isDeadlocked ? (
          <View
            testID="undermap-deadlock-card"
            style={[styles.feedStrip, { borderColor: 'rgba(255,77,109,0.58)', backgroundColor: 'rgba(42,14,22,0.82)' }]}
          >
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name="alert-circle-outline" size={14} color="#FF6B85" />
              <Text style={[styles.feedKicker, { color: '#FF6B85' }]}>ROUTE BLOCKED</Text>
            </View>
            <Text style={styles.feedBody}>
              {(() => {
                const pairPrefix = Array.isArray(deadlock?.blockedPairGlyphs) && deadlock.blockedPairGlyphs.length > 0
                  ? `PAIR ${deadlock.blockedPairGlyphs.join(' & ')} CUT OFF`
                  : 'ROUTE BLOCKED';
                if (Array.isArray(deadlock?.usableRescueTools)) {
                  if (deadlock.usableRescueTools.length > 0) {
                    const toolList = deadlock.usableRescueTools.map((t) => String(t).toUpperCase()).join('/');
                    return `${pairPrefix} · Tap UNDO, use ${toolList}, or RETRY`;
                  }
                  return `${pairPrefix} · No tool can break through. Tap UNDO or RETRY`;
                }
                return `${pairPrefix} · Tap UNDO, use CLEAR/BRIDGE, or RETRY`;
              })()}
            </Text>
            <View style={styles.feedActionRow}>
              {canUndo ? (
                <Pressable
                  onPress={handleUndoMove}
                  style={styles.deadlockActionBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Undo blocking move"
                >
                  <Text style={styles.deadlockActionText}>UNDO</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={executeRetryBoard}
                style={styles.deadlockActionBtn}
                accessibilityRole="button"
                accessibilityLabel="Retry blocked board"
              >
                <Text style={styles.deadlockActionText}>RETRY</Text>
              </Pressable>
            </View>
          </View>
        ) : feedNotice ? (
          <View
            testID="undermap-feed-notice"
            style={[styles.feedStrip, styles.feedStripFixed, { borderColor: `${feedNotice.color || COLORS.underViolet}66` }]}
          >
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name={feedNotice.icon || 'information-outline'} size={14} color={feedNotice.color || COLORS.underViolet} />
              <Text style={[styles.feedKicker, { color: feedNotice.color || COLORS.underViolet }]} numberOfLines={1}>
                {feedNotice.kicker}
              </Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>{truncateWords(feedNotice.body, 114)}</Text>
          </View>
        ) : inspectedAnchor ? (
          <Pressable
            testID="inspected-anchor-card"
            onPress={() => {
              triggerSelection();
              setExpandedAnchor(inspectedAnchor);
            }}
            style={[styles.feedStrip, styles.feedStripFixed, { borderColor: `${inspectedAnchor.pair.color}55` }]}
            accessibilityRole="button"
            accessibilityLabel="Read full landmark details"
          >
            <View style={styles.feedHead}>
              <View style={[styles.kdot, { backgroundColor: inspectedAnchor.pair.color }]} />
              <Text style={[styles.feedKicker, { color: inspectedAnchor.pair.color }]} numberOfLines={1}>
                PAIR {inspectedAnchor.pair.glyph} · {inspectedAnchor.end === 'a' ? inspectedAnchor.pair.aLabel : inspectedAnchor.pair.bLabel}
              </Text>
              <Text style={styles.feedExpandHint}>READ ›</Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>
              {truncateWords(
                (inspectedAnchor.end === 'a' ? inspectedAnchor.pair.aDetail : inspectedAnchor.pair.bDetail)
                  || `Drag to connect ${inspectedAnchor.pair.aLabel} with ${inspectedAnchor.pair.bLabel}.`,
                110,
              )}
            </Text>
          </Pressable>
        ) : latestTruth ? (
          <Pressable
            testID="surfaced-truth-banner"
            onPress={() => setExpandedTruth(latestTruth)}
            style={[styles.feedStrip, styles.feedStripFixed, { borderColor: `${latestTruth.color}55` }]}
            accessibilityRole="button"
            accessibilityLabel="Read surfaced truth in full"
          >
            <View style={styles.feedHead}>
              <Text
                style={[styles.feedKicker, { color: latestTruth.containedOnLock ? COLORS.amberLight : COLORS.underCyan }]}
                numberOfLines={1}
              >
                {latestTruth.containedOnLock
                  ? `✦ TRUTH ${revealedTruths.length}/${totalPairs} · RIVAL CONTAINED`
                  : latestTruth.relayAwarded
                    ? `✦ TRUTH ${revealedTruths.length}/${totalPairs} · ${String(latestTruth.relayAwarded).startsWith('+') ? latestTruth.relayAwarded : `+1 ${latestTruth.relayAwarded}`}`
                    : latestTruth.relayCooldownNote
                      ? `✦ TRUTH ${revealedTruths.length}/${totalPairs} · ${latestTruth.relayCooldownNote}`
                      : `✦ TRUTH ${revealedTruths.length}/${totalPairs} SURFACED`}
              </Text>
              {String(latestTruth.revelation || '').trim().length > 148 ? (
                <Text style={styles.feedExpandHint}>TAP TO READ ›</Text>
              ) : null}
            </View>
            <Text style={styles.feedTruthBody} numberOfLines={4}>
              {truncateWords(latestTruth.revelation, 148)}
            </Text>
          </Pressable>
        ) : (
          <View style={[styles.feedStrip, styles.feedStripFixed]}>
            <View style={styles.feedHead}>
              <MaterialCommunityIcons name="gesture-swipe" size={14} color={COLORS.underViolet} />
              <Text style={[styles.feedKicker, { color: COLORS.underViolet }]} numberOfLines={1}>
                DRAG OR TAP STREETS TO LINK MATCHING PAIRS
              </Text>
            </View>
            <Text style={styles.feedBody} numberOfLines={2}>
              {puzzle.size >= 6
                ? 'Locked lines wall off crimson arrows. 9+ tile paths trigger +1 Drift surge.'
                : 'Locked lines wall off crimson arrows. Tap Clue Tools above or ? for the symbol guide.'}
            </Text>
          </View>
        )}

        {/* Bottom Action Row */}
        {genError ? <Text style={styles.genError}>{genError}</Text> : null}

        <View style={styles.bottomActions}>
          {Array.isArray(cleanupPaths) && cleanupPaths.length > 0 && puzzle.status === 'playing' && !awaitingRescue ? (
            <Pressable
              testID="fast-seal-final-btn"
              onPress={handleFastSealFinalPair}
              style={({ pressed }) => [styles.fastSealBtn, pressed && { opacity: 0.84 }]}
              accessibilityRole="button"
              accessibilityLabel={
                cleanupPaths.length > 1
                  ? `Fast-Seal Remaining (${cleanupPaths.length})`
                  : 'Fast-Seal Final Pair'
              }
            >
              <MaterialCommunityIcons name="lightning-bolt" size={16} color="#06221A" />
              <Text style={styles.fastSealBtnText}>
                {cleanupPaths.length > 1
                  ? `Fast-Seal Remaining (${cleanupPaths.length})`
                  : 'Fast-Seal Final Pair'}
              </Text>
            </Pressable>
          ) : null}

          {puzzle.status !== 'playing' ? (
            <Pressable
              onPress={() => setSummaryVisible(true)}
              style={styles.summaryPillBtn}
              accessibilityRole="button"
              accessibilityLabel="View descent summary"
            >
              <MaterialCommunityIcons name="card-text-outline" size={16} color={BRASS_INK} />
              <Text style={styles.summaryPillText}>View Descent Summary</Text>
            </Pressable>
          ) : null}

          <View
            testID="undermap-footer-links"
            pointerEvents={toastActive ? 'none' : 'auto'}
            style={[styles.bottomLinkRow, toastActive && styles.footerLinksHidden]}
          >
            <Pressable
              onPress={() => navigation.goBack()}
              style={styles.backLink}
              accessibilityRole="button"
              accessibilityLabel={asPuzzle ? 'Re-read the scene' : 'Close Under-Map'}
            >
              <Text style={styles.backLinkText}>
                {asPuzzle ? '‹ Re-read the scene' : `‹ Back to Desk · ${lockedCount}/${totalPairs} pairs`}
              </Text>
            </Pressable>

            {lockedCount >= 1 && puzzle.status === 'playing' && canContinueNow && !awaitingRescue ? (
              <Pressable
                testID="skip-remaining-btn"
                onPress={() => {
                  triggerSelection();
                  setRetryConfirmVisible(false);
                  setUndoConfirmVisible(false);
                  setSkipConfirmVisible((v) => !v);
                }}
                disabled={continuing}
                style={[styles.earlyContinueLink, continuing && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel="Continue Story"
              >
                <Text style={styles.earlyContinueText}>
                  {continuing ? 'Opening…' : 'Skip remaining ›'}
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

            <View testID="primer-gold-criteria" style={styles.primerMedalBlock}>
              <View style={styles.primerMedalRow}>
                <View style={styles.primerMedalPillGold}>
                  <Text style={styles.primerGoldText}>★ GOLD: 0 claims · 0 undos</Text>
                </View>
                <View style={styles.primerMedalPillCyan}>
                  <Text style={styles.primerCyanText}>{`✦ PAR: ≤ ${parTools} ${parTools === 1 ? 'tool' : 'tools'}`}</Text>
                </View>
                <View style={styles.primerMedalPillViolet}>
                  <Text style={styles.primerVioletText}>◆ PURIST: 0 tools</Text>
                </View>
              </View>
              <Text style={styles.primerClaimDefText}>
                {asPuzzle
                  ? 'Crimson reaches a landmark = Claim · 1+ pair advances story'
                  : 'Crimson reaches a landmark = Claim'}
              </Text>
            </View>

            {asPuzzle && storyPerkChips.length > 0 ? (
              <View style={styles.storyPerkWrap}>
                {storyPerkChips.map((chip) => (
                  <View key={`primer-${chip.id}`} style={styles.primerEdgePill}>
                    <MaterialCommunityIcons name={chip.icon} size={12} color={COLORS.amberLight} />
                    <Text style={styles.primerEdgeText}>{chip.text}</Text>
                  </View>
                ))}
              </View>
            ) : null}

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

      {/* Compact Unclipped Tactical Legend Modal (? button) */}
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

            {/* Spacious 2-Tab Bar: BOARD & RULES | TOOLS & MEDALS */}
            <View style={styles.legendTabBar}>
              <Pressable
                testID="legend-tab-board"
                onPress={() => {
                  triggerSelection();
                  setLegendTab('board');
                }}
                style={[styles.legendTabBtn, legendTab === 'board' && styles.legendTabBtnActive]}
                accessibilityRole="button"
                accessibilityLabel="Board and rules tab"
                accessibilityState={{ selected: legendTab === 'board' }}
              >
                <Text style={[styles.legendTabText, legendTab === 'board' && styles.legendTabTextActive]}>
                  BOARD & RULES
                </Text>
              </Pressable>
              <Pressable
                testID="legend-tab-tools"
                onPress={() => {
                  triggerSelection();
                  setLegendTab('tools');
                }}
                style={[styles.legendTabBtn, legendTab === 'tools' && styles.legendTabBtnActive]}
                accessibilityRole="button"
                accessibilityLabel="Tools and medals tab"
                accessibilityState={{ selected: legendTab === 'tools' }}
              >
                <Text style={[styles.legendTabText, legendTab === 'tools' && styles.legendTabTextActive]}>
                  TOOLS & MEDALS
                </Text>
              </Pressable>
            </View>

            <ScrollView
              style={[styles.legendScroll, { maxHeight: legendScrollMaxH }]}
              contentContainerStyle={styles.legendScrollContent}
              showsVerticalScrollIndicator
              persistentScrollbar
              scrollEventThrottle={16}
              onLayout={(e) => {
                const h = e?.nativeEvent?.layout?.height || 0;
                setLegendListScroll((prev) => (Math.abs(prev.viewportH - h) < 1 ? prev : { ...prev, viewportH: h }));
              }}
              onContentSizeChange={(_w, contentH) => {
                setLegendListScroll((prev) => (Math.abs(prev.contentH - contentH) < 1 ? prev : { ...prev, contentH }));
              }}
              onScroll={(e) => {
                const ne = e?.nativeEvent;
                if (!ne) return;
                const y = ne.contentOffset?.y || 0;
                const vh = ne.layoutMeasurement?.height;
                const ch = ne.contentSize?.height;
                setLegendListScroll((prev) => ({
                  viewportH: vh != null && vh > 0 ? vh : prev.viewportH,
                  contentH: ch != null && ch > 0 ? ch : prev.contentH,
                  scrollY: y,
                }));
              }}
            >
              {legendTab === 'board' ? (
                <>
                  <View style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: 'rgba(255,77,109,0.5)', backgroundColor: 'rgba(140,22,52,0.45)' }]}>
                      <MaterialCommunityIcons name="flare" size={16} color="#FF5A79" />
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>Crimson Breach</Text>
                      <Text style={styles.legendItemDesc}>
                        {useCrimsonDriftName
                          ? 'Crimson Drift (an unseen rival) spreads here. If all pairs are claimed, PURGE rescues a pair or RETRY.'
                          : 'Crimson Drift (The Other Reader) spreads here. If all pairs are claimed, PURGE rescues a pair or RETRY.'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: 'rgba(255,77,109,0.55)', backgroundColor: 'rgba(255,77,109,0.16)' }]}>
                      <Text style={styles.legendStepGlyph}>1→2</Text>
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>Numbered 1→2 Threat Arrows</Text>
                      <Text style={styles.legendItemDesc}>
                        2 tiles claimed per lock (3 if your line stretches 9+ tiles on 6×6/7×7). Blocking a target makes Crimson pivot immediately. Watch the live amber preview while dragging.
                      </Text>
                    </View>
                  </View>

                  <View testID="legend-stunned-preview-row" style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: 'rgba(103,232,249,0.68)', borderStyle: 'dashed', backgroundColor: 'rgba(103,232,249,0.12)' }]}>
                      <Text style={[styles.legendStepGlyph, { color: COLORS.underCyan }]}>(1)</Text>
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>Stunned / Frozen Dashed (1) Preview</Text>
                      <Text style={styles.legendItemDesc}>
                        Shows the exact 1→2 path a stunned or frozen breach targets when it wakes.
                      </Text>
                    </View>
                  </View>

                  <View testID="legend-red-outline-row" style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: '#FF4D6D', borderWidth: 2, backgroundColor: 'rgba(255,77,109,0.2)' }]}>
                      <MaterialCommunityIcons name="target" size={15} color="#FF6B85" />
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>Red Square Outline</Text>
                      <Text style={styles.legendItemDesc}>Claimed on next lock if unblocked!</Text>
                    </View>
                  </View>

                  <View testID="legend-danger-halo-row" style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: 'rgba(245,158,11,0.8)', borderStyle: 'dashed', backgroundColor: 'rgba(245,158,11,0.14)' }]}>
                      <MaterialCommunityIcons name="alert-outline" size={15} color="#F59E0B" />
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>Dashed Amber Ring</Text>
                      <Text style={styles.legendItemDesc}>Within 2 steps of Crimson. Defend soon!</Text>
                    </View>
                  </View>

                  <View style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: 'rgba(148,163,184,0.4)', backgroundColor: 'rgba(26,28,40,0.9)' }]}>
                      <MaterialCommunityIcons name="wall" size={16} color="#94A3B8" />
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>Barricade</Text>
                      <Text style={styles.legendItemDesc}>Blocked alley walling off both lines and crimson.</Text>
                    </View>
                  </View>

                  <View style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: 'rgba(103,232,249,0.55)', backgroundColor: 'rgba(103,232,249,0.16)' }]}>
                      <MaterialCommunityIcons name="lightning-bolt" size={16} color={COLORS.underCyan} />
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>Signal Relay (+1 Clue Tool)</Text>
                      <Text style={styles.legendItemDesc}>
                        {(() => {
                          const nextId = typeof gridApi.getNextRelayToolId === 'function' ? gridApi.getNextRelayToolId(puzzle) : null;
                          const nextLbl = nextId && TOOL_META[nextId] ? TOOL_META[nextId].label : null;
                          return nextLbl
                            ? `Route through a Relay to recharge your lowest tool (next: +1 ${nextLbl}).`
                            : 'Route through a Relay to recharge your lowest tool.';
                        })()}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.legendRow}>
                    <View style={[styles.legendIconBox, { borderColor: 'rgba(241,197,114,0.55)', backgroundColor: 'rgba(241,197,114,0.16)' }]}>
                      <MaterialCommunityIcons name="bridge" size={16} color={COLORS.amberLight} />
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>Bridge Overpass</Text>
                      <Text style={styles.legendItemDesc}>Lets two lines cross perpendicularly on one street.</Text>
                    </View>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.legendToolStack}>
                    {TOOL_IDS.map((tid) => {
                      const meta = TOOL_META[tid];
                      const legendDesc = tid === 'freeze'
                        ? 'Freezes all breaches 1 lock (1-lock cooldown, incl. Breach Delayed).'
                        : tid === 'purge'
                          ? 'Rescues claimed landmark, wipes ink, or stuns 1 breach (1-lock stun cooldown).'
                          : formatRivalMessage(meta.shortDesc);
                      return (
                        <View
                          key={tid}
                          testID={`legend-tool-${tid}`}
                          style={[styles.legendToolCardWide, { borderColor: `${meta.color}4A` }]}
                        >
                          <View style={styles.legendToolHead}>
                            <MaterialCommunityIcons name={meta.icon} size={15} color={meta.color} />
                            <Text style={[styles.legendToolName, { color: meta.color }]}>{meta.label}</Text>
                          </View>
                          <Text style={styles.legendToolDesc}>{legendDesc}</Text>
                        </View>
                      );
                    })}
                  </View>

                  <View testID="legend-gold-caps-row" style={[styles.legendRow, { marginTop: 6 }]}>
                    <View style={[styles.legendIconBox, { borderColor: 'rgba(241,197,114,0.65)', backgroundColor: 'rgba(212,168,87,0.18)' }]}>
                      <MaterialCommunityIcons name="crown-outline" size={16} color={COLORS.amberLight} />
                    </View>
                    <View style={styles.legendRowText}>
                      <Text style={styles.legendItemTitle}>★ Gold Mastery & Tool Caps</Text>
                      <Text style={styles.legendItemDesc}>
                        ★ Gold = 0 Landmark Claims and 0 Undos (max 3 charges/tool). Under Par = ≤ Par tools. No-Tool Purist = 0 tools.
                      </Text>
                    </View>
                  </View>
                </>
              )}
            </ScrollView>

            {showLegendScrollCue ? (
              <View testID="legend-scroll-cue" style={styles.scrollHintPill}>
                <Text style={styles.scrollHintText}>Scroll for all tools ↓</Text>
              </View>
            ) : null}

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

      {/* Expanded Landmark Lore Reader Modal */}
      <Modal
        visible={Boolean(expandedAnchor)}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setExpandedAnchor(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setExpandedAnchor(null)}>
          {expandedAnchor ? (
            <View testID="expanded-anchor-modal" style={styles.modalCard} onStartShouldSetResponder={() => true}>
              <Text style={styles.modalKicker}>
                PAIR {expandedAnchor.pair.glyph} · LANDMARK BRIEF
              </Text>
              <Text style={styles.modalTitle}>
                {expandedAnchor.end === 'a' ? expandedAnchor.pair.aLabel : expandedAnchor.pair.bLabel}
              </Text>
              <Text style={styles.summaryTruthBody}>
                {(expandedAnchor.end === 'a' ? expandedAnchor.pair.aDetail : expandedAnchor.pair.bDetail)
                  || `Drag or tap adjacent streets to connect ${expandedAnchor.pair.aLabel} with ${expandedAnchor.pair.bLabel}.`}
              </Text>
              <View style={styles.modalPairRow}>
                <View style={[styles.modalFragPill, { borderColor: `${expandedAnchor.pair.color}55` }]}>
                  <View style={[styles.kdot, { backgroundColor: expandedAnchor.pair.color }]} />
                  <Text style={styles.modalFragText}>{expandedAnchor.pair.aLabel}</Text>
                </View>
                <View style={[styles.modalFragPill, { borderColor: `${expandedAnchor.pair.color}55` }]}>
                  <View style={[styles.kdot, { backgroundColor: expandedAnchor.pair.color }]} />
                  <Text style={styles.modalFragText}>{expandedAnchor.pair.bLabel}</Text>
                </View>
              </View>
              <Pressable
                onPress={() => setExpandedAnchor(null)}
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

      {/* End-of-Board Descent Complete Summary Modal (instant opacity: 1 + crisp 140ms scale-in!) */}
      <Modal
        visible={summaryVisible}
        transparent
        animationType="none"
        onRequestClose={() => setSummaryVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Animated.View
            testID="descent-summary-card"
            style={[styles.modalCard, { transform: [{ scale: summaryScaleAnim }] }]}
          >
            <View style={styles.summaryHead}>
              <View
                style={[
                  styles.rankBadge,
                  isGoldMastery
                    ? styles.rankBadgeMastery
                    : rivalCount > 0
                      ? styles.rankBadgeScarred
                      : styles.rankBadgeComplete,
                ]}
              >
                <MaterialCommunityIcons
                  name={isGoldMastery ? 'crown-outline' : isMajorityLost ? 'shield-off-outline' : rivalCount > 0 ? 'alert-outline' : 'map-check-outline'}
                  size={16}
                  color={isGoldMastery ? COLORS.amberLight : rivalCount > 0 ? '#FF6B85' : COLORS.underCyan}
                />
                <Text
                  style={[
                    styles.rankBadgeText,
                    {
                      color: isGoldMastery
                        ? COLORS.amberLight
                        : rivalCount > 0
                          ? '#FF6B85'
                          : COLORS.underCyan,
                    },
                  ]}
                >
                  {isGoldMastery
                    ? '★ GOLD MASTERY'
                    : puzzle.status === 'mastery'
                      ? '✓ CASE SEALED'
                      : isMajorityLost
                        ? 'RIVAL TAKES DISTRICT'
                        : 'SCARRED CLEAR'}
                </Text>
              </View>
              <Pressable
                testID="summary-view-grid-btn"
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
                : isMajorityLost
                  ? "Crimson claimed the majority of Marden's grid."
                  : rivalCount > 0 && lockedCount > 0
                    ? `${lockedCount} truth${lockedCount === 1 ? '' : 's'} secured. ${rivalDisplayName} claimed ${rivalCount}.`
                    : `${rivalDisplayName} reached the landmarks first.`}
            </Text>

            {showDailyDispatchCard ? (
              <View testID="daily-dispatch-card" style={styles.dailyDispatchCard}>
                <View style={styles.dispatchCompactRow}>
                  <View style={styles.dispatchCompactLeft}>
                    <Text style={styles.dispatchKicker} numberOfLines={1}>
                      {puzzle.dailyModifierLabel
                        ? `DAILY DISPATCH · ${puzzle.dailyModifierLabel.split(' · ')[0]}`
                        : `DAILY DISPATCH · ${todayKey}`}
                    </Text>
                    <View testID="daily-dispatch-pips" style={styles.dispatchPipRow}>
                      {sortedSummaryPairs.map((pair) => {
                        const locked = Boolean(puzzle.lockedPaths[pair.pairId]);
                        const claimed = Boolean(puzzle.claimedByRival[pair.pairId]);
                        return (
                          <View
                            key={`pip-${pair.pairId}`}
                            style={[
                              styles.dispatchPip,
                              {
                                borderColor: claimed ? '#FF4D6D' : locked ? pair.color : 'rgba(148,163,184,0.35)',
                                backgroundColor: claimed ? 'rgba(255,77,109,0.28)' : locked ? `${pair.color}36` : 'rgba(22,24,40,0.8)',
                              },
                            ]}
                          >
                            <Text style={[styles.dispatchPipText, { color: claimed ? '#FF6B85' : locked ? pair.color : COLORS.textMuted }]}>
                              {pair.glyph}
                            </Text>
                          </View>
                        );
                      })}
                      <Text style={styles.dispatchToolsText}>
                        {`${toolsUsedCount}/${parTools}`}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    testID="copy-daily-dispatch-btn"
                    onPress={handleCopyDailyDispatch}
                    style={({ pressed }) => [
                      styles.copyDispatchBtn,
                      dispatchCopied && styles.copyDispatchBtnDone,
                      pressed && { opacity: 0.82 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Copy Daily Dispatch"
                  >
                    <MaterialCommunityIcons
                      name={dispatchCopied ? 'check' : 'content-copy'}
                      size={13}
                      color={dispatchCopied ? '#06221A' : COLORS.amberLight}
                    />
                    <Text style={[styles.copyDispatchText, dispatchCopied && styles.copyDispatchTextDone]}>
                      {dispatchCopied ? 'COPIED' : 'COPY'}
                    </Text>
                  </Pressable>
                </View>
                {showDailyBonusCard ? (
                  <View testID="daily-drift-bonus-card" style={styles.dispatchBonusInlineRow}>
                    <MaterialCommunityIcons name="calendar-star" size={12} color={COLORS.amberLight} />
                    <Text style={styles.dispatchBonusInlineText} numberOfLines={1}>
                      {dailyBonusAlreadyBankedRef.current
                        ? '✦ DAILY BONUS BANKED (1/1 TODAY)'
                        : `${resolvedDailyBankedLabel} BANKED FOR NEXT CASE`}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : showDailyBonusCard ? (
              <View testID="daily-drift-bonus-card" style={styles.dailyBonusPill}>
                <MaterialCommunityIcons name="calendar-star" size={14} color={COLORS.amberLight} />
                <Text style={styles.dailyBonusText}>
                  {dailyBonusAlreadyBankedRef.current
                    ? '✦ DAILY BONUS BANKED (1/1 TODAY)'
                    : `DAILY DRIFT BONUS · ${resolvedDailyBankedLabel} BANKED FOR NEXT CASE`}
                </Text>
              </View>
            ) : null}

            {puzzle.status === 'mastery' ? (
              <View
                testID="mastery-medal-pill"
                style={[
                  styles.dailyBonusPill,
                  isGoldMastery && styles.flawlessMedalPill,
                ]}
              >
                <MaterialCommunityIcons
                  name={isGoldMastery ? 'crown-outline' : 'map-check-outline'}
                  size={14}
                  color={isGoldMastery ? COLORS.amberLight : COLORS.underCyan}
                />
                <Text
                  style={[
                    styles.dailyBonusText,
                    { color: isGoldMastery ? COLORS.amberLight : COLORS.underCyan },
                  ]}
                >
                  {masteryMedalLabel}
                </Text>
              </View>
            ) : null}

            {puzzle.status === 'mastery' && !isGoldMastery ? (
              <View testID="gold-breakdown-strip" style={styles.goldBreakdownPill}>
                <Text style={styles.goldBreakdownText}>
                  {[
                    `${undosUsedCount === 0 ? '✓' : '✗'} ${undosUsedCount} ${undosUsedCount === 1 ? 'Undo' : 'Undos'}`,
                    `${!everClaimed ? '✓ 0 Landmark Claims' : '✗ 1 Landmark Claim'}`,
                  ].join('  ·  ')}
                </Text>
              </View>
            ) : null}

            {isUnderParBonus ? (
              <View testID="under-par-bonus-pill" style={styles.puristBonusPill}>
                <MaterialCommunityIcons name="speedometer" size={14} color={COLORS.underCyan} />
                <Text style={[styles.dailyBonusText, { color: COLORS.underCyan }]}>
                  {`✦ UNDER PAR · ${toolsUsedCount}/${parTools} ${parTools === 1 ? 'TOOL' : 'TOOLS'}`}
                </Text>
              </View>
            ) : null}

            {isPuristBonus ? (
              <View testID="purist-bonus-pill" style={styles.puristBonusPill}>
                <MaterialCommunityIcons name="star-four-points-outline" size={14} color={COLORS.underCyan} />
                <Text style={[styles.dailyBonusText, { color: COLORS.underCyan }]}>
                  NO-TOOL PURIST · 0 CLUE TOOLS USED
                </Text>
              </View>
            ) : null}

            <View style={styles.truthListWrap}>
              <ScrollView
                testID="summary-truth-scroll"
                style={[styles.truthListScroll, { maxHeight: summaryScrollMaxH }]}
                contentContainerStyle={styles.truthListContent}
                showsVerticalScrollIndicator
                persistentScrollbar
                scrollEventThrottle={16}
                onLayout={(e) => {
                  const h = e?.nativeEvent?.layout?.height || 0;
                  setTruthListScroll((prev) => (Math.abs(prev.viewportH - h) < 1 ? prev : { ...prev, viewportH: h }));
                }}
                onContentSizeChange={(_w, contentH) => {
                  setTruthListScroll((prev) => (Math.abs(prev.contentH - contentH) < 1 ? prev : { ...prev, contentH }));
                }}
                onScroll={(e) => {
                  const ne = e?.nativeEvent;
                  if (!ne) return;
                  const y = ne.contentOffset?.y || 0;
                  const vh = ne.layoutMeasurement?.height;
                  const ch = ne.contentSize?.height;
                  setTruthListScroll((prev) => ({
                    viewportH: vh != null && vh > 0 ? vh : prev.viewportH,
                    contentH: ch != null && ch > 0 ? ch : prev.contentH,
                    scrollY: y,
                  }));
                }}
              >
                {sortedSummaryPairs.map((pair) => {
                  const locked = Boolean(puzzle.lockedPaths[pair.pairId]);
                  const claimed = Boolean(puzzle.claimedByRival[pair.pairId]);
                  const boundTruth = pair.revelation || revealedByPairId.get(pair.pairId)?.revelation || '';
                  return (
                    <View
                      key={pair.pairId}
                      testID={`summary-truth-pair-${pair.glyph}`}
                      style={[
                        styles.summaryTruthRow,
                        claimed && styles.summaryTruthRowScarred,
                      ]}
                    >
                      <View style={styles.summaryTruthMetaRow}>
                        <View style={styles.summaryPairLabelWrap}>
                          <View style={[styles.kdot, { backgroundColor: claimed ? '#FF4D6D' : pair.color }]} />
                          <Text style={[styles.summaryPairGlyph, { color: claimed ? '#FF6B85' : pair.color }]}>
                            PAIR {pair.glyph}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.summaryStatusPill,
                            claimed ? styles.summaryStatusPillScarred : styles.summaryStatusPillMapped,
                          ]}
                        >
                          <Text style={[styles.summaryTruthTag, { color: claimed ? '#FF6B85' : COLORS.underCyan }]}>
                            {locked ? 'MAPPED' : claimed ? 'RIVAL CLAIMED' : 'OPEN'}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.summaryTruthPair, { color: claimed ? '#FFB3C1' : '#F3EEFF' }]} numberOfLines={2}>
                        {pair.aLabel} ↔ {pair.bLabel}
                      </Text>
                      <Text style={styles.summaryTruthBody}>
                        {claimed
                          ? asPuzzle
                            ? `Accepting this board lets ${rivalDisplayName} gain ground in Marden. Retry cleanly to reclaim it.`
                            : 'Crimson Drift claimed this landmark before your circuit closed.'
                          : boundTruth}
                      </Text>
                    </View>
                  );
                })}
              </ScrollView>

              {showSummaryScrollHint ? (
                <LinearGradient
                  colors={['rgba(19,17,34,0)', 'rgba(19,17,34,0.92)']}
                  style={styles.truthListFade}
                  pointerEvents="none"
                />
              ) : null}
            </View>

            {showSummaryScrollHint ? (
              <View style={styles.scrollHintPill}>
                <Text testID="summary-scroll-hint" style={styles.scrollHintText}>
                  ↓ Scroll for all truths
                </Text>
              </View>
            ) : null}

            {genError ? <Text style={styles.genError}>{genError}</Text> : null}

            <View style={styles.summaryBtnStack}>
              {asPuzzle ? (
                <>
                  <Text testID="summary-story-bridge" style={styles.summaryBridgeLine}>
                    Ray folded the wet map into his coat and stepped back into the rain.
                  </Text>
                  <Pressable
                    onPress={() => handleContinueStory()}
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
                    accessibilityLabel={
                      puzzle.status === 'mastery'
                        ? 'Replay Grid'
                        : isMajorityLost
                          ? 'Retry District'
                          : 'Retry for Clean Mastery'
                    }
                  >
                    <Text style={styles.modalGhostBtnText}>
                      {puzzle.status === 'mastery'
                        ? 'Replay Grid'
                        : isMajorityLost
                          ? 'Retry District'
                          : 'Retry for Clean Mastery'}
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="summary-return-desk-btn"
                    onPress={() => {
                      triggerSelection();
                      handleContinueStory({ returnToDesk: true });
                    }}
                    disabled={continuing}
                    style={styles.summaryDeskLink}
                    accessibilityRole="button"
                    accessibilityLabel="Return to Desk"
                  >
                    <Text style={styles.summaryDeskLinkText}>Return to Desk</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  {rivalCount > 0 ? (
                    <Pressable
                      onPress={executeRetryBoard}
                      style={styles.modalPrimaryBtn}
                      accessibilityRole="button"
                      accessibilityLabel={isMajorityLost ? 'Retry District' : 'Retry for Clean Mastery'}
                    >
                      <Text style={styles.modalPrimaryBtnText}>
                        {isMajorityLost ? 'Retry District' : 'Retry for Clean Mastery'}
                      </Text>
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
          </Animated.View>
        </View>
      </Modal>

      {/* Centered Dimmed Confirmation Dialog for UNDO / RETRY / SKIP (0px grid shift, always dead-center!) */}
      {retryConfirmVisible || undoConfirmVisible || (skipConfirmVisible && puzzle.status === 'playing') ? (
        <View style={styles.confirmDialogBackdrop} pointerEvents="auto">
          {undoConfirmVisible ? (
            <View testID="undo-gold-confirm" style={styles.confirmDialogCard}>
              <Text style={styles.confirmDialogKicker}>GOLD MASTERY WARNING</Text>
              <Text style={styles.confirmDialogBody}>
                Undo forfeits ★ Gold Mastery for this board. Undo anyway?
              </Text>
              <View style={styles.confirmDialogActions}>
                <Pressable
                  onPress={() => {
                    triggerSelection();
                    setUndoConfirmVisible(false);
                  }}
                  style={styles.retryCancelBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Keep Gold"
                >
                  <Text style={styles.retryCancelText}>Keep Gold</Text>
                </Pressable>
                <Pressable
                  onPress={executeUndoMove}
                  style={styles.retryExecuteBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Confirm undo move"
                >
                  <Text style={styles.retryExecuteText}>Undo</Text>
                </Pressable>
              </View>
            </View>
          ) : retryConfirmVisible ? (
            <View testID="retry-confirm-bar" style={styles.confirmDialogCard}>
              <Text style={styles.confirmDialogKicker}>RESET BOARD</Text>
              <Text style={styles.confirmDialogBody}>Reset this board?</Text>
              <View style={styles.confirmDialogActions}>
                <Pressable
                  onPress={() => {
                    triggerSelection();
                    setRetryConfirmVisible(false);
                  }}
                  style={styles.retryCancelBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel board reset"
                >
                  <Text style={styles.retryCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={executeRetryBoard}
                  style={styles.retryExecuteBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Reset Board"
                >
                  <Text style={styles.retryExecuteText}>Reset Board</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View testID="skip-confirm-bar" style={styles.confirmDialogCard}>
              <Text style={styles.confirmDialogKicker}>SKIP REMAINING PAIRS</Text>
              <Text style={styles.confirmDialogBody}>
                Skip remaining pairs? Unlinked pairs won't surface truths or Gold Mastery.
              </Text>
              <View style={styles.confirmDialogActions}>
                <Pressable
                  onPress={() => {
                    triggerSelection();
                    setSkipConfirmVisible(false);
                  }}
                  style={styles.retryCancelBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel skip remaining"
                >
                  <Text style={styles.retryCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  testID="confirm-skip-remaining-btn"
                  onPress={() => {
                    setSkipConfirmVisible(false);
                    handleContinueStory();
                  }}
                  style={styles.retryExecuteBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Confirm skip remaining"
                >
                  <Text style={styles.retryExecuteText}>Skip Now</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      ) : null}

      <DescentHold
        active={continuing}
        reducedMotion={reducedMotion}
        onReturnToDesk={handleReturnToDeskFromHold}
      />
      <FieldNoteCard
        note={fieldNote}
        visible={Boolean(fieldNote)}
        onDismiss={() => setFieldNote(null)}
        reducedMotion={reducedMotion}
      />
      </Animated.View>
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
  entranceWrap: {
    flex: 1,
  },
  hitPadPillBtn: {
    minHeight: 40,
    justifyContent: 'center',
    marginVertical: -8,
  },
  goldTooltipCloseBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -8,
    marginVertical: -6,
  },
  fastSealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#34D399',
    borderWidth: 1,
    borderColor: '#6EE7B7',
  },
  fastSealBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11.5,
    letterSpacing: 0.9,
    color: '#06221A',
  },
  primerGoldPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.58)',
    backgroundColor: 'rgba(212,168,87,0.16)',
  },
  primerGoldText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.75,
    color: COLORS.amberLight,
  },
  primerMedalBlock: {
    gap: 5,
  },
  primerMedalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  primerMedalPillGold: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.58)',
    backgroundColor: 'rgba(212,168,87,0.16)',
  },
  primerMedalPillCyan: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(103,232,249,0.52)',
    backgroundColor: 'rgba(103,232,249,0.12)',
  },
  primerCyanText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.75,
    color: COLORS.underCyan,
  },
  primerMedalPillViolet: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.52)',
    backgroundColor: 'rgba(167,139,250,0.14)',
  },
  primerVioletText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.75,
    color: '#D8B4FE',
  },
  primerClaimDefText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 11.5,
    lineHeight: 15,
    color: COLORS.textSecondary,
  },
  header: {
    position: 'relative',
    zIndex: 25,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212,168,87,0.28)',
    gap: 4,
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
    fontSize: 18,
    lineHeight: 21,
    color: '#F3EEFF',
    textShadowColor: COLORS.underGlow,
    textShadowRadius: 16,
    textShadowOffset: { width: 0, height: 0 },
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  modeLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 6,
    flexShrink: 1,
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
  parTrackerPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  parTrackerGold: {
    borderColor: 'rgba(241,197,114,0.55)',
    backgroundColor: 'rgba(212,168,87,0.16)',
  },
  parTrackerCyan: {
    borderColor: 'rgba(103,232,249,0.48)',
    backgroundColor: 'rgba(103,232,249,0.12)',
  },
  parTrackerSlate: {
    borderColor: 'rgba(148,163,184,0.3)',
    backgroundColor: 'rgba(24,26,42,0.85)',
  },
  parTrackerText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.9,
  },
  parTrackerTextGold: {
    color: COLORS.amberLight,
  },
  parTrackerTextCyan: {
    color: COLORS.underCyan,
  },
  parTrackerTextSlate: {
    color: COLORS.textMuted,
  },
  goldTooltipBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.45)',
    backgroundColor: 'rgba(28,22,14,0.92)',
  },
  goldTooltipTextWrap: {
    flex: 1,
    gap: 2,
  },
  goldTooltipText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 11,
    lineHeight: 14.5,
    color: '#F5E7C8',
  },
  goldTooltipSubText: {
    fontFamily: FONTS.primary,
    fontSize: 10.5,
    lineHeight: 14,
    color: COLORS.underCyan,
  },
  storyPerkWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  storyPerkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.48)',
    backgroundColor: 'rgba(212,168,87,0.14)',
  },
  expandPerksChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(103,232,249,0.42)',
    backgroundColor: 'rgba(103,232,249,0.12)',
  },
  expandPerksText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    letterSpacing: 0.7,
    color: COLORS.underCyan,
  },
  goldBreakdownPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.34)',
    backgroundColor: 'rgba(22,24,40,0.88)',
    alignItems: 'center',
  },
  goldBreakdownText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 0.6,
    color: COLORS.textSecondary,
  },
  storyPerkChipUsed: {
    borderColor: 'rgba(148,163,184,0.28)',
    backgroundColor: 'rgba(22,24,38,0.78)',
    opacity: 0.78,
  },
  storyEdgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    letterSpacing: 0.65,
    color: COLORS.amberLight,
  },
  storyEdgeTextUsed: {
    color: COLORS.textMuted,
  },
  dailySubHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dailyModifierRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.45)',
    backgroundColor: 'rgba(212,168,87,0.12)',
  },
  dailyModifierText: {
    flex: 1,
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    letterSpacing: 0.6,
    color: COLORS.amberLight,
  },
  diffToggleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.34)',
    backgroundColor: 'rgba(12,14,26,0.9)',
    padding: 2,
    gap: 2,
  },
  diffPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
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
  hardMasteryPill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: 'rgba(212,168,87,0.24)',
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.55)',
  },
  hardMasteryText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    color: COLORS.amberLight,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  helpIconBtn: {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.36)',
    backgroundColor: 'rgba(167,139,250,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpIconText: {
    fontFamily: FONTS.monoBold,
    fontSize: 15,
    color: '#E9DDFF',
  },
  iconPillBtn: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 4,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.2)',
    backgroundColor: 'rgba(16,18,32,0.86)',
  },
  iconPillBtnDisabled: {
    opacity: 0.38,
    borderColor: 'rgba(148,163,184,0.16)',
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
    fontSize: 8.5,
    letterSpacing: 0.6,
    color: COLORS.textSecondary,
  },
  retryConfirmBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1.2,
    borderColor: 'rgba(241,197,114,0.68)',
    backgroundColor: 'rgba(22,16,12,0.97)',
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 16,
  },
  headerConfirmOverlay: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 4,
    zIndex: 40,
  },
  skipConfirmOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 36,
    zIndex: 40,
  },
  retryConfirmText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 0.6,
    color: COLORS.amberLight,
    flexShrink: 1,
  },
  undoConfirmText: {
    flex: 1,
    fontFamily: FONTS.primary,
    fontSize: 11.5,
    lineHeight: 15,
    color: '#F5E7C8',
    flexShrink: 1,
  },
  retryConfirmActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  retryCancelBtn: {
    minWidth: 68,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.28)',
    backgroundColor: 'rgba(16,18,32,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryCancelText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    color: COLORS.textSecondary,
  },
  retryExecuteBtn: {
    minWidth: 96,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: BRASS_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryExecuteText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    color: BRASS_INK,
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
    paddingTop: 30,
    paddingBottom: 2,
    position: 'relative',
  },
  finishBanner: {
    position: 'absolute',
    top: 2,
    zIndex: 20,
    paddingHorizontal: 14,
    paddingVertical: 5,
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
  chargeBadgeCooldown: {
    flexDirection: 'row',
    gap: 2,
    paddingHorizontal: 5,
    maxWidth: 44,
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
  feedStripFixed: {
    height: 104,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  feedStripTruth: {
    height: 104,
    justifyContent: 'center',
    overflow: 'hidden',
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
    fontSize: 12.2,
    lineHeight: 16.5,
    color: COLORS.textSecondary,
  },
  feedTruthBody: {
    fontFamily: FONTS.primary,
    fontSize: 11.8,
    lineHeight: 15.5,
    color: COLORS.textSecondary,
  },
  rescueWindowCard: {
    borderColor: 'rgba(167,139,250,0.68)',
    backgroundColor: 'rgba(28,18,48,0.92)',
  },
  previewWarningCard: {
    borderColor: 'rgba(245,158,11,0.72)',
    backgroundColor: 'rgba(42,24,10,0.92)',
  },
  feedActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  finishScarredBtn: {
    flex: 1,
    minWidth: 120,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.34)',
    backgroundColor: 'rgba(18,16,32,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  finishScarredBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 0.9,
    color: COLORS.textPrimary,
  },
  deadlockActionBtn: {
    flex: 1,
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,107,133,0.62)',
    backgroundColor: 'rgba(255,77,109,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deadlockActionText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 0.9,
    color: '#FFE4E8',
  },
  kdot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  bottomActions: {
    position: 'relative',
    zIndex: 25,
    gap: 4,
    alignItems: 'center',
  },
  summaryPillBtn: {
    width: '100%',
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: BRASS_BG,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: BRASS_BG,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  summaryPillText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 14,
    color: BRASS_INK,
    letterSpacing: 0.5,
  },
  backLink: {
    minHeight: 44,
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
  footerLinksHidden: {
    opacity: 0,
  },
  earlyContinueLink: {
    minHeight: 44,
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
    borderColor: 'rgba(212,168,87,0.42)',
    backgroundColor: '#131124',
    padding: 20,
    gap: 14,
    overflow: 'hidden',
    shadowColor: BRASS_BG,
    shadowOpacity: 0.22,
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
    backgroundColor: 'rgba(212,168,87,0.75)',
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
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 384,
    maxHeight: '90%',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(212,168,87,0.52)',
    backgroundColor: '#131122',
    padding: 18,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  legendCard: {
    width: '100%',
    maxWidth: 388,
    maxHeight: '92%',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(212,168,87,0.52)',
    backgroundColor: '#131122',
    padding: 16,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  legendTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 18,
    lineHeight: 22,
    color: '#F6F2FF',
    marginTop: 1,
  },
  legendTabBar: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.34)',
    backgroundColor: 'rgba(12,14,26,0.9)',
    padding: 3,
    gap: 4,
  },
  legendTabBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  legendTabBtnActive: {
    backgroundColor: 'rgba(212,168,87,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.55)',
  },
  legendTabText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1,
    color: COLORS.textMuted,
  },
  legendTabTextActive: {
    color: COLORS.amberLight,
  },
  legendScroll: {
    maxHeight: 620,
  },
  legendScrollContent: {
    gap: 10,
    paddingBottom: 14,
  },
  legendSectionLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.6,
    color: COLORS.textMuted,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  legendIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  legendStepGlyph: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    color: '#FFE4E8',
  },
  legendRowText: {
    flex: 1,
    gap: 2,
  },
  legendItemTitle: {
    fontFamily: FONTS.monoBold,
    fontSize: 11.5,
    lineHeight: 15,
    color: '#F5F0FF',
  },
  legendItemDesc: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  legendToolStack: {
    gap: 9,
  },
  legendToolCardWide: {
    borderRadius: 11,
    borderWidth: 1,
    backgroundColor: 'rgba(18,20,34,0.9)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  legendToolHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendToolName: {
    fontFamily: FONTS.monoBold,
    fontSize: 11.5,
    letterSpacing: 0.9,
  },
  legendToolDesc: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  modalKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 2.1,
    color: COLORS.amberLight,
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
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.26)',
    alignItems: 'center',
    justifyContent: 'center',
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
  dailyDispatchCard: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.46)',
    backgroundColor: 'rgba(18,16,32,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 5,
  },
  dispatchCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dispatchCompactLeft: {
    flex: 1,
    gap: 4,
  },
  dispatchKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 1.1,
    color: COLORS.amberLight,
  },
  dispatchPipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
  },
  dispatchPip: {
    width: 19,
    height: 19,
    borderRadius: 4,
    borderWidth: 1.1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dispatchPipText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
  },
  dispatchToolsText: {
    marginLeft: 4,
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.8,
    color: COLORS.underCyan,
  },
  copyDispatchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(241,197,114,0.52)',
    backgroundColor: 'rgba(212,168,87,0.14)',
    paddingHorizontal: 10,
  },
  copyDispatchBtnDone: {
    backgroundColor: '#34D399',
    borderColor: '#6EE7B7',
  },
  copyDispatchText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    color: COLORS.amberLight,
  },
  copyDispatchTextDone: {
    color: '#06221A',
  },
  dispatchBonusInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(241,197,114,0.18)',
  },
  dispatchBonusInlineText: {
    flex: 1,
    fontFamily: FONTS.monoBold,
    fontSize: 9.2,
    letterSpacing: 0.85,
    color: COLORS.amberLight,
  },
  flawlessMedalPill: {
    borderColor: 'rgba(241,197,114,0.72)',
    backgroundColor: 'rgba(212,168,87,0.2)',
  },
  puristBonusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(103,232,249,0.52)',
    backgroundColor: 'rgba(103,232,249,0.14)',
  },
  primerEdgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.48)',
    backgroundColor: 'rgba(212,168,87,0.13)',
  },
  primerEdgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    color: COLORS.amberLight,
    flexShrink: 1,
  },
  dailyBonusText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 0.9,
    color: COLORS.amberLight,
    flexShrink: 1,
  },
  truthListWrap: {
    position: 'relative',
    flexShrink: 1,
  },
  truthListScroll: {
    maxHeight: 340,
  },
  truthListContent: {
    paddingBottom: 24,
  },
  truthListFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 28,
  },
  scrollHintPill: {
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.34)',
    backgroundColor: 'rgba(212,168,87,0.09)',
    marginTop: -2,
  },
  scrollHintText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    color: COLORS.amberLight,
    textAlign: 'center',
  },
  summaryTruthRow: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.28)',
    backgroundColor: 'rgba(20,18,36,0.78)',
    padding: 12,
    marginBottom: 12,
    gap: 6,
  },
  summaryTruthRowScarred: {
    borderColor: 'rgba(255,77,109,0.38)',
    backgroundColor: 'rgba(42,14,24,0.55)',
  },
  summaryTruthMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryPairLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryPairGlyph: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1,
  },
  summaryStatusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  summaryStatusPillMapped: {
    borderColor: 'rgba(103,232,249,0.36)',
    backgroundColor: 'rgba(103,232,249,0.1)',
  },
  summaryStatusPillScarred: {
    borderColor: 'rgba(255,77,109,0.45)',
    backgroundColor: 'rgba(255,77,109,0.16)',
  },
  summaryTruthPair: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    lineHeight: 16,
  },
  summaryTruthTag: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.9,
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
    backgroundColor: BRASS_BG,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    shadowColor: BRASS_BG,
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  modalPrimaryBtnText: {
    fontFamily: FONTS.primaryBold,
    fontSize: 14.5,
    color: BRASS_INK,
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
  summaryBridgeLine: {
    fontFamily: FONTS.secondaryItalic || FONTS.primary,
    fontSize: 13,
    lineHeight: 18,
    color: '#D6CCE8',
    textAlign: 'center',
    marginBottom: 2,
  },
  summaryDeskLink: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  summaryDeskLinkText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1,
    color: COLORS.textMuted,
  },
  confirmDialogBackdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 85,
    backgroundColor: 'rgba(6,5,14,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  confirmDialogCard: {
    width: '100%',
    maxWidth: 344,
    borderRadius: 16,
    borderWidth: 1.4,
    borderColor: 'rgba(241,197,114,0.68)',
    backgroundColor: '#131122',
    padding: 18,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.72,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 24,
  },
  confirmDialogKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.5,
    color: COLORS.amberLight,
  },
  confirmDialogBody: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    lineHeight: 20,
    color: '#F5F0FF',
  },
  confirmDialogActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 2,
  },
  holdOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 90,
    backgroundColor: 'rgba(6,5,14,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  holdCard: {
    width: '100%',
    maxWidth: 332,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.4)',
    backgroundColor: '#131122',
    padding: 24,
    alignItems: 'center',
    gap: 12,
    overflow: 'hidden',
    shadowColor: BRASS_BG,
    shadowOpacity: 0.22,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  holdTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: BRASS_BG,
  },
  holdIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(212,168,87,0.45)',
    backgroundColor: 'rgba(212,168,87,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.2,
    color: COLORS.amberLight,
  },
  holdLine: {
    fontFamily: FONTS.secondaryItalic || FONTS.primary,
    fontSize: 15.5,
    lineHeight: 22,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  holdStepDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  holdDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(245,230,205,0.22)',
  },
  holdDotActive: {
    width: 18,
    backgroundColor: BRASS_BG,
  },
  holdDeskBtn: {
    marginTop: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245,230,205,0.26)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdDeskBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 0.6,
    color: COLORS.textSecondary,
  },
});
