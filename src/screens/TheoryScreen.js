import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Animated } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Svg, { Line as SvgLine, Circle as SvgCircle } from 'react-native-svg';
import ScreenSurface from '../components/ScreenSurface';
import PrimaryButton from '../components/PrimaryButton';
import SecondaryButton from '../components/SecondaryButton';
import ComicPanelCard from '../components/ComicPanelCard';
import { COMIC_SCREENS } from '../assets/comicAssets';
import DustLayer from '../components/DustLayer';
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
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';

const KIND_META = {
  [FRAGMENT_KIND.SYMBOL]: { icon: 'star-four-points-outline', color: COLORS.accentSecondary },
  [FRAGMENT_KIND.PLACE]: { icon: 'map-marker-outline', color: COLORS.accentCyan },
  [FRAGMENT_KIND.PERSON]: { icon: 'account-outline', color: COLORS.kindPerson },
  [FRAGMENT_KIND.PHENOMENON]: { icon: 'shimmer', color: COLORS.accentViolet },
};
const metaFor = (kind) => KIND_META[kind] || KIND_META[FRAGMENT_KIND.PHENOMENON];

const BELIEF_TONES = [COLORS.amberLight, COLORS.underViolet, COLORS.underCyan];
const toneFor = (i) => BELIEF_TONES[i % BELIEF_TONES.length];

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
      <MaterialCommunityIcons name="door-open" size={26} color={COLORS.underViolet} />
      <Text style={styles.crossingKicker}>CROSSING THE THRESHOLD</Text>
      <Text style={styles.crossingLine}>{CROSSING_LINES[idx]}</Text>
    </View>
  );
}

