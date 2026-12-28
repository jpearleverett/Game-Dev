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
const STORY_TRUTHS_STORAGE_KEY = 'dead_letters_story_truths_v1';

function extractCampaignPinnedLabels(record, campaignStartedAt) {
  if (!record || typeof record !== 'object' || !Array.isArray(record.labels)) return null;
  const recStart = record.startedAt ?? null;
  const campStart = campaignStartedAt ?? null;
  if (campStart != null && recStart != null && String(recStart) !== String(campStart)) {
    return null;
  }
  const unique = [];
  const seen = new Set();
  record.labels.forEach((l) => {
    const clean = String(l || '').trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
  });
  return unique;
}

function readSyncPinnedLabels(campaignStartedAt) {
  try {
    const fromGlobal = extractCampaignPinnedLabels(globalThis?.__DEAD_LETTERS_PINNED_CLUES__, campaignStartedAt);
    if (fromGlobal != null) return fromGlobal;
  } catch (_e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(PINNED_CLUES_STORAGE_KEY);
      if (raw) {
        const fromStorage = extractCampaignPinnedLabels(JSON.parse(raw), campaignStartedAt);
        if (fromStorage != null) return fromStorage;
      }
    }
  } catch (_e) { /* ignore */ }
  return null;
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

function readSyncInt(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const parsed = parseInt(window.localStorage.getItem(key) || '0', 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
  } catch (_e) {
    // Ignore storage access errors
  }
  return 0;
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
  [FRAGMENT_KIND.SYMBOL]: COLORS.kindSymbol,
  [FRAGMENT_KIND.PLACE]: COLORS.kindPlace,
  [FRAGMENT_KIND.PERSON]: COLORS.kindPerson,
  [FRAGMENT_KIND.PHENOMENON]: COLORS.kindPhenomenon,
};
const colorFor = (k) => KIND_COLOR[k] || COLORS.underViolet;
const KIND_LABEL = {
  [FRAGMENT_KIND.SYMBOL]: 'Symbols',
  [FRAGMENT_KIND.PLACE]: 'Places',
  [FRAGMENT_KIND.PERSON]: 'People',
  [FRAGMENT_KIND.PHENOMENON]: 'Phenomena',
};

