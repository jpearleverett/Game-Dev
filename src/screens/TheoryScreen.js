import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Animated } from 'react-native';
import { Image } from 'expo-image';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Svg, { Line as SvgLine, Circle as SvgCircle, Path as SvgPath } from 'react-native-svg';
import ScreenSurface from '../components/ScreenSurface';
import PrimaryButton from '../components/PrimaryButton';
import SecondaryButton from '../components/SecondaryButton';
import { ALABASTER_ASSETS, getClueVignette } from '../assets/alabasterAssets';
import Celebration from '../components/Celebration';
import PressableScale from '../components/PressableScale';
import Reveal from '../components/motion/Reveal';
import { useGame } from '../context/GameContext';
import { useAudio } from '../context/AudioContext';
import { triggerSelection, triggerSuccess, triggerMedium } from '../utils/haptics';
import { getCaseByNumber } from '../utils/gameLogic';
import { normalizeUnderMap, FRAGMENT_KIND, isMotif, clarity, endingVariant, recordTheory as umRecordTheory } from '../data/underMap';
import { selectEnding } from '../data/endings';
import { TOTAL_CHAPTERS } from '../services/storyGeneration/constants';
import {
  parseCaseNumber,
  formatCaseNumber,
  computeBranchPathKey,
  getStoryEntry,
  getStoryEntryAsync,
  ROOT_PATH_KEY,
} from '../data/storyContent';
import { resolveStoryDecision, decisionOptionsFrom, decisionIntroFrom } from '../utils/storyDecision';
import { underMapGenerationSignature } from '../utils/underMapGeneration';
import { analytics } from '../services/AnalyticsService';
import { FIELD_NOTES } from '../data/fieldNotes';
import FieldNoteCard from '../components/FieldNoteCard';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';

const KIND_META = {
  [FRAGMENT_KIND.SYMBOL]: { icon: 'star-four-points-outline', color: '#B5811F' },
  [FRAGMENT_KIND.PLACE]: { icon: 'map-marker-outline', color: '#1E8C88' },
  [FRAGMENT_KIND.PERSON]: { icon: 'account-outline', color: '#B22A2A' },
  [FRAGMENT_KIND.PHENOMENON]: { icon: 'shimmer', color: '#6E56B0' },
};
const metaFor = (kind) => KIND_META[kind] || KIND_META[FRAGMENT_KIND.PHENOMENON];

const BELIEF_TONES = ['#C89228', '#B22A2A', '#1E8C88'];
const toneFor = (i) => BELIEF_TONES[i % BELIEF_TONES.length];
const ROMAN_NUMERALS = ['I', 'II', 'III'];
const STORY_TRUTHS_STORAGE_KEY = 'dead_letters_story_truths_v1';
const SUPPORT_STOPWORDS = new Set([
  'the', 'and', 'for', 'was', 'were', 'are', 'his', 'her', 'its', 'that', 'this',
  'with', 'from', 'into', 'onto', 'like', 'way', 'not', 'yet', 'has', 'had', 'have',
  'did', 'can', 'all', 'one', 'two', 'out', 'off', 'you', 'your', 'ray', 'but', 'she',
  'him', 'who', 'what', 'when', 'where', 'than', 'then', 'them', 'they', 'been', 'will',
]);

function readSyncCampaignTruths(campaignStartedAt) {
  const extract = (record) => {
    if (!record || typeof record !== 'object' || !Array.isArray(record.entries)) return [];
    const recStart = record.startedAt ?? null;
    const campStart = campaignStartedAt ?? null;
    if (campStart != null && recStart != null && String(recStart) !== String(campStart)) return [];
    return record.entries.filter((e) => e && typeof e === 'object' && String(e.revelation || '').trim());
  };
  try {
    const g = extract(globalThis?.__DEAD_LETTERS_STORY_TRUTHS__);
    if (g.length > 0) return g;
  } catch (_e) { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORY_TRUTHS_STORAGE_KEY);
      if (raw) {
        const s = extract(JSON.parse(raw));
        if (s.length > 0) return s;
      }
    }
  } catch (_e) { /* ignore */ }
  return [];
}

function contentTokens(normStr) {
  return new Set(
    String(normStr || '')
      .split(' ')
      .filter((w) => w.length >= 3 && !SUPPORT_STOPWORDS.has(w)),
  );
}

const CROSSING_LINES = [
  'The threshold takes what it is owed.',
  'Marden is answering your reading.',
  'The Under-Map is settling into its next shape.',
  'Hold. Something on the other side is finishing its sentence.',
];
function ThresholdHold({ active, reducedMotion }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    setIdx(0);
    const t = setInterval(() => setIdx((n) => (n + 1) % CROSSING_LINES.length), reducedMotion ? 5200 : 3400);
    return () => clearInterval(t);
  }, [active, reducedMotion]);
  if (!active) return null;
  return (
    <View style={styles.crossingOverlay}>
      <View style={styles.crossingCard}>
        <MaterialCommunityIcons name="door-open" size={26} color="#B5811F" />
        <Text style={styles.crossingKicker}>CROSSING THE THRESHOLD</Text>
        <Text style={styles.crossingLine}>{CROSSING_LINES[idx]}</Text>
      </View>
    </View>
  );
}

