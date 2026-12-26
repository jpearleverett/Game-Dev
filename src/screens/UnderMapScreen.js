import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, Easing, Modal, ScrollView } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Ellipse, Circle, Polygon, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';
import ScreenSurface from '../components/ScreenSurface';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { useGame } from '../context/GameContext';
import { useAudio } from '../context/AudioContext';
import { triggerSelection, triggerLight, triggerMedium, triggerSuccess } from '../utils/haptics';
import { getCaseByNumber } from '../utils/gameLogic';
import {
  normalizeUnderMap,
  undiscoveredRelationCount,
  sensedRelations,
  readingChoices,
  flawlessStreak,
  mapDepth,
  probeBudgetFor,
  pendingProbeBonus,
  senseTier,
  attunedGlimmer,
  missWhisper,
  foilThreadsAhead,
  latentThreadCount,
  latentFragmentIds,
  isMotif,
  isKeystone,
  FRAGMENT_KIND,
} from '../data/underMap';
import {
  descentStateFor as umDescentStateFor,
  FREEFORM_DESCENT_KEY,
  FREEFORM_PROBE_BASE,
  unresolvedReadingCount,
} from '../data/underMap';
import { parseCaseNumber, formatCaseNumber } from '../data/storyContent';
import { analytics } from '../services/AnalyticsService';
import { FIELD_NOTES } from '../data/fieldNotes';
import FieldNoteCard from '../components/FieldNoteCard';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const KIND_COLOR = {
  [FRAGMENT_KIND.SYMBOL]: COLORS.kindSymbol,
  [FRAGMENT_KIND.PLACE]: COLORS.kindPlace,
  [FRAGMENT_KIND.PERSON]: COLORS.kindPerson,
  [FRAGMENT_KIND.PHENOMENON]: COLORS.kindPhenomenon,
};
const colorFor = (k) => KIND_COLOR[k] || COLORS.underViolet;

/** Geometric kind marker mirroring UnderMapConstellation when colorBlindMode is on. */
function ColorBlindStarCore({ kind, color, selected, inert }) {
  const stroke = selected ? 'rgba(255,255,255,0.95)' : 'rgba(18,13,10,0.85)';
  const strokeWidth = selected ? 2.2 : 1.2;
  const opacity = inert ? 0.55 : 1;
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" pointerEvents="none">
      {kind === FRAGMENT_KIND.SYMBOL ? (
        <Polygon points="12,3 21,12 12,21 3,12" fill={color} opacity={opacity} stroke={stroke} strokeWidth={strokeWidth} />
      ) : kind === FRAGMENT_KIND.PERSON ? (
        <Polygon points="12,3 21,19.5 3,19.5" fill={color} opacity={opacity} stroke={stroke} strokeWidth={strokeWidth} />
      ) : kind === FRAGMENT_KIND.PLACE ? (
        <>
          <Circle cx={12} cy={12} r={9.5} fill="none" stroke={color} strokeWidth={1.6} opacity={opacity} />
          <Circle cx={12} cy={12} r={5.5} fill={color} opacity={opacity} stroke={stroke} strokeWidth={strokeWidth} />
        </>
      ) : (
        <Polygon
          points="12,2.5 14.8,9.2 21.5,12 14.8,14.8 12,21.5 9.2,14.8 2.5,12 9.2,9.2"
          fill={color}
          opacity={opacity}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      )}
    </Svg>
  );
}

const hash01 = (str, salt = 0) => {
  let h = (2166136261 ^ salt) >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
};
const fragNorm = (f) => {
  if (f?.pos && Number.isFinite(f.pos.nx) && Number.isFinite(f.pos.ny)) return { nx: f.pos.nx, ny: f.pos.ny };
  return { nx: 0.14 + hash01(f.id, 1) * 0.72, ny: 0.14 + hash01(f.id, 2) * 0.72 };
};

