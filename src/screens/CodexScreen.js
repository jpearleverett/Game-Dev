import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ScreenSurface from '../components/ScreenSurface';
import ShareCard from '../components/ShareCard';
import { FIELD_NOTE_LIST } from '../data/fieldNotes';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useGame } from '../context/GameContext';
import {
  normalizeUnderMap,
  clarity,
  endingVariant,
  foil,
  foilPresence,
  mapDepth,
  isMotif,
  isKeystone,
  motifCount,
  keystoneCount,
  arcNodeCount,
  bestFlawlessStreak,
  dailyStreak,
  pendingProbeBonus,
  FRAGMENT_KIND,
} from '../data/underMap';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const FLAWLESS_MASTERY_STORAGE_KEY = 'undermap_flawless_mastery_count_v1';
const DAILY_COMPLETED_DATES_KEY = 'undermap_daily_completed_dates_v1';
const BEST_STREAK_STORAGE_KEY = 'undermap_best_streak_v1';
const PINNED_CLUES_STORAGE_KEY = 'dead_letters_pinned_clues_v1';
const CASE_PERKS_STORAGE_KEY = 'dead_letters_case_perks_v1';
const STORY_TRUTHS_STORAGE_KEY = 'dead_letters_story_truths_v1';

function isMatchingCampaignStart(recStart, campStart) {
  if (campStart == null || recStart == null) return true;
  const a = String(recStart).trim();
  const b = String(campStart).trim();
  if (!a || !b || a === 'default' || b === 'default') return true;
  return a === b;
}

function extractCumulativePinnedLabels(pinnedRecord, perksStore, campaignStartedAt) {
  let hasStore = false;
  const unique = [];
  const seen = new Set();
  const addLabel = (l) => {
    const clean = String(l || '').trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
  };
  if (pinnedRecord && typeof pinnedRecord === 'object' && Array.isArray(pinnedRecord.labels)) {
    if (isMatchingCampaignStart(pinnedRecord.startedAt, campaignStartedAt)) {
      hasStore = true;
      pinnedRecord.labels.forEach(addLabel);
    }
  }
  if (perksStore && typeof perksStore === 'object') {
    Object.values(perksStore).forEach((entry) => {
      if (!entry || typeof entry !== 'object' || !Array.isArray(entry.pinnedClueLabels)) return;
      if (!isMatchingCampaignStart(entry.campaignStartedAt ?? entry.startedAt, campaignStartedAt)) return;
      hasStore = true;
      entry.pinnedClueLabels.forEach(addLabel);
    });
  }
  return hasStore ? unique : null;
}

function readSyncPinnedLabels(campaignStartedAt) {
  let pinnedRecord = null;
  let perksStore = null;
  try {
    if (globalThis?.__DEAD_LETTERS_PINNED_CLUES__) pinnedRecord = globalThis.__DEAD_LETTERS_PINNED_CLUES__;
    if (globalThis?.__DEAD_LETTERS_CASE_PERKS__) perksStore = globalThis.__DEAD_LETTERS_CASE_PERKS__;
  } catch (_e) { /* ignore */ }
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
  } catch (_e) { /* ignore */ }
  return extractCumulativePinnedLabels(pinnedRecord, perksStore, campaignStartedAt);
}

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
  } catch (_e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORY_TRUTHS_STORAGE_KEY);
      if (raw) {
        const fromStorage = extractCampaignStoryTruths(JSON.parse(raw), campaignStartedAt);
        if (fromStorage.length > 0) return fromStorage;
      }
    }
  } catch (_e) { /* ignore */ }
  return [];
}

function readSyncIntOrNull(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw != null && raw !== '') {
        const parsed = parseInt(raw, 10);
        if (Number.isFinite(parsed) && parsed >= 0) return parsed;
      }
    }
  } catch (_e) {
    // Ignore storage access errors
  }
  return null;
}

function readSyncInt(key) {
  const val = readSyncIntOrNull(key);
  return val != null && val > 0 ? val : 0;
}

