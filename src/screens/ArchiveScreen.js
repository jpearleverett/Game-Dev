import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import Svg, { Path as SvgPath } from 'react-native-svg';

import ScreenSurface from '../components/ScreenSurface';
import { ALABASTER_ASSETS } from '../assets/alabasterAssets';
import { FONTS } from '../constants/typography';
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

const ROMAN_LIST = [
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
];
function toRoman(num) {
  const n = Math.max(1, Number(num) || 1);
  return ROMAN_LIST[n - 1] || String(n);
}

const ArchiveCaseCard = React.memo(function ArchiveCaseCard({ item, index, onSelectCase }) {
  const romanLabel = toRoman(index + 1);
  const railNodes = useMemo(() => ([
    ...FIRST_KEYS.map((k) => ({ key: k, taken: item.takenFirstSet.has(k) })),
    ...SECOND_SUFFIXES.map((k) => ({ key: k, taken: item.takenSecondSuffixSet.has(k) })),
  ]), [item.takenFirstSet, item.takenSecondSuffixSet]);

  // Continuous prefix progress: completed nodes ALWAYS light 0..completedNodes-1
  // with gold connecting segment ONLY between completed nodes (never an isolated gold dot!).
  const rawTakenCount = railNodes.filter((n) => n.taken).length;
  const completedNodes = item.solved
    ? Math.max(3, rawTakenCount)
    : rawTakenCount;
  const clampedCompleted = Math.min(railNodes.length, Math.max(0, completedNodes));
  const goldSpanPct = clampedCompleted <= 1
    ? 0
    : Math.min(100, Math.round(((clampedCompleted - 1) / (railNodes.length - 1)) * 100));
  const showWaxSeal = Boolean(item.solved || clampedCompleted > 0);

  return (
    <Pressable
      onPress={() => item.unlocked && onSelectCase?.(item.id)}
      disabled={!item.unlocked}
      accessibilityRole="button"
      accessibilityLabel={`${romanLabel}. ${item.title}`}
      style={({ pressed }) => [
        styles.monographCard,
        !item.unlocked && styles.monographCardLocked,
        pressed && item.unlocked && styles.monographCardPressed,
      ]}
    >
      {/* Inline crimson wax seal seated directly after the bold 21px serif title */}
      <View style={styles.monographTitleRow}>
        <Text style={styles.monographTitle} numberOfLines={2}>
          {`${romanLabel}. ${item.title}`}
        </Text>
        {item.unlocked && showWaxSeal ? (
          <Image
            source={ALABASTER_ASSETS.wax_seal}
            style={styles.monographWaxImg}
            contentFit="contain"
          />
        ) : null}
      </View>

      {/* Continuous 1px hairline track running behind 6 prefix-aligned branch progress dots */}
      {item.unlocked ? (
        <View style={styles.dotRailWrap} testID={`archive-branch-tree-${item.caseNumber}`}>
          <View style={styles.railTrackBase} pointerEvents="none">
            <View style={[styles.railTrackGold, { width: `${goldSpanPct}%` }]} />
          </View>
          <View style={styles.railDotsLayer}>
            {railNodes.map((node, idx) => {
              const lit = idx < clampedCompleted;
              const dotEl = (
                <View
                  style={[
                    styles.railDot,
                    lit ? styles.railDotLit : styles.railDotDim,
                  ]}
                />
              );
              if (!node.taken) {
                return (
                  <Pressable
                    key={node.key}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onSelectCase?.(item.id, { replayFromStart: true, targetBranch: node.key });
                    }}
                    hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Replay ${item.title} to explore choice ${node.key}`}
                    testID={`archive-open-branch-${item.caseNumber}-${node.key}`}
                    style={styles.railDotHit}
                  >
                    {dotEl}
                  </Pressable>
                );
              }
              return (
                <View key={node.key} style={styles.railDotHit}>
                  {dotEl}
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Quiet serif Replay Branch + crisp 15x15 thin-stroke SVG right arrow */}
      {item.unlocked ? (
        <View style={styles.monographFooterRow} testID={`archive-coverage-${item.caseNumber}`}>
          <Pressable
            onPress={(e) => {
              e?.stopPropagation?.();
              onSelectCase?.(item.id, { replayFromStart: true });
            }}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 14 }}
            accessibilityRole="button"
            accessibilityLabel={`Replay alternate branch for ${item.title}`}
            testID={`archive-replay-${item.caseNumber}`}
            style={({ pressed }) => [styles.replayLinkBtn, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.replayLinkText}>Replay Branch</Text>
            <Svg width={15} height={15} viewBox="0 0 16 16" style={styles.replayArrowSvg}>
              <SvgPath
                d="M2 8h11M9 4l4 4-4 4"
                stroke="#6E655B"
                strokeWidth={1.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.lockedWhisper}>Unopened dossier</Text>
      )}
    </Pressable>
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
      {/* Exact ref_alabaster_archive seamless header: gossamer 1.3px SVG ← + Archive directly on #F7F3EA */}
      <View style={styles.topHeader} testID="archive-sticky-header">
        <Pressable
          onPress={onBack}
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 16 }}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.backLinkRow, pressed && { opacity: 0.55 }]}
        >
          <Svg width={20} height={16} viewBox="0 0 22 18">
            <SvgPath
              d="M19 9H3M9.5 3L3 9L9.5 15"
              stroke="#5A6066"
              strokeWidth={1.35}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
          <Text style={styles.backLinkText}>Archive</Text>
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.titleBlock}>
          <Text style={styles.title}>Case Archive</Text>
          <Text style={styles.subtitle}>Season I · The Harbor of Marden</Text>
        </View>

        {/* Enlarged true-alpha crimson-ribbon ledger watercolor floating seamlessly on #F7F3EA */}
        <View style={styles.ledgerSpotStage} pointerEvents="none">
          <Image
            source={ALABASTER_ASSETS.archive_ledger}
            style={styles.ledgerSpotImg}
            contentFit="contain"
            transition={reducedMotion ? 0 : 220}
          />
        </View>

        <View style={styles.caseStack}>
          {enrichedCases.map((item, idx) => (
            <ArchiveCaseCard
              key={item.id}
              item={item}
              index={idx}
              onSelectCase={onSelectCase}
            />
          ))}
        </View>
      </ScrollView>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: {
    paddingHorizontal: 0,
    paddingTop: 0,
  },
  topHeader: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 4,
    backgroundColor: 'transparent',
    zIndex: 10,
  },
  backLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'flex-start',
    minHeight: 40,
  },
  backLinkText: {
    fontFamily: FONTS.secondary,
    fontSize: 16.5,
    color: '#5A6066',
  },
  scroll: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 44,
    gap: 16,
  },
  titleBlock: {
    gap: 4,
  },
  title: {
    fontFamily: FONTS.secondary,
    fontSize: 34,
    lineHeight: 40,
    color: '#1F2224',
  },
  subtitle: {
    fontFamily: FONTS.secondary,
    fontSize: 15.5,
    lineHeight: 22,
    color: '#696F75',
  },
  ledgerSpotStage: {
    width: '100%',
    height: 256,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  ledgerSpotImg: {
    width: '78%',
    height: '100%',
  },
  caseStack: {
    gap: 16,
  },
  monographCard: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.06)',
    backgroundColor: '#FDFBF7',
    paddingHorizontal: 20,
    paddingVertical: 18,
    gap: 14,
    shadowColor: '#1F2224',
    shadowOpacity: 0.09,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  monographCardLocked: {
    opacity: 0.56,
  },
  monographCardPressed: {
    backgroundColor: '#F5EFE3',
  },
  monographTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 10,
  },
  monographTitle: {
    flexShrink: 1,
    fontFamily: FONTS.secondary,
    fontSize: 21,
    lineHeight: 27,
    color: '#1F1D1A',
  },
  monographWaxImg: {
    width: 26,
    height: 26,
    flexShrink: 0,
  },
  dotRailWrap: {
    height: 24,
    justifyContent: 'center',
    position: 'relative',
  },
  railTrackBase: {
    position: 'absolute',
    left: 4,
    right: 4,
    height: 1,
    backgroundColor: '#E2DACB',
    overflow: 'hidden',
  },
  railTrackGold: {
    height: 1.5,
    backgroundColor: '#C89A3E',
  },
  railDotsLayer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  railDotHit: {
    width: 14,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railDot: {
    borderRadius: 999,
  },
  railDotLit: {
    width: 8,
    height: 8,
    backgroundColor: '#C89A3E',
  },
  railDotDim: {
    width: 5,
    height: 5,
    backgroundColor: '#DFD7C8',
  },
  monographFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  replayLinkBtn: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  replayLinkText: {
    fontFamily: FONTS.secondary,
    fontSize: 15,
    color: '#6E655B',
  },
  replayArrowSvg: {
    marginTop: 1,
  },
  lockedWhisper: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 14,
    color: '#8E959C',
  },
});
