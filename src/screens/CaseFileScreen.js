import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { NavigationContext } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

import SecondaryButton from "../components/SecondaryButton";
import PrimaryButton from "../components/PrimaryButton";
import NarrativePager from "../components/NarrativePager";
import BranchingNarrativeReader, { ObservationToast } from "../components/BranchingNarrativeReader";
import ComicPanelCard from "../components/ComicPanelCard";
import { COMIC_SCREENS } from "../assets/comicAssets";
import DecisionPanel from "../components/case-file/DecisionPanel";
import { useGame } from "../context/GameContext";
import { FIELD_NOTES } from "../data/fieldNotes";
import FieldNoteCard from "../components/FieldNoteCard";
import * as AchievementToastModule from "../components/AchievementToast";

import { FONTS, FONT_SIZES } from "../constants/typography";
import { COLORS } from "../constants/colors";
import { SPACING, RADIUS } from "../constants/layout";
import useResponsiveLayout from "../hooks/useResponsiveLayout";
import { createCasePalette } from "../theme/casePalette";
import { getStoryEntry, ROOT_PATH_KEY, buildRealizedNarrative, fragmentsOnRealizedPath, getStoryEntryAsync, parseCaseNumber, computeBranchPathKey } from "../data/storyContent";
import { confirmedNodes, pendingProbeBonus } from "../data/underMap";
import { computeCaseToolDetails, getFragmentToolGrant, STORY_TOOL_CLUE_CAP, TOOL_IDS, TOOL_META } from "../utils/underMapGrid";
import { getPuzzleActionLabel, getPuzzleMode, PUZZLE_MODE } from "../utils/puzzleMode";
import { resolveStoryDecision, decisionOptionsFrom, decisionIntroFrom } from "../utils/storyDecision";
import { CHAPTER_UNLOCK_DELAY_MS, EARLY_CHAPTER_UNLOCK_DELAY_MS, LONG_GATE_CHAPTER } from "../utils/storyAdvance";
import {
  formatCountdown,
  parseDailyIntro,
  splitSummaryLines,
} from "../utils/caseFileHelpers";
import { hasFullUnlock } from "../utils/gameLogic";
import { triggerSelection, triggerSuccess } from "../utils/haptics";
import { paginateNarrativeSegments, calculatePaginationParams } from "../utils/textPagination";
import { isLayer1Partial, secondChoiceResponsesNeeded } from "../services/storyGeneration/lazyBranching";

const FONT_TWEAK_FACTOR = 0.95;
const shrinkFont = (value) => Math.max(10.5, Math.floor(value * FONT_TWEAK_FACTOR));

const TITLE_MINOR_WORDS = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with"]);
function formatClueTitle(rawTitle) {
  const str = String(rawTitle || "").trim();
  if (!str) return "";
  if (str === str.toLowerCase()) {
    return str
      .split(/\s+/)
      .map((word, idx) => (idx > 0 && TITLE_MINOR_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
      .join(" ");
  }
  return str;
}

const FIRST_CHOICE_DRAFT_KEY = "dead_letters_first_choice_drafts_v1";
const FIRST_CHOICE_MEMORY_DRAFTS = {};
const CASE_PERKS_KEY = "dead_letters_case_perks_v1";

function getGlobalCasePerksStore() {
  if (!globalThis.__DEAD_LETTERS_CASE_PERKS__ || typeof globalThis.__DEAD_LETTERS_CASE_PERKS__ !== "object") {
    globalThis.__DEAD_LETTERS_CASE_PERKS__ = {};
  }
  return globalThis.__DEAD_LETTERS_CASE_PERKS__;
}

function makeDraftKey(campaignStartedAt, cn) {
  if (!cn) return null;
  return `${campaignStartedAt || "default"}:${String(cn).toUpperCase()}`;
}

function readCasePerkSync(campaignStartedAt, cn) {
  const upperCn = cn ? String(cn).toUpperCase() : null;
  if (!upperCn) return null;
  const scopedKey = makeDraftKey(campaignStartedAt, upperCn);
  const mem = getGlobalCasePerksStore();
  if (scopedKey && mem[scopedKey]) return mem[scopedKey];
  if (!campaignStartedAt && mem[upperCn]) return mem[upperCn];
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(CASE_PERKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const found = (scopedKey && parsed?.[scopedKey]) || (!campaignStartedAt && parsed?.[upperCn]) || null;
        if (found && typeof found === "object") {
          if (scopedKey) mem[scopedKey] = found;
          mem[upperCn] = found;
          return found;
        }
      }
    }
  } catch (_e) { /* ignore storage errors */ }
  return null;
}

function writeCasePerk(campaignStartedAt, cn, patch) {
  const upperCn = cn ? String(cn).toUpperCase() : null;
  if (!upperCn || !patch || typeof patch !== "object") return null;
  const scopedKey = makeDraftKey(campaignStartedAt, upperCn);
  const prev = readCasePerkSync(campaignStartedAt, upperCn) || {};
  const merged = { ...prev, ...patch };
  const mem = getGlobalCasePerksStore();
  if (scopedKey) mem[scopedKey] = merged;
  mem[upperCn] = merged;

  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(CASE_PERKS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      if (scopedKey) parsed[scopedKey] = merged;
      parsed[upperCn] = merged;
      window.localStorage.setItem(CASE_PERKS_KEY, JSON.stringify(parsed));
    }
  } catch (_e) { /* ignore web storage errors */ }
  try {
    AsyncStorage?.getItem?.(CASE_PERKS_KEY)
      ?.then((raw) => {
        const parsed = raw ? JSON.parse(raw) : {};
        if (scopedKey) parsed[scopedKey] = merged;
        parsed[upperCn] = merged;
        return AsyncStorage?.setItem?.(CASE_PERKS_KEY, JSON.stringify(parsed));
      })
      ?.catch(() => {});
  } catch (_e) { /* ignore native storage errors */ }
  return merged;
}

function stableHashInt(str) {
  const s = String(str || "");
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const LEADING_DET_OR_POSS_RE = /^(?:(?:the|a|an|another|this|that|these|those|his|her|its|their|my|our|some|no|every|each|one|two|three|thirteen|first|second|third)\b|[A-Za-z]+['’]s\b)/i;
const PROPER_NOIR_NAMES = new Set([
  "Marden", "Ray", "Coyle", "Benny", "Tully", "Tully's", "Sal", "Petrosian",
  "Margot", "Perrin", "Fulton", "Exchange", "November", "Civic", "Archive",
  "Callow", "Street", "Nineteen",
]);
const PERSON_LABEL_RE = /^(?:benny|tully|sal\s+petrosian|margot\s+perrin|ray\s+coyle)\b/i;

function withNaturalArticle(raw) {
  const cleaned = String(raw || "").trim();
  if (!cleaned) return "the physical evidence";
  const cased = cleaned
    .split(/\s+/)
    .map((w) => (PROPER_NOIR_NAMES.has(w) ? w : w.toLowerCase()))
    .join(" ");
  if (LEADING_DET_OR_POSS_RE.test(cased) || PERSON_LABEL_RE.test(cased)) {
    return cased;
  }
  return `the ${cased}`;
}

function buildFallbackDeduction(caseNumber, sceneFragments, sceneRelations, realizedProse) {
  const frags = Array.isArray(sceneFragments) ? sceneFragments.filter((f) => f?.label) : [];
  const proseLower = String(realizedProse || "").toLowerCase();
  const realizedFrags = proseLower
    ? frags
        .filter((f) => f.phrase && proseLower.includes(String(f.phrase).toLowerCase()))
        .sort(
          (a, b) =>
            proseLower.lastIndexOf(String(b.phrase).toLowerCase()) -
            proseLower.lastIndexOf(String(a.phrase).toLowerCase()),
        )
    : frags;
  // Prefer clues from the final/current realized segment (Scene 3 -> Scene 2) over Scene 1 office clues
  const pool = realizedFrags.length >= 2 ? realizedFrags : frags;
  if (pool.length === 0) return null;

  const kindToTool = { symbol: "bridge", place: "clear", person: "freeze", phenomenon: "purge" };
  const bonusTool = kindToTool[String(pool[0]?.kind || "").toLowerCase()] || "bridge";

  // Detect venue from the latest portion of the realized chapter first, falling back to full prose
  const tailSlice = proseLower.length > 260 ? proseLower.slice(Math.floor(proseLower.length * 0.42)) : proseLower;
  const detectVenue = (text) => (
    /\b(civic archive|municipal archive|archive vault)\b/i.test(text) ? "the Civic Archive"
    : /\bfulton exchange\b/i.test(text) ? "Fulton Exchange"
    : /\bcallow street\b/i.test(text) ? "Callow Street"
    : /\btully'?s\b/i.test(text) ? "Tully's Bar"
    : /\b(office|desk|blotter)\b/i.test(text) ? "Ray's office"
    : null
  );
  const venue = detectVenue(tailSlice) || detectVenue(proseLower) || "this block";

  const clueA = withNaturalArticle(pool[0]?.label);
  const clueB = withNaturalArticle(pool[1]?.label || pool[0]?.label);

  // All 3 hypotheses are balanced, comparable-length noir theories using natural verbs and determiner-safe grammar.
  const rawOptions = [
    {
      id: "evidence_match",
      label: `Both ${clueA} and ${clueB} at ${venue} mark an active seam where Marden's hidden under-streets press against the surface`,
      correct: true,
      reaction: `Sharp call. Ray connects what surfaced at ${venue} and carries a focused tactical edge onto The Under\u2011Map.`,
    },
    {
      id: "broker_leverage",
      label: `An unnamed intermediary staged ${clueA} around ${venue} as a deliberate warning to steer Ray away from an older harbor debt`,
      correct: false,
      reaction: `Plausible street angle, yet an ordinary warning at ${venue} does not explain anomalies that defy light, temperature, or memory.`,
    },
    {
      id: "rival_investigator",
      label: `Someone who worked ${venue} before Ray linked ${clueB} to an unindexed survey to keep Marden's quietest borders off the books`,
      correct: false,
      reaction: `Sharp instinct, yet an old cover-up alone cannot account for fresh physical traces still shifting right in front of Ray.`,
    },
  ];

  // Deterministic order per caseNumber so the right answer isn't always option 1
  const shift = stableHashInt(caseNumber || "001B") % rawOptions.length;
  const options = rawOptions.map((_, i) => rawOptions[(i + shift) % rawOptions.length]);

  return {
    prompt: `Ray weighs what turned up at ${venue} before descending into The Under\u2011Map. Which reading holds up?`,
    bonusTool,
    options,
  };
}

const DAILY_BONUS_CONSUMED_KEY = "undermap_daily_bonus_consumed_date_v1";
const DAILY_COMPLETED_DATES_KEY = "undermap_daily_completed_dates_v1";
const PINNED_CLUES_KEY = "dead_letters_pinned_clues_v1";
const STORY_TRUTHS_KEY = "dead_letters_story_truths_v1";
const CASE_SCROLL_STORAGE_KEY = "dead_letters_case_scroll_v1";

function readCaseScrollYSync(campaignStartedAt, caseNumber) {
  const cn = String(caseNumber || "").replace(/[-\s]/g, "").toUpperCase();
  if (!cn) return 0;
  const key = `${String(campaignStartedAt || "default")}:${cn}`;
  try {
    if (typeof globalThis !== "undefined" && globalThis.__DEAD_LETTERS_CASE_SCROLL__?.[key] > 0) {
      return Number(globalThis.__DEAD_LETTERS_CASE_SCROLL__[key]) || 0;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(CASE_SCROLL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Number(parsed[key]) > 0) return Number(parsed[key]);
      }
    }
  } catch (_e) { /* ignore storage errors */ }
  return 0;
}

function writeCaseScrollY(campaignStartedAt, caseNumber, y) {
  const cn = String(caseNumber || "").replace(/[-\s]/g, "").toUpperCase();
  if (!cn || !Number.isFinite(y) || y < 0) return;
  const rounded = Math.round(y);
  const key = `${String(campaignStartedAt || "default")}:${cn}`;
  try {
    if (typeof globalThis !== "undefined") {
      if (!globalThis.__DEAD_LETTERS_CASE_SCROLL__) globalThis.__DEAD_LETTERS_CASE_SCROLL__ = {};
      globalThis.__DEAD_LETTERS_CASE_SCROLL__[key] = rounded;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      const prev = JSON.parse(window.localStorage.getItem(CASE_SCROLL_STORAGE_KEY) || "{}");
      prev[key] = rounded;
      window.localStorage.setItem(CASE_SCROLL_STORAGE_KEY, JSON.stringify(prev));
    }
    AsyncStorage?.getItem?.(CASE_SCROLL_STORAGE_KEY)
      ?.then((raw) => {
        const prev = raw ? JSON.parse(raw) : {};
        prev[key] = rounded;
        return AsyncStorage?.setItem?.(CASE_SCROLL_STORAGE_KEY, JSON.stringify(prev));
      })
      ?.catch(() => {});
  } catch (_e) { /* ignore storage errors */ }
}

function getTodayDateKey() {
  try {
    return new Date().toISOString().slice(0, 10);
  } catch (_e) {
    return "";
  }
}

function isDailyBonusConsumedTodaySync() {
  const todayKey = getTodayDateKey();
  if (!todayKey) return false;
  try {
    if (typeof globalThis !== "undefined" && globalThis.__DEAD_LETTERS_DAILY_CONSUMED__ === todayKey) {
      return true;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      const stored = window.localStorage.getItem(DAILY_BONUS_CONSUMED_KEY);
      if (stored === todayKey) return true;
    }
  } catch (_e) { /* ignore storage errors */ }
  return false;
}

function isDailyCompletedTodaySync() {
  const todayKey = getTodayDateKey();
  if (!todayKey) return false;
  try {
    if (
      typeof globalThis !== "undefined"
      && Array.isArray(globalThis.__DEAD_LETTERS_DAILY_DATES__)
      && globalThis.__DEAD_LETTERS_DAILY_DATES__.includes(todayKey)
    ) {
      return true;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(DAILY_COMPLETED_DATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.includes(todayKey)) return true;
      }
    }
  } catch (_e) { /* ignore storage errors */ }
  return false;
}

function readStoryTruthEntriesSync(startedAt) {
  const campaignId = String(startedAt || "default");
  try {
    const mem = typeof globalThis !== "undefined" ? globalThis.__DEAD_LETTERS_STORY_TRUTHS__ : null;
    if (mem && (!startedAt || mem.startedAt === campaignId) && Array.isArray(mem.entries)) {
      return mem.entries;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(STORY_TRUTHS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (!startedAt || parsed.startedAt === campaignId) && Array.isArray(parsed.entries)) {
          if (typeof globalThis !== "undefined") globalThis.__DEAD_LETTERS_STORY_TRUTHS__ = parsed;
          return parsed.entries;
        }
      }
    }
  } catch (_e) { /* ignore storage errors */ }
  return [];
}

function readCampaignPinnedCluesSync(startedAt) {
  const campaignId = String(startedAt || "default");
  try {
    const mem = typeof globalThis !== "undefined" ? globalThis.__DEAD_LETTERS_PINNED_CLUES__ : null;
    if (mem && mem.startedAt === campaignId && Array.isArray(mem.labels)) {
      return mem.labels;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(PINNED_CLUES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.startedAt === campaignId && Array.isArray(parsed.labels)) {
          if (typeof globalThis !== "undefined") globalThis.__DEAD_LETTERS_PINNED_CLUES__ = parsed;
          return parsed.labels;
        }
      }
    }
  } catch (_e) { /* ignore storage errors */ }
  return [];
}

function syncCampaignPinnedClues(startedAt, extraLabels = []) {
  const campaignId = String(startedAt || "default");
  const prev = readCampaignPinnedCluesSync(campaignId);
  const seen = new Set(prev.map((l) => String(l || "").trim().toLowerCase()).filter(Boolean));
  for (const label of extraLabels || []) {
    const norm = String(label || "").trim().toLowerCase();
    if (norm) seen.add(norm);
  }
  const payload = { startedAt: campaignId, labels: Array.from(seen) };
  try {
    if (typeof globalThis !== "undefined") {
      globalThis.__DEAD_LETTERS_PINNED_CLUES__ = payload;
    }
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(PINNED_CLUES_KEY, JSON.stringify(payload));
    }
  } catch (_e) { /* ignore web storage errors */ }
  try {
    AsyncStorage?.setItem?.(PINNED_CLUES_KEY, JSON.stringify(payload))?.catch?.(() => {});
  } catch (_e) { /* ignore native storage errors */ }
  return payload.labels;
}

function recordCampaignPinnedClue(startedAt, label) {
  const norm = String(label || "").trim().toLowerCase();
  if (!norm) return readCampaignPinnedCluesSync(startedAt);
  return syncCampaignPinnedClues(startedAt, [norm]);
}

function readFirstChoiceDraftSync(draftKey) {
  if (!draftKey) return null;
  if (FIRST_CHOICE_MEMORY_DRAFTS[draftKey]) {
    return FIRST_CHOICE_MEMORY_DRAFTS[draftKey];
  }
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(FIRST_CHOICE_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed[draftKey] === "string" && /^1[ABC]$/i.test(parsed[draftKey])) {
          FIRST_CHOICE_MEMORY_DRAFTS[draftKey] = parsed[draftKey].toUpperCase();
          return FIRST_CHOICE_MEMORY_DRAFTS[draftKey];
        }
      }
    }
  } catch (_e) { /* ignore storage errors */ }
  return null;
}

function writeFirstChoiceDraft(draftKey, firstChoiceKey) {
  const norm = String(firstChoiceKey || "").trim().toUpperCase();
  if (!draftKey || !/^1[ABC]$/.test(norm)) return;
  FIRST_CHOICE_MEMORY_DRAFTS[draftKey] = norm;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(FIRST_CHOICE_DRAFT_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      parsed[draftKey] = norm;
      window.localStorage.setItem(FIRST_CHOICE_DRAFT_KEY, JSON.stringify(parsed));
    }
  } catch (_e) { /* ignore web storage errors */ }
  try {
    AsyncStorage?.getItem?.(FIRST_CHOICE_DRAFT_KEY)
      ?.then((raw) => {
        const parsed = raw ? JSON.parse(raw) : {};
        parsed[draftKey] = norm;
        return AsyncStorage?.setItem?.(FIRST_CHOICE_DRAFT_KEY, JSON.stringify(parsed));
      })
      ?.catch(() => {});
  } catch (_e) { /* ignore native storage errors */ }
}

function clearFirstChoiceDraft(draftKey) {
  if (!draftKey) return;
  delete FIRST_CHOICE_MEMORY_DRAFTS[draftKey];
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(FIRST_CHOICE_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        delete parsed[draftKey];
        window.localStorage.setItem(FIRST_CHOICE_DRAFT_KEY, JSON.stringify(parsed));
      }
    }
  } catch (_e) { /* ignore */ }
  try {
    AsyncStorage?.getItem?.(FIRST_CHOICE_DRAFT_KEY)
      ?.then((raw) => {
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        delete parsed[draftKey];
        return AsyncStorage?.setItem?.(FIRST_CHOICE_DRAFT_KEY, JSON.stringify(parsed));
      })
      ?.catch(() => {});
  } catch (_e) { /* ignore */ }
}

const PRE_MAP_TOOL_TIPS = {
  bridge: 'BRIDGE · Lets one clue path cross over another on The Under\u2011Map.',
  clear: 'CLEAR · Shatters one stone barricade tile to open a shortcut.',
  freeze: 'FREEZE · Halts Crimson Drift for 1 lock (1-lock cooldown).',
  purge: 'PURGE · Cleanses Crimson Drift or rescues a claimed landmark.',
};

const TOOL_CATEGORY_SHORT = {
  bridge: 'SYMBOL',
  clear: 'PLACE',
  freeze: 'PERSON',
  purge: 'PHENOM.',
};

const TOOL_CATEGORY_MAP_KEY = 'Symbol → Bridge · Place → Clear · Person → Freeze · Phenomenon → Purge';

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 24, bottom: 16, left: 0, right: 0 };
  }
}

