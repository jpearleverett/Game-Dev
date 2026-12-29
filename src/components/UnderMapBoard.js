/**
 * UnderMapBoard - Pack 1 "Alabaster & Rain" Real-Time 3D Pipe Diorama Host.
 *
 * Hosts `<AlabasterUnderMapScene>` (Three.js + expo-gl + DeviceMotion gyroscope)
 * paired with transparent projected 2D accessible tile hit-overlays
 * (`testID="grid-cell-r-c"`), seamless 0/90/180/270-deg rotation drag & tap,
 * and a graceful Alabaster & Rain 2D fallback when WebGL is unavailable (Jest/headless).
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
import Svg, { Circle, Line, Path } from 'react-native-svg';

import AlabasterUnderMapScene, { ALABASTER_PAIR_COLORS } from './three/AlabasterUnderMapScene';
import {
  CELL,
  TOOL_META,
  cellKey,
  getAnchorAt,
  getValidToolTargets,
} from '../utils/underMapGrid';
import * as gridApi from '../utils/underMapGrid';
import { FONTS } from '../constants/typography';

const DIR_ICON = {
  up: 'chevron-up',
  down: 'chevron-down',
  left: 'chevron-left',
  right: 'chevron-right',
};

function getPairAlabasterColor(pair, index) {
  if (typeof index === 'number' && index >= 0 && index < ALABASTER_PAIR_COLORS.length) {
    return ALABASTER_PAIR_COLORS[index];
  }
  return pair?.color || ALABASTER_PAIR_COLORS[0];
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

/**
 * Memoized fallback 2D Alabaster & Rain carved-stone tile for headless/Jest/non-GL.
 */