function EvidenceThreadDiagram({ fragments, active, sealed }) {
  const items = useMemo(() => {
    const src = Array.isArray(fragments) && fragments.length > 0
      ? fragments.slice(0, 3)
      : [
          { id: 'def-0', label: 'The Cold Wax', kind: FRAGMENT_KIND.SYMBOL },
          { id: 'def-1', label: 'The Harbor Fog', kind: FRAGMENT_KIND.PLACE },
          { id: 'def-2', label: 'The Ledger Ink', kind: FRAGMENT_KIND.PHENOMENON },
        ];
    return src.map((f, i) => ({
      id: f.id || `v-${i}`,
      label: f.label || 'Case Clue',
      roman: ROMAN_NUMERALS[i] || String(i + 1),
      image: getClueVignette(f.kind, i),
    }));
  }, [fragments]);

  const threadColor = sealed ? '#B22A2A' : '#D9A12B';
  const threadGlow = sealed ? 'rgba(178, 42, 42, 0.22)' : 'rgba(217, 161, 43, 0.26)';

  return (
    <View style={styles.vignetteStage} testID="theory-evidence-vignettes">
      <View style={styles.vignetteRow}>
        {items.map((item) => (
          <View key={item.id} style={styles.vignetteCard}>
            <View style={styles.vignetteImgWrap}>
              <Image
                source={item.image}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={180}
              />
              <View style={styles.romanPill}>
                <Text style={styles.romanText}>{item.roman}</Text>
              </View>
            </View>
            <Text style={styles.vignetteLabel} numberOfLines={2}>
              {item.label}
            </Text>
          </View>
        ))}
      </View>

      {/* Luminous liquid-gold curved SVG threads converging at a sculpted crimson wax pin */}
      <View style={styles.threadSvgWrap} pointerEvents="none">
        <Svg width="100%" height={46} viewBox="0 0 300 46" preserveAspectRatio="none">
          <SvgPath
            d="M 48 2 C 48 28, 130 22, 150 36"
            stroke={threadGlow}
            strokeWidth={6}
            fill="none"
            strokeLinecap="round"
          />
          <SvgPath
            d="M 150 2 C 150 18, 150 24, 150 36"
            stroke={threadGlow}
            strokeWidth={6}
            fill="none"
            strokeLinecap="round"
          />
          <SvgPath
            d="M 252 2 C 252 28, 170 22, 150 36"
            stroke={threadGlow}
            strokeWidth={6}
            fill="none"
            strokeLinecap="round"
          />
          <SvgPath
            d="M 48 2 C 48 28, 130 22, 150 36"
            stroke={threadColor}
            strokeWidth={active ? 2.4 : 1.8}
            fill="none"
            strokeLinecap="round"
          />
          <SvgPath
            d="M 150 2 C 150 18, 150 24, 150 36"
            stroke={threadColor}
            strokeWidth={active ? 2.4 : 1.8}
            fill="none"
            strokeLinecap="round"
          />
          <SvgPath
            d="M 252 2 C 252 28, 170 22, 150 36"
            stroke={threadColor}
            strokeWidth={active ? 2.4 : 1.8}
            fill="none"
            strokeLinecap="round"
          />
          <SvgCircle cx={150} cy={36} r={8.5} fill="rgba(178, 42, 42, 0.22)" />
          <SvgCircle cx={150} cy={36} r={5.5} fill="#B22A2A" />
          <SvgCircle cx={148.5} cy={34.5} r={1.6} fill="rgba(255, 240, 232, 0.65)" />
        </Svg>
      </View>
    </View>
  );
}

function BeliefGlyph({ tone, on }) {
  const pts = [
    { x: 22, y: 8 }, { x: 36, y: 30 }, { x: 8, y: 30 },
  ];
  return (
    <Svg width={44} height={42} style={{ flexShrink: 0 }}>
      {pts.map((p, i) => {
        const q = pts[(i + 1) % pts.length];
        return (
          <SvgLine
            key={i}
            x1={p.x}
            y1={p.y}
            x2={q.x}
            y2={q.y}
            stroke={on ? '#D9A12B' : 'rgba(31, 34, 36, 0.16)'}
            strokeWidth={on ? '1.6' : '1'}
          />
        );
      })}
      {pts.map((p, i) => (
        <SvgCircle key={`c${i}`} cx={p.x} cy={p.y} r={on ? 3.2 : 2.3} fill={tone} opacity={on ? 1 : 0.65} />
      ))}
    </Svg>
  );
}