function readSyncDailyDates() {
  const out = new Set();
  const addList = (arr) => {
    if (Array.isArray(arr)) {
      arr.forEach((v) => { if (typeof v === 'string' && v.trim()) out.add(v.trim()); });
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
    // Ignore malformed or restricted storage
  }
  return Array.from(out);
}

const KIND_COLOR = {
  [FRAGMENT_KIND.SYMBOL]: '#B5811F',
  [FRAGMENT_KIND.PLACE]: '#1E8C88',
  [FRAGMENT_KIND.PERSON]: '#B22A2A',
  [FRAGMENT_KIND.PHENOMENON]: '#6E56B0',
};
const colorFor = (k) => KIND_COLOR[k] || '#6E56B0';
const KIND_LABEL = {
  [FRAGMENT_KIND.SYMBOL]: 'Symbols',
  [FRAGMENT_KIND.PLACE]: 'Places',
  [FRAGMENT_KIND.PERSON]: 'People',
  [FRAGMENT_KIND.PHENOMENON]: 'Phenomena',
};

const VARIANT = {
  unproven: {
    label: 'Unproven',
    color: '#525B63',
    line: 'No reading has been tested yet. Seal a belief at a chapter’s end; the next chapter bears it out, or betrays it.',
  },
  clear: {
    label: 'Clear-eyed',
    color: '#176F6B',
    line: 'You have read the hidden world true. Your worldview is steering toward an ending only the clear-sighted reach.',
  },
  half: {
    label: 'Half-deceived',
    color: '#9E6E14',
    line: 'Some readings held; others were subverted. The world is steering you toward a murkier end.',
  },
  deceived: {
    label: 'Deceived',
    color: '#B22A2A',
    line: 'The hidden world has misled you more than not. You are being drawn toward an ending built on false belief.',
  },
};

function Section({ title, count, children }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {count != null ? <Text style={styles.sectionCount}>{count}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export default function CodexScreen({ navigation }) {
  const { progress } = useGame();
  const storyCampaign = progress?.storyCampaign || null;
  const campaignStartedAt = storyCampaign?.startedAt ?? null;
  const rawUnderMap = storyCampaign?.underMap || null;
  const map = useMemo(() => normalizeUnderMap(rawUnderMap), [rawUnderMap]);
  const [sharing, setSharing] = useState(false);
  const [persistedStats, setPersistedStats] = useState(() => {
    const syncBest = readSyncIntOrNull(BEST_STREAK_STORAGE_KEY);
    return {
      goldCount: readSyncInt(FLAWLESS_MASTERY_STORAGE_KEY),
      bestStreak: syncBest ?? 0,
      hasBestStreakKey: syncBest != null,
      dailyDates: readSyncDailyDates(),
      pinnedLabels: readSyncPinnedLabels(campaignStartedAt),
      storyTruthEntries: readSyncStoryTruths(campaignStartedAt),
    };
  });

  useEffect(() => {
    let cancelled = false;
    const syncPersisted = async () => {
      let goldCount = readSyncInt(FLAWLESS_MASTERY_STORAGE_KEY);
      const syncBest = readSyncIntOrNull(BEST_STREAK_STORAGE_KEY);
      let bestStreak = syncBest ?? 0;
      let hasBestStreakKey = syncBest != null;
      const dateSet = new Set(readSyncDailyDates());
      let pinnedLabels = readSyncPinnedLabels(campaignStartedAt);
      let storyTruthEntries = readSyncStoryTruths(campaignStartedAt);
      try {
        const [rawGold, rawBest, rawDates, rawPinned, rawPerks, rawStoryTruths] = await Promise.all([
          AsyncStorage.getItem(FLAWLESS_MASTERY_STORAGE_KEY),
          AsyncStorage.getItem(BEST_STREAK_STORAGE_KEY),
          AsyncStorage.getItem(DAILY_COMPLETED_DATES_KEY),
          AsyncStorage.getItem(PINNED_CLUES_STORAGE_KEY),
          AsyncStorage.getItem(CASE_PERKS_STORAGE_KEY),
          AsyncStorage.getItem(STORY_TRUTHS_STORAGE_KEY),
        ]);
        const parsedGold = parseInt(rawGold || '0', 10);
        if (Number.isFinite(parsedGold) && parsedGold > goldCount) goldCount = parsedGold;
        if (rawBest != null && rawBest !== '') {
          const parsedBest = parseInt(rawBest, 10);
          if (Number.isFinite(parsedBest) && parsedBest >= 0) {
            hasBestStreakKey = true;
            if (parsedBest > bestStreak) bestStreak = parsedBest;
          }
        }
        if (rawDates) {
          const parsedDates = JSON.parse(rawDates);
          if (Array.isArray(parsedDates)) {
            parsedDates.forEach((d) => { if (typeof d === 'string' && d.trim()) dateSet.add(d.trim()); });
          }
        }
        const asyncPinned = extractCumulativePinnedLabels(
          rawPinned ? JSON.parse(rawPinned) : null,
          rawPerks ? JSON.parse(rawPerks) : null,
          campaignStartedAt,
        );
        if (asyncPinned != null && (pinnedLabels == null || asyncPinned.length > pinnedLabels.length)) {
          pinnedLabels = asyncPinned;
        }
        if (storyTruthEntries.length === 0 && rawStoryTruths) {
          const parsedTruths = extractCampaignStoryTruths(JSON.parse(rawStoryTruths), campaignStartedAt);
          if (parsedTruths.length > 0) storyTruthEntries = parsedTruths;
        }
      } catch (_e) {
        // Ignore unavailable AsyncStorage or malformed JSON
      }
      const nextDates = Array.from(dateSet);
      if (!cancelled) {
        setPersistedStats((prev) => {
          const samePinned =
            (prev.pinnedLabels == null && pinnedLabels == null)
            || (Array.isArray(prev.pinnedLabels) && Array.isArray(pinnedLabels)
              && prev.pinnedLabels.length === pinnedLabels.length
              && prev.pinnedLabels.every((v, i) => v === pinnedLabels[i]));
          if (
            prev.goldCount === goldCount
            && prev.bestStreak === bestStreak
            && prev.hasBestStreakKey === hasBestStreakKey
            && prev.dailyDates.length === nextDates.length
            && prev.dailyDates.every((d, i) => d === nextDates[i])
            && samePinned
            && prev.storyTruthEntries.length === storyTruthEntries.length
          ) {
            return prev;
          }
          return { goldCount, bestStreak, hasBestStreakKey, dailyDates: nextDates, pinnedLabels, storyTruthEntries };
        });
      }
    };
    syncPersisted();
    return () => {
      cancelled = true;
    };
  }, [rawUnderMap, campaignStartedAt]);

  const cl = useMemo(() => clarity(map), [map]);
  const variant = useMemo(() => endingVariant(map), [map]);
  const fl = useMemo(() => foil(map), [map]);
  const flPresence = useMemo(() => foilPresence(map), [map]);
  const flLine = flPresence >= 3 ? 'Ascendant. Their reading is becoming the truth of the hidden world.'
    : flPresence === 2 ? 'Walking Marden with a face now. The city is bending toward their reading.'
    : flPresence === 1 ? 'Glimpsed twice at the edges. Gaining ground each time you read wrong.'
    : 'A rumor at the margins: the road you did not take, waiting.';
  const depth = useMemo(() => mapDepth(map), [map]);
  const v = VARIANT[variant] || VARIANT.unproven;

  const theories = useMemo(() => [...map.theories].sort((a, b) => (b.chapter || 0) - (a.chapter || 0)), [map.theories]);
  const nodes = useMemo(() => {
    const out = [];
    const seenCasePair = new Set();
    const seenLabelPair = new Set();
    const seenRev = new Set();
    const norm = (val) => String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const normCase = (cn) => String(cn || '').replace(/[^a-z0-9]/gi, '').toUpperCase();

    const pushUnique = (item) => {
      const text = String(item?.revelation || item?.label || '').trim();
      const rev = norm(text);
      if (!rev) return;
      const cn = normCase(item?.caseNumber);
      const cpKey = cn && item?.pairId ? `${cn}::${norm(item.pairId)}` : '';
      const lpKey = cn && item?.aLabel && item?.bLabel
        ? `${cn}::${[norm(item.aLabel), norm(item.bLabel)].sort().join('::')}`
        : '';
      if ((cpKey && seenCasePair.has(cpKey)) || (lpKey && seenLabelPair.has(lpKey)) || seenRev.has(rev)) {
        return;
      }
      if (cpKey) seenCasePair.add(cpKey);
      if (lpKey) seenLabelPair.add(lpKey);
      seenRev.add(rev);
      out.push(item);
    };

    (Array.isArray(persistedStats.storyTruthEntries) ? persistedStats.storyTruthEntries : []).forEach((e) => {
      pushUnique({
        id: `story_${e.caseNumber || ''}_${e.pairId || ''}`,
        caseNumber: e.caseNumber,
        pairId: e.pairId,
        aLabel: e.aLabel,
        bLabel: e.bLabel,
        revelation: e.revelation,
        scope: 'chapter',
      });
    });
    map.nodes.forEach((n) => {
      if (!n || n.unresolvedReading || n.foilClaimed) return;
      pushUnique(n);
    });
    return out;
  }, [map.nodes, persistedStats.storyTruthEntries]);

  const currentChapter = Math.max(1, Number(progress?.storyCampaign?.chapter) || 1);
  const campaignDone = Boolean(progress?.storyCampaign?.completed);
  const totalIssues = 12;
  const issueLabel = `Issue ${String(currentChapter).padStart(2, '0')} of ${totalIssues}`;
  const seasonPct = useMemo(() => {
    if (campaignDone) {
      return depth.total > 0 ? Math.round(depth.ratio * 100) : 100;
    }
    if (nodes.length === 0 && depth.drawn === 0) return 0;
    const completedIssues = Math.max(0, currentChapter - 1);
    const localShare = depth.total > 0 ? depth.ratio : 0.5;
    return Math.min(95, Math.max(4, Math.round(((completedIssues + localShare) / totalIssues) * 100)));
  }, [campaignDone, currentChapter, depth.drawn, depth.ratio, depth.total, nodes.length]);
  const progressLine = useMemo(() => {
    const truthsText = `${nodes.length} ${nodes.length === 1 ? 'truth' : 'truths'} mapped`;
    if (campaignDone && depth.ratio >= 1) {
      return `The hidden world stands revealed · ${truthsText}`;
    }
    return `${truthsText} · ${issueLabel}`;
  }, [campaignDone, depth.ratio, issueLabel, nodes.length]);
  const motifs = useMemo(
    () => map.fragments.filter(isMotif).sort((a, b) => (b.seen || 0) - (a.seen || 0)),
    [map.fragments],
  );
  const pinnedFragments = useMemo(() => {
    if (Array.isArray(persistedStats.pinnedLabels)) {
      const pinnedSet = new Set(persistedStats.pinnedLabels);
      return map.fragments.filter((f) => f && pinnedSet.has(String(f.label || '').trim().toLowerCase()));
    }
    return map.fragments.filter(
      (f) => f && !f.synthetic && !f.autoAdded && !f.unpinned && (f.seen == null || f.seen >= 1),
    );
  }, [map.fragments, persistedStats.pinnedLabels]);
  const clueCount = Array.isArray(persistedStats.pinnedLabels)
    ? persistedStats.pinnedLabels.length
    : pinnedFragments.length;
  const kindCounts = useMemo(() => {
    const counts = {};
    pinnedFragments.forEach((f) => { counts[f.kind] = (counts[f.kind] || 0) + 1; });
    return counts;
  }, [pinnedFragments]);

  // Visual Issue Evidence Thread chaining PART A -> PART B -> PART C toward the active mystery theory
  const evidenceThread = useMemo(() => {
    const chPad = String(currentChapter).padStart(3, '0');
    const normCase = (cn) => String(cn || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
    const partANodes = nodes.filter((n) => normCase(n.caseNumber) === `${chPad}A`);
    const partBNodes = nodes.filter((n) => normCase(n.caseNumber) === `${chPad}B`);
    const unbucketed = nodes.filter((n) => !normCase(n.caseNumber));
    const aLead = partANodes[0]?.revelation || partANodes[0]?.label || unbucketed[0]?.revelation || unbucketed[0]?.label || null;
    const bLead = partBNodes[0]?.revelation || partBNodes[0]?.label || (partANodes.length === 0 && unbucketed.length > 3 ? (unbucketed[3]?.revelation || unbucketed[3]?.label) : null);
    const activeTheory = theories.find((t) => Number(t?.chapter) === currentChapter) || theories[0] || null;
    return {
      issueNum: String(currentChapter).padStart(2, '0'),
      partACount: partANodes.length || (aLead ? Math.min(3, unbucketed.length) : 0),
      partBCount: partBNodes.length || (bLead ? Math.max(0, unbucketed.length - 3) : 0),
      aLead,
      bLead,
      theoryText: activeTheory?.interpretation || null,
    };
  }, [currentChapter, nodes, theories]);

  const empty = clueCount === 0 && nodes.length === 0 && theories.length === 0;
  const daysMapped = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const dates = new Set();
    const addDate = (val) => {
      if (typeof val === 'string' && val.trim()) dates.add(val.trim());
    };
    const addList = (arr) => {
      if (Array.isArray(arr)) arr.forEach(addDate);
    };
    addList(persistedStats.dailyDates);
    addList(rawUnderMap?.dailyStirDates);
    addList(rawUnderMap?.dailyCompletedDates);
    addList(progress?.dailyCompletedDates);
    addList(progress?.dailyStats?.completedDates);
    addDate(map.lastDailyResolved);
    addDate(rawUnderMap?.dailyStirSettledDate);
    addDate(rawUnderMap?.dailyPracticeCompletedDate);
    if (map.dailyStir?.resolved) {
      addDate(map.dailyStir.date || todayKey);
    }
    if (pendingProbeBonus(map) > 0) {
      addDate(map.dailyStir?.date || todayKey);
    }
    return Math.max(dailyStreak(map), map.bestDailyStreak || 0, dates.size);
  }, [map, rawUnderMap, persistedStats.dailyDates, progress?.dailyCompletedDates, progress?.dailyStats?.completedDates]);

  const streakVal = persistedStats.hasBestStreakKey
    ? persistedStats.bestStreak
    : Math.max(
      bestFlawlessStreak(map),
      Number(rawUnderMap?.bestDailyFlawlessStreak) || 0,
      persistedStats.bestStreak,
    );

  return (
    <ScreenSurface variant="paper" frameless contentStyle={styles.surface}>
      <View style={styles.header}>
        <View style={styles.headRow}>
          <Text style={styles.kicker}>◇ THE UNDER-MAP</Text>
          <View style={styles.headActions}>
            {map.fragments.length > 0 ? (
              <Pressable
                onPress={() => setSharing(true)}
                style={styles.headerActionBtn}
                accessibilityRole="button"
                accessibilityLabel="Share Under-Map codex card"
              >
                <Text style={styles.shareLink}>SHARE</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => navigation.goBack()}
              style={styles.headerActionBtn}
              accessibilityRole="button"
              accessibilityLabel="Close Codex"
            >
              <Text style={styles.close}>✕</Text>
            </Pressable>
          </View>
        </View>
        <Text style={styles.title}>Your Reading of{'\n'}the Hidden World</Text>
        <View style={styles.depthWrap}>
          <View style={styles.depthTrack}><View style={[styles.depthFill, { width: `${Math.max(3, seasonPct)}%` }]} /></View>
          <Text style={styles.depthLabel}>{progressLine}</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
        {empty ? (
          <Text style={styles.empty}>
            Nothing mapped yet. Read the scenes, pin the underlined clues that don’t belong, and connect them on the Under-Map. Your reading of the hidden world will assemble here.
          </Text>
        ) : null}

        {/* Clean 3-metric overview strip (zero buzzword clutter) + Daily Threads bar */}
        <View style={styles.statStrip}>
          {[
            [nodes.length, 'TRUTHS', 'Campaign truths'],
            [clueCount, 'CLUES', 'Pinned clues'],
            [streakVal, 'BEST STREAK', streakVal > 0 ? 'Flawless map runs' : 'Clean runs in a row'],
          ].map(([n, l, def]) => (
            <View key={l} style={styles.stat}>
              <Text style={styles.statNum}>{n}</Text>
              <Text style={styles.statLabel}>{l}</Text>
              <Text style={styles.statDef}>{def}</Text>
            </View>
          ))}
        </View>
        <View style={styles.daysMappedBar}>
          <View style={styles.daysMappedCopy}>
            <Text style={styles.daysMappedLabel}>DAILY THREADS MAPPED</Text>
            <Text style={styles.daysMappedHint}>Optional Desk grids that bank bonus tools</Text>
          </View>
          <Text style={styles.daysMappedVal}>{daysMapped} {daysMapped === 1 ? 'DAY' : 'DAYS'}</Text>
        </View>

        {/* Visual Issue Evidence Thread: chains PART A -> PART B -> PART C theory */}
        {!empty ? (
          <View style={styles.threadCard} testID="codex-issue-evidence-thread">
            <Text style={styles.threadKicker}>{`ISSUE ${evidenceThread.issueNum} EVIDENCE THREAD`}</Text>
            <View style={styles.threadSteps}>
              <View style={styles.threadStep}>
                <View style={styles.threadStepHead}>
                  <View style={[styles.threadNodeDot, evidenceThread.aLead && styles.threadNodeDotActive]} />
                  <Text style={styles.threadStepLabel}>
                    {`PART A${evidenceThread.partACount > 0 ? ` · ${evidenceThread.partACount} ${evidenceThread.partACount === 1 ? 'TRUTH' : 'TRUTHS'}` : ''}`}
                  </Text>
                </View>
                <Text style={styles.threadStepCopy} numberOfLines={2}>
                  {evidenceThread.aLead || 'Pin underlined clues in Part A and map their first thread.'}
                </Text>
              </View>
              <Text style={styles.threadArrow}>↓</Text>
              <View style={styles.threadStep}>
                <View style={styles.threadStepHead}>
                  <View style={[styles.threadNodeDot, evidenceThread.bLead && styles.threadNodeDotActive]} />
                  <Text style={styles.threadStepLabel}>
                    {`PART B${evidenceThread.partBCount > 0 ? ` · ${evidenceThread.partBCount} ${evidenceThread.partBCount === 1 ? 'TRUTH' : 'TRUTHS'}` : ''}`}
                  </Text>
                </View>
                <Text style={styles.threadStepCopy} numberOfLines={2}>
                  {evidenceThread.bLead || 'Follow the trail into Part B to expand the Under-Map.'}
                </Text>
              </View>
              <Text style={styles.threadArrow}>↓</Text>
              <View style={styles.threadStep}>
                <View style={styles.threadStepHead}>
                  <View style={[styles.threadNodeDot, evidenceThread.theoryText && styles.threadNodeDotTheory]} />
                  <Text style={styles.threadStepLabel}>PART C · THEORY</Text>
                </View>
                <Text style={styles.threadStepCopy} numberOfLines={2}>
                  {evidenceThread.theoryText
                    ? `“${evidenceThread.theoryText}”`
                    : 'Commit what you believe at Part C’s threshold.'}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* PILLAR 1: MAPPED TRUTHS */}
        <Section title="MAPPED TRUTHS" count={nodes.length}>
          <Text style={styles.sectionSub}>Campaign truths linked from story clues across Marden.</Text>
          {nodes.length > 0 ? (
            nodes.map((n, i) => (
              <View key={i} style={styles.truth}>
                <Text style={[styles.truthMark, n.scope === 'arc' && styles.truthMarkArc]}>{n.scope === 'arc' ? '◆' : '•'}</Text>
                <View style={{ flex: 1 }}>
                  {n.scope === 'arc' ? <Text style={styles.arcTag}>ARC TRUTH · cross-issue discovery</Text> : null}
                  <Text style={styles.truthText}>{n.revelation || n.label}</Text>
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.sectionEmpty}>Link pairs on the Under-Map to record your first truth here.</Text>
          )}
        </Section>

        {/* PILLAR 2: CLUES & MOTIFS */}
        {clueCount > 0 ? (
          <Section title="CLUES & MOTIFS" count={clueCount}>
            <View style={styles.kindRow}>
              {Object.keys(KIND_LABEL).map((k) => (
                <View key={k} style={styles.kindChip}>
                  <View style={[styles.kdot, { backgroundColor: colorFor(k), shadowColor: colorFor(k) }]} />
                  <Text style={styles.kindCount}>{kindCounts[k] || 0}</Text>
                  <Text style={styles.kindName}>{KIND_LABEL[k]}</Text>
                </View>
              ))}
            </View>
            {motifs.length > 0 ? (
              <View style={styles.motifGroup}>
                <Text style={styles.motifSubhead}>RECURRING MOTIFS ({motifs.length})</Text>
                <View style={styles.motifWrap}>
                  {motifs.map((f) => {
                    const key = isKeystone(f);
                    return (
                      <View key={f.id} style={[styles.motif, key && styles.motifKey]}>
                        <View style={[styles.kdot, { backgroundColor: colorFor(f.kind), shadowColor: colorFor(f.kind) }]} />
                        <Text style={styles.motifLabel}>{f.label}</Text>
                        <Text style={styles.motifSeen}>×{f.seen || 1}{key ? ' · keystone' : ''}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : (
              <Text style={styles.sectionSubAfter}>Clues that resurface across issues gather here as recurring motifs.</Text>
            )}
          </Section>
        ) : null}

        {/* PILLAR 3: BELIEFS & ENDINGS */}
        <Section title="BELIEFS & ENDINGS" count={theories.length}>
          {/* Worldview / ending steer */}
          <View style={[styles.worldview, { borderColor: v.color + '66' }]}>
            <Text style={styles.worldviewKicker}>WHERE YOUR BELIEFS STEER</Text>
            <Text style={[styles.worldviewLabel, { color: v.color }]}>{v.label}</Text>
            {theories.length === 0 ? (
              <Text style={styles.worldviewStarterHint} testID="codex-belief-starter-hint">
                Sealed in Part C: finish Parts A & B, then commit what you believe at the chapter climax.
              </Text>
            ) : null}
            {cl.resolved > 0 ? (
              <Text style={styles.worldviewClarity}>You read the hidden world true {cl.correct} of {cl.resolved} times · {Math.round(cl.ratio * 100)}% clarity</Text>
            ) : null}
            <Text style={styles.worldviewLine}>{v.line}</Text>
          </View>

          {/* The Other Reader: the road not taken, given a face */}
          {fl ? (
            <View style={styles.foilCard}>
              <Text style={styles.foilKicker}>◆ THE OTHER READER{fl.name ? ` · ${String(fl.name).toUpperCase()}` : ''}</Text>
              <Text style={styles.foilBelief}>“{fl.belief}”</Text>
              <Text style={styles.foilLine}>{flLine}</Text>
            </View>
          ) : null}

          {theories.length > 0 ? (
            <View style={styles.beliefList}>
              {theories.map((t, i) => {
                const status = t.correct == null ? 'unproven' : t.correct ? 'true' : 'false';
                return (
                  <View key={i} style={styles.belief}>
                    <View style={styles.beliefHead}>
                      <Text style={styles.beliefChapter}>CH {String(t.chapter || 0).padStart(3, '0')}</Text>
                      <Text style={[
                        styles.beliefStatus,
                        status === 'true' && { color: '#9E6E14' },
                        status === 'false' && { color: '#B22A2A' },
                      ]}>
                        {status === 'true' ? 'HELD TRUE' : status === 'false' ? 'SUBVERTED' : 'UNPROVEN'}
                      </Text>
                    </View>
                    <Text style={styles.beliefText}>“{t.interpretation}”</Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </Section>

        <View style={{ height: 28 }} />
        {/* FIELD NOTES glossary: every system lesson, re-readable any time. */}
        <Section title="Field notes" count={FIELD_NOTE_LIST.length}>
          {FIELD_NOTE_LIST.map((n) => (
            <View key={n.key} style={styles.fieldNote}>
              <View style={styles.fieldNoteHead}>
                <MaterialCommunityIcons name={n.icon || 'notebook-outline'} size={15} color="#B22A2A" />
                <Text style={styles.fieldNoteTitle}>{n.title}</Text>
              </View>
              <Text style={styles.fieldNoteBody}>{n.body}</Text>
            </View>
          ))}
        </Section>
      </ScrollView>

      <ShareCard
        visible={sharing}
        map={map}
        chapter={progress?.storyCampaign?.chapter || null}
        onClose={() => setSharing(false)}
      />
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: { paddingHorizontal: 0, paddingVertical: 0 },
  header: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 14 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  kicker: { overflow: 'visible', fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 2.6, color: '#B5811F' },
  close: { fontFamily: FONTS.monoBold, fontSize: 18, color: '#1F2224' },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerActionBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  shareLink: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 2, color: '#176F6B' },
  fieldNote: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    backgroundColor: '#FDFBF7',
    padding: 15,
    gap: 6,
    marginBottom: 10,
    shadowColor: '#1F2224',
    shadowOpacity: 0.07,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  fieldNoteHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldNoteTitle: { fontFamily: FONTS.secondaryBold, fontSize: 15, color: '#1F2224' },
  fieldNoteBody: { fontFamily: FONTS.primary, fontSize: 13.5, lineHeight: 20, color: '#525B63' },
  title: { overflow: 'visible', fontFamily: FONTS.secondaryBold, fontSize: 30, lineHeight: 34, color: '#1F2224' },

  depthWrap: { marginTop: 16 },
  depthTrack: { height: 4, borderRadius: 3, backgroundColor: 'rgba(31, 34, 36, 0.10)', overflow: 'hidden' },
  depthFill: { height: 4, borderRadius: 3, backgroundColor: '#C89228' },
  depthLabel: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.6, color: '#525B63', marginTop: 7 },

  scroll: { flex: 1 },
  scrollBody: { paddingHorizontal: 22, paddingTop: 6, paddingBottom: 44 },
  empty: { fontFamily: FONTS.primary, fontSize: 14.5, lineHeight: 22, color: '#525B63', marginVertical: 24 },

  worldview: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    backgroundColor: '#FDFBF7',
    marginTop: 8,
    shadowColor: '#1F2224',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  worldviewKicker: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 2, color: '#7A828A' },
  worldviewLabel: { fontFamily: FONTS.secondaryBold, fontSize: 26, marginTop: 6 },
  worldviewStarterHint: { fontFamily: FONTS.mono, fontSize: 11, lineHeight: 16, letterSpacing: 0.3, color: '#9E6E14', marginTop: 6 },
  worldviewClarity: { fontFamily: FONTS.mono, fontSize: 11, letterSpacing: 0.4, color: '#525B63', marginTop: 8 },
  worldviewLine: { fontFamily: FONTS.primary, fontSize: 14, lineHeight: 21, color: '#525B63', marginTop: 10 },
  foilCard: {
    borderWidth: 1,
    borderColor: 'rgba(178, 42, 42, 0.28)',
    borderRadius: 18,
    padding: 18,
    backgroundColor: '#FDFBF7',
    marginTop: 12,
    shadowColor: '#1F2224',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  foilKicker: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 2, color: '#B22A2A' },
  foilBelief: { fontFamily: FONTS.secondaryBold, fontSize: 17.5, lineHeight: 24, color: '#1F2224', marginTop: 8 },
  foilLine: { fontFamily: FONTS.primary, fontSize: 13.5, lineHeight: 20, color: '#525B63', marginTop: 8 },

  statStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    shadowColor: '#1F2224',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  stat: { width: '33.33%', paddingHorizontal: 6, paddingVertical: 6, alignItems: 'center' },
  statMuted: { opacity: 0.78 },
  statNum: { fontFamily: FONTS.secondaryBold, fontSize: 24, color: '#1F2224' },
  statLabel: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 0.8, color: '#B5811F', marginTop: 2, textAlign: 'center' },
  statDef: { fontFamily: FONTS.primary, fontSize: 11, lineHeight: 15, color: '#525B63', marginTop: 2, textAlign: 'center' },
  daysMappedBar: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    backgroundColor: '#FDFBF7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    shadowColor: '#1F2224',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  daysMappedCopy: { flex: 1, gap: 2 },
  daysMappedLabel: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 1.4, color: '#525B63' },
  daysMappedHint: { fontFamily: FONTS.primary, fontSize: 12, color: '#7A828A' },
  daysMappedVal: { fontFamily: FONTS.monoBold, fontSize: 12, letterSpacing: 1, color: '#176F6B' },
  threadCard: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    backgroundColor: '#FDFBF7',
    gap: 10,
    shadowColor: '#1F2224',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  threadKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.8,
    color: '#B5811F',
  },
  threadSteps: {
    gap: 4,
  },
  threadStep: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F7F3EA',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.07)',
    gap: 3,
  },
  threadStepHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  threadNodeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(31, 34, 36, 0.18)',
  },
  threadNodeDotActive: {
    backgroundColor: '#1E8C88',
  },
  threadNodeDotTheory: {
    backgroundColor: '#B22A2A',
  },
  threadStepLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: '#525B63',
  },
  threadStepCopy: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 19,
    color: '#1F2224',
  },
  threadArrow: {
    alignSelf: 'center',
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    color: '#C89228',
    lineHeight: 14,
  },
  milestonesBox: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    backgroundColor: '#FDFBF7',
    gap: 8,
  },
  milestonesKicker: { fontFamily: FONTS.mono, fontSize: 9.5, letterSpacing: 1.5, color: '#7A828A' },
  milestonesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  milestonePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.10)',
    backgroundColor: '#F7F3EA',
  },
  milestonePillText: { fontFamily: FONTS.primary, fontSize: 11.5, color: '#525B63' },

  section: { marginTop: 26 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  sectionTitle: { fontFamily: FONTS.secondaryBold, fontSize: 18, color: '#1F2224', letterSpacing: 0.6 },
  sectionCount: { fontFamily: FONTS.monoBold, fontSize: 11, color: '#B5811F' },
  sectionSub: { fontFamily: FONTS.primary, fontSize: 13.5, lineHeight: 19, color: '#525B63', marginTop: -4, marginBottom: 12 },
  sectionSubAfter: { fontFamily: FONTS.primary, fontSize: 12.5, lineHeight: 18, color: '#7A828A', marginTop: 10 },
  sectionEmpty: { fontFamily: FONTS.primary, fontSize: 13.5, lineHeight: 20, color: '#7A828A' },
  motifGroup: { marginTop: 14, gap: 8 },
  motifSubhead: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 1.4, color: '#7A828A' },
  beliefList: { marginTop: 14 },

  belief: { borderLeftWidth: 2.5, borderLeftColor: '#C89228', paddingLeft: 13, marginBottom: 14 },
  beliefHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  beliefChapter: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 1.4, color: '#525B63' },
  beliefStatus: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 1.4, color: '#7A828A' },
  beliefText: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: 15, lineHeight: 22, color: '#1F2224' },

  truth: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
    backgroundColor: '#FDFBF7',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    padding: 13,
  },
  truthMark: { fontFamily: FONTS.monoBold, fontSize: 13, color: '#1E8C88', lineHeight: 21 },
  truthMarkArc: { color: '#B5811F' },
  arcTag: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 1.1, color: '#B5811F', marginBottom: 3 },
  truthText: { fontFamily: FONTS.secondary, fontSize: 14.5, lineHeight: 21, color: '#1F2224' },

  motifWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  motif: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.10)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  motifKey: { borderColor: '#C89228', backgroundColor: 'rgba(200, 146, 40, 0.12)' },
  motifLabel: { fontFamily: FONTS.primarySemiBold, fontSize: 12.5, color: '#1F2224' },
  motifSeen: { fontFamily: FONTS.mono, fontSize: 10.5, color: '#7A828A' },

  kindRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  kindChip: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6 },
  kindCount: { fontFamily: FONTS.secondaryBold, fontSize: 16, color: '#1F2224' },
  kindName: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.6, color: '#525B63' },

  kdot: { width: 8, height: 8, borderRadius: 4 },
});