function BeliefGlyph({ tone, on }) {
  const pts = [
    { x: 26, y: 10 }, { x: 42, y: 34 }, { x: 10, y: 34 },
  ];
  return (
    <Svg width={52} height={52} style={{ flexShrink: 0 }}>
      {pts.map((p, i) => {
        const q = pts[(i + 1) % pts.length];
        return <SvgLine key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={on ? 'rgba(220,225,255,0.6)' : 'rgba(160,160,180,0.3)'} strokeWidth="1" />;
      })}
      {pts.map((p, i) => (
        <SvgCircle key={`c${i}`} cx={p.x} cy={p.y} r={on ? 3 : 2.4} fill={tone} opacity={on ? 1 : 0.7} />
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
    return map.nodes.some((n) => {
      if (n.unresolvedReading || n.foilClaimed) return false;
      const r = normTxt(n.revelation);
      if (!r) return false;
      if (r.includes(e) || e.includes(r)) return true;
      const ew = new Set(e.split(' ').filter((w) => w.length >= 5));
      const rw = new Set(r.split(' ').filter((w) => w.length >= 5));
      let hits = 0;
      rw.forEach((w) => { if (ew.has(w)) hits += 1; });
      return hits >= 2;
    });
  }, [map.nodes]);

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
    <ScreenSurface variant="default" glow="violet">
      {!reducedMotion ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}><DustLayer /></View>
      ) : null}
      <View pointerEvents="none" style={styles.lightShaft} />

      <View style={styles.header}>
        <View style={styles.kickerRow}>
          <MaterialCommunityIcons name="eye-circle-outline" size={18} color={COLORS.underViolet} />
          <Text style={styles.kicker}>THE THEORY{chapter ? ` · CHAPTER ${chapter}` : ''}</Text>
        </View>
        <Text style={styles.title}>What do you believe?</Text>
        <Text style={styles.lede}>
          {isFinale
            ? 'Choose what you believe is really happening beneath Marden. Nothing after this tests it; this final reading closes the case.'
            : 'Choose what you believe is really happening beneath Marden. The chapter ahead bears your reading out, or subverts it, and steers where the story goes.'}
        </Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <ComicPanelCard
          source={COMIC_SCREENS.theory_header}
          issueTag={chapter ? `CHAPTER ${String(chapter).padStart(2, '0')} · THRESHOLD` : 'THEORY BOARD'}
          anomalyLevel="bleed"
          aspectRatio={16 / 9}
          compact
          reducedMotion={reducedMotion}
          style={{ marginBottom: SPACING.md }}
        />

        {lastResolved ? (
          <View style={[styles.resolvedCard, lastResolved.correct ? styles.resolvedTrue : styles.resolvedFalse]}>
            <View style={styles.resolvedHeader}>
              <MaterialCommunityIcons
                name={lastResolved.correct ? 'check-decagram-outline' : 'alert-decagram-outline'}
                size={16}
                color={lastResolved.correct ? COLORS.accentSecondary : COLORS.bloodRed}
              />
              <Text style={styles.resolvedKicker}>{lastResolved.correct ? 'YOUR LAST READING HELD TRUE' : 'YOUR LAST READING WAS SUBVERTED'}</Text>
            </View>
            {lastResolved.interpretation ? <Text style={styles.resolvedBelief}>“{lastResolved.interpretation}”</Text> : null}
          </View>
        ) : null}

        {cl.resolved > 0 ? (
          <View style={styles.clarityRow}>
            <MaterialCommunityIcons name="eye-outline" size={14} color={COLORS.accentSecondary} />
            <Text style={styles.clarityText}>
              Clarity: {cl.correct} of {cl.resolved} readings held true · {clarityLabel}
            </Text>
          </View>
        ) : null}

        {surfacedNodes.length > 0 ? (
          <>
            <Text style={styles.sectionLabel}>WHAT THE MAP HAS REVEALED</Text>
            <Text style={styles.sectionHint}>The truths you have pulled from the Under-Map, and what your reading rests on.</Text>
            <View style={styles.nodeList}>
              {surfacedNodes.slice(0, 3).map((n) => (
                <View key={n.id} style={styles.nodeRow}>
                  <MaterialCommunityIcons name="map-marker-star" size={15} color={COLORS.accentSecondary} />
                  <Text style={styles.nodeText}>{n.revelation}</Text>
                </View>
              ))}
              {surfacedNodes.length > 3 ? (
                <Text style={styles.nodeMore}>+{surfacedNodes.length - 3} more truth{surfacedNodes.length - 3 === 1 ? '' : 's'} you have uncovered</Text>
              ) : null}
            </View>
          </>
        ) : null}

        <Text style={[styles.sectionLabel, { marginTop: surfacedNodes.length ? SPACING.lg : 0 }]}>YOUR EVIDENCE</Text>
        {map.fragments.length === 0 ? (
          <Text style={styles.muted}>You collected no fragments this chapter, so the map stays dark. You can still commit a read.</Text>
        ) : (
          <>
            <Text style={styles.sectionHint}>Everything you have gathered. Tap a fragment to re-read its clue, then choose your reading below.</Text>
            <View style={styles.fragWrap}>
              {map.fragments.map((f) => {
                const m = metaFor(f.kind);
                const open = expanded.has(f.id);
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => toggleExpand(f.id)}
                    style={[styles.frag, { borderLeftColor: m.color, borderColor: COLORS.panelOutline }]}
                    accessibilityRole="button"
                    accessibilityLabel={f.label}
                    accessibilityHint="Tap to read the full clue"
                  >
                    <View style={styles.fragTop}>
                      <MaterialCommunityIcons name={m.icon} size={14} color={m.color} />
                      {isMotif(f) ? (
                        <View style={[styles.motifBadge, { marginLeft: 'auto' }]}>
                          <MaterialCommunityIcons name="refresh" size={10} color={COLORS.amberLight || COLORS.accentSecondary} />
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
          </>
        )}

        <Text style={[styles.sectionLabel, { marginTop: SPACING.lg }]}>WHAT DO YOU BELIEVE?</Text>
        {beliefs.length > 0 && beliefIntro ? (
          <Text style={styles.beliefIntro}>{beliefIntro}</Text>
        ) : null}
        {beliefs.length > 0 ? (
          <Text style={styles.sectionHint}>
            {isFinale
              ? 'Your one real choice. Nothing after this tests it; this is the reading Ray walks out with.'
              : 'Your one real choice. The chapter ahead bears it out, or subverts it.'}
          </Text>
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
              return (
                <Reveal key={b.key} index={bi} reducedMotion={reducedMotion} distance={10}>
                  <PressableScale
                    reducedMotion={reducedMotion}
                    onPress={() => { if (!sealed) { setBeliefKey(b.key); setGenError(null); } }}
                    disabled={sealed}
                    style={[styles.beliefCard, active && { borderColor: tone, backgroundColor: `${tone}1f` }, sealed && !active && { opacity: 0.4 }]}
                    accessibilityLabel={b.title || 'A reading of the hidden world'}
                  >
                    <View style={styles.beliefTop}>
                      <BeliefGlyph tone={tone} on={active} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.beliefTitle, active && { color: COLORS.offWhite }]}>{b.title || 'A reading of the hidden world'}</Text>
                        {!active ? <Text style={styles.beliefHint}>TAP TO WEIGH THIS READING</Text> : null}
                      </View>
                      <Text style={[styles.beliefMark, { color: tone, textShadowColor: tone }]}>{active ? '◆' : '◇'}</Text>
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
            <MaterialCommunityIcons name="seal-variant" size={26} color={COLORS.accentSecondary} />
            <Text style={styles.sealedKicker}>THEORY SEALED</Text>
            {chosenBelief?.title ? <Text style={styles.sealedBelief}>“{chosenBelief.title}”</Text> : null}
            <Text style={styles.sealedText}>
              {isFinale
                ? 'Your final reading is sealed. Cross the threshold and Marden delivers its closing reckoning.'
                : 'You have committed your reading. Cross the threshold and the next chapter will answer it.'}
            </Text>
          </Animated.View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <SecondaryButton
          label={sealed ? 'Reconsider' : 'Back'}
          size="compact"
          style={styles.footerSecondary}
          onPress={sealed ? handleReconsider : () => navigation.goBack()}
          icon={<MaterialCommunityIcons name={sealed ? 'lock-open-variant-outline' : 'arrow-left'} size={16} color={COLORS.textSecondary} />}
        />
        {!sealed ? (
          <PrimaryButton
            label="Seal your theory"
            style={styles.footerPrimary}
            onPress={sealTheory}
            disabled={beliefs.length === 0 || !chosenBelief}
            icon={<MaterialCommunityIcons name="seal" size={18} color="#2a120c" />}
          />
        ) : (
          <PrimaryButton
            label={continuing ? 'Crossing…' : genError ? 'Retry' : 'Cross the threshold'}
            style={styles.footerPrimary}
            onPress={crossThreshold}
            disabled={continuing}
            icon={<MaterialCommunityIcons name="door-open" size={18} color="#2a120c" />}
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
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  kicker: { fontFamily: FONTS.primaryBold, fontSize: FONT_SIZES.sm, letterSpacing: 3, color: COLORS.underViolet },
  // RN 0.86 defaults every <Text> to overflow:'hidden' (defaultTextToOverflowHidden),
  // which clips this glow to the text box. RN prepends its default, so this wins.
  title: { overflow: 'visible', fontFamily: FONTS.secondaryBold, fontSize: FONT_SIZES.title, color: '#f3eeff', marginTop: SPACING.sm, textShadowColor: COLORS.underGlow, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 26 },
  lede: { fontFamily: FONTS.primary, fontSize: FONT_SIZES.sm, color: COLORS.textSecondary, marginTop: SPACING.xs, lineHeight: LINE_HEIGHTS.cozy },
  scroll: { flex: 1 },
  body: { paddingVertical: SPACING.md, paddingBottom: SPACING.xl },
  sectionLabel: { fontFamily: FONTS.primaryBold, fontSize: FONT_SIZES.xs, letterSpacing: 3, color: COLORS.textSecondary, marginBottom: SPACING.sm },
  sectionHint: { fontFamily: FONTS.primary, fontSize: 12, color: COLORS.textMuted, marginTop: -SPACING.xs, marginBottom: SPACING.sm, lineHeight: 17 },
  // The model's path-specific framing of the climax question: the scene's own
  // voice, so it reads as prose rather than as UI copy.
  beliefIntro: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: LINE_HEIGHTS.cozy,
    marginTop: -SPACING.xs,
    marginBottom: SPACING.xs,
  },
  nodeMore: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.4, color: COLORS.textMuted, marginTop: 2, marginLeft: 22 },
  // Clarity / belief resolution (Move 3)
  resolvedCard: { borderRadius: RADIUS.lg, borderWidth: 1, padding: SPACING.md, gap: SPACING.xs, marginBottom: SPACING.sm },
  resolvedTrue: { backgroundColor: 'rgba(241,197,114,0.07)', borderColor: COLORS.accentSoft },
  resolvedFalse: { backgroundColor: 'rgba(196,62,96,0.08)', borderColor: 'rgba(196,62,96,0.35)' },
  resolvedHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  resolvedKicker: { fontFamily: FONTS.primaryBold, fontSize: FONT_SIZES.xs, letterSpacing: 2, color: COLORS.textSecondary },
  resolvedBelief: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: FONT_SIZES.sm, color: COLORS.offWhite, lineHeight: LINE_HEIGHTS.cozy },
  clarityRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginBottom: SPACING.lg },
  clarityText: { flex: 1, fontFamily: FONTS.sansItalic || FONTS.primary, fontSize: FONT_SIZES.xs, color: COLORS.textMuted, lineHeight: LINE_HEIGHTS.cozy },
  // Nodes
  nodeList: { gap: SPACING.sm },
  nodeRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm,
    backgroundColor: 'rgba(241,197,114,0.06)', borderRadius: RADIUS.md, borderWidth: 1, borderColor: 'rgba(241,197,114,0.22)', padding: SPACING.md,
  },
  nodeText: { flex: 1, fontFamily: FONTS.secondary, fontSize: FONT_SIZES.sm, color: COLORS.offWhite, lineHeight: LINE_HEIGHTS.cozy },
  // Beliefs
  beliefList: { gap: SPACING.sm },
  beliefCard: {
    backgroundColor: 'rgba(34,28,52,0.5)', borderRadius: 18, borderWidth: 1, borderColor: 'rgba(167,139,250,0.16)',
    padding: 17, gap: SPACING.xs,
  },
  beliefCardActive: { borderColor: COLORS.underViolet, backgroundColor: 'rgba(167,139,250,0.12)' },
  beliefTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  beliefTitle: { fontFamily: FONTS.secondaryBold, fontSize: 18, lineHeight: 21, color: COLORS.textPrimary },
  beliefHint: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1, color: COLORS.textMuted, textTransform: 'uppercase', marginTop: 4 },
  // RN 0.86 defaults every <Text> to overflow:'hidden' (defaultTextToOverflowHidden),
  // which clips this glow to the text box. RN prepends its default, so this wins.
  beliefMark: { overflow: 'visible', fontSize: 16, marginLeft: 6, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 12 },
  beliefBody: { fontFamily: FONTS.primary, fontSize: 13.5, lineHeight: 22, color: COLORS.textSecondary, marginTop: 12 },
  // Evidence echoes: which surfaced truths a reading leans on (◆ mapped, ◇ never surfaced)
  evidenceWrap: { marginTop: 12, paddingTop: 11, borderTopWidth: 1, borderTopColor: 'rgba(167,139,250,0.18)', gap: 7 },
  evidenceKicker: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.6, color: COLORS.textMuted },
  evidenceRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  evidenceMark: { fontSize: 11, lineHeight: 17 },
  evidenceMarkOn: { color: COLORS.amberLight || COLORS.accentSecondary },
  evidenceMarkOff: { color: COLORS.textMuted },
  evidenceText: { flex: 1, fontFamily: FONTS.primary, fontSize: 12, lineHeight: 17, color: COLORS.textSecondary },
  evidenceTextOff: { fontFamily: FONTS.sansItalic || FONTS.primary, color: COLORS.textMuted },
  // Crossing hold (diegetic wait while the next chapter takes shape)
  crossingOverlay: {
    ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: SPACING.sm,
    backgroundColor: 'rgba(8,6,16,0.88)', zIndex: 60, paddingHorizontal: 36,
  },
  crossingKicker: { fontFamily: FONTS.primaryBold, fontSize: FONT_SIZES.xs, letterSpacing: 3.4, color: COLORS.underViolet },
  crossingLine: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: FONT_SIZES.md, lineHeight: LINE_HEIGHTS.relaxed, color: COLORS.offWhite, textAlign: 'center' },
  lightShaft: { position: 'absolute', top: -60, alignSelf: 'center', width: 260, height: 360, borderRadius: 180, backgroundColor: 'rgba(167,139,250,0.06)' },
  // Fragments
  fragWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  frag: {
    width: '47%', flexGrow: 1, backgroundColor: COLORS.surface, borderRadius: RADIUS.md,
    borderWidth: 1, borderLeftWidth: 3, borderColor: COLORS.panelOutline, padding: SPACING.md, gap: 4,
  },
  fragTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  motifBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(241,197,114,0.14)' },
  motifText: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 0.4, color: COLORS.amberLight || COLORS.accentSecondary },
  fragLabel: { fontFamily: FONTS.primarySemiBold, fontSize: FONT_SIZES.sm, color: COLORS.offWhite },
  fragDetail: { fontFamily: FONTS.primary, fontSize: FONT_SIZES.xs, color: COLORS.textMuted, lineHeight: LINE_HEIGHTS.cozy },
  muted: { fontFamily: FONTS.primary, fontSize: FONT_SIZES.sm, color: COLORS.textMuted, lineHeight: LINE_HEIGHTS.cozy },
  error: { fontFamily: FONTS.primary, fontSize: FONT_SIZES.xs, color: COLORS.bloodRed, marginTop: SPACING.md, textAlign: 'center' },
  // Sealed
  sealedCard: {
    marginTop: SPACING.lg, alignItems: 'center', gap: SPACING.sm,
    backgroundColor: 'rgba(241,197,114,0.07)', borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.accentSoft, padding: SPACING.lg,
  },
  sealedKicker: { fontFamily: FONTS.primaryBold, fontSize: FONT_SIZES.sm, letterSpacing: 3, color: COLORS.accentSecondary },
  sealedBelief: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: FONT_SIZES.md, color: COLORS.offWhite, textAlign: 'center' },
  sealedText: { fontFamily: FONTS.secondary, fontSize: FONT_SIZES.sm, color: COLORS.offWhite, lineHeight: LINE_HEIGHTS.relaxed, textAlign: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: COLORS.panelOutline },
  footerSecondary: { flexShrink: 0 },
  footerPrimary: { flex: 1, minWidth: 0 },
});