export default function TheoryScreen({ navigation, route }) {
  const game = useGame();
  const audio = useAudio();
  const {
    progress,
    recordUnderMapTheory,
    retractUnderMapTheory,
    completeLogicPuzzle,
    selectDecisionBeforePuzzle,
    prefetchTheoryBranches,
    unlockEnding,
    markLessonSeen,
  } = game;
  const reducedMotion = !!progress?.settings?.reducedMotion;

  const storyCampaign = progress?.storyCampaign || {};
  const caseNumber = route?.params?.caseNumber || storyCampaign.activeCaseNumber || null;
  const matchingActiveCase = game.activeCase?.caseNumber === caseNumber ? game.activeCase : null;
  const caseId = route?.params?.caseId
    || matchingActiveCase?.id
    || (caseNumber ? getCaseByNumber(caseNumber)?.id : null)
    || null;
  const chapter = (caseNumber ? parseCaseNumber(caseNumber).chapter : null) ?? storyCampaign.chapter ?? null;
  const isFinale = Boolean(chapter && chapter >= TOTAL_CHAPTERS);

  const map = useMemo(
    () => normalizeUnderMap(storyCampaign.underMap),
    [storyCampaign.underMap],
  );

  // Only nodes the player actually read TRUE (exclude blurred AND foil-claimed nodes).
  const surfacedNodes = useMemo(
    () => (Array.isArray(map.nodes) ? map.nodes : []).filter((n) => n && n.revelation && !n.unresolvedReading && !n.foilClaimed),
    [map.nodes],
  );
  const cl = useMemo(() => clarity(map), [map]);
  const variant = useMemo(() => endingVariant(map), [map]);
  const lastResolved = useMemo(() => map.theories.find((t) => t.correct != null) || null, [map.theories]);
  const clarityLabel = variant === 'clear' ? 'You are reading the Under-Map true.'
    : variant === 'half' ? 'You see some of it; the rest stays warped.'
    : variant === 'deceived' ? 'The hidden world is wearing the shape you want.'
    : 'No belief has been borne out yet.';

  const [hydratedMeta, setHydratedMeta] = useState(null);
  const [metaPending, setMetaPending] = useState(false);
  const metaPathKey = storyCampaign.pathHistory?.[chapter] || storyCampaign.currentPathKey || ROOT_PATH_KEY;
  useEffect(() => {
    if (matchingActiveCase?.storyMeta || !caseNumber) { setMetaPending(false); return undefined; }
    const sync = getStoryEntry(caseNumber, metaPathKey, null);
    if (sync) { setHydratedMeta(sync); setMetaPending(false); return undefined; }
    let cancelled = false;
    setMetaPending(true);
    getStoryEntryAsync(caseNumber, metaPathKey)
      .then((entry) => { if (!cancelled) setHydratedMeta(entry || null); })
      .catch(() => { if (!cancelled) setHydratedMeta(null); })
      .finally(() => { if (!cancelled) setMetaPending(false); });
    return () => { cancelled = true; };
  }, [caseNumber, metaPathKey, matchingActiveCase?.storyMeta]);

  const resolvedDecision = useMemo(() => {
    const storyMeta = matchingActiveCase?.storyMeta || hydratedMeta || null;
    const branchingPath = (storyCampaign.branchingChoices || [])
      .find((bc) => bc.caseNumber === caseNumber)?.secondChoice || null;
    return resolveStoryDecision({
      activeCaseStoryDecision: matchingActiveCase?.storyDecision,
      metaDecision: storyMeta?.decision,
      metaPathDecisions: storyMeta?.pathDecisions,
      subchapterLetter: caseNumber ? caseNumber.slice(3, 4) : null,
      branchingPath,
    });
  }, [matchingActiveCase, hydratedMeta, caseNumber, storyCampaign.branchingChoices]);

  const beliefs = useMemo(() => {
    const passed = route?.params?.decisionOptions;
    if (Array.isArray(passed) && passed.length) return passed;
    return decisionOptionsFrom(resolvedDecision);
  }, [route?.params?.decisionOptions, resolvedDecision]);

  const beliefIntro = useMemo(
    () => route?.params?.decisionIntro || decisionIntroFrom(resolvedDecision),
    [route?.params?.decisionIntro, resolvedDecision],
  );

  // Hydrate sealed/beliefKey from an existing preDecision for this case so
  // hardware-Back and re-entry never corrupt prevFoil or fire stale prefetches.
  const existingPre = storyCampaign.preDecision && storyCampaign.preDecision.caseNumber === caseNumber
    ? storyCampaign.preDecision
    : null;
  const [beliefKey, setBeliefKey] = useState(() => existingPre?.optionKey || null);
  const [fieldNote, setFieldNote] = useState(null);
  useEffect(() => {
    if (!beliefs.some((b) => Array.isArray(b.evidence) && b.evidence.length)) return;
    if ((progress?.seenLessons || {})[FIELD_NOTES.echoes.key]) return;
    setFieldNote(FIELD_NOTES.echoes);
    markLessonSeen?.(FIELD_NOTES.echoes.key);
  }, [beliefs, progress?.seenLessons, markLessonSeen]);
  const [expanded, setExpanded] = useState(() => new Set());
  const [sealed, setSealed] = useState(() => Boolean(existingPre));
  const [continuing, setContinuing] = useState(false);
  const [genError, setGenError] = useState(null);

  const sealAnim = useRef(new Animated.Value(existingPre ? 1 : 0)).current;
  const sealAnimRef = useRef(null);
  useEffect(() => () => {
    sealAnimRef.current?.stop?.();
  }, []);

  const chosenBelief = beliefs.find((b) => b.key === beliefKey)
    || (existingPre ? { key: existingPre.optionKey, title: existingPre.optionTitle, focus: existingPre.optionFocus } : null);
  const prefetchKeyRef = useRef(null);
  const sealedMapRef = useRef(existingPre ? map : null);

  const buildTheoryMapForBelief = useCallback((belief) => {
    if (!belief) return map;
    const fragmentIds = map.fragments.map((f) => f.id);
    const interpretation = belief.title || belief.focus || 'A reading of the hidden world.';
    const rejected = beliefs
      .filter((b) => b && b.key !== belief.key)
      .map((b) => b.title || b.focus || '')
      .filter(Boolean);
    return umRecordTheory(map, { chapter, fragmentIds, interpretation, rejected, grounded: belief.grounded ?? null });
  }, [beliefs, chapter, map]);

  const evidenceSurfaced = useCallback((ev) => {
    const normTxt = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const e = normTxt(ev);
    if (!e) return false;
    const ew = contentTokens(e);
    const campaignStartedAt = storyCampaign?.startedAt ?? progress?.startedAt ?? null;
    const persistedEntries = readSyncCampaignTruths(campaignStartedAt);
    const allTruthPool = [
      ...(Array.isArray(map.nodes) ? map.nodes : [])
        .filter((n) => n && !n.unresolvedReading && !n.foilClaimed)
        .map((n) => ({
          revelation: n.revelation || n.label || '',
          pairId: n.pairId || '',
          aLabel: n.aLabel || '',
          bLabel: n.bLabel || '',
        })),
      ...persistedEntries.map((entry) => ({
        revelation: entry.revelation || '',
        pairId: entry.pairId || '',
        aLabel: entry.aLabel || '',
        bLabel: entry.bLabel || '',
      })),
    ];

    return allTruthPool.some((entry) => {
      const r = normTxt(entry.revelation);
      if (!r) return false;
      if (r.includes(e) || e.includes(r)) return true;
      const rw = contentTokens(r);
      const labelTokens = contentTokens(normTxt(`${entry.aLabel} ${entry.bLabel}`));
      const combined = new Set([...rw, ...labelTokens]);
      if (!ew.size || !combined.size) return false;
      let hits = 0;
      ew.forEach((w) => {
        if (combined.has(w)) {
          hits += 1;
          return;
        }
        // Match close morphological stems ("addressed" / "address", "locks" / "lock", "keys" / "key")
        const stem = w.length >= 4 ? w.replace(/(?:ed|ing|es|s)$/, '') : w;
        if (stem.length >= 3) {
          for (const cw of combined) {
            const cstem = cw.length >= 4 ? cw.replace(/(?:ed|ing|es|s)$/, '') : cw;
            if (cstem === stem) {
              hits += 1;
              return;
            }
          }
        }
      });
      const minLen = Math.min(ew.size, rw.size || combined.size);
      return hits >= 2 || (minLen > 0 && hits / minLen >= 0.5 && hits >= 1);
    });
  }, [map.nodes, storyCampaign?.startedAt, progress?.startedAt]);

  useEffect(() => {
    if (!caseNumber || !beliefs.length || chapter >= TOTAL_CHAPTERS) return;
    if (typeof prefetchTheoryBranches !== 'function') return;
    if (sealed) return;
    const underMapByOption = {};
    beliefs.forEach((belief) => {
      if (belief?.key) underMapByOption[belief.key] = buildTheoryMapForBelief(belief);
    });
    const branchingSignature = (storyCampaign.branchingChoices || [])
      .map((choice) => `${choice?.caseNumber || ''}:${choice?.firstChoice || ''}:${choice?.secondChoice || ''}:${choice?.isComplete ? '1' : '0'}`)
      .sort()
      .join('|');
    const key = `${caseNumber}:${branchingSignature}:${Object.keys(underMapByOption).sort().map((optionKey) => `${optionKey}:${underMapGenerationSignature(underMapByOption[optionKey])}`).join('|')}`;
    if (prefetchKeyRef.current === key) return;
    prefetchKeyRef.current = key;
    prefetchTheoryBranches(caseNumber, underMapByOption);
  }, [beliefs, buildTheoryMapForBelief, caseNumber, chapter, prefetchTheoryBranches, storyCampaign.branchingChoices, sealed]);

  const toggleExpand = useCallback((id) => {
    triggerSelection();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const sealTheory = useCallback(() => {
    if (sealed) return;
    if (beliefs.length && !chosenBelief) {
      triggerMedium();
      setGenError('Choose what you believe before you seal it.');
      return;
    }
    const fragmentIds = map.fragments.map((f) => f.id);
    const interpretation = chosenBelief?.title || chosenBelief?.focus || '';
    if (!interpretation) {
      setGenError("The chapter's readings did not come through. Go back and re-enter the climax to try again.");
      return;
    }
    const rejected = beliefs
      .filter((b) => b && b.key !== chosenBelief?.key)
      .map((b) => b.title || b.focus || '')
      .filter(Boolean);
    const sealedMap = chosenBelief ? buildTheoryMapForBelief(chosenBelief) : map;
    sealedMapRef.current = sealedMap;

    selectDecisionBeforePuzzle?.(
      chosenBelief?.key || 'A',
      { title: chosenBelief?.title, focus: chosenBelief?.focus },
      caseNumber,
      { underMap: sealedMap },
    );
    recordUnderMapTheory?.({ chapter, fragmentIds, interpretation, rejected, grounded: chosenBelief?.grounded ?? null });

    setGenError(null);
    triggerSuccess();
    audio?.playReveal?.();
    setSealed(true);
    sealAnimRef.current?.stop?.();
    sealAnim.setValue(0);
    if (reducedMotion) {
      sealAnim.setValue(1);
    } else {
      sealAnimRef.current = Animated.spring(sealAnim, { toValue: 1, friction: 5, tension: 60, useNativeDriver: true });
      sealAnimRef.current.start();
    }
  }, [sealed, beliefs, chosenBelief, map, buildTheoryMapForBelief, selectDecisionBeforePuzzle, caseNumber, recordUnderMapTheory, chapter, audio, sealAnim, reducedMotion]);

  const handleReconsider = useCallback(() => {
    if (continuing) return;
    triggerSelection();
    retractUnderMapTheory?.(chapter);
    sealedMapRef.current = null;
    setSealed(false);
    setGenError(null);
  }, [continuing, retractUnderMapTheory, chapter]);

  const crossThreshold = useCallback(async () => {
    if (continuing || !caseNumber) return;
    const pre = storyCampaign.preDecision;
    if (!pre || pre.caseNumber !== caseNumber) {
      setGenError('Seal your theory first.');
      return;
    }
    setContinuing(true);
    setGenError(null);

    const sealedChapter = parseCaseNumber(caseNumber).chapter;
    if (sealedChapter >= TOTAL_CHAPTERS) {
      const ending = selectEnding(sealedMapRef.current || map);
      unlockEnding?.(ending.id, {
        variant: ending.variant,
        clarityRatio: ending.clarity?.ratio ?? 0,
        finalChapter: sealedChapter,
      });
      game.markCampaignComplete?.({ caseNumber, endingId: ending.id });
      navigation.replace('Ending', { ending });
      return;
    }

    const nextChapter = parseCaseNumber(caseNumber).chapter + 1;
    const nextCaseNumber = formatCaseNumber(nextChapter, 1);
    const nextChoiceHistory = [
      ...(Array.isArray(storyCampaign.choiceHistory) ? storyCampaign.choiceHistory : []),
      {
        caseNumber: pre.caseNumber,
        optionKey: pre.optionKey,
        optionTitle: pre.optionTitle || null,
        optionFocus: pre.optionFocus || null,
      },
    ];
    const nextPathKey = computeBranchPathKey(nextChoiceHistory, nextChapter);

    const waitStart = Date.now();
    let ensured;
    try {
      ensured = await game.ensureStoryContent?.(nextCaseNumber, nextPathKey, nextChoiceHistory, null, {
        underMap: sealedMapRef.current || map,
        requireFreshUnderMap: true,
      });
    } catch (_e) {
      setContinuing(false);
      setGenError('The next chapter would not take shape. Tap to try again.');
      return;
    }
    if (ensured && ensured.ok === false) {
      setContinuing(false);
      setGenError('The next chapter would not take shape. Tap to try again.');
      return;
    }
    analytics.logEvent('generation_wait', { where: 'cross-threshold', ms: Date.now() - waitStart });

    const resolvedCaseId = caseId || (caseNumber ? getCaseByNumber(caseNumber)?.id : null);
    completeLogicPuzzle?.({ caseId: resolvedCaseId, caseNumber, mistakes: 0 });
    navigation.replace('Sealed', {
      beliefTitle: chosenBelief?.title || (map.theories[0] && map.theories[0].interpretation) || null,
      chapter: sealedChapter,
      nextCaseNumber,
    });
  }, [continuing, caseNumber, caseId, map, chosenBelief, unlockEnding, storyCampaign.preDecision, storyCampaign.choiceHistory, game, completeLogicPuzzle, navigation]);

  const sealScale = sealAnim.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const sealOpacity = sealAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1] });

  return (
    <ScreenSurface variant="paper">
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Text style={styles.kicker}>THE THEORY{chapter ? ` · CHAPTER ${chapter}` : ''}</Text>
          <View style={styles.progressDotsRow} accessibilityLabel="Investigation progress">
            <View style={[styles.progressDot, styles.progressDotLit]} />
            <View style={[styles.progressDot, styles.progressDotLit]} />
            <View style={[styles.progressDot, sealed ? styles.progressDotWax : styles.progressDotLit]} />
          </View>
        </View>
        <Text style={styles.title}>Connect the Evidence</Text>
        <Text style={styles.lede}>
          {isFinale
            ? 'Your final reading closes the case.'
            : 'Weigh what surfaced beneath Marden. The next chapter bears out what you seal.'}
        </Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <EvidenceThreadDiagram
          fragments={map.fragments}
          active={Boolean(chosenBelief)}
          sealed={sealed}
        />

        {lastResolved ? (
          <View style={[styles.resolvedCard, lastResolved.correct ? styles.resolvedTrue : styles.resolvedFalse]}>
            <View style={styles.resolvedHeader}>
              <MaterialCommunityIcons
                name={lastResolved.correct ? 'check-decagram-outline' : 'alert-decagram-outline'}
                size={16}
                color={lastResolved.correct ? '#B5811F' : '#B22A2A'}
              />
              <Text style={styles.resolvedKicker}>{lastResolved.correct ? 'YOUR LAST READING HELD TRUE' : 'YOUR LAST READING WAS SUBVERTED'}</Text>
            </View>
            {lastResolved.interpretation ? <Text style={styles.resolvedBelief}>“{lastResolved.interpretation}”</Text> : null}
          </View>
        ) : null}

        {cl.resolved > 0 ? (
          <View style={styles.clarityRow}>
            <MaterialCommunityIcons name="eye-outline" size={14} color="#B5811F" />
            <Text style={styles.clarityText}>
              Clarity: {cl.correct} of {cl.resolved} readings held true · {clarityLabel}
            </Text>
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>CHOOSE YOUR READING</Text>
        {beliefs.length > 0 && beliefIntro ? (
          <Text style={styles.beliefIntro}>{beliefIntro}</Text>
        ) : null}
        {beliefs.length === 0 && metaPending ? (
          <Text style={styles.sectionHint}>Reading the chapter…</Text>
        ) : beliefs.length === 0 ? (
          <Text style={styles.error}>
            The chapter's competing readings did not come through. Nothing is sealed yet.
            Go back and re-enter the climax to try again; sealing an empty reading would
            write a placeholder into your Codex and into the next chapter.
          </Text>
        ) : (
          <View style={styles.beliefList}>
            {beliefs.map((b, bi) => {
              const active = b.key === beliefKey;
              const tone = toneFor(bi);
              const body = b.focus || b.consequence;
              const evList = Array.isArray(b.evidence) ? b.evidence.slice(0, 2) : [];
              const supportedCount = evList.filter((ev) => evidenceSurfaced(ev)).length;
              return (
                <Reveal key={b.key} index={bi} reducedMotion={reducedMotion} distance={10}>
                  <PressableScale
                    reducedMotion={reducedMotion}
                    onPress={() => { if (!sealed) { setBeliefKey(b.key); setGenError(null); } }}
                    disabled={sealed}
                    style={[
                      styles.beliefCard,
                      active && styles.beliefCardActive,
                      active && { borderColor: tone },
                      sealed && !active && { opacity: 0.42 },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={b.title || 'A reading of the hidden world'}
                  >
                    <View style={styles.beliefTop}>
                      <BeliefGlyph tone={tone} on={active} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.beliefTitle}>{b.title || 'A reading of the hidden world'}</Text>
                        <View style={styles.beliefMetaRow}>
                          {evList.length > 0 ? (
                            <View
                              style={[
                                styles.supportPill,
                                supportedCount > 0 ? styles.supportPillActive : styles.supportPillDim,
                              ]}
                              testID={`theory-support-pill-${b.key}`}
                            >
                              <Text
                                style={[
                                  styles.supportPillText,
                                  supportedCount > 0 && styles.supportPillTextActive,
                                ]}
                              >
                                {`◆ ${supportedCount}/${evList.length} SUPPORTED`}
                              </Text>
                            </View>
                          ) : null}
                          {!active ? <Text style={styles.beliefHint}>TAP TO WEIGH</Text> : null}
                        </View>
                      </View>
                      <MaterialCommunityIcons
                        name={active ? 'radiobox-marked' : 'radiobox-blank'}
                        size={20}
                        color={active ? '#B22A2A' : '#7A828A'}
                        testID={`theory-radio-${b.key}`}
                      />
                    </View>
                    {active && body ? (
                      <Text style={styles.beliefBody}>{body}</Text>
                    ) : null}
                    {active && Array.isArray(b.evidence) && b.evidence.length ? (
                      <View style={styles.evidenceWrap}>
                        <Text style={styles.evidenceKicker}>WHAT THIS READING LEANS ON</Text>
                        {b.evidence.slice(0, 2).map((ev, ei) => {
                          const surfaced = evidenceSurfaced(ev);
                          return (
                            <View key={ei} style={styles.evidenceRow}>
                              <Text style={[styles.evidenceMark, surfaced ? styles.evidenceMarkOn : styles.evidenceMarkOff]}>
                                {surfaced ? '◆' : '◇'}
                              </Text>
                              <Text style={[styles.evidenceText, !surfaced && styles.evidenceTextOff]}>
                                {ev}
                                {surfaced ? '' : ' (not yet surfaced)'}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </PressableScale>
                </Reveal>
              );
            })}
          </View>
        )}

        {genError ? <Text style={styles.error}>{genError}</Text> : null}

        {sealed ? (
          <Animated.View style={[styles.sealedCard, { opacity: sealOpacity, transform: [{ scale: sealScale }] }]}>
            <View style={styles.sealedWaxWrap}>
              <Image
                source={ALABASTER_ASSETS.wax_seal}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            </View>
            <Text style={styles.sealedKicker}>THEORY SEALED</Text>
            {chosenBelief?.title ? <Text style={styles.sealedBelief}>“{chosenBelief.title}”</Text> : null}
            <Text style={styles.sealedText}>
              {isFinale
                ? 'Your final reading is sealed. Cross the threshold and Marden delivers its closing reckoning.'
                : 'You have committed your reading. Cross the threshold and the next chapter will answer it.'}
            </Text>
          </Animated.View>
        ) : null}

        {surfacedNodes.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { marginTop: SPACING.lg }]}>WHAT THE MAP REVEALED</Text>
            <View style={styles.nodeList}>
              {surfacedNodes.slice(0, 3).map((n) => (
                <View key={n.id} style={styles.nodeRow}>
                  <MaterialCommunityIcons name="map-marker-star" size={15} color="#B5811F" />
                  <Text style={styles.nodeText}>{n.revelation}</Text>
                </View>
              ))}
              {surfacedNodes.length > 3 ? (
                <Text style={styles.nodeMore}>+{surfacedNodes.length - 3} more truth{surfacedNodes.length - 3 === 1 ? '' : 's'} uncovered</Text>
              ) : null}
            </View>
          </>
        ) : null}

        <Text style={[styles.sectionLabel, { marginTop: SPACING.lg }]}>YOUR EVIDENCE</Text>
        {map.fragments.length === 0 ? (
          <Text style={styles.muted}>No clues pinned yet. You can still commit a reading above.</Text>
        ) : (
          <View style={styles.fragWrap}>
            {map.fragments.map((f) => {
              const m = metaFor(f.kind);
              const open = expanded.has(f.id);
              return (
                <Pressable
                  key={f.id}
                  onPress={() => toggleExpand(f.id)}
                  style={[styles.frag, { borderLeftColor: m.color }]}
                  accessibilityRole="button"
                  accessibilityLabel={f.label}
                  accessibilityHint="Tap to read the full clue"
                >
                  <View style={styles.fragTop}>
                    <MaterialCommunityIcons name={m.icon} size={14} color={m.color} />
                    {isMotif(f) ? (
                      <View style={[styles.motifBadge, { marginLeft: 'auto' }]}>
                        <MaterialCommunityIcons name="refresh" size={10} color="#B5811F" />
                        <Text style={styles.motifText}>×{f.seen}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.fragLabel}>{f.label}</Text>
                  {f.detail ? <Text style={styles.fragDetail} numberOfLines={open ? undefined : 2}>{f.detail}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <SecondaryButton
          label={sealed ? 'Reconsider' : 'Back'}
          size="compact"
          style={styles.footerSecondary}
          onPress={sealed ? handleReconsider : () => navigation.goBack()}
          icon={<MaterialCommunityIcons name={sealed ? 'lock-open-variant-outline' : 'arrow-left'} size={16} color="#525B63" />}
        />
        {!sealed ? (
          <PrimaryButton
            label="Seal your theory"
            style={styles.footerPrimary}
            onPress={sealTheory}
            disabled={beliefs.length === 0 || !chosenBelief}
            icon={<MaterialCommunityIcons name="seal" size={18} color="#B22A2A" />}
          />
        ) : (
          <PrimaryButton
            label={continuing ? 'Crossing…' : genError ? 'Retry' : 'Cross the threshold'}
            style={styles.footerPrimary}
            onPress={crossThreshold}
            disabled={continuing}
            icon={<MaterialCommunityIcons name="door-open" size={18} color="#B22A2A" />}
          />
        )}
      </View>

      {/* Diegetic hold while the next chapter finishes generating (cold cache). */}
      <ThresholdHold active={continuing} reducedMotion={reducedMotion} />

      {/* One-time teaching card: what the evidence echoes mean. */}
      <FieldNoteCard note={fieldNote} visible={!!fieldNote} onDismiss={() => setFieldNote(null)} reducedMotion={reducedMotion} />

      {/* Committing a belief is the chapter's weight-bearing moment: mark it. */}
      <Celebration active={sealed} reducedMotion={reducedMotion} count={48} />
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  header: { marginBottom: SPACING.sm },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  kicker: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 2.6, color: '#525B63' },
  progressDotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  progressDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: 'rgba(31, 34, 36, 0.16)' },
  progressDotLit: { backgroundColor: '#C89228' },
  progressDotWax: { backgroundColor: '#B22A2A' },
  title: {
    overflow: 'visible',
    fontFamily: FONTS.secondaryBold,
    fontSize: 30,
    lineHeight: 35,
    color: '#1F2224',
    marginTop: 6,
  },
  lede: { fontFamily: FONTS.primary, fontSize: 14, color: '#525B63', marginTop: 4, lineHeight: 21 },
  scroll: { flex: 1 },
  body: { paddingVertical: SPACING.sm, paddingBottom: SPACING.xl },

  // Watercolor evidence vignettes + liquid-gold SVG connector thread
  vignetteStage: {
    marginBottom: 8,
  },
  vignetteRow: {
    flexDirection: 'row',
    gap: 10,
  },
  vignetteCard: {
    flex: 1,
    backgroundColor: '#FDFBF7',
    borderRadius: 14,
    padding: 6,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    shadowColor: '#1F2224',
    shadowOpacity: 0.09,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
    gap: 5,
  },
  vignetteImgWrap: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#E7E0D2',
    position: 'relative',
  },
  romanPill: {
    position: 'absolute',
    top: 5,
    left: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(253, 251, 247, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.10)',
  },
  romanText: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 10,
    color: '#1F2224',
  },
  vignetteLabel: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 11.5,
    lineHeight: 15,
    color: '#1F2224',
    textAlign: 'center',
    paddingHorizontal: 2,
    paddingBottom: 2,
  },
  threadSvgWrap: {
    width: '100%',
    height: 46,
    marginTop: 2,
  },

  sectionLabel: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 2.6, color: '#525B63', marginBottom: SPACING.sm },
  sectionHint: { fontFamily: FONTS.primary, fontSize: 13, color: '#7A828A', marginTop: -SPACING.xs, marginBottom: SPACING.sm, lineHeight: 19 },
  beliefIntro: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 15,
    color: '#525B63',
    lineHeight: 22,
    marginTop: -SPACING.xs,
    marginBottom: SPACING.sm,
  },
  nodeMore: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.4, color: '#7A828A', marginTop: 2, marginLeft: 22 },
  resolvedCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    gap: 5,
    marginBottom: SPACING.sm,
    backgroundColor: '#FDFBF7',
    shadowColor: '#1F2224',
    shadowOpacity: 0.07,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  resolvedTrue: { borderColor: 'rgba(200, 146, 40, 0.42)' },
  resolvedFalse: { borderColor: 'rgba(178, 42, 42, 0.34)' },
  resolvedHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  resolvedKicker: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 1.8, color: '#525B63' },
  resolvedBelief: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: 14.5, color: '#1F2224', lineHeight: 21 },
  clarityRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginBottom: SPACING.md },
  clarityText: { flex: 1, fontFamily: FONTS.sansItalic || FONTS.primary, fontSize: 12.5, color: '#525B63', lineHeight: 18 },
  nodeList: { gap: SPACING.sm },
  nodeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: '#FDFBF7',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    padding: 14,
    shadowColor: '#1F2224',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  nodeText: { flex: 1, fontFamily: FONTS.secondary, fontSize: 15, color: '#1F2224', lineHeight: 22 },
  beliefList: { gap: 12 },
  beliefCard: {
    backgroundColor: '#FDFBF7',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    padding: 17,
    gap: SPACING.xs,
    shadowColor: '#1F2224',
    shadowOpacity: 0.10,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  beliefCardActive: {
    backgroundColor: '#FFFDF8',
    borderWidth: 1.5,
  },
  beliefTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  beliefTitle: { fontFamily: FONTS.secondaryBold, fontSize: 17.5, lineHeight: 22, color: '#1F2224' },
  beliefMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 5 },
  supportPill: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999, borderWidth: 1 },
  supportPillActive: { backgroundColor: 'rgba(200, 146, 40, 0.14)', borderColor: 'rgba(200, 146, 40, 0.50)' },
  supportPillDim: { backgroundColor: 'rgba(31, 34, 36, 0.04)', borderColor: 'rgba(31, 34, 36, 0.12)' },
  supportPillText: { fontFamily: FONTS.monoBold, fontSize: 9.5, letterSpacing: 0.8, color: '#7A828A' },
  supportPillTextActive: { color: '#9E6E14' },
  beliefHint: { fontFamily: FONTS.mono, fontSize: 9.5, letterSpacing: 1, color: '#7A828A', textTransform: 'uppercase' },
  beliefBody: { fontFamily: FONTS.primary, fontSize: 14, lineHeight: 22, color: '#525B63', marginTop: 10 },
  evidenceWrap: { marginTop: 12, paddingTop: 11, borderTopWidth: 1, borderTopColor: 'rgba(31, 34, 36, 0.08)', gap: 7 },
  evidenceKicker: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 1.6, color: '#7A828A' },
  evidenceRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  evidenceMark: { fontSize: 11, lineHeight: 18 },
  evidenceMarkOn: { color: '#B5811F' },
  evidenceMarkOff: { color: '#9BA2A8' },
  evidenceText: { flex: 1, fontFamily: FONTS.primary, fontSize: 13, lineHeight: 18, color: '#1F2224' },
  evidenceTextOff: { fontFamily: FONTS.sansItalic || FONTS.primary, color: '#7A828A' },
  crossingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(247, 243, 234, 0.92)',
    zIndex: 60,
    paddingHorizontal: 32,
  },
  crossingCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 20,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    padding: 24,
    alignItems: 'center',
    gap: 10,
    shadowColor: '#1F2224',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  crossingKicker: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 3, color: '#B5811F' },
  crossingLine: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: 16, lineHeight: 24, color: '#1F2224', textAlign: 'center' },
  fragWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  frag: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: '#FDFBF7',
    borderRadius: 14,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    padding: 13,
    gap: 4,
    shadowColor: '#1F2224',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  fragTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  motifBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(200, 146, 40, 0.14)' },
  motifText: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 0.4, color: '#9E6E14' },
  fragLabel: { fontFamily: FONTS.secondaryBold, fontSize: 14, color: '#1F2224' },
  fragDetail: { fontFamily: FONTS.primary, fontSize: 12.5, color: '#525B63', lineHeight: 18 },
  muted: { fontFamily: FONTS.primary, fontSize: 14, color: '#7A828A', lineHeight: 21 },
  error: { fontFamily: FONTS.primary, fontSize: 13, color: '#B22A2A', marginTop: SPACING.md, textAlign: 'center' },
  sealedCard: {
    marginTop: SPACING.lg,
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FDFBF7',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(178, 42, 42, 0.25)',
    padding: 20,
    shadowColor: '#1F2224',
    shadowOpacity: 0.10,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  sealedWaxWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(178, 42, 42, 0.35)',
  },
  sealedKicker: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 2.8, color: '#B22A2A' },
  sealedBelief: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: 16.5, color: '#1F2224', textAlign: 'center' },
  sealedText: { fontFamily: FONTS.primary, fontSize: 14, color: '#525B63', lineHeight: 21, textAlign: 'center' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(31, 34, 36, 0.08)',
  },
  footerSecondary: { flexShrink: 0 },
  footerPrimary: { flex: 1, minWidth: 0 },
});