const VARIANT = {
  unproven: {
    label: 'Unproven',
    color: COLORS.textMuted,
    line: 'No reading has been tested yet. Seal a belief at a chapter’s end; the next chapter bears it out, or betrays it.',
  },
  clear: {
    label: 'Clear-eyed',
    color: COLORS.underCyan,
    line: 'You have read the hidden world true. Your worldview is steering toward an ending only the clear-sighted reach.',
  },
  half: {
    label: 'Half-deceived',
    color: COLORS.amberLight,
    line: 'Some readings held; others were subverted. The world is steering you toward a murkier end.',
  },
  deceived: {
    label: 'Deceived',
    color: COLORS.bloodRed,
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
  const [persistedStats, setPersistedStats] = useState(() => ({
    goldCount: readSyncInt(FLAWLESS_MASTERY_STORAGE_KEY),
    bestStreak: readSyncInt(BEST_STREAK_STORAGE_KEY),
    dailyDates: readSyncDailyDates(),
    pinnedLabels: readSyncPinnedLabels(campaignStartedAt),
    storyTruthEntries: readSyncStoryTruths(campaignStartedAt),
  }));

  useEffect(() => {
    let cancelled = false;
    const syncPersisted = async () => {
      let goldCount = readSyncInt(FLAWLESS_MASTERY_STORAGE_KEY);
      let bestStreak = readSyncInt(BEST_STREAK_STORAGE_KEY);
      const dateSet = new Set(readSyncDailyDates());
      let pinnedLabels = readSyncPinnedLabels(campaignStartedAt);
      let storyTruthEntries = readSyncStoryTruths(campaignStartedAt);
      try {
        const [rawGold, rawBest, rawDates, rawPinned, rawStoryTruths] = await Promise.all([
          AsyncStorage.getItem(FLAWLESS_MASTERY_STORAGE_KEY),
          AsyncStorage.getItem(BEST_STREAK_STORAGE_KEY),
          AsyncStorage.getItem(DAILY_COMPLETED_DATES_KEY),
          AsyncStorage.getItem(PINNED_CLUES_STORAGE_KEY),
          AsyncStorage.getItem(STORY_TRUTHS_STORAGE_KEY),
        ]);
        const parsedGold = parseInt(rawGold || '0', 10);
        const parsedBest = parseInt(rawBest || '0', 10);
        if (Number.isFinite(parsedGold) && parsedGold > goldCount) goldCount = parsedGold;
        if (Number.isFinite(parsedBest) && parsedBest > bestStreak) bestStreak = parsedBest;
        if (rawDates) {
          const parsedDates = JSON.parse(rawDates);
          if (Array.isArray(parsedDates)) {
            parsedDates.forEach((d) => { if (typeof d === 'string' && d.trim()) dateSet.add(d.trim()); });
          }
        }
        if (pinnedLabels == null && rawPinned) {
          const parsedPinned = extractCampaignPinnedLabels(JSON.parse(rawPinned), campaignStartedAt);
          if (parsedPinned != null) pinnedLabels = parsedPinned;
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
            && prev.dailyDates.length === nextDates.length
            && prev.dailyDates.every((d, i) => d === nextDates[i])
            && samePinned
            && prev.storyTruthEntries.length === storyTruthEntries.length
          ) {
            return prev;
          }
          return { goldCount, bestStreak, dailyDates: nextDates, pinnedLabels, storyTruthEntries };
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

  const streakVal = Math.max(
    bestFlawlessStreak(map),
    Number(rawUnderMap?.bestDailyFlawlessStreak) || 0,
    persistedStats.bestStreak,
  );

  return (
    <ScreenSurface variant="default" glow="violet" frameless contentStyle={styles.surface}>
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
            Nothing mapped yet. Read the scenes, collect the anomalies that don’t belong, and connect them on the Under-Map. Your reading of the hidden world will assemble here.
          </Text>
        ) : null}

        {/* Clean 3-metric overview strip (zero buzzword clutter) + Daily Threads bar */}
        <View style={styles.statStrip}>
          {[
            [nodes.length, 'TRUTHS', 'Campaign truths'],
            [clueCount, 'CLUES', 'Pinned anomalies'],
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
                        status === 'true' && { color: COLORS.amberLight },
                        status === 'false' && { color: COLORS.bloodRed },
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
                <MaterialCommunityIcons name={n.icon || 'notebook-outline'} size={14} color={COLORS.underCyan} />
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
  // RN 0.86 defaults every <Text> to overflow:'hidden' (defaultTextToOverflowHidden),
  // which clips this glow to the text box. RN prepends its default, so this wins.
  kicker: { overflow: 'visible', fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 2.6, color: COLORS.underCyan, textShadowColor: COLORS.underCyanGlow, textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } },
  close: { fontFamily: FONTS.mono, fontSize: 18, color: COLORS.textSecondary },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerActionBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  shareLink: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 2, color: COLORS.underCyan },
  fieldNote: {
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(125,211,252,0.18)',
    backgroundColor: 'rgba(14,18,28,0.5)', padding: 13, gap: 6, marginBottom: 8,
  },
  fieldNoteHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldNoteTitle: { fontFamily: FONTS.primarySemiBold, fontSize: 13.5, color: COLORS.textPrimary },
  fieldNoteBody: { fontFamily: FONTS.primary, fontSize: 12.5, lineHeight: 19, color: COLORS.textSecondary },
  // RN 0.86 defaults every <Text> to overflow:'hidden' (defaultTextToOverflowHidden),
  // which clips this glow to the text box. RN prepends its default, so this wins.
  title: { overflow: 'visible', fontFamily: FONTS.secondaryBold, fontSize: 29, lineHeight: 32, color: '#f3eeff', textShadowColor: COLORS.underGlow, textShadowRadius: 26, textShadowOffset: { width: 0, height: 0 } },

  depthWrap: { marginTop: 16 },
  depthTrack: { height: 4, borderRadius: 3, backgroundColor: 'rgba(167,139,250,0.18)', overflow: 'hidden' },
  depthFill: { height: 4, borderRadius: 3, backgroundColor: COLORS.underViolet },
  depthLabel: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.6, color: COLORS.textMuted, marginTop: 7 },

  scroll: { flex: 1 },
  scrollBody: { paddingHorizontal: 22, paddingTop: 6, paddingBottom: 44 },
  empty: { fontFamily: FONTS.primary, fontSize: 14, lineHeight: 22, color: COLORS.textMuted, marginVertical: 24 },

  worldview: { borderWidth: 1, borderRadius: 16, padding: 18, backgroundColor: 'rgba(20,16,30,0.6)', marginTop: 8 },
  worldviewKicker: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 2, color: COLORS.textMuted },
  worldviewLabel: { fontFamily: FONTS.secondaryBold, fontSize: 26, marginTop: 6 },
  worldviewStarterHint: { fontFamily: FONTS.mono, fontSize: 11, lineHeight: 16, letterSpacing: 0.3, color: COLORS.amberLight, marginTop: 6 },
  worldviewClarity: { fontFamily: FONTS.mono, fontSize: 11, letterSpacing: 0.4, color: COLORS.textSecondary, marginTop: 8 },
  worldviewLine: { fontFamily: FONTS.primary, fontSize: 13.5, lineHeight: 21, color: COLORS.textSecondary, marginTop: 10 },
  foilCard: { borderWidth: 1, borderColor: COLORS.bloodRed + '55', borderRadius: 16, padding: 18, backgroundColor: 'rgba(30,14,16,0.55)', marginTop: 12 },
  foilKicker: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 2, color: COLORS.bloodRed },
  foilBelief: { fontFamily: FONTS.secondaryBold, fontSize: 17, lineHeight: 24, color: COLORS.textPrimary, marginTop: 8 },
  foilLine: { fontFamily: FONTS.primary, fontSize: 13, lineHeight: 20, color: COLORS.textSecondary, marginTop: 8 },

  statStrip: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 18, marginHorizontal: -6 },
  stat: { width: '33.33%', paddingHorizontal: 6, paddingVertical: 8, alignItems: 'center' },
  statMuted: { opacity: 0.78 },
  statNum: { fontFamily: FONTS.secondaryBold, fontSize: 22, color: COLORS.underViolet },
  statLabel: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.8, color: COLORS.textMuted, marginTop: 2, textAlign: 'center' },
  statDef: { fontFamily: FONTS.primary, fontSize: 10.5, lineHeight: 14, color: COLORS.textSecondary, marginTop: 2, textAlign: 'center' },
  daysMappedBar: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.2)',
    backgroundColor: 'rgba(20,16,30,0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  daysMappedCopy: { flex: 1, gap: 2 },
  daysMappedLabel: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.4, color: COLORS.textMuted },
  daysMappedHint: { fontFamily: FONTS.primary, fontSize: 11.5, color: COLORS.textSecondary },
  daysMappedVal: { fontFamily: FONTS.monoBold, fontSize: 12, letterSpacing: 1, color: COLORS.underCyan },
  milestonesBox: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.22)',
    backgroundColor: 'rgba(18, 15, 24, 0.45)',
    gap: 8,
  },
  milestonesKicker: { fontFamily: FONTS.mono, fontSize: 9.5, letterSpacing: 1.5, color: COLORS.textMuted },
  milestonesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  milestonePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.26)',
    backgroundColor: 'rgba(167, 139, 250, 0.08)',
  },
  milestonePillText: { fontFamily: FONTS.primary, fontSize: 11, color: COLORS.textSecondary },

  section: { marginTop: 26 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  sectionTitle: { fontFamily: FONTS.secondaryBold, fontSize: 17, color: '#e9e2ff', letterSpacing: 1 },
  sectionCount: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.textMuted },
  sectionSub: { fontFamily: FONTS.primary, fontSize: 12.5, lineHeight: 18, color: COLORS.textSecondary, marginTop: -4, marginBottom: 12 },
  sectionSubAfter: { fontFamily: FONTS.primary, fontSize: 12, lineHeight: 18, color: COLORS.textMuted, marginTop: 10 },
  sectionEmpty: { fontFamily: FONTS.primary, fontSize: 13, lineHeight: 19, color: COLORS.textMuted },
  motifGroup: { marginTop: 14, gap: 8 },
  motifSubhead: { fontFamily: FONTS.mono, fontSize: 10, letterSpacing: 1.4, color: COLORS.textMuted },
  beliefList: { marginTop: 14 },

  belief: { borderLeftWidth: 2, borderLeftColor: 'rgba(167,139,250,0.4)', paddingLeft: 12, marginBottom: 14 },
  beliefHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  beliefChapter: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.4, color: COLORS.textMuted },
  beliefStatus: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 1.4, color: COLORS.textMuted },
  beliefText: { fontFamily: FONTS.sansItalic || FONTS.primary, fontSize: 14.5, lineHeight: 21, color: COLORS.textPrimary },

  truth: { flexDirection: 'row', gap: 10, marginBottom: 13 },
  truthMark: { fontFamily: FONTS.mono, fontSize: 13, color: COLORS.underCyan, lineHeight: 21 },
  truthMarkArc: { color: COLORS.amberLight },
  arcTag: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 1.1, color: COLORS.amberLight, marginBottom: 3 },
  truthText: { fontFamily: FONTS.primary, fontSize: 14, lineHeight: 21, color: COLORS.textSecondary },

  motifWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  motif: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(167,139,250,0.22)', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 7 },
  motifKey: { borderColor: 'rgba(241,197,114,0.5)', backgroundColor: 'rgba(241,197,114,0.08)' },
  motifLabel: { fontFamily: FONTS.primary, fontSize: 12.5, color: COLORS.textPrimary },
  motifSeen: { fontFamily: FONTS.mono, fontSize: 10.5, color: COLORS.textMuted },

  kindRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kindChip: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6 },
  kindCount: { fontFamily: FONTS.secondaryBold, fontSize: 16, color: COLORS.textPrimary },
  kindName: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.6, color: COLORS.textMuted },

  kdot: { width: 8, height: 8, borderRadius: 4, shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
});
