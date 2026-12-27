import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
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
const START_KEY = '0,0';
const END_KEY = '2,2';
const BARRICADE_KEY = '1,1';

const cellKey = (r, c) => `${r},${c}`;
const isAdjacent = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
const isEndpointKey = (k) => k === START_KEY || k === END_KEY;

function isCompletePath(path) {
  if (!Array.isArray(path) || path.length < 3) return false;
  const first = cellKey(path[0][0], path[0][1]);
  const last = cellKey(path[path.length - 1][0], path[path.length - 1][1]);
  return (first === START_KEY && last === END_KEY) || (first === END_KEY && last === START_KEY);
}

/**
 * First-90-second inline 3x3 ley-line calibration micro-board for Case 001A Scene 2.
 * Non-blocking and self-contained: supports both smooth drag and tap-to-step routing
 * from Pair A (Cold Wax at 0,0) to Pair A (Silver Ink at 2,2) around the sealed center (1,1).
 */
export default function SealMicroMap({
  reducedMotion = false,
  onComplete = null,
  onSkip = null,
}) {
  const audio = useAudioOptional?.();
  const [path, setPath] = useState([]);
  const [solved, setSolved] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [hint, setHint] = useState('');

  const boardRef = useRef(null);
  const boardOriginRef = useRef({ x: 0, y: 0 });
  const pathRef = useRef(path);
  const solvedRef = useRef(solved);
  pathRef.current = path;
  solvedRef.current = solved;

  const shimmerAnim = useRef(new Animated.Value(0)).current;

  const triggerSolved = useCallback((finalPath) => {
    setPath(finalPath);
    setSolved(true);
    setHint('');
    (haptics.triggerSuccess || haptics.notificationHaptic)?.();
    (audio?.playSuccess || audio?.playSelect)?.();
    onComplete?.();

    if (!reducedMotion) {
      shimmerAnim.setValue(0);
      Animated.sequence([
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 360,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(shimmerAnim, {
          toValue: 0.35,
          duration: 420,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      shimmerAnim.setValue(0.35);
    }
  }, [audio, onComplete, reducedMotion, shimmerAnim]);

  useEffect(() => () => {
    shimmerAnim.stopAnimation();
  }, [shimmerAnim]);

  const stepToCell = useCallback((r, c, { fromDrag = false } = {}) => {
    if (solvedRef.current) return;
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return;

    const k = cellKey(r, c);
    if (k === BARRICADE_KEY) {
      if (!fromDrag) {
        (haptics.triggerLight || haptics.impactHaptic)?.();
        setHint('The center block is sealed. Route around it.');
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
      // Forgiving starter: tapping an open tile right beside (0,0) anchors from (0,0)
      if (!fromDrag && isAdjacent([0, 0], [r, c])) {
        (haptics.triggerLight || haptics.impactHaptic)?.();
        audio?.playSelect?.();
        setPath([[0, 0], [r, c]]);
        setHint('');
        return;
      }
      if (!fromDrag) {
        setHint('Start from A (Cold Wax) or A (Silver Ink).');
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
  }, [audio, triggerSolved]);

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

  const panResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_evt, gs) => !solvedRef.current && (Math.abs(gs.dx) > 6 || Math.abs(gs.dy) > 6),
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

  // Build glowing neon connector segments between consecutive path cells (pure RN Views, zero SVG mock issues)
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

  return (
    <View
      testID="seal-micro-map"
      style={[styles.card, solved && styles.cardSolved]}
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
            name={solved ? 'check-decagram' : 'compass-outline'}
            size={15}
            color={solved ? COLORS.amberLight : COLORS.underCyan}
          />
          <Text style={[styles.kicker, solved && styles.kickerSolved]}>
            {solved ? 'LEY-LINE CALIBRATED' : 'CALIBRATE THE SEAL · 3×3'}
          </Text>
        </View>

        {!solved ? (
          <Pressable
            onPress={() => {
              setSkipped(true);
              onSkip?.();
            }}
            hitSlop={8}
            style={({ pressed }) => [styles.skipBtn, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel="Skip ley-line calibration"
          >
            <Text style={styles.skipText}>Skip ›</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={[styles.instruction, solved && styles.instructionSolved]}>
        {solved
          ? '✦ FIRST LEY-LINE SEALED · The Under-Map awakens! Pin colored clues as you read to charge tactical tools for the full grid.'
          : 'Drag or tap from A (Cold Wax) to A (Silver Ink) around the sealed center.'}
      </Text>

      <View
        ref={boardRef}
        onLayout={measureBoard}
        style={[styles.board, solved && styles.boardSolved]}
        {...panResponder.panHandlers}
      >
        {/* Neon trail layer */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {pathSegments.map((seg) => (
            <React.Fragment key={seg.key}>
              <View
                style={[
                  styles.trailGlow,
                  {
                    backgroundColor: glowColor,
                    left: seg.isHoriz ? seg.left - 7 : seg.left - 7,
                    top: seg.isHoriz ? seg.top - 7 : seg.top - 7,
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
                    left: seg.isHoriz ? seg.left - 2.5 : seg.left - 2.5,
                    top: seg.isHoriz ? seg.top - 2.5 : seg.top - 2.5,
                    width: seg.isHoriz ? seg.length + 5 : 5,
                    height: seg.isHoriz ? 5 : seg.length + 5,
                  },
                ]}
              />
            </React.Fragment>
          ))}
        </View>

        {[0, 1, 2].map((r) => (
          <View key={r} style={styles.row}>
            {[0, 1, 2].map((c) => {
              const k = cellKey(r, c);
              const isStart = k === START_KEY;
              const isEnd = k === END_KEY;
              const isBarricade = k === BARRICADE_KEY;
              const inPath = pathKeys.has(k);
              const isTip = !solved && tipKey === k;

              return (
                <Pressable
                  key={k}
                  testID={`micro-cell-${r}-${c}`}
                  onPress={() => stepToCell(r, c)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isStart
                      ? 'Landmark A Cold Wax'
                      : isEnd
                        ? 'Landmark A Silver Ink'
                        : isBarricade
                          ? 'Sealed center barricade'
                          : `Street tile row ${r + 1} column ${c + 1}`
                  }
                  style={[
                    styles.cell,
                    isBarricade && styles.cellBarricade,
                    inPath && !isStart && !isEnd && styles.cellLit,
                    inPath && solved && styles.cellSolved,
                    isTip && styles.cellTip,
                  ]}
                >
                  {isStart || isEnd ? (
                    <View style={[styles.endpointBadge, (inPath || solved) && styles.endpointBadgeActive]}>
                      <Text style={styles.endpointLetter}>A</Text>
                      <Text style={styles.endpointCaption} numberOfLines={1}>
                        {isStart ? 'Cold Wax' : 'Silver Ink'}
                      </Text>
                    </View>
                  ) : isBarricade ? (
                    <View style={styles.barricadeInner}>
                      <MaterialCommunityIcons name="close-octagon-outline" size={18} color="#94A3B8" />
                      <Text style={styles.barricadeText}>SEALED</Text>
                    </View>
                  ) : inPath ? (
                    <View style={[styles.pathDot, { backgroundColor: lineColor }]} />
                  ) : (
                    <View style={styles.openDot} />
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {hint && !solved ? (
        <Text style={styles.hintText}>{hint}</Text>
      ) : null}
    </View>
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
    borderColor: 'rgba(212, 168, 87, 0.62)',
    backgroundColor: '#171412',
  },
  solvedShimmer: {
    backgroundColor: 'rgba(212, 168, 87, 0.14)',
  },
  headerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kickerWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.6,
    color: COLORS.underCyan,
    overflow: 'visible',
  },
  kickerSolved: {
    color: COLORS.amberLight,
  },
  skipBtn: {
    minHeight: 32,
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
  boardSolved: {
    borderColor: 'rgba(241, 197, 114, 0.65)',
  },
  row: {
    flexDirection: 'row',
    width: BOARD_PX,
    height: CELL_SIZE,
  },
  cell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    borderWidth: 0.5,
    borderColor: 'rgba(148, 163, 184, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellBarricade: {
    backgroundColor: 'rgba(51, 65, 85, 0.42)',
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
    backgroundColor: 'rgba(241, 197, 114, 0.16)',
    borderWidth: 1.5,
    borderColor: '#D4A857',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    gap: 1,
  },
  endpointBadgeActive: {
    backgroundColor: 'rgba(241, 197, 114, 0.28)',
    borderColor: '#F1C572',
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
  openDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(148, 163, 184, 0.26)',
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