export default function CaseFileScreen({
  activeCase,
  nextUnlockAt,
  storyCampaign,
  solvedCaseIds = [],
  onSelectDecision,
  onSelectDecisionBeforePuzzle, // NARRATIVE-FIRST: Pre-puzzle decision for C subchapters
  onSaveBranchingChoice, // TRUE INFINITE BRANCHING: Save player's path through interactive narrative
  onEnsureSecondChoiceResponses, // LAZY BRANCHING: fill second-choice responses on demand
  onProceedToPuzzle, // NARRATIVE-FIRST FLOW: Navigate to puzzle after narrative complete
  onIngestFragments, // UNDER-MAP: ingest scene fragments/relations into the board
  onResolveBelief, // UNDER-MAP: bear out a sealed belief when the scene resolves it (Clarity)
  onNameFoil, // UNDER-MAP: pin The Other Reader's name when a scene first names them
  onBack,
  isStoryMode = false,
  onContinueStory,
  onReturnHome,
  isGenerating = false,
  generationStatus,
  generationError,
  // Background resilience: auto-retry after returning from background
  shouldAutoRetry = false,
  getPendingGeneration,
  onAutoRetry,
}) {
  const insets = useSafeInsetsOptional();
  const { width: screenWidth, sizeClass, moderateScale, scaleSpacing, scaleRadius } = useResponsiveLayout();
  const compact = sizeClass === "xsmall" || sizeClass === "small";
  const navigation = useContext(NavigationContext);
  const { progress: gameProgress, updateProgress, markLessonSeen, clearUnderMapBlockedPairs } = useGame();
  const reducedMotion = !!gameProgress?.settings?.reducedMotion;
  const [anomalyProgress, setAnomalyProgress] = useState({
    found: 0,
    total: 0,
    openingFound: 0,
    openingTotal: 0,
    firstChoiceMade: false,
  });
  const [activeObservation, setActiveObservation] = useState(null);
  const [sessionPinnedFragments, setSessionPinnedFragments] = useState([]);
  const [activeToolTipId, setActiveToolTipId] = useState(null);
  const [sealMicroMapSolved, setSealMicroMapSolved] = useState(false);
  const [hydratedFirstChoiceDraft, setHydratedFirstChoiceDraft] = useState(null);
  const [casePerks, setCasePerks] = useState(() => readCasePerkSync(storyCampaign?.startedAt, activeCase?.caseNumber) || {});
  const [selectedDeductionId, setSelectedDeductionId] = useState(null);
  const [recapStripOpen, setRecapStripOpen] = useState(false);
  const [dailyBonusConsumedToday, setDailyBonusConsumedToday] = useState(() => isDailyBonusConsumedTodaySync());
  const [dailyCompletedToday, setDailyCompletedToday] = useState(() => isDailyCompletedTodaySync());
  const [storyTruthEntries, setStoryTruthEntries] = useState(() => readStoryTruthEntriesSync(storyCampaign?.startedAt));
  const pillPulseAnimsRef = useRef({
    bridge: new Animated.Value(1),
    clear: new Animated.Value(1),
    freeze: new Animated.Value(1),
    purge: new Animated.Value(1),
  });
  const prevLoadoutRef = useRef(null);

  const syncExternalStores = useCallback(() => {
    const syncConsumed = isDailyBonusConsumedTodaySync();
    const syncCompleted = isDailyCompletedTodaySync();
    setDailyBonusConsumedToday(syncConsumed);
    setDailyCompletedToday(syncCompleted);
    setStoryTruthEntries(readStoryTruthEntriesSync(storyCampaign?.startedAt));

    const todayKey = getTodayDateKey();
    const campaignId = String(storyCampaign?.startedAt || 'default');
    try {
      if (!syncConsumed && todayKey) {
        AsyncStorage?.getItem?.(DAILY_BONUS_CONSUMED_KEY)
          ?.then((val) => {
            if (val === todayKey) {
              if (typeof globalThis !== 'undefined') globalThis.__DEAD_LETTERS_DAILY_CONSUMED__ = todayKey;
              setDailyBonusConsumedToday(true);
            }
          })
          ?.catch(() => {});
      }
      if (!syncCompleted && todayKey) {
        AsyncStorage?.getItem?.(DAILY_COMPLETED_DATES_KEY)
          ?.then((raw) => {
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.includes(todayKey)) {
              if (typeof globalThis !== 'undefined') globalThis.__DEAD_LETTERS_DAILY_DATES__ = parsed;
              setDailyCompletedToday(true);
            }
          })
          ?.catch(() => {});
      }
      AsyncStorage?.getItem?.(STORY_TRUTHS_KEY)
        ?.then((raw) => {
          if (!raw) return;
          const parsed = JSON.parse(raw);
          if (parsed && (!storyCampaign?.startedAt || parsed.startedAt === campaignId) && Array.isArray(parsed.entries)) {
            if (typeof globalThis !== 'undefined') globalThis.__DEAD_LETTERS_STORY_TRUTHS__ = parsed;
            setStoryTruthEntries(parsed.entries);
          }
        })
        ?.catch(() => {});
    } catch (_e) { /* ignore */ }
  }, [storyCampaign?.startedAt]);

  // RE-READ GATE UNLOCK: returning to or opening CaseFile to re-read the scene
  // clears any blurred-reading locks on the Under-Map (no-op when nothing is locked).
  useEffect(() => {
    clearUnderMapBlockedPairs?.();
    syncExternalStores();
  }, [activeCase?.caseNumber, clearUnderMapBlockedPairs, syncExternalStores]);

  useEffect(() => {
    if (!navigation?.addListener) {
      return undefined;
    }
    return navigation.addListener("focus", () => {
      clearUnderMapBlockedPairs?.();
      syncExternalStores();
    });
  }, [navigation, clearUnderMapBlockedPairs, syncExternalStores]);

  const storyUnlockAt = storyCampaign?.nextStoryUnlockAt;
  const unlockTarget = storyUnlockAt || nextUnlockAt;
  const [countdown, setCountdown] = useState(formatCountdown(unlockTarget));
  const scrollRef = useRef(null);
  const scrollYRef = useRef(0);
  const observationScrollAnchorRef = useRef(null);
  const tooltipScrollAnchorRef = useRef(null);
  const lastInnerTapAtRef = useRef(0);
  const beatScrollTimerRef = useRef(null);

  useEffect(() => () => {
    if (beatScrollTimerRef.current) {
      clearTimeout(beatScrollTimerRef.current);
      beatScrollTimerRef.current = null;
    }
  }, []);

  const isPartCCase = String(activeCase?.caseNumber || '').replace(/[-\s]/g, '').toUpperCase().endsWith('C');
  const scrollMetricsRef = useRef({ contentHeight: 0, viewportHeight: 0 });
  const observationOpenedAtRef = useRef(0);
  const readerTopYRef = useRef(0);
  const headerHeightRef = useRef(132);
  const segmentLayoutsRef = useRef({});
  const lastScrollSavedAtRef = useRef(0);
  const restoredScrollForCaseRef = useRef(null);
  const [isCompactHeader, setIsCompactHeader] = useState(false);
  const [caseHelpOpen, setCaseHelpOpen] = useState(false);

  const activeCaseKeyForScroll = activeCase?.caseNumber || '';
  useEffect(() => {
    restoredScrollForCaseRef.current = null;
    segmentLayoutsRef.current = {};
    setIsCompactHeader(false);
    return () => {
      if (scrollYRef.current > 24 && activeCaseKeyForScroll) {
        writeCaseScrollY(storyCampaign?.startedAt, activeCaseKeyForScroll, scrollYRef.current);
      }
    };
  }, [activeCaseKeyForScroll, storyCampaign?.startedAt]);

  useEffect(() => {
    if (typeof AchievementToastModule?.setAchievementToastPlacement === 'function') {
      AchievementToastModule.setAchievementToastPlacement({
        topOffset: 12,
        leftInset: 86,
        rightInset: 124,
        horizontalInset: 104,
      });
    } else if (typeof AchievementToastModule?.setAchievementToastTopOffset === 'function') {
      AchievementToastModule.setAchievementToastTopOffset(12);
    }
    return () => {
      if (typeof AchievementToastModule?.setAchievementToastPlacement === 'function') {
        AchievementToastModule.setAchievementToastPlacement({
          topOffset: 58,
          leftInset: null,
          rightInset: null,
          horizontalInset: 16,
        });
      } else if (typeof AchievementToastModule?.setAchievementToastTopOffset === 'function') {
        AchievementToastModule.setAchievementToastTopOffset(58);
      }
    };
  }, []);

  const handleObservationChange = useCallback((detail) => {
    if (detail) {
      const now = Date.now();
      lastInnerTapAtRef.current = now;
      observationOpenedAtRef.current = now;
      observationScrollAnchorRef.current = scrollYRef.current;
      setActiveToolTipId(null);
      tooltipScrollAnchorRef.current = null;
      const tagged = isPartCCase && detail.isTheoryPart === undefined
        ? { ...detail, isTheoryPart: true }
        : detail;
      setActiveObservation(tagged);

      // Only nudge when near the bottom of the current scene so Choice C stays clear above the card
      const { contentHeight, viewportHeight } = scrollMetricsRef.current;
      if (contentHeight > 0 && viewportHeight > 0) {
        const distFromBottom = contentHeight - (scrollYRef.current + viewportHeight);
        if (distFromBottom < 220 && scrollRef.current?.scrollTo) {
          const targetY = Math.max(0, scrollYRef.current + 120);
          observationScrollAnchorRef.current = targetY;
          scrollRef.current.scrollTo({ y: targetY, animated: !reducedMotion });
        }
      }
    } else {
      observationScrollAnchorRef.current = null;
      observationOpenedAtRef.current = 0;
      setActiveObservation(null);
    }
  }, [isPartCCase, reducedMotion]);

  const handleJumpToUncollectedClue = useCallback((target) => {
    setActiveObservation(null);
    observationScrollAnchorRef.current = null;
    if (!scrollRef.current?.scrollTo) return;
    const headerClearance = Math.max(72, (headerHeightRef.current || 132) + 14);
    if (target && typeof target === 'object' && typeof target.segmentY === 'number' && Number.isFinite(target.segmentY)) {
      const exactY = Math.max(0, readerTopYRef.current + target.segmentY - headerClearance);
      scrollRef.current.scrollTo({ y: exactY, animated: !reducedMotion });
      return;
    }
    const stage = typeof target === 'string' ? target : target?.stage;
    const targetY = stage === 'first'
      ? Math.max(0, readerTopYRef.current + 140)
      : Math.max(0, scrollYRef.current - 420);
    scrollRef.current.scrollTo({ y: targetY, animated: !reducedMotion });
  }, [reducedMotion]);

  const handleToggleToolTip = useCallback((toolId) => {
    triggerSelection();
    lastInnerTapAtRef.current = Date.now();
    setIsCompactHeader(false);
    setActiveObservation(null);
    observationScrollAnchorRef.current = null;
    setActiveToolTipId((prev) => {
      const next = prev === toolId ? null : toolId;
      tooltipScrollAnchorRef.current = next ? scrollYRef.current : null;
      return next;
    });
  }, []);

  const handleOutsideTap = useCallback(() => {
    if (Date.now() - lastInnerTapAtRef.current < 180) return;
    if (activeObservation) {
      setActiveObservation(null);
      observationScrollAnchorRef.current = null;
    }
    if (activeToolTipId) {
      setActiveToolTipId(null);
      tooltipScrollAnchorRef.current = null;
    }
  }, [activeObservation, activeToolTipId]);

  const chapterFadeAnim = useRef(new Animated.Value(1)).current;
  const chapterSlideAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion) {
      chapterFadeAnim.setValue(1);
      chapterSlideAnim.setValue(0);
      return undefined;
    }
    chapterFadeAnim.setValue(0.82);
    chapterSlideAnim.setValue(8);
    const anim = Animated.parallel([
      Animated.timing(chapterFadeAnim, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(chapterSlideAnim, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => {
      anim.stop();
      chapterFadeAnim.setValue(1);
      chapterSlideAnim.setValue(0);
    };
  }, [activeCase?.caseNumber, reducedMotion, chapterFadeAnim, chapterSlideAnim]);

  const handleScroll = useCallback((event) => {
    const ne = event?.nativeEvent;
    const y = ne?.contentOffset?.y;
    if (ne?.contentSize?.height && ne?.layoutMeasurement?.height) {
      scrollMetricsRef.current = {
        contentHeight: ne.contentSize.height,
        viewportHeight: ne.layoutMeasurement.height,
      };
    }
    if (typeof y === 'number' && Number.isFinite(y)) {
      scrollYRef.current = y;
      // Smoothly compact the 4-tool bar into a 34px single-row strip when deep in prose (scrollY > 120)
      setIsCompactHeader((prev) => {
        if (!prev && y > 120) return true;
        if (prev && y < 48) return false;
        return prev;
      });
      const now = Date.now();
      if (activeCaseKeyForScroll && now - lastScrollSavedAtRef.current > 400) {
        lastScrollSavedAtRef.current = now;
        writeCaseScrollY(storyCampaign?.startedAt, activeCaseKeyForScroll, y);
      }
      const withinTapGrace = now - lastInnerTapAtRef.current < 180;
      const withinObsGrace = now - observationOpenedAtRef.current < 550;
      if (withinObsGrace && observationScrollAnchorRef.current !== null) {
        // Re-anchor silently during layout clamp (e.g. removing "1 uncollected clue above")
        observationScrollAnchorRef.current = y;
      } else if (
        !withinObsGrace
        && observationScrollAnchorRef.current !== null
        && Math.abs(y - observationScrollAnchorRef.current) > 40
      ) {
        setActiveObservation(null);
        observationScrollAnchorRef.current = null;
      }
      if (
        !withinTapGrace
        && tooltipScrollAnchorRef.current !== null
        && Math.abs(y - tooltipScrollAnchorRef.current) > 20
      ) {
        setActiveToolTipId(null);
        tooltipScrollAnchorRef.current = null;
      }
    }
  }, [activeCaseKeyForScroll, storyCampaign?.startedAt]);

  const handleBeatRevealed = useCallback((info) => {
    if (beatScrollTimerRef.current) {
      clearTimeout(beatScrollTimerRef.current);
    }
    beatScrollTimerRef.current = setTimeout(() => {
      beatScrollTimerRef.current = null;
      if (!scrollRef.current?.scrollTo) return;
      const headerClearance = Math.max(72, (headerHeightRef.current || 132) + 14);
      const segY = typeof info === 'object' && typeof info?.segmentY === 'number' && Number.isFinite(info.segmentY)
        ? info.segmentY
        : null;
      const targetY = segY !== null
        ? Math.max(0, readerTopYRef.current + segY - headerClearance)
        : Math.max(0, scrollYRef.current + 135);
      scrollRef.current.scrollTo({
        y: targetY,
        animated: !reducedMotion,
      });
      if (activeCaseKeyForScroll) {
        writeCaseScrollY(storyCampaign?.startedAt, activeCaseKeyForScroll, targetY);
      }
    }, 120);
  }, [reducedMotion, activeCaseKeyForScroll, storyCampaign?.startedAt]);

  const handleSegmentLayout = useCallback((segKey, y) => {
    segmentLayoutsRef.current[segKey] = y;
    // Mid-chapter resume auto-scroll: when returning to a chapter with Choice 1/2 already made,
    // scroll cleanly to saved Y or directly to the active scene (never stranded at scrollTop = 0!)
    if (!activeCaseKeyForScroll || restoredScrollForCaseRef.current === activeCaseKeyForScroll) return;
    const savedY = readCaseScrollYSync(storyCampaign?.startedAt, activeCaseKeyForScroll);
    const hasMidProgress = segKey === 'middle' || segKey === 'ending';
    if (!hasMidProgress && savedY <= 0) return;
    if (!scrollRef.current?.scrollTo) return;
    const headerClearance = Math.max(72, (headerHeightRef.current || 132) + 14);
    const targetY = savedY > 40
      ? savedY
      : Math.max(0, readerTopYRef.current + (segmentLayoutsRef.current.choice1 ?? y) - headerClearance);
    restoredScrollForCaseRef.current = activeCaseKeyForScroll;
    scrollRef.current.scrollTo({ y: targetY, animated: false });
  }, [activeCaseKeyForScroll, storyCampaign?.startedAt]);

  useEffect(() => {
    if (!unlockTarget) {
      setCountdown(null);
      return undefined;
    }
    const tick = () => {
      setCountdown(formatCountdown(unlockTarget));
    };
    tick();
    // Use 5s interval to reduce re-renders (60/min -> 12/min)
    const timer = setInterval(tick, 5000);
    return () => clearInterval(timer);
  }, [unlockTarget]);

  // Background resilience: auto-retry when returning from background after network failure
  const autoRetryTriggeredRef = useRef(false);
  useEffect(() => {
    if (shouldAutoRetry && !autoRetryTriggeredRef.current && onAutoRetry) {
      autoRetryTriggeredRef.current = true;
      console.log('[CaseFileScreen] Auto-retry triggered after background return');
      const timer = setTimeout(() => {
        onAutoRetry();
      }, 1500);
      return () => clearTimeout(timer);
    }
    if (!shouldAutoRetry) {
      autoRetryTriggeredRef.current = false;
    }
  }, [shouldAutoRetry, onAutoRetry]);

  const palette = useMemo(() => createCasePalette(activeCase), [activeCase]);

  // Typography Constants
  const narrativeSize = shrinkFont(moderateScale(FONT_SIZES.md));
  const narrativeLineHeight = Math.round(narrativeSize * (compact ? 1.56 : 1.68));
  const slugSize = shrinkFont(moderateScale(FONT_SIZES.xs));
  const footerLabelSize = shrinkFont(moderateScale(FONT_SIZES.xs));
  const footerValueSize = shrinkFont(moderateScale(compact ? FONT_SIZES.md : FONT_SIZES.lg));

  // Data Processing
  const dailyIntro = useMemo(() => parseDailyIntro(activeCase?.dailyIntro), [activeCase?.dailyIntro]);

  const caseSummary = useMemo(() => {
    if (typeof activeCase?.briefing?.summary === "string" && activeCase.briefing.summary.trim()) {
      return activeCase.briefing.summary.trim();
    }
    return null;
  }, [activeCase?.briefing?.summary]);

  const storyMeta = useMemo(() => {
    if (activeCase?.storyMeta) return activeCase.storyMeta;
    const caseNumber = typeof activeCase?.caseNumber === "string" ? activeCase.caseNumber : null;
    if (!caseNumber) return null;

    const chapterSlice = caseNumber.slice(0, 3);
    const chapterNumber = Number(chapterSlice);
    const chapterKey = Number.isNaN(chapterNumber) ? null : chapterNumber;
    const pathKey = (chapterKey && storyCampaign?.pathHistory && storyCampaign.pathHistory[chapterKey]) ||
      storyCampaign?.currentPathKey || ROOT_PATH_KEY;

    // TRUE INFINITE BRANCHING: Check if we have a branching choice from the previous subchapter
    // If so, use it to look up speculatively cached content
    const subchapterLetter = caseNumber.slice(3, 4);
    let previousBranchingPath = null;

    if (subchapterLetter === 'B' || subchapterLetter === 'C') {
      // Find the previous subchapter's case number
      const prevLetter = subchapterLetter === 'B' ? 'A' : 'B';
      const prevCaseNumber = `${chapterSlice}${prevLetter}`;

      // Look for the branching choice from that case
      const branchingChoices = storyCampaign?.branchingChoices || [];
      const prevChoice = branchingChoices.find(bc => bc.caseNumber === prevCaseNumber);
      if (prevChoice?.secondChoice) {
        previousBranchingPath = prevChoice.secondChoice;
      }
    }

    return getStoryEntry(caseNumber, pathKey, previousBranchingPath) || null;
  }, [activeCase?.caseNumber, activeCase?.storyMeta, storyCampaign]);

  // UNDER-MAP: fragments are collected by EXAMINING (tapping anomalies in the prose).
  // For scenes WITHOUT a branching narrative reader (no prose to tap), fall back to
  // ingesting the whole scene at load so the board still fills. Branching scenes
  // ingest via tap + a completion backfill (see handleBranchingComplete) so no
  // uncollected fragment is ever lost before the CONNECT/THEORY beat.
  const ingestedCaseRef = useRef(null);
  useEffect(() => {
    if (typeof onIngestFragments !== "function") return;
    const caseNumber = storyMeta?.caseNumber || activeCase?.caseNumber;
    if (!caseNumber) return;
    if (ingestedCaseRef.current === caseNumber) return;
    const hasReader = Boolean(
      (storyMeta?.branchingNarrative || activeCase?.branchingNarrative)?.opening?.text,
    );
    if (hasReader) return; // collected inline / backfilled on completion
    const fragments = Array.isArray(storyMeta?.fragments) ? storyMeta.fragments : [];
    const relations = Array.isArray(storyMeta?.relations) ? storyMeta.relations : [];
    if (!fragments.length && !relations.length) return;
    ingestedCaseRef.current = caseNumber;
    onIngestFragments(fragments, relations, {
      caseNumber,
      chapter: storyMeta?.chapter,
      subchapter: storyMeta?.subchapter,
    });
  }, [storyMeta, activeCase?.caseNumber, onIngestFragments]);

  // Completed prior-part recap ONLY (never unread bridgeText or synopsis that spoils Scene 1!)
  const storySummary = useMemo(() => {
    if (!storyMeta) return null;
    if (typeof storyMeta.previously === "string" && storyMeta.previously.trim()) {
      const lines = splitSummaryLines(storyMeta.previously);
      if (lines.length) return { lines, kind: "previously" };
    }
    return null;
  }, [storyMeta]);

  const summaryContent = useMemo(() => {
    // Skip summary for the opening case - let the narrative speak for itself
    const currentCaseNumber = activeCase?.caseNumber;
    if (currentCaseNumber === '001A') return null;

    if (storySummary?.lines?.length) {
      return {
        type: "storyMeta",
        kicker: "PREVIOUSLY IN MARDEN",
        lines: storySummary.lines,
        focus: null,
        slug: null,
        showSlugSeparately: false,
      };
    }
    // In story mode, NEVER fall back to unread caseSummary/synopsis that leaks Scene 1 clues
    if (isStoryMode) return null;
    if (dailyIntro) {
      const { slug, focus, lines } = dailyIntro;
      if (!slug && !focus && !lines.length) return null;
      return {
        type: "dailyIntro",
        kicker: slug || "CASE BRIEF",
        lines,
        focus,
        slug,
        showSlugSeparately: Boolean(slug && focus),
      };
    }
    if (caseSummary) {
      const lines = splitSummaryLines(caseSummary);
      if (!lines.length) return null;
      return { type: "caseSummary", kicker: "CASE BRIEF", lines, focus: null };
    }
    return null;
  }, [activeCase?.caseNumber, caseSummary, dailyIntro, storySummary, isStoryMode]);

  // Check if we have branching narrative (new interactive format)
  const sourceBranchingNarrative = useMemo(() => {
    return storyMeta?.branchingNarrative || activeCase?.branchingNarrative || null;
  }, [storyMeta?.branchingNarrative, activeCase?.branchingNarrative]);

  // LAZY BRANCHING: when second-choice responses are generated on demand, hold
  // the merged narrative locally so the reader sees the filled-in responses.
  const [lazyBranchingNarrative, setLazyBranchingNarrative] = useState(null);
  const [lazyLoadingFor, setLazyLoadingFor] = useState(null); // firstChoice key currently generating
  const [lazyError, setLazyError] = useState(null);
  const [lazyFragments, setLazyFragments] = useState(null);
  const branchingNarrative = lazyBranchingNarrative || sourceBranchingNarrative;

  const hasBranchingNarrative = Boolean(branchingNarrative?.opening?.text);

  // UNDER-MAP / EXAMINE: this scene's collectable fragments + their relations.
  // Re-reads from storyContent cache when Layer-2 merges so new ending fragments are tappable immediately.
  const sceneFragments = useMemo(() => {
    const base = Array.isArray(storyMeta?.fragments) ? storyMeta.fragments : [];
    const extra = Array.isArray(lazyFragments) ? lazyFragments : [];
    if (!extra.length) return base;
    const seen = new Set(base.map((f) => String(f?.phrase || f?.label || '').toLowerCase()).filter(Boolean));
    const merged = [...base];
    for (const f of extra) {
      const k = String(f?.phrase || f?.label || '').toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(f);
      }
    }
    return merged;
  }, [storyMeta?.fragments, lazyFragments]);
  const sceneRelations = useMemo(
    () => (Array.isArray(storyMeta?.relations) ? storyMeta.relations : []),
    [storyMeta?.relations],
  );

  // UNDER-MAP ECHO: callbacks tying this scene to truths the player already
  // revealed. Only shown when the player actually HAS revealed something — so a
  // player who skipped the connections never sees "this follows from what you mapped."
  const sceneEchoes = useMemo(
    () => (Array.isArray(storyMeta?.echoes) ? storyMeta.echoes.filter((e) => e && e.line) : []),
    [storyMeta?.echoes],
  );
  const hasRevealedNodes = confirmedNodes(storyCampaign?.underMap).length > 0;
  const showEcho = isStoryMode && hasRevealedNodes && sceneEchoes.length > 0;

  // BELIEF RESOLUTION (Move 3): when a generated scene reports that a sealed
  // belief was borne out (or subverted), record it so the player's Clarity
  // accrues. The context action is idempotent; a ref keeps it to once per case.
  const resolvedBeliefRef = useRef(null);
  useEffect(() => {
    if (typeof onResolveBelief !== "function") return;
    const br = storyMeta?.beliefResolution;
    if (!br || !Number.isFinite(Number(br.resolvesChapter)) || typeof br.correct !== "boolean") return;
    const sceneKey = storyMeta?.caseNumber || activeCase?.caseNumber || null;
    const applyKey = `${sceneKey}:${br.resolvesChapter}`;
    if (resolvedBeliefRef.current === applyKey) return;
    resolvedBeliefRef.current = applyKey;
    onResolveBelief({ chapter: Number(br.resolvesChapter), correct: br.correct });
  }, [storyMeta?.beliefResolution, storyMeta?.caseNumber, activeCase?.caseNumber, onResolveBelief]);

  // THE OTHER READER: when a scene names the foil (presence >= 2), pin the name once
  // so it stays fixed across chapters. nameUnderMapFoil is idempotent (skips if the
  // foil is already named), so firing on every render with a name is safe.
  useEffect(() => {
    const name = storyMeta?.foilName;
    if (typeof onNameFoil === "function" && typeof name === "string" && name.trim()) {
      onNameFoil(name.trim());
    }
  }, [storyMeta?.foilName, onNameFoil]);

  // BELIEF VERDICT (Consequence): when this scene resolves a belief the player
  // sealed earlier, show the verdict up front — the reciprocity moment that makes
  // the Theory beat matter ("you believed X; tonight it held / was subverted").
  const beliefVerdict = useMemo(() => {
    const br = storyMeta?.beliefResolution;
    if (!isStoryMode || !br || typeof br.correct !== "boolean") return null;
    const ch = Number(br.resolvesChapter);
    if (!Number.isFinite(ch)) return null;
    const theories = storyCampaign?.underMap?.theories || [];
    const belief = (theories.find((t) => t.chapter === ch) || {}).interpretation || null;
    if (!belief && !br.line) return null;
    // When the reading is subverted, name the road not taken gaining ground.
    const foilObj = storyCampaign?.underMap?.foil || null;
    const foilBelief = !br.correct && foilObj && foilObj.belief ? foilObj.belief : null;
    return { correct: br.correct, line: (br.line || "").trim(), belief, foilBelief };
  }, [storyMeta?.beliefResolution, storyCampaign?.underMap?.theories, storyCampaign?.underMap?.foil, isStoryMode]);

  // FIELD NOTE: the first time a reading is SUBVERTED, stop and introduce The
  // Other Reader properly — the player just created their antagonist and the
  // ambient copy alone does not teach that. One-time (persisted).
  const [fieldNote, setFieldNote] = useState(null);
  useEffect(() => {
    if (!beliefVerdict || beliefVerdict.correct !== false) return;
    if ((gameProgress?.seenLessons || {})[FIELD_NOTES.otherReader.key]) return;
    setFieldNote(FIELD_NOTES.otherReader);
    markLessonSeen?.(FIELD_NOTES.otherReader.key);
  }, [beliefVerdict, gameProgress?.seenLessons, markLessonSeen]);

  // The echo banner shows the TRUTH the scene follows from (the player's mapping) —
  // not the scene's own sentence, which they're about to read anyway. On Part C,
  // live-refresh from the newest confirmed Under-Map truths (e.g., Part B mappings)
  // so an early-prefetched Part C scene NEVER displays stale Part A truths.
  const visibleEchoes = useMemo(() => {
    const seen = new Set();
    const out = [];
    const activeCn = String(storyMeta?.caseNumber || activeCase?.caseNumber || "").toUpperCase();
    const isPartC = activeCn.endsWith("C");
    const confirmed = confirmedNodes(storyCampaign?.underMap);

    if (isPartC && confirmed.length > 0) {
      const newestFirst = [...confirmed]
        .map((node, idx) => ({
          node,
          idx,
          ts: node?.at ? Date.parse(node.at) : NaN,
        }))
        .sort((a, b) => {
          const aOk = Number.isFinite(a.ts);
          const bOk = Number.isFinite(b.ts);
          if (aOk && bOk && a.ts !== b.ts) return b.ts - a.ts;
          return b.idx - a.idx;
        });

      for (const { node } of newestFirst) {
        const ref = String(node?.revelation || node?.label || "").trim();
        if (!ref) continue;
        const key = ref.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ nodeRef: ref, line: ref });
        if (out.length >= 2) break;
      }
      if (out.length > 0) return out;
    }

    for (const e of sceneEchoes) {
      const ref = (e?.nodeRef || "").trim();
      if (!ref) continue;
      const key = ref.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    }
    return out;
  }, [sceneEchoes, storyCampaign?.underMap, storyMeta?.caseNumber, activeCase?.caseNumber]);
  const showEchoCard = isStoryMode && hasRevealedNodes && visibleEchoes.length > 0;

  // VERDICT AS A MOMENT: the belief payoff stamps onto the page when the scene opens
  // (slam + haptic), so the player FEELS their reading mattered — then rests compact.
  // Re-arms per chapter so each arrival earns its beat. Honors reduced motion.
  const stampAnim = useRef(new Animated.Value(1)).current;
  const stampedRef = useRef(false);
  useEffect(() => {
    stampedRef.current = false;
    stampAnim.setValue(1);
  }, [storyMeta?.caseNumber, activeCase?.caseNumber, stampAnim]);
  useEffect(() => {
    if (!beliefVerdict || stampedRef.current) return undefined;
    stampedRef.current = true;
    if (reducedMotion) { stampAnim.setValue(1); return undefined; }
    stampAnim.setValue(0);
    if (beliefVerdict.correct) triggerSuccess();
    else triggerWarning();
    const anim = Animated.timing(stampAnim, { toValue: 1, duration: 280, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true });
    anim.start();
    return () => {
      anim.stop();
      stampAnim.setValue(1);
    };
  }, [beliefVerdict, reducedMotion, stampAnim]);

  // Build detail-shaped "examinables" from fragments that name a verbatim prose
  // phrase, so the reader can highlight + collect them inline (the EXAMINE beat).
  const examinableDetails = useMemo(() => {
    return sceneFragments
      .filter((f) => f && f.label && typeof f.phrase === "string" && f.phrase.trim())
      .map((f) => ({
        phrase: f.phrase.trim(),
        note: (f.detail && f.detail.trim()) || `${formatClueTitle(f.label)}: something here doesn't belong.`,
        evidenceCard: formatClueTitle(f.label),
        kind: f.kind || "phenomenon",
        __fragment: true,
      }));
  }, [sceneFragments]);

  // Scope examinables strictly per node text AND preserve any branch-authored note on
  // phrase collision so Branch B's clue note NEVER leaks onto Branch A's prose!
  const examinableBranchingNarrative = useMemo(() => {
    if (!branchingNarrative) return branchingNarrative;
    if (!examinableDetails.length) return branchingNarrative;

    const fragmentByPhrase = new Map();
    for (const frag of examinableDetails) {
      const key = frag.phrase.toLowerCase();
      if (!fragmentByPhrase.has(key)) {
        fragmentByPhrase.set(key, []);
      }
      fragmentByPhrase.get(key).push(frag);
    }

    const pickMatchingFrag = (candidates, nodeTextLower, nodeKey) => {
      if (!candidates || candidates.length === 0) return null;
      if (candidates.length === 1) return candidates[0];
      const normKey = String(nodeKey || "").toLowerCase();
      if (normKey) {
        const byBranch = candidates.find(
          (c) => String(c.branchKey || c.nodeKey || "").toLowerCase() === normKey,
        );
        if (byBranch) return byBranch;
      }
      // Prefer candidate whose note shares vocabulary with this node's prose
      let best = candidates[0];
      let bestHits = -1;
      for (const cand of candidates) {
        const words = String(cand.note || "").toLowerCase().match(/[a-z]{5,}/g) || [];
        let hits = 0;
        for (const w of words) {
          if (nodeTextLower.includes(w)) hits += 1;
        }
        if (hits > bestHits) {
          bestHits = hits;
          best = cand;
        }
      }
      return best;
    };

    const withScopedExtra = (details, nodeText, nodeKey = "") => {
      const nodeTextLower = String(nodeText || "").toLowerCase();
      const origList = Array.isArray(details) ? details : [];
      const seenPhrases = new Set();
      const out = [];

      // 1. Keep every node-authored detail FIRST; if it matches a scene fragment phrase,
      // promote it as collectible (__fragment: true) while preserving this branch's own note!
      for (const d of origList) {
        if (!d || typeof d.phrase !== "string" || !d.phrase.trim()) continue;
        const pKey = d.phrase.trim().toLowerCase();
        seenPhrases.add(pKey);
        const matchingFrag = pickMatchingFrag(fragmentByPhrase.get(pKey), nodeTextLower, nodeKey);
        if (matchingFrag) {
          out.push({
            ...matchingFrag,
            ...d,
            note: (d.note && String(d.note).trim()) ? d.note : matchingFrag.note,
            evidenceCard: matchingFrag.evidenceCard || d.evidenceCard,
            kind: matchingFrag.kind || d.kind || "phenomenon",
            __fragment: true,
          });
        } else {
          out.push(d);
        }
      }

      // 2. Append remaining scene fragments whose phrase actually appears in THIS node's text
      for (const [pKey, candidates] of fragmentByPhrase.entries()) {
        if (seenPhrases.has(pKey)) continue;
        if (nodeTextLower && !nodeTextLower.includes(pKey)) continue;
        const chosen = pickMatchingFrag(candidates, nodeTextLower, nodeKey);
        if (chosen) {
          seenPhrases.add(pKey);
          out.push(chosen);
        }
      }

      return out;
    };

    const mapOptions = (options) =>
      (Array.isArray(options) ? options : []).map((opt) => ({
        ...opt,
        details: withScopedExtra(opt?.details, opt?.response || opt?.text, opt?.key),
      }));

    return {
      ...branchingNarrative,
      opening: branchingNarrative.opening
        ? {
          ...branchingNarrative.opening,
          details: withScopedExtra(
            branchingNarrative.opening.details,
            branchingNarrative.opening.text,
            "opening",
          ),
        }
        : branchingNarrative.opening,
      firstChoice: branchingNarrative.firstChoice
        ? { ...branchingNarrative.firstChoice, options: mapOptions(branchingNarrative.firstChoice.options) }
        : branchingNarrative.firstChoice,
      secondChoices: Array.isArray(branchingNarrative.secondChoices)
        ? branchingNarrative.secondChoices.map((sc) => ({ ...sc, options: mapOptions(sc?.options) }))
        : branchingNarrative.secondChoices,
    };
  }, [branchingNarrative, examinableDetails]);

  // State for tracking branching narrative progress and evidence
  const [branchingProgress, setBranchingProgress] = useState(null);
  const [collectedEvidence, setCollectedEvidence] = useState([]);
  // EXAMINE: labels collected via tapping this visit, to avoid redundant ingests.
  const examinedLabelsRef = useRef(new Set());
  // NOTE: keyed on activeCase?.caseNumber, not the `caseNumber` const, which is
  // declared further down this same scope. Referencing it here relied on the
  // preset downlevelling `const` to `var`; with real block scoping it is a
  // ReferenceError on every render, and as written the dependency was always
  // undefined, so the dedup set never reset between subchapters and a fragment
  // re-collected in a later scene was silently skipped (never deepening into a
  // motif).
  const initialPinnedLabels = useMemo(() => {
    const frags = Array.isArray(storyCampaign?.underMap?.fragments)
      ? storyCampaign.underMap.fragments
      : [];
    const activeCn = activeCase?.caseNumber || null;
    const out = [];
    for (const f of frags) {
      if (!f) continue;
      const hasCaseMeta = Boolean(
        f.caseNumber
        || f.lastCaseNumber
        || f.firstCaseNumber
        || (Array.isArray(f.discoveredInCases) && f.discoveredInCases.length > 0),
      );
      const belongsToCase =
        !activeCn
        || !hasCaseMeta
        || f.caseNumber === activeCn
        || f.lastCaseNumber === activeCn
        || f.firstCaseNumber === activeCn
        || (Array.isArray(f.discoveredInCases) && f.discoveredInCases.includes(activeCn));
      if (!belongsToCase) continue;
      if (f.label) out.push(f.label);
      if (f.phrase) out.push(f.phrase);
    }
    return out;
  }, [storyCampaign?.underMap?.fragments, activeCase?.caseNumber]);

  useEffect(() => {
    const seeded = new Set();
    const frags = Array.isArray(storyCampaign?.underMap?.fragments)
      ? storyCampaign.underMap.fragments
      : [];
    const activeCn = activeCase?.caseNumber || null;
    for (const f of frags) {
      if (!f?.label) continue;
      const hasCaseMeta = Boolean(
        f.caseNumber
        || f.lastCaseNumber
        || f.firstCaseNumber
        || (Array.isArray(f.discoveredInCases) && f.discoveredInCases.length > 0),
      );
      const belongsToCase =
        !activeCn
        || !hasCaseMeta
        || f.caseNumber === activeCn
        || f.lastCaseNumber === activeCn
        || f.firstCaseNumber === activeCn
        || (Array.isArray(f.discoveredInCases) && f.discoveredInCases.includes(activeCn));
      if (belongsToCase) seeded.add(f.label);
    }
    examinedLabelsRef.current = seeded;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCase?.caseNumber]);

  const handleExamineFragment = useCallback((frag) => {
    if (!frag || !frag.label) return;
    if (examinedLabelsRef.current.has(frag.label)) return;
    examinedLabelsRef.current.add(frag.label);
    const activeCn = storyMeta?.caseNumber || activeCase?.caseNumber || null;
    const normLabel = String(frag.label).trim().toLowerCase();
    if (activeCn && normLabel) {
      const existing = readCasePerkSync(storyCampaign?.startedAt, activeCn)?.pinnedClueLabels;
      const seen = new Set(Array.isArray(existing) ? existing.map((l) => String(l || '').trim().toLowerCase()).filter(Boolean) : []);
      seen.add(normLabel);
      const next = writeCasePerk(storyCampaign?.startedAt, activeCn, {
        pinnedClueLabels: Array.from(seen),
      });
      if (next) setCasePerks(next);
      recordCampaignPinnedClue(storyCampaign?.startedAt, normLabel);
    }
    setSessionPinnedFragments((prev) => [
      ...prev,
      {
        label: frag.label,
        kind: frag.kind,
        phrase: frag.phrase,
        caseNumber: activeCn,
        lastCaseNumber: activeCn,
        discoveredInCases: activeCn ? [activeCn] : [],
      },
    ]);
    if (typeof onIngestFragments !== "function") return;
    // Ingest the single tapped fragment + the scene relations (relations re-resolve
    // as more fragments are collected, so it's safe to pass them every time).
    onIngestFragments([frag], sceneRelations, {
      caseNumber: activeCn,
      chapter: storyMeta?.chapter,
      subchapter: storyMeta?.subchapter,
    });
  }, [onIngestFragments, sceneRelations, storyMeta?.caseNumber, storyMeta?.chapter, storyMeta?.subchapter, activeCase?.caseNumber, storyCampaign?.startedAt]);

  // NARRATIVE-FIRST FLOW: Track if narrative is complete (ready for puzzle)
  // Applies to ALL subchapters in chapters 2+ (not just C)
  const [narrativeComplete, setNarrativeComplete] = useState(false);

  // LOCAL STATE FIX: Track pre-decision made in this session to avoid timing issues
  // When onSelectDecisionBeforePuzzle is called, the prop `storyCampaign.preDecision`
  // may not update immediately due to React's batched state updates. This local state
  // ensures we immediately know we've made a decision without waiting for prop propagation.
  const [localPreDecisionKey, setLocalPreDecisionKey] = useState(null);

  // Check chapter and subchapter info
  const caseNumber = activeCase?.caseNumber;
  const chapterStr = caseNumber?.slice(0, 3);
  const chapter = chapterStr ? parseInt(chapterStr, 10) : 1;
  const subchapterLetter = caseNumber?.slice(3, 4);
  const isSubchapterC = subchapterLetter === 'C';
  const puzzleMode = useMemo(() => getPuzzleMode(caseNumber, isStoryMode), [caseNumber, isStoryMode]);
  const puzzleActionLabel = getPuzzleActionLabel(puzzleMode);
  // The C climax now commits the chapter decision AS a belief on the Theory screen,
  // so the inline decision panel is suppressed here for the theory climax.
  const isTheoryClimax = isStoryMode && isSubchapterC && puzzleMode === PUZZLE_MODE.THEORY;

  // Check if we already have a branching choice for this case (came back after puzzle)
  const existingBranchingChoice = useMemo(() => {
    if (!hasBranchingNarrative || !caseNumber) return null;
    const branchingChoices = storyCampaign?.branchingChoices || [];
    return branchingChoices.find(bc => bc.caseNumber === caseNumber);
  }, [hasBranchingNarrative, caseNumber, storyCampaign?.branchingChoices]);

  const branchingChoiceComplete = Boolean(
    existingBranchingChoice && existingBranchingChoice.isComplete !== false,
  );

  useEffect(() => {
    setBranchingProgress(null);
    setCollectedEvidence([]);
    setNarrativeComplete(false);
    setLocalPreDecisionKey(null); // Reset local pre-decision tracking when case changes
    setLazyBranchingNarrative(null); // LAZY BRANCHING: drop merged narrative on case change
    setLazyLoadingFor(null);
    setLazyError(null);
    setLazyFragments(null);
    setActiveObservation(null);
    setSessionPinnedFragments([]);
    setActiveToolTipId(null);
  }, [caseNumber]);

  // The path key under which this case's content is stored (mirrors storyMeta resolution).
  const branchingPathKey = useMemo(() => {
    if (!caseNumber) return ROOT_PATH_KEY;
    const chapterNumber = Number(caseNumber.slice(0, 3));
    const chapterKey = Number.isNaN(chapterNumber) ? null : chapterNumber;
    return (chapterKey && storyCampaign?.pathHistory && storyCampaign.pathHistory[chapterKey])
      || storyCampaign?.currentPathKey
      || ROOT_PATH_KEY;
  }, [caseNumber, storyCampaign?.pathHistory, storyCampaign?.currentPathKey]);

  // READ-BACK: assemble the realized prose of every subchapter BEFORE the current one,
  // oldest→newest. These are handed to BranchingNarrativeReader, which prepends them as
  // read-only pages so the player can page back through the whole case (the live reader
  // still owns the current subchapter). Each chapter is read at the branch the player took.
  //
  // Built ASYNC via getStoryEntryAsync so it hydrates entries from persistent storage that
  // aren't in the in-memory cache yet (e.g. a freshly resumed session) — this GUARANTEES no
  // prior subchapter is silently skipped. The reader preserves the player's live page if the
  // history arrives a beat late.
  const [caseHistory, setCaseHistory] = useState([]);

  // Position-based gate (sync): is there ANY prior subchapter to read back into?
  const hasPriorHistory = useMemo(() => {
    if (!isStoryMode || !caseNumber) return false;
    const { chapter, subchapter } = parseCaseNumber(caseNumber);
    return chapter > 1 || subchapter > 1;
  }, [isStoryMode, caseNumber]);

  // STABLE content signature for the read-back history. The prior subchapters' realized
  // paths only change when the player advances or makes a branching choice — NOT when they
  // tap a fragment. But every campaign write (incl. an EXAMINE Under-Map write) recreates
  // the choiceHistory/branchingChoices array refs via normalizeStoryCampaignShape, so keying
  // the assembly effect on those refs made EXAMINE rebuild history → liveStartIndex flips →
  // the reader jumps. This signature is identical when the content is identical, so the
  // effect (and the reader's page layout) stays put while you read.
  const historyDepKey = useMemo(() => {
    if (!hasPriorHistory || !caseNumber) return '';
    const ch = (storyCampaign?.choiceHistory || []).map((c) => `${c?.caseNumber}:${c?.optionKey}`).join(',');
    const bc = (storyCampaign?.branchingChoices || []).map((b) => `${b?.caseNumber}:${b?.firstChoice}:${b?.secondChoice}`).join(',');
    return `${caseNumber}|${storyCampaign?.currentPathKey || ''}|${ch}|${bc}`;
  }, [hasPriorHistory, caseNumber, storyCampaign?.choiceHistory, storyCampaign?.branchingChoices, storyCampaign?.currentPathKey]);

  useEffect(() => {
    let cancelled = false;
    if (!hasPriorHistory || !caseNumber) { setCaseHistory([]); return () => { cancelled = true; }; }
    const { chapter: curChapter, subchapter: curSub } = parseCaseNumber(caseNumber);
    const choiceHistory = storyCampaign?.choiceHistory || [];
    const branchingChoices = storyCampaign?.branchingChoices || [];
    const pathHistory = storyCampaign?.pathHistory || {};
    (async () => {
      const out = [];
      for (let ch = 1; ch <= curChapter; ch += 1) {
        const pathKey = ch === 1
          ? ROOT_PATH_KEY
          : (computeBranchPathKey(choiceHistory, ch) || pathHistory[ch] || storyCampaign?.currentPathKey || ROOT_PATH_KEY);
        const maxSub = ch < curChapter ? 3 : curSub - 1; // stop before the current subchapter
        for (let sub = 1; sub <= maxSub; sub += 1) {
          const cn = `${String(ch).padStart(3, '0')}${['A', 'B', 'C'][sub - 1]}`;
          // eslint-disable-next-line no-await-in-loop
          const entry = await getStoryEntryAsync(cn, pathKey);
          if (!entry) {
            // A missing entry silently shortens "The Case So Far" — usually a
            // path-key mismatch between generation and replay. Surface it.
            console.warn(`[CaseFile] read-back skipped ${cn} (no entry at pathKey ${pathKey})`);
            continue;
          }
          const bc = branchingChoices.find((b) => b.caseNumber === cn);
          const text = (bc && entry.branchingNarrative)
            ? buildRealizedNarrative(entry.branchingNarrative, bc.firstChoice, bc.secondChoice)
            : (entry.narrative || '');
          if (text && text.trim()) {
            out.push({
              caseNumber: cn,
              chapter: ch,
              letter: ['A', 'B', 'C'][sub - 1],
              pathKey,
              title: entry.title || null,
              panelKey: entry.branchingNarrative?.opening?.panelKey || null,
              visualBeat: entry.branchingNarrative?.opening?.visualBeat || null,
              text: text.trim(),
            });
          }
        }
      }
      if (!cancelled) { setCaseHistory(out); }
    })();
    return () => { cancelled = true; };
    // Keyed on the stable content signature so an EXAMINE/Under-Map write never rebuilds it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyDepKey]);

  const firstChoiceDraftKey = useMemo(
    () => makeDraftKey(storyCampaign?.startedAt, caseNumber),
    [storyCampaign?.startedAt, caseNumber],
  );

  useEffect(() => {
    setSealMicroMapSolved(false);
    setSelectedDeductionId(null);
    const savedPerks = readCasePerkSync(storyCampaign?.startedAt, caseNumber);
    setCasePerks(savedPerks || {});
    if (savedPerks?.selectedDeductionId) {
      setSelectedDeductionId(savedPerks.selectedDeductionId);
    }
    if (!firstChoiceDraftKey) {
      setHydratedFirstChoiceDraft(null);
      return undefined;
    }
    const syncVal = readFirstChoiceDraftSync(firstChoiceDraftKey);
    setHydratedFirstChoiceDraft(syncVal);

    let cancelled = false;
    try {
      if (!syncVal) {
        AsyncStorage?.getItem?.(FIRST_CHOICE_DRAFT_KEY)
          ?.then((raw) => {
            if (cancelled || !raw) return;
            const parsed = JSON.parse(raw);
            const stored = parsed?.[firstChoiceDraftKey];
            if (typeof stored === 'string' && /^1[ABC]$/i.test(stored)) {
              const norm = stored.toUpperCase();
              FIRST_CHOICE_MEMORY_DRAFTS[firstChoiceDraftKey] = norm;
              setHydratedFirstChoiceDraft(norm);
            }
          })
          ?.catch(() => {});
      }
      if (!savedPerks && caseNumber) {
        AsyncStorage?.getItem?.(CASE_PERKS_KEY)
          ?.then((raw) => {
            if (cancelled || !raw) return;
            const parsed = JSON.parse(raw);
            const upperCn = String(caseNumber).toUpperCase();
            const found = parsed?.[firstChoiceDraftKey] || (!storyCampaign?.startedAt && parsed?.[upperCn]) || null;
            if (found && typeof found === 'object') {
              const mem = getGlobalCasePerksStore();
              mem[firstChoiceDraftKey] = found;
              mem[upperCn] = found;
              setCasePerks(found);
              if (found.selectedDeductionId) setSelectedDeductionId(found.selectedDeductionId);
            }
          })
          ?.catch(() => {});
      }
    } catch (_e) { /* ignore storage errors */ }
    return () => { cancelled = true; };
  }, [firstChoiceDraftKey, caseNumber, storyCampaign?.startedAt]);

  const branchingChoiceSeed = useMemo(() => {
    if (existingBranchingChoice?.firstChoice) {
      return {
        firstChoice: existingBranchingChoice.firstChoice,
        secondChoice: existingBranchingChoice.secondChoice || null,
      };
    }
    const draftFirst = readFirstChoiceDraftSync(firstChoiceDraftKey) || hydratedFirstChoiceDraft;
    if (draftFirst) {
      return {
        firstChoice: draftFirst,
        secondChoice: null,
      };
    }
    return null;
  }, [existingBranchingChoice, firstChoiceDraftKey, hydratedFirstChoiceDraft]);

  const normalizeBranchingPath = useCallback((path, firstChoiceHint) => {
    const rawPath = String(path || '').trim();
    const rawFirst = typeof firstChoiceHint === 'string' ? firstChoiceHint.trim() : '';
    let normalized = rawPath;
    if (rawPath && rawFirst && !rawPath.includes('-') && rawPath.toUpperCase() !== rawFirst.toUpperCase()) {
      normalized = `${rawFirst}-${rawPath}`;
    } else if (!rawPath && rawFirst) {
      normalized = rawFirst;
    }
    const upper = String(normalized || '').toUpperCase();
    const dupMatch = upper.match(/^(1[ABC])-(1[ABC]-2[ABC])$/);
    const deduped = dupMatch ? dupMatch[2] : upper;
    const parts = deduped.split('-');
    const firstChoice = parts[0] || rawFirst.toUpperCase();
    return { firstChoice, secondChoice: deduped };
  }, []);

  const persistBranchingChoice = useCallback((result, { isComplete = true, underMapSnapshot = null } = {}) => {
    if (!onSaveBranchingChoice || !caseNumber) return;
    const rawPath = result?.path || result?.secondChoice || '';
    const rawFirst = result?.firstChoice || '';
    const { firstChoice, secondChoice } = normalizeBranchingPath(rawPath, rawFirst);
    if (!firstChoice || !secondChoice) {
      console.warn('[CaseFileScreen] Branching choice missing normalized keys:', {
        caseNumber,
        rawPath,
        rawFirst,
      });
      return;
    }
    onSaveBranchingChoice(caseNumber, firstChoice, secondChoice, { isComplete, underMapSnapshot });
  }, [onSaveBranchingChoice, caseNumber, normalizeBranchingPath]);

  const handleBranchingComplete = useCallback((result) => {
    setBranchingProgress(result ? { ...result, caseNumber } : result);

    // TRUE INFINITE BRANCHING: Persist the player's actual path through the narrative
    // This enables future content to continue from their actual experience, not the canonical path
    // NARRATIVE-FIRST FLOW: Mark narrative as complete so we can show "Proceed to Puzzle" button
    // Applies to ALL subchapters with branching narrative (including 1A)
    // Note: Prefetch is triggered by onSaveBranchingChoice -> saveBranchingChoiceAndPrefetch
    if (hasBranchingNarrative) {
      setNarrativeComplete(true);
    }

    // Do NOT backfill unpinned Scene 3 fragments here when Choice 2 merely reveals Scene 3:
    // Scene 3's final clues stay uncounted until tapped (and any still-unpinned path fragments
    // backfill cleanly inside backfillRealizedFragments when descending into the Under-Map).
    if (result?.path && !branchingChoiceComplete) {
      clearFirstChoiceDraft(firstChoiceDraftKey);
      persistBranchingChoice(result, { isComplete: true });
    }
  }, [caseNumber, hasBranchingNarrative, persistBranchingChoice, branchingChoiceComplete, firstChoiceDraftKey]);

  const backfillRealizedFragments = useCallback(() => {
    // Lock in ONLY actually-tapped clue labels for this case BEFORE auto-backfilling
    // unpinned realized fragments so Under-Map tool charges & Desk CLUES match player actions 1:1!
    if (caseNumber) {
      const existing = readCasePerkSync(storyCampaign?.startedAt, caseNumber)?.pinnedClueLabels;
      const seen = new Set(
        Array.isArray(existing)
          ? existing.map((l) => String(l || '').trim().toLowerCase()).filter(Boolean)
          : [],
      );
      for (const f of sessionPinnedFragments) {
        const norm = String(f?.label || '').trim().toLowerCase();
        if (norm) seen.add(norm);
      }
      const pinnedList = Array.from(seen);
      const next = writeCasePerk(storyCampaign?.startedAt, caseNumber, {
        pinnedClueLabels: pinnedList,
      });
      if (next) setCasePerks(next);
      syncCampaignPinnedClues(storyCampaign?.startedAt, pinnedList);
    }

    if (typeof onIngestFragments !== "function" || (!sceneFragments.length && !sceneRelations.length)) {
      return;
    }
    const realizedFirst =
      branchingProgress?.firstChoice
      || existingBranchingChoice?.firstChoice
      || hydratedFirstChoiceDraft
      || null;
    const realizedSecond =
      branchingProgress?.path
      || branchingProgress?.secondChoice
      || existingBranchingChoice?.secondChoice
      || null;

    // Build realized prose STRICTLY from segments the player has actually visited so far
    // so untaken sibling-branch clues (e.g. Choice 2A "Third Riser Mark") NEVER leak into the Under-Map!
    let visitedProse = "";
    if (branchingNarrative) {
      if (realizedFirst && realizedSecond) {
        visitedProse = buildRealizedNarrative(branchingNarrative, realizedFirst, realizedSecond);
      } else {
        const parts = [];
        if (branchingNarrative.opening?.text) parts.push(branchingNarrative.opening.text);
        if (realizedFirst && Array.isArray(branchingNarrative.firstChoice?.options)) {
          const normFirst = String(realizedFirst).trim().toUpperCase();
          const chosenFirstOpt = branchingNarrative.firstChoice.options.find(
            (o) => String(o?.key || '').trim().toUpperCase() === normFirst,
          );
          if (chosenFirstOpt?.response) parts.push(chosenFirstOpt.response);
        }
        visitedProse = parts.join('\n\n');
      }
    }

    const pathFragments = branchingNarrative
      ? (visitedProse ? fragmentsOnRealizedPath(sceneFragments, visitedProse) : [])
      : sceneFragments;

    // Filter relations strictly so BOTH endpoints exist on this realized path (or already-collected campaign clues)
    const allowedLabels = new Set();
    const normLabelKey = (s) => String(s || '').trim().toLowerCase();
    for (const f of pathFragments) {
      const k = normLabelKey(f?.label);
      if (k) allowedLabels.add(k);
    }
    for (const f of sessionPinnedFragments) {
      const k = normLabelKey(f?.label);
      if (k) allowedLabels.add(k);
    }
    const existingFrags = Array.isArray(storyCampaign?.underMap?.fragments)
      ? storyCampaign.underMap.fragments
      : [];
    for (const f of existingFrags) {
      const k = normLabelKey(f?.label);
      if (k) allowedLabels.add(k);
    }
    const matchesAllowed = (endpointLabel) => {
      const target = normLabelKey(endpointLabel);
      if (!target) return false;
      if (allowedLabels.has(target)) return true;
      for (const known of allowedLabels) {
        if (known.length >= 4 && (known.includes(target) || target.includes(known))) {
          return true;
        }
      }
      return false;
    };
    const pathRelations = branchingNarrative
      ? sceneRelations.filter((rel) => matchesAllowed(rel?.a) && matchesAllowed(rel?.b))
      : sceneRelations;

    if (pathFragments.length > 0 || pathRelations.length > 0) {
      onIngestFragments(pathFragments, pathRelations, {
        caseNumber,
        chapter: storyMeta?.chapter,
        subchapter: storyMeta?.subchapter,
      });
    }
  }, [
    onIngestFragments,
    sceneFragments,
    sceneRelations,
    branchingNarrative,
    branchingProgress?.firstChoice,
    branchingProgress?.path,
    branchingProgress?.secondChoice,
    existingBranchingChoice?.firstChoice,
    existingBranchingChoice?.secondChoice,
    hydratedFirstChoiceDraft,
    caseNumber,
    storyCampaign?.startedAt,
    storyCampaign?.underMap?.fragments,
    sessionPinnedFragments,
    storyMeta?.chapter,
    storyMeta?.subchapter,
  ]);

  const handleSecondChoice = useCallback((result) => {
    if (!result?.path) return;
    if (caseNumber) {
      const normCn = String(caseNumber).replace(/[-\s]/g, '').toUpperCase();
      const letter = String(result.path).slice(-1).toUpperCase();
      const defaultPrepMap = normCn.endsWith('B')
        ? { A: 'relay_surge', B: 'double_freeze', C: 'purge_ready' }
        : { A: 'bridge', B: 'clear', C: 'purge' };
      const inferredPrep = result.secondPrep || defaultPrepMap[letter] || (normCn.endsWith('B') ? 'relay_surge' : 'bridge');
      const next = writeCasePerk(storyCampaign?.startedAt, caseNumber, { secondPrep: inferredPrep });
      if (next) setCasePerks(next);
    }
    if (branchingChoiceComplete) return;
    clearFirstChoiceDraft(firstChoiceDraftKey);
    persistBranchingChoice(result, { isComplete: false });
  }, [caseNumber, storyCampaign?.startedAt, persistBranchingChoice, branchingChoiceComplete, firstChoiceDraftKey]);

  useEffect(() => {
    if (!branchingProgress?.path) return;
    if (branchingChoiceComplete) return;
    if (branchingProgress?.caseNumber && branchingProgress.caseNumber !== caseNumber) return;
    persistBranchingChoice(branchingProgress, { isComplete: true });
  }, [branchingProgress?.path, branchingProgress?.caseNumber, branchingChoiceComplete, persistBranchingChoice, caseNumber]);

  const handleEvidenceCollected = useCallback((evidence) => {
    setCollectedEvidence(prev => [...prev, evidence]);
  }, []);

  const runEnsureSecondChoice = useCallback((firstChoiceKey) => {
    if (
      typeof onEnsureSecondChoiceResponses !== 'function' ||
      !caseNumber ||
      !branchingNarrative ||
      !firstChoiceKey
    ) {
      return;
    }
    setLazyError(null);
    setLazyLoadingFor(firstChoiceKey);
    Promise.resolve(
      onEnsureSecondChoiceResponses(caseNumber, branchingPathKey, firstChoiceKey, branchingNarrative),
    )
      .then((mergedBN) => {
        if (mergedBN) {
          setLazyBranchingNarrative(mergedBN);
          const refreshed = getStoryEntry(caseNumber, branchingPathKey);
          if (Array.isArray(refreshed?.fragments) && refreshed.fragments.length > 0) {
            setLazyFragments(refreshed.fragments);
          }
        }
      })
      .catch((err) => {
        setLazyError(err?.message || 'The line to Marden went quiet. Check your connection and try again.');
      })
      .finally(() => setLazyLoadingFor(null));
  }, [onEnsureSecondChoiceResponses, caseNumber, branchingNarrative, branchingPathKey]);

  const handleFirstChoice = useCallback((firstChoiceKey, firstApproach = null) => {
    if (firstChoiceKey && firstChoiceDraftKey) {
      writeFirstChoiceDraft(firstChoiceDraftKey, firstChoiceKey);
      setHydratedFirstChoiceDraft(String(firstChoiceKey).trim().toUpperCase());
    }
    if (firstChoiceKey && caseNumber) {
      const normCn = String(caseNumber).replace(/[-\s]/g, '').toUpperCase();
      const letter = String(firstChoiceKey).slice(-1).toUpperCase();
      const defaultMap = normCn.endsWith('B')
        ? { A: 'barricade_breach', B: 'fortified', C: 'stalled' }
        : { A: 'methodical', B: 'bold', C: 'observant' };
      const resolvedApproach = firstApproach || defaultMap[letter] || (normCn.endsWith('B') ? 'barricade_breach' : 'methodical');
      const next = writeCasePerk(storyCampaign?.startedAt, caseNumber, { firstApproach: resolvedApproach });
      if (next) setCasePerks(next);
    }
    if (
      typeof onEnsureSecondChoiceResponses === 'function' &&
      caseNumber &&
      branchingNarrative &&
      isLayer1Partial(branchingNarrative) &&
      secondChoiceResponsesNeeded(branchingNarrative, firstChoiceKey)
    ) {
      runEnsureSecondChoice(firstChoiceKey);
    }
  }, [firstChoiceDraftKey, caseNumber, storyCampaign?.startedAt, onEnsureSecondChoiceResponses, branchingNarrative, runEnsureSecondChoice]);

  const handleRetrySecondChoice = useCallback((firstChoiceKey) => {
    if (!firstChoiceKey) return;
    runEnsureSecondChoice(firstChoiceKey);
  }, [runEnsureSecondChoice]);

  // 1-Tap Detective Deduction ("DEDUCE THE LEAD"): branch-aware (deductionSealed for 1C vs
  // deductionOpened for 1A/1B on 001A), authored per chapter (Gemini), or synthesized cleanly.
  const activeDeduction = useMemo(() => {
    if (!isStoryMode || !hasBranchingNarrative) return null;
    const rf =
      branchingProgress?.firstChoice
      || existingBranchingChoice?.firstChoice
      || hydratedFirstChoiceDraft
      || null;
    const rs =
      branchingProgress?.path
      || branchingProgress?.secondChoice
      || existingBranchingChoice?.secondChoice
      || null;
    const isSealedBranch = String(rf || '').trim().toUpperCase() === '1C';
    const branchAuthored = isSealedBranch
      ? (storyMeta?.deductionSealed || activeCase?.deductionSealed || null)
      : (storyMeta?.deductionOpened || activeCase?.deductionOpened || null);
    const authored = branchAuthored || storyMeta?.deduction || activeCase?.deduction || null;
    if (authored && authored.prompt && Array.isArray(authored.options) && authored.options.length >= 2) {
      return {
        prompt: String(authored.prompt).trim(),
        bonusTool: TOOL_IDS.includes(authored.bonusTool) ? authored.bonusTool : 'bridge',
        options: authored.options.map((opt, idx) => ({
          id: String(opt.id || `opt_${idx}`),
          label: String(opt.label || '').trim(),
          correct: Boolean(opt.correct),
          reaction: String(opt.reaction || '').trim(),
        })).filter((o) => o.label),
      };
    }
    const realized = branchingNarrative && rf && rs
      ? buildRealizedNarrative(branchingNarrative, rf, rs)
      : (branchingNarrative?.opening?.text || '');
    return buildFallbackDeduction(caseNumber, sceneFragments, sceneRelations, realized);
  }, [
    isStoryMode,
    hasBranchingNarrative,
    storyMeta?.deductionOpened,
    storyMeta?.deductionSealed,
    storyMeta?.deduction,
    activeCase?.deductionOpened,
    activeCase?.deductionSealed,
    activeCase?.deduction,
    branchingProgress?.firstChoice,
    branchingProgress?.path,
    branchingProgress?.secondChoice,
    existingBranchingChoice?.firstChoice,
    existingBranchingChoice?.secondChoice,
    hydratedFirstChoiceDraft,
    branchingNarrative,
    caseNumber,
    sceneFragments,
    sceneRelations,
  ]);

  const handleSelectDeduction = useCallback((option) => {
    if (!option || !activeDeduction || selectedDeductionId) return;
    setSelectedDeductionId(option.id);
    const isRight = Boolean(option.correct);
    const earnedTool = isRight ? (activeDeduction.bonusTool || 'bridge') : null;
    if (isRight) {
      triggerSuccess();
    } else {
      triggerSelection();
    }
    if (caseNumber) {
      const next = writeCasePerk(storyCampaign?.startedAt, caseNumber, {
        selectedDeductionId: option.id,
        deductionSolved: isRight,
        deductionBonusTool: earnedTool,
      });
      if (next) setCasePerks(next);
      if (typeof updateProgress === 'function') {
        updateProgress((prev) => {
          const prevCampaign = prev?.storyCampaign || {};
          const prevMap = prevCampaign.deductionsByCase || {};
          return {
            ...prev,
            storyCampaign: {
              ...prevCampaign,
              deductionsByCase: {
                ...prevMap,
                [caseNumber]: { solved: isRight, bonusTool: earnedTool },
              },
            },
          };
        });
      }
    }
    // Smoothly scroll Descend into the Under-Map CTA straight into view after a brief layout tick
    setTimeout(() => {
      scrollRef.current?.scrollToEnd?.({ animated: !reducedMotion });
    }, 120);
  }, [activeDeduction, selectedDeductionId, caseNumber, storyCampaign?.startedAt, updateProgress, reducedMotion]);

  // Legacy linear narrative (for Chapter 1 or fallback)
  const narrative = useMemo(() => {
    // If we have branching narrative, skip legacy processing
    if (hasBranchingNarrative) return [];

    const metaNarrative = storyMeta?.narrative;
    if (Array.isArray(metaNarrative)) return metaNarrative.filter(Boolean);
    if (typeof metaNarrative === "string" && metaNarrative.trim()) return [metaNarrative];
    if (Array.isArray(activeCase?.narrative)) {
      const original = activeCase.narrative.filter(Boolean);

      if (original.length > 0 && activeCase.board?.outlierWords?.length > 0) {
        const outliers = activeCase.board.outlierWords.slice(0, 4).join(". ");

        // Check for {puzzle_callback} placeholder
        if (original[0].includes("{puzzle_callback}")) {
           const updatedFirstPage = original[0].replace("{puzzle_callback}", outliers);
           return [updatedFirstPage, ...original.slice(1)];
        }

        // Fallback: Prepend if no placeholder found
        const intro = `INTEL LOG: ${outliers}. The pattern was undeniable.\n\n`;
        return [intro + original[0], ...original.slice(1)];
      }
      return original;
    }
    if (typeof activeCase?.narrative === "string" && activeCase.narrative.trim()) return [activeCase.narrative];
    return [];
  }, [storyMeta, activeCase?.narrative, activeCase?.board?.outlierWords, hasBranchingNarrative]);

  // Calculate pagination parameters based on actual page dimensions and typography.
  // This uses line-based pagination to prevent text cutoff at the bottom of pages.
  const pageHeight = Math.round(moderateScale(compact ? 450 : 540));

  const sectionPaddingH = scaleSpacing(compact ? SPACING.xs : SPACING.sm);
  const pagePaddingH = scaleSpacing(compact ? SPACING.sm : SPACING.md);
  const pagePaddingV = scaleSpacing(compact ? SPACING.sm : SPACING.md);
  const totalHorizontalPadding = (20 + sectionPaddingH + pagePaddingH) * 2;
  const estimatedPageWidth = Math.max(200, screenWidth - totalHorizontalPadding);

  const paginationParams = useMemo(() => calculatePaginationParams({
    pageHeight,
    pageWidth: estimatedPageWidth,
    fontSize: narrativeSize,
    lineHeight: narrativeLineHeight,
    verticalPadding: pagePaddingV * 2, // top + bottom padding
    labelHeight: 24, // Journal entry label height (tighter)
    bottomReserved: scaleSpacing(SPACING.lg) + 20, // Page stamp area (reduced for better fill)
  }), [pageHeight, estimatedPageWidth, narrativeSize, narrativeLineHeight, pagePaddingV, scaleSpacing]);

  const narrativePages = useMemo(
    () => paginateNarrativeSegments(narrative, paginationParams),
    [narrative, paginationParams]
  );

  // Game State Logic
  // Decision data can be:
  // - `activeCase.storyDecision` (injected by caseMerger after looking up pathDecisions)
  // - `storyMeta.decision` (legacy single decision)
  // - `storyMeta.pathDecisions` (new: 9 decisions keyed by branching narrative ending path)
  //
  // For subchapter C, we want the decision options to reflect the *player's realized path*
  // through the branching narrative immediately after the second choice is made, even before
  // persistence updates propagate back into `activeCase`.
  const resolvedBranchingPath = useMemo(() => {
    const fromSession = typeof branchingProgress?.path === 'string' && branchingProgress.path
      ? branchingProgress.path
      : null;
    const fromStored = typeof existingBranchingChoice?.secondChoice === 'string' && existingBranchingChoice.secondChoice
      ? existingBranchingChoice.secondChoice
      : null;
    return fromSession || fromStored || null;
  }, [branchingProgress?.path, existingBranchingChoice?.secondChoice]);

  const storyDecision = useMemo(() => resolveStoryDecision({
    activeCaseStoryDecision: activeCase?.storyDecision,
    metaDecision: storyMeta?.decision,
    metaPathDecisions: storyMeta?.pathDecisions,
    subchapterLetter,
    branchingPath: resolvedBranchingPath,
  }), [
    activeCase?.storyDecision,
    storyMeta?.decision,
    storyMeta?.pathDecisions,
    subchapterLetter,
    resolvedBranchingPath,
  ]);
  const awaitingDecision = Boolean(storyDecision && storyCampaign?.awaitingDecision && storyCampaign?.pendingDecisionCase === caseNumber);
  const dailyPacingEnabled = Boolean(gameProgress?.settings?.dailyPacingEnabled);
  const fullUnlockOwned = hasFullUnlock(gameProgress);
  const unlockMs = storyUnlockAt ? new Date(storyUnlockAt).getTime() : 0;
  const storyLocked = Boolean(
    !awaitingDecision &&
    dailyPacingEnabled &&
    !fullUnlockOwned &&
    Number.isFinite(unlockMs) &&
    unlockMs > Date.now(),
  );
  const storyActiveCaseNumber = storyCampaign?.activeCaseNumber;
  const completedCaseNumbers = storyCampaign?.completedCaseNumbers || [];
  const isCaseSolved = isStoryMode
    ? completedCaseNumbers.includes(activeCase?.caseNumber)
    : (completedCaseNumbers.includes(activeCase?.caseNumber) || solvedCaseIds.includes(activeCase?.id));

  const pendingStoryAdvance = Boolean(!awaitingDecision && storyActiveCaseNumber && caseNumber && storyActiveCaseNumber !== caseNumber);

  // NARRATIVE-FIRST FLOW: For C subchapters, check if pre-decision has already been made
  // (Moved up to support puzzlePhasePending calculation)
  // LOCAL STATE FIX: Also check localPreDecisionKey for immediate feedback before prop propagates
  const preDecision = storyCampaign?.preDecision;
  const hasPreDecision = (preDecision && preDecision.caseNumber === caseNumber) ||
                         (localPreDecisionKey && isSubchapterC);

  // NARRATIVE-FIRST FIX: Check if puzzle phase is active (narrative complete but puzzle not solved)
  // For A/B subchapters: puzzle is pending after narrative is read
  // For C subchapters: puzzle is pending after decision is made
  const narrativeReadyForPuzzleCheck = narrativeComplete || branchingChoiceComplete;
  const puzzlePhasePending = !isCaseSolved && (
    (isSubchapterC && hasPreDecision) ||
    (!isSubchapterC && narrativeReadyForPuzzleCheck)
  );

  // Check if narrative is currently in progress (not yet complete)
  const hasNarrative = hasBranchingNarrative || narrativePages.length > 0;
  const narrativeInProgress = Boolean(hasNarrative && !narrativeComplete && !branchingChoiceComplete);
  const hideContinueInvestigationCTA = narrativeInProgress || puzzlePhasePending;

  // Don't show "Continue Investigation" if:
  // - Puzzle is pending (narrative done, puzzle not done)
  // - Narrative is in progress (still reading)
  const showNextBriefingCTA = Boolean((pendingStoryAdvance || isCaseSolved) && typeof onContinueStory === "function" && !storyLocked && !awaitingDecision && !hideContinueInvestigationCTA);

  // A scene with no prose at all is a failed generation, whatever the campaign
  // state says. The retry CTA above is gated on a solved / pending-advance
  // state that this path never reaches, so the player was left on a case file
  // with the placeholder title, an empty page, and nothing to tap.
  const showGenerationFailure = Boolean(
    isStoryMode && !hasNarrative && !isGenerating && typeof onContinueStory === 'function',
  );
  const nextStoryLabel = storyCampaign?.chapter != null && storyCampaign?.subchapter != null 
    ? `Chapter ${storyCampaign.chapter}.${storyCampaign.subchapter}` 
    : "the next chapter";
    
  const decisionChoice = Array.isArray(storyCampaign?.choiceHistory)
    ? storyCampaign.choiceHistory.find((entry) => entry.caseNumber === caseNumber)
    : null;
  const lastDecision = storyCampaign?.lastDecision;
  const showDecision = Boolean(storyDecision);
  const selectedOptionKey = decisionChoice?.optionKey || (lastDecision?.caseNumber === caseNumber ? lastDecision.optionKey : null);

  const decisionOptions = useMemo(() => decisionOptionsFrom(storyDecision), [storyDecision]);
  // Forwarded to the Theory climax, which is the only screen that renders it
  // (the decision panel that used to read it is hidden at the climax).
  const decisionIntro = useMemo(() => decisionIntroFrom(storyDecision), [storyDecision]);

  const subchapterIndex = Number(storyMeta?.subchapter);
  const isThirdSubchapter = subchapterIndex === 3;

  // NARRATIVE-FIRST FLOW: Skip gating if player already read the narrative before the puzzle
  // For dynamic chapters: existingBranchingChoice means narrative was completed
  // For all chapters: isCaseSolved means they've returned after solving the puzzle
  const narrativeAlreadyRead = Boolean(branchingChoiceComplete) || isCaseSolved;
  const shouldGateDecisionPanel = awaitingDecision && isThirdSubchapter && !narrativeAlreadyRead;
  const [decisionPanelRevealed, setDecisionPanelRevealed] = useState(!shouldGateDecisionPanel);

  useEffect(() => {
    if (!shouldGateDecisionPanel) {
      setDecisionPanelRevealed(true);
    }
  }, [shouldGateDecisionPanel]);

  const handleRevealDecisionPanel = useCallback(() => {
    if (!showDecision || decisionPanelRevealed) return;
    setDecisionPanelRevealed(true);
    requestAnimationFrame(() => {
      if (scrollRef.current?.scrollToEnd) {
        scrollRef.current.scrollToEnd({ animated: true });
      }
    });
    triggerSelection();
  }, [decisionPanelRevealed, showDecision]);

  // Include pre-decision as a "locked" decision for display purposes
  // (preDecision and hasPreDecision are now defined earlier to support puzzlePhasePending)
  const hasLockedDecision = Boolean(
    (!awaitingDecision && selectedOptionKey && lastDecision?.caseNumber === caseNumber) ||
    hasPreDecision
  );
  const showDecisionPrompt = !isTheoryClimax && showDecision && shouldGateDecisionPanel && !decisionPanelRevealed;
  const showDecisionPanel = !isTheoryClimax && decisionPanelRevealed && (showDecision || hasLockedDecision);

  // Show decision options when:
  // 1. Normal flow: awaitingDecision is true (after puzzle solved), OR
  // 2. Narrative-first C subchapter: before puzzle, but ONLY after branching narrative is complete
  //    (existingBranchingChoice means player has made both sets of branching choices)
  // 3. For Chapter 1 (no branching narrative): show when in story mode C subchapter before puzzle
  const branchingProgressForCase = branchingProgress && (
    !branchingProgress.caseNumber || branchingProgress.caseNumber === caseNumber
  );
  const branchingDecisionReady = hasBranchingNarrative
    ? Boolean(branchingChoiceComplete) || Boolean(branchingProgressForCase) || narrativeComplete
    : true;
  const showDecisionOptions = !isTheoryClimax && showDecision && (
    awaitingDecision ||
    (isStoryMode && isSubchapterC && !isCaseSolved && !hasPreDecision && (
      branchingDecisionReady
    ))
  );

  const [localSelection, setLocalSelection] = useState(selectedOptionKey);
  useEffect(() => { setLocalSelection(selectedOptionKey); }, [selectedOptionKey]);
  // Include pre-decision in resolved selection (using local state for immediate feedback)
  const resolvedSelectionKey = localSelection || selectedOptionKey ||
    (preDecision?.caseNumber === caseNumber ? preDecision.optionKey : null) ||
    (localPreDecisionKey && isSubchapterC ? localPreDecisionKey : null);
  
  const selectedOptionDetails = useMemo(() => decisionOptions.find((o) => o.key === resolvedSelectionKey) || null, [decisionOptions, resolvedSelectionKey]);
  const [lockedOptionSnapshot, setLockedOptionSnapshot] = useState(null);
  
  useEffect(() => { setLockedOptionSnapshot(null); }, [caseNumber]);
  useEffect(() => {
    if (resolvedSelectionKey && selectedOptionDetails) {
      setLockedOptionSnapshot({
        key: resolvedSelectionKey,
        title: selectedOptionDetails.title,
        consequence: selectedOptionDetails.consequence,
        focus: selectedOptionDetails.focus,
        stats: selectedOptionDetails.stats,
        outcome: selectedOptionDetails.outcome,
      });
    }
  }, [resolvedSelectionKey, selectedOptionDetails]);
  
  const summaryOptionDetails = selectedOptionDetails || lockedOptionSnapshot;
  const showGoHomeButton = Boolean(isThirdSubchapter && resolvedSelectionKey && typeof onReturnHome === "function" && !storyLocked);

  // Animation Refs
  const [celebrationActive, setCelebrationActive] = useState(false);
  const lockCelebrationScale = useRef(new Animated.Value(0.9)).current;
  const lockCelebrationOpacity = useRef(new Animated.Value(0)).current;
  const lockCelebrationKeyRef = useRef(null);

  // Effects for animations
  useEffect(() => {
    if (!hasLockedDecision || !lastDecision || lastDecision.caseNumber !== caseNumber) {
      if (!hasLockedDecision) {
        lockCelebrationKeyRef.current = null;
        lockCelebrationOpacity.setValue(0);
        lockCelebrationScale.setValue(0.9);
      }
      return undefined;
    }
    const celebrationKey = `${lastDecision.caseNumber}-${lastDecision.optionKey}-${lastDecision.selectedAt || "recent"}`;
    if (reducedMotion || lockCelebrationKeyRef.current === celebrationKey) {
      lockCelebrationKeyRef.current = celebrationKey;
      lockCelebrationOpacity.setValue(1);
      lockCelebrationScale.setValue(1);
      return undefined;
    }
    lockCelebrationKeyRef.current = celebrationKey;
    lockCelebrationScale.setValue(0.85);
    lockCelebrationOpacity.setValue(0);
    const anim = Animated.parallel([
      Animated.sequence([
        Animated.spring(lockCelebrationScale, { toValue: 1.08, friction: 6, tension: 120, useNativeDriver: true }),
        Animated.spring(lockCelebrationScale, { toValue: 1, friction: 7, tension: 80, useNativeDriver: true }),
      ]),
      Animated.timing(lockCelebrationOpacity, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [caseNumber, hasLockedDecision, lastDecision, lockCelebrationOpacity, lockCelebrationScale, reducedMotion]);

  const choiceStatusText = awaitingDecision
    ? "Choose the reading that branches this subchapter."
    : resolvedSelectionKey
    ? "Branch locked."
    : "Waiting on Marden.";
  const choiceStatusSubtext = awaitingDecision
    ? "Your selection rewrites the third subchapter."
    : summaryOptionDetails && resolvedSelectionKey
    ? `Option ${resolvedSelectionKey} • ${summaryOptionDetails.title || "Recorded choice"}`
    : null;

  const storyPromptConfig = useMemo(() => {
    if (!isStoryMode) return null;

    // NARRATIVE-FIRST FLOW: After narrative complete, show "Proceed to Evidence Board"
    // This gives the LLM time to generate next content while player solves the puzzle
    // Applies to ALL chapters (including Chapter 1 static content)
    const narrativeReadyForPuzzle = narrativeComplete || branchingChoiceComplete;

    // For C subchapters: Only show "Solve Puzzle" AFTER decision is made (hasPreDecision)
    // For A/B subchapters: Show "Solve Puzzle" after narrative is complete
    if (!isCaseSolved && typeof onProceedToPuzzle === "function") {
      if (isSubchapterC) {
        // C climax: once the scene is read, go form your theory. The chapter
        // decision IS the belief committed on the Theory screen (no separate
        // inline decision), so we surface the CTA after the narrative is complete.
        if (isTheoryClimax) {
          if (narrativeReadyForPuzzle) {
            return {
              title: "The Threshold",
              body: "You have the signs in front of you. Commit the theory Marden must answer next.",
              hint: "Your belief decides what the city reveals in the next chapter.",
              actionLabel: puzzleActionLabel,
              actionIcon: <MaterialCommunityIcons name="eye-circle-outline" size={18} color="#2a120c" />,
              // Pass the resolved belief options so the Theory climax presents them.
              onPress: () => {
                backfillRealizedFragments();
                onProceedToPuzzle(decisionOptions, decisionIntro);
              },
            };
          }
          // Still reading: no CTA yet.
        } else if (hasPreDecision) {
          // Legacy/non-theory C beat: decision already made on this screen.
          return {
            title: "Path Chosen",
            body: "Your decision is sealed. Open the Under-Map to see what shifts.",
            hint: "Linking clues completes this chapter.",
            actionLabel: puzzleActionLabel,
            actionIcon: <MaterialCommunityIcons name="arrow-right" size={18} color="#2a120c" />,
            onPress: () => {
              backfillRealizedFragments();
              onProceedToPuzzle();
            },
          };
        }
      } else if (narrativeReadyForPuzzle) {
        // A/B subchapter: Show puzzle after narrative is complete (branching choices made)
        const connectBeat = puzzleMode === PUZZLE_MODE.CONNECT;
        return {
          title: connectBeat
            ? "The Under-Map Stirs"
            : puzzleMode === PUZZLE_MODE.LOGIC
              ? "Logic Grid Ready"
              : "Evidence Board Ready",
          body: connectBeat
            ? "You pulled clues from the scene. Link pairs on the Under-Map to uncover what hides beneath Marden."
            : puzzleMode === PUZZLE_MODE.LOGIC
              ? "The narrative threads are woven. Solve the logic grid to unlock your next move."
              : "The narrative threads are woven. Untangle the evidence to unlock your next move.",
          hint: connectBeat
            ? "Link at least one pair of clues to advance the story."
            : "Solve the puzzle to continue the investigation.",
          actionLabel: puzzleActionLabel,
          actionIcon: <MaterialCommunityIcons name={connectBeat ? "vector-link" : "arrow-right"} size={18} color="#2a120c" />,
          onPress: () => {
            backfillRealizedFragments();
            onProceedToPuzzle();
          },
        };
      }
    }

    if (pendingStoryAdvance && !showNextBriefingCTA && !storyLocked && !hideContinueInvestigationCTA) {
      return {
        title: "Next Chapter Ready",
        body: `${nextStoryLabel} is waiting under the city.`,
        hint: "Continue when you're ready to follow the map deeper.",
        actionLabel: "Continue Investigation",
        actionIcon: <MaterialCommunityIcons name="arrow-right" size={18} color="#2a120c" />,
        onPress: typeof onContinueStory === "function" ? onContinueStory : null,
      };
    }
    if (isThirdSubchapter && storyLocked) {
      return {
        title: "Chapter Locked",
        body: "You've completed all three parts. Marden needs time to answer.",
        hint: countdown ? `Unlocks in ${countdown}` : "Unlock window opens soon.",
        actionLabel: "Return Home",
        actionIcon: <MaterialCommunityIcons name="home-outline" size={18} color="#2a120c" />,
        onPress: typeof onReturnHome === "function" ? onReturnHome : null,
      };
    }
    return null;
  }, [countdown, isStoryMode, isThirdSubchapter, nextStoryLabel, onContinueStory, onReturnHome, pendingStoryAdvance, showNextBriefingCTA, storyLocked, isSubchapterC, isTheoryClimax, decisionOptions, decisionIntro, narrativeComplete, branchingChoiceComplete, isCaseSolved, onProceedToPuzzle, backfillRealizedFragments, hasPreDecision, puzzleMode, puzzleActionLabel, hideContinueInvestigationCTA]);

  const handleSelectOption = useCallback((option) => {
    if (!option) return;
    // Allow selection for both normal flow (awaitingDecision) and pre-puzzle C subchapter flow
    const canSelect = awaitingDecision || (isStoryMode && isSubchapterC && !isCaseSolved && !hasPreDecision);
    if (!canSelect) return;
    setLocalSelection(option.key);
    triggerSelection();
  }, [awaitingDecision, isStoryMode, isSubchapterC, isCaseSolved, hasPreDecision]);

  const handleConfirmOption = useCallback((optionKey) => {
    if (!optionKey || !caseNumber) return;

    // Get the selected option details for the pre-decision
    const selectedOption = decisionOptions.find(opt => opt.key === optionKey);

    // NARRATIVE-FIRST FLOW: For C subchapters before puzzle, use pre-puzzle decision
    if (!awaitingDecision && isStoryMode && isSubchapterC && !isCaseSolved && onSelectDecisionBeforePuzzle) {
      console.log(`[CaseFileScreen] Pre-puzzle decision for ${caseNumber}: Option ${optionKey}`);
      // LOCAL STATE FIX: Set local tracking BEFORE calling the prop function
      // This ensures the UI updates immediately, even before the storyCampaign prop propagates
      setLocalPreDecisionKey(optionKey);
      // STALE STATE FIX: Pass caseNumber explicitly to avoid race conditions with storyCampaign state
      onSelectDecisionBeforePuzzle(optionKey, selectedOption || {}, caseNumber);
      setCelebrationActive(true);
      triggerSuccess();
      return;
    }

    // Normal flow: after puzzle solved
    if (!awaitingDecision || !onSelectDecision) return;
    onSelectDecision(optionKey);
    setCelebrationActive(true);
    triggerSuccess();
  }, [awaitingDecision, caseNumber, onSelectDecision, onSelectDecisionBeforePuzzle, isStoryMode, isSubchapterC, isCaseSolved, decisionOptions]);

  const lockedDecisionMeta = useMemo(() => {
    if (!hasLockedDecision || !lastDecision) return null;
    return {
      optionKey: resolvedSelectionKey,
      pathKey: lastDecision.nextPathKey || null,
      nextChapter: lastDecision.nextChapter || null,
      lockedAt: lastDecision.selectedAt || null,
    };
  }, [hasLockedDecision, lastDecision, resolvedSelectionKey]);

  const lockedDecisionTimestamp = useMemo(() => {
    if (!lockedDecisionMeta?.lockedAt) return null;
    try { return new Date(lockedDecisionMeta.lockedAt).toLocaleString(); } catch (error) { return null; }
  }, [lockedDecisionMeta?.lockedAt]);

  const handleNextCaseRibbonPress = useCallback(() => {
    triggerSelection();
    onContinueStory?.();
  }, [onContinueStory]);

  const nextCaseButtonEnabled = Boolean(pendingStoryAdvance && !countdown && typeof onContinueStory === "function");
  const showUnlockRibbon = !isStoryMode || storyLocked || nextCaseButtonEnabled;
  const showFooterRow = !showNextBriefingCTA && (showUnlockRibbon || showGoHomeButton);
  
  const unlockLabel = countdown
    ? storyLocked ? 'Next chapter unlocks in' : 'Next case unlocks in'
    : storyLocked ? 'Next chapter unlocks' : 'Next case unlocks';
  // The cadence is 6h (chapters 3-5) then 12h. This said "After 24 hours",
  // a number the game has never used, on the one screen a waiting player reads.
  const gateNextChapter = Number(String(caseNumber || '001A').slice(0, 3)) + 1;
  const gateHours = Math.round(
    (gateNextChapter >= LONG_GATE_CHAPTER ? CHAPTER_UNLOCK_DELAY_MS : EARLY_CHAPTER_UNLOCK_DELAY_MS) / 3600000,
  );
  const unlockValue = countdown || (storyLocked ? `About ${gateHours} hours` : 'At dawn');
  const footerRibbonStyle = {
      borderRadius: scaleRadius(RADIUS.md),
      paddingHorizontal: scaleSpacing(compact ? SPACING.sm : SPACING.md),
      paddingVertical: scaleSpacing(compact ? SPACING.xs : SPACING.sm),
      borderColor: palette.border,
      backgroundColor: palette.metricBackground,
  };

  const topInset = Math.max(insets?.top || 0, 12);
  const bottomInset = Math.max(insets?.bottom || 0, 20);
  const caseDisplayCode = useMemo(() => {
    const raw = String(caseNumber || '001A').toUpperCase();
    const ch = String(chapter || parseInt(raw.slice(0, 3), 10) || 1).padStart(2, '0');
    const ltr = raw.slice(3, 4) || 'A';
    return `ISSUE ${ch} · PART ${ltr}`;
  }, [caseNumber, chapter]);

  const previewUnderMap = useMemo(() => {
    const baseMap = storyCampaign?.underMap || {};
    const baseFrags = Array.isArray(baseMap.fragments) ? baseMap.fragments : [];
    const seenKeys = new Set();
    const mergedFrags = [];
    for (const frag of [...baseFrags, ...sessionPinnedFragments]) {
      if (!frag) continue;
      const key = String(frag.label || frag.phrase || frag.id || '').trim().toLowerCase();
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      mergedFrags.push(frag);
    }
    return {
      ...baseMap,
      fragments: mergedFrags,
    };
  }, [storyCampaign?.underMap, sessionPinnedFragments]);

  const dailyBonus = useMemo(
    () => (
      dailyBonusConsumedToday
        ? 0
        : Math.max(pendingProbeBonus(storyCampaign?.underMap), dailyCompletedToday ? 1 : 0)
    ),
    [storyCampaign?.underMap, dailyBonusConsumedToday, dailyCompletedToday],
  );

  const activeStoryEdge = casePerks?.firstApproach || null;
  const activeStoryPrep = casePerks?.secondPrep || null;
  const activeDeductionBonusTool = casePerks?.deductionSolved ? (casePerks.deductionBonusTool || null) : null;
  const activePinnedLabelsForCase = useMemo(() => {
    if (!Array.isArray(casePerks?.pinnedClueLabels)) return null;
    const seen = new Set(
      casePerks.pinnedClueLabels
        .map((l) => String(l || '').trim().toLowerCase())
        .filter(Boolean),
    );
    for (const f of sessionPinnedFragments) {
      const norm = String(f?.label || '').trim().toLowerCase();
      if (norm) seen.add(norm);
    }
    return Array.from(seen);
  }, [casePerks?.pinnedClueLabels, sessionPinnedFragments]);

  const canDescend = Boolean(narrativeComplete || branchingChoiceComplete);
  const isFullDossierFound = Boolean(
    canDescend
    && (
      casePerks?.allCluesFound
      || (anomalyProgress.total >= 5 && anomalyProgress.found >= anomalyProgress.total)
    ),
  );

  useEffect(() => {
    if (!caseNumber || !canDescend || casePerks?.allCluesFound) return;
    if (anomalyProgress.total >= 5 && anomalyProgress.found >= anomalyProgress.total) {
      const next = writeCasePerk(storyCampaign?.startedAt, caseNumber, { allCluesFound: true });
      if (next) setCasePerks(next);
    }
  }, [caseNumber, canDescend, casePerks?.allCluesFound, anomalyProgress.total, anomalyProgress.found, storyCampaign?.startedAt]);

  // Use applyFloor: false on CaseFileScreen so tapping Clue #1 (e.g. +1 FREEZE) displays
  // FREEZE 1/1 ONLY — never spawning a phantom PURGE 1! Also reflects Choice perks + Deduction + Full Dossier bonus 1:1.
  const toolDetails = useMemo(
    () => computeCaseToolDetails(previewUnderMap, {
      dailyBonus,
      mode: 'story',
      caseNumber: caseNumber || null,
      applyFloor: false,
      storyEdge: activeStoryEdge,
      storyPrep: activeStoryPrep,
      deductionBonusTool: activeDeductionBonusTool,
      pinnedLabels: activePinnedLabelsForCase,
      allCluesFound: isFullDossierFound,
      dossierLockedReady: canDescend,
    }),
    [
      previewUnderMap,
      dailyBonus,
      caseNumber,
      activeStoryEdge,
      activeStoryPrep,
      activeDeductionBonusTool,
      activePinnedLabelsForCase,
      isFullDossierFound,
      canDescend,
    ],
  );

  const previewLoadout = toolDetails.tools;
  const clueKindCounts = useMemo(() => ({
    symbol: toolDetails.rawEarned?.bridge || 0,
    place: toolDetails.rawEarned?.clear || 0,
    person: toolDetails.rawEarned?.freeze || 0,
    phenomenon: toolDetails.rawEarned?.purge || 0,
  }), [toolDetails.rawEarned]);

  // Fire a crisp 260ms scale/glow pulse on any tool pill whose charge just increased
  useEffect(() => {
    const prev = prevLoadoutRef.current;
    prevLoadoutRef.current = { ...previewLoadout };
    if (!prev || reducedMotion) return;
    for (const id of TOOL_IDS) {
      if ((previewLoadout[id] || 0) > (prev[id] || 0)) {
        const animVal = pillPulseAnimsRef.current[id];
        if (animVal) {
          animVal.setValue(1);
          Animated.sequence([
            Animated.timing(animVal, {
              toValue: 1.12,
              duration: 130,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(animVal, {
              toValue: 1,
              duration: 130,
              easing: Easing.inOut(Easing.quad),
              useNativeDriver: true,
            }),
          ]).start();
        }
      }
    }
  }, [previewLoadout, reducedMotion]);

  // Compute exact primary / smart-overflow / Clue 5+ bonus relay / Full Dossier grant via single source of truth
  const resolveClueToolFeedback = useCallback((detail) => {
    if (!detail?.isFragment) {
      return {
        overflowTool: null,
        toolMaxed: false,
        allClueToolsFull: false,
        bonusRelayFromClues: false,
        isFirstBonusRelayClue: false,
        fullDossierBonusTool: null,
        capForTool: STORY_TOOL_CLUE_CAP,
      };
    }
    const fragLabel = detail.evidenceCard || detail.phrase || '';
    const willCompleteDossier = Boolean(
      canDescend
      && !detail.isRevealed
      && anomalyProgress.total >= 5
      && (anomalyProgress.found + 1) >= anomalyProgress.total,
    );
    const grant = getFragmentToolGrant(
      previewUnderMap,
      {
        label: fragLabel,
        kind: detail.kind || 'phenomenon',
        phrase: detail.phrase,
        caseNumber: caseNumber || null,
        lastCaseNumber: caseNumber || null,
        discoveredInCases: caseNumber ? [caseNumber] : [],
      },
      {
        dailyBonus,
        caseNumber: caseNumber || null,
        mode: 'story',
        applyFloor: false,
        storyEdge: activeStoryEdge,
        storyPrep: activeStoryPrep,
        deductionBonusTool: activeDeductionBonusTool,
        pinnedLabels: activePinnedLabelsForCase,
        allCluesFound: isFullDossierFound || willCompleteDossier,
        dossierLockedReady: canDescend,
      },
    );
    if (!grant) {
      return {
        overflowTool: null,
        toolMaxed: false,
        allClueToolsFull: false,
        bonusRelayFromClues: false,
        isFirstBonusRelayClue: false,
        isFullDossierBonus: false,
        isFinalSceneOpen: canDescend,
        remainingForDossier: 0,
        fullDossierBonusTool: null,
        capForTool: STORY_TOOL_CLUE_CAP,
      };
    }
    const allFull = Boolean(grant.allClueToolsFull || grant.capped);
    const nextFoundCount = detail.isRevealed ? anomalyProgress.found : (anomalyProgress.found + 1);
    const remainingAfterTap = canDescend && anomalyProgress.total > 0
      ? Math.max(0, anomalyProgress.total - nextFoundCount)
      : 0;
    return {
      overflowTool: grant.wasOverflow ? grant.grantedToolId : null,
      toolMaxed: Boolean(grant.capped),
      allClueToolsFull: allFull,
      bonusRelayFromClues: Boolean(willCompleteDossier),
      isFirstBonusRelayClue: false,
      isFullDossierBonus: Boolean(willCompleteDossier),
      isFinalSceneOpen: canDescend,
      remainingForDossier: willCompleteDossier ? 0 : remainingAfterTap,
      fullDossierBonusTool: null,
      capForTool: grant.capForTool || STORY_TOOL_CLUE_CAP,
    };
  }, [
    previewUnderMap,
    dailyBonus,
    caseNumber,
    activeStoryEdge,
    activeStoryPrep,
    activeDeductionBonusTool,
    activePinnedLabelsForCase,
    isFullDossierFound,
    canDescend,
    anomalyProgress.found,
    anomalyProgress.total,
  ]);

  const handleFieldInterceptComplete = useCallback(() => {
    if (!caseNumber) return;
    const next = writeCasePerk(storyCampaign?.startedAt, caseNumber, {
      fieldInterceptEarned: true,
    });
    if (next) setCasePerks(next);
  }, [caseNumber, storyCampaign?.startedAt]);

  const casePinnedCount = toolDetails.caseFragmentCount || 0;
  const remainingCluesInChapter = anomalyProgress.total > 0
    ? Math.max(0, anomalyProgress.total - anomalyProgress.found)
    : 0;
  const bankedNonToolPerks = useMemo(() => {
    const out = [];
    const edgeKey = String(activeStoryEdge || '').toLowerCase();
    const prepKey = String(activeStoryPrep || '').toLowerCase();
    if (edgeKey === 'methodical') out.push('+1 SIGNAL RELAY');
    else if (edgeKey === 'observant') out.push('BREACH DELAYED');
    else if (edgeKey === 'stalled') out.push('1 BREACH DELAYED');
    else if (edgeKey === 'barricade_breach') out.push('-2 BARRICADES');
    if (prepKey === 'relay_surge') out.push('RELAY SURGE +2');
    if (casePerks?.fieldInterceptEarned) out.push('FIELD INTERCEPT · +1 RELAY');
    return out;
  }, [activeStoryEdge, activeStoryPrep, casePerks?.fieldInterceptEarned]);
  const chargedToolsCount = useMemo(
    () => TOOL_IDS.filter((id) => (previewLoadout[id] || 0) > 0).length,
    [previewLoadout],
  );
  const hasEnteredUnderMap = Boolean(
    hasRevealedNodes
    || gameProgress?.seenLessons?.underMapBriefing
    || chapter > 1
    || (subchapterLetter && subchapterLetter !== 'A'),
  );
  const normCaseNumberUpper = String(caseNumber || '').replace(/[-\s]/g, '').toUpperCase();
  const isPartCTheory = normCaseNumberUpper.endsWith('C');

  // Progressive S03 onboarding on Case 001A: show a same-height Investigation Strip with
  // 4 colored clue-type dots until the inline 3x3 micro-map is solved or Scene 2 opens (0px shift, zero premature jargon!).
  const showS03InvestigationStrip = Boolean(
    normCaseNumberUpper === '001A'
    && !hasEnteredUnderMap
    && !sealMicroMapSolved
    && !branchingProgress?.firstChoice
    && !existingBranchingChoice?.firstChoice
    && !hydratedFirstChoiceDraft
    && !branchingChoiceComplete
    && dailyBonus === 0,
  );
  const showToolPills = Boolean(!isPartCTheory && !showS03InvestigationStrip);

  // Hide Under-Map tool strip cleanly on Part C (Theory Board chapters)
  const showUnderMapStrip = Boolean(
    isStoryMode
    && hasBranchingNarrative
    && !isCaseSolved
    && !isPartCTheory
    && (anomalyProgress.total > 0 || showToolPills || showS03InvestigationStrip || sceneFragments.length > 0),
  );
  const allScene1Pinned = Boolean(
    anomalyProgress.openingTotal > 0 && anomalyProgress.openingFound >= anomalyProgress.openingTotal,
  );
  const showFirstPinContext = Boolean(
    showUnderMapStrip
    && showToolPills
    && !activeToolTipId
    && !hasEnteredUnderMap
    && !sealMicroMapSolved
    && casePinnedCount >= 1
    && !narrativeComplete
    && !branchingChoiceComplete,
  );
  const showToolTeaser = Boolean(
    showUnderMapStrip
    && showToolPills
    && !activeToolTipId
    && !showFirstPinContext
    && !narrativeComplete
    && !branchingChoiceComplete
    && (allScene1Pinned || anomalyProgress.firstChoiceMade || sealMicroMapSolved),
  );
  const activeToolMeta = activeToolTipId ? TOOL_META[activeToolTipId] : null;
  const activeTooltipCopy = activeToolMeta
    ? (
      !hasEnteredUnderMap || activeToolTipId === 'freeze'
        ? PRE_MAP_TOOL_TIPS[activeToolTipId]
        : `${activeToolMeta.label} · ${activeToolMeta.shortDesc}`
    )
    : null;

  // Pull ALL actual completed mapped truth revelations from BOTH dead_letters_story_truths_v1
  // (incl. Tier-2 synthesized 001B Pair D!) AND confirmedNodes(underMap), strictly deduplicated!
  const realMappedTruths = useMemo(() => {
    const seenKeys = new Set();
    const seenRev = new Set();
    const out = [];

    const addTruth = (rev, canonicalKey = null) => {
      const clean = String(rev || '').trim();
      if (!clean) return;
      const revNorm = clean.toLowerCase();
      if (canonicalKey && seenKeys.has(canonicalKey)) return;
      if (seenRev.has(revNorm)) return;
      if (canonicalKey) seenKeys.add(canonicalKey);
      seenRev.add(revNorm);
      out.push(clean);
    };

    // Newest story truths from dead_letters_story_truths_v1 first
    const persisted = Array.isArray(storyTruthEntries) ? [...storyTruthEntries].reverse() : [];
    for (const entry of persisted) {
      const cn = String(entry?.caseNumber || '').replace(/[-\s]/g, '').toUpperCase();
      const pid = String(entry?.pairId || '').trim().toLowerCase();
      const cKey = cn && pid ? `${cn}::${pid}` : null;
      addTruth(entry?.revelation, cKey);
    }

    const raw = confirmedNodes(storyCampaign?.underMap);
    const sorted = [...raw].sort((a, b) => {
      const ta = a?.at ? Date.parse(a.at) : 0;
      const tb = b?.at ? Date.parse(b.at) : 0;
      return tb - ta;
    });
    for (const node of sorted) {
      if (node?.unresolvedReading || node?.foilClaimed) continue;
      addTruth(node?.revelation, null);
    }
    return out;
  }, [storyTruthEntries, storyCampaign?.underMap]);

  const recapTruthList = realMappedTruths.length > 0
    ? realMappedTruths
    : visibleEchoes.map((e) => String(e?.nodeRef || '').trim()).filter(Boolean);

  // Consolidate stacked Part B/C recaps (PREVIOUSLY + MAPPED TRUTHS + EARLIER SCENES) into ONE
  // sleek single-row collapsible strip (collapsed by default) so Scene 1 art & prose sit above the fold!
  const recapPartCount =
    (summaryContent ? 1 : 0)
    + (recapTruthList.length > 0 ? 1 : 0)
    + (caseHistory.length > 0 ? 1 : 0);
  const useConsolidatedRecap = Boolean(
    isStoryMode
    && hasBranchingNarrative
    && recapPartCount > 0
    && (isPartCTheory || recapPartCount >= 2),
  );
  const consolidatedRecapLabel = useMemo(() => {
    const parts = [];
    if (recapTruthList.length > 0) {
      parts.push(`${recapTruthList.length} TRUTH${recapTruthList.length === 1 ? '' : 'S'}`);
    }
    if (caseHistory.length > 0) {
      parts.push(`${caseHistory.length} CASE${caseHistory.length === 1 ? '' : 'S'}`);
    }
    if (parts.length === 0 && summaryContent) {
      parts.push('PRIOR BRIEF');
    }
    return `RECAP · ${parts.join(' · ')}`;
  }, [recapTruthList.length, caseHistory.length, summaryContent]);

  useEffect(() => {
    setRecapStripOpen(false);
  }, [caseNumber]);

  const dailyBoostedToolId = dailyBonus > 0 ? (toolDetails.dailyBonusGrantedTool || 'purge') : null;

  return (
    <View style={styles.root}>
      {/* Dynamically measured sticky reading header + dock -> exact scroll clearance (headerHeight + 14) */}
      <View
        onLayout={(e) => {
          const h = e?.nativeEvent?.layout?.height;
          if (typeof h === 'number' && Number.isFinite(h) && h > 0) {
            headerHeightRef.current = h;
          }
        }}
      >
        <View style={[styles.topBar, { paddingTop: topInset + 6 }]}>
          <Pressable
            onPress={onBack}
            style={({ pressed }) => [styles.topBackBtn, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={isStoryMode ? "Desk" : "Back"}
          >
            <MaterialCommunityIcons name="chevron-left" size={20} color={COLORS.offWhite} />
            <Text style={styles.topBackText}>{isStoryMode ? "Desk" : "Back"}</Text>
          </Pressable>

          <Text style={styles.topIssueLabel} numberOfLines={1}>{caseDisplayCode}</Text>

          <View style={styles.topRightGroup}>
            {anomalyProgress.total > 0 ? (
              <View
                style={[
                  styles.clueCounterPill,
                  anomalyProgress.found >= anomalyProgress.total && styles.clueCounterPillDone,
                ]}
              >
                <Text
                  style={[
                    styles.clueCounterText,
                    anomalyProgress.found >= anomalyProgress.total && styles.clueCounterTextDone,
                  ]}
                >
                  ◆ {anomalyProgress.found}/{anomalyProgress.total}
                </Text>
              </View>
            ) : null}
            {isStoryMode && hasBranchingNarrative && !isCaseSolved ? (
              <Pressable
                testID="casefile-help-btn"
                onPress={() => {
                  triggerSelection();
                  setActiveObservation(null);
                  setActiveToolTipId(null);
                  setCaseHelpOpen(true);
                }}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={({ pressed }) => [styles.caseHelpBtn, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel="Tactical Legend"
              >
                <Text style={styles.caseHelpBtnText}>?</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Solid-scrim sticky dock beneath header: clean 36px S03 Investigation Ribbon -> 4-Tool Dock (compacting to 34px on deep scroll) */}
        {showUnderMapStrip ? (
          <View
            style={[
              styles.underMapStrip,
              showToolPills && isCompactHeader && !activeToolTipId && styles.underMapStripCompact,
            ]}
            testID="undermap-ready-strip"
          >
            {showS03InvestigationStrip ? (
              <View style={styles.s03RibbonRow} testID="s03-investigation-strip">
                <Text style={styles.underMapStarterText} testID="undermap-starter-hint" numberOfLines={1}>
                  {anomalyProgress.found === 0
                    ? `INVESTIGATE THE SCENE · TAP UNDERLINED CLUES (0/${Math.max(anomalyProgress.total || 0, 4)})`
                    : `INVESTIGATE · ${anomalyProgress.found}/${Math.max(anomalyProgress.total || 0, 4)} CLUES PINNED`}
                </Text>
                {anomalyProgress.found > 0 ? (
                  <View style={styles.s03InlineDotsRow} testID="s03-inline-clue-dots">
                    {[
                      { key: 'symbol', toolId: 'bridge', color: TOOL_META.bridge.color },
                      { key: 'place', toolId: 'clear', color: TOOL_META.clear.color },
                      { key: 'person', toolId: 'freeze', color: TOOL_META.freeze.color },
                      { key: 'phenomenon', toolId: 'purge', color: TOOL_META.purge.color },
                    ].map((slot) => {
                      const lit = (previewLoadout[slot.toolId] || 0) > 0;
                      return (
                        <View
                          key={slot.key}
                          testID={`s03-clue-dot-${slot.key}`}
                          style={[
                            styles.s03ClueDot,
                            {
                              backgroundColor: slot.color,
                              opacity: lit ? 1 : 0.25,
                              borderWidth: lit ? 1 : 0,
                              borderColor: '#FFFFFF',
                            },
                          ]}
                        />
                      );
                    })}
                  </View>
                ) : null}
              </View>
            ) : showToolPills && isCompactHeader && !activeToolTipId ? (
              <View style={styles.compactToolRow} testID="compact-tool-strip">
                {TOOL_IDS.map((toolId) => {
                  const meta = TOOL_META[toolId];
                  const count = previewLoadout[toolId] || 0;
                  const cap = toolDetails.toolCaps?.[toolId] || STORY_TOOL_CLUE_CAP;
                  const active = count > 0;
                  return (
                    <Pressable
                      key={toolId}
                      testID={`tool-pill-${toolId}`}
                      onPress={() => handleToggleToolTip(toolId)}
                      accessibilityRole="button"
                      accessibilityLabel={`${meta.label} tool ${active ? `charged (${count}/${cap})` : `uncharged (0/${cap})`}`}
                      style={({ pressed }) => [
                        styles.compactToolChip,
                        { borderColor: active ? `${meta.color}77` : `${meta.color}28` },
                        active && { backgroundColor: `${meta.color}1C` },
                        !active && { opacity: 0.72 },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <MaterialCommunityIcons name={meta.icon} size={12} color={meta.color} />
                      <Text style={[styles.compactToolLabel, active && { color: meta.color }]} numberOfLines={1}>
                        {meta.label.slice(0, 3)} {count}/{cap}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : showToolPills ? (
              <View style={styles.underMapStripRow}>
                <View style={styles.underMapToolRow}>
                  {TOOL_IDS.map((toolId) => {
                    const meta = TOOL_META[toolId];
                    const count = previewLoadout[toolId] || 0;
                    const cap = toolDetails.toolCaps?.[toolId] || STORY_TOOL_CLUE_CAP;
                    const active = count > 0;
                    const selected = activeToolTipId === toolId;
                    const hasDailyBoost = dailyBoostedToolId === toolId;
                    const pulseScale = pillPulseAnimsRef.current[toolId];
                    return (
                      <Animated.View
                        key={toolId}
                        style={[
                          styles.underMapToolAnimWrap,
                          pulseScale && { transform: [{ scale: pulseScale }] },
                        ]}
                      >
                        <Pressable
                          testID={`tool-pill-${toolId}`}
                          onPress={() => handleToggleToolTip(toolId)}
                          accessibilityRole="button"
                          accessibilityLabel={`${meta.label} tool ${active ? `charged (${count}/${cap})` : `uncharged (0/${cap})`}${hasDailyBoost ? ' including +1 Daily Drift bonus' : ''}`}
                          accessibilityState={{ selected }}
                          style={({ pressed }) => [
                            styles.underMapToolChip,
                            { borderColor: active ? `${meta.color}77` : `${meta.color}30` },
                            !active && { opacity: 0.78 },
                            active && {
                              backgroundColor: `${meta.color}1E`,
                            },
                            selected && {
                              opacity: 1,
                              borderColor: meta.color,
                              backgroundColor: `${meta.color}2E`,
                            },
                            pressed && { opacity: 0.78 },
                          ]}
                        >
                          <View style={styles.underMapToolTopRow}>
                            <View
                              style={[
                                styles.underMapToolDot,
                                { backgroundColor: meta.color, opacity: active ? 1 : 0.7 },
                              ]}
                            />
                            <MaterialCommunityIcons
                              name={meta.icon}
                              size={13}
                              color={meta.color}
                              style={!active && styles.underMapToolIconDim}
                            />
                            <Text style={styles.underMapToolCountWrap} numberOfLines={1}>
                              <Text
                                style={[
                                  styles.underMapToolCount,
                                  active ? { color: meta.color } : styles.underMapToolCountDim,
                                ]}
                              >
                                {count}
                              </Text>
                              <Text style={styles.underMapToolCap}>/{cap}</Text>
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.underMapToolLabel,
                              active && { color: meta.color },
                            ]}
                            numberOfLines={1}
                          >
                            {hasDailyBoost ? `${meta.label} +1D` : meta.label}
                          </Text>
                          <Text
                            testID={`tool-pill-cat-${toolId}`}
                            style={styles.underMapToolCat}
                            numberOfLines={1}
                          >
                            {TOOL_CATEGORY_SHORT[toolId]}
                          </Text>
                        </Pressable>
                      </Animated.View>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* Status caption / banked-perks slot beneath expanded 48px tool pills (hidden when compacted to 34px) */}
            {showToolPills && (!isCompactHeader || activeToolTipId) ? (
              <View style={styles.underMapStatusRowFixed}>
                {(isFullDossierFound || toolDetails.fullDossierBonusLabel || bankedNonToolPerks.length > 0) ? (
                  <View style={styles.storyBankedPerksStrip} testID="story-banked-perks-strip">
                    {(isFullDossierFound || toolDetails.fullDossierBonusLabel) ? (
                      <View style={styles.storyBankedPerkPillGold}>
                        <Text style={styles.storyBankedPerkTextGold} testID="full-dossier-bonus-hint" numberOfLines={1}>
                          FULL DOSSIER · +1 RELAY ✓
                        </Text>
                      </View>
                    ) : null}
                    {bankedNonToolPerks.map((perk) => (
                      <View key={perk} style={styles.storyBankedPerkPill}>
                        <Text style={styles.storyBankedPerkText} numberOfLines={1}>✦ {perk}</Text>
                      </View>
                    ))}
                    {dailyBonus > 0 ? (
                      <View style={styles.storyBankedPerkPillGold}>
                        <Text style={styles.storyBankedPerkTextGold} testID="casefile-daily-bonus-hint" numberOfLines={1}>
                          {`✦ ${toolDetails.dailyBonusLabel || 'DAILY +1 PURGE'}`}
                        </Text>
                      </View>
                    ) : null}
                    {!(isFullDossierFound || toolDetails.fullDossierBonusLabel) && chargedToolsCount >= 4 ? (
                      remainingCluesInChapter > 0 ? (
                        <View style={styles.storyBankedPerkPillGold}>
                          <Text style={styles.storyBankedPerkTextGold} testID="full-dossier-progress-hint" numberOfLines={1}>
                            {`${remainingCluesInChapter} MORE → +1 RELAY`}
                          </Text>
                        </View>
                      ) : !canDescend ? (
                        <View style={styles.storyBankedPerkPill}>
                          <Text style={styles.storyBankedPerkText} testID="scene-clues-pinned-hint" numberOfLines={1}>
                            ✓ SCENE CLUES PINNED · MORE AHEAD
                          </Text>
                        </View>
                      ) : null
                    ) : null}
                  </View>
                ) : chargedToolsCount >= 4 ? (
                  remainingCluesInChapter > 0 ? (
                    <Text style={styles.underMapDailyStatusText} testID="full-dossier-progress-hint" numberOfLines={1}>
                      {`✦ ${remainingCluesInChapter} MORE → +1 RELAY`}
                    </Text>
                  ) : !canDescend ? (
                    <Text style={styles.underMapTeaserText} testID="scene-clues-pinned-hint" numberOfLines={1}>
                      ✓ SCENE CLUES PINNED · MORE AHEAD
                    </Text>
                  ) : (
                    <Text style={styles.underMapDailyStatusText} testID="full-dossier-bonus-hint" numberOfLines={1}>
                      ✦ FULL DOSSIER · +1 RELAY ✓
                    </Text>
                  )
                ) : casePinnedCount === 0 && chargedToolsCount === 0 ? (
                  <Text style={styles.underMapStarterText} testID="undermap-starter-hint" numberOfLines={1}>
                    Tap underlined clues to charge your 4 grid tools
                  </Text>
                ) : showFirstPinContext ? (
                  <Text style={styles.underMapFirstPinText} testID="undermap-first-pin-context" numberOfLines={1}>
                    Tap any tool pill to preview
                  </Text>
                ) : showToolTeaser ? (
                  <Text style={styles.underMapTeaserText} numberOfLines={1}>
                    {chargedToolsCount > 0
                      ? '✦ Tools ready for The Under\u2011Map · tap to preview'
                      : 'Tap any tool pill to preview'}
                  </Text>
                ) : dailyBonus > 0 ? (
                  <Text style={styles.underMapDailyStatusText} testID="casefile-daily-bonus-hint" numberOfLines={1}>
                    {`✦ ${toolDetails.dailyBonusLabel || 'DAILY DRIFT · +1 PURGE'} BANKED`}
                  </Text>
                ) : (
                  <Text style={styles.underMapIdleStatusText} numberOfLines={1}>
                    Tap any tool pill to preview
                  </Text>
                )}
              </View>
            ) : null}

          {/* Floating tool preview popover overlay — NEVER shifts ScrollView height! */}
          {activeTooltipCopy ? (
            <View style={styles.underMapTooltipPopover} testID="undermap-tool-popover">
              <View style={styles.underMapTooltipPopoverRow}>
                <Text
                  testID="undermap-tool-tooltip"
                  style={styles.underMapTooltipText}
                >
                  {activeTooltipCopy}
                </Text>
                <Pressable
                  onPress={() => setActiveToolTipId(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Close tool preview"
                  style={({ pressed }) => [styles.underMapTooltipCloseBtn, pressed && { opacity: 0.7 }]}
                >
                  <MaterialCommunityIcons name="close" size={18} color={COLORS.offWhite} />
                </Pressable>
              </View>
              {!hasEnteredUnderMap && !sealMicroMapSolved ? (
                <Text
                  testID="undermap-tool-plain-explainer"
                  style={styles.underMapTooltipPlainExplainer}
                >
                  {'On The Under\u2011Map grid ahead, Crimson Drift spreads 2 streets each time you lock a clue pair.'}
                </Text>
              ) : null}
              <Text style={styles.underMapTooltipMapKey}>
                {TOOL_CATEGORY_MAP_KEY}
              </Text>
            </View>
          ) : null}
          </View>
        ) : null}
      </View>

      <Animated.View
        style={[
          styles.scrollContainer,
          {
            opacity: chapterFadeAnim,
            transform: [{ translateY: chapterSlideAnim }],
          },
        ]}
      >
        {/* 20px dark top scroll-fade mask directly below sticky header/tool strip */}
        <LinearGradient
          testID="casefile-top-scroll-fade"
          pointerEvents="none"
          colors={['rgba(13, 11, 10, 0.94)', 'rgba(13, 11, 10, 0)']}
          style={styles.topScrollFade}
        />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(bottomInset + 180, activeObservation ? bottomInset + 210 : 180) },
        ]}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        <Pressable
          testID="casefile-outside-tap-catcher"
          onPress={handleOutsideTap}
          accessible={false}
          style={styles.scrollTapCatcher}
        >
        {/* Compact dark-editorial title masthead */}
        <View style={styles.masthead}>
          <View style={styles.mastheadMetaRow}>
            <Text style={styles.mastheadKicker}>{caseDisplayCode}</Text>
            {isStoryMode && hasBranchingNarrative && !isCaseSolved ? (
              <View style={styles.sceneProgressPill} testID="scene-progress-pill">
                <Text style={styles.sceneProgressText} numberOfLines={1}>
                  {`SCENE ${canDescend ? 3 : (branchingProgress?.firstChoice || existingBranchingChoice?.firstChoice || hydratedFirstChoiceDraft ? 2 : 1)}/3 · ${isPartCTheory ? 'THEORY AFTER 3' : 'MAP AFTER 3'}`}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.mastheadTitle}>{activeCase?.title || 'Untitled Case File'}</Text>
          <View style={styles.mastheadRule} />
        </View>

        {/* Consolidated single-row collapsible Case Recap on Part B/C with guaranteed unclipped right chevron */}
        {useConsolidatedRecap ? (
          <View style={[styles.paddedBlock, { marginBottom: 12 }]}>
            <Pressable
              testID="case-recap-collapsible"
              onPress={() => setRecapStripOpen((v) => !v)}
              style={({ pressed }) => [styles.recapCollapsibleToggle, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
              accessibilityLabel={recapStripOpen ? 'Collapse case recap' : 'Expand case recap'}
            >
              <View style={styles.recapToggleLeft}>
                <MaterialCommunityIcons
                  name="book-open-variant"
                  size={15}
                  color="#C9A25B"
                />
                <Text style={styles.recapCollapsibleText} numberOfLines={1}>
                  {consolidatedRecapLabel}
                </Text>
              </View>
              <MaterialCommunityIcons
                name={recapStripOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color="#C9A25B"
              />
            </Pressable>

            {recapStripOpen ? (
              <View style={styles.recapCollapsibleBody} testID="case-recap-expanded-body">
                {summaryContent ? (
                  <View style={styles.noirRecapCard} testID="noir-recap-card">
                    <Text style={styles.noirRecapKicker}>{summaryContent.kicker || 'PREVIOUSLY IN MARDEN'}</Text>
                    {(summaryContent.lines || []).map((line, idx) => (
                      <Text key={idx} style={styles.noirRecapText}>{line}</Text>
                    ))}
                  </View>
                ) : null}

                {recapTruthList.length > 0 ? (
                  <View style={styles.echoCard}>
                    <Text style={styles.echoKicker}>↳ MAPPED TRUTHS</Text>
                    {recapTruthList.map((truth, i) => (
                      <Text key={i} style={styles.echoFrom}>“{truth}”</Text>
                    ))}
                  </View>
                ) : null}

                {caseHistory.length > 0 ? (
                  <View style={styles.recapHistoryList}>
                    {caseHistory.map((entry) => (
                      <View key={entry.caseNumber} style={styles.recapHistoryItem}>
                        <Text style={styles.recapHistoryStamp}>
                          CASE {entry.caseNumber}{entry.title ? ` · ${entry.title}` : ''}
                        </Text>
                        <Text style={styles.recapHistoryExcerpt} numberOfLines={4}>
                          {entry.text}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : (
          <>
            {/* Dark obsidian-charcoal prior-part recap dossier card (never spoils unread scenes!) */}
            {summaryContent ? (
              <View style={styles.paddedBlock}>
                <View style={styles.noirRecapCard} testID="noir-recap-card">
                  <Text style={styles.noirRecapKicker}>{summaryContent.kicker || 'PREVIOUSLY IN MARDEN'}</Text>
                  {(summaryContent.lines || []).map((line, idx) => (
                    <Text key={idx} style={styles.noirRecapText}>{line}</Text>
                  ))}
                </View>
              </View>
            ) : null}
          </>
        )}

        {/* Advisory prompt for legacy C subchapters */}
        {showDecisionPrompt && (
          <View style={[styles.paddedBlock, { marginBottom: 12 }]}>
            <View style={styles.signalCard}>
              <Text style={styles.signalLabel}>UNDER-MAP SIGNAL</Text>
              <Text style={styles.signalBody}>
                Finish the scene, then choose the reading that rewrites what follows.
              </Text>
            </View>
          </View>
        )}

        {/* BELIEF VERDICT: your sealed reading borne out or subverted */}
        {beliefVerdict && (
          <View style={[styles.paddedBlock, { marginBottom: 14 }]}>
            <Animated.View
              testID="belief-verdict-card"
              style={[
                styles.verdictCard,
                beliefVerdict.correct ? styles.verdictTrue : styles.verdictFalse,
                {
                  opacity: 1,
                  transform: [
                    { scale: stampAnim.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) },
                  ],
                },
              ]}
            >
              <ComicPanelCard
                source={beliefVerdict.correct ? COMIC_SCREENS.verdict_held : COMIC_SCREENS.verdict_subverted}
                anomalyLevel={beliefVerdict.correct ? "bleed" : "fracture"}
                aspectRatio={16 / 9}
                fullBleed
                compact
                reducedMotion={reducedMotion}
                style={{ marginBottom: 10 }}
              />
              <Text
                style={[
                  styles.verdictKicker,
                  { color: beliefVerdict.correct ? COLORS.amberLight : COLORS.bloodRed },
                ]}
              >
                {beliefVerdict.correct ? "◆ YOUR READING HELD TRUE" : "◆ YOUR READING WAS SUBVERTED"}
              </Text>
              {beliefVerdict.belief ? (
                <Text style={styles.verdictBelief} numberOfLines={2}>
                  You believed: “{beliefVerdict.belief}”
                </Text>
              ) : null}
              {beliefVerdict.line ? (
                <Text style={styles.verdictLine}>{beliefVerdict.line}</Text>
              ) : null}
              {beliefVerdict.foilBelief ? (
                <Text style={[styles.verdictBelief, { color: COLORS.bloodRed }]} numberOfLines={3}>
                  The Other Reader gains ground: “{beliefVerdict.foilBelief}”
                </Text>
              ) : null}
            </Animated.View>
          </View>
        )}

        {/* UNDER-MAP ECHO: links back to what you surfaced (rendered inline when not consolidated) */}
        {!useConsolidatedRecap && showEchoCard && (
          <View style={[styles.paddedBlock, { marginBottom: 14 }]}>
            <View style={styles.echoCard}>
              <Text style={styles.echoKicker}>↳ FOLLOWS FROM WHAT YOU MAPPED</Text>
              {visibleEchoes.map((e, i) => (
                <Text key={i} style={styles.echoFrom}>“{e.nodeRef}”</Text>
              ))}
            </View>
          </View>
        )}

        {/* Full-bleed vertical graphic-novel narrative */}
        {hasBranchingNarrative ? (
          <View
            style={styles.narrativeSection}
            onLayout={(e) => {
              const y = e?.nativeEvent?.layout?.y;
              if (typeof y === 'number' && Number.isFinite(y)) {
                readerTopYRef.current = y;
              }
            }}
          >
            <BranchingNarrativeReader
              key={caseNumber || 'branching-narrative'}
              branchingNarrative={examinableBranchingNarrative}
              caseNumber={caseNumber || '001A'}
              pathKey={branchingPathKey}
              chapter={chapter}
              foilPresence={storyCampaign?.underMap?.foil?.presence || 0}
              palette={palette}
              onComplete={handleBranchingComplete}
              onFirstChoice={handleFirstChoice}
              secondChoiceLoading={!!lazyLoadingFor}
              secondChoiceError={lazyError}
              onRetrySecondChoice={handleRetrySecondChoice}
              onSecondChoice={handleSecondChoice}
              onEvidenceCollected={handleEvidenceCollected}
              onExamineFragment={handleExamineFragment}
              onAnomalyProgress={setAnomalyProgress}
              onObservationChange={handleObservationChange}
              onBeatRevealed={handleBeatRevealed}
              initialChoice={branchingChoiceSeed}
              initialPinnedLabels={initialPinnedLabels}
              clueKindCounts={clueKindCounts}
              toolClueCap={STORY_TOOL_CLUE_CAP}
              resolveClueToolFeedback={resolveClueToolFeedback}
              hideInitialCueStrip={showUnderMapStrip}
              hideHistoryStrip={useConsolidatedRecap}
              onSealMicroMapComplete={() => setSealMicroMapSolved(true)}
              onJumpToUncollectedClue={handleJumpToUncollectedClue}
              mappedEchoTruths={visibleEchoes}
              history={caseHistory}
              currentTools={previewLoadout}
              chapterTitle={activeCase?.title || ''}
              fieldInterceptSolved={Boolean(casePerks?.fieldInterceptEarned)}
              onFieldInterceptComplete={handleFieldInterceptComplete}
              onSegmentLayout={handleSegmentLayout}
            />
          </View>
        ) : narrativePages.length > 0 && (
          <View style={[styles.narrativeSection, styles.paddedBlock]}>
            <NarrativePager
              pages={narrativePages}
              palette={palette}
              reducedMotion={reducedMotion}
              showDecisionPrompt={showDecisionPrompt}
              onRevealDecision={handleRevealDecisionPanel}
              onComplete={() => {
                if (isStoryMode) {
                  setNarrativeComplete(true);
                }
              }}
            />
          </View>
        )}

        {/* Bottom action cards */}
        <View style={styles.bottomStack}>
          {showNextBriefingCTA && (
            <View style={styles.actionCard}>
              <PrimaryButton
                label={isGenerating ? "Generating Chapter..." : generationError ? "Retry Chapter Generation" : "Continue Investigation"}
                onPress={onContinueStory}
                disabled={isGenerating}
                fullWidth
              />
              {isGenerating && (
                <Text style={styles.generatingHint}>
                  Please wait while the next chapter is being inked…
                </Text>
              )}
              {generationError && !isGenerating && (
                <View style={styles.errorRow}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={15} color={COLORS.bloodRed} />
                  <Text style={styles.errorHint}>{generationError}</Text>
                </View>
              )}
            </View>
          )}

          {showGenerationFailure && !showNextBriefingCTA && (
            <View style={styles.actionCard}>
              <View style={styles.errorRow}>
                <MaterialCommunityIcons name="alert-circle-outline" size={15} color={COLORS.bloodRed} />
                <Text style={styles.errorHint}>
                  {generationError || 'This chapter did not come through. Check your connection and try again.'}
                </Text>
              </View>
              <PrimaryButton
                label="Retry Chapter Generation"
                onPress={onContinueStory}
                fullWidth
              />
            </View>
          )}

          {isStoryMode && hasBranchingNarrative && !isCaseSolved && !isPartCTheory && (narrativeComplete || branchingChoiceComplete) && activeDeduction ? (
            <View style={styles.deduceCard} testID="deduce-the-lead-card">
              <View style={styles.deduceHeaderRow}>
                <MaterialCommunityIcons name="magnify" size={15} color={COLORS.amberLight} />
                <Text style={styles.deduceKicker}>DETECTIVE DEDUCTION · +1 BONUS TOOL FOR A SHARP READ</Text>
              </View>
              <Text style={styles.deducePrompt}>{activeDeduction.prompt}</Text>
              <View style={styles.deduceOptionList}>
                {activeDeduction.options.map((opt) => {
                  const isSelected = selectedDeductionId === opt.id;
                  const answered = Boolean(selectedDeductionId);
                  const showRight = answered && opt.correct;
                  const showWrong = isSelected && !opt.correct;
                  return (
                    <Pressable
                      key={opt.id}
                      testID={`deduce-option-${opt.id}`}
                      disabled={answered}
                      onPress={() => handleSelectDeduction(opt)}
                      accessibilityRole="button"
                      accessibilityLabel={`Deduction option: ${opt.label}`}
                      accessibilityState={{ selected: isSelected, disabled: answered }}
                      style={({ pressed }) => [
                        styles.deduceOptionBtn,
                        showRight && styles.deduceOptionCorrect,
                        showWrong && styles.deduceOptionWrong,
                        answered && !showRight && !showWrong && styles.deduceOptionDim,
                        pressed && !answered && { opacity: 0.85 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.deduceOptionText,
                          showRight && styles.deduceOptionTextCorrect,
                          showWrong && styles.deduceOptionTextWrong,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {selectedDeductionId ? (() => {
                const chosen = activeDeduction.options.find((o) => o.id === selectedDeductionId);
                if (!chosen) return null;
                const grantedToolId = toolDetails.deductionBonusGrantedTool || activeDeduction.bonusTool || 'bridge';
                const bonusMeta = TOOL_META[grantedToolId] || TOOL_META.bridge;
                const edgeChoices = ['bridge', 'clear', 'freeze', 'purge'];
                return (
                  <View
                    testID="deduce-result-banner"
                    style={[
                      styles.deduceResultBox,
                      chosen.correct ? styles.deduceResultRight : styles.deduceResultWrong,
                    ]}
                  >
                    <Text
                      style={[
                        styles.deduceResultKicker,
                        chosen.correct ? styles.deduceResultKickerRight : styles.deduceResultKickerWrong,
                      ]}
                    >
                      {chosen.correct
                        ? `✦ SHARP DEDUCTION · +1 ${bonusMeta.label} EARNED`
                        : 'RAY CHECKS HIS NOTES'}
                    </Text>
                    {chosen.reaction ? (
                      <Text style={styles.deduceResultText}>{chosen.reaction}</Text>
                    ) : null}
                    {chosen.correct ? (
                      <View style={styles.deduceEdgeSection} testID="deduction-choose-edge">
                        <Text style={styles.deduceEdgeKicker}>CHOOSE YOUR EDGE</Text>
                        <View style={styles.deduceEdgeRow}>
                          {edgeChoices.map((edgeToolId) => {
                            const meta = TOOL_META[edgeToolId];
                            const selected = grantedToolId === edgeToolId;
                            return (
                              <Pressable
                                key={edgeToolId}
                                testID={`deduction-edge-${edgeToolId}`}
                                onPress={() => {
                                  triggerSelection();
                                  if (caseNumber) {
                                    const next = writeCasePerk(storyCampaign?.startedAt, caseNumber, {
                                      deductionSolved: true,
                                      deductionBonusTool: edgeToolId,
                                    });
                                    if (next) setCasePerks(next);
                                  }
                                }}
                                accessibilityRole="button"
                                accessibilityLabel={`Choose +1 ${meta.label} specialist edge`}
                                accessibilityState={{ selected }}
                                style={({ pressed }) => [
                                  styles.deduceEdgePill,
                                  selected && {
                                    borderColor: meta.color,
                                    backgroundColor: `${meta.color}28`,
                                  },
                                  pressed && { opacity: 0.78 },
                                ]}
                              >
                                <MaterialCommunityIcons
                                  name={meta.icon}
                                  size={14}
                                  color={selected ? meta.color : COLORS.textSecondary}
                                />
                                <Text
                                  style={[
                                    styles.deduceEdgePillText,
                                    selected && { color: meta.color },
                                  ]}
                                  numberOfLines={1}
                                >
                                  +1 {meta.label}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    ) : null}
                  </View>
                );
              })() : null}
            </View>
          ) : null}

          {storyPromptConfig && (
            <View style={styles.storyPromptCard}>
              <Text style={styles.storyPromptLabel}>{storyPromptConfig.title}</Text>
              <Text style={styles.storyPromptBody}>{storyPromptConfig.body}</Text>
              {storyPromptConfig.hint && (
                <Text style={styles.storyPromptHint}>{storyPromptConfig.hint}</Text>
              )}
              <PrimaryButton
                label={storyPromptConfig.actionLabel}
                icon={storyPromptConfig.actionIcon}
                onPress={storyPromptConfig.onPress}
                disabled={!storyPromptConfig.onPress}
                fullWidth
              />
            </View>
          )}

          <DecisionPanel
            palette={palette}
            compact={compact}
            showDecisionPanel={showDecisionPanel}
            showDecisionOptions={showDecisionOptions}
            storyDecision={storyDecision}
            decisionOptions={decisionOptions}
            choiceStatusText={choiceStatusText}
            choiceStatusSubtext={choiceStatusSubtext}
            handleSelectOption={handleSelectOption}
            handleConfirmOption={handleConfirmOption}
            resolvedSelectionKey={resolvedSelectionKey}
            lockedDecisionMeta={lockedDecisionMeta}
            summaryOptionDetails={summaryOptionDetails}
            choiceToast={null}
            celebrationActive={celebrationActive}
            setCelebrationActive={setCelebrationActive}
            hasLockedDecision={hasLockedDecision}
            lockCelebrationOpacity={lockCelebrationOpacity}
            lockCelebrationScale={lockCelebrationScale}
            lockedDecisionTimestamp={lockedDecisionTimestamp}
          />

          {showFooterRow && (
            <View
              style={[
                styles.footerRow,
                showGoHomeButton && styles.footerRowSplit,
                showGoHomeButton && { gap: scaleSpacing(SPACING.md) },
              ]}
            >
              {showUnlockRibbon && (
                <Pressable
                  style={({ pressed }) => [
                    styles.footerRibbon,
                    nextCaseButtonEnabled && styles.footerRibbonButton,
                    footerRibbonStyle,
                    showGoHomeButton && styles.footerRibbonGrow,
                    pressed && nextCaseButtonEnabled && styles.footerRibbonPressed,
                  ]}
                  disabled={!nextCaseButtonEnabled}
                  accessibilityRole="button"
                  onPress={handleNextCaseRibbonPress}
                >
                  <Text style={[styles.footerLabel, { fontSize: footerLabelSize, color: COLORS.textSecondary }]}>
                    {unlockLabel.toUpperCase()}
                  </Text>
                  <Text style={[styles.footerValue, { fontSize: footerValueSize, color: COLORS.amberLight }]}>
                    {unlockValue}
                  </Text>
                  {nextCaseButtonEnabled && (
                    <Text style={[styles.footerHint, { color: COLORS.textSecondary, fontSize: slugSize }]}>
                      Tap to review the next briefing
                    </Text>
                  )}
                </Pressable>
              )}

              {showGoHomeButton && (
                <SecondaryButton
                  label="Go Home"
                  onPress={onReturnHome}
                  size={compact ? "compact" : "default"}
                  style={[styles.goHomeButton, compact && styles.goHomeButtonFullWidth]}
                />
              )}
            </View>
          )}
        </View>
        </Pressable>
      </ScrollView>
      </Animated.View>

      {/* Non-blocking clue observation toast docked above bottom safe area */}
      {ObservationToast ? (
        <ObservationToast
          detail={activeObservation}
          onDismiss={() => handleObservationChange(null)}
          reducedMotion={reducedMotion}
          bottomOffset={Math.max(insets?.bottom || 0, 12)}
        />
      ) : null}

      {/* One-time teaching card: The Other Reader, at the first subverted verdict. */}
      <FieldNoteCard note={fieldNote} visible={!!fieldNote} onDismiss={() => setFieldNote(null)} reducedMotion={reducedMotion} />

      {/* Quick-reference Tactical Legend modal opened from header ? button during prose */}
      {caseHelpOpen ? (
        <View style={[StyleSheet.absoluteFill, styles.caseHelpOverlay]} testID="casefile-help-modal">
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCaseHelpOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss Tactical Legend"
          />
          <View style={styles.caseHelpCard}>
            <View style={styles.caseHelpHeaderRow}>
              <Text style={styles.caseHelpKicker}>TACTICAL LEGEND · FIELD BRIEF</Text>
              <Pressable
                onPress={() => setCaseHelpOpen(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={({ pressed }) => [styles.caseHelpCloseBtn, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel="Close Tactical Legend"
              >
                <MaterialCommunityIcons name="close" size={18} color={COLORS.offWhite} />
              </Pressable>
            </View>
            <Text style={styles.caseHelpBody}>
              Tap underlined clues in prose to arm your 4 grid tools before descending into The Under{'\u2011'}Map.
            </Text>
            <View style={styles.caseHelpToolList}>
              {[
                { id: 'bridge', cat: 'SYMBOL', desc: 'Crosses one locked line over another.' },
                { id: 'clear', cat: 'PLACE', desc: 'Shatters a stone barricade tile.' },
                { id: 'freeze', cat: 'PERSON', desc: 'Halts Crimson Drift 1 lock (1-lock cooldown).' },
                { id: 'purge', cat: 'PHENOMENON', desc: 'Rescues a claimed landmark or wipes ink.' },
              ].map((row) => {
                const meta = TOOL_META[row.id];
                return (
                  <View key={row.id} style={styles.caseHelpToolRow}>
                    <MaterialCommunityIcons name={meta.icon} size={15} color={meta.color} />
                    <Text style={styles.caseHelpToolText}>
                      <Text style={{ color: meta.color, fontFamily: FONTS.monoBold }}>{meta.label}</Text>
                      {` (${row.cat}): ${row.desc}`}
                    </Text>
                  </View>
                );
              })}
            </View>
            <Text style={styles.caseHelpFooter}>
              ★ Gold: 0 Claims · 0 Undos  ·  ✦ Par: ≤ Par Tools  ·  9+ tile paths on 6×6/7×7 add +1 Drift surge.
            </Text>
            <Pressable
              onPress={() => setCaseHelpOpen(false)}
              style={({ pressed }) => [styles.caseHelpDoneBtn, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityLabel="Got It"
            >
              <Text style={styles.caseHelpDoneText}>Got It</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0B0A',
  },
  scrollContainer: {
    flex: 1,
    position: 'relative',
  },
  topScrollFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 20,
    zIndex: 8,
  },
  scrollTapCatcher: {
    flex: 1,
  },
  noirRecapCard: {
    backgroundColor: '#131622',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(201, 162, 91, 0.22)',
    borderLeftWidth: 3,
    borderLeftColor: '#C9A25B',
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 14,
    gap: 5,
  },
  noirRecapKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.6,
    color: '#C9A25B',
  },
  noirRecapText: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#E6DCC8',
  },
  recapCollapsibleToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#131622',
    borderWidth: 1,
    borderColor: 'rgba(201, 162, 91, 0.34)',
  },
  recapToggleLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  recapCollapsibleText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.1,
    color: '#E6DCC8',
    flexShrink: 1,
  },
  recapCollapsibleBody: {
    marginTop: 10,
    gap: 10,
  },
  recapHistoryList: {
    gap: 8,
  },
  recapHistoryItem: {
    backgroundColor: '#12131A',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.12)',
    padding: 12,
    gap: 4,
  },
  recapHistoryStamp: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.4,
    color: COLORS.amberLight,
  },
  recapHistoryExcerpt: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  deduceCard: {
    marginTop: 28,
    backgroundColor: '#15131C',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.42)',
    padding: 16,
    gap: 11,
  },
  deduceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deduceKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.4,
    color: COLORS.amberLight,
    flexShrink: 1,
  },
  deducePrompt: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 16.5,
    lineHeight: 22,
    color: COLORS.offWhite,
  },
  deduceOptionList: {
    gap: 8,
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  caseHelpBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(241, 197, 114, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.45)',
  },
  caseHelpBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 13,
    color: COLORS.amberLight,
  },
  s03RibbonRow: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 8,
  },
  s03InlineDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  underMapStripCompact: {
    paddingVertical: 4,
  },
  compactToolRow: {
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  compactToolChip: {
    flex: 1,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  compactToolLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.35,
    color: COLORS.textSecondary,
  },
  caseHelpOverlay: {
    zIndex: 120,
    backgroundColor: 'rgba(7, 8, 13, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  caseHelpCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#131622',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(241, 197, 114, 0.55)',
    padding: 18,
    gap: 12,
  },
  caseHelpHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  caseHelpKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.5,
    color: COLORS.amberLight,
  },
  caseHelpCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  caseHelpBody: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#E2E8F0',
  },
  caseHelpToolList: {
    gap: 8,
  },
  caseHelpToolRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  caseHelpToolText: {
    flex: 1,
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 18,
    color: '#CBD5E1',
  },
  caseHelpFooter: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    lineHeight: 15,
    color: COLORS.amberLight,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(245, 230, 205, 0.14)',
  },
  caseHelpDoneBtn: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: COLORS.amberLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caseHelpDoneText: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    letterSpacing: 1,
    color: '#12101A',
    textTransform: 'uppercase',
  },
  s03ClueDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  deduceEdgeSection: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(241, 197, 114, 0.22)',
    gap: 6,
  },
  deduceEdgeKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.4,
    color: COLORS.amberLight,
  },
  deduceEdgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  deduceEdgePill: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.2)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
  },
  deduceEdgePillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 0.4,
    color: COLORS.textSecondary,
  },
  deduceOptionBtn: {
    minHeight: 44,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.16)',
    justifyContent: 'center',
  },
  deduceOptionCorrect: {
    backgroundColor: 'rgba(241, 197, 114, 0.16)',
    borderColor: '#F1C572',
  },
  deduceOptionWrong: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(248, 113, 113, 0.65)',
  },
  deduceOptionDim: {
    opacity: 0.48,
  },
  deduceOptionText: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#EFE6D8',
  },
  deduceOptionTextCorrect: {
    fontFamily: FONTS.primarySemiBold,
    color: '#FEF3C7',
  },
  deduceOptionTextWrong: {
    color: '#FECACA',
  },
  deduceResultBox: {
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    gap: 4,
  },
  deduceResultRight: {
    backgroundColor: 'rgba(241, 197, 114, 0.12)',
    borderColor: 'rgba(241, 197, 114, 0.5)',
  },
  deduceResultWrong: {
    backgroundColor: 'rgba(148, 163, 184, 0.1)',
    borderColor: 'rgba(148, 163, 184, 0.28)',
  },
  deduceResultKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.2,
  },
  deduceResultKickerRight: {
    color: COLORS.amberLight,
  },
  deduceResultKickerWrong: {
    color: COLORS.textSecondary,
  },
  deduceResultText: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 19,
    color: '#E6DCC8',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: 'rgba(13, 11, 10, 0.96)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 230, 205, 0.09)',
    zIndex: 10,
  },
  underMapStrip: {
    position: 'relative',
    paddingHorizontal: 12,
    paddingTop: 5,
    paddingBottom: 3,
    backgroundColor: '#0E111B',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(103, 232, 249, 0.16)',
    gap: 2,
    zIndex: 25,
    overflow: 'visible',
  },
  underMapStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  underMapCompassWrap: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  underMapStarterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 28,
  },
  underMapStarterText: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 0.4,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  underMapToolRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  underMapToolAnimWrap: {
    flex: 1,
  },
  underMapToolChip: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    minHeight: 48,
    paddingHorizontal: 5,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.14)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  underMapToolTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  underMapToolDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    flexShrink: 0,
  },
  underMapToolIconDim: {
    opacity: 0.68,
  },
  underMapToolCountWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexShrink: 0,
  },
  underMapToolCount: {
    fontFamily: FONTS.monoBold,
    fontSize: 11.5,
    letterSpacing: 0,
  },
  underMapToolCountDim: {
    color: COLORS.textMuted,
    opacity: 0.78,
  },
  underMapToolCap: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    color: COLORS.textMuted,
    opacity: 0.7,
  },
  underMapToolLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    letterSpacing: 0.55,
    color: COLORS.textSecondary,
  },
  underMapToolCat: {
    fontFamily: FONTS.mono,
    fontSize: 7.5,
    lineHeight: 9.5,
    letterSpacing: 0.4,
    color: COLORS.textMuted,
    opacity: 0.76,
  },
  underMapStatusRowFixed: {
    minHeight: 28,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  storyBankedPerksStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    rowGap: 4,
    columnGap: 5,
    maxWidth: '100%',
  },
  storyBankedPerkPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(103, 232, 249, 0.11)',
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.34)',
    flexShrink: 1,
  },
  storyBankedPerkPillGold: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(241, 197, 114, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.42)',
    flexShrink: 1,
  },
  storyBankedPerkText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    letterSpacing: 0.45,
    color: COLORS.underCyan,
  },
  storyBankedPerkTextGold: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    letterSpacing: 0.45,
    color: COLORS.amberLight,
  },
  underMapDailyStatusText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.3,
    color: COLORS.amberLight,
    textAlign: 'center',
  },
  underMapIdleStatusText: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 0.25,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  underMapTooltipPopover: {
    position: 'absolute',
    top: '100%',
    left: 10,
    right: 10,
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#151324',
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.45)',
    gap: 4,
    zIndex: 40,
    elevation: 16,
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  underMapTooltipPopoverRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  underMapTooltipCloseBtn: {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    flexShrink: 0,
  },
  underMapTooltipBox: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#151324',
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.32)',
    gap: 4,
  },
  underMapTooltipText: {
    flex: 1,
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    lineHeight: 15,
    letterSpacing: 0.25,
    color: '#F4F0FF',
  },
  underMapTooltipPlainExplainer: {
    fontFamily: FONTS.primary,
    fontSize: 11.5,
    lineHeight: 16,
    color: '#D6D0E8',
    marginTop: 2,
  },
  underMapTooltipMapKey: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    lineHeight: 13,
    letterSpacing: 0.2,
    color: COLORS.amberLight,
  },
  underMapFirstPinText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.25,
    color: COLORS.textSecondary,
  },
  underMapTeaserText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: COLORS.amberLight,
  },
  topBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    minWidth: 68,
    paddingRight: 8,
    gap: 2,
  },
  topBackText: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    letterSpacing: 1,
    color: COLORS.offWhite,
    textTransform: 'uppercase',
  },
  topIssueLabel: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 1.8,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  topRightSpacer: {
    minWidth: 68,
  },
  clueCounterPill: {
    minWidth: 64,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(103, 232, 249, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.36)',
    alignItems: 'center',
  },
  clueCounterPillDone: {
    backgroundColor: 'rgba(241, 197, 114, 0.18)',
    borderColor: 'rgba(241, 197, 114, 0.5)',
  },
  clueCounterText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.underCyan,
  },
  clueCounterTextDone: {
    color: COLORS.amberLight,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  masthead: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 16,
    gap: 6,
  },
  mastheadMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  mastheadKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.2,
    color: COLORS.amberLight,
  },
  sceneProgressPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(103, 232, 249, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.24)',
  },
  sceneProgressText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.7,
    color: COLORS.underCyan,
  },
  mastheadTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 28,
    lineHeight: 33,
    color: COLORS.offWhite,
  },
  mastheadRule: {
    width: 44,
    height: 2,
    borderRadius: 2,
    backgroundColor: COLORS.amberLight,
    marginTop: 6,
    opacity: 0.8,
  },
  paddedBlock: {
    paddingHorizontal: 20,
  },
  signalCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.25)',
    backgroundColor: '#161210',
    padding: 14,
    gap: 4,
  },
  signalLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2,
    color: COLORS.amberLight,
  },
  signalBody: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  verdictCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    gap: 6,
  },
  verdictTrue: {
    backgroundColor: 'rgba(28, 22, 12, 0.9)',
    borderColor: 'rgba(241, 197, 114, 0.4)',
  },
  verdictFalse: {
    backgroundColor: 'rgba(28, 12, 14, 0.9)',
    borderColor: 'rgba(220, 98, 89, 0.45)',
  },
  verdictKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  verdictBelief: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  verdictLine: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    lineHeight: 22,
    color: COLORS.offWhite,
  },
  echoCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.28)',
    backgroundColor: '#14111F',
    padding: 14,
    gap: 4,
  },
  echoKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.6,
    color: COLORS.underViolet,
  },
  echoFrom: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.offWhite,
  },
  narrativeSection: {
    position: 'relative',
    width: '100%',
  },
  bottomStack: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 14,
  },
  actionCard: {
    gap: 10,
  },
  storyPromptCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.34)',
    backgroundColor: '#151220',
    padding: 20,
    gap: 10,
  },
  storyPromptLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 2.2,
    color: COLORS.underCyan,
    textTransform: 'uppercase',
  },
  storyPromptBody: {
    fontFamily: FONTS.primary,
    fontSize: 15,
    lineHeight: 23,
    color: COLORS.offWhite,
  },
  storyPromptHint: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  footerRow: {
    width: '100%',
  },
  footerRowSplit: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
  },
  footerRibbon: {
    borderWidth: 1,
    gap: 4,
    alignItems: 'flex-start',
  },
  footerRibbonButton: {
    shadowColor: '#000',
    shadowOpacity: 0.42,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  footerRibbonPressed: {
    transform: [{ translateY: 2 }],
    opacity: 0.92,
  },
  footerRibbonGrow: {
    flex: 1,
    minWidth: 0,
  },
  footerLabel: {
    fontFamily: FONTS.mono,
    letterSpacing: 2,
  },
  footerValue: {
    fontFamily: FONTS.secondaryBold,
    letterSpacing: 3,
  },
  footerHint: {
    fontFamily: FONTS.primarySemiBold,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  goHomeButton: {
    flexShrink: 0,
    alignSelf: 'flex-start',
  },
  goHomeButtonFullWidth: {
    alignSelf: 'stretch',
    flexGrow: 1,
  },
  generatingHint: {
    fontFamily: FONTS.monoItalic || FONTS.mono,
    fontSize: 11.5,
    letterSpacing: 0.8,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  errorHint: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    letterSpacing: 0.6,
    color: COLORS.bloodRed,
    textAlign: 'center',
    flexShrink: 1,
  },
});