const FallbackAlabasterTile = React.memo(function FallbackAlabasterTile({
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
  isBumped,
  hasAnchor,
  accessibilityLabel,
  onPressInTile,
  onPressTile,
}) {
  const handlePressIn = useCallback(() => onPressInTile(r, c), [onPressInTile, r, c]);
  const handlePress = useCallback(() => onPressTile(r, c), [onPressTile, r, c]);

  return (
    <Pressable
      testID={`grid-cell-${r}-${c}`}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={handlePressIn}
      onPress={handlePress}
      style={[styles.cellOuter, { width: cellSize, height: cellSize }]}
    >
      <View
        style={[
          styles.tileAlabaster,
          isBlocked && styles.tileAlabasterWall,
          isCrimson && styles.tileCrimson,
          isBreach && styles.tileBreach,
          isInDraft && styles.tileDraftHighlight,
          isBumped && styles.tileBumped,
        ]}
      >
        {cellType === CELL.OPEN && !hasAnchor && !isBridged && !teleDir ? (
          <View style={styles.surveyDot} pointerEvents="none" />
        ) : null}

        {isBlocked ? (
          <View style={styles.stoneArchInner} pointerEvents="none">
            <View style={styles.stoneArchDoor} />
          </View>
        ) : null}

        {isRelay ? (
          <View
            pointerEvents="none"
            style={[styles.relayRing, relayClaimed && styles.relayRingClaimed]}
          />
        ) : null}

        {isBridged ? (
          <View style={styles.bridgeBadge} pointerEvents="none">
            <View style={styles.bridgeRailTop} />
            <View style={styles.bridgeRailBottom} />
            <MaterialCommunityIcons name="bridge" size={12} color="#B88433" />
          </View>
        ) : null}

        {isBreach ? (
          <View style={styles.breachCore} pointerEvents="none">
            <MaterialCommunityIcons
              name={rivalFrozen ? 'snowflake' : isStunned ? 'flash-off' : 'flare'}
              size={Math.max(16, Math.round(cellSize * 0.36))}
              color={rivalFrozen ? '#38BDF8' : isStunned ? '#A78BFA' : '#F87171'}
            />
          </View>
        ) : null}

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
              color={teleWillClaim ? '#FDFBF7' : isPreviewPivoted ? '#B45309' : '#B22A2A'}
            />
          </View>
        ) : null}

        {toolHighlightMode === 'bridge-crossing' ? (
          <View
            testID={`bridge-crossing-target-${r}-${c}`}
            pointerEvents="none"
            style={styles.bridgeCrossingTargetRing}
          >
            <MaterialCommunityIcons name="bridge" size={11} color="#A57519" />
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
            style={[styles.toolTargetRing, { borderColor: toolColor || '#C89228' }]}
          />
        ) : null}

        {showDangerHalo ? (
          <View testID={`danger-halo-${r}-${c}`} pointerEvents="none" style={styles.dangerRing} />
        ) : null}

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
  stageWidth = null,
  stageHeight = null,
  fullScreen = false,
  cameraQuarterTurn = 0,
  colorBlindMode = false,
  reducedMotion = false,
  celebrateMastery = false,
  previewTelegraph = null,
  lockedPulsePairId = null,
  containedPulse = false,
  toolImpact = null,
  crimsonSurge = null,
  blockedAnchorCells = [],
  blockedBumpCell = null,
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

  const [projectedCells, setProjectedCells] = useState(null);
  const has3DProjection = Boolean(projectedCells && Object.keys(projectedCells).length > 0);
  const stageW = stageWidth || boardSize;
  const stageH = stageHeight || Math.round(boardSize * 1.04);
  const fallbackCellSize = boardSize / Math.max(1, size);

  const containerRef = useRef(null);
  const boundsRef = useRef({ x: 0, y: 0, w: stageW, h: stageH });
  const touchOriginRef = useRef(null);
  const draggingRef = useRef(false);
  const lastDragCellRef = useRef(null);

  const latestRef = useRef({
    puzzle,
    projectedCells,
    size,
    activeTool,
    onStartDrag,
    onDragEnter,
    onEndDrag,
    onCellTap,
    onInspectAnchor,
  });
  latestRef.current = {
    puzzle,
    projectedCells,
    size,
    activeTool,
    onStartDrag,
    onDragEnter,
    onEndDrag,
    onCellTap,
    onInspectAnchor,
  };

  // Native-driver subtle FX animations for freeze shimmer / tool impact / surge overlay
  const impactAnim = useRef(new Animated.Value(0)).current;
  const surgeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!toolImpact) {
      impactAnim.setValue(0);
      return undefined;
    }
    if (reducedMotion) {
      impactAnim.setValue(0.6);
      return undefined;
    }
    impactAnim.setValue(0);
    const anim = Animated.timing(impactAnim, {
      toValue: 1,
      duration: toolImpact.toolId === 'freeze' ? 400 : 340,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [impactAnim, reducedMotion, toolImpact]);

  useEffect(() => {
    if (!crimsonSurge) {
      surgeAnim.setValue(0);
      return undefined;
    }
    if (reducedMotion) {
      surgeAnim.setValue(0.6);
      return undefined;
    }
    surgeAnim.setValue(0);
    const anim = Animated.timing(surgeAnim, {
      toValue: 1,
      duration: 460,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [crimsonSurge, reducedMotion, surgeAnim]);

  const measureContainer = useCallback(() => {
    const node = containerRef.current;
    if (!node) return;
    if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
      const rect = node.getBoundingClientRect();
      boundsRef.current = { x: rect.left, y: rect.top, w: rect.width || stageW, h: rect.height || stageH };
      return;
    }
    if (typeof node.measureInWindow === 'function') {
      node.measureInWindow((x, y, w, h) => {
        if (Number.isFinite(x) && Number.isFinite(y) && w > 0 && h > 0) {
          boundsRef.current = { x, y, w, h };
        }
      });
    }
  }, [stageH, stageW]);

  // Nearest-cell hit lookup works seamlessly for BOTH 3D projected isometric cells AND 2D fallback!
  const pointToCell = useCallback((pageX, pageY) => {
    const b = boundsRef.current;
    const { projectedCells: proj, size: s } = latestRef.current;
    if (!b || !b.w || !b.h) return null;
    const relX = pageX - b.x;
    const relY = pageY - b.y;
    if (relX < -12 || relY < -12 || relX > b.w + 12 || relY > b.h + 12) return null;

    if (proj && Object.keys(proj).length > 0) {
      let best = null;
      let bestDistSq = Infinity;
      const entries = Object.values(proj);
      for (let i = 0; i < entries.length; i += 1) {
        const pt = entries[i];
        const dx = relX - pt.x;
        const dy = relY - pt.y;
        const dSq = dx * dx + dy * dy;
        const maxR = (pt.hitSize || 42) * 0.78;
        if (dSq < bestDistSq && dSq <= maxR * maxR) {
          bestDistSq = dSq;
          best = { r: pt.r, c: pt.c };
        }
      }
      return best;
    }

    if (relX < 0 || relY < 0 || relX >= b.w || relY >= b.h) return null;
    const c = Math.floor((relX / b.w) * s);
    const r = Math.floor((relY / b.h) * s);
    if (r < 0 || c < 0 || r >= s || c >= s) return null;
    return { r, c };
  }, []);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_evt, gs) => {
      if (latestRef.current.activeTool) return false;
      return Math.abs(gs.dx) > 6 || Math.abs(gs.dy) > 6;
    },
    onPanResponderGrant: (evt) => {
      measureContainer();
      draggingRef.current = true;
      const origin = touchOriginRef.current || pointToCell(evt.nativeEvent.pageX, evt.nativeEvent.pageY);
      if (origin) {
        lastDragCellRef.current = cellKey(origin.r, origin.c);
        latestRef.current.onStartDrag?.(origin.r, origin.c);
      }
    },
    onPanResponderMove: (evt) => {
      const cell = pointToCell(evt.nativeEvent.pageX, evt.nativeEvent.pageY);
      if (!cell) return;
      const ck = cellKey(cell.r, cell.c);
      if (ck === lastDragCellRef.current) return;
      if (!draggingRef.current) {
        draggingRef.current = true;
        const startCell = touchOriginRef.current || cell;
        latestRef.current.onStartDrag?.(startCell.r, startCell.c);
        lastDragCellRef.current = cellKey(startCell.r, startCell.c);
        if (ck === lastDragCellRef.current) return;
      }
      lastDragCellRef.current = ck;
      latestRef.current.onDragEnter?.(cell.r, cell.c);
    },
    onPanResponderRelease: () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        lastDragCellRef.current = null;
        touchOriginRef.current = null;
        latestRef.current.onEndDrag?.();
      }
    },
    onPanResponderTerminate: () => {
      draggingRef.current = false;
      lastDragCellRef.current = null;
      touchOriginRef.current = null;
      latestRef.current.onEndDrag?.();
    },
  }), [measureContainer, pointToCell]);

  const handlePressInTile = useCallback((r, c) => {
    draggingRef.current = false;
    measureContainer();
    touchOriginRef.current = { r, c };
    const { puzzle: curPuzzle, activeTool: curTool, onInspectAnchor: inspectFn } = latestRef.current;
    if (!curTool) {
      const info = getAnchorAt(curPuzzle, r, c);
      if (info) inspectFn?.(info);
    }
  }, [measureContainer]);

  const handlePressTile = useCallback((r, c) => {
    if (draggingRef.current) return;
    latestRef.current.onCellTap?.(r, c);
  }, []);

  // Precomputed lookup maps
  const pairColorById = useMemo(() => {
    const map = {};
    pairs.forEach((p, idx) => { map[p.pairId] = getPairAlabasterColor(p, idx); });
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
        bt.steps.forEach((s, idx) => combined.push({ ...s, order: s.order || idx + 1 }));
      });
      return combined;
    }
    return (effectiveTelegraph?.steps || []).map((s, idx) => ({ ...s, order: s.order || idx + 1 }));
  }, [effectiveTelegraph]);

  const telegraphStepByKey = useMemo(() => {
    const map = {};
    telegraphSteps.forEach((s) => {
      if (s?.key && !map[s.key]) map[s.key] = s;
    });
    return map;
  }, [telegraphSteps]);

  const threatenedPairIdSet = useMemo(() => {
    const set = new Set();
    if (effectiveTelegraph?.willClaimPairId) set.add(effectiveTelegraph.willClaimPairId);
    (effectiveTelegraph?.threatenedPairIds || []).forEach((id) => { if (id) set.add(id); });
    telegraphSteps.forEach((s) => { if (s.willClaimPairId) set.add(s.willClaimPairId); });
    return set;
  }, [effectiveTelegraph, telegraphSteps]);

  const dangerLandmarkKeySet = useMemo(() => {
    const set = new Set();
    (effectiveTelegraph?.dangerLandmarkKeys || []).forEach((k) => set.add(k));
    return set;
  }, [effectiveTelegraph]);

  const validTargets = useMemo(() => getValidToolTargets(puzzle, activeTool), [puzzle, activeTool]);
  const bridgeCandidates = useMemo(() => {
    if (activeTool !== 'bridge' || typeof gridApi.getBridgeCandidateClasses !== 'function') return null;
    const res = gridApi.getBridgeCandidateClasses(puzzle);
    if (!res) return null;
    return {
      crossingSet: new Set(res.crossingTargets || []),
      openSet: new Set(res.openTargets || []),
    };
  }, [puzzle, activeTool]);
  const toolColor = activeTool ? (TOOL_META[activeTool]?.color || '#C89228') : null;

  const draftCellSet = useMemo(() => {
    const s = new Set();
    (draft?.path || []).forEach((pt) => s.add(cellKey(pt.r, pt.c)));
    return s;
  }, [draft]);

  const bumpKey = blockedBumpCell ? cellKey(blockedBumpCell.r, blockedBumpCell.c) : null;
  const lockedCount = Object.keys(lockedPaths).length;
  const hasBreach = Array.isArray(puzzle.breaches) && puzzle.breaches.length > 0;
  const showFirstMoveInvite = lockedCount === 0 && !draft && pairs.length > 0 && (progressionTier === 1 || !hasBreach);

  const cellAccessibilityLabel = useCallback((r, c, cellType, anchorInfo, isBridged) => {
    const pair = anchorInfo?.pair;
    if (anchorInfo && pair) {
      return `Row ${r + 1} column ${c + 1}, ${anchorInfo.end === 'a' ? pair.aLabel : pair.bLabel}, pair ${pair.glyph}`;
    }
    if (cellType === CELL.BREACH) return `Row ${r + 1} column ${c + 1}, crimson breach`;
    if (cellType === CELL.BLOCKED) return `Row ${r + 1} column ${c + 1}, alabaster tower`;
    if (isBridged) return `Row ${r + 1} column ${c + 1}, bridge overpass`;
    if (cellType === CELL.RELAY) return `Row ${r + 1} column ${c + 1}, signal relay`;
    if (cellType === CELL.CRIMSON) return `Row ${r + 1} column ${c + 1}, crimson ink`;
    return `Row ${r + 1} column ${c + 1}, alabaster courtyard`;
  }, []);

  // Graceful 2D Alabaster & Rain fallback rendered automatically when WebGL is unavailable (e.g. Jest)
  const fallback2DBoard = useMemo(() => {
    const medallionSize = Math.max(28, Math.round(fallbackCellSize * 0.7) - (size >= 7 ? 2 : 0));
    const iconSize = Math.max(14, Math.round(medallionSize * 0.5));
    const strokeOuter = Math.max(13, Math.min(18, fallbackCellSize * 0.28));
    const strokeMain = Math.max(7, Math.min(9.5, fallbackCellSize * 0.15));

    return (
      <View style={styles.fallbackFrame}>
        <View
          testID="board-cartography-underlay"
          style={[
            styles.fallbackBoard,
            celebrateMastery && styles.fallbackBoardMastery,
            { width: boardSize, height: boardSize },
          ]}
        >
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
                  const isBridged = Boolean(bridges[k]);

                  let toolHighlightMode = 'none';
                  if (validTargets.has(k)) {
                    if (activeTool === 'bridge' && bridgeCandidates) {
                      if (bridgeCandidates.crossingSet.has(k)) toolHighlightMode = 'bridge-crossing';
                      else if (bridgeCandidates.openSet.has(k)) toolHighlightMode = 'bridge-open';
                    } else {
                      toolHighlightMode = 'tool';
                    }
                  }

                  return (
                    <FallbackAlabasterTile
                      key={k}
                      r={r}
                      c={c}
                      cellSize={fallbackCellSize}
                      cellType={cellType}
                      isInDraft={draftCellSet.has(k)}
                      isBridged={isBridged}
                      isRelay={cellType === CELL.RELAY}
                      relayClaimed={Boolean(claimedRelays[k])}
                      isBlocked={cellType === CELL.BLOCKED}
                      isBreach={cellType === CELL.BREACH}
                      isCrimson={cellType === CELL.CRIMSON}
                      isStunned={cellType === CELL.BREACH && Number(stunnedBreaches?.[k] || 0) > 0}
                      rivalFrozen={rivalFrozenTurns > 0}
                      teleDir={teleStep ? teleStep.dir : null}
                      teleWillClaim={Boolean(teleStep?.willClaimPairId)}
                      isPreviewPivoted={isPreviewPivoted}
                      toolHighlightMode={toolHighlightMode}
                      toolColor={toolColor}
                      showDangerHalo={showDangerHalo}
                      showThreatRing={pairThreatened}
                      isBumped={bumpKey === k}
                      hasAnchor={Boolean(anchorInfo)}
                      accessibilityLabel={cellAccessibilityLabel(r, c, cellType, anchorInfo, isBridged)}
                      onPressInTile={handlePressInTile}
                      onPressTile={handlePressTile}
                    />
                  );
                })}
              </View>
            ))}
          </View>

          {/* Liquid-light canal pipes */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Svg width={boardSize} height={boardSize}>
              {Object.entries(lockedPaths).map(([pairId, pts]) => {
                const color = pairColorById[pairId] || ALABASTER_PAIR_COLORS[0];
                const d = buildPathD(pts, fallbackCellSize);
                if (!d) return null;
                return (
                  <React.Fragment key={`fb-locked-${pairId}`}>
                    <Path d={d} stroke={color} strokeWidth={strokeOuter} strokeOpacity={0.34} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    <Path d={d} stroke={color} strokeWidth={strokeMain} strokeOpacity={0.96} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    <Path d={d} stroke="#FFFDF6" strokeWidth={2} strokeOpacity={0.62} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  </React.Fragment>
                );
              })}
              {draft && draft.path && draft.path.length >= 2 ? (() => {
                const color = pairColorById[draft.pairId] || ALABASTER_PAIR_COLORS[0];
                const d = buildPathD(draft.path, fallbackCellSize);
                return (
                  <>
                    <Path d={d} stroke={color} strokeWidth={strokeOuter} strokeOpacity={0.38} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    <Path d={d} stroke={color} strokeWidth={strokeMain} strokeOpacity={0.96} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    <Path d={d} stroke="#FFFFFF" strokeWidth={2} strokeOpacity={0.7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  </>
                );
              })() : null}
            </Svg>
          </View>

          {/* Sculpted Alabaster Socket Nodes */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {pairs.map((pair, pIdx) => {
              const color = getPairAlabasterColor(pair, pIdx);
              const locked = Boolean(lockedPaths[pair.pairId]);
              const claimed = Boolean(claimedByRival[pair.pairId]);
              const icon = pair.pairIcon || pair.aIcon || pair.bIcon || 'compass-outline';
              return [
                { end: 'a', pos: pair.a },
                { end: 'b', pos: pair.b },
              ].map(({ end, pos }) => {
                if (!pos) return null;
                const cx = (pos.c + 0.5) * fallbackCellSize;
                const cy = (pos.r + 0.5) * fallbackCellSize;
                return (
                  <React.Fragment key={`fb-node-${pair.pairId}-${end}`}>
                    {showFirstMoveInvite && pIdx === 0 ? (
                      <View
                        testID={end === 'a' ? 'tier1-invite-halo' : `tier1-invite-halo-${end}`}
                        style={[
                          styles.inviteRingFallback,
                          {
                            width: medallionSize + 10,
                            height: medallionSize + 10,
                            borderRadius: (medallionSize + 10) / 2,
                            left: cx - (medallionSize + 10) / 2,
                            top: cy - (medallionSize + 10) / 2,
                            borderColor: color,
                          },
                        ]}
                      />
                    ) : null}
                    <View
                      style={[
                        styles.fallbackSocket,
                        {
                          width: medallionSize,
                          height: medallionSize,
                          borderRadius: medallionSize / 2,
                          left: cx - medallionSize / 2,
                          top: cy - medallionSize / 2,
                          borderColor: claimed ? '#B22A2A' : color,
                          backgroundColor: claimed ? '#FBEAEA' : locked ? color : '#FDFBF7',
                        },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={claimed ? 'close-thick' : icon}
                        size={iconSize}
                        color={claimed ? '#B22A2A' : locked ? '#1F2224' : '#394A5A'}
                      />
                      {colorBlindMode ? (
                        <View style={[styles.cbTag, { backgroundColor: claimed ? '#B22A2A' : color }]}>
                          <Text style={styles.cbTagText}>{pair.glyph}</Text>
                        </View>
                      ) : null}
                    </View>
                  </React.Fragment>
                );
              });
            })}
          </View>
        </View>
      </View>
    );
  }, [
    activeTool,
    anchorByKey,
    boardSize,
    bridgeCandidates,
    bridges,
    bumpKey,
    celebrateMastery,
    cellAccessibilityLabel,
    cells,
    claimedByRival,
    claimedRelays,
    colorBlindMode,
    dangerLandmarkKeySet,
    draft,
    draftCellSet,
    fallbackCellSize,
    handlePressInTile,
    handlePressTile,
    isPreviewPivoted,
    lockedPaths,
    pairColorById,
    pairs,
    rivalFrozenTurns,
    showFirstMoveInvite,
    size,
    stunnedBreaches,
    telegraphStepByKey,
    threatenedPairIdSet,
    toolColor,
    validTargets,
  ]);

  const impactOpacity = impactAnim.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.95, 0.85, 0] });
  const impactScale = impactAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.6] });
  const surgeOpacity = surgeAnim.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.92, 0.82, 0] });

  return (
    <View
      ref={containerRef}
      onLayout={() => setTimeout(measureContainer, 40)}
      style={[
        styles.stageContainer,
        fullScreen ? StyleSheet.absoluteFill : { width: stageW, height: stageH },
      ]}
      {...panResponder.panHandlers}
    >
      {/* Real-Time Three.js 3D Alabaster Diorama */}
      <View style={StyleSheet.absoluteFill} pointerEvents={has3DProjection ? 'auto' : 'none'}>
        <AlabasterUnderMapScene
          puzzle={puzzle}
          cameraQuarterTurn={cameraQuarterTurn}
          colorBlindMode={colorBlindMode}
          reducedMotion={reducedMotion}
          celebrateMastery={celebrateMastery}
          previewTelegraph={previewTelegraph}
          lockedPulsePairId={lockedPulsePairId}
          toolImpact={toolImpact}
          crimsonSurge={crimsonSurge}
          blockedAnchorCells={blockedAnchorCells}
          blockedBumpCell={blockedBumpCell}
          onStartDrag={onStartDrag}
          onDragEnter={onDragEnter}
          onEndDrag={onEndDrag}
          onCellTap={onCellTap}
          onInspectAnchor={onInspectAnchor}
          onProjectedCells={setProjectedCells}
        />
      </View>

      {/* Instant Alabaster 2D Stand-In until 3D frame 1 projects (handles Jest / non-WebGL / zero-flash boot!) */}
      {!has3DProjection ? fallback2DBoard : null}

      {/* Transparent 3D->2D Projected Accessible Tile Hit Overlays (when live 3D is active!) */}
      {has3DProjection ? (
        <View testID="board-cartography-underlay" style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {Object.values(projectedCells).map((pt) => {
            const k = cellKey(pt.r, pt.c);
            const cellType = cells?.[pt.r]?.[pt.c];
            const anchorInfo = anchorByKey[k] || null;
            const isBridged = Boolean(bridges[k]);
            const hitSz = Math.max(30, Math.round(pt.hitSize || 40));
            return (
              <Pressable
                key={`proj-${k}`}
                testID={`grid-cell-${pt.r}-${pt.c}`}
                accessibilityRole="button"
                accessibilityLabel={cellAccessibilityLabel(pt.r, pt.c, cellType, anchorInfo, isBridged)}
                onPressIn={() => handlePressInTile(pt.r, pt.c)}
                onPress={() => handlePressTile(pt.r, pt.c)}
                style={[
                  styles.projectedHitTarget,
                  {
                    width: hitSz,
                    height: hitSz,
                    borderRadius: hitSz / 2,
                    left: pt.x - hitSz / 2,
                    top: pt.y - hitSz / 2,
                  },
                ]}
              />
            );
          })}
        </View>
      ) : null}

      {/* Lightweight Non-Blocking Visual Feedback Overlays (Freeze Shimmer, Tool Burst, Surge, Deadlock Halos, Victory Glow) */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {has3DProjection && showFirstMoveInvite && pairs[0]?.a ? (() => {
          const p = projectedCells[cellKey(pairs[0].a.r, pairs[0].a.c)];
          if (!p) return null;
          const sz = Math.max(38, Math.round((p.hitSize || 42) * 1.05));
          return (
            <View
              testID="tier1-invite-halo"
              style={[
                styles.inviteRingFallback,
                {
                  width: sz,
                  height: sz,
                  borderRadius: sz / 2,
                  left: p.x - sz / 2,
                  top: p.y - sz / 2,
                  borderColor: '#F2C249',
                },
              ]}
            />
          );
        })() : null}

        {Array.isArray(blockedAnchorCells) && blockedAnchorCells.length > 0 ? blockedAnchorCells.map((ba) => {
          if (!ba || ba.r == null || ba.c == null) return null;
          const p = has3DProjection ? projectedCells[cellKey(ba.r, ba.c)] : null;
          const cx = p ? p.x : (ba.c + 0.5) * fallbackCellSize;
          const cy = p ? p.y : (ba.r + 0.5) * fallbackCellSize;
          const sz = p ? Math.round((p.hitSize || 42) * 0.96) : Math.round(fallbackCellSize * 0.92);
          return (
            <View
              key={`dl-halo-${ba.r}-${ba.c}`}
              testID={`deadlock-anchor-halo-${ba.r}-${ba.c}`}
              style={[
                styles.deadlockHalo,
                {
                  width: sz,
                  height: sz,
                  borderRadius: 10,
                  left: cx - sz / 2,
                  top: cy - sz / 2,
                },
              ]}
            />
          );
        }) : null}

        {toolImpact && toolImpact.toolId === 'freeze' ? (
          <Animated.View
            testID="freeze-board-shimmer"
            style={[styles.freezeShimmer, { opacity: impactOpacity }]}
          />
        ) : null}

        {toolImpact && Array.isArray(toolImpact.cells) ? toolImpact.cells.map((pt, idx) => {
          const p = has3DProjection ? projectedCells[cellKey(pt.r, pt.c)] : null;
          const cx = p ? p.x : (pt.c + 0.5) * fallbackCellSize;
          const cy = p ? p.y : (pt.r + 0.5) * fallbackCellSize;
          const sz = p ? Math.round((p.hitSize || 42) * 1.1) : Math.round(fallbackCellSize * 0.92);
          const color = toolImpact.toolId === 'freeze'
            ? '#44E2D9'
            : toolImpact.toolId === 'purge'
              ? '#3EC48E'
              : '#F2C249';
          return (
            <Animated.View
              key={`imp-${toolImpact.key || 0}-${idx}`}
              testID={idx === 0 ? 'tool-impact-ring' : `tool-impact-ring-${idx}`}
              style={[
                styles.fxRing,
                {
                  width: sz,
                  height: sz,
                  borderRadius: sz / 2,
                  left: cx - sz / 2,
                  top: cy - sz / 2,
                  borderColor: color,
                  opacity: impactOpacity,
                  transform: [{ scale: impactScale }],
                },
              ]}
            />
          );
        }) : null}

        {crimsonSurge && Array.isArray(crimsonSurge.cells) ? crimsonSurge.cells.map((pt, idx) => {
          const p = has3DProjection ? projectedCells[cellKey(pt.r, pt.c)] : null;
          const cx = p ? p.x : (pt.c + 0.5) * fallbackCellSize;
          const cy = p ? p.y : (pt.r + 0.5) * fallbackCellSize;
          const sz = p ? Math.round((p.hitSize || 42) * 1.05) : Math.round(fallbackCellSize * 0.92);
          return (
            <Animated.View
              key={`srg-${crimsonSurge.key || 0}-${idx}`}
              testID={idx === 0 ? 'crimson-surge-fx' : `crimson-surge-fx-${idx}`}
              style={[
                styles.fxRing,
                {
                  width: sz,
                  height: sz,
                  borderRadius: sz / 2,
                  left: cx - sz / 2,
                  top: cy - sz / 2,
                  borderColor: '#C93B3B',
                  backgroundColor: 'rgba(178, 42, 42, 0.24)',
                  opacity: surgeOpacity,
                },
              ]}
            />
          );
        }) : null}

        {celebrateMastery ? (
          <View testID="board-mastery-glow" style={styles.victoryAura} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stageContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectedHitTarget: {
    position: 'absolute',
    backgroundColor: 'transparent',
  },
  fallbackFrame: {
    padding: 8,
    borderRadius: 22,
    backgroundColor: '#E5DCCB',
    borderWidth: 1.5,
    borderColor: 'rgba(253, 251, 247, 0.72)',
    shadowColor: '#1E2B36',
    shadowOpacity: 0.28,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  fallbackBoard: {
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: '#CFC4B2',
  },
  fallbackBoardMastery: {
    borderWidth: 2,
    borderColor: '#F2C249',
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
  tileAlabaster: {
    flex: 1,
    borderRadius: 8,
    backgroundColor: '#EFE8DC',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderBottomWidth: 1.5,
    borderRightWidth: 1,
    borderTopColor: '#FAF6EE',
    borderLeftColor: '#F6F1E7',
    borderBottomColor: '#BEB29E',
    borderRightColor: '#C7BBA7',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tileAlabasterWall: {
    backgroundColor: '#D6CCBC',
    borderTopColor: '#F3ECE0',
    borderBottomColor: '#9E9382',
  },
  stoneArchInner: {
    width: '66%',
    height: '66%',
    borderRadius: 6,
    backgroundColor: '#E4DAC8',
    borderWidth: 1,
    borderColor: '#B3A795',
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  stoneArchDoor: {
    width: '46%',
    height: '62%',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    backgroundColor: '#48596A',
  },
  tileCrimson: {
    backgroundColor: '#4B1F28',
    borderTopColor: '#7A2D3B',
    borderBottomColor: '#2B1016',
  },
  tileBreach: {
    backgroundColor: '#3B151D',
    borderTopColor: '#B22A2A',
    borderBottomColor: '#220B10',
  },
  tileDraftHighlight: {
    backgroundColor: '#FAF4E6',
  },
  tileBumped: {
    backgroundColor: '#F5C2C2',
    borderColor: '#B22A2A',
  },
  surveyDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(130, 120, 105, 0.36)',
  },
  relayRing: {
    width: '58%',
    height: '58%',
    borderRadius: 999,
    borderWidth: 1.6,
    borderStyle: 'dashed',
    borderColor: '#2B8F8A',
    backgroundColor: 'rgba(68, 226, 217, 0.14)',
  },
  relayRingClaimed: {
    borderColor: '#C89228',
    backgroundColor: 'rgba(242, 194, 73, 0.24)',
  },
  bridgeBadge: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bridgeRailTop: {
    position: 'absolute',
    top: 5,
    left: 4,
    right: 4,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#C89228',
  },
  bridgeRailBottom: {
    position: 'absolute',
    bottom: 5,
    left: 4,
    right: 4,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#C89228',
  },
  breachCore: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  telegraphOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: 'rgba(178, 42, 42, 0.55)',
    backgroundColor: 'rgba(178, 42, 42, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  telegraphPivoted: {
    borderColor: 'rgba(180, 83, 9, 0.7)',
    backgroundColor: 'rgba(242, 194, 73, 0.18)',
  },
  telegraphDanger: {
    borderWidth: 2,
    borderColor: '#B22A2A',
    backgroundColor: 'rgba(178, 42, 42, 0.34)',
  },
  toolTargetRing: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: 7,
    borderWidth: 2,
    borderStyle: 'dashed',
  },
  bridgeCrossingTargetRing: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    borderRadius: 7,
    borderWidth: 2.2,
    borderStyle: 'dashed',
    borderColor: '#C89228',
    backgroundColor: 'rgba(242, 194, 73, 0.24)',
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
    borderColor: 'rgba(165, 117, 25, 0.5)',
    borderTopRightRadius: 2,
  },
  dangerRing: {
    ...StyleSheet.absoluteFill,
    margin: 1,
    borderRadius: 7,
    borderWidth: 1.8,
    borderStyle: 'dashed',
    borderColor: '#C89228',
  },
  threatRing: {
    ...StyleSheet.absoluteFill,
    borderRadius: 7,
    borderWidth: 2.2,
    borderColor: '#B22A2A',
  },
  fallbackSocket: {
    position: 'absolute',
    borderWidth: 2.2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1F2224',
    shadowOpacity: 0.16,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  cbTag: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FDFBF7',
  },
  cbTagText: {
    fontFamily: FONTS.monoBold,
    fontSize: 8.5,
    color: '#1F2224',
  },
  inviteRingFallback: {
    position: 'absolute',
    borderWidth: 2.2,
    backgroundColor: 'rgba(242, 194, 73, 0.14)',
  },
  deadlockHalo: {
    position: 'absolute',
    borderWidth: 2.4,
    borderStyle: 'dashed',
    borderColor: '#D97706',
    backgroundColor: 'rgba(178, 42, 42, 0.18)',
  },
  freezeShimmer: {
    ...StyleSheet.absoluteFill,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: '#44E2D9',
    backgroundColor: 'rgba(68, 226, 217, 0.12)',
  },
  fxRing: {
    position: 'absolute',
    borderWidth: 2.4,
  },
  victoryAura: {
    ...StyleSheet.absoluteFill,
    borderRadius: 18,
    borderWidth: 2.5,
    borderColor: 'rgba(242, 194, 73, 0.72)',
    backgroundColor: 'rgba(242, 194, 73, 0.08)',
  },
});