/** Twinkling starfield backdrop. */
function Starfield({ reducedMotion }) {
  const stars = useMemo(
    () => Array.from({ length: 46 }).map((_, i) => ({
      key: i,
      left: `${((i * 2654435761) % 10000) / 100}%`,
      top: `${((i * 40503) % 9973) / 99.73}%`,
      size: 0.8 + ((i * 7) % 18) / 10,
      dur: 2400 + ((i * 311) % 4000),
      delay: (i * 137) % 6000,
    })),
    [],
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {stars.map(({ key, ...rest }) => <Twinkle key={key} {...rest} reducedMotion={reducedMotion} />)}
    </View>
  );
}
function Twinkle({ left, top, size, dur, delay, reducedMotion }) {
  const o = useRef(new Animated.Value(reducedMotion ? 0.5 : 0.2)).current;
  useEffect(() => {
    if (reducedMotion) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(o, { toValue: 0.9, duration: dur / 2, delay, useNativeDriver: true }),
      Animated.timing(o, { toValue: 0.2, duration: dur / 2, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [o, dur, delay, reducedMotion]);
  return (
    <Animated.View style={{ position: 'absolute', left, top, width: size, height: size, borderRadius: size, backgroundColor: '#eae4ff', opacity: o }} />
  );
}

const DESCENT_LINES = [
  'The next layer is still drawing itself.',
  'The threads you pulled are rearranging the dark.',
  'Hold. Marden is deciding what to show you.',
  'Something below is finishing its sentence.',
];
function DescentHold({ active, reducedMotion }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    setIdx(0);
    const t = setInterval(() => setIdx((n) => (n + 1) % DESCENT_LINES.length), reducedMotion ? 5200 : 3400);
    return () => clearInterval(t);
  }, [active, reducedMotion]);
  if (!active) return null;
  return (
    <View style={styles.descentOverlay}>
      <Text style={styles.descentKicker}>DESCENDING</Text>
      <Text style={styles.descentLine}>{DESCENT_LINES[idx]}</Text>
    </View>
  );
}

export default function UnderMapScreen({ navigation, route }) {
  const game = useGame();
  const audio = useAudio();
  const {
    progress, senseUnderMap, resolveUnderMapReading, recordUnderMapDescent, updateUnderMapDescent, touchUnderMap,
    drawUnderMapDailyStir, settleUnderMapDailyStir, prefetchAfterUnderMapReveal, claimUnderMapByFoil, markLessonSeen, checkNightReaderAchievement,
  } = game;

  const [fieldNote, setFieldNote] = useState(null);
  const seenLessonsRef = useRef(progress?.seenLessons || {});
  seenLessonsRef.current = progress?.seenLessons || {};
  const maybeNote = useCallback((noteKey) => {
    const note = FIELD_NOTES[noteKey];
    if (!note || seenLessonsRef.current[note.key]) return false;
    setFieldNote(note);
    markLessonSeen?.(note.key);
    return true;
  }, [markLessonSeen]);
  const reducedMotion = !!progress?.settings?.reducedMotion;
  const colorBlindMode = Boolean(
    progress?.settings?.colorBlindMode || progress?.settings?.colorblindMode,
  );

  const asPuzzle = !!route?.params?.asPuzzle;
  const gateCaseNumber = route?.params?.caseNumber || progress?.storyCampaign?.activeCaseNumber || null;
  const gateCaseId = route?.params?.caseId || null;

  const map = useMemo(() => normalizeUnderMap(progress?.storyCampaign?.underMap), [progress?.storyCampaign?.underMap]);

  const placed = useMemo(() => {
    const frags = [...map.fragments].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const N = frags.length;
    if (N === 0) return {};
    if (N === 1) return { [frags[0].id]: { nx: 0.5, ny: 0.48 } };

    // Start from spacious staggered ellipse/ring coordinates so small-to-medium
    // boards read cleanly like a real star chart rather than clumping in the center.
    const pts = frags.map((f, i) => {
      const innerCount = N > 7 ? Math.min(3, N - 6) : 0;
      const isInner = i < innerCount;
      const ringIdx = isInner ? i : i - innerCount;
      const ringTotal = isInner ? innerCount : N - innerCount;
      const angle = (ringIdx / Math.max(1, ringTotal)) * Math.PI * 2 - Math.PI / 2 + (isInner ? 0.45 : 0.18);
      const rx = isInner ? 0.16 : 0.34;
      const ry = isInner ? 0.16 : 0.34;
      const jitterX = (hash01(f.id, 3) - 0.5) * 0.04;
      const jitterY = (hash01(f.id, 5) - 0.5) * 0.04;
      return {
        id: f.id,
        nx: Math.min(0.84, Math.max(0.16, 0.5 + rx * Math.cos(angle) + jitterX)),
        ny: Math.min(0.82, Math.max(0.14, 0.48 + ry * Math.sin(angle) + jitterY)),
      };
    });

    // Deterministic pairwise repulsion pass so 96px star labels never collide on 412px screens
    const minDx = 0.27;
    const minDy = 0.20;
    for (let iter = 0; iter < 28; iter += 1) {
      for (let i = 0; i < pts.length; i += 1) {
        for (let j = i + 1; j < pts.length; j += 1) {
          const dx = pts[j].nx - pts[i].nx;
          const dy = pts[j].ny - pts[i].ny;
          const ox = minDx - Math.abs(dx);
          const oy = minDy - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            const pushX = (dx >= 0 ? 1 : -1) * ox * 0.22;
            const pushY = (dy >= 0 ? 1 : -1) * oy * 0.22;
            pts[i].nx = Math.min(0.84, Math.max(0.16, pts[i].nx - pushX));
            pts[j].nx = Math.min(0.84, Math.max(0.16, pts[j].nx + pushX));
            pts[i].ny = Math.min(0.82, Math.max(0.14, pts[i].ny - pushY));
            pts[j].ny = Math.min(0.82, Math.max(0.14, pts[j].ny + pushY));
          }
        }
      }
    }

    const byId = {};
    pts.forEach((p) => { byId[p.id] = { nx: p.nx, ny: p.ny }; });
    return byId;
  }, [map.fragments]);

  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const mountedRef = useRef(true);

  const showToast = useCallback((msg) => {
    if (!mountedRef.current) return;
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    // Whisper toasts carry real information: give them 4.5s to be read cleanly.
    toastTimer.current = setTimeout(() => {
      if (mountedRef.current) setToast(null);
    }, 4500);
  }, []);

  useEffect(() => {
    touchUnderMap?.();
    drawUnderMapDailyStir?.();
    checkNightReaderAchievement?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!asPuzzle || !gateCaseNumber) return;
    prefetchAfterUnderMapReveal?.(gateCaseNumber, map);
  }, [asPuzzle, gateCaseNumber, prefetchAfterUnderMapReveal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!asPuzzle || !gateCaseNumber || typeof claimUnderMapByFoil !== 'function') return;
    const { chapter } = parseCaseNumber(gateCaseNumber);
    const claimed = claimUnderMapByFoil(chapter);
    if (claimed) {
      triggerMedium();
      if (!maybeNote('incursion')) {
        showToast('The Other Reader got here first. One thread is drawn in their ink.');
      }
    }
  }, [asPuzzle, gateCaseNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const [field, setField] = useState({ w: 0, h: 0 });
  const [selected, setSelected] = useState([]);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [node, setNode] = useState(null);
  const [inspect, setInspect] = useState(null);

  const descentKey = asPuzzle ? gateCaseNumber : FREEFORM_DESCENT_KEY;
  const currentDayKey = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const currentChapter = progress?.storyCampaign?.chapter || 1;
  const persistedDescent = useMemo(
    () => umDescentStateFor(map, descentKey, { dayKey: currentDayKey, chapter: currentChapter }),
    [map, descentKey, currentDayKey, currentChapter],
  );
  const probeBudget = persistedDescent.probeBudget || (asPuzzle ? probeBudgetFor(map) : FREEFORM_PROBE_BASE);
  const probeBonus = asPuzzle ? pendingProbeBonus(map) : 0;
  const [probesUsed, setProbesUsed] = useState(() => persistedDescent.probesUsed);
  useEffect(() => {
    setProbesUsed(persistedDescent.probesUsed);
  }, [descentKey, persistedDescent.probesUsed]);
  const probesLeft = Math.max(0, probeBudget - probesUsed);
  const [revealsThisVisit, setRevealsThisVisit] = useState(0);
  const [continuing, setContinuing] = useState(false);
  const [genError, setGenError] = useState(null);
  const hadMisstepRef = useRef(persistedDescent.hadMisstep);
  const descentRecordedRef = useRef(false);
  const lockRef = useRef(false);
  const pendingTimerRef = useRef(null);
  const bloomAnimRef = useRef(null);

  const shake = useRef(new Animated.Value(0)).current;
  const bloom = useRef(new Animated.Value(0)).current;
  const [bloomAt, setBloomAt] = useState(null);
  const ringPulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion) return undefined;
    const loop = Animated.loop(Animated.timing(ringPulse, { toValue: 1, duration: 3600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [ringPulse, reducedMotion]);
  const ringScale = ringPulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.5] });
  const ringOpacity = ringPulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.4, 0] });

  const remaining = undiscoveredRelationCount(map);
  // DECLUTTER: as the map grows, let "inert" fragments (those not part of any
  // still-unfound relation) recede so the threads you can still pull stay vivid.
  // Falls back to showing everything at full strength when nothing is sensed yet.
  const liveFragmentIds = useMemo(() => {
    const ids = new Set();
    sensedRelations(map).forEach((r) => { if (r.a) ids.add(r.a); if (r.b) ids.add(r.b); });
    // A pair whose meaning the player blurred is CONNECTED, so sensedRelations
    // drops it and both its fragments dimmed to "inert". Keep blurred/foil pairs vivid.
    (Array.isArray(map.connections) ? map.connections : []).forEach((c) => {
      if (c && (c.unresolvedReading || c.foilClaimed)) { if (c.a) ids.add(c.a); if (c.b) ids.add(c.b); }
    });
    return ids;
  }, [map]);
  const depth = mapDepth(map);
  const streak = flawlessStreak(map);
  const beat = gateCaseNumber ? gateCaseNumber.slice(3, 4) : 'A';
  // SENSE TIERS: Ray's earned feel for the map (see underMap.SENSE_TIER_THRESHOLDS).
  const tier = senseTier(map);
  // THE OTHER READER's pressure: hidden threads the rival is ahead by.
  const foilAhead = foilThreadsAhead(map);
  // DEEPSIGHT (tier 3): the first missed probe of each descent is forgiven.
  const firstMissForgivenRef = useRef(persistedDescent.firstMissForgiven);
  // RE-READ GATE: pairs blurred this visit stay locked until the player leaves
  // to re-read the scene (CaseFileScreen clears blockedPairs for that descent).
  const blockedPairsRef = useRef(new Set(persistedDescent.blockedPairs));
  useEffect(() => {
    blockedPairsRef.current = new Set(persistedDescent.blockedPairs);
  }, [descentKey, persistedDescent.blockedPairs]);
  const pairKeyOf = (a, b) => [a, b].sort().join('::');
  // DANGLING THREADS: held fragments whose authored thread dives deeper; its
  // other end hasn't been collected yet. Drawn trailing off into the dark.
  const latentIds = useMemo(() => latentFragmentIds(map), [map]);
  const latentCount = latentThreadCount(map);
  const blurredCount = unresolvedReadingCount(map);

  const dailyStir = map?.dailyStir || null;
  const dailyStirActive = Boolean(!asPuzzle && dailyStir && !dailyStir.resolved && dailyStir.fragmentId);
  const canAcknowledgeCleanStir = dailyStirActive && remaining === 0;

  // Fire just-in-time field notes only after the player has interacted with the board (never block first entry).
  useEffect(() => {
    if (!asPuzzle && dailyStir && !dailyStir.resolved && maybeNote('dailyThread')) return;
    if (latentCount > 0 && depth.found >= 1 && maybeNote('latent')) return;
    if (tier >= 1) maybeNote('sense');
  }, [asPuzzle, dailyStir, latentCount, depth.found, tier, maybeNote]);

  const fragById = useCallback((id) => map.fragments.find((f) => f.id === id) || null, [map.fragments]);

  // ATTUNED (tier 1+): while one fragment is held, the threads that answer it
  // glimmer as a superset that narrows as the sense is earned.
  const attunedIds = useMemo(() => {
    if (tier < 1 || selected.length !== 1) return new Set();
    return new Set(attunedGlimmer(map, selected[0], tier));
  }, [tier, selected, map]);

  // Honest sonar on a miss: a spent probe always teaches which of the two
  // fragments still hums with something unfound.
  const whisperFor = useCallback((aId, bId) => {
    const { aLive, bLive } = missWhisper(map, aId, bId);
    const a = fragById(aId)?.label || 'The first';
    const b = fragById(bId)?.label || 'the second';
    if (aLive && bLive) return 'No thread between these two, yet each still hums with something unfound.';
    if (aLive) return `“${a}” still hums with an unfound thread. “${b}” lies quiet.`;
    if (bLive) return `“${b}” still hums with an unfound thread. “${a}” lies quiet.`;
    return 'Both lie quiet. Their threads are already drawn.';
  }, [map, fragById]);
  const posPx = useCallback((id) => {
    const p = placed[id];
    if (!p || !field.w) return { x: 0, y: 0 };
    return { x: p.nx * field.w, y: p.ny * field.h };
  }, [placed, field]);

  const arcPath = useCallback((aId, bId) => {
    const a = posPx(aId); const b = posPx(bId);
    const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
    const dx = b.x - a.x; const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len; const ny = dx / len;
    const bow = Math.min(40, len * 0.17);
    return `M ${a.x} ${a.y} Q ${mx + nx * bow} ${my + ny * bow} ${b.x} ${b.y}`;
  }, [posPx]);

  useEffect(() => () => {
    mountedRef.current = false;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    bloomAnimRef.current?.stop?.();
  }, []);

  const doShake = useCallback(() => {
    if (reducedMotion) return;
    shake.setValue(0);
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -1, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0.6, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  }, [shake, reducedMotion]);

  const triggerBloom = useCallback((aId, bId) => {
    const a = posPx(aId); const b = posPx(bId);
    if (!mountedRef.current) return;
    setBloomAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    bloomAnimRef.current?.stop?.();
    bloom.setValue(0);
    if (reducedMotion) { setBloomAt(null); return; }
    bloomAnimRef.current = Animated.timing(bloom, {
      toValue: 1,
      duration: 760,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    bloomAnimRef.current.start(() => {
      if (mountedRef.current) setBloomAt(null);
    });
  }, [posPx, bloom, reducedMotion]);

  const handleAcknowledgeDailyStir = useCallback(() => {
    if (!canAcknowledgeCleanStir) return;
    settleUnderMapDailyStir?.();
    triggerSuccess();
    audio?.playReveal?.();
    showToast('Drift acknowledged. +1 probe banked for your next descent.');
  }, [canAcknowledgeCleanStir, settleUnderMapDailyStir, audio, showToast]);

  const evaluate = useCallback((pair) => {
    const sensed = senseUnderMap?.(pair[0], pair[1]);
    if (sensed?.valid && sensed.alreadyConnected && !sensed.unresolvedReading) {
      showToast('Already mapped. This truth is known.');
      setSelected([]); lockRef.current = false;
      return;
    }
    // RE-READ GATE: a meaning the player just blurred won't settle by force;
    // they must leave and re-read the scene before trying this pair again.
    if (sensed?.valid && sensed.unresolvedReading && blockedPairsRef.current.has(pairKeyOf(pair[0], pair[1]))) {
      triggerLight();
      audio?.playFailure?.();
      showToast('The meaning won’t settle by force. Re-read the scene, then return.');
      setSelected([]); lockRef.current = false;
      return;
    }
    if (sensed?.valid && sensed.readings) {
      triggerSelection();
      const options = readingChoices(sensed.readings);
      if (options.length < 2) {
        // No decoys -> reveal directly (matches the design's tap-connect-reveal).
        const res = resolveUnderMapReading?.(pair[0], pair[1], sensed.readings.correct, { settlesDailyStir: !asPuzzle });
        triggerBloom(pair[0], pair[1]);
        triggerSuccess();
        audio?.playReveal?.();
        setRevealsThisVisit((n) => n + 1);
        analytics.logEvent('node_revealed', { reclaimed: !!res?.reclaimed, upgraded: !!res?.upgraded });
        pendingTimerRef.current = setTimeout(() => {
          if (!mountedRef.current) return;
          setNode({
            aId: pair[0],
            bId: pair[1],
            mode: 'revealed',
            revelation: res?.node?.revelation || sensed.readings.correct,
            scope: res?.node?.scope || null,
            reclaimed: !!res?.reclaimed,
          });
          setSelected([]); lockRef.current = false;
        }, 480);
        return;
      }
      setNode({
        aId: pair[0],
        bId: pair[1],
        mode: 'choose',
        options,
        unresolved: !!sensed.unresolvedReading,
        foilClaimed: !!sensed.foilClaimed,
        foilReading: sensed.foilReading || null,
      });
      lockRef.current = false;
      return;
    }
    // No resonance: spend probe (unless forgiven) and whisper honest sonar.
    hadMisstepRef.current = true;
    triggerMedium();
    audio?.playFailure?.();
    doShake();
    const whisper = whisperFor(pair[0], pair[1]);
    {
      // Earned forgiveness: tier 2 shields misses that involve a motif ("the map
      // remembers"); tier 3 forgives the first misstep of each descent.
      const motifShield = tier >= 2 && (isMotif(fragById(pair[0])) || isMotif(fragById(pair[1])));
      const firstFree = !motifShield && tier >= 3 && !firstMissForgivenRef.current;
      if (firstFree) firstMissForgivenRef.current = true;
      const spend = !(motifShield || firstFree);
      if (spend) setProbesUsed((n) => n + 1);
      updateUnderMapDescent?.(descentKey, {
        probesUsed: probesUsed + (spend ? 1 : 0),
        probeBudget,
        hadMisstep: true,
        firstMissForgiven: firstMissForgivenRef.current,
        blockedPairs: Array.from(blockedPairsRef.current),
        dayKey: currentDayKey,
        chapter: currentChapter,
      });
      const left = Math.max(0, probeBudget - (probesUsed + (spend ? 1 : 0)));
      const grace = motifShield
        ? 'The map remembers this one: no probe spent.'
        : firstFree
          ? 'The map forgives the first misstep.'
          : null;
      analytics.logEvent('probe_miss', { spent: spend, tier, left });
      showToast(grace
        ? `${whisper} ${grace}`
        : left > 0
          ? `${whisper} ${left} probe${left === 1 ? '' : 's'} left.`
          : `${whisper} ${asPuzzle ? 'The dark falls silent. Continue the descent.' : 'The dark falls silent. Come back tomorrow, or descend from the case file.'}`);
    }
    maybeNote('whisper');
    setSelected([]); lockRef.current = false;
  }, [senseUnderMap, resolveUnderMapReading, showToast, doShake, triggerBloom, audio, asPuzzle, probeBudget, probesUsed, tier, whisperFor, fragById, maybeNote, descentKey, updateUnderMapDescent, currentDayKey, currentChapter]);

  const handleTapStar = useCallback((id) => {
    if (node || lockRef.current) return;
    // On a clean-mapped Freeform board with an active Daily Stir, tapping the
    // stirred fragment acknowledges the drift and banks the daily reward.
    if (canAcknowledgeCleanStir && dailyStir?.fragmentId === id) {
      handleAcknowledgeDailyStir();
      return;
    }
    const sel = selectedRef.current;
    if (sel.includes(id)) { setSelected(sel.filter((s) => s !== id)); return; }
    if (sel.length >= 2) return;
    if (sel.length === 1 && probesLeft <= 0) {
      audio?.playFailure?.();
      showToast(asPuzzle
        ? 'Out of probes. The rest stays sensed. Continue the descent.'
        : 'Out of probes here. The rest stays sensed; the chapter\u2019s own descent has its own.');
      return;
    }
    const next = [...sel, id];
    setSelected(next);
    if (next.length === 2) {
      lockRef.current = true;
      pendingTimerRef.current = setTimeout(() => evaluate(next), 300);
    } else {
      triggerSelection();
    }
  }, [node, canAcknowledgeCleanStir, dailyStir?.fragmentId, handleAcknowledgeDailyStir, evaluate, probesLeft, showToast, asPuzzle, audio]);

  const chooseReading = useCallback((opt) => {
    if (!node) return;
    const res = resolveUnderMapReading?.(node.aId, node.bId, opt, { settlesDailyStir: !asPuzzle });
    if (res?.correctReading) {
      triggerBloom(node.aId, node.bId);
      triggerSuccess();
      audio?.playReveal?.();
      blockedPairsRef.current.delete(pairKeyOf(node.aId, node.bId));
      if (!res.alreadyConnected || res.upgraded) setRevealsThisVisit((n) => n + 1);
      analytics.logEvent('node_revealed', { reclaimed: !!res.reclaimed, upgraded: !!res.upgraded });
      setNode((nd) => ({ ...nd, mode: 'revealed', revelation: res.node?.revelation || '', scope: res.node?.scope || null, reclaimed: !!res.reclaimed }));
    } else {
      hadMisstepRef.current = true;
      triggerLight();
      audio?.playFailure?.();
      blockedPairsRef.current.add(pairKeyOf(node.aId, node.bId));
      updateUnderMapDescent?.(descentKey, {
        probeBudget,
        hadMisstep: true,
        blockedPairs: Array.from(blockedPairsRef.current),
        dayKey: currentDayKey,
        chapter: currentChapter,
      });
      setNode((nd) => ({ ...nd, mode: 'blurred' }));
    }
  }, [node, resolveUnderMapReading, triggerBloom, audio, asPuzzle, descentKey, probeBudget, updateUnderMapDescent, currentDayKey, currentChapter]);

  const closeNode = useCallback(() => { setNode(null); setSelected([]); }, []);

  const handleContinue = useCallback(async () => {
    if (continuing || !asPuzzle || !gateCaseNumber) return;
    setContinuing(true); setGenError(null);

    const { chapter, subchapter } = parseCaseNumber(gateCaseNumber);
    const nextCase = subchapter >= 3 ? null : formatCaseNumber(chapter, subchapter + 1);
    const nextPathKey = progress?.storyCampaign?.currentPathKey || 'ROOT';
    const waitStart = Date.now();
    let ensured;
    try {
      if (nextCase) {
        ensured = await game.ensureStoryContent?.(nextCase, nextPathKey, null, null, {
          underMap: map,
          requireFreshUnderMap: true,
        });
      }
    } catch (_e) {
      setContinuing(false);
      setGenError('The descent stalled before the next scene took shape. Tap to try again.');
      return;
    }
    if (ensured && ensured.ok === false) {
      setContinuing(false);
      setGenError('The descent stalled before the next scene took shape. Tap to try again.');
      return;
    }

    // Record descent ONLY AFTER next scene generation succeeds so a generation
    // failure never wipes descent state or banked daily bonus probes.
    // Preserve flawless-streak if player revealed cleanly before leaving to re-read.
    const confirmedInChapter = (Array.isArray(map.nodes) ? map.nodes : [])
      .some((n) => n && !n.unresolvedReading && !n.foilClaimed && (n.chapter == null || n.chapter === chapter));
    const hadEffectiveReveal = revealsThisVisit > 0 || (remaining === 0 && confirmedInChapter);
    if (!descentRecordedRef.current) {
      descentRecordedRef.current = true;
      recordUnderMapDescent?.({
        caseNumber: descentKey,
        hadMisstep: hadMisstepRef.current,
        used: hadMisstepRef.current || hadEffectiveReveal,
      });
    }
    analytics.logEvent('descent_complete', {
      caseNumber: gateCaseNumber,
      reveals: revealsThisVisit,
      probesUsed,
      remaining,
      flawless: !hadMisstepRef.current && hadEffectiveReveal,
    });
    analytics.logEvent('generation_wait', { where: 'descent-continue', ms: Date.now() - waitStart });

    const resolvedCaseId = gateCaseId || game.activeCase?.id || getCaseByNumber(gateCaseNumber)?.id || null;
    game.completeLogicPuzzle?.({ caseId: resolvedCaseId, caseNumber: gateCaseNumber, mistakes: probesUsed });
    navigation.replace('CaseFile', nextCase ? { caseNumber: nextCase } : undefined);
  }, [continuing, asPuzzle, gateCaseNumber, gateCaseId, revealsThisVisit, probesUsed, remaining, recordUnderMapDescent, descentKey, progress?.storyCampaign?.currentPathKey, game, navigation, map]);

  const connectionList = map.connections;
  const selArc = selected.length === 2 && field.w ? arcPath(selected[0], selected[1]) : null;
  const shakeX = shake.interpolate({ inputRange: [-1, 1], outputRange: [-6, 6] });
  const bloomScale = bloom.interpolate({ inputRange: [0, 1], outputRange: [0.2, 26] });
  const bloomOpacity = bloom.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 0] });
  const depthPct = Math.round(depth.ratio * 100);
  const canContinue = revealsThisVisit > 0 || remaining === 0 || probesLeft <= 0;
  const mappedClean = remaining === 0 && depth.total > 0 && blurredCount === 0;
  const probeMeter = probeBudget <= 7
    ? '◆'.repeat(probesLeft) + '◇'.repeat(Math.max(0, probeBudget - probesLeft))
    : `${probesLeft}/${probeBudget}`;

  return (
    <ScreenSurface variant="default" glow="violet" frameless contentStyle={styles.surface}>
      <Starfield reducedMotion={reducedMotion} />

      {/* Compact nocturnal Under-Map header */}
      <View style={[styles.header, { overflow: 'hidden' }]}>
        <Image
          source={COMIC_SCREENS.undermap_header}
          style={[StyleSheet.absoluteFill, { opacity: 0.3 }]}
          contentFit="cover"
          pointerEvents="none"
        />
        <LinearGradient
          colors={['rgba(10,8,20,0.52)', 'rgba(10,8,20,0.88)', 'rgba(7,6,15,0.98)']}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View style={styles.headRow}>
          <Text style={styles.umTitle}>The Under-Map</Text>
          <Text style={styles.kicker} numberOfLines={1}>
            {(gateCaseNumber || '001A').slice(0, 3)} · {beat}
          </Text>
        </View>
        <Text style={styles.umInstr}>
          Tap a clue to read it, then tap a second to link them.
        </Text>
        {map.fragments.length > 0 ? (
          <View style={styles.probeRow}>
            <Text style={[styles.probeGlyphs, probesLeft <= 1 && styles.probeGlyphsLow]}>{probeMeter}</Text>
            <Text style={styles.probeLabel} numberOfLines={1}>
              {probesLeft === 0
                ? 'no probes · the rest stays sensed'
                : `${probesLeft} probe${probesLeft === 1 ? '' : 's'} · a wrong link costs one${probeBonus > 0 ? ` · +${probeBonus} daily` : ''}`}
            </Text>
          </View>
        ) : null}
        {tier > 0 ? (
          <Text style={styles.senseLine} numberOfLines={1}>
            {tier >= 3
              ? '◆◆◆ SENSE · DEEPSIGHT: the first misstep of each descent is forgiven'
              : tier === 2
                ? '◆◆ SENSE · THE MAP REMEMBERS: a missed probe on a motif costs nothing'
                : '◆ SENSE · ATTUNED: a held fragment makes its hidden partners glimmer'}
          </Text>
        ) : null}
      </View>

      {/* Constellation field */}
      <Animated.View
        style={[styles.field, { transform: [{ translateX: shakeX }] }]}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setField((p) => (Math.abs(p.w - width) > 1 || Math.abs(p.h - height) > 1 ? { w: width, h: height } : p));
        }}
      >
        {field.w > 0 ? (
          <Svg width={field.w} height={field.h} style={StyleSheet.absoluteFill}>
            <Defs>
              <SvgGradient id="arcgrad" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#c4b0ff" />
                <Stop offset="0.5" stopColor={COLORS.underViolet} />
                <Stop offset="1" stopColor={COLORS.underCyan} />
              </SvgGradient>
            </Defs>
            {[0.22, 0.34, 0.46].map((r, i) => (
              <Ellipse key={i} cx={field.w / 2} cy={field.h * 0.42} rx={field.w * (r + 0.02)} ry={field.h * r}
                fill="none" stroke="rgba(167,139,250,0.18)" strokeWidth="1" strokeDasharray="2 7" />
            ))}
            {connectionList.map((c, i) => {
              const d = arcPath(c.a, c.b);
              if (c.foilClaimed) {
                // THE OTHER READER'S INK: a thread they mapped first. Probe the
                // pair and choose the TRUE reading to reclaim it.
                return (
                  <React.Fragment key={`c${i}`}>
                    <Path d={d} fill="none" stroke="rgba(196,62,96,0.30)" strokeWidth={6} strokeLinecap="round" />
                    <Path d={d} fill="none" stroke="rgba(196,62,96,0.95)" strokeWidth={2} strokeLinecap="round" strokeDasharray="7 4" />
                  </React.Fragment>
                );
              }
              if (c.unresolvedReading) {
                return <Path key={`c${i}`} d={d} fill="none" stroke="rgba(157,150,141,0.5)" strokeWidth={2} strokeLinecap="round" strokeDasharray="4 6" />;
              }
              return (
                <React.Fragment key={`c${i}`}>
                  {/* soft bloom under-stroke (fakes the SVG gaussian glow) */}
                  <Path d={d} fill="none" stroke="url(#arcgrad)" strokeWidth={c.scope === 'arc' ? 9 : 7} strokeLinecap="round" opacity={0.22} />
                  <Path d={d} fill="none" stroke="url(#arcgrad)" strokeWidth={c.scope === 'arc' ? 3 : 2.2} strokeLinecap="round" opacity={0.97} />
                  <Path d={d} fill="none" stroke="#eee6ff" strokeWidth={0.8} strokeLinecap="round" opacity={0.5} />
                </React.Fragment>
              );
            })}
            {selArc ? (
              <React.Fragment>
                <Path d={selArc} fill="none" stroke="rgba(245,235,255,0.35)" strokeWidth={6} strokeLinecap="round" />
                <Path d={selArc} fill="none" stroke="rgba(245,235,255,0.85)" strokeWidth="1.6" strokeDasharray="3 6" strokeLinecap="round" />
              </React.Fragment>
            ) : null}
            {/* DANGLING THREADS: a fragment whose authored thread dives deeper;
                its other end isn't on the board yet. A stub trails into the dark. */}
            {[...latentIds].map((id) => {
              const p = posPx(id);
              if (!p.x && !p.y) return null;
              const ang = hash01(id, 7) * Math.PI * 2;
              return (
                <Path
                  key={`lat-${id}`}
                  d={`M ${p.x} ${p.y} L ${p.x + Math.cos(ang) * 34} ${p.y + Math.sin(ang) * 34}`}
                  stroke="rgba(167,139,250,0.5)" strokeWidth={1.4} strokeDasharray="2 5" strokeLinecap="round"
                />
              );
            })}
          </Svg>
        ) : null}

        {/* node bloom */}
        {bloomAt ? (
          <Animated.View pointerEvents="none" style={[styles.bloom, { left: bloomAt.x - 4, top: bloomAt.y - 4, opacity: bloomOpacity, transform: [{ scale: bloomScale }] }]} />
        ) : null}

        {/* stars */}
        {field.w > 0 && map.fragments.map((f) => {
          const p = placed[f.id] || { nx: 0.5, ny: 0.5 };
          const x = p.nx * field.w; const y = p.ny * field.h;
          const kc = colorFor(f.kind);
          const isSel = selected.includes(f.id);
          const isStirred = canAcknowledgeCleanStir && dailyStir?.fragmentId === f.id;
          const mapped = connectionList.some((c) => c.a === f.id || c.b === f.id);
          // Inert = no remaining unfound relation touches this fragment (and we have
          // live info to go on). These recede into the background of the map.
          const inert = liveFragmentIds.size > 0 && !liveFragmentIds.has(f.id) && !isSel && !isStirred;
          // ATTUNED (earned at sense tier 1): a hidden partner of the held fragment.
          const attuned = (!isSel && attunedIds.has(f.id)) || isStirred;
          const motif = isMotif(f);
          const keystone = isKeystone(f);
          return (
            <View
              key={f.id}
              pointerEvents="box-none"
              style={[styles.star, { left: x - 57, top: y - 23 }, inert && !attuned && styles.starInert]}
            >
              <Pressable
                onPress={() => handleTapStar(f.id)}
                onLongPress={() => { if (!node) { triggerSelection(); setInspect(f); } }}
                delayLongPress={240}
                style={styles.coreWrap}
                accessibilityRole="button"
                accessibilityLabel={f.label}
                accessibilityHint={isStirred ? 'Tap to acknowledge today’s drift and bank a probe' : 'Tap to connect, hold to read the clue'}
              >
                {!reducedMotion ? (
                  <Animated.View pointerEvents="none" style={[styles.starRing, { borderColor: kc, opacity: ringOpacity, transform: [{ scale: ringScale }] }]} />
                ) : null}
                {keystone ? <View pointerEvents="none" style={styles.keystoneRing} /> : null}
                {attuned ? <View pointerEvents="none" style={styles.attunedRing} /> : null}
                <View style={[styles.starGlow, { backgroundColor: kc, opacity: isSel ? 0.95 : attuned ? 0.85 : inert ? 0.14 : mapped ? 0.65 : 0.42, transform: [{ scale: isSel ? 1.2 : attuned ? 1.12 : inert ? 0.6 : mapped ? 1 : 0.82 }] }]} />
                {colorBlindMode ? (
                  <ColorBlindStarCore kind={f.kind} color={kc} selected={isSel} inert={inert && !attuned} />
                ) : (
                  <View style={[styles.starCore, { backgroundColor: kc, shadowColor: kc }, isSel && styles.starCoreSel, mapped && { shadowRadius: 16 }, inert && !attuned && styles.starCoreInert]} />
                )}
                {motif ? <View style={styles.motifBadge}><Text style={styles.motifBadgeText}>×{f.seen}</Text></View> : null}
              </Pressable>
              <Text
                pointerEvents="none"
                style={[styles.starLabel, isSel && styles.starLabelSel, mapped && styles.starLabelMapped, inert && !attuned && styles.starLabelInert, attuned && styles.starLabelAttuned]}
                numberOfLines={2}
              >
                {f.label}
              </Text>
            </View>
          );
        })}

        {map.fragments.length === 0 ? (
          <View style={styles.empty}><Text style={styles.emptyText}>No fragments yet. Examine the scenes; the things that don’t belong are the threads into the Under-Map.</Text></View>
        ) : null}
      </Animated.View>

      {/* Clean bottom dock: live clue preview + progress + continue */}
      <View style={styles.footer}>
        {/* Compact progress strip */}
        <View style={styles.depthWrap}>
          <View style={styles.depthTrack}>
            <View style={[styles.depthFill, { width: `${Math.max(4, depthPct)}%` }]} />
          </View>
          <View style={styles.depthMetaRow}>
            <Text style={styles.depthLabel} numberOfLines={1}>
              {remaining > 0
                ? `${remaining} truth${remaining === 1 ? '' : 's'} hidden · ${depthPct}% mapped`
                : `Map ${depthPct}% drawn${streak > 0 ? ` · ${streak} flawless` : ''}`}
            </Text>
            {blurredCount > 0 ? (
              <Text style={styles.blurredLabel}>{blurredCount} blurred</Text>
            ) : foilAhead > 0 ? (
              <Text style={styles.foilLabel}>RIVAL +{foilAhead}</Text>
            ) : null}
          </View>
        </View>

        {canAcknowledgeCleanStir ? (
          <Pressable
            onPress={handleAcknowledgeDailyStir}
            style={styles.stirSettleBtn}
            accessibilityRole="button"
            accessibilityLabel="Acknowledge today's drift and bank one probe"
          >
            <Text style={styles.stirSettleText}>◆ Acknowledge Drift (+1 Probe)</Text>
          </Pressable>
        ) : null}

        {/* Live Clue Preview Bench: ALWAYS visible when holding a fragment so players deduce instead of guessing blind! */}
        {selected.length === 1 ? (() => {
          const held = fragById(selected[0]);
          const kc = colorFor(held?.kind);
          return held ? (
            <Pressable
              onPress={() => setInspect(held)}
              style={[styles.clueBench, { borderColor: `${kc}55` }]}
              accessibilityRole="button"
              accessibilityLabel={`Inspect full note for ${held.label}`}
            >
              <View style={styles.clueBenchHead}>
                <View style={[styles.kdot, { backgroundColor: kc, shadowColor: kc }]} />
                <Text style={[styles.clueBenchTitle, { color: COLORS.offWhite }]} numberOfLines={1}>
                  {held.label}
                </Text>
                <Text style={styles.clueBenchAction}>TAP PAIR →</Text>
              </View>
              {held.detail ? (
                <Text style={styles.clueBenchDetail} numberOfLines={2}>
                  {held.detail}
                </Text>
              ) : null}
              {attunedIds.size > 0 ? (
                <Text style={styles.clueBenchHint}>Something on the board glimmers in answer.</Text>
              ) : null}
            </Pressable>
          ) : null;
        })() : selected.length === 2 ? (
          <View style={styles.bench}>
            <Text style={[styles.benchText, styles.benchReading]}>Reading the connection…</Text>
          </View>
        ) : asPuzzle && canContinue ? (
          <>
            <View style={[styles.visitWin, mappedClean && styles.visitWinClean]}>
              <Text style={[styles.visitWinKicker, mappedClean && styles.visitWinKickerClean]}>
                {mappedClean
                  ? '✦ CHAPTER MAPPED CLEAN'
                  : revealsThisVisit > 0 ? '✦ TRUTH SURFACED' : 'THREADS STILL SENSED'}
              </Text>
              <Text style={styles.visitWinText}>
                {mappedClean
                  ? 'Every link this scene offered is drawn.'
                  : revealsThisVisit > 0
                    ? `${revealsThisVisit} truth${revealsThisVisit === 1 ? '' : 's'} uncovered. Link more or continue the story.`
                    : blurredCount > 0
                      ? 'Re-read the scene to clear blurred links, or continue.'
                      : 'Out of probes for now. Unlinked clues stay on your map.'}
              </Text>
            </View>
            {genError ? <Text style={styles.genError}>{genError}</Text> : null}
            <Pressable
              onPress={handleContinue}
              disabled={continuing}
              style={[styles.continueBtn, continuing && { opacity: 0.6 }]}
              accessibilityRole="button"
              accessibilityLabel="Continue the descent"
              accessibilityState={{ disabled: continuing }}
            >
              <Text style={styles.continueText}>{continuing ? 'Opening next scene…' : genError ? 'Retry' : 'Continue Story'}</Text>
              <Text style={styles.continueArrow}>→</Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.bench}>
            <Text style={styles.benchText}>
              {canAcknowledgeCleanStir
                ? 'Every thread is drawn. Tap the glowing drift clue above.'
                : 'Tap any star to read its clue, then tap a second star to link them.'}
            </Text>
          </View>
        )}

        {/* Even while inspecting a clue after canContinue is unlocked, keep Continue accessible */}
        {asPuzzle && canContinue && selected.length === 1 ? (
          <Pressable
            onPress={handleContinue}
            disabled={continuing}
            style={[styles.continueBtnCompact, continuing && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel="Continue the descent"
            accessibilityState={{ disabled: continuing }}
          >
            <Text style={styles.continueText}>{continuing ? 'Opening next scene…' : 'Continue Story →'}</Text>
          </Pressable>
        ) : null}

        {asPuzzle ? (
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.reread}
            accessibilityRole="button"
            accessibilityLabel="Re-read the scene"
          >
            <Text style={styles.rereadText}>‹ Re-read the scene</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.reread}
            accessibilityRole="button"
            accessibilityLabel="Close Under-Map"
          >
            <Text style={styles.rereadText}>‹ Close</Text>
          </Pressable>
        )}
      </View>

      {toast ? (
        <View style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>
      ) : null}

      {/* Diegetic hold for a cold-cache continue (the prefetch usually makes this instant). */}
      <DescentHold active={continuing} reducedMotion={reducedMotion} />

      {/* One-time just-in-time teaching card (whisper / sense / latent / incursion). */}
      <FieldNoteCard note={fieldNote} visible={!!fieldNote} onDismiss={() => setFieldNote(null)} reducedMotion={reducedMotion} />

      {/* Clue inspector Modal: handles Android Back cleanly & scrolls long clues */}
      <Modal
        visible={Boolean(inspect)}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setInspect(null)}
      >
        <Pressable style={styles.nodeOverlay} onPress={() => setInspect(null)}>
          {inspect ? (
            <View
              style={styles.nodeCard}
              onStartShouldSetResponder={() => true}
              accessibilityViewIsModal
              accessibilityRole="alert"
            >
              <View style={styles.nodeSheen} />
              <ScrollView style={styles.nodeScroll} showsVerticalScrollIndicator={false}>
                <View style={styles.inspectHead}>
                  <View style={[styles.kdot, { backgroundColor: colorFor(inspect.kind), shadowColor: colorFor(inspect.kind) }]} />
                  <Text style={[styles.inspectTag, { color: colorFor(inspect.kind) }]}>
                    {String(inspect.kind || 'anomaly').toUpperCase()}{inspect.anomalous ? ' · CLUE' : ''}
                  </Text>
                </View>
                <Text style={styles.nodeTitle}>{inspect.label}</Text>
                {inspect.detail ? (
                  <Text style={styles.inspectDetail}>{inspect.detail}</Text>
                ) : (
                  <Text style={[styles.inspectDetail, { color: COLORS.textMuted }]}>A clue Ray pinned from the scene. Pair it with a related clue to uncover what connects them.</Text>
                )}
                {inspect.phrase ? (
                  <Text style={styles.inspectPhrase}>Spotted in the scene: “{inspect.phrase}”</Text>
                ) : null}
              </ScrollView>
              <Pressable
                style={styles.ghostBtn}
                onPress={() => setInspect(null)}
                accessibilityRole="button"
                accessibilityLabel="Close clue inspector"
              >
                <Text style={styles.ghostText}>Close</Text>
              </Pressable>
            </View>
          ) : null}
        </Pressable>
      </Modal>

      {/* Node card Modal (choose-the-truth -> revelation): handles Android Back & scrolls long prose */}
      <Modal
        visible={Boolean(node)}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={closeNode}
      >
        <Pressable style={styles.nodeOverlay} onPress={node?.mode === 'choose' ? undefined : closeNode}>
          {node ? (
            <View
              style={styles.nodeCard}
              onStartShouldSetResponder={() => true}
              accessibilityViewIsModal
              accessibilityRole="alert"
            >
              <View style={styles.nodeSheen} />
              <ScrollView style={styles.nodeScroll} showsVerticalScrollIndicator={false}>
                {node.mode === 'choose' ? (
                  <>
                    <Text style={[styles.nodeTag, node.foilClaimed && styles.nodeTagReclaim]}>
                      {node.foilClaimed ? '◆ THE OTHER READER’S THREAD' : '◆ A NODE STIRS'}
                    </Text>
                    <Text style={styles.nodeTitle}>
                      {node.foilClaimed
                        ? 'They drew this one first. Read it true and take it back.'
                        : node.unresolved ? 'Read it again. What does it mean?' : 'What connects these two clues?'}
                    </Text>
                    {node.foilClaimed && node.foilReading ? (
                      <Text style={styles.reclaimSub}>They read it as: “{node.foilReading}”</Text>
                    ) : null}
                    <View style={{ gap: 10, marginTop: 12 }}>
                      {node.options.map((opt, i) => (
                        <Pressable
                          key={i}
                          style={({ pressed }) => [styles.readingOpt, pressed && { backgroundColor: 'rgba(167,139,250,0.16)' }]}
                          onPress={() => chooseReading(opt)}
                          accessibilityRole="button"
                          accessibilityLabel={opt}
                        >
                          <Text style={styles.readingText}>{opt}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : node.mode === 'blurred' ? (
                  <>
                    <Text style={[styles.nodeTag, { color: COLORS.textMuted }]}>◇ THE LINK WON’T SETTLE</Text>
                    <Text style={styles.nodeRev}>Those clues belong together, but that reading missed the mark. Re-read the scene to clear the haze and try again.</Text>
                    {asPuzzle ? (
                      <Pressable
                        style={styles.continueBtn}
                        onPress={() => { closeNode(); navigation.goBack(); }}
                        accessibilityRole="button"
                        accessibilityLabel="Re-read the scene to clear link"
                      >
                        <Text style={styles.continueText}>Re-read the scene</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={styles.ghostBtn}
                      onPress={closeNode}
                      accessibilityRole="button"
                      accessibilityLabel="Return to the map"
                    >
                      <Text style={styles.ghostText}>Return to the map</Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Text style={[styles.nodeTag, node.scope === 'arc' && styles.nodeTagArc, node.reclaimed && styles.nodeTagReclaim]}>
                      {node.reclaimed ? '◆ RECLAIMED FROM THE OTHER READER' : node.scope === 'arc' ? '◆ AN ARC TRUTH SURFACES' : '◆ NODE SURFACED'}
                    </Text>
                    {node.reclaimed ? (
                      <Text style={styles.reclaimSub}>Their ink burns off the thread. The truth was yours to read.</Text>
                    ) : null}
                    {node.scope === 'arc' ? (
                      <Text style={styles.arcSub}>A truth that spans chapters.</Text>
                    ) : null}
                    <Text style={styles.nodeTitle}>{node.revelation}</Text>
                    <View style={styles.nodeFrags}>
                      {[node.aId, node.bId].map((id) => {
                        const f = fragById(id);
                        return f ? (
                          <View key={id} style={styles.nodeFrag}>
                            <View style={[styles.kdot, { backgroundColor: colorFor(f.kind), shadowColor: colorFor(f.kind) }]} />
                            <Text style={styles.nodeFragText}>{f.label}</Text>
                          </View>
                        ) : null;
                      })}
                    </View>
                    <Pressable
                      style={styles.ghostBtn}
                      onPress={closeNode}
                      accessibilityRole="button"
                      accessibilityLabel="Return to the map"
                    >
                      <Text style={styles.ghostText}>Return to the map</Text>
                    </Pressable>
                  </>
                )}
              </ScrollView>
            </View>
          ) : null}
        </Pressable>
      </Modal>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: { paddingHorizontal: 0, paddingVertical: 0 },
  header: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: 4 },
  kicker: { flexShrink: 0, fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 2, color: COLORS.textSecondary },
  kickerCyan: { flex: 1, overflow: 'visible', fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 2, color: COLORS.underCyan, textShadowColor: COLORS.underCyanGlow, textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } },
  umTitle: { overflow: 'visible', fontFamily: FONTS.secondaryBold, fontSize: 26, lineHeight: 30, color: '#f3eeff', textShadowColor: COLORS.underGlow, textShadowRadius: 20, textShadowOffset: { width: 0, height: 0 } },
  umInstr: { fontFamily: FONTS.primary, fontSize: 13, color: COLORS.textSecondary, marginTop: 2, lineHeight: 18 },
  umInstrHold: { color: COLORS.underCyan },
  probeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  probeGlyphs: { overflow: 'visible', fontFamily: FONTS.mono, fontSize: 13, letterSpacing: 2, color: COLORS.underCyan, textShadowColor: COLORS.underCyanGlow, textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
  probeGlyphsLow: { color: COLORS.bloodRed, textShadowColor: 'transparent' },
  probeLabel: { fontFamily: FONTS.mono, fontSize: 10, letterSpacing: 0.7, color: COLORS.textMuted, textTransform: 'uppercase', flexShrink: 1 },
  senseLine: { fontFamily: FONTS.mono, fontSize: 10, letterSpacing: 0.6, color: COLORS.underCyan, marginTop: 6, opacity: 0.9 },

  field: { flex: 1, marginHorizontal: 6, position: 'relative', minHeight: 0 },
  bloom: { position: 'absolute', width: 8, height: 8, borderRadius: 8, backgroundColor: '#cfe6ff' },

  star: { position: 'absolute', width: 114, alignItems: 'center', gap: 5, zIndex: 3 },
  coreWrap: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  starGlow: { position: 'absolute', width: 40, height: 40, borderRadius: 20, top: 3, left: 3 },
  starRing: { position: 'absolute', width: 26, height: 26, borderRadius: 13, top: 10, left: 10, borderWidth: 1 },
  starCore: {
    width: 13, height: 13, borderRadius: 7,
    shadowOpacity: 1, shadowRadius: 13, shadowOffset: { width: 0, height: 0 }, elevation: 8,
  },
  starCoreSel: { transform: [{ scale: 1.45 }], borderWidth: 2.5, borderColor: 'rgba(255,255,255,0.95)' },
  keystoneRing: { position: 'absolute', width: 30, height: 30, borderRadius: 15, top: 8, left: 8, borderWidth: 1, borderColor: 'rgba(241,197,114,0.7)' },
  attunedRing: { position: 'absolute', width: 34, height: 34, borderRadius: 17, top: 6, left: 6, borderWidth: 1.2, borderColor: 'rgba(125,211,252,0.85)' },
  starLabelAttuned: { color: '#dff3ff', fontFamily: FONTS.monoBold },
  motifBadge: { position: 'absolute', top: 0, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 3, backgroundColor: 'rgba(167,139,250,0.92)', alignItems: 'center', justifyContent: 'center' },
  motifBadgeText: { fontFamily: FONTS.monoBold, fontSize: 10.5, color: '#120d0a' },
  starLabel: { overflow: 'visible', fontFamily: FONTS.mono, fontSize: 10.5, color: COLORS.textSecondary, textAlign: 'center', textShadowColor: '#000', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  starLabelSel: { color: '#fff', fontFamily: FONTS.monoBold },
  starLabelMapped: { color: COLORS.fogGrayLight },
  starInert: { opacity: 0.55 },
  starCoreInert: { opacity: 0.45 },
  starLabelInert: { opacity: 0.55, fontSize: 10.5 },

  empty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  emptyText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.textMuted, textAlign: 'center', lineHeight: 18 },

  footer: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12 },
  depthWrap: { marginBottom: 10, gap: 5 },
  depthTrack: { height: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  depthFill: { height: 5, borderRadius: 999, backgroundColor: COLORS.underViolet },
  depthMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  depthLabel: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.5, color: COLORS.underCyan, flex: 1 },
  blurredLabel: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 0.8, color: COLORS.kindPhenomenon },
  foilLabel: { fontFamily: FONTS.monoBold, fontSize: 10, letterSpacing: 1, color: COLORS.bloodRed },

  stirSettleBtn: {
    minHeight: 44,
    marginBottom: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(103,232,249,0.5)',
    backgroundColor: 'rgba(103,232,249,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stirSettleText: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    letterSpacing: 1.2,
    color: COLORS.underCyan,
  },

  clueBench: {
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: 'rgba(18, 15, 30, 0.92)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  clueBenchHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clueBenchTitle: {
    flex: 1,
    fontFamily: FONTS.secondaryBold,
    fontSize: 16,
  },
  clueBenchAction: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.4,
    color: COLORS.underCyan,
  },
  clueBenchDetail: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  clueBenchHint: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    color: COLORS.underCyan,
  },

  visitWin: {
    borderWidth: 1,
    borderColor: 'rgba(125,211,252,0.28)',
    borderRadius: 12,
    backgroundColor: 'rgba(14,20,32,0.7)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginBottom: 8,
  },
  visitWinKicker: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 1.8, color: COLORS.underCyan },
  visitWinText: { fontFamily: FONTS.primary, fontSize: 12.5, lineHeight: 18, color: COLORS.textSecondary, marginTop: 2 },
  visitWinClean: { borderColor: 'rgba(241,197,114,0.5)', backgroundColor: 'rgba(38,28,14,0.65)' },
  visitWinKickerClean: { color: COLORS.amberLight, letterSpacing: 2 },

  continueBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingVertical: 13, borderRadius: 12,
    backgroundColor: COLORS.underViolet, shadowColor: COLORS.underViolet, shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 6 },
  },
  continueBtnCompact: {
    marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingVertical: 10, borderRadius: 12,
    backgroundColor: COLORS.underViolet,
  },
  continueText: { fontFamily: FONTS.primarySemiBold, fontWeight: '700', fontSize: 14.5, color: '#15101f' },
  continueArrow: { fontFamily: FONTS.monoBold, fontSize: 15, color: '#15101f' },
  genError: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.bloodRed, textAlign: 'center', marginBottom: 8 },

  bench: {
    minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10,
    borderWidth: 1, borderColor: 'rgba(167,139,250,0.22)', borderRadius: 12, backgroundColor: 'rgba(20,16,32,0.5)',
  },
  benchText: { fontFamily: FONTS.primary, fontSize: 13, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 18 },
  benchStrong: { color: COLORS.textPrimary, fontFamily: FONTS.primarySemiBold },
  benchReading: { color: COLORS.underCyan, fontFamily: FONTS.mono },

  reread: { alignSelf: 'center', minHeight: 40, minWidth: 64, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  rereadText: { fontFamily: FONTS.mono, fontSize: 12, letterSpacing: 0.6, color: COLORS.textSecondary },

  toast: {
    position: 'absolute', bottom: 158, left: 16, right: 16, alignSelf: 'center', backgroundColor: 'rgba(14,11,24,0.96)',
    borderWidth: 1, borderColor: 'rgba(167,139,250,0.4)', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 11,
  },
  toastText: { fontFamily: FONTS.primary, fontSize: 13, color: COLORS.textPrimary, textAlign: 'center', lineHeight: 19 },

  nodeOverlay: { flex: 1, backgroundColor: 'rgba(7,6,14,0.72)', justifyContent: 'flex-end' },
  nodeCard: {
    margin: 14, maxHeight: '84%', padding: 24, borderRadius: 24, overflow: 'hidden',
    backgroundColor: 'rgba(20,16,34,0.96)', borderWidth: 1, borderColor: 'rgba(167,139,250,0.34)',
    shadowColor: COLORS.underViolet, shadowOpacity: 0.5, shadowRadius: 40, shadowOffset: { width: 0, height: -8 },
  },
  nodeScroll: { flexGrow: 0 },
  nodeSheen: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(200,230,255,0.6)' },
  // RN 0.86 defaults every <Text> to overflow:'hidden' (defaultTextToOverflowHidden),
  // which clips this glow to the text box. RN prepends its default, so this wins.
  nodeTag: { overflow: 'visible', fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 3.2, color: COLORS.underCyan, textShadowColor: COLORS.underCyanGlow, textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } },
  nodeTagArc: { color: COLORS.amberLight, textShadowColor: 'transparent' },
  nodeTagReclaim: { color: COLORS.bloodRed, textShadowColor: 'transparent' },
  reclaimSub: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.4, color: COLORS.bloodRed, marginTop: 6, opacity: 0.95 },
  arcSub: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 0.4, color: COLORS.amberLight, marginTop: 6 },
  // Descent hold (diegetic cold-cache wait)
  descentOverlay: {
    ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: 'rgba(8,6,16,0.88)', zIndex: 60, paddingHorizontal: 36,
  },
  descentKicker: { fontFamily: FONTS.mono, fontSize: 11, letterSpacing: 3.4, color: COLORS.underCyan },
  descentLine: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: 15, lineHeight: 23, color: '#f3eeff', textAlign: 'center' },
  nodeTitle: { fontFamily: FONTS.secondaryBold, fontSize: 21, lineHeight: 26, color: '#f3eeff', marginTop: 12 },
  nodeRev: { fontFamily: FONTS.primary, fontSize: 14.5, lineHeight: 23, color: COLORS.textSecondary, marginTop: 12 },
  nodeFrags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16, marginBottom: 18 },
  nodeFrag: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(167,139,250,0.25)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  nodeFragText: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.textSecondary },
  kdot: { width: 7, height: 7, borderRadius: 4, shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  inspectHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  inspectTag: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 3 },
  inspectDetail: { fontFamily: FONTS.primary, fontSize: 15, lineHeight: 23, color: COLORS.textSecondary, marginTop: 12 },
  inspectPhrase: { fontFamily: FONTS.monoItalic || FONTS.mono, fontSize: 11.5, letterSpacing: 0.3, lineHeight: 18, color: COLORS.textMuted, marginTop: 14, marginBottom: 8 },
  readingOpt: { minHeight: 48, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(167,139,250,0.25)', borderRadius: 12, padding: 14, justifyContent: 'center' },
  readingText: { fontFamily: FONTS.primary, fontSize: 14, lineHeight: 20, color: COLORS.textPrimary },
  ghostBtn: { minHeight: 46, marginTop: 12, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(245,230,205,0.2)', backgroundColor: 'rgba(26,21,16,0.55)', alignItems: 'center', justifyContent: 'center' },
  ghostText: { fontFamily: FONTS.primarySemiBold, fontSize: 14, color: COLORS.textPrimary },
});
