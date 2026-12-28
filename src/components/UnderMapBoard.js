/**
 * UnderMapBoard — Illuminated Noir Street Blueprint for Marden Ley-Line Cartography.
 *
 * Dual input design:
 *  - 1-Thumb Drag-to-Route: touch any unlinked landmark and slide along streets
 *    to trace glowing non-crossing ley-lines (backtrack to undo, hit partner to lock).
 *  - Tap-to-Step & Accessibility: every cell is a crisp accessible button
 *    (`testID="grid-cell-r-c"`) so tapping step-by-step, inspecting landmarks,
 *    and placing Clue Tools all feel razor sharp on Android, iOS, and web.
 */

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
import Svg, { Line, Path, Circle, Rect } from 'react-native-svg';

import {
  CELL,
  TOOL_META,
  cellKey,
  getAnchorAt,
  getValidToolTargets,
} from '../utils/underMapGrid';
import * as gridApi from '../utils/underMapGrid';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const COL_LABELS = ['01', '02', '03', '04', '05', '06', '07'];
const ROW_RAIL_W = 14;
const DIR_ICON = {
  up: 'chevron-up',
  down: 'chevron-down',
  left: 'chevron-left',
  right: 'chevron-right',
};

function buildSvgPath(points, cellSize) {
  if (!Array.isArray(points) || points.length < 2) return '';
  return points
    .map((pt, idx) => {
      const x = (pt.c + 0.5) * cellSize;
      const y = (pt.r + 0.5) * cellSize;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

export default function UnderMapBoard({
  puzzle,
  boardSize = 340,
  colorBlindMode = false,
  reducedMotion = false,
  celebrateMastery = false,
  previewTelegraph = null,
  lockedPulsePairId = null,
  containedPulse = false,
  toolImpact = null,
  crimsonSurge = null,
  blockedAnchorCells = [],
  onStartDrag,
  onDragEnter,
  onEndDrag,
  onCellTap,
  onInspectAnchor,
}) {
  const {
    size,
    cells,
    pairs,
    lockedPaths,
    claimedByRival,
    bridges,
    claimedRelays,
    draft,
    activeTool,
    telegraph,
    rivalFrozenTurns,
    stunnedBreaches = {},
  } = puzzle;
  const cellSize = boardSize / Math.max(1, size);

  const gridRef = useRef(null);
  const boundsRef = useRef({ x: 0, y: 0, w: boardSize, h: boardSize });
  const touchOriginRef = useRef(null);
  const draggingRef = useRef(false);
  const lastDragCellRef = useRef(null);

  // Latest callbacks in refs so PanResponder never closes over stale handlers
  const callbacksRef = useRef({ onStartDrag, onDragEnter, onEndDrag, onCellTap, onInspectAnchor, size, cellSize, activeTool });
  callbacksRef.current = { onStartDrag, onDragEnter, onEndDrag, onCellTap, onInspectAnchor, size, cellSize, activeTool };

  const pulse = useRef(new Animated.Value(0)).current;
  const lockBurst = useRef(new Animated.Value(0)).current;
  const impactAnim = useRef(new Animated.Value(0)).current;
  const surgeAnim = useRef(new Animated.Value(0)).current;
  const surgeAnim2 = useRef(new Animated.Value(0)).current;
  const draftTipPop = useRef(new Animated.Value(1)).current;
  const draftLen = draft?.path?.length || 0;

  useEffect(() => {
    if (reducedMotion) {
      pulse.setValue(0.5);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 950, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 950, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reducedMotion]);

  // Crisp 350ms circuit-lock / rival-contained luminous gold burst
  useEffect(() => {
    if (!lockedPulsePairId && !containedPulse) {
      lockBurst.setValue(0);
      return undefined;
    }
    if (reducedMotion) {
      lockBurst.setValue(0.65);
      return undefined;
    }
    lockBurst.setValue(0);
    const anim = Animated.sequence([
      Animated.timing(lockBurst, { toValue: 1, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(lockBurst, { toValue: 0, duration: 190, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [containedPulse, lockBurst, lockedPulsePairId, reducedMotion]);

  // Tactile per-tool impact bursts: FREEZE 400ms, PURGE 380ms, CLEAR/BRIDGE 320ms (200ms reducedMotion)
  useEffect(() => {
    if (!toolImpact) {
      impactAnim.setValue(0);
      return undefined;
    }
    if (reducedMotion) {
      impactAnim.setValue(0.5);
      return undefined;
    }
    impactAnim.setValue(0);
    const tid = toolImpact.toolId || 'clear';
    const duration = tid === 'freeze' ? 400 : tid === 'purge' ? 380 : 320;
    const anim = Animated.timing(impactAnim, {
      toValue: 1,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [impactAnim, reducedMotion, toolImpact]);

  // Staggered 2-step Crimson Drift ink wave: step 1 peaks 0-180ms, step 2 peaks 180-360ms (instant under reducedMotion)
  useEffect(() => {
    if (!crimsonSurge) {
      surgeAnim.setValue(0);
      surgeAnim2.setValue(0);
      return undefined;
    }
    if (reducedMotion) {
      surgeAnim.setValue(0.5);
      surgeAnim2.setValue(0.5);
      return undefined;
    }
    surgeAnim.setValue(0);
    surgeAnim2.setValue(0);
    const anim1 = Animated.timing(surgeAnim, {
      toValue: 1,
      duration: 460,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    const anim2 = Animated.sequence([
      Animated.delay(180),
      Animated.timing(surgeAnim2, {
        toValue: 1,
        duration: 460,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim1.start();
    anim2.start();
    return () => {
      anim1.stop();
      anim2.stop();
    };
  }, [crimsonSurge, reducedMotion, surgeAnim, surgeAnim2]);

  // Brief crisp 160ms tile scale-pop when extending an active trace tip
  useEffect(() => {
    if (draftLen < 1 || reducedMotion) {
      draftTipPop.setValue(1);
      return undefined;
    }
    draftTipPop.setValue(0.84);
    const anim = Animated.sequence([
      Animated.timing(draftTipPop, { toValue: 1.15, duration: 75, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(draftTipPop, { toValue: 1, duration: 85, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [draftLen, draftTipPop, reducedMotion]);

  const measureBoard = useCallback(() => {
    const node = gridRef.current;
    if (!node) return;
    if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
      const rect = node.getBoundingClientRect();
      boundsRef.current = { x: rect.left, y: rect.top, w: rect.width || boardSize, h: rect.height || boardSize };
      return;
    }
    if (typeof node.measureInWindow === 'function') {
      node.measureInWindow((x, y, w, h) => {
        if (Number.isFinite(x) && Number.isFinite(y) && w > 0 && h > 0) {
          boundsRef.current = { x, y, w, h };
        }
      });
    }
  }, [boardSize]);

  const pointToCell = useCallback((pageX, pageY) => {
    const b = boundsRef.current;
    const relX = pageX - b.x;
    const relY = pageY - b.y;
    const sz = callbacksRef.current.size;
    const cw = (b.w || boardSize) / sz;
    const ch = (b.h || boardSize) / sz;
    const c = Math.floor(relX / cw);
    const r = Math.floor(relY / ch);
    if (r < 0 || r >= sz || c < 0 || c >= sz) return null;
    return { r, c };
  }, [boardSize]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_evt, gs) => {
      if (callbacksRef.current.activeTool) return false;
      return Math.hypot(gs.dx, gs.dy) > 8;
    },
    onPanResponderGrant: (evt, gs) => {
      measureBoard();
      draggingRef.current = true;
      const x = Platform.OS === 'web'
        ? (evt.nativeEvent.clientX ?? evt.nativeEvent.pageX ?? gs.x0)
        : (evt.nativeEvent.pageX ?? gs.x0);
      const y = Platform.OS === 'web'
        ? (evt.nativeEvent.clientY ?? evt.nativeEvent.pageY ?? gs.y0)
        : (evt.nativeEvent.pageY ?? gs.y0);
      const origin = touchOriginRef.current || pointToCell(x, y);
      if (origin) {
        lastDragCellRef.current = cellKey(origin.r, origin.c);
        callbacksRef.current.onStartDrag?.(origin.r, origin.c);
        // Also step into current move cell immediately if user already crossed a tile edge
        const curX = Platform.OS === 'web'
          ? (evt.nativeEvent.clientX ?? gs.moveX)
          : (evt.nativeEvent.pageX ?? gs.moveX);
        const curY = Platform.OS === 'web'
          ? (evt.nativeEvent.clientY ?? gs.moveY)
          : (evt.nativeEvent.pageY ?? gs.moveY);
        const curCell = pointToCell(curX, curY);
        if (curCell && cellKey(curCell.r, curCell.c) !== lastDragCellRef.current) {
          lastDragCellRef.current = cellKey(curCell.r, curCell.c);
          callbacksRef.current.onDragEnter?.(curCell.r, curCell.c);
        }
      }
    },
    onPanResponderMove: (evt, gs) => {
      if (!draggingRef.current) return;
      const x = Platform.OS === 'web'
        ? (evt.nativeEvent.clientX ?? evt.nativeEvent.pageX ?? gs.moveX)
        : (evt.nativeEvent.pageX ?? gs.moveX);
      const y = Platform.OS === 'web'
        ? (evt.nativeEvent.clientY ?? evt.nativeEvent.pageY ?? gs.moveY)
        : (evt.nativeEvent.pageY ?? gs.moveY);
      const cell = pointToCell(x, y);
      if (!cell) return;
      const ck = cellKey(cell.r, cell.c);
      if (ck === lastDragCellRef.current) return;
      lastDragCellRef.current = ck;
      callbacksRef.current.onDragEnter?.(cell.r, cell.c);
    },
    onPanResponderRelease: () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        lastDragCellRef.current = null;
        touchOriginRef.current = null;
        callbacksRef.current.onEndDrag?.();
      }
    },
    onPanResponderTerminate: () => {
      draggingRef.current = false;
      lastDragCellRef.current = null;
      touchOriginRef.current = null;
      callbacksRef.current.onEndDrag?.();
    },
  }), [measureBoard, pointToCell]);

  const pairById = useMemo(() => {
    const map = {};
    pairs.forEach((p) => { map[p.pairId] = p; });
    return map;
  }, [pairs]);

  const effectiveTelegraph = previewTelegraph?.active ? previewTelegraph : telegraph;
  const isPreviewPivoted = Boolean(previewTelegraph?.active && previewTelegraph?.pivoted);

  // Telegraph steps across EVERY active uncontained breach (live-pivoting while dragging!)
  const telegraphSteps = useMemo(() => {
    if (Array.isArray(effectiveTelegraph?.breachTelegraphs) && effectiveTelegraph.breachTelegraphs.length > 0) {
      const combined = [];
      effectiveTelegraph.breachTelegraphs.forEach((bt) => {
        if (!bt || bt.stunned || !Array.isArray(bt.steps)) return;
        bt.steps.forEach((s, idx) => {
          combined.push({
            ...s,
            order: s.order || idx + 1,
            breachKey: bt.breachKey || cellKey(bt.r, bt.c),
          });
        });
      });
      return combined;
    }
    if (Array.isArray(effectiveTelegraph?.allSteps) && effectiveTelegraph.allSteps.length > 0) {
      return effectiveTelegraph.allSteps.map((s, idx) => ({ ...s, order: s.order || idx + 1 }));
    }
    return (effectiveTelegraph?.steps || []).map((s, idx) => ({ ...s, order: s.order || idx + 1 }));
  }, [effectiveTelegraph]);

  const telegraphStepByKey = useMemo(() => {
    const map = {};
    telegraphSteps.forEach((s) => {
      const existing = map[s.key];
      if (!existing) {
        map[s.key] = s;
      } else if (
        (s.willClaimPairId && !existing.willClaimPairId)
        || (Boolean(s.willClaimPairId) === Boolean(existing.willClaimPairId) && s.order < existing.order)
      ) {
        map[s.key] = s;
      }
    });
    return map;
  }, [telegraphSteps]);

  const uniqueTelegraphSteps = useMemo(
    () => Object.values(telegraphStepByKey),
    [telegraphStepByKey],
  );

  const projectedThawSteps = useMemo(() => {
    const raw = effectiveTelegraph?.projectedThawSteps || telegraph?.projectedThawSteps || [];
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const byKey = {};
    raw.forEach((st) => {
      if (!st || !st.key || telegraphStepByKey[st.key]) return;
      const parts = String(st.key).split(',').map(Number);
      const r = Number.isFinite(st.to?.r) ? st.to.r : parts[0];
      const c = Number.isFinite(st.to?.c) ? st.to.c : parts[1];
      if (!Number.isFinite(r) || !Number.isFinite(c)) return;
      const order = Number(st.step || st.order || 1);
      const existing = byKey[st.key];
      if (!existing || order < existing.order) {
        byKey[st.key] = { ...st, r, c, order };
      }
    });
    return Object.values(byKey);
  }, [effectiveTelegraph?.projectedThawSteps, telegraph?.projectedThawSteps, telegraphStepByKey]);

  // Apply solid Red Square Outline STRICTLY to landmarks targeted on the next lock (step 1 or 2), NEVER distant 3+ step landmarks!
  const threatenedPairIds = useMemo(() => {
    const set = new Set();
    if (effectiveTelegraph?.willClaimPairId) set.add(effectiveTelegraph.willClaimPairId);
    telegraphSteps.forEach((s) => {
      if ((s.order === 1 || s.order === 2) && s.willClaimPairId) {
        set.add(s.willClaimPairId);
      }
    });
    return set;
  }, [effectiveTelegraph?.willClaimPairId, telegraphSteps]);

  const validDraftNeighbors = useMemo(() => {
    if (!draft || !Array.isArray(draft.path) || draft.path.length < 1 || activeTool) return [];
    const tip = draft.path[draft.path.length - 1];
    const activePair = pairById[draft.pairId];
    if (!tip || !activePair) return [];
    const inDraft = new Set(draft.path.map((pt) => cellKey(pt.r, pt.c)));
    const lockedOcc = new Set();
    Object.values(lockedPaths || {}).forEach((pts) => {
      (pts || []).forEach((pt) => lockedOcc.add(cellKey(pt.r, pt.c)));
    });
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const out = [];
    for (const [dr, dc] of dirs) {
      const nr = tip.r + dr;
      const nc = tip.c + dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      const nk = cellKey(nr, nc);
      if (inDraft.has(nk)) continue;
      const cellType = cells?.[nr]?.[nc];
      if (cellType === CELL.BLOCKED || cellType === CELL.BREACH || cellType === CELL.CRIMSON) continue;
      const anchor = getAnchorAt(puzzle, nr, nc);
      if (anchor && anchor.pair.pairId !== draft.pairId) continue;
      if (lockedOcc.has(nk) && !bridges?.[nk]) continue;
      out.push({ r: nr, c: nc, key: nk, color: activePair.color, isTarget: Boolean(anchor && anchor.pair.pairId === draft.pairId) });
    }
    return out;
  }, [activeTool, bridges, cells, draft, lockedPaths, pairById, puzzle, size]);

  const dangerLandmarkKeySet = useMemo(() => {
    const set = new Set();
    (effectiveTelegraph?.dangerLandmarkKeys || []).forEach((k) => set.add(k));
    return set;
  }, [effectiveTelegraph]);

  const stunnedBreachCells = useMemo(() => {
    const list = [];
    for (let r = 0; r < cells.length; r += 1) {
      const row = cells[r];
      for (let c = 0; c < row.length; c += 1) {
        if (row[c] === CELL.BREACH) {
          const k = cellKey(r, c);
          const turns = Number(stunnedBreaches?.[k] || 0);
          if (turns > 0) {
            list.push({ r, c, key: k, turns });
          }
        }
      }
    }
    return list;
  }, [cells, stunnedBreaches]);

  const relayCells = useMemo(() => {
    const list = [];
    for (let r = 0; r < cells.length; r += 1) {
      const row = cells[r];
      for (let c = 0; c < row.length; c += 1) {
        if (row[c] === CELL.RELAY) {
          list.push({ r, c, key: cellKey(r, c) });
        }
      }
    }
    return list;
  }, [cells]);

  const validTargets = useMemo(
    () => getValidToolTargets(puzzle, activeTool),
    [puzzle, activeTool],
  );
  const bridgeCandidates = useMemo(() => {
    if (activeTool !== 'bridge' || typeof gridApi.getBridgeCandidateClasses !== 'function') {
      return null;
    }
    const res = gridApi.getBridgeCandidateClasses(puzzle);
    if (!res || (!Array.isArray(res.crossingTargets) && !Array.isArray(res.openTargets))) {
      return null;
    }
    return {
      crossingSet: new Set(res.crossingTargets || []),
      openSet: new Set(res.openTargets || []),
    };
  }, [puzzle, activeTool]);
  const toolColor = activeTool ? (TOOL_META[activeTool]?.color || COLORS.amberLight) : null;

  const draftCellSet = useMemo(() => {
    const s = new Set();
    (draft?.path || []).forEach((pt) => s.add(cellKey(pt.r, pt.c)));
    return s;
  }, [draft]);

  const threatPulseOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.42, 0.96] });
  const targetPulseOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.48, 1] });
  const lockPulseScale = lockBurst.interpolate({ inputRange: [0, 0.45, 1], outputRange: [1, 1.09, 1] });
  const lockRingScale = lockBurst.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.48] });
  const lockRingOpacity = lockBurst.interpolate({ inputRange: [0, 1], outputRange: [0, 0.95] });
  const impactRingScale = impactAnim.interpolate({ inputRange: [0, 1], outputRange: [0.42, 1.85] });
  const impactRingOpacity = impactAnim.interpolate({ inputRange: [0, 0.2, 0.72, 1], outputRange: [0.96, 0.9, 0.45, 0] });
  const impactSecondaryScale = impactAnim.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0.3, 1.15, 1.48] });
  const impactSecondaryOpacity = impactAnim.interpolate({ inputRange: [0, 0.15, 0.65, 1], outputRange: [0.95, 0.85, 0.4, 0] });
  const surgeRingScale = surgeAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.72] });
  const surgeRingOpacity = surgeAnim.interpolate({ inputRange: [0, 0.2, 0.75, 1], outputRange: [0.95, 0.88, 0.42, 0] });
  const surgeRingScale2 = surgeAnim2.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.76] });
  const surgeRingOpacity2 = surgeAnim2.interpolate({ inputRange: [0, 0.01, 0.22, 0.78, 1], outputRange: [0, 0.96, 0.9, 0.44, 0] });
  const [boardLayoutReady, setBoardLayoutReady] = useState(false);

  const handleLayout = useCallback(() => {
    setBoardLayoutReady(true);
    setTimeout(measureBoard, 40);
  }, [measureBoard]);

  const medallionSize = Math.max(26, Math.round(cellSize * 0.68) - (size >= 7 ? 2 : 0));
  const iconSize = Math.max(14, Math.round(medallionSize * 0.48));
  const strokeOuter = Math.max(10, cellSize * 0.36);
  const strokeMain = Math.max(4.5, cellSize * 0.155);
  const strokeCore = Math.max(1.5, cellSize * 0.045);

  return (
    <View style={styles.frameWrap}>
      {/* Blueprint column coordinate ticks aligned over board columns */}
      <View style={styles.colHeaderWrap}>
        <View style={{ width: ROW_RAIL_W }} />
        <View style={[styles.colHeaderRow, { width: boardSize }]}>
          {Array.from({ length: size }).map((_, c) => (
            <Text key={c} style={[styles.coordTick, { width: cellSize }]}>
              {COL_LABELS[c] || c + 1}
            </Text>
          ))}
        </View>
        <View style={{ width: ROW_RAIL_W }} />
      </View>

      <View style={styles.boardWithRail}>
        {/* Left-rail blueprint row numbers (1..size) */}
        <View style={[styles.rowRailCol, { width: ROW_RAIL_W, height: boardSize }]}>
          {Array.from({ length: size }).map((_, r) => (
            <View key={r} style={[styles.rowTickWrap, { height: cellSize }]}>
              <Text style={styles.rowCoordTick}>{r + 1}</Text>
            </View>
          ))}
        </View>

        <View
          ref={gridRef}
          onLayout={handleLayout}
          style={[
            styles.boardOuter,
            celebrateMastery && styles.boardOuterMastery,
            { width: boardSize, height: boardSize },
          ]}
          {...panResponder.panHandlers}
        >
          {/* Layer 0: Marden Noir Cartography Compass-Rose & Survey Blueprint Watermark */}
          <View
            testID="board-cartography-underlay"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Svg width={boardSize} height={boardSize} viewBox={`0 0 ${boardSize} ${boardSize}`}>
              <Circle
                cx={boardSize / 2}
                cy={boardSize / 2}
                r={boardSize * 0.42}
                fill="none"
                stroke="#D4A857"
                strokeOpacity={0.16}
                strokeWidth={1.1}
                strokeDasharray="4,5"
              />
              <Circle
                cx={boardSize / 2}
                cy={boardSize / 2}
                r={boardSize * 0.25}
                fill="none"
                stroke="#A78BFA"
                strokeOpacity={0.15}
                strokeWidth={1}
              />
              <Circle
                cx={boardSize / 2}
                cy={boardSize / 2}
                r={boardSize * 0.11}
                fill="none"
                stroke="#D4A857"
                strokeOpacity={0.14}
                strokeWidth={0.9}
              />
              <Line
                x1={0}
                y1={boardSize / 2}
                x2={boardSize}
                y2={boardSize / 2}
                stroke="#D4A857"
                strokeOpacity={0.13}
                strokeWidth={0.9}
              />
              <Line
                x1={boardSize / 2}
                y1={0}
                x2={boardSize / 2}
                y2={boardSize}
                stroke="#D4A857"
                strokeOpacity={0.13}
                strokeWidth={0.9}
              />
              <Line
                x1={boardSize * 0.1}
                y1={boardSize * 0.1}
                x2={boardSize * 0.9}
                y2={boardSize * 0.9}
                stroke="#67E8F9"
                strokeOpacity={0.12}
                strokeWidth={0.85}
                strokeDasharray="3,6"
              />
              <Line
                x1={boardSize * 0.9}
                y1={boardSize * 0.1}
                x2={boardSize * 0.1}
                y2={boardSize * 0.9}
                stroke="#67E8F9"
                strokeOpacity={0.12}
                strokeWidth={0.85}
                strokeDasharray="3,6"
              />
              {/* Crisp cardinal compass ticks at N / S / E / W */}
              <Line x1={boardSize / 2} y1={4} x2={boardSize / 2} y2={15} stroke="#F1C572" strokeOpacity={0.28} strokeWidth={1.3} />
              <Line x1={boardSize / 2} y1={boardSize - 15} x2={boardSize / 2} y2={boardSize - 4} stroke="#F1C572" strokeOpacity={0.28} strokeWidth={1.3} />
              <Line x1={4} y1={boardSize / 2} x2={15} y2={boardSize / 2} stroke="#F1C572" strokeOpacity={0.28} strokeWidth={1.3} />
              <Line x1={boardSize - 15} y1={boardSize / 2} x2={boardSize - 4} y2={boardSize / 2} stroke="#F1C572" strokeOpacity={0.28} strokeWidth={1.3} />
            </Svg>
          </View>

          {/* Layer 1: Architectural Street Tiles + Interactive Cells */}
          <View style={styles.cellsLayer}>
            {cells.map((row, r) => (
              <View key={r} style={styles.gridRow}>
                {row.map((cellType, c) => {
                  const k = cellKey(r, c);
                  const anchorInfo = getAnchorAt(puzzle, r, c);
                  const isBridged = Boolean(bridges[k]);
                  const isRelay = cellType === CELL.RELAY;
                  const relayClaimed = Boolean(claimedRelays[k]);
                  const isBlocked = cellType === CELL.BLOCKED;
                  const isBreach = cellType === CELL.BREACH;
                  const isCrimson = cellType === CELL.CRIMSON;
                  const stunTurns = isBreach ? Number(stunnedBreaches?.[k] || 0) : 0;
                  const isStunned = stunTurns > 0;
                  const teleStep = telegraphStepByKey[k] || null;
                  const isToolTarget = validTargets.has(k);
                  const isInDraft = draftCellSet.has(k);

                  const pair = anchorInfo?.pair || null;
                  const pairLocked = pair ? Boolean(lockedPaths[pair.pairId]) : false;
                  const pairClaimed = pair ? Boolean(claimedByRival[pair.pairId]) : false;
                  const pairDrafting = pair && draft?.pairId === pair.pairId;
                  const pairThreatened = pair && !pairLocked && !pairClaimed && threatenedPairIds.has(pair.pairId);

                  const a11yBase = anchorInfo
                    ? `Landmark ${pair.glyph}: ${anchorInfo.end === 'a' ? pair.aLabel : pair.bLabel}${pairLocked ? ', connected' : pairClaimed ? ', claimed by rival' : ''}`
                    : isBlocked
                      ? `Barricaded alley row ${r + 1} col ${c + 1}`
                      : isBreach
                        ? `Crimson breach row ${r + 1} col ${c + 1}${isStunned ? `, stunned ${stunTurns} ${stunTurns === 1 ? 'lock' : 'locks'}` : ''}`
                        : isCrimson
                          ? `Crimson ink row ${r + 1} col ${c + 1}`
                          : isRelay
                            ? `Signal relay row ${r + 1} col ${c + 1}`
                            : `Street row ${r + 1} col ${c + 1}`;
                  const a11yLabel = teleStep ? `${a11yBase}, crimson step ${teleStep.order}` : a11yBase;

                  return (
                    <Pressable
                      key={k}
                      testID={`grid-cell-${r}-${c}`}
                      accessibilityRole="button"
                      accessibilityLabel={a11yLabel}
                      onPressIn={() => {
                        draggingRef.current = false;
                        measureBoard();
                        touchOriginRef.current = { r, c };
                        if (anchorInfo && !activeTool) {
                          onInspectAnchor?.(anchorInfo);
                        }
                      }}
                      onPress={() => {
                        if (draggingRef.current) return;
                        onCellTap?.(r, c);
                      }}
                      style={[
                        styles.cell,
                        { width: cellSize, height: cellSize },
                        isBlocked && styles.cellBlocked,
                        isCrimson && styles.cellCrimson,
                        isBreach && styles.cellBreach,
                        isInDraft && { backgroundColor: 'rgba(255,255,255,0.06)' },
                      ]}
                    >
                      {/* Subtle street intersection pip on empty streets */}
                      {cellType === CELL.OPEN && !anchorInfo && !isBridged && !teleStep ? (
                        <View style={styles.streetPip} pointerEvents="none" />
                      ) : null}

                      {/* Barricaded/Flooded alley graphic with blueprint cross-hatch grain */}
                      {isBlocked ? (
                        <View style={styles.blockedInner} pointerEvents="none">
                          <Svg width={cellSize - 6} height={cellSize - 6} viewBox="0 0 36 36" style={StyleSheet.absoluteFill}>
                            <Line x1="4" y1="32" x2="32" y2="4" stroke="rgba(148,163,184,0.24)" strokeWidth="2" />
                            <Line x1="4" y1="18" x2="18" y2="4" stroke="rgba(148,163,184,0.2)" strokeWidth="2" />
                            <Line x1="18" y1="32" x2="32" y2="18" stroke="rgba(148,163,184,0.2)" strokeWidth="2" />
                            <Line x1="4" y1="4" x2="32" y2="32" stroke="rgba(148,163,184,0.12)" strokeWidth="1.2" />
                            <Line x1="18" y1="4" x2="32" y2="18" stroke="rgba(148,163,184,0.1)" strokeWidth="1.2" />
                            <Line x1="4" y1="18" x2="18" y2="32" stroke="rgba(148,163,184,0.1)" strokeWidth="1.2" />
                          </Svg>
                          <MaterialCommunityIcons name="wall" size={Math.max(13, Math.round(cellSize * 0.28))} color="rgba(148,163,184,0.52)" />
                        </View>
                      ) : null}

                      {/* Signal Relay subtle floor ring (crisp corner badge sits in Layer 3 above lines) */}
                      {isRelay ? (
                        <View
                          pointerEvents="none"
                          style={[
                            styles.relayFloorRing,
                            relayClaimed && styles.relayFloorRingClaimed,
                          ]}
                        />
                      ) : null}

                      {/* Overpass Bridge rails */}
                      {isBridged ? (
                        <View style={styles.bridgeBadge} pointerEvents="none">
                          <View style={styles.bridgeRailTop} />
                          <View style={styles.bridgeRailBottom} />
                          <MaterialCommunityIcons name="bridge" size={12} color={COLORS.amberLight} style={styles.bridgeMiniIcon} />
                        </View>
                      ) : null}

                      {/* Crimson Breach fissure (supports global FREEZE and per-breach PURGE stun) */}
                      {isBreach ? (
                        <View style={styles.breachCore} pointerEvents="none">
                          <Animated.View
                            style={[
                              styles.breachHalo,
                              rivalFrozenTurns > 0
                                ? styles.breachHaloFrozen
                                : isStunned
                                  ? styles.breachHaloStunned
                                  : null,
                              { opacity: threatPulseOpacity },
                            ]}
                          />
                          <MaterialCommunityIcons
                            name={rivalFrozenTurns > 0 ? 'snowflake' : isStunned ? 'flash-off' : 'flare'}
                            size={Math.max(16, Math.round(cellSize * 0.36))}
                            color={rivalFrozenTurns > 0 ? COLORS.underCyan : isStunned ? '#C4B5FD' : '#FF5A79'}
                          />
                        </View>
                      ) : null}

                      {/* Crimson Drift stain with subtle diagonal blueprint ink grain */}
                      {isCrimson && !anchorInfo ? (
                        <View style={StyleSheet.absoluteFill} pointerEvents="none">
                          <Svg width={cellSize} height={cellSize} viewBox="0 0 36 36" style={StyleSheet.absoluteFill}>
                            <Line x1="3" y1="33" x2="33" y2="3" stroke="rgba(255,90,121,0.22)" strokeWidth="1.4" />
                            <Line x1="3" y1="19" x2="19" y2="3" stroke="rgba(255,90,121,0.16)" strokeWidth="1.4" />
                            <Line x1="17" y1="33" x2="33" y2="17" stroke="rgba(255,90,121,0.16)" strokeWidth="1.4" />
                          </Svg>
                          <View style={styles.crimsonDotWrap}>
                            <View style={styles.crimsonDot} />
                          </View>
                        </View>
                      ) : null}

                      {/* Into-the-Breach Telegraphed Threat Arrow (live-pivots with amber-crimson outline while dragging) */}
                      {teleStep && !isBreach ? (
                        <Animated.View
                          pointerEvents="none"
                          style={[
                            styles.telegraphOverlay,
                            isPreviewPivoted && styles.telegraphPivoted,
                            teleStep.willClaimPairId && styles.telegraphDanger,
                            { opacity: threatPulseOpacity },
                          ]}
                        >
                          <MaterialCommunityIcons
                            name={DIR_ICON[teleStep.dir] || 'chevron-right'}
                            size={Math.max(15, Math.round(cellSize * 0.34))}
                            color={teleStep.willClaimPairId ? '#FFE4E8' : isPreviewPivoted ? '#FBBF24' : '#FF5A79'}
                          />
                        </Animated.View>
                      ) : null}

                      {/* Active Clue Tool valid target ring (smart decluttered BRIDGE crossing vs open ticks!) */}
                      {isToolTarget ? (
                        activeTool === 'bridge' && bridgeCandidates ? (
                          bridgeCandidates.crossingSet.has(k) ? (
                            <Animated.View
                              testID={`bridge-crossing-target-${r}-${c}`}
                              pointerEvents="none"
                              style={[
                                styles.bridgeCrossingTargetRing,
                                { opacity: targetPulseOpacity },
                              ]}
                            >
                              <MaterialCommunityIcons name="bridge" size={11} color="#F1C572" />
                            </Animated.View>
                          ) : bridgeCandidates.openSet.has(k) ? (
                            <View
                              testID={`bridge-open-tick-${r}-${c}`}
                              pointerEvents="none"
                              style={styles.bridgeOpenTick}
                            />
                          ) : null
                        ) : (
                          <Animated.View
                            pointerEvents="none"
                            style={[
                              styles.toolTargetRing,
                              { borderColor: toolColor, opacity: targetPulseOpacity },
                            ]}
                          />
                        )
                      ) : null}

                      {/* Secondary crimson-amber danger halo on unlinked landmarks within 2 steps of crimson ink or secondary breach */}
                      {pair && !pairLocked && !pairClaimed && dangerLandmarkKeySet.has(k) && !pairThreatened ? (
                        <Animated.View
                          testID={`danger-halo-${r}-${c}`}
                          pointerEvents="none"
                          style={[styles.secondaryDangerRing, { opacity: threatPulseOpacity }]}
                        />
                      ) : null}

                      {/* Anchor placeholder z-index metadata stored; rendered above SVG lines below */}
                      {pairThreatened ? (
                        <Animated.View
                          pointerEvents="none"
                          style={[styles.threatRing, { opacity: threatPulseOpacity }]}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Layer 2: Glowing Neon-Chalk SVG Lines (locked routes + live draft) */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Svg
              width={boardSize}
              height={boardSize}
              viewBox={`0 0 ${boardSize} ${boardSize}`}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            >
              {/* Blueprint hairline grid sheen */}
              {Array.from({ length: size - 1 }).map((_, idx) => {
                const pos = (idx + 1) * cellSize;
                return (
                  <React.Fragment key={`grid-${idx}`}>
                    <Line x1={pos} y1={0} x2={pos} y2={boardSize} stroke="rgba(167,139,250,0.09)" strokeWidth="1" />
                    <Line x1={0} y1={pos} x2={boardSize} y2={pos} stroke="rgba(167,139,250,0.09)" strokeWidth="1" />
                  </React.Fragment>
                );
              })}

              {/* Telegraphed crimson threat connector vector */}
              {telegraphSteps.map((st, idx) => (
                <Line
                  key={`tg-${idx}`}
                  x1={(st.from.c + 0.5) * cellSize}
                  y1={(st.from.r + 0.5) * cellSize}
                  x2={(st.to.c + 0.5) * cellSize}
                  y2={(st.to.r + 0.5) * cellSize}
                  stroke={isPreviewPivoted && !st.willClaimPairId ? '#F59E0B' : '#FF4D6D'}
                  strokeWidth={isPreviewPivoted ? '2.4' : '2'}
                  strokeDasharray="4 4"
                  opacity={isPreviewPivoted ? 0.88 : 0.72}
                />
              ))}

              {/* Locked glowing lines (with vivid gold outer energy pulse on newly locked circuit) */}
              {Object.entries(lockedPaths).map(([pairId, pts]) => {
                const pair = pairById[pairId];
                if (!pair || !Array.isArray(pts) || pts.length < 2) return null;
                const d = buildSvgPath(pts, cellSize);
                const justLocked = lockedPulsePairId === pairId;
                return (
                  <React.Fragment key={`lock-${pairId}`}>
                    {justLocked ? (
                      <Path d={d} fill="none" stroke="#F1C572" strokeWidth={strokeOuter * 1.35} strokeLinecap="round" strokeLinejoin="round" opacity={0.48} />
                    ) : null}
                    <Path d={d} fill="none" stroke={pair.color} strokeWidth={strokeOuter} strokeLinecap="round" strokeLinejoin="round" opacity={justLocked ? 0.42 : 0.22} />
                    <Path d={d} fill="none" stroke={pair.color} strokeWidth={strokeMain} strokeLinecap="round" strokeLinejoin="round" opacity={0.96} />
                    <Path d={d} fill="none" stroke={justLocked ? '#FDE68A' : '#FFFBF5'} strokeWidth={justLocked ? strokeCore * 1.5 : strokeCore} strokeLinecap="round" strokeLinejoin="round" opacity={justLocked ? 0.95 : 0.72} />
                  </React.Fragment>
                );
              })}

              {/* Active draft preview line */}
              {draft && Array.isArray(draft.path) && draft.path.length >= 2 ? (() => {
                const pair = pairById[draft.pairId];
                if (!pair) return null;
                const d = buildSvgPath(draft.path, cellSize);
                const tip = draft.path[draft.path.length - 1];
                return (
                  <React.Fragment>
                    <Path d={d} fill="none" stroke={pair.color} strokeWidth={strokeOuter * 0.9} strokeLinecap="round" strokeLinejoin="round" opacity={0.28} />
                    <Path d={d} fill="none" stroke={pair.color} strokeWidth={strokeMain} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="8 5" opacity={0.95} />
                    <Circle
                      cx={(tip.c + 0.5) * cellSize}
                      cy={(tip.r + 0.5) * cellSize}
                      r={Math.max(6, cellSize * 0.16)}
                      fill="#FFFBF5"
                      stroke={pair.color}
                      strokeWidth="3"
                    />
                  </React.Fragment>
                );
              })() : null}

              {/* Subtle bridge arch indicators inset cleanly inside cell padding */}
              {Object.keys(bridges).map((bk) => {
                const [br, bc] = bk.split(',').map(Number);
                const inset = 8;
                const x = bc * cellSize + inset;
                const y = br * cellSize + inset;
                const box = Math.max(12, cellSize - inset * 2);
                return (
                  <Rect
                    key={`br-${bk}`}
                    x={x}
                    y={y}
                    width={box}
                    height={box}
                    rx={6}
                    fill="none"
                    stroke="#F1C572"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                    opacity={0.78}
                  />
                );
              })}
            </Svg>
          </View>

          {/* Layer 3: Crisp Landmark Medallions & Corner Badges sitting cleanly above lines */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {pairs.map((pair) => {
              const locked = Boolean(lockedPaths[pair.pairId]);
              const claimed = Boolean(claimedByRival[pair.pairId]);
              const drafting = draft?.pairId === pair.pairId;
              const justLocked = lockedPulsePairId === pair.pairId;
              const unifiedIcon = pair.pairIcon || pair.aIcon || pair.bIcon || 'compass-outline';
              return [
                { end: 'a', pos: pair.a },
                { end: 'b', pos: pair.b },
              ].map(({ end, pos }) => {
                const cx = (pos.c + 0.5) * cellSize;
                const cy = (pos.r + 0.5) * cellSize;
                const rescueTarget = claimed && validTargets.has(cellKey(pos.r, pos.c));
                return (
                  <React.Fragment key={`${pair.pairId}-${end}`}>
                    {justLocked ? (
                      <>
                        <Animated.View
                          testID={`lock-pulse-${pair.pairId}-${end}`}
                          style={[
                            styles.lockBurstRing,
                            {
                              width: medallionSize + 14,
                              height: medallionSize + 14,
                              borderRadius: (medallionSize + 14) / 2,
                              left: cx - (medallionSize + 14) / 2,
                              top: cy - (medallionSize + 14) / 2,
                              borderColor: '#FFF7E0',
                              backgroundColor: `${pair.color}44`,
                              opacity: lockRingOpacity,
                              transform: [{ scale: lockRingScale }],
                            },
                          ]}
                        />
                        <Animated.View
                          style={[
                            styles.lockBurstRing,
                            {
                              width: medallionSize + 4,
                              height: medallionSize + 4,
                              borderRadius: (medallionSize + 4) / 2,
                              left: cx - (medallionSize + 4) / 2,
                              top: cy - (medallionSize + 4) / 2,
                              borderWidth: 2.4,
                              borderColor: '#FFFFFF',
                              backgroundColor: 'rgba(255, 255, 255, 0.45)',
                              opacity: lockRingOpacity,
                            },
                          ]}
                        />
                      </>
                    ) : null}
                    <Animated.View
                      style={[
                        styles.medallion,
                        {
                          width: medallionSize,
                          height: medallionSize,
                          borderRadius: medallionSize / 2,
                          left: cx - medallionSize / 2,
                          top: cy - medallionSize / 2,
                          borderColor: justLocked
                            ? '#F1C572'
                            : rescueTarget
                              ? '#C4B5FD'
                              : claimed
                                ? '#FF4D6D'
                                : drafting
                                  ? '#FFFFFF'
                                  : pair.color,
                          backgroundColor: rescueTarget
                            ? '#2E1848'
                            : claimed
                              ? '#2A0D16'
                              : locked
                                ? pair.color
                                : '#131524',
                          shadowColor: justLocked ? '#F1C572' : rescueTarget ? '#A78BFA' : claimed ? '#FF4D6D' : pair.color,
                          shadowOpacity: justLocked || rescueTarget || locked || drafting ? 0.85 : 0.42,
                          transform: [{ scale: justLocked ? lockPulseScale : drafting || rescueTarget ? 1.09 : 1 }],
                        },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={claimed ? (rescueTarget ? 'fire' : 'close-thick') : unifiedIcon}
                        size={iconSize}
                        color={rescueTarget ? '#E9DDFF' : claimed ? '#FF6B85' : locked ? '#0F0D14' : pair.color}
                      />
                      {/* Corner pair glyph badge (always legible & colorblind friendly) */}
                      <View
                        style={[
                          styles.glyphTag,
                          {
                            backgroundColor: rescueTarget ? '#A78BFA' : claimed ? '#FF4D6D' : pair.color,
                            borderColor: '#0A0B14',
                          },
                        ]}
                      >
                        <Text style={styles.glyphTagText}>
                          {locked ? '✓' : colorBlindMode ? `${pair.glyph}${end === 'a' ? '1' : '2'}` : pair.glyph}
                        </Text>
                      </View>
                    </Animated.View>
                  </React.Fragment>
                );
              });
            })}

            {/* Layer 3 Bridge overpass corner tags (top-left on Bridge+Relay tiles so icons never stack; top-right otherwise) */}
            {Object.keys(bridges).map((bk) => {
              const [br, bc] = bk.split(',').map(Number);
              const alsoRelay = cells?.[br]?.[bc] === CELL.RELAY;
              const tagW = alsoRelay ? 14 : 17;
              const x = alsoRelay ? bc * cellSize + 2 : bc * cellSize + cellSize - tagW - 2;
              const y = br * cellSize + 2;
              return (
                <View
                  key={`br-tag-${bk}`}
                  testID={`bridge-badge-${br}-${bc}`}
                  style={[
                    styles.bridgeCornerTag,
                    alsoRelay && styles.compactCornerTag,
                    { left: x, top: y },
                  ]}
                >
                  <MaterialCommunityIcons name="bridge" size={alsoRelay ? 9 : 11} color="#120E18" />
                </View>
              );
            })}

            {/* Layer 3 Signal Relay corner badges (bottom-right on Bridge+Relay tiles; bottom-left otherwise) */}
            {relayCells.map((rc) => {
              const relayClaimed = Boolean(claimedRelays[rc.key]);
              const alsoBridged = Boolean(bridges[rc.key]);
              const tagW = alsoBridged ? 14 : 17;
              const x = alsoBridged ? rc.c * cellSize + cellSize - tagW - 2 : rc.c * cellSize + 2;
              const y = rc.r * cellSize + cellSize - tagW - 2;
              return (
                <View
                  key={`rl-tag-${rc.key}`}
                  testID={`relay-badge-${rc.r}-${rc.c}`}
                  style={[
                    styles.relayCornerTag,
                    relayClaimed && styles.relayCornerTagClaimed,
                    alsoBridged && styles.compactCornerTag,
                    { left: x, top: y },
                  ]}
                >
                  <MaterialCommunityIcons name="lightning-bolt" size={alsoBridged ? 9 : 11} color="#0A0B14" />
                </View>
              );
            })}

            {/* Layer 3 Individually Stunned Breach Badges (violet 2 / 1 counter) */}
            {stunnedBreachCells.map((sb) => {
              const x = sb.c * cellSize + cellSize - 19;
              const y = sb.r * cellSize + 3;
              return (
                <View
                  key={`stun-tag-${sb.key}`}
                  testID={`breach-stun-${sb.r}-${sb.c}`}
                  style={[styles.stunCornerTag, { left: x, top: y }]}
                >
                  <Text style={styles.stunCornerText}>{sb.turns}</Text>
                </View>
              );
            })}

            {/* Layer 3 Numbered 1 / 2 Crimson Telegraph Step Badges (14x14 pill pinned top:1, left:1 with dark halo) */}
            {uniqueTelegraphSteps.map((st) => {
              const x = st.to.c * cellSize + 1;
              const y = st.to.r * cellSize + 1;
              return (
                <View
                  key={`tg-num-${st.key}-${st.order}`}
                  testID={`telegraph-step-${st.order}`}
                  style={[
                    styles.telegraphStepTag,
                    isPreviewPivoted && styles.telegraphStepTagPivoted,
                    st.willClaimPairId && styles.telegraphStepTagDanger,
                    { left: x, top: y },
                  ]}
                >
                  <Text style={styles.telegraphStepText}>{st.order}</Text>
                </View>
              );
            })}

            {/* Layer 3 Translucent Projected Thaw Arrows while Frozen / Stunned (pinned cleanly top:1, left:1) */}
            {projectedThawSteps.map((st) => {
              const x = st.c * cellSize + 1;
              const y = st.r * cellSize + 1;
              return (
                <View
                  key={`thaw-${st.key}-${st.order}`}
                  testID={`projected-thaw-step-${st.r}-${st.c}`}
                  style={[
                    styles.projectedThawCell,
                    {
                      left: x,
                      top: y,
                      width: cellSize - 2,
                      height: cellSize - 2,
                    },
                  ]}
                >
                  <View style={styles.projectedThawBadge}>
                    <Text style={styles.projectedThawText}>{st.order}</Text>
                  </View>
                </View>
              );
            })}

            {/* Tap-to-Trace Anticipation: Glowing Anchor Halo + Valid Neighbor Step Dots + Tip Scale-Pop */}
            {draft && Array.isArray(draft.path) && draft.path.length >= 1 ? (() => {
              const startPt = draft.path[0];
              const tip = draft.path[draft.path.length - 1];
              const tipPair = pairById[draft.pairId];
              if (!tip || !tipPair) return null;
              const haloSize = Math.round(medallionSize + 10);
              const popSize = Math.max(18, Math.round(cellSize * 0.42));
              const startCx = (startPt.c + 0.5) * cellSize;
              const startCy = (startPt.r + 0.5) * cellSize;
              const cx = (tip.c + 0.5) * cellSize;
              const cy = (tip.r + 0.5) * cellSize;
              return (
                <>
                  <Animated.View
                    testID="draft-anchor-halo"
                    style={[
                      styles.draftAnchorHalo,
                      {
                        width: haloSize,
                        height: haloSize,
                        borderRadius: haloSize / 2,
                        left: startCx - haloSize / 2,
                        top: startCy - haloSize / 2,
                        borderColor: tipPair.color,
                        backgroundColor: `${tipPair.color}24`,
                        opacity: targetPulseOpacity,
                      },
                    ]}
                  />
                  {validDraftNeighbors.map((nb) => {
                    const dotSize = nb.isTarget ? Math.max(16, Math.round(cellSize * 0.36)) : Math.max(11, Math.round(cellSize * 0.24));
                    const nx = (nb.c + 0.5) * cellSize;
                    const ny = (nb.r + 0.5) * cellSize;
                    return (
                      <Animated.View
                        key={`nb-${nb.key}`}
                        testID={`valid-neighbor-dot-${nb.r}-${nb.c}`}
                        style={[
                          styles.validNeighborDot,
                          {
                            width: dotSize,
                            height: dotSize,
                            borderRadius: dotSize / 2,
                            left: nx - dotSize / 2,
                            top: ny - dotSize / 2,
                            borderColor: nb.color,
                            backgroundColor: nb.isTarget ? `${nb.color}55` : `${nb.color}38`,
                            opacity: targetPulseOpacity,
                          },
                        ]}
                      />
                    );
                  })}
                  <Animated.View
                    testID="draft-tip-pop"
                    style={[
                      styles.draftTipPopRing,
                      {
                        width: popSize,
                        height: popSize,
                        borderRadius: popSize / 2,
                        left: cx - popSize / 2,
                        top: cy - popSize / 2,
                        borderColor: tipPair.color,
                        transform: [{ scale: draftTipPop }],
                      },
                    ]}
                  />
                </>
              );
            })() : null}

            {/* Deadlock Trapped-Anchor Pulsing Warning Halos (exact endpoints with 0 paths to partner!) */}
            {Array.isArray(blockedAnchorCells) && blockedAnchorCells.length > 0 ? blockedAnchorCells.map((ba) => {
              if (!ba || ba.r == null || ba.c == null) return null;
              const haloSz = Math.round(cellSize * 0.94);
              const bx = (ba.c + 0.5) * cellSize;
              const by = (ba.r + 0.5) * cellSize;
              return (
                <Animated.View
                  key={`deadlock-anchor-${ba.r}-${ba.c}`}
                  testID={`deadlock-anchor-halo-${ba.r}-${ba.c}`}
                  style={[
                    styles.toolImpactRing,
                    {
                      width: haloSz,
                      height: haloSz,
                      borderRadius: 10,
                      left: bx - haloSz / 2,
                      top: by - haloSz / 2,
                      borderWidth: 2.5,
                      borderStyle: 'dashed',
                      borderColor: '#F59E0B',
                      backgroundColor: 'rgba(255, 77, 109, 0.24)',
                      opacity: threatPulseOpacity,
                    },
                  ]}
                />
              );
            }) : null}

            {/* Sequential 2-Step Crimson Drift Ink Surge FX (step 1 at 0ms, step 2 staggered +220ms with bold crimson impact frame!) */}
            {crimsonSurge && Array.isArray(crimsonSurge.cells) ? crimsonSurge.cells.map((pt, idx) => {
              const isStepTwo = Number(pt.step || (idx === 0 ? 1 : 2)) >= 2;
              const ringSize = Math.round(cellSize * 0.96);
              const frameSize = Math.round(cellSize * 0.86);
              const cx = (pt.c + 0.5) * cellSize;
              const cy = (pt.r + 0.5) * cellSize;
              return (
                <React.Fragment key={`surge-${crimsonSurge.key || 0}-${pt.r}-${pt.c}-${idx}`}>
                  <Animated.View
                    testID={idx === 0 ? 'crimson-surge-fx' : `crimson-surge-fx-${idx}`}
                    style={[
                      styles.toolImpactRing,
                      {
                        width: ringSize,
                        height: ringSize,
                        borderRadius: ringSize / 2,
                        left: cx - ringSize / 2,
                        top: cy - ringSize / 2,
                        borderWidth: 2.6,
                        borderColor: isStepTwo ? '#FF2E5B' : '#FF4D6D',
                        backgroundColor: isStepTwo ? 'rgba(255, 46, 91, 0.42)' : 'rgba(255, 77, 109, 0.36)',
                        opacity: isStepTwo ? surgeRingOpacity2 : surgeRingOpacity,
                        transform: [{ scale: isStepTwo ? surgeRingScale2 : surgeRingScale }],
                      },
                    ]}
                  />
                  <Animated.View
                    style={[
                      styles.toolImpactRing,
                      {
                        width: frameSize,
                        height: frameSize,
                        borderRadius: 8,
                        left: cx - frameSize / 2,
                        top: cy - frameSize / 2,
                        borderWidth: 2,
                        borderColor: '#FFF0F3',
                        backgroundColor: 'rgba(255, 46, 91, 0.22)',
                        opacity: isStepTwo ? surgeRingOpacity2 : surgeRingOpacity,
                      },
                    ]}
                  />
                  {/* Directional crimson slash glow cutting across surged tile */}
                  <Animated.View
                    style={[
                      styles.surgeSlashGlow,
                      {
                        width: Math.round(cellSize * 0.84),
                        left: cx - Math.round(cellSize * 0.42),
                        top: cy - 2,
                        opacity: isStepTwo ? surgeRingOpacity2 : surgeRingOpacity,
                        transform: [
                          { rotate: isStepTwo ? '-38deg' : '38deg' },
                          { scaleX: isStepTwo ? surgeRingScale2 : surgeRingScale },
                        ],
                      },
                    ]}
                  />
                </React.Fragment>
              );
            }) : null}

            {/* Frost-cyan full-board border shimmer during 400ms FREEZE impact */}
            {toolImpact && toolImpact.toolId === 'freeze' ? (
              <Animated.View
                testID="freeze-board-shimmer"
                style={[styles.freezeBoardShimmer, { opacity: impactRingOpacity }]}
              />
            ) : null}

            {/* Distinct per-tool impact bursts: FREEZE frost wave (400ms), PURGE violet-to-emerald + RESCUED pulse (380ms), CLEAR amber shatter shards (320ms), BRIDGE brass glint (320ms) */}
            {toolImpact && Array.isArray(toolImpact.cells) ? toolImpact.cells.map((pt, idx) => {
              const ringSize = Math.round(cellSize * 0.92);
              const innerSize = Math.round(cellSize * 0.6);
              const cx = (pt.c + 0.5) * cellSize;
              const cy = (pt.r + 0.5) * cellSize;
              const tid = toolImpact.toolId || 'clear';
              const isClear = tid === 'clear';
              const isFreeze = tid === 'freeze';
              const isBridge = tid === 'bridge';
              const isPurge = tid === 'purge';
              const outerColor = isPurge
                ? '#34D399'
                : isBridge
                  ? '#F1C572'
                  : isClear
                    ? '#F59E0B'
                    : toolImpact.color || COLORS.underCyan;
              const innerBorderColor = isPurge
                ? '#C4B5FD'
                : (isClear || isBridge)
                  ? '#F1C572'
                  : '#FFFBF5';
              const iconName = isFreeze
                ? 'snowflake'
                : isBridge
                  ? 'bridge'
                  : isClear
                    ? 'pickaxe'
                    : 'fire';
              return (
                <React.Fragment key={`impact-${toolImpact.key || 0}-${pt.r}-${pt.c}-${idx}`}>
                  <Animated.View
                    testID={idx === 0 ? 'tool-impact-ring' : `tool-impact-ring-${idx}`}
                    style={[
                      styles.toolImpactRing,
                      {
                        width: ringSize,
                        height: ringSize,
                        borderRadius: isBridge ? 10 : ringSize / 2,
                        borderStyle: isBridge ? 'dashed' : 'solid',
                        left: cx - ringSize / 2,
                        top: cy - ringSize / 2,
                        borderColor: outerColor,
                        backgroundColor: isPurge ? 'rgba(139, 92, 246, 0.28)' : `${outerColor}30`,
                        opacity: impactRingOpacity,
                        transform: [{ scale: impactRingScale }],
                      },
                    ]}
                  />
                  {isClear ? [
                    { dx: -0.34, dy: -0.34, rot: '-25deg' },
                    { dx: 0.34, dy: -0.34, rot: '30deg' },
                    { dx: -0.34, dy: 0.34, rot: '20deg' },
                    { dx: 0.34, dy: 0.34, rot: '-35deg' },
                  ].map((sh, sIdx) => (
                    <Animated.View
                      key={`shard-${sIdx}`}
                      style={[
                        styles.clearShard,
                        {
                          left: cx + sh.dx * cellSize - 4,
                          top: cy + sh.dy * cellSize - 4,
                          opacity: impactSecondaryOpacity,
                          transform: [
                            { rotate: sh.rot },
                            { scale: impactRingScale },
                          ],
                        },
                      ]}
                    />
                  )) : null}
                  {isBridge ? (
                    <Animated.View
                      style={[
                        styles.bridgeGlintBar,
                        {
                          width: Math.round(cellSize * 0.9),
                          left: cx - Math.round(cellSize * 0.45),
                          top: cy - 2.5,
                          opacity: impactSecondaryOpacity,
                          transform: [{ scaleX: impactRingScale }],
                        },
                      ]}
                    />
                  ) : null}
                  <Animated.View
                    testID={idx === 0 ? 'tool-impact-secondary' : `tool-impact-secondary-${idx}`}
                    style={[
                      styles.toolImpactRing,
                      {
                        width: innerSize,
                        height: innerSize,
                        borderRadius: isClear ? 6 : innerSize / 2,
                        left: cx - innerSize / 2,
                        top: cy - innerSize / 2,
                        borderColor: innerBorderColor,
                        backgroundColor: `${outerColor}44`,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: impactSecondaryOpacity,
                        transform: isClear
                          ? [{ rotate: '45deg' }, { scale: impactSecondaryScale }]
                          : [{ scale: impactSecondaryScale }],
                      },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={iconName}
                      size={Math.max(14, Math.round(cellSize * 0.3))}
                      color="#FFFBF5"
                    />
                  </Animated.View>
                  {isPurge && toolImpact.rescued && idx === 0 ? (
                    <Animated.View
                      testID="purge-rescued-pulse"
                      style={[
                        styles.purgeRescuedPill,
                        {
                          left: Math.max(4, Math.min(boardSize - 76, cx - 36)),
                          top: Math.max(4, cy - cellSize * 0.62),
                          opacity: impactSecondaryOpacity,
                        },
                      ]}
                    >
                      <Text style={styles.purgeRescuedText}>RESCUED</Text>
                    </Animated.View>
                  ) : null}
                </React.Fragment>
              );
            }) : null}

            {/* Crisp 320ms golden shimmer pulse when RIVAL CONTAINED triggers */}
            {containedPulse && !celebrateMastery ? (
              <Animated.View
                testID="board-contained-glow"
                style={[styles.masteryGlowOverlay, { opacity: lockRingOpacity }]}
              />
            ) : null}

            {/* Full-board weathered gold highlight during 900ms Mastery win beat */}
            {celebrateMastery ? (
              <View testID="board-mastery-glow" style={styles.masteryGlowOverlay} />
            ) : null}
            {/* Subtle brass blueprint corner registration ticks */}
            <View style={[styles.bpCorner, styles.bpCornerTL]} pointerEvents="none" />
            <View style={[styles.bpCorner, styles.bpCornerTR]} pointerEvents="none" />
            <View style={[styles.bpCorner, styles.bpCornerBL]} pointerEvents="none" />
            <View style={[styles.bpCorner, styles.bpCornerBR]} pointerEvents="none" />
          </View>
        </View>

        {/* Symmetric right balance spacer matching left row rail */}
        <View style={{ width: ROW_RAIL_W }} />
      </View>

      {/* Subtle layout ready hook sentinel */}
      {boardLayoutReady ? null : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frameWrap: {
    alignItems: 'center',
  },
  colHeaderWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  colHeaderRow: {
    flexDirection: 'row',
  },
  coordTick: {
    textAlign: 'center',
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 1,
    color: 'rgba(167, 139, 250, 0.5)',
  },
  boardWithRail: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowRailCol: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTickWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCoordTick: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    color: 'rgba(167, 139, 250, 0.5)',
    textAlign: 'center',
  },
  boardOuter: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(212, 168, 87, 0.42)',
    backgroundColor: '#0A0B14',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  bpCorner: {
    position: 'absolute',
    width: 11,
    height: 11,
    borderColor: 'rgba(241, 197, 114, 0.55)',
  },
  bpCornerTL: { top: 4, left: 4, borderTopWidth: 1.5, borderLeftWidth: 1.5, borderTopLeftRadius: 3 },
  bpCornerTR: { top: 4, right: 4, borderTopWidth: 1.5, borderRightWidth: 1.5, borderTopRightRadius: 3 },
  bpCornerBL: { bottom: 4, left: 4, borderBottomWidth: 1.5, borderLeftWidth: 1.5, borderBottomLeftRadius: 3 },
  bpCornerBR: { bottom: 4, right: 4, borderBottomWidth: 1.5, borderRightWidth: 1.5, borderBottomRightRadius: 3 },
  boardOuterMastery: {
    borderWidth: 2,
    borderColor: '#F1C572',
    shadowColor: '#F1C572',
    shadowOpacity: 0.85,
    shadowRadius: 24,
  },
  cellsLayer: {
    flex: 1,
  },
  gridRow: {
    flexDirection: 'row',
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#101221',
    borderWidth: 0.5,
    borderColor: 'rgba(148, 163, 184, 0.1)',
    position: 'relative',
  },
  cellBlocked: {
    backgroundColor: '#181A27',
  },
  cellCrimson: {
    backgroundColor: 'rgba(176, 36, 70, 0.34)',
  },
  cellBreach: {
    backgroundColor: 'rgba(140, 22, 52, 0.48)',
  },
  streetPip: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(148, 163, 184, 0.16)',
  },
  blockedInner: {
    ...StyleSheet.absoluteFill,
    margin: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.24)',
    backgroundColor: 'rgba(26, 28, 40, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  relayFloorRing: {
    ...StyleSheet.absoluteFill,
    margin: 5,
    borderRadius: 9,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(103, 232, 249, 0.52)',
    backgroundColor: 'rgba(103, 232, 249, 0.08)',
  },
  relayFloorRingClaimed: {
    borderColor: 'rgba(241, 197, 114, 0.56)',
    backgroundColor: 'rgba(241, 197, 114, 0.1)',
  },
  bridgeBadge: {
    ...StyleSheet.absoluteFill,
    margin: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bridgeRailTop: {
    position: 'absolute',
    top: 3,
    left: 4,
    right: 4,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(241, 197, 114, 0.65)',
  },
  bridgeRailBottom: {
    position: 'absolute',
    bottom: 3,
    left: 4,
    right: 4,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(241, 197, 114, 0.65)',
  },
  bridgeMiniIcon: {
    opacity: 0.72,
  },
  breachCore: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  breachHalo: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#FF4D6D',
    backgroundColor: 'rgba(255, 77, 109, 0.18)',
  },
  breachHaloFrozen: {
    borderColor: '#67E8F9',
    backgroundColor: 'rgba(103, 232, 249, 0.18)',
  },
  breachHaloStunned: {
    borderColor: '#A78BFA',
    backgroundColor: 'rgba(167, 139, 250, 0.22)',
  },
  crimsonDotWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crimsonDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 77, 109, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 196, 206, 0.45)',
  },
  projectedThawCell: {
    position: 'absolute',
    borderRadius: 8,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(103, 232, 249, 0.72)',
    backgroundColor: 'rgba(103, 232, 249, 0.1)',
    opacity: 0.48,
  },
  projectedThawBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(14, 24, 38, 0.96)',
    borderWidth: 1.2,
    borderColor: COLORS.underCyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectedThawText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    lineHeight: 10,
    color: COLORS.underCyan,
  },
  telegraphOverlay: {
    ...StyleSheet.absoluteFill,
    margin: 3,
    borderRadius: 7,
    borderWidth: 1.2,
    borderColor: 'rgba(255, 77, 109, 0.7)',
    backgroundColor: 'rgba(255, 77, 109, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  telegraphPivoted: {
    borderWidth: 2,
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
  },
  telegraphDanger: {
    borderWidth: 2,
    borderColor: '#FF4D6D',
    backgroundColor: 'rgba(255, 77, 109, 0.34)',
  },
  toolTargetRing: {
    ...StyleSheet.absoluteFill,
    margin: 3,
    borderRadius: 8,
    borderWidth: 2,
    borderStyle: 'dashed',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  threatRing: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 77, 109, 0.75)',
  },
  secondaryDangerRing: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(245, 158, 11, 0.86)',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
  },
  lockBurstRing: {
    position: 'absolute',
    borderWidth: 2.5,
    borderColor: '#F1C572',
    backgroundColor: 'rgba(241, 197, 114, 0.22)',
  },
  toolImpactRing: {
    position: 'absolute',
    borderWidth: 2.5,
  },
  medallion: {
    position: 'absolute',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  glyphTag: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphTagText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    color: '#0A0B14',
    lineHeight: 11,
  },
  bridgeCornerTag: {
    position: 'absolute',
    width: 17,
    height: 17,
    borderRadius: 6,
    backgroundColor: '#F1C572',
    borderWidth: 1,
    borderColor: '#0A0B14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  relayCornerTag: {
    position: 'absolute',
    width: 17,
    height: 17,
    borderRadius: 6,
    backgroundColor: COLORS.underCyan,
    borderWidth: 1,
    borderColor: '#0A0B14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  relayCornerTagClaimed: {
    backgroundColor: COLORS.amberLight,
  },
  stunCornerTag: {
    position: 'absolute',
    minWidth: 16,
    height: 16,
    borderRadius: 5,
    paddingHorizontal: 3,
    backgroundColor: '#8B5CF6',
    borderWidth: 1,
    borderColor: '#E9DDFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stunCornerText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    lineHeight: 11,
    color: '#FFFBF5',
  },
  compactCornerTag: {
    width: 14,
    height: 14,
    borderRadius: 4,
  },
  draftAnchorHalo: {
    position: 'absolute',
    borderWidth: 2.5,
  },
  validNeighborDot: {
    position: 'absolute',
    borderWidth: 1.5,
  },
  draftTipPopRing: {
    position: 'absolute',
    borderWidth: 2,
    backgroundColor: 'rgba(255, 251, 245, 0.14)',
  },
  telegraphStepTag: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 4,
    backgroundColor: '#C81E45',
    borderWidth: 1.5,
    borderColor: '#0E111B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  telegraphStepTagPivoted: {
    backgroundColor: '#B45309',
    borderColor: '#0E111B',
  },
  telegraphStepTagDanger: {
    backgroundColor: '#FF3358',
    borderColor: '#0E111B',
  },
  telegraphStepText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    lineHeight: 10,
    color: '#FFFBF5',
  },
  masteryGlowOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: 'rgba(241, 197, 114, 0.72)',
    backgroundColor: 'rgba(241, 197, 114, 0.09)',
  },
  bridgeCrossingTargetRing: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: 8,
    borderWidth: 2.2,
    borderStyle: 'dashed',
    borderColor: '#F1C572',
    backgroundColor: 'rgba(241, 197, 114, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bridgeOpenTick: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 6,
    height: 6,
    borderTopWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: 'rgba(241, 197, 114, 0.42)',
    borderTopRightRadius: 2,
  },
  freezeBoardShimmer: {
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: '#67E8F9',
    backgroundColor: 'rgba(103, 232, 249, 0.12)',
  },
  surgeSlashGlow: {
    position: 'absolute',
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FF8FA3',
    shadowColor: '#FF2E5B',
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  clearShard: {
    position: 'absolute',
    width: 8,
    height: 6,
    borderRadius: 2,
    backgroundColor: '#F59E0B',
    borderWidth: 1,
    borderColor: '#FEF3C7',
  },
  bridgeGlintBar: {
    position: 'absolute',
    height: 5,
    borderRadius: 3,
    backgroundColor: '#F1C572',
    borderWidth: 1,
    borderColor: '#FFFBEB',
  },
  purgeRescuedPill: {
    position: 'absolute',
    width: 72,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#064E3B',
    borderWidth: 1.2,
    borderColor: '#34D399',
    alignItems: 'center',
    justifyContent: 'center',
  },
  purgeRescuedText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    letterSpacing: 1,
    color: '#A7F3D0',
  },
});
