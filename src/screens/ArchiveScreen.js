import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ScreenSurface from '../components/ScreenSurface';
import SecondaryButton from '../components/SecondaryButton';
import ComicPanelCard from '../components/ComicPanelCard';
import { COMIC_SCREENS } from '../assets/comicAssets';
import Reveal from '../components/motion/Reveal';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import {
  getStoryEntry,
  getStoryEntryAsync,
  isDynamicChapter,
  resolveStoryPathKey,
  subscribeGeneratedCache,
  getGeneratedCacheVersion,
} from '../data/storyContent';
import { formatCaseOutlierThemes } from '../utils/themeDisplay';

const FIRST_KEYS = ['1A', '1B', '1C'];
const FIRST_BRANCH_MODIFIERS = {
  '1A': '+1 RELAY',
  '1B': '+1 CLEAR',
  '1C': 'DELAY 1L',
};
const SECOND_SUFFIXES = ['2A', '2B', '2C'];
const STORY_TRUTHS_STORAGE_KEY = 'dead_letters_story_truths_v1';
const CASE_MASTERY_STORAGE_KEY = 'dead_letters_case_mastery_v1';

const ArchiveCaseCard = React.memo(function ArchiveCaseCard({ item, onSelectCase }) {
  return (
    <View style={[styles.caseCard, !item.unlocked && styles.caseCardLocked]}>
      <View style={styles.cardCornerOverlay} pointerEvents="none">
        <View style={[styles.cardCornerTick, styles.cardCornerTR]} />
        <View style={[styles.cardCornerTick, styles.cardCornerBR]} />
      </View>
      <View style={styles.caseHeader}>
        <Text style={styles.caseNumber}>#{item.caseNumber}</Text>
        <View style={styles.statusPillGroup}>
          {item.solved && item.earnedGold ? (
            <View style={styles.goldBadge} testID={`archive-gold-badge-${item.caseNumber}`}>
              <Text style={styles.goldBadgeText}>★ GOLD</Text>
            </View>
          ) : null}
          {item.solved && item.earnedPurist ? (
            <View style={styles.puristBadge} testID={`archive-purist-badge-${item.caseNumber}`}>
              <Text style={styles.puristBadgeText}>✦ PURIST</Text>
            </View>
          ) : null}
          <View
            style={[
              styles.caseStatus,
              item.solved && styles.caseStatusSolved,
              item.failed && styles.caseStatusFailed,
              !item.unlocked && styles.caseStatusLocked,
            ]}
          >
            <Text style={styles.caseStatusText}>
              {item.solved ? 'Closed' : item.failed ? 'Failed' : item.unlocked ? 'Open' : 'Locked'}
            </Text>
          </View>
        </View>
      </View>
      <Text style={styles.caseTitle}>{item.title}</Text>
      {item.themeLine ? (
        <Text style={styles.caseThemes}>{item.themeLine}</Text>
      ) : null}
      {item.unlocked ? (
        <View style={styles.coverageBadge} testID={`archive-coverage-${item.caseNumber}`}>
          <MaterialCommunityIcons name="source-branch" size={13} color="#9E6E14" />
          <Text style={styles.coverageText}>{item.coverageLabel}</Text>
        </View>
      ) : null}
      {item.unlocked && item.hasAlternateBranch ? (
        <Pressable
          style={styles.replayBranchCtaProminent}
          onPress={() => onSelectCase?.(item.id, { replayFromStart: true })}
          accessibilityRole="button"
          accessibilityLabel={`Replay alternate branch for ${item.title}`}
          testID={`archive-replay-${item.caseNumber}`}
        >
          <MaterialCommunityIcons name="replay" size={16} color="#1F2224" />
          <Text style={styles.replayBranchCtaProminentText}>REPLAY ALTERNATE BRANCH</Text>
        </Pressable>
      ) : null}
      {item.unlocked ? (
        <View style={styles.branchTreeBox} testID={`archive-branch-tree-${item.caseNumber}`}>
          <View style={styles.branchRow}>
            <Text style={styles.branchTierLabel}>CHOICE 1</Text>
            <View style={styles.branchPillGroup}>
              {FIRST_KEYS.map((k) => {
                const taken = item.takenFirstSet.has(k);
                if (!taken) {
                  return (
                    <Pressable
                      key={k}
                      style={[styles.branchPill, styles.branchPillOpenInteractive]}
                      onPress={() => onSelectCase?.(item.id, { replayFromStart: true, targetBranch: k })}
                      accessibilityRole="button"
                      accessibilityLabel={`Replay ${item.title} to explore choice ${k}`}
                      testID={`archive-open-branch-${item.caseNumber}-${k}`}
                    >
                      <Text style={styles.branchPillTextOpen}>{`↻ ${k} · OPEN`}</Text>
                    </Pressable>
                  );
                }
                return (
                  <View
                    key={k}
                    style={[styles.branchPill, styles.branchPillTaken]}
                  >
                    <Text style={[styles.branchPillText, styles.branchPillTextTaken]}>
                      {`✓ ${k}`}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
          <View style={styles.branchRow}>
            <Text style={styles.branchTierLabel}>CHOICE 2</Text>
            <View style={styles.branchPillGroup}>
              {SECOND_SUFFIXES.map((k) => {
                const taken = item.takenSecondSuffixSet.has(k);
                if (!taken) {
                  return (
                    <Pressable
                      key={k}
                      style={[styles.branchPill, styles.branchPillOpenInteractive]}
                      onPress={() => onSelectCase?.(item.id, { replayFromStart: true, targetBranch: k })}
                      accessibilityRole="button"
                      accessibilityLabel={`Replay ${item.title} to explore choice ${k}`}
                      testID={`archive-open-branch-${item.caseNumber}-${k}`}
                    >
                      <Text style={styles.branchPillTextOpen}>{`↻ ${k} · OPEN`}</Text>
                    </Pressable>
                  );
                }
                return (
                  <View
                    key={k}
                    style={[styles.branchPill, styles.branchPillTaken]}
                  >
                    <Text style={[styles.branchPillText, styles.branchPillTextTaken]}>
                      {`✓ ${k}`}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
          <View style={styles.branchPreviewTagRow} testID={`archive-branch-preview-tags-${item.caseNumber}`}>
            <View style={styles.branchPreviewTag}>
              <Text style={styles.branchPreviewTagText}>ALT WITNESSES</Text>
            </View>
            <View style={styles.branchPreviewTag}>
              <Text style={styles.branchPreviewTagText}>DIFF STARTING PERKS</Text>
            </View>
            <View style={styles.branchPreviewTag}>
              <Text style={styles.branchPreviewTagText}>MAIN SAVE SAFE</Text>
            </View>
          </View>
          <Text style={styles.branchDiffHint} testID={`archive-branch-hint-${item.caseNumber}`}>
            {`${Math.max(0, 6 - (item.takenFirstSet.size + item.takenSecondSuffixSet.size))} open branch choices unlock alternate scenes, witnesses, and starting perks`}
          </Text>
        </View>
      ) : null}
      {item.unlocked ? (
        <View style={styles.actionRow}>
          <SecondaryButton
            label={item.solved || item.failed ? 'Review Case' : 'Investigate'}
            icon={item.solved
              ? <MaterialCommunityIcons name="check" size={18} color={COLORS.textSecondary} />
              : item.failed
                ? <MaterialCommunityIcons name="close" size={18} color={COLORS.textSecondary} />
                : <MaterialCommunityIcons name="magnify" size={18} color={COLORS.textSecondary} />
            }
            onPress={() => onSelectCase?.(item.id)}
          />
        </View>
      ) : null}
    </View>
  );
});

function extractCampaignCaseMastery(record, campaignStartedAt) {
  if (!record || typeof record !== 'object' || !record.byCase || typeof record.byCase !== 'object') return {};
  const recStart = record.startedAt ?? null;
  const campStart = campaignStartedAt ?? null;
  if (campStart != null && recStart != null && String(recStart) !== String(campStart)) {
    return {};
  }
  return record.byCase;
}

function readSyncCaseMastery(campaignStartedAt) {
  try {
    const fromGlobal = extractCampaignCaseMastery(globalThis?.__DEAD_LETTERS_CASE_MASTERY__, campaignStartedAt);
    if (Object.keys(fromGlobal).length > 0) return fromGlobal;
  } catch (_e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CASE_MASTERY_STORAGE_KEY);
      if (raw) {
        const fromStorage = extractCampaignCaseMastery(JSON.parse(raw), campaignStartedAt);
        if (Object.keys(fromStorage).length > 0) return fromStorage;
      }
    }
  } catch (_e) { /* ignore */ }
  return {};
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

function validGeneratedTitle(value) {
  return typeof value === 'string' && value.trim() && value.trim() !== 'Untitled' ? value.trim() : null;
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

function formatArchiveThemeLine(item) {
  const main = String(item?.mainTheme?.name || '').trim();
  const outlier = String(formatCaseOutlierThemes(item, { includeIcon: false, separator: ' · ' }) || '').trim();
  if (!main && !outlier) return null;
  if (!outlier) return `◆ ${main}`;
  if (!main) return `◆ ${outlier}`;
  const stem = (s) => s.toLowerCase().replace(/^the\s+/, '').replace(/[^a-z]/g, '').slice(0, 7);
  const mainStem = stem(main);
  const outlierStem = stem(outlier);
  if (mainStem && outlierStem && (mainStem === outlierStem || outlier.toLowerCase().includes(mainStem) || main.toLowerCase().includes(outlierStem))) {
    return `◆ ${outlier}`;
  }
  return `◆ ${main} · ${outlier}`;
}

export default function ArchiveScreen({ cases = [], progress, onSelectCase, onBack }) {
  const storyCacheVersion = useSyncExternalStore(
    subscribeGeneratedCache,
    getGeneratedCacheVersion,
    getGeneratedCacheVersion,
  );
  const storyCampaign = progress?.storyCampaign || {};
  const campaignStartedAt = storyCampaign?.startedAt ?? null;
  const completedCaseNumbers = storyCampaign.completedCaseNumbers || [];
  const activeCaseNumber = storyCampaign.activeCaseNumber || '001A';
  const branchingChoices = Array.isArray(storyCampaign.branchingChoices)
    ? storyCampaign.branchingChoices
    : [];
  const underMap = storyCampaign.underMap || null;
  const [hydratedTitles, setHydratedTitles] = useState({});
  const [persistedTruths, setPersistedTruths] = useState(() => readSyncStoryTruths(campaignStartedAt));
  const [caseMasteryByCase, setCaseMasteryByCase] = useState(() => readSyncCaseMastery(campaignStartedAt));

  useEffect(() => {
    let cancelled = false;
    const syncTruthsAndMastery = async () => {
      let entries = readSyncStoryTruths(campaignStartedAt);
      let mastery = readSyncCaseMastery(campaignStartedAt);
      try {
        const [rawTruths, rawMastery] = await Promise.all([
          entries.length === 0 ? AsyncStorage.getItem(STORY_TRUTHS_STORAGE_KEY) : Promise.resolve(null),
          Object.keys(mastery).length === 0 ? AsyncStorage.getItem(CASE_MASTERY_STORAGE_KEY) : Promise.resolve(null),
        ]);
        if (rawTruths) {
          entries = extractCampaignStoryTruths(JSON.parse(rawTruths), campaignStartedAt);
        }
        if (rawMastery) {
          mastery = extractCampaignCaseMastery(JSON.parse(rawMastery), campaignStartedAt);
        }
      } catch (_e) { /* ignore */ }
      if (!cancelled) {
        if (entries.length > 0) {
          setPersistedTruths((prev) => (prev.length === entries.length ? prev : entries));
        }
        if (Object.keys(mastery).length > 0) {
          setCaseMasteryByCase((prev) => (
            Object.keys(prev).length === Object.keys(mastery).length ? prev : mastery
          ));
        }
      }
    };
    syncTruthsAndMastery();
    return () => {
      cancelled = true;
    };
  }, [campaignStartedAt, underMap?.nodes?.length]);

  const truthsByCase = useMemo(() => {
    const buckets = {};
    const norm = (val) => String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const normCase = (cn) => String(cn || '').replace(/[^a-z0-9]/gi, '').toUpperCase();

    const getBucket = (cn) => {
      if (!buckets[cn]) {
        buckets[cn] = { count: 0, pairIds: new Set(), labelPairs: new Set(), revs: new Set() };
      }
      return buckets[cn];
    };

    const addUniqueTruth = (cnRaw, { pairId = '', labelPair = '', rev = '' }) => {
      const cn = normCase(cnRaw);
      if (!cn) return;
      const b = getBucket(cn);
      if ((pairId && b.pairIds.has(pairId)) || (labelPair && b.labelPairs.has(labelPair)) || (rev && b.revs.has(rev))) {
        return;
      }
      if (pairId) b.pairIds.add(pairId);
      if (labelPair) b.labelPairs.add(labelPair);
      if (rev) b.revs.add(rev);
      b.count += 1;
    };

    // 1. Persisted story truths (exact per-chapter pairId/labelPair truth ledger; includes Part B Pair D)
    (Array.isArray(persistedTruths) ? persistedTruths : []).forEach((e) => {
      const cn = normCase(e.caseNumber);
      if (!cn) return;
      const pairId = e.pairId ? norm(e.pairId) : '';
      const labelPair = e.aLabel && e.bLabel ? [norm(e.aLabel), norm(e.bLabel)].sort().join('::') : '';
      const rev = norm(e.revelation);
      addUniqueTruth(cn, { pairId, labelPair, rev });
    });

    // 2. Fallback / supplement from confirmed underMap.nodes (strictly deduped against persisted truths)
    if (underMap && Array.isArray(underMap.nodes)) {
      const confirmed = underMap.nodes.filter(
        (n) => n && Boolean(String(n.revelation || n.label || '').trim()) && !n.unresolvedReading && !n.foilClaimed,
      );
      const fragments = Array.isArray(underMap.fragments) ? underMap.fragments : [];
      const connections = Array.isArray(underMap.connections) ? underMap.connections : [];
      const fragById = new Map(fragments.map((f) => [f.id, f]));
      const connByNodeId = new Map();
      connections.forEach((c) => {
        if (c?.relationId && !connByNodeId.has(`node_${c.relationId}`)) {
          connByNodeId.set(`node_${c.relationId}`, c);
        }
      });

      confirmed.forEach((node) => {
        const conn = connByNodeId.get(node.id);
        const rev = norm(node.revelation || node.label);
        let labelPair = '';
        const caseHits = new Set();
        if (node.caseNumber) caseHits.add(normCase(node.caseNumber));
        if (conn) {
          const fa = fragById.get(conn.a);
          const fb = fragById.get(conn.b);
          if (fa?.label && fb?.label) {
            labelPair = [norm(fa.label), norm(fb.label)].sort().join('::');
          } else if (conn.a && conn.b) {
            labelPair = [String(conn.a), String(conn.b)].sort().join('::');
          }
          [fa, fb].forEach((f) => {
            if (!f) return;
            if (f.caseNumber) caseHits.add(normCase(f.caseNumber));
            if (f.lastCaseNumber) caseHits.add(normCase(f.lastCaseNumber));
            if (Array.isArray(f.discoveredInCases)) {
              f.discoveredInCases.forEach((c) => { if (c) caseHits.add(normCase(c)); });
            }
          });
        }
        // Only attribute cross-case nodes to a case if that case doesn't already have a complete persisted ledger
        caseHits.forEach((cn) => {
          const existing = buckets[cn];
          if (existing && existing.pairIds.size > 0 && !existing.revs.has(rev)) {
            // Skip stray cross-case leakage into a chapter whose own board pairs are already persisted
            return;
          }
          addUniqueTruth(cn, { pairId: node.pairId ? norm(node.pairId) : '', labelPair, rev });
        });
      });
    }

    const counts = {};
    Object.keys(buckets).forEach((cn) => {
      counts[cn] = buckets[cn].count;
    });
    return counts;
  }, [underMap, persistedTruths]);

  const enrichedCases = useMemo(() => {
    const unlockedIds = progress?.unlockedCaseIds || [];
    const solvedIds = progress?.solvedCaseIds || [];
    const failedIds = progress?.failedCaseIds || [];
    const out = [];
    for (let i = 0; i < cases.length; i += 1) {
      const caseData = cases[i];
      const unlocked = unlockedIds.includes(caseData.id)
        || completedCaseNumbers.includes(caseData.caseNumber)
        || caseData.caseNumber === activeCaseNumber;
      const solved = solvedIds.includes(caseData.id)
        || completedCaseNumbers.includes(caseData.caseNumber);
      if (!unlocked && !solved && caseData.caseNumber !== '001A') continue;

      const failed = failedIds.includes(caseData.id);
      const pathKey = resolveStoryPathKey(caseData.caseNumber, storyCampaign);
      const prevPath = getPreviousBranchingPath(caseData.caseNumber, branchingChoices);
      const cachedEntry = getStoryEntry(caseData.caseNumber, pathKey, prevPath);
      const campaignGeneratedTitle =
        validGeneratedTitle(storyCampaign?.generatedSubchapters?.[caseData.caseNumber]?.title)
        || validGeneratedTitle(storyCampaign?.generatedTitles?.[caseData.caseNumber]);
      const resolvedTitle =
        validGeneratedTitle(cachedEntry?.title)
        || validGeneratedTitle(hydratedTitles[caseData.caseNumber])
        || campaignGeneratedTitle
        || caseData.title;

      const caseBranches = branchingChoices.filter(
        (bc) => bc?.caseNumber === caseData.caseNumber,
      );
      const completedBranch = caseBranches.find((bc) => bc?.isComplete !== false) || caseBranches[0] || null;
      const takenFirstSet = new Set(
        caseBranches.map((bc) => String(bc?.firstChoice || '').trim().toUpperCase()).filter(Boolean),
      );
      const takenSecondSuffixSet = new Set(
        caseBranches
          .map((bc) => {
            const raw = String(bc?.secondChoice || '').trim().toUpperCase();
            const match = raw.match(/(2[ABC])$/);
            return match ? match[1] : '';
          })
          .filter(Boolean),
      );

      const normCn = String(caseData.caseNumber || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
      const persistedMastery = caseMasteryByCase[normCn] || caseMasteryByCase[caseData.caseNumber] || null;
      const descentRecord = underMap?.descents?.[caseData.caseNumber] || underMap?.descents?.[normCn] || null;
      const earnedGold = Boolean(persistedMastery?.gold || descentRecord?.goldMastery === true);
      const earnedPurist = Boolean(persistedMastery?.purist || descentRecord?.puristBonus === true);

      const truthsMapped = truthsByCase[caseData.caseNumber] || 0;
      const branchLabel = completedBranch?.secondChoice
        ? `Branch ${completedBranch.secondChoice} explored`
        : solved
          ? 'Branch explored'
          : 'Branch open';
      const coverageLabel = `${truthsMapped} ${truthsMapped === 1 ? 'truth' : 'truths'} mapped · ${branchLabel}`;
      out.push({
        ...caseData,
        title: resolvedTitle,
        themeLine: formatArchiveThemeLine(caseData),
        pathKey,
        prevPath,
        unlocked,
        solved,
        failed,
        earnedGold,
        earnedPurist,
        coverageLabel,
        takenFirstSet,
        takenSecondSuffixSet,
        hasAlternateBranch: takenFirstSet.size > 0 || solved || failed,
      });
    }
    return out;
  }, [
      cases,
      progress,
      storyCampaign,
      completedCaseNumbers,
      activeCaseNumber,
      branchingChoices,
      truthsByCase,
      caseMasteryByCase,
      underMap?.descents,
      hydratedTitles,
      storyCacheVersion,
    ],
  );

  // Issue 01 · Parts A, B, C roadmap + explored routes counter
  const roadmapSummary = useMemo(() => {
    const activeChapterNum = Math.max(1, Number(storyCampaign?.chapter) || 1);
    const chPad = String(activeChapterNum).padStart(3, '0');
    const parts = ['A', 'B', 'C'].map((letter) => {
      const cn = `${chPad}${letter}`;
      const isDone = completedCaseNumbers.includes(cn);
      const isOpen = cn === activeCaseNumber || enrichedCases.some((c) => c.caseNumber === cn && c.unlocked);
      return { letter, caseNumber: cn, isDone, isOpen };
    });
    const exploredRoutes = enrichedCases.reduce(
      (sum, c) => sum + c.takenFirstSet.size + c.takenSecondSuffixSet.size,
      0,
    );
    const totalRoutes = Math.max(6, enrichedCases.length * 6);
    return {
      issueLabel: `ISSUE ${String(activeChapterNum).padStart(2, '0')} · PARTS A, B, C`,
      parts,
      exploredRoutes,
      totalRoutes,
    };
  }, [storyCampaign?.chapter, completedCaseNumbers, activeCaseNumber, enrichedCases]);

  // Async-hydrate any dynamic chapter titles from AsyncStorage if not yet warm in RAM
  useEffect(() => {
    const missing = enrichedCases.filter(
      (c) => isDynamicChapter(c.caseNumber) && !hydratedTitles[c.caseNumber],
    );
    if (!missing.length) return undefined;
    let cancelled = false;
    Promise.all(
      missing.map(async (c) => {
        try {
          const entry = await getStoryEntryAsync(c.caseNumber, c.pathKey, c.prevPath);
          const title = validGeneratedTitle(entry?.title);
          return title ? [c.caseNumber, title] : null;
        } catch (_e) {
          return null;
        }
      }),
    ).then((pairs) => {
      if (cancelled) return;
      const updates = {};
      pairs.forEach((p) => {
        if (p) updates[p[0]] = p[1];
      });
      if (Object.keys(updates).length > 0) {
        setHydratedTitles((prev) => ({ ...prev, ...updates }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enrichedCases, hydratedTitles]);

  const reducedMotion = !!progress?.settings?.reducedMotion;

  return (
    <ScreenSurface variant="paper" contentStyle={styles.surface}>
      <View style={styles.stickyHeader} testID="archive-sticky-header">
        <SecondaryButton label="Back" arrow size="compact" onPress={onBack} />
        <Text style={styles.stickyHeaderTitle} numberOfLines={1}>CASE ARCHIVE</Text>
        <View style={styles.stickyHeaderSpacer} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.titleBlock}>
          <Text style={styles.eyebrow}>MARDEN RECORDS ANNEX</Text>
          <Text style={styles.title}>CASE ARCHIVE</Text>
          <Text style={styles.subtitle}>Season 1 · The Under-Map of Marden</Text>
        </View>

        <View style={styles.roadmapCard} testID="archive-issue-roadmap">
          <View style={styles.roadmapTopRow}>
            <Text style={styles.roadmapTitle}>{roadmapSummary.issueLabel}</Text>
            <Text style={styles.roadmapRoutes}>
              {`${roadmapSummary.exploredRoutes} / ${roadmapSummary.totalRoutes} routes explored`}
            </Text>
          </View>
          <View style={styles.roadmapPartsRow}>
            {roadmapSummary.parts.map((p) => (
              <View
                key={p.caseNumber}
                style={[
                  styles.roadmapPartPill,
                  p.isDone && styles.roadmapPartPillDone,
                  !p.isDone && p.isOpen && styles.roadmapPartPillOpen,
                ]}
              >
                <Text
                  style={[
                    styles.roadmapPartText,
                    p.isDone && styles.roadmapPartTextDone,
                    !p.isDone && p.isOpen && styles.roadmapPartTextOpen,
                  ]}
                >
                  {p.isDone ? `✓ PART ${p.letter}` : p.isOpen ? `◆ PART ${p.letter}` : `PART ${p.letter}`}
                </Text>
              </View>
            ))}
          </View>
          <Text style={styles.roadmapReassurance} testID="archive-replay-reassurance">
            {`Replay any branch freely · your main Issue ${String(Math.max(1, Number(storyCampaign?.chapter) || 1)).padStart(2, '0')} progress stays safe`}
          </Text>
        </View>

        <ComicPanelCard
          source={COMIC_SCREENS.sealed_dossier}
          issueTag="RECORDS ANNEX · OPEN DOSSIERS"
          anomalyLevel="subtle"
          aspectRatio={4 / 3}
          fullBleed
          compact
          reducedMotion={reducedMotion}
        />

        <View style={styles.caseStack}>
          {enrichedCases.map((item) => (
            <ArchiveCaseCard
              key={item.id}
              item={item}
              onSelectCase={onSelectCase}
            />
          ))}
        </View>

        <View style={styles.futureBlock}>
          <Text style={styles.futureTitle}>12-Chapter Living Chronicle</Text>
          <Text style={styles.futureMeta}>
            {completedCaseNumbers.length} of 36 subchapters filed in this playthrough
          </Text>
          <Text style={styles.futureCopy}>
            Each new chapter takes shape from the underlined clues Ray Coyle pins and the beliefs you seal at every threshold.
          </Text>
        </View>
      </ScrollView>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: {
    paddingHorizontal: SPACING.sm,
    paddingTop: 0,
  },
  stickyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(31, 34, 36, 0.08)',
    backgroundColor: '#F7F3EA',
    zIndex: 10,
  },
  stickyHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 3,
    color: '#525B63',
  },
  stickyHeaderSpacer: {
    width: 68,
  },
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: SPACING.sm,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.lg,
  },
  titleBlock: { gap: 4 },
  eyebrow: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 3.2, color: '#B5811F', textTransform: 'uppercase' },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 30,
    color: '#1F2224',
    letterSpacing: 2.2,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontFamily: FONTS.mono,
    fontSize: 11.5,
    color: '#525B63',
    letterSpacing: 1.4,
  },
  roadmapCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    backgroundColor: '#FDFBF7',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    gap: 10,
    shadowColor: '#1F2224',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  roadmapTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  roadmapTitle: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.5,
    color: '#B5811F',
  },
  roadmapRoutes: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 0.5,
    color: '#525B63',
  },
  roadmapPartsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  roadmapPartPill: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.10)',
    backgroundColor: '#F7F3EA',
    alignItems: 'center',
  },
  roadmapPartPillDone: {
    borderColor: 'rgba(30, 140, 136, 0.40)',
    backgroundColor: 'rgba(30, 140, 136, 0.10)',
  },
  roadmapPartPillOpen: {
    borderColor: 'rgba(200, 146, 40, 0.50)',
    backgroundColor: 'rgba(200, 146, 40, 0.14)',
  },
  roadmapPartText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 0.9,
    color: '#7A828A',
  },
  roadmapPartTextDone: {
    fontFamily: FONTS.monoBold,
    color: '#176F6B',
  },
  roadmapPartTextOpen: {
    fontFamily: FONTS.monoBold,
    color: '#9E6E14',
  },
  roadmapReassurance: {
    fontFamily: FONTS.primary,
    fontSize: 12,
    lineHeight: 17,
    color: '#525B63',
    textAlign: 'center',
  },
  caseStack: {
    gap: SPACING.md,
  },
  caseCard: {
    position: 'relative',
    borderRadius: 18,
    borderWidth: 1,
    borderLeftWidth: 3.5,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    borderLeftColor: '#C89228',
    backgroundColor: '#FDFBF7',
    padding: SPACING.lg,
    gap: SPACING.sm,
    overflow: 'hidden',
    shadowColor: '#1F2224',
    shadowOpacity: 0.09,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  cardCornerOverlay: {
    position: 'absolute',
    top: 6,
    right: 6,
    bottom: 6,
    width: 14,
  },
  cardCornerTick: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderColor: 'rgba(200, 146, 40, 0.36)',
  },
  cardCornerTR: { top: 0, right: 0, borderTopWidth: 1.5, borderRightWidth: 1.5 },
  cardCornerBR: { bottom: 0, right: 0, borderBottomWidth: 1.5, borderRightWidth: 1.5 },
  branchPreviewTagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  branchPreviewTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(200, 146, 40, 0.32)',
    backgroundColor: 'rgba(200, 146, 40, 0.10)',
  },
  branchPreviewTagText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    letterSpacing: 0.7,
    color: '#9E6E14',
  },
  branchDiffHint: {
    fontFamily: FONTS.primary,
    fontSize: 12,
    lineHeight: 17,
    color: '#525B63',
    marginTop: 2,
  },
  caseCardLocked: {
    opacity: 0.58,
  },
  caseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPillGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  goldBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(200, 146, 40, 0.55)',
    backgroundColor: 'rgba(200, 146, 40, 0.14)',
  },
  goldBadgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    color: '#9E6E14',
  },
  puristBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(30, 140, 136, 0.45)',
    backgroundColor: 'rgba(30, 140, 136, 0.10)',
  },
  puristBadgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    color: '#176F6B',
  },
  caseNumber: {
    fontFamily: FONTS.monoBold,
    fontSize: 12.5,
    color: '#525B63',
    letterSpacing: 1.6,
  },
  caseStatus: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.10)',
    backgroundColor: '#F7F3EA',
  },
  caseStatusSolved: {
    borderColor: 'rgba(200, 146, 40, 0.42)',
    backgroundColor: 'rgba(200, 146, 40, 0.12)',
  },
  caseStatusFailed: {
    borderColor: 'rgba(178, 42, 42, 0.40)',
    backgroundColor: 'rgba(178, 42, 42, 0.10)',
  },
  caseStatusLocked: {
    borderColor: 'rgba(31, 34, 36, 0.08)',
    backgroundColor: '#EFEBE1',
  },
  caseStatusText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    color: '#1F2224',
    letterSpacing: 1.2,
  },
  caseTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 20,
    color: '#1F2224',
    letterSpacing: 0.4,
  },
  caseThemes: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    color: '#525B63',
    letterSpacing: 0.4,
  },
  coverageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(200, 146, 40, 0.35)',
    backgroundColor: 'rgba(200, 146, 40, 0.10)',
  },
  coverageText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.5,
    color: '#9E6E14',
  },
  replayBranchCtaProminent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#F7F3EA',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.14)',
  },
  replayBranchCtaProminentText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: '#1F2224',
  },
  branchTreeBox: {
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#F7F3EA',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
  },
  branchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  branchTierLabel: {
    width: 60,
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1,
    color: '#525B63',
  },
  branchPillGroup: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  branchPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  branchPillTaken: {
    minHeight: 38,
    backgroundColor: 'rgba(200, 146, 40, 0.14)',
    borderColor: 'rgba(200, 146, 40, 0.55)',
  },
  branchPillOpen: {
    backgroundColor: '#FDFBF7',
    borderColor: 'rgba(31, 34, 36, 0.10)',
  },
  branchPillOpenInteractive: {
    minHeight: 38,
    paddingHorizontal: 10,
    backgroundColor: '#FDFBF7',
    borderColor: 'rgba(30, 140, 136, 0.45)',
  },
  branchPillTextOpen: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: '#176F6B',
  },
  branchPillText: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 0.6,
    color: '#7A828A',
  },
  branchPillTextTaken: {
    fontFamily: FONTS.monoBold,
    color: '#9E6E14',
  },
  actionRow: {
    gap: 8,
    marginTop: 4,
  },
  replayBranchBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(200, 146, 40, 0.45)',
    backgroundColor: 'rgba(200, 146, 40, 0.10)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  replayBranchText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.3,
    color: '#9E6E14',
  },
  lockedCopy: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.xs,
    color: '#7A828A',
    letterSpacing: 1.2,
  },
  futureBlock: {
    borderRadius: 18,
    borderWidth: 1,
    borderLeftWidth: 3.5,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    borderLeftColor: '#B22A2A',
    backgroundColor: '#FDFBF7',
    padding: SPACING.lg,
    gap: SPACING.sm,
    shadowColor: '#1F2224',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
  },
  futureTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 19,
    color: '#1F2224',
    letterSpacing: 0.4,
  },
  futureMeta: {
    fontFamily: FONTS.mono,
    fontSize: 11.5,
    color: '#B5811F',
    letterSpacing: 0.8,
  },
  futureCopy: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    color: '#525B63',
    lineHeight: 21,
  },
});
