import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';
import { useAudioOptional } from '../context/AudioContext';
import * as haptics from '../utils/haptics';

const GRID_SIZE = 3;
const CELL_SIZE = 72;
const BOARD_PX = GRID_SIZE * CELL_SIZE; // 216x216px
const DEFAULT_START = { r: 0, c: 1, label: 'Cold Wax', glyph: 'A' };
const DEFAULT_END = { r: 2, c: 2, label: 'Silver Ink', glyph: 'A' };
const DEFAULT_BARRICADES = [{ r: 0, c: 2 }, { r: 1, c: 0 }];
const DEFAULT_BREACH = { r: 2, c: 0 };
const DEFAULT_THREATS = [{ r: 2, c: 1, step: 1 }, { r: 2, c: 2, step: 2 }];

const cellKey = (r, c) => `${r},${c}`;
const isAdjacent = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;

function resolveArrowIcon(breach, target) {
  const dr = target.r - breach.r;
  const dc = target.c - breach.c;
  if (dc > 0) return 'arrow-right-bold';
  if (dc < 0) return 'arrow-left-bold';
  if (dr > 0) return 'arrow-down-bold';
  return 'arrow-up-bold';
}

/**
 * Inline 3x3 ink-trace micro-board:
 * - Case 001A Scene 1 (default): Cold Wax -> Silver Ink 45-second hook
 * - Case 001B+ Scene 2 (interceptPuzzle prop): chapter-bespoke Field Intercept awarding +1 SIGNAL RELAY
 */
