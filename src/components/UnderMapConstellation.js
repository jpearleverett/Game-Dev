import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Line, Circle, Ellipse, Polygon, G } from 'react-native-svg';
import { computeConstellationLayout } from '../utils/underMapLayout';
import { FRAGMENT_KIND } from '../data/underMap';
import { COLORS } from '../constants/colors';
import { useGameStateOptional } from '../context/GameContext';

/**
 * The Under-Map as a growing constellation (Move 4, docs §7). Fragments are
 * stars clustered by the chapter they first surfaced in; drawn connections are
 * glowing lines (amber = arc-level truth, dotted grey = an unread/blurred link).
 * Purely additive over the working deduction UI — tapping a star loads it into
 * the connection bench (same as tapping its card), so the list remains a
 * reduced-motion / accessibility fallback.
 */
const KIND_COLOR = {
  [FRAGMENT_KIND.SYMBOL]: COLORS.accentSecondary,
  [FRAGMENT_KIND.PLACE]: COLORS.accentCyan,
  [FRAGMENT_KIND.PERSON]: COLORS.bloodRed,
  [FRAGMENT_KIND.PHENOMENON]: COLORS.accentViolet,
};
const colorFor = (k) => KIND_COLOR[k] || COLORS.accentViolet;

const HIT_RADIUS = 22; // 44px diameter accessible touch target around every star

function diamondPoints(cx, cy, r) {
  return `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;
}

function trianglePoints(cx, cy, r) {
  const h = r * 1.15;
  const w = r * 1.05;
  return `${cx},${cy - h} ${cx + w},${cy + r * 0.85} ${cx - w},${cy + r * 0.85}`;
}

function star4Points(cx, cy, r) {
  const inner = r * 0.45;
  const pts = [
    [cx, cy - r * 1.15],
    [cx + inner, cy - inner],
    [cx + r * 1.15, cy],
    [cx + inner, cy + inner],
    [cx, cy + r * 1.15],
    [cx - inner, cy + inner],
    [cx - r * 1.15, cy],
    [cx - inner, cy - inner],
  ];
  return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

export default function UnderMapConstellation({
  map,
  height = 200,
  selectedIds = [],
  onTapNode,
  colorBlindMode = false,
}) {
  const [width, setWidth] = useState(0);
  const gameState = useGameStateOptional();
  const cbMode = colorBlindMode || Boolean(
    gameState?.progress?.settings?.colorBlindMode || gameState?.progress?.settings?.colorblindMode,
  );
  // Generous edge padding keeps outer nodes & rings clear of frame edges
  const padding = 32;
  const layout = useMemo(
    () => computeConstellationLayout(map, { width, height, padding }),
    [map, width, height, padding],
  );

  const onLayout = useCallback((e) => {
    const w = e.nativeEvent.layout.width;
    setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
  }, []);

  const selected = useMemo(() => new Set(selectedIds.filter(Boolean)), [selectedIds]);

  // Faint concentric "territory" rings, one per chapter present, so the
  // constellation reads as a structured map (a core with chapters fanning out).
  const rings = useMemo(() => {
    if (width <= 0 || !layout.nodes.length) return [];
    const innerW = Math.max(0, width - padding * 2);
    const innerH = Math.max(0, height - padding * 2);
    const chapters = [...new Set(layout.nodes.map((n) => n.chapter))].sort((a, b) => a - b);
    return chapters.map((c) => {
      const ringBase = Math.min(0.42, 0.12 + (Math.max(1, c) - 1) * 0.045);
      return { c, rx: ringBase * innerW, ry: ringBase * innerH };
    });
  }, [layout.nodes, width, height, padding]);

  const renderNodeMarker = (n, isSel, r) => {
    const fill = colorFor(n.kind);
    const opacity = isSel ? 1 : 0.88;
    const stroke = isSel ? COLORS.offWhite : 'rgba(0,0,0,0.45)';
    const strokeWidth = isSel ? 2 : 1;

    if (!cbMode) {
      return (
        <Circle
          cx={n.x}
          cy={n.y}
          r={r}
          fill={fill}
          opacity={opacity}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
    }

    if (n.kind === FRAGMENT_KIND.SYMBOL) {
      return (
        <Polygon
          points={diamondPoints(n.x, n.y, r + 1.5)}
          fill={fill}
          opacity={opacity}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
    }
    if (n.kind === FRAGMENT_KIND.PERSON) {
      return (
        <Polygon
          points={trianglePoints(n.x, n.y, r + 1)}
          fill={fill}
          opacity={opacity}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
    }
    if (n.kind === FRAGMENT_KIND.PLACE) {
      return (
        <>
          <Circle
            cx={n.x}
            cy={n.y}
            r={r + 3}
            fill="none"
            stroke={fill}
            strokeWidth={1.5}
            opacity={0.9}
          />
          <Circle
            cx={n.x}
            cy={n.y}
            r={r - 0.5}
            fill={fill}
            opacity={opacity}
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
        </>
      );
    }
    // Phenomenon: 4-point star
    return (
      <Polygon
        points={star4Points(n.x, n.y, r + 1.5)}
        fill={fill}
        opacity={opacity}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  };

  return (
    <View onLayout={onLayout} style={[styles.wrap, { height }]}>
      {width > 0 && layout.nodes.length > 0 ? (
        <Svg width={width} height={height}>
          {/* Chapter territory rings (faint) */}
          {rings.map((r) => (
            <Ellipse
              key={`ring_${r.c}`}
              cx={width / 2}
              cy={height / 2}
              rx={r.rx}
              ry={r.ry}
              stroke="rgba(157,150,141,0.16)"
              strokeWidth={1}
              fill="none"
            />
          ))}
          {layout.links.map((l) => (
            <Line
              key={l.id}
              x1={l.x1}
              y1={l.y1}
              x2={l.x2}
              y2={l.y2}
              stroke={
                l.unresolvedReading
                  ? 'rgba(157,150,141,0.5)'
                  : l.scope === 'arc'
                    ? 'rgba(241,197,114,0.95)'
                    : COLORS.underGlow
              }
              strokeWidth={l.scope === 'arc' ? 2.5 : 1.5}
              strokeDasharray={l.unresolvedReading ? '4,4' : undefined}
            />
          ))}
          {layout.nodes.map((n) => {
            const isSel = selected.has(n.id);
            const r = isSel ? 9 : n.seen > 1 ? 7 : 5.5;
            const handlePress = onTapNode ? () => onTapNode(n.id) : undefined;
            return (
              <G key={n.id} onPress={handlePress}>
                {renderNodeMarker(n, isSel, r)}
                {handlePress ? (
                  <Circle
                    cx={n.x}
                    cy={n.y}
                    r={HIT_RADIUS}
                    fill="transparent"
                    onPress={handlePress}
                  />
                ) : null}
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', alignItems: 'center', justifyContent: 'center' },
});
