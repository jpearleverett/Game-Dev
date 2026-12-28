/**
 * UnderMapBoard - Tactile Walnut-and-Brass Noir Pipe Board (60 FPS).
 *
 * Visual Language:
 *  - Warm espresso-walnut bezel frame with antique-brass bevel lip & deep shadow.
 *  - Recessed dark-slate tile wells (`React.memo(UnderMapTile)` - zero per-cell SVGs,
 *    zero JS-thread Animated loops, strict cell-transition drag deduping).
 *  - Jewel-like recessed antique-brass socket nodes with bold icons (no cramped corner tags).
 *  - Thick, juicy luminous pipes (16px soft outer glow + 8.5px enamel tube + 2.2px specular core).
 *  - Tactile carved masonry stone walls & crisp staggered impact choreography.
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
import Svg, { Line, Path, Circle } from 'react-native-svg';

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

const JEWEL_PALETTE = ['#F5C463', '#5CE1E6', '#B794F6', '#F27D6B', '#5CE0A0'];

const DIR_ICON = {
  up: 'chevron-up',
  down: 'chevron-down',
  left: 'chevron-left',
  right: 'chevron-right',
};

function getPairJewelColor(pair, index) {
  if (typeof index === 'number' && index >= 0 && index < JEWEL_PALETTE.length) {
    return JEWEL_PALETTE[index];
  }
  return pair?.color || JEWEL_PALETTE[0];
}

function buildPathD(points, cellSize) {
  if (!points || points.length === 0) return '';
  return points
    .map((pt, idx) => {
      const x = (pt.c + 0.5) * cellSize;
      const y = (pt.r + 0.5) * cellSize;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

function buildBridgeSegments(points, bridges, cellSize) {
  const segs = [];
  if (!points || points.length < 2) return segs;
  for (let i = 1; i < points.length - 1; i += 1) {
    const pt = points[i];
    if (!bridges[cellKey(pt.r, pt.c)]) continue;
    const prev = points[i - 1];
    const next = points[i + 1];
    const cx = (pt.c + 0.5) * cellSize;
    const cy = (pt.r + 0.5) * cellSize;
    const horizontal = prev.r === pt.r && next.r === pt.r;
    const vertical = prev.c === pt.c && next.c === pt.c;
    if (horizontal) {
      segs.push({ x1: cx - cellSize * 0.42, y1: cy, x2: cx + cellSize * 0.42, y2: cy });
    } else if (vertical) {
      segs.push({ x1: cx, y1: cy - cellSize * 0.42, x2: cx, y2: cy + cellSize * 0.42 });
    }
  }
  return segs;
}

/**
 * Memoized Layer 0 Marden blueprint compass-rose underlay.
 * Renders once per boardSize - NEVER re-renders while dragging.
 */
const BlueprintWatermark = React.memo(function BlueprintWatermark({ boardSize }) {
  const half = boardSize / 2;
  return (
    <View testID="board-cartography-underlay" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={boardSize} height={boardSize} viewBox={`0 0 ${boardSize} ${boardSize}`}>
        <Circle
          cx={half}
          cy={half}
          r={boardSize * 0.42}
          fill="none"
          stroke="#E3B462"
          strokeOpacity={0.13}
          strokeWidth={1}
          strokeDasharray="4,6"
        />
        <Circle
          cx={half}
          cy={half}
          r={boardSize * 0.24}
          fill="none"
          stroke="#E3B462"
          strokeOpacity={0.09}
          strokeWidth={0.9}
        />
        <Line x1={0} y1={half} x2={boardSize} y2={half} stroke="#E3B462" strokeOpacity={0.08} strokeWidth={0.8} />
        <Line x1={half} y1={0} x2={half} y2={boardSize} stroke="#E3B462" strokeOpacity={0.08} strokeWidth={0.8} />
        <Line x1={half} y1={3} x2={half} y2={13} stroke="#F1C572" strokeOpacity={0.26} strokeWidth={1.3} />
        <Line x1={half} y1={boardSize - 13} x2={half} y2={boardSize - 3} stroke="#F1C572" strokeOpacity={0.26} strokeWidth={1.3} />
        <Line x1={3} y1={half} x2={13} y2={half} stroke="#F1C572" strokeOpacity={0.26} strokeWidth={1.3} />
        <Line x1={boardSize - 13} y1={half} x2={boardSize - 3} y2={half} stroke="#F1C572" strokeOpacity={0.26} strokeWidth={1.3} />
      </Svg>
    </View>
  );
});

/**
 * Strictly memoized single grid tile (zero nested SVGs, pure primitive props).
 * Dragging across 1 cell ONLY re-renders cells whose props actually change!
 */