export default function SealMicroMap({
  reducedMotion = false,
  onComplete = null,
  onSkip = null,
  interceptPuzzle = null,
  initialSolved = false,
}) {
  const audio = useAudioOptional?.();
  const isIntercept = Boolean(interceptPuzzle);
  const startAnchor = interceptPuzzle?.anchors?.start || DEFAULT_START;
  const endAnchor = interceptPuzzle?.anchors?.end || DEFAULT_END;
  const startKey = cellKey(startAnchor.r, startAnchor.c);
  const endKey = cellKey(endAnchor.r, endAnchor.c);
  const startLabel = startAnchor.label || 'Cold Wax';
  const endLabel = endAnchor.label || 'Silver Ink';
  const anchorGlyph = startAnchor.glyph || 'A';
  const breachCell = interceptPuzzle?.breach || DEFAULT_BREACH;
  const sparkKey = cellKey(breachCell.r, breachCell.c);
  const threat1 = interceptPuzzle?.threatCells?.[0] || DEFAULT_THREATS[0];
  const threat2 = interceptPuzzle?.threatCells?.[1] || DEFAULT_THREATS[1];
  const sparkTargetKey = cellKey(threat1.r, threat1.c);
  const sparkStep2Key = threat2 ? cellKey(threat2.r, threat2.c) : endKey;
  const sparkArrowIcon = resolveArrowIcon(breachCell, threat1);
  const barricadeKeys = useMemo(() => {
    const list = Array.isArray(interceptPuzzle?.barricades) && interceptPuzzle.barricades.length > 0
      ? interceptPuzzle.barricades
      : DEFAULT_BARRICADES;
    return new Set(list.map((b) => cellKey(b.r, b.c)));
  }, [interceptPuzzle]);

  const isEndpointKey = useCallback((k) => k === startKey || k === endKey, [startKey, endKey]);
  const isCompletePath = useCallback((p) => {
    if (!Array.isArray(p) || p.length < 3) return false;
    const first = cellKey(p[0][0], p[0][1]);
    const last = cellKey(p[p.length - 1][0], p[p.length - 1][1]);
    return (first === startKey && last === endKey) || (first === endKey && last === startKey);
  }, [startKey, endKey]);

  const [path, setPath] = useState([]);
  const [solved, setSolved] = useState(Boolean(initialSolved));
  const [blockedCreep, setBlockedCreep] = useState(Boolean(initialSolved));
  const [crimsonSlipped, setCrimsonSlipped] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [hint, setHint] = useState('');

  const boardRef = useRef(null);
  const boardOriginRef = useRef({ x: 0, y: 0 });
  const pathRef = useRef(path);
  const solvedRef = useRef(solved);
  const slipResetTimerRef = useRef(null);
  const webDraggingRef = useRef(false);
  const webDragMovedRef = useRef(false);
  const webDragStartRef = useRef({ x: 0, y: 0 });
  const suppressClickUntilRef = useRef(0);

  pathRef.current = path;
  solvedRef.current = solved;

  const shimmerAnim = useRef(new Animated.Value(0)).current;
  const lockScaleAnim = useRef(new Animated.Value(1)).current;
  const sparkPulseAnim = useRef(new Animated.Value(0.82)).current;

  useEffect(() => {
    if (solved || reducedMotion) {
      sparkPulseAnim.setValue(solved ? 0.45 : 0.9);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sparkPulseAnim, {
          toValue: 1,
          duration: 680,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sparkPulseAnim, {
          toValue: 0.52,
          duration: 680,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [solved, reducedMotion, sparkPulseAnim]);

  const triggerSolved = useCallback((finalPath) => {
    const crossedTarget = finalPath.some(([r, c]) => cellKey(r, c) === sparkTargetKey);
    if (!crossedTarget) {
      // Honest mechanical teaching: bypassing tile 1 lets Crimson Drift surge into threat1!
      setPath(finalPath);
      setCrimsonSlipped(true);
      setHint('Crimson Drift slipped through tile 1! Drag across 1 to wall it off.');
      webDraggingRef.current = false;
      (haptics.triggerWarning || haptics.triggerLight || haptics.impactHaptic)?.();
      if (slipResetTimerRef.current) clearTimeout(slipResetTimerRef.current);
      slipResetTimerRef.current = setTimeout(() => {
        slipResetTimerRef.current = null;
        setCrimsonSlipped(false);
        setPath([]);
      }, reducedMotion ? 350 : 900);
      return;
    }
    if (slipResetTimerRef.current) {
      clearTimeout(slipResetTimerRef.current);
      slipResetTimerRef.current = null;
    }
    setCrimsonSlipped(false);
    setPath(finalPath);
    setSolved(true);
    setBlockedCreep(true);
    setHint('');
    webDraggingRef.current = false;
    (haptics.triggerSuccess || haptics.notificationHaptic)?.();
    (audio?.playSuccess || audio?.playSelect)?.();
    onComplete?.();

    if (!reducedMotion) {
      shimmerAnim.setValue(0);
      lockScaleAnim.setValue(1);
      Animated.parallel([
        Animated.sequence([
          Animated.timing(shimmerAnim, {
            toValue: 1,
            duration: 280,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(shimmerAnim, {
            toValue: 0.32,
            duration: 360,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(lockScaleAnim, {
            toValue: 1.035,
            duration: 140,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(lockScaleAnim, {
            toValue: 1,
            duration: 140,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    } else {
      shimmerAnim.setValue(0.32);
      lockScaleAnim.setValue(1);
    }
  }, [audio, onComplete, reducedMotion, shimmerAnim, lockScaleAnim, sparkTargetKey]);

  useEffect(() => () => {
    if (slipResetTimerRef.current) {
      clearTimeout(slipResetTimerRef.current);
      slipResetTimerRef.current = null;
    }
    shimmerAnim.stopAnimation();
    lockScaleAnim.stopAnimation();
    sparkPulseAnim.stopAnimation();
  }, [shimmerAnim, lockScaleAnim, sparkPulseAnim]);

  const stepToCell = useCallback((r, c, { fromDrag = false } = {}) => {
    if (solvedRef.current || crimsonSlipped) return;
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return;

    const k = cellKey(r, c);
    if (barricadeKeys.has(k)) {
      if (!fromDrag) {
        (haptics.triggerLight || haptics.impactHaptic)?.();
        setHint('Blocked alley. Route around the seal across tile 1.');
      }
      return;
    }
    if (k === sparkKey) {
      if (!fromDrag) {
        (haptics.triggerLight || haptics.impactHaptic)?.();
        setHint('Crimson Drift surges from here. Trace across tile 1 to cut it off.');
      }
      return;
    }

    const cur = pathRef.current;

    // Starting a new trace
    if (cur.length === 0) {
      if (isEndpointKey(k)) {
        (haptics.triggerLight || haptics.impactHaptic)?.();
        audio?.playSelect?.();
        setPath([[r, c]]);
        setHint('');
        return;
      }
      // Forgiving starter: tapping an open tile right beside startAnchor anchors from startAnchor
      if (!fromDrag && isAdjacent([startAnchor.r, startAnchor.c], [r, c])) {
        (haptics.triggerLight || haptics.impactHaptic)?.();
        audio?.playSelect?.();
        setPath([[startAnchor.r, startAnchor.c], [r, c]]);
        setHint('');
        return;
      }
      if (!fromDrag) {
        setHint(`Start from ${anchorGlyph} (${startLabel}) or ${anchorGlyph} (${endLabel}).`);
      }
      return;
    }

    const last = cur[cur.length - 1];
    if (last[0] === r && last[1] === c) return;

    // Backtrack if revisiting an earlier tile in the current trace
    const existingIdx = cur.findIndex(([pr, pc]) => pr === r && pc === c);
    if (existingIdx !== -1) {
      (haptics.triggerLight || haptics.impactHaptic)?.();
      setPath(cur.slice(0, existingIdx + 1));
      setHint('');
      return;
    }

    // Orthogonal step forward
    if (isAdjacent(last, [r, c])) {
      const next = [...cur, [r, c]];
      if (isCompletePath(next)) {
        triggerSolved(next);
      } else {
        (haptics.triggerLight || haptics.impactHaptic)?.();
        setPath(next);
        setHint('');
      }
      return;
    }

    // Re-anchoring onto an endpoint on tap restarts cleanly from that endpoint
    if (!fromDrag && isEndpointKey(k)) {
      (haptics.triggerLight || haptics.impactHaptic)?.();
      setPath([[r, c]]);
      setHint('');
      return;
    }

    if (!fromDrag) {
      setHint('Tap an adjacent open tile or drag from the glowing tip.');
    }
  }, [
    audio,
    triggerSolved,
    barricadeKeys,
    sparkKey,
    crimsonSlipped,
    isEndpointKey,
    isCompletePath,
    startAnchor.r,
    startAnchor.c,
    anchorGlyph,
    startLabel,
    endLabel,
  ]);

  const measureBoard = useCallback(() => {
    if (boardRef.current && typeof boardRef.current.measureInWindow === 'function') {
      boardRef.current.measureInWindow((x, y) => {
        if (Number.isFinite(x) && Number.isFinite(y)) {
          boardOriginRef.current = { x, y };
        }
      });
    }
  }, []);

  const cellFromPageCoords = useCallback((pageX, pageY) => {
    const { x, y } = boardOriginRef.current;
    const col = Math.floor((pageX - x) / CELL_SIZE);
    const row = Math.floor((pageY - y) / CELL_SIZE);
    if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) return null;
    return [row, col];
  }, []);

  // Web pointer hit-tester using document.elementFromPoint(clientX, clientY) matching micro-cell-r-c,
  // with getBoundingClientRect fallback for smooth mouse/touch drag in browsers & Playwright.
  const resolveWebCellFromEvent = useCallback((evt) => {
    const native = evt?.nativeEvent || evt;
    const clientX = native?.clientX ?? native?.pageX;
    const clientY = native?.clientY ?? native?.pageY;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;

    if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
      let el = document.elementFromPoint(clientX, clientY);
      let hops = 0;
      while (el && hops < 8) {
        const tid = typeof el.getAttribute === 'function' ? el.getAttribute('data-testid') : null;
        if (tid) {
          const m = /^micro-cell-(\d)-(\d)$/.exec(tid);
          if (m) return [Number(m[1]), Number(m[2])];
        }
        el = el.parentElement;
        hops += 1;
      }
    }

    const node = boardRef.current;
    if (node && typeof node.getBoundingClientRect === 'function') {
      const rect = node.getBoundingClientRect();
      const col = Math.floor((clientX - rect.left) / (rect.width / GRID_SIZE));
      const row = Math.floor((clientY - rect.top) / (rect.height / GRID_SIZE));
      if (row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE) {
        return [row, col];
      }
    }
    return null;
  }, []);

  const webPointerHandlers = useMemo(() => {
    if (Platform.OS !== 'web') return {};
    return {
      onPointerDown: (evt) => {
        if (solvedRef.current) return;
        const hit = resolveWebCellFromEvent(evt);
        if (!hit) return;
        const k = cellKey(hit[0], hit[1]);
        const cur = pathRef.current;
        const canDragFromHere =
          isEndpointKey(k)
          || (cur.length > 0 && cur[cur.length - 1][0] === hit[0] && cur[cur.length - 1][1] === hit[1]);
        if (!canDragFromHere) return;
        const native = evt?.nativeEvent || evt;
        webDraggingRef.current = true;
        webDragMovedRef.current = false;
        webDragStartRef.current = { x: native?.clientX || 0, y: native?.clientY || 0 };
        if (isEndpointKey(k) && cur.length === 0) {
          stepToCell(hit[0], hit[1], { fromDrag: true });
        }
      },
      onPointerMove: (evt) => {
        if (!webDraggingRef.current || solvedRef.current) return;
        const native = evt?.nativeEvent || evt;
        const dx = (native?.clientX || 0) - webDragStartRef.current.x;
        const dy = (native?.clientY || 0) - webDragStartRef.current.y;
        if (Math.hypot(dx, dy) > 6) {
          webDragMovedRef.current = true;
        }
        const hit = resolveWebCellFromEvent(evt);
        if (hit) {
          stepToCell(hit[0], hit[1], { fromDrag: true });
        }
      },
      onPointerUp: () => {
        if (webDraggingRef.current && webDragMovedRef.current) {
          suppressClickUntilRef.current = Date.now() + 260;
        }
        webDraggingRef.current = false;
        webDragMovedRef.current = false;
      },
      onPointerCancel: () => {
        webDraggingRef.current = false;
        webDragMovedRef.current = false;
      },
    };
  }, [resolveWebCellFromEvent, stepToCell, isEndpointKey]);

  const panResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Platform.OS !== 'web' && !solvedRef.current && (Math.abs(gs.dx) > 6 || Math.abs(gs.dy) > 6),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        measureBoard();
        const hit = cellFromPageCoords(evt.nativeEvent.pageX, evt.nativeEvent.pageY);
        if (hit) stepToCell(hit[0], hit[1], { fromDrag: true });
      },
      onPanResponderMove: (evt) => {
        const hit = cellFromPageCoords(evt.nativeEvent.pageX, evt.nativeEvent.pageY);
        if (hit) stepToCell(hit[0], hit[1], { fromDrag: true });
      },
    }),
    [cellFromPageCoords, measureBoard, stepToCell],
  );

  const pathKeys = useMemo(() => new Set(path.map(([r, c]) => cellKey(r, c))), [path]);
  const tipKey = path.length > 0 ? cellKey(path[path.length - 1][0], path[path.length - 1][1]) : null;
  const legalNextKeys = useMemo(() => {
    const out = new Set();
    if (solved || crimsonSlipped || path.length === 0) return out;
    const [tr, tc] = path[path.length - 1];
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      const nr = tr + dr;
      const nc = tc + dc;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;
      const nk = cellKey(nr, nc);
      if (barricadeKeys.has(nk) || nk === sparkKey || pathKeys.has(nk)) continue;
      out.add(nk);
    }
    return out;
  }, [solved, crimsonSlipped, path, pathKeys, barricadeKeys, sparkKey]);

  // Build glowing neon connector segments between consecutive path cells (Layer 1, behind solid badges)
  const pathSegments = useMemo(() => {
    const segs = [];
    for (let i = 0; i < path.length - 1; i += 1) {
      const [r1, c1] = path[i];
      const [r2, c2] = path[i + 1];
      const x1 = c1 * CELL_SIZE + CELL_SIZE / 2;
      const y1 = r1 * CELL_SIZE + CELL_SIZE / 2;
      const x2 = c2 * CELL_SIZE + CELL_SIZE / 2;
      const y2 = r2 * CELL_SIZE + CELL_SIZE / 2;
      const isHoriz = r1 === r2;
      segs.push({
        key: `${r1},${c1}-${r2},${c2}`,
        isHoriz,
        left: isHoriz ? Math.min(x1, x2) : x1,
        top: isHoriz ? y1 : Math.min(y1, y2),
        length: CELL_SIZE,
      });
    }
    return segs;
  }, [path]);

  if (skipped) return null;

  const lineColor = solved ? '#F1C572' : '#67E8F9';
  const glowColor = solved ? 'rgba(241, 197, 114, 0.36)' : 'rgba(103, 232, 249, 0.32)';
  const rewardLabel = interceptPuzzle?.rewardLabel || '+1 SIGNAL RELAY';
  const isInsightReward = interceptPuzzle?.rewardType === 'insight';
  const kickerText = isIntercept
    ? (solved
      ? (isInsightReward ? 'FINAL SEAM · +1 INSIGHT EARNED' : 'FIELD INTERCEPT · +1 RELAY EARNED')
      : (interceptPuzzle.title || (isInsightReward ? 'FINAL SEAM INTERCEPT · 3×3' : 'FIELD INTERCEPT · 3×3')))
    : (solved ? 'SEAL LOCKED' : 'TRACE THE UNDER\u2011MAP · 3×3');
  const instructionText = isIntercept
    ? (solved
      ? (isInsightReward
        ? `✦ FINAL SEAM INTERCEPTED · ${rewardLabel} EARNED`
        : `✦ FIELD INTERCEPT · +1 RELAY EARNED (${rewardLabel} banked for this board)`)
      : (interceptPuzzle.subtitle || `Drag or tap ${anchorGlyph} → ${anchorGlyph} across 1 to wall off Crimson Drift and bank ${rewardLabel}.`))
    : (solved
      ? (blockedCreep ? '✦ CRIMSON DRIFT BLOCKED · SEAL LOCKED' : '✦ SEAL LOCKED · THREAD HELD')
      : 'Crimson Drift spreads 2 tiles each time you lock a pair (1→2). Drag or tap A → A across 1 to wall it off!');

  return (
    <Animated.View
      testID={isIntercept ? 'field-intercept-map' : 'seal-micro-map'}
      style={[
        styles.card,
        solved && styles.cardSolved,
        { transform: [{ scale: lockScaleAnim }] },
      ]}
    >
      {solved ? (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.solvedShimmer,
            { opacity: shimmerAnim },
          ]}
        />
      ) : null}

      <View style={styles.headerRow}>
        <View style={styles.kickerWrap}>
          <MaterialCommunityIcons
            name={solved ? 'check-decagram' : (isIntercept ? 'radar' : 'compass-outline')}
            size={15}
            color={solved ? COLORS.amberLight : COLORS.underCyan}
          />
          <Text style={[styles.kicker, solved && styles.kickerSolved]} numberOfLines={1}>
            {kickerText}
          </Text>
        </View>

        {!solved ? (
          <Pressable
            testID={isIntercept ? 'field-intercept-skip' : 'micro-map-skip'}
            onPress={() => {
              setSkipped(true);
              onSkip?.();
            }}
            hitSlop={8}
            style={({ pressed }) => [styles.skipBtn, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={isIntercept ? 'Skip Field Intercept' : 'Skip Under-Map trace'}
          >
            <Text style={styles.skipText}>Skip ›</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.instructionSlot}>
        <Text style={[styles.instruction, solved && styles.instructionSolved]}>
          {instructionText}
        </Text>
      </View>

      <View
        ref={boardRef}
        onLayout={measureBoard}
        style={[
          styles.board,
          solved && styles.boardSolved,
          Platform.OS === 'web' && styles.boardWebDrag,
        ]}
        {...panResponder.panHandlers}
        {...webPointerHandlers}
      >
        {/* LAYER 0: Grid cell backgrounds & subtle borders */}
        <View style={[StyleSheet.absoluteFill, styles.layerGrid]} pointerEvents="none">
          {[0, 1, 2].map((r) => (
            <View key={r} style={styles.row}>
              {[0, 1, 2].map((c) => {
                const k = cellKey(r, c);
                const isBarricade = barricadeKeys.has(k);
                const isSpark = k === sparkKey;
                const isSparkTarget = !solved && k === sparkTargetKey;
                const isSparkStep2 = !solved && k === sparkStep2Key && !pathKeys.has(sparkTargetKey);
                const inPath = pathKeys.has(k);
                const isTip = !solved && tipKey === k;
                const isLegalNext = legalNextKeys.has(k);
                return (
                  <View
                    key={k}
                    style={[
                      styles.cellBg,
                      isBarricade && styles.cellBarricade,
                      isSpark && styles.cellSparkBg,
                      isSparkTarget && styles.cellSparkTarget,
                      isSparkStep2 && styles.cellSparkTarget,
                      inPath && !isEndpointKey(k) && styles.cellLit,
                      inPath && solved && styles.cellSolved,
                      isLegalNext && styles.cellLegalNext,
                      isTip && styles.cellTip,
                    ]}
                  />
                );
              })}
            </View>
          ))}
        </View>

        {/* LAYER 1: Neon path segments strictly BEHIND solid opaque endpoint badges (zIndex 1 < zIndex 2) */}
        <View style={[StyleSheet.absoluteFill, styles.layerTrail]} pointerEvents="none">
          {pathSegments.map((seg) => (
            <React.Fragment key={seg.key}>
              <View
                style={[
                  styles.trailGlow,
                  {
                    backgroundColor: glowColor,
                    left: seg.left - 7,
                    top: seg.top - 7,
                    width: seg.isHoriz ? seg.length + 14 : 14,
                    height: seg.isHoriz ? 14 : seg.length + 14,
                  },
                ]}
              />
              <View
                style={[
                  styles.trailCore,
                  {
                    backgroundColor: lineColor,
                    left: seg.left - 2.5,
                    top: seg.top - 2.5,
                    width: seg.isHoriz ? seg.length + 5 : 5,
                    height: seg.isHoriz ? 5 : seg.length + 5,
                  },
                ]}
              />
            </React.Fragment>
          ))}
        </View>

        {/* LAYER 2: Solid opaque endpoint badges, barricades, Crimson Drift + 1->2 badges (zIndex 2) */}
        <View style={[StyleSheet.absoluteFill, styles.layerBadges]} pointerEvents="none">
          {[0, 1, 2].map((r) => (
            <View key={r} style={styles.row}>
              {[0, 1, 2].map((c) => {
                const k = cellKey(r, c);
                const isStart = k === startKey;
                const isEnd = k === endKey;
                const isBarricade = barricadeKeys.has(k);
                const isSpark = k === sparkKey;
                const isSparkTarget = !solved && k === sparkTargetKey;
                const showStep2Danger = !solved && k === sparkStep2Key && !pathKeys.has(sparkTargetKey);
                const inPath = pathKeys.has(k);
                const isTip = !solved && tipKey === k;
                const isLegalNext = legalNextKeys.has(k);

                return (
                  <View key={k} style={styles.cellOverlay}>
                    {isTip ? (
                      <View testID="micro-active-halo" style={styles.activeTipHalo} />
                    ) : null}
                    {isStart || isEnd ? (
                      <View
                        style={[
                          styles.endpointBadge,
                          (inPath || solved) && styles.endpointBadgeActive,
                          showStep2Danger && styles.endpointBadgeThreat,
                        ]}
                      >
                        <Text style={styles.endpointLetter}>{anchorGlyph}</Text>
                        <Text style={styles.endpointCaption} numberOfLines={1}>
                          {isStart ? startLabel : endLabel}
                        </Text>
                        {showStep2Danger ? (
                          <View testID="micro-spark-step2" style={styles.step2CornerBadge}>
                            <Text style={styles.sparkStepText}>2</Text>
                          </View>
                        ) : null}
                      </View>
                    ) : isBarricade ? (
                      <View style={styles.barricadeInner}>
                        <MaterialCommunityIcons name="close-octagon-outline" size={18} color="#94A3B8" />
                        <Text style={styles.barricadeText}>SEALED</Text>
                      </View>
                    ) : isSpark ? (
                      <Animated.View
                        testID="micro-crimson-spark"
                        style={[
                          styles.sparkBadge,
                          solved && styles.sparkBadgeContained,
                          { opacity: sparkPulseAnim },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name={solved ? 'shield-check-outline' : 'fire'}
                          size={19}
                          color={solved ? '#94A3B8' : '#FCA5A5'}
                        />
                        <Text style={[styles.sparkText, solved && styles.sparkTextContained]}>
                          {solved ? 'HELD' : 'DRIFT'}
                        </Text>
                      </Animated.View>
                    ) : isSparkTarget && crimsonSlipped ? (
                      <View testID="micro-crimson-surged" style={styles.sparkBadge}>
                        <MaterialCommunityIcons name="fire" size={19} color="#FCA5A5" />
                        <Text style={styles.sparkText}>SURGED</Text>
                      </View>
                    ) : isSparkTarget && !inPath ? (
                      <View testID="micro-spark-arrow" style={styles.sparkArrowWrap}>
                        <View style={styles.sparkStepBadge}>
                          <Text style={styles.sparkStepText}>1</Text>
                        </View>
                        <MaterialCommunityIcons name={sparkArrowIcon} size={16} color="#F87171" />
                        {isLegalNext ? (
                          <View testID={`micro-next-dot-${r}-${c}`} style={styles.legalNextRing} />
                        ) : null}
                      </View>
                    ) : inPath ? (
                      <View style={[styles.pathDot, { backgroundColor: lineColor }]} />
                    ) : isLegalNext ? (
                      <View testID={`micro-next-dot-${r}-${c}`} style={styles.legalNextDot} />
                    ) : (
                      <View style={styles.openDot} />
                    )}
                  </View>
                );
              })}
            </View>
          ))}
        </View>

        {/* LAYER 3: Transparent interactive 72x72 hit targets (zIndex 3) */}
        <View style={[StyleSheet.absoluteFill, styles.layerHits]}>
          {[0, 1, 2].map((r) => (
            <View key={r} style={styles.row}>
              {[0, 1, 2].map((c) => {
                const k = cellKey(r, c);
                const isStart = k === startKey;
                const isEnd = k === endKey;
                const isBarricade = barricadeKeys.has(k);
                const isSpark = k === sparkKey;

                return (
                  <Pressable
                    key={k}
                    testID={`micro-cell-${r}-${c}`}
                    onPress={() => {
                      if (Date.now() < suppressClickUntilRef.current) return;
                      stepToCell(r, c);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isStart
                        ? `Landmark ${anchorGlyph} ${startLabel}`
                        : isEnd
                          ? `Landmark ${anchorGlyph} ${endLabel}`
                          : isBarricade
                            ? 'Sealed barricade'
                            : isSpark
                              ? 'Crimson Drift breach'
                              : `Street tile row ${r + 1} column ${c + 1}`
                    }
                    style={styles.hitCell}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </View>

      <View style={styles.hintSlot}>
        {hint && !solved ? (
          <Text
            testID={crimsonSlipped ? 'micro-slip-warning' : 'micro-hint-text'}
            style={[styles.hintText, crimsonSlipped && { color: '#FCA5A5', fontWeight: '700' }]}
            numberOfLines={2}
          >
            {hint}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 18,
    marginBottom: 16,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#12101A',
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.28)',
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
  },
  cardSolved: {
    borderColor: 'rgba(212, 168, 87, 0.68)',
    backgroundColor: '#171412',
  },
  solvedShimmer: {
    backgroundColor: 'rgba(212, 168, 87, 0.16)',
  },
  headerRow: {
    width: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kickerWrap: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kicker: {
    flexShrink: 1,
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.4,
    color: COLORS.underCyan,
    overflow: 'visible',
  },
  kickerSolved: {
    color: COLORS.amberLight,
  },
  skipBtn: {
    flexShrink: 0,
    marginLeft: 8,
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 8,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  skipText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.6,
    color: COLORS.textMuted,
  },
  instructionSlot: {
    width: '100%',
    minHeight: 54,
    justifyContent: 'center',
    alignItems: 'center',
  },
  instruction: {
    width: '100%',
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  instructionSolved: {
    fontFamily: FONTS.primarySemiBold,
    color: COLORS.amberLight,
  },
  hintSlot: {
    width: '100%',
    minHeight: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  board: {
    width: BOARD_PX,
    height: BOARD_PX,
    borderRadius: 12,
    backgroundColor: '#0A0910',
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.24)',
    overflow: 'hidden',
    position: 'relative',
  },
  boardWebDrag: {
    touchAction: 'none',
    userSelect: 'none',
  },
  boardSolved: {
    borderColor: 'rgba(241, 197, 114, 0.68)',
  },
  layerGrid: {
    zIndex: 0,
  },
  layerTrail: {
    zIndex: 1,
  },
  layerBadges: {
    zIndex: 2,
  },
  layerHits: {
    zIndex: 3,
  },
  row: {
    flexDirection: 'row',
    width: BOARD_PX,
    height: CELL_SIZE,
  },
  cellBg: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    borderWidth: 0.5,
    borderColor: 'rgba(148, 163, 184, 0.16)',
  },
  cellOverlay: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hitCell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    backgroundColor: 'transparent',
  },
  cellBarricade: {
    backgroundColor: 'rgba(51, 65, 85, 0.44)',
  },
  cellSparkBg: {
    backgroundColor: 'rgba(220, 38, 38, 0.18)',
  },
  cellSparkTarget: {
    backgroundColor: 'rgba(239, 68, 68, 0.10)',
    borderColor: 'rgba(248, 113, 113, 0.38)',
  },
  cellLit: {
    backgroundColor: 'rgba(103, 232, 249, 0.1)',
  },
  cellSolved: {
    backgroundColor: 'rgba(241, 197, 114, 0.14)',
  },
  cellTip: {
    borderColor: 'rgba(103, 232, 249, 0.72)',
    borderWidth: 1.5,
  },
  endpointBadge: {
    width: 64,
    height: 60,
    borderRadius: 12,
    backgroundColor: '#1E1912',
    borderWidth: 1.5,
    borderColor: '#D4A857',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    gap: 1,
  },
  endpointBadgeActive: {
    backgroundColor: '#2A2215',
    borderColor: '#F1C572',
  },
  endpointBadgeThreat: {
    borderColor: '#EF4444',
    borderStyle: 'dashed',
  },
  step2CornerBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  endpointLetter: {
    fontFamily: FONTS.monoBold,
    fontSize: 18,
    lineHeight: 20,
    color: '#F1C572',
    textShadowColor: 'rgba(241, 197, 114, 0.55)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
    overflow: 'visible',
  },
  endpointCaption: {
    fontFamily: FONTS.monoBold,
    fontSize: 8,
    letterSpacing: 0,
    color: COLORS.offWhite,
  },
  barricadeInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  barricadeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8,
    letterSpacing: 0.8,
    color: '#94A3B8',
  },
  sparkBadge: {
    width: 58,
    height: 54,
    borderRadius: 12,
    backgroundColor: '#2A1014',
    borderWidth: 1.5,
    borderColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  sparkBadgeContained: {
    backgroundColor: '#1A1C24',
    borderColor: 'rgba(148, 163, 184, 0.4)',
  },
  sparkText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8,
    letterSpacing: 0.7,
    color: '#FCA5A5',
  },
  sparkTextContained: {
    color: '#94A3B8',
  },
  sparkArrowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  sparkStepBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sparkStepText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    color: '#FFFFFF',
  },
  openDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(148, 163, 184, 0.26)',
  },
  cellLegalNext: {
    backgroundColor: 'rgba(103, 232, 249, 0.08)',
  },
  activeTipHalo: {
    position: 'absolute',
    width: 68,
    height: 64,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(103, 232, 249, 0.85)',
    backgroundColor: 'rgba(103, 232, 249, 0.1)',
  },
  legalNextDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(103, 232, 249, 0.45)',
    borderWidth: 1.5,
    borderColor: '#67E8F9',
  },
  legalNextRing: {
    position: 'absolute',
    width: 48,
    height: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(103, 232, 249, 0.72)',
  },
  pathDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
  trailGlow: {
    position: 'absolute',
    borderRadius: 7,
  },
  trailCore: {
    position: 'absolute',
    borderRadius: 3,
  },
  hintText: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 0.3,
    color: COLORS.underCyan,
    textAlign: 'center',
  },
});
