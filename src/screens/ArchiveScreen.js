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
const SECOND_SUFFIXES = ['2A', '2B', '2C'];
const STORY_TRUTHS_STORAGE_KEY = 'dead_letters_story_truths_v1';
const CASE_MASTERY_STORAGE_KEY = 'dead_letters_case_mastery_v1';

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

  const enrichedCases = useMemo(
    () =>
      cases
        .map((caseData) => {
          const unlockedIds = progress?.unlockedCaseIds || [];
          const solvedIds = progress?.solvedCaseIds || [];
          const failedIds = progress?.failedCaseIds || [];
          const unlocked = unlockedIds.includes(caseData.id)
            || completedCaseNumbers.includes(caseData.caseNumber)
            || caseData.caseNumber === activeCaseNumber;
          const solved = solvedIds.includes(caseData.id)
            || completedCaseNumbers.includes(caseData.caseNumber);
          const failed = failedIds.includes(caseData.id);

          // Resolve generated title from cache / campaign state before falling back to static title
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
          return {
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
          };
        })
        .filter((c) => c.unlocked || c.solved || c.caseNumber === '001A'),
    [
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
    <ScreenSurface variant="default" accentColor={COLORS.accentPrimary} contentStyle={styles.surface}>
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
          {enrichedCases.map((item, idx) => (
            <Reveal key={item.id} index={Math.min(idx, 8)} reducedMotion={reducedMotion} distance={12} style={[styles.caseCard, !item.unlocked && styles.caseCardLocked]}>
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
                  <View style={[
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
                  <MaterialCommunityIcons name="source-branch" size={13} color={COLORS.amberLight} />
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
                  <MaterialCommunityIcons name="replay" size={16} color="#17120C" />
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
              ) : (
                <Text style={styles.lockedCopy}>Unlocks as the investigation progresses.</Text>
              )}
            </Reveal>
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
    borderBottomColor: 'rgba(245, 230, 205, 0.12)',
    backgroundColor: 'rgba(13, 11, 10, 0.88)',
    zIndex: 10,
  },
  stickyHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 3,
    color: COLORS.accentSecondary,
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
  titleBlock: { gap: 2 },
  eyebrow: { fontFamily: FONTS.monoBold, fontSize: FONT_SIZES.xs, letterSpacing: 4, color: COLORS.accentSecondary, textTransform: 'uppercase' },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.display,
    color: COLORS.offWhite,
    letterSpacing: 4,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    letterSpacing: 2,
  },
  roadmapCard: {
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.28)',
    backgroundColor: 'rgba(18, 15, 22, 0.65)',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    gap: 10,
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
    color: COLORS.amberLight,
  },
  roadmapRoutes: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 0.5,
    color: COLORS.textSecondary,
  },
  roadmapPartsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  roadmapPartPill: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.14)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    alignItems: 'center',
  },
  roadmapPartPillDone: {
    borderColor: 'rgba(125, 206, 160, 0.45)',
    backgroundColor: 'rgba(125, 206, 160, 0.12)',
  },
  roadmapPartPillOpen: {
    borderColor: 'rgba(212, 168, 87, 0.5)',
    backgroundColor: 'rgba(212, 168, 87, 0.14)',
  },
  roadmapPartText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 0.9,
    color: COLORS.textMuted,
  },
  roadmapPartTextDone: {
    fontFamily: FONTS.monoBold,
    color: '#7DCEA0',
  },
  roadmapPartTextOpen: {
    fontFamily: FONTS.monoBold,
    color: COLORS.amberLight,
  },
  roadmapReassurance: {
    fontFamily: FONTS.primary,
    fontSize: 11.5,
    lineHeight: 16,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  caseStack: {
    gap: SPACING.md,
  },
  caseCard: {
    position: 'relative',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderColor: 'rgba(212, 168, 87, 0.24)',
    borderLeftColor: COLORS.accentSecondary,
    backgroundColor: 'rgba(0,0,0,0.30)',
    padding: SPACING.lg,
    gap: SPACING.sm,
    overflow: 'hidden',
  },
  cardCornerOverlay: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    width: 14,
  },
  cardCornerTick: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderColor: 'rgba(241, 197, 114, 0.48)',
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
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.28)',
    backgroundColor: 'rgba(212, 168, 87, 0.08)',
  },
  branchPreviewTagText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    letterSpacing: 0.7,
    color: COLORS.amberLight,
  },
  branchDiffHint: {
    fontFamily: FONTS.primary,
    fontSize: 11,
    lineHeight: 15,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  caseCardLocked: {
    opacity: 0.6,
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
    borderRadius: RADIUS.md,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.65)',
    backgroundColor: 'rgba(212, 168, 87, 0.22)',
  },
  goldBadgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    color: COLORS.amberLight,
  },
  puristBadge: {
    borderRadius: RADIUS.md,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(130, 212, 232, 0.55)',
    backgroundColor: 'rgba(130, 212, 232, 0.14)',
  },
  puristBadgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.9,
    color: COLORS.underCyan,
  },
  caseNumber: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    letterSpacing: 1.6,
  },
  caseStatus: {
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.panelOutline,
    backgroundColor: 'rgba(21, 24, 32, 0.8)',
  },
  caseStatusSolved: {
    borderColor: 'rgba(241, 197, 114, 0.4)',
    backgroundColor: 'rgba(241, 197, 114, 0.18)',
  },
  caseStatusFailed: {
    borderColor: 'rgba(196, 92, 92, 0.4)',
    backgroundColor: 'rgba(196, 92, 92, 0.18)',
  },
  caseStatusLocked: {
    borderColor: 'rgba(90, 90, 90, 0.4)',
    backgroundColor: 'rgba(40, 42, 48, 0.4)',
  },
  caseStatusText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textPrimary,
    letterSpacing: 1.4,
  },
  caseTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.textPrimary,
    letterSpacing: 2,
  },
  caseThemes: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    letterSpacing: 1.2,
  },
  coverageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.35)',
    backgroundColor: 'rgba(212, 168, 87, 0.12)',
  },
  coverageText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.5,
    color: COLORS.amberLight,
  },
  replayBranchCtaProminent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.amberLight,
    borderWidth: 1,
    borderColor: '#F6D893',
  },
  replayBranchCtaProminentText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11.5,
    letterSpacing: 1.2,
    color: '#17120C',
  },
  branchTreeBox: {
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: RADIUS.sm,
    backgroundColor: 'rgba(18, 15, 22, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.08)',
  },
  branchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  branchTierLabel: {
    width: 60,
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 1,
    color: COLORS.textMuted,
  },
  branchPillGroup: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  branchPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  branchPillTaken: {
    minHeight: 38,
    backgroundColor: 'rgba(212, 168, 87, 0.18)',
    borderColor: 'rgba(212, 168, 87, 0.65)',
  },
  branchPillOpen: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(245, 230, 205, 0.14)',
  },
  branchPillOpenInteractive: {
    minHeight: 38,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(103, 232, 249, 0.1)',
    borderColor: 'rgba(103, 232, 249, 0.45)',
  },
  branchPillTextOpen: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: COLORS.underCyan,
  },
  branchPillText: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 0.6,
    color: COLORS.textMuted,
  },
  branchPillTextTaken: {
    fontFamily: FONTS.monoBold,
    color: COLORS.amberLight,
  },
  actionRow: {
    gap: 8,
    marginTop: 2,
  },
  replayBranchBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(212, 168, 87, 0.45)',
    backgroundColor: 'rgba(212, 168, 87, 0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  replayBranchText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.3,
    color: COLORS.amberLight,
  },
  lockedCopy: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    letterSpacing: 1.2,
  },
  futureBlock: {
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderColor: COLORS.panelOutline,
    borderLeftColor: COLORS.textMuted,
    backgroundColor: 'rgba(0,0,0,0.28)',
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  futureTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.textPrimary,
    letterSpacing: 2,
  },
  futureMeta: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    letterSpacing: 1.2,
  },
  futureCopy: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: FONT_SIZES.md * 1.4,
  },
});