const UnderMapTile = React.memo(function UnderMapTile({
  r,
  c,
  cellSize,
  cellType,
  isInDraft,
  isBridged,
  isRelay,
  relayClaimed,
  isBlocked,
  isBreach,
  isCrimson,
  isStunned,
  rivalFrozen,
  teleDir,
  teleWillClaim,
  isPreviewPivoted,
  toolHighlightMode,
  toolColor,
  showDangerHalo,
  showThreatRing,
  hasAnchor,
  accessibilityLabel,
  breachPulseOpacity,
  onPressInTile,
  onPressTile,
}) {
  const handlePressIn = useCallback(() => {
    onPressInTile(r, c);
  }, [onPressInTile, r, c]);

  const handlePress = useCallback(() => {
    onPressTile(r, c);
  }, [onPressTile, r, c]);

  return (
    <Pressable
      testID={`grid-cell-${r}-${c}`}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={handlePressIn}
      onPress={handlePress}
      style={[
        styles.cellOuter,
        { width: cellSize, height: cellSize },
      ]}
    >
      <View
        style={[
          styles.tileWell,
          isBlocked && styles.tileStoneWall,
          isCrimson && styles.tileCrimson,
          isBreach && styles.tileBreach,
          isInDraft && styles.tileDraftHighlight,
        ]}
      >
        {/* Subtle brass registration dot on open recessed street wells */}
        {cellType === CELL.OPEN && !hasAnchor && !isBridged && !teleDir ? (
          <View style={styles.streetPip} pointerEvents="none" />
        ) : null}

        {/* Tactile carved dark masonry stone wall (pure View bevels - zero nested SVG!) */}
        {isBlocked ? (
          <View style={styles.stoneWallInner} pointerEvents="none">
            <View style={styles.stoneMortarRow} />
            <View style={styles.stoneMortarSplitTop} />
            <View style={styles.stoneMortarSplitBottom} />
          </View>
        ) : null}

        {/* Signal Relay recessed inlay (Tier 4 only) */}
        {isRelay ? (
          <View
            pointerEvents="none"
            style={[styles.relayFloorRing, relayClaimed && styles.relayFloorRingClaimed]}
          />
        ) : null}

        {/* Tactile dual brushed-brass Bridge overpass rails */}
        {isBridged ? (
          <View style={styles.bridgeBadge} pointerEvents="none">
            <View style={styles.bridgeRailTop} />
            <View style={styles.bridgeRailBottom} />
            <MaterialCommunityIcons name="bridge" size={12} color="#F5C463" style={styles.bridgeMiniIcon} />
          </View>
        ) : null}

        {/* Crimson Breach fissure (only live breach tiles tick native opacity pulse!) */}
        {isBreach ? (
          <View style={styles.breachCore} pointerEvents="none">
            <Animated.View
              style={[
                styles.breachHalo,
                rivalFrozen
                  ? styles.breachHaloFrozen
                  : isStunned
                    ? styles.breachHaloStunned
                    : null,
                { opacity: breachPulseOpacity },
              ]}
            />
            <MaterialCommunityIcons
              name={rivalFrozen ? 'snowflake' : isStunned ? 'flash-off' : 'flare'}
              size={Math.max(16, Math.round(cellSize * 0.36))}
              color={rivalFrozen ? '#5CE1E6' : isStunned ? '#C4B5FD' : '#FF5A79'}
            />
          </View>
        ) : null}

        {/* Crimson telegraph next-step directional arrow */}
        {teleDir ? (
          <View
            pointerEvents="none"
            style={[
              styles.telegraphOverlay,
              isPreviewPivoted && styles.telegraphPivoted,
              teleWillClaim && styles.telegraphDanger,
            ]}
          >
            <MaterialCommunityIcons
              name={DIR_ICON[teleDir] || 'chevron-right'}
              size={Math.max(15, Math.round(cellSize * 0.34))}
              color={teleWillClaim ? '#FFE4E8' : isPreviewPivoted ? '#FBBF24' : '#FF5A79'}
            />
          </View>
        ) : null}

        {/* Active Tool valid target indicator (decluttered BRIDGE crossing vs dim open tick) */}
        {toolHighlightMode === 'bridge-crossing' ? (
          <View
            testID={`bridge-crossing-target-${r}-${c}`}
            pointerEvents="none"
            style={styles.bridgeCrossingTargetRing}
          >
            <MaterialCommunityIcons name="bridge" size={11} color="#F5C463" />
          </View>
        ) : toolHighlightMode === 'bridge-open' ? (
          <View
            testID={`bridge-open-tick-${r}-${c}`}
            pointerEvents="none"
            style={styles.bridgeOpenTick}
          />
        ) : toolHighlightMode === 'tool' ? (
          <View
            pointerEvents="none"
            style={[styles.toolTargetRing, { borderColor: toolColor || '#F5C463' }]}
          />
        ) : null}

        {/* Secondary dashed amber danger halo (within 2 steps of Crimson) */}
        {showDangerHalo ? (
          <View
            testID={`danger-halo-${r}-${c}`}
            pointerEvents="none"
            style={styles.secondaryDangerRing}
          />
        ) : null}

        {/* Immediate crimson claim warning frame */}
        {showThreatRing ? (
          <View pointerEvents="none" style={styles.threatRing} />
        ) : null}
      </View>
    </Pressable>
  );
});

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
    size = 5,
    cells = [],
    pairs = [],
    lockedPaths = {},
    claimedByRival = {},
    bridges = {},
    claimedRelays = {},
    draft = null,
    activeTool = null,
    telegraph = null,
    rivalFrozenTurns = 0,
    stunnedBreaches = {},
    progressionTier = 1,
  } = puzzle;
  const cellSize = boardSize / Math.max(1, size);

  const gridRef = useRef(null);
  const boundsRef = useRef({ x: 0, y: 0, w: boardSize, h: boardSize });
  const touchOriginRef = useRef(null);
  const draggingRef = useRef(false);
  const lastDragCellRef = useRef(null);
  const [isActivelyDragging, setIsActivelyDragging] = useState(false);

  const callbacksRef = useRef({
    onStartDrag,
    onDragEnter,
    onEndDrag,
    onCellTap,
    onInspectAnchor,
    size,
    cellSize,
    activeTool,
    puzzle,
  });
  callbacksRef.current = {
    onStartDrag,
    onDragEnter,
    onEndDrag,
    onCellTap,
    onInspectAnchor,
    size,
    cellSize,
    activeTool,
    puzzle,
  };

  // Native-driver animations ONLY (zero JS-thread loops!)
  const pulse = useRef(new Animated.Value(0.65)).current;
  const lockBurst = useRef(new Animated.Value(0)).current;
  const impactAnim = useRef(new Animated.Value(0)).current;
  const surgeAnim = useRef(new Animated.Value(0)).current;
  const surgeAnim2 = useRef(new Animated.Value(0)).current;
  const draftTipPop = useRef(new Animated.Value(1)).current;
  const draftLen = draft?.path?.length || 0;
  const lockedCount = Object.keys(lockedPaths).length;
  const hasBreachOnBoard = Array.isArray(puzzle.breaches) && puzzle.breaches.length > 0;
  const showFirstMoveInvite = lockedCount === 0 && !draft && pairs.length > 0 && (progressionTier === 1 || !hasBreachOnBoard);
  const needsIdlePulse = !reducedMotion && !isActivelyDragging && (hasBreachOnBoard || showFirstMoveInvite);

  useEffect(() => {
    if (!needsIdlePulse) {
      pulse.setValue(0.7);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 950, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.35, duration: 950, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [needsIdlePulse, pulse]);

  // Tactile 340ms lock-in burst around sealed pair endpoints
  useEffect(() => {
    if (!lockedPulsePairId && !containedPulse) {
      lockBurst.setValue(0);
      return undefined;
    }
    if (reducedMotion) {
      lockBurst.setValue(0.5);
      return undefined;
    }
    lockBurst.setValue(0);
    const anim = Animated.sequence([
      Animated.timing(lockBurst, { toValue: 1, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(lockBurst, { toValue: 0, duration: 190, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [containedPulse, lockBurst, lockedPulsePairId, reducedMotion]);

  // Per-tool impact burst (FREEZE 400ms, PURGE 380ms, CLEAR/BRIDGE 320ms)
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

  // Staggered 2-step Crimson Drift ink wave (step 1: 0-180ms, step 2: 180-360ms)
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

  // Crisp 150ms scale-pop on active pipe tip
  useEffect(() => {
    if (draftLen < 1 || reducedMotion) {
      draftTipPop.setValue(1);
      return undefined;
    }
    draftTipPop.setValue(0.86);
    const anim = Animated.sequence([
      Animated.timing(draftTipPop, { toValue: 1.12, duration: 70, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(draftTipPop, { toValue: 1, duration: 80, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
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
    const { size: s } = callbacksRef.current;
    if (!b || !b.w || !b.h) return null;
    const relX = pageX - b.x;
    const relY = pageY - b.y;
    if (relX < 0 || relY < 0 || relX >= b.w || relY >= b.h) return null;
    const c = Math.floor((relX / b.w) * s);
    const r = Math.floor((relY / b.h) * s);
    if (r < 0 || c < 0 || r >= s || c >= s) return null;
    return { r, c };
  }, []);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_evt, gs) => {
      if (callbacksRef.current.activeTool) return false;
      return Math.abs(gs.dx) > 6 || Math.abs(gs.dy) > 6;
    },
    onPanResponderGrant: (evt) => {
      measureBoard();
      draggingRef.current = true;
      setIsActivelyDragging(true);
      const origin = touchOriginRef.current || pointToCell(evt.nativeEvent.pageX, evt.nativeEvent.pageY);
      if (origin) {
        lastDragCellRef.current = cellKey(origin.r, origin.c);
        callbacksRef.current.onStartDrag?.(origin.r, origin.c);
      }
    },
    onPanResponderMove: (evt) => {
      const { pageX, pageY } = evt.nativeEvent;
      const cell = pointToCell(pageX, pageY);
      if (!cell) return;
      const ck = cellKey(cell.r, cell.c);
      // Strict cell-transition dedupe: zero redundant React renders on sub-pixel mousemove!
      if (ck === lastDragCellRef.current) return;
      if (!draggingRef.current) {
        draggingRef.current = true;
        setIsActivelyDragging(true);
        const startCell = touchOriginRef.current || cell;
        callbacksRef.current.onStartDrag?.(startCell.r, startCell.c);
        lastDragCellRef.current = cellKey(startCell.r, startCell.c);
        if (ck === lastDragCellRef.current) return;
      }
      lastDragCellRef.current = ck;
      callbacksRef.current.onDragEnter?.(cell.r, cell.c);
    },
    onPanResponderRelease: () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        setIsActivelyDragging(false);
        lastDragCellRef.current = null;
        touchOriginRef.current = null;
        callbacksRef.current.onEndDrag?.();
      }
    },
    onPanResponderTerminate: () => {
      draggingRef.current = false;
      setIsActivelyDragging(false);
      lastDragCellRef.current = null;
      touchOriginRef.current = null;
      callbacksRef.current.onEndDrag?.();
    },
  }), [measureBoard, pointToCell]);

  const handlePressInTile = useCallback((r, c) => {
    draggingRef.current = false;
    measureBoard();
    touchOriginRef.current = { r, c };
    const { puzzle: curPuzzle, activeTool: curTool, onInspectAnchor: inspectFn } = callbacksRef.current;
    if (!curTool) {
      const info = getAnchorAt(curPuzzle, r, c);
      if (info) inspectFn?.(info);
    }
  }, [measureBoard]);

  const handlePressTile = useCallback((r, c) => {
    if (draggingRef.current) return;
    callbacksRef.current.onCellTap?.(r, c);
  }, []);

  // Precompute jewel colors & lookups once per puzzle state
  const pairColorById = useMemo(() => {
    const map = {};
    pairs.forEach((p, idx) => {
      map[p.pairId] = getPairJewelColor(p, idx);
    });
    return map;
  }, [pairs]);

  const pairById = useMemo(() => {
    const map = {};
    pairs.forEach((p) => { map[p.pairId] = p; });
    return map;
  }, [pairs]);

  const anchorByKey = useMemo(() => {
    const map = {};
    pairs.forEach((pair) => {
      if (pair?.a) map[cellKey(pair.a.r, pair.a.c)] = { pair, end: 'a' };
      if (pair?.b) map[cellKey(pair.b.r, pair.b.c)] = { pair, end: 'b' };
    });
    return map;
  }, [pairs]);

  const effectiveTelegraph = previewTelegraph?.active ? previewTelegraph : telegraph;
  const isPreviewPivoted = Boolean(previewTelegraph?.active && previewTelegraph?.pivoted);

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

  const uniqueTelegraphSteps = useMemo(() => Object.values(telegraphStepByKey), [telegraphStepByKey]);

  const threatenedPairIdSet = useMemo(() => {
    const set = new Set();
    if (effectiveTelegraph?.willClaimPairId) set.add(effectiveTelegraph.willClaimPairId);
    if (Array.isArray(effectiveTelegraph?.threatenedPairIds)) {
      effectiveTelegraph.threatenedPairIds.forEach((id) => { if (id) set.add(id); });
    }
    telegraphSteps.forEach((s) => {
      if (s.willClaimPairId) set.add(s.willClaimPairId);
    });
    return set;
  }, [effectiveTelegraph, telegraphSteps]);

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
          if (turns > 0) list.push({ r, c, key: k, turns });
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
        if (row[c] === CELL.RELAY) list.push({ r, c, key: cellKey(r, c) });
      }
    }
    return list;
  }, [cells]);

  const validTargets = useMemo(() => getValidToolTargets(puzzle, activeTool), [puzzle, activeTool]);
  const bridgeCandidates = useMemo(() => {
    if (activeTool !== 'bridge' || typeof gridApi.getBridgeCandidateClasses !== 'function') return null;
    const res = gridApi.getBridgeCandidateClasses(puzzle);
    if (!res || (!Array.isArray(res.crossingTargets) && !Array.isArray(res.openTargets))) return null;
    return {
      crossingSet: new Set(res.crossingTargets || []),
      openSet: new Set(res.openTargets || []),
    };
  }, [puzzle, activeTool]);
  const toolColor = activeTool ? (TOOL_META[activeTool]?.color || '#F5C463') : null;

  const draftCellSet = useMemo(() => {
    const s = new Set();
    (draft?.path || []).forEach((pt) => s.add(cellKey(pt.r, pt.c)));
    return s;
  }, [draft]);

  const lockPulseScale = lockBurst.interpolate({ inputRange: [0, 0.45, 1], outputRange: [1, 1.09, 1] });
  const lockRingScale = lockBurst.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.48] });
  const lockRingOpacity = lockBurst.interpolate({ inputRange: [0, 1], outputRange: [0, 0.94] });
  const impactRingScale = impactAnim.interpolate({ inputRange: [0, 1], outputRange: [0.42, 1.82] });
  const impactRingOpacity = impactAnim.interpolate({ inputRange: [0, 0.2, 0.72, 1], outputRange: [0.96, 0.9, 0.45, 0] });
  const impactSecondaryScale = impactAnim.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0.3, 1.15, 1.48] });
  const impactSecondaryOpacity = impactAnim.interpolate({ inputRange: [0, 0.15, 0.65, 1], outputRange: [0.95, 0.85, 0.4, 0] });
  const surgeRingScale = surgeAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.72] });
  const surgeRingOpacity = surgeAnim.interpolate({ inputRange: [0, 0.2, 0.75, 1], outputRange: [0.95, 0.88, 0.42, 0] });
  const surgeRingScale2 = surgeAnim2.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.76] });
  const surgeRingOpacity2 = surgeAnim2.interpolate({ inputRange: [0, 0.01, 0.22, 0.78, 1], outputRange: [0, 0.96, 0.9, 0.44, 0] });

  const handleLayout = useCallback(() => {
    setTimeout(measureBoard, 40);
  }, [measureBoard]);

  // Tactile jewel medallion & thick juicy luminous pipe dimensions
  const medallionSize = Math.max(30, Math.round(cellSize * 0.72) - (size >= 7 ? 2 : 0));
  const jewelCoreSize = Math.max(20, medallionSize - 10);
  const iconSize = Math.max(15, Math.round(jewelCoreSize * 0.62));
  const strokeOuter = Math.max(14, Math.min(20, cellSize * 0.3));
  const strokeMain = Math.max(7.5, Math.min(10.5, cellSize * 0.155));
  const strokeCore = 2.2;

  const invitePairId = showFirstMoveInvite ? pairs[0]?.pairId : null;

  return (
    <View style={styles.bezelFrame}>
      <View style={styles.bezelTopHighlight} pointerEvents="none" />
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
        {/* Layer 0: Memoized Marden Blueprint Watermark */}
        <BlueprintWatermark boardSize={boardSize} />

        {/* Layer 1: Memoized Recessed Dark-Slate Tile Wells */}
        <View style={styles.cellsLayer}>
          {cells.map((row, r) => (
            <View key={r} style={styles.gridRow}>
              {row.map((cellType, c) => {
                const k = cellKey(r, c);
                const anchorInfo = anchorByKey[k] || null;
                const pair = anchorInfo?.pair || null;
                const pairLocked = pair ? Boolean(lockedPaths[pair.pairId]) : false;
                const pairClaimed = pair ? Boolean(claimedByRival[pair.pairId]) : false;
                const pairThreatened = Boolean(pair && !pairLocked && !pairClaimed && threatenedPairIdSet.has(pair.pairId));
                const showDangerHalo = Boolean(pair && !pairLocked && !pairClaimed && dangerLandmarkKeySet.has(k) && !pairThreatened);
                const teleStep = telegraphStepByKey[k] || null;

                let toolHighlightMode = 'none';
                if (validTargets.has(k)) {
                  if (activeTool === 'bridge' && bridgeCandidates) {
                    if (bridgeCandidates.crossingSet.has(k)) toolHighlightMode = 'bridge-crossing';
                    else if (bridgeCandidates.openSet.has(k)) toolHighlightMode = 'bridge-open';
                  } else {
                    toolHighlightMode = 'tool';
                  }
                }

                const isBlocked = cellType === CELL.BLOCKED;
                const isBreach = cellType === CELL.BREACH;
                const isCrimson = cellType === CELL.CRIMSON;
                const isRelay = cellType === CELL.RELAY;
                const isBridged = Boolean(bridges[k]);
                const a11yLabel = anchorInfo
                  ? `Row ${r + 1} column ${c + 1}, ${anchorInfo.end === 'a' ? pair.aLabel : pair.bLabel}, pair ${pair.glyph}`
                  : isBreach
                    ? `Row ${r + 1} column ${c + 1}, crimson breach`
                    : isBlocked
                      ? `Row ${r + 1} column ${c + 1}, stone wall`
                      : isBridged
                        ? `Row ${r + 1} column ${c + 1}, bridge overpass`
                        : isRelay
                          ? `Row ${r + 1} column ${c + 1}, signal relay`
                          : isCrimson
                            ? `Row ${r + 1} column ${c + 1}, crimson ink`
                            : `Row ${r + 1} column ${c + 1}, open street`;

                return (
                  <UnderMapTile
                    key={k}
                    r={r}
                    c={c}
                    cellSize={cellSize}
                    cellType={cellType}
                    isInDraft={draftCellSet.has(k)}
                    isBridged={isBridged}
                    isRelay={isRelay}
                    relayClaimed={Boolean(claimedRelays[k])}
                    isBlocked={isBlocked}
                    isBreach={isBreach}
                    isCrimson={isCrimson}
                    isStunned={isBreach && Number(stunnedBreaches?.[k] || 0) > 0}
                    rivalFrozen={rivalFrozenTurns > 0}
                    teleDir={teleStep ? teleStep.dir : null}
                    teleWillClaim={Boolean(teleStep?.willClaimPairId)}
                    isPreviewPivoted={isPreviewPivoted}
                    toolHighlightMode={toolHighlightMode}
                    toolColor={toolColor}
                    showDangerHalo={showDangerHalo}
                    showThreatRing={pairThreatened}
                    hasAnchor={Boolean(anchorInfo)}
                    accessibilityLabel={a11yLabel}
                    breachPulseOpacity={pulse}
                    onPressInTile={handlePressInTile}
                    onPressTile={handlePressTile}
                  />
                );
              })}
            </View>
          ))}
        </View>

        {/* Layer 2: Thick Juicy Luminous Glowing Pipes */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width={boardSize} height={boardSize}>
            {Object.entries(lockedPaths).map(([pairId, pts]) => {
              const color = pairColorById[pairId] || JEWEL_PALETTE[0];
              const d = buildPathD(pts, cellSize);
              if (!d) return null;
              const start = pts[0];
              const end = pts[pts.length - 1];
              return (
                <React.Fragment key={`locked-${pairId}`}>
                  <Path
                    d={d}
                    stroke={color}
                    strokeWidth={strokeOuter}
                    strokeOpacity={0.32}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  <Path
                    d={d}
                    stroke={color}
                    strokeWidth={strokeMain}
                    strokeOpacity={0.96}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  <Path
                    d={d}
                    stroke="#FFFDF5"
                    strokeWidth={strokeCore}
                    strokeOpacity={0.55}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  {start ? (
                    <Circle
                      cx={(start.c + 0.5) * cellSize}
                      cy={(start.r + 0.5) * cellSize}
                      r={strokeMain * 0.55}
                      fill={color}
                      opacity={0.9}
                    />
                  ) : null}
                  {end ? (
                    <Circle
                      cx={(end.c + 0.5) * cellSize}
                      cy={(end.r + 0.5) * cellSize}
                      r={strokeMain * 0.55}
                      fill={color}
                      opacity={0.9}
                    />
                  ) : null}
                </React.Fragment>
              );
            })}

            {/* Overpass Bridge crossings rendered crisply on top */}
            {Object.entries(lockedPaths).map(([pairId, pts]) => {
              const color = pairColorById[pairId] || JEWEL_PALETTE[0];
              const segs = buildBridgeSegments(pts, bridges, cellSize);
              return segs.map((seg, idx) => (
                <React.Fragment key={`over-${pairId}-${idx}`}>
                  <Line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke="#120E0B"
                    strokeWidth={strokeMain + 5}
                    strokeLinecap="round"
                  />
                  <Line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke={color}
                    strokeWidth={strokeMain}
                    strokeLinecap="round"
                  />
                  <Line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke="#FFFDF5"
                    strokeWidth={strokeCore}
                    strokeOpacity={0.58}
                    strokeLinecap="round"
                  />
                </React.Fragment>
              ));
            })}

            {/* Active glowing live draft pipe */}
            {draft && draft.path && draft.path.length > 0 ? (() => {
              const color = pairColorById[draft.pairId] || JEWEL_PALETTE[0];
              const d = buildPathD(draft.path, cellSize);
              const tip = draft.path[draft.path.length - 1];
              return (
                <>
                  {draft.path.length >= 2 ? (
                    <>
                      <Path
                        d={d}
                        stroke={color}
                        strokeWidth={strokeOuter * 1.08}
                        strokeOpacity={0.36}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      <Path
                        d={d}
                        stroke={color}
                        strokeWidth={strokeMain}
                        strokeOpacity={0.96}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                      <Path
                        d={d}
                        stroke="#FFFFFF"
                        strokeWidth={strokeCore}
                        strokeOpacity={0.62}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    </>
                  ) : null}
                  {tip ? (
                    <Circle
                      cx={(tip.c + 0.5) * cellSize}
                      cy={(tip.r + 0.5) * cellSize}
                      r={strokeMain * 0.72}
                      fill={color}
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                  ) : null}
                </>
              );
            })() : null}
          </Svg>
        </View>

        {/* Layer 3: Jewel-Like Recessed Brass Socket Nodes & Choreography FX */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {pairs.map((pair, pIdx) => {
            const jewelColor = getPairJewelColor(pair, pIdx);
            const locked = Boolean(lockedPaths[pair.pairId]);
            const claimed = Boolean(claimedByRival[pair.pairId]);
            const drafting = draft?.pairId === pair.pairId;
            const justLocked = lockedPulsePairId === pair.pairId;
            const isInvitePair = invitePairId === pair.pairId;
            const unifiedIcon = pair.pairIcon || pair.aIcon || pair.bIcon || 'compass-outline';

            return [
              { end: 'a', pos: pair.a },
              { end: 'b', pos: pair.b },
            ].map(({ end, pos }) => {
              if (!pos) return null;
              const cx = (pos.c + 0.5) * cellSize;
              const cy = (pos.r + 0.5) * cellSize;
              const rescueTarget = claimed && validTargets.has(cellKey(pos.r, pos.c));
              return (
                <React.Fragment key={`${pair.pairId}-${end}`}>
                  {/* Gentle first-move invitation halo on Tier 1 Pair A */}
                  {isInvitePair ? (
                    <Animated.View
                      testID={end === 'a' ? 'tier1-invite-halo' : `tier1-invite-halo-${end}`}
                      style={[
                        styles.inviteHaloRing,
                        {
                          width: medallionSize + 12,
                          height: medallionSize + 12,
                          borderRadius: (medallionSize + 12) / 2,
                          left: cx - (medallionSize + 12) / 2,
                          top: cy - (medallionSize + 12) / 2,
                          borderColor: jewelColor,
                          opacity: pulse,
                        },
                      ]}
                    />
                  ) : null}

                  {/* Lock-in luminous radial halo + white-hot core flash */}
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
                            backgroundColor: `${jewelColor}44`,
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

                  {/* Recessed Antique-Brass Socket Bezel + Glowing Enamel Jewel Core */}
                  <Animated.View
                    style={[
                      styles.socketOuterBezel,
                      !isActivelyDragging && styles.socketShadow,
                      {
                        width: medallionSize,
                        height: medallionSize,
                        borderRadius: medallionSize / 2,
                        left: cx - medallionSize / 2,
                        top: cy - medallionSize / 2,
                        borderColor: justLocked
                          ? '#FFF7E0'
                          : rescueTarget
                            ? '#C4B5FD'
                            : claimed
                              ? '#D44252'
                              : drafting
                                ? '#FFFFFF'
                                : locked
                                  ? jewelColor
                                  : '#C99E52',
                        backgroundColor: rescueTarget
                          ? '#2B1842'
                          : claimed
                            ? '#2D0D14'
                            : '#120E0B',
                        transform: [{ scale: justLocked ? lockPulseScale : drafting || rescueTarget ? 1.08 : 1 }],
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.jewelCore,
                        {
                          width: jewelCoreSize,
                          height: jewelCoreSize,
                          borderRadius: jewelCoreSize / 2,
                          backgroundColor: rescueTarget
                            ? '#7C3AED'
                            : claimed
                              ? '#5A1622'
                              : locked
                                ? jewelColor
                                : `${jewelColor}2B`,
                          borderColor: claimed ? '#FF5A79' : jewelColor,
                        },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={claimed ? (rescueTarget ? 'fire' : 'close-thick') : unifiedIcon}
                        size={iconSize}
                        color={rescueTarget ? '#F5F3FF' : claimed ? '#FF8095' : locked ? '#140F0A' : jewelColor}
                      />
                    </View>

                    {/* Only render pair index tag in Color-Blind mode (zero node clutter by default!) */}
                    {colorBlindMode ? (
                      <View
                        style={[
                          styles.cbGlyphTag,
                          { backgroundColor: claimed ? '#D44252' : jewelColor },
                        ]}
                      >
                        <Text style={styles.cbGlyphTagText}>{pair.glyph}</Text>
                      </View>
                    ) : null}
                  </Animated.View>
                </React.Fragment>
              );
            });
          })}

          {/* Bridge overpass corner badges */}
          {Object.keys(bridges).map((bk) => {
            const [br, bc] = bk.split(',').map(Number);
            const x = bc * cellSize + cellSize - 18;
            const y = br * cellSize + 2;
            return (
              <View key={`br-tag-${bk}`} testID={`bridge-badge-${br}-${bc}`} style={[styles.bridgeCornerTag, { left: x, top: y }]}>
                <MaterialCommunityIcons name="bridge" size={10} color="#140F0A" />
              </View>
            );
          })}

          {/* Signal Relay corner badges (Tier 4 only) */}
          {relayCells.map((rc) => {
            const relayClaimed = Boolean(claimedRelays[rc.key]);
            const x = rc.c * cellSize + 2;
            const y = rc.r * cellSize + cellSize - 18;
            return (
              <View
                key={`rl-tag-${rc.key}`}
                testID={`relay-badge-${rc.r}-${rc.c}`}
                style={[styles.relayCornerTag, relayClaimed && styles.relayCornerTagClaimed, { left: x, top: y }]}
              >
                <MaterialCommunityIcons name="lightning-bolt" size={10} color="#0A0B14" />
              </View>
            );
          })}

          {/* Individually Stunned Breach Counters */}
          {stunnedBreachCells.map((sb) => (
            <View
              key={`stun-tag-${sb.key}`}
              testID={`breach-stun-${sb.r}-${sb.c}`}
              style={[styles.stunCornerTag, { left: sb.c * cellSize + cellSize - 19, top: sb.r * cellSize + 3 }]}
            >
              <Text style={styles.stunCornerText}>{sb.turns}</Text>
            </View>
          ))}

          {/* Numbered 1 / 2 Crimson Telegraph Step Tags */}
          {uniqueTelegraphSteps.map((st) => (
            <View
              key={`tg-num-${st.key}-${st.order}`}
              testID={`telegraph-step-${st.order}`}
              style={[
                styles.telegraphStepTag,
                isPreviewPivoted && styles.telegraphStepTagPivoted,
                st.willClaimPairId && styles.telegraphStepTagDanger,
                { left: st.to.c * cellSize + 3, top: st.to.r * cellSize + 3 },
              ]}
            >
              <Text style={styles.telegraphStepText}>{st.order}</Text>
            </View>
          ))}

          {/* Active Draft Start Halo + Tip Scale-Pop */}
          {draft && Array.isArray(draft.path) && draft.path.length >= 1 ? (() => {
            const startPt = draft.path[0];
            const tip = draft.path[draft.path.length - 1];
            const tipColor = pairColorById[draft.pairId] || JEWEL_PALETTE[0];
            const haloSize = Math.round(medallionSize + 10);
            const popSize = Math.max(20, Math.round(cellSize * 0.42));
            return (
              <>
                <View
                  testID="draft-anchor-halo"
                  style={[
                    styles.draftAnchorHalo,
                    {
                      width: haloSize,
                      height: haloSize,
                      borderRadius: haloSize / 2,
                      left: (startPt.c + 0.5) * cellSize - haloSize / 2,
                      top: (startPt.r + 0.5) * cellSize - haloSize / 2,
                      borderColor: tipColor,
                      backgroundColor: `${tipColor}22`,
                    },
                  ]}
                />
                <Animated.View
                  testID="draft-tip-pop"
                  style={[
                    styles.draftTipPopRing,
                    {
                      width: popSize,
                      height: popSize,
                      borderRadius: popSize / 2,
                      left: (tip.c + 0.5) * cellSize - popSize / 2,
                      top: (tip.r + 0.5) * cellSize - popSize / 2,
                      borderColor: tipColor,
                      transform: [{ scale: draftTipPop }],
                    },
                  ]}
                />
              </>
            );
          })() : null}

          {/* Deadlock Trapped-Anchor Warning Halos */}
          {Array.isArray(blockedAnchorCells) && blockedAnchorCells.length > 0 ? blockedAnchorCells.map((ba) => {
            if (!ba || ba.r == null || ba.c == null) return null;
            const haloSz = Math.round(cellSize * 0.92);
            return (
              <View
                key={`deadlock-anchor-${ba.r}-${ba.c}`}
                testID={`deadlock-anchor-halo-${ba.r}-${ba.c}`}
                style={[
                  styles.toolImpactRing,
                  {
                    width: haloSz,
                    height: haloSz,
                    borderRadius: 10,
                    left: (ba.c + 0.5) * cellSize - haloSz / 2,
                    top: (ba.r + 0.5) * cellSize - haloSz / 2,
                    borderWidth: 2.4,
                    borderStyle: 'dashed',
                    borderColor: '#F59E0B',
                    backgroundColor: 'rgba(255, 77, 109, 0.22)',
                  },
                ]}
              />
            );
          }) : null}

          {/* Staggered 2-Step Crimson Drift Surge FX (step 1: 0-180ms, step 2: 180-360ms) */}
          {crimsonSurge && Array.isArray(crimsonSurge.cells) ? crimsonSurge.cells.map((pt, idx) => {
            const isStepTwo = Number(pt.step || (idx === 0 ? 1 : 2)) >= 2;
            const ringSize = Math.round(cellSize * 0.94);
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
                      backgroundColor: isStepTwo ? 'rgba(255, 46, 91, 0.4)' : 'rgba(255, 77, 109, 0.34)',
                      opacity: isStepTwo ? surgeRingOpacity2 : surgeRingOpacity,
                      transform: [{ scale: isStepTwo ? surgeRingScale2 : surgeRingScale }],
                    },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.surgeSlashGlow,
                    {
                      width: Math.round(cellSize * 0.8),
                      left: cx - Math.round(cellSize * 0.4),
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

          {/* Frost-cyan full-board shimmer on FREEZE */}
          {toolImpact && toolImpact.toolId === 'freeze' ? (
            <Animated.View
              testID="freeze-board-shimmer"
              style={[styles.freezeBoardShimmer, { opacity: impactRingOpacity }]}
            />
          ) : null}

          {/* Per-Tool Tactile Impact FX */}
          {toolImpact && Array.isArray(toolImpact.cells) ? toolImpact.cells.map((pt, idx) => {
            const ringSize = Math.round(cellSize * 0.9);
            const innerSize = Math.round(cellSize * 0.58);
            const cx = (pt.c + 0.5) * cellSize;
            const cy = (pt.r + 0.5) * cellSize;
            const tid = toolImpact.toolId || 'clear';
            const isClear = tid === 'clear';
            const isFreeze = tid === 'freeze';
            const isBridge = tid === 'bridge';
            const isPurge = tid === 'purge';
            const outerColor = isPurge ? '#34D399' : isBridge ? '#F5C463' : isClear ? '#F59E0B' : '#5CE1E6';
            const iconName = isFreeze ? 'snowflake' : isBridge ? 'bridge' : isClear ? 'pickaxe' : 'fire';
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
                      backgroundColor: `${outerColor}30`,
                      opacity: impactRingOpacity,
                      transform: [{ scale: impactRingScale }],
                    },
                  ]}
                />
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
                      borderColor: '#FFFDF5',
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
                  <MaterialCommunityIcons name={iconName} size={Math.max(14, Math.round(cellSize * 0.3))} color="#FFFDF5" />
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

          {/* Warm-Gold Mastery Shimmer Overlay */}
          {celebrateMastery ? (
            <View testID="board-mastery-glow" style={styles.masteryGlowOverlay} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bezelFrame: {
    padding: 7,
    borderRadius: 22,
    backgroundColor: '#16120E',
    borderWidth: 1.5,
    borderColor: 'rgba(241, 197, 114, 0.34)',
    shadowColor: '#000',
    shadowOpacity: 0.7,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 18,
    overflow: 'hidden',
  },
  bezelTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1.5,
    backgroundColor: 'rgba(245, 222, 165, 0.28)',
  },
  boardOuter: {
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: '#101219',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.18)',
  },
  boardOuterMastery: {
    borderColor: 'rgba(245, 196, 99, 0.85)',
  },
  cellsLayer: {
    ...StyleSheet.absoluteFill,
  },
  gridRow: {
    flexDirection: 'row',
  },
  cellOuter: {
    padding: 2,
  },
  tileWell: {
    flex: 1,
    borderRadius: 8,
    backgroundColor: '#171A23',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderRightWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.5)',
    borderLeftColor: 'rgba(0, 0, 0, 0.35)',
    borderBottomColor: 'rgba(255, 245, 220, 0.07)',
    borderRightColor: 'rgba(255, 245, 220, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tileStoneWall: {
    backgroundColor: '#2B251F',
    borderTopColor: 'rgba(245, 230, 205, 0.18)',
    borderLeftColor: 'rgba(245, 230, 205, 0.1)',
    borderBottomColor: 'rgba(0, 0, 0, 0.65)',
    borderRightColor: 'rgba(0, 0, 0, 0.5)',
  },
  stoneWallInner: {
    ...StyleSheet.absoluteFill,
    margin: 3,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(245, 226, 195, 0.08)',
    backgroundColor: '#241F1A',
  },
  stoneMortarRow: {
    position: 'absolute',
    left: 2,
    right: 2,
    top: '48%',
    height: 1.5,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  stoneMortarSplitTop: {
    position: 'absolute',
    top: 2,
    bottom: '52%',
    left: '50%',
    width: 1.5,
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  stoneMortarSplitBottom: {
    position: 'absolute',
    top: '50%',
    bottom: 2,
    left: '28%',
    width: 1.5,
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  tileCrimson: {
    backgroundColor: '#361018',
    borderTopColor: 'rgba(180, 48, 66, 0.55)',
    borderBottomColor: 'rgba(120, 22, 36, 0.65)',
  },
  tileBreach: {
    backgroundColor: '#45121D',
    borderTopColor: 'rgba(255, 90, 121, 0.5)',
    borderBottomColor: 'rgba(120, 22, 36, 0.7)',
  },
  tileDraftHighlight: {
    backgroundColor: '#232836',
  },
  streetPip: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(241, 197, 114, 0.16)',
  },
  relayFloorRing: {
    width: '62%',
    height: '62%',
    borderRadius: 999,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(92, 225, 230, 0.48)',
    backgroundColor: 'rgba(92, 225, 230, 0.08)',
  },
  relayFloorRingClaimed: {
    borderColor: 'rgba(148, 163, 184, 0.25)',
    backgroundColor: 'transparent',
  },
  bridgeBadge: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bridgeRailTop: {
    position: 'absolute',
    top: 6,
    left: 4,
    right: 4,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(245, 196, 99, 0.72)',
  },
  bridgeRailBottom: {
    position: 'absolute',
    bottom: 6,
    left: 4,
    right: 4,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(245, 196, 99, 0.72)',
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
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: '#FF5A79',
    backgroundColor: 'rgba(255, 77, 109, 0.22)',
  },
  breachHaloFrozen: {
    borderColor: '#5CE1E6',
    backgroundColor: 'rgba(92, 225, 230, 0.2)',
  },
  breachHaloStunned: {
    borderColor: '#C4B5FD',
    backgroundColor: 'rgba(167, 139, 250, 0.22)',
  },
  telegraphOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 90, 121, 0.52)',
    backgroundColor: 'rgba(255, 77, 109, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  telegraphPivoted: {
    borderColor: 'rgba(251, 191, 36, 0.68)',
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
  },
  telegraphDanger: {
    borderWidth: 2,
    borderColor: '#FF4D6D',
    backgroundColor: 'rgba(255, 77, 109, 0.28)',
  },
  toolTargetRing: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: 7,
    borderWidth: 2,
    borderStyle: 'dashed',
    backgroundColor: 'rgba(245, 196, 99, 0.1)',
  },
  bridgeCrossingTargetRing: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: 7,
    borderWidth: 2.2,
    borderStyle: 'dashed',
    borderColor: '#F5C463',
    backgroundColor: 'rgba(245, 196, 99, 0.18)',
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
    borderColor: 'rgba(245, 196, 99, 0.42)',
    borderTopRightRadius: 2,
  },
  secondaryDangerRing: {
    ...StyleSheet.absoluteFill,
    margin: 1,
    borderRadius: 7,
    borderWidth: 1.6,
    borderStyle: 'dashed',
    borderColor: 'rgba(245, 158, 11, 0.78)',
  },
  threatRing: {
    ...StyleSheet.absoluteFill,
    borderRadius: 7,
    borderWidth: 2.2,
    borderColor: '#FF4D6D',
  },
  socketOuterBezel: {
    position: 'absolute',
    borderWidth: 2.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socketShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  jewelCore: {
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cbGlyphTag: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.2,
    borderColor: '#120E0B',
  },
  cbGlyphTagText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    color: '#140F0A',
  },
  inviteHaloRing: {
    position: 'absolute',
    borderWidth: 2.2,
    backgroundColor: 'rgba(245, 196, 99, 0.1)',
  },
  lockBurstRing: {
    position: 'absolute',
    borderWidth: 2,
  },
  bridgeCornerTag: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 5,
    backgroundColor: '#F5C463',
    borderWidth: 1,
    borderColor: '#140F0A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  relayCornerTag: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 5,
    backgroundColor: '#5CE1E6',
    borderWidth: 1,
    borderColor: '#140F0A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  relayCornerTagClaimed: {
    backgroundColor: '#475569',
    opacity: 0.55,
  },
  stunCornerTag: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#7C3AED',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stunCornerText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9,
    color: '#FFFDF5',
  },
  telegraphStepTag: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 4,
    backgroundColor: '#B81D3E',
    borderWidth: 1.2,
    borderColor: '#120E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  telegraphStepTagPivoted: {
    backgroundColor: '#B45309',
  },
  telegraphStepTagDanger: {
    backgroundColor: '#FF3358',
  },
  telegraphStepText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    color: '#FFFBF5',
  },
  draftAnchorHalo: {
    position: 'absolute',
    borderWidth: 2.2,
  },
  draftTipPopRing: {
    position: 'absolute',
    borderWidth: 2,
    backgroundColor: 'rgba(255, 253, 245, 0.14)',
  },
  toolImpactRing: {
    position: 'absolute',
    borderWidth: 2.2,
  },
  surgeSlashGlow: {
    position: 'absolute',
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FF8FA3',
  },
  freezeBoardShimmer: {
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: '#5CE1E6',
    backgroundColor: 'rgba(92, 225, 230, 0.12)',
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
  masteryGlowOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: 'rgba(245, 196, 99, 0.8)',
    backgroundColor: 'rgba(245, 196, 99, 0.09)',
  },
});
