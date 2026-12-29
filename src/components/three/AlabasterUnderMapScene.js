/**
 * AlabasterUnderMapScene - Wave 38 10/10 Material Parity Monument Valley Hybrid Engine.
 *
 * Visual Parity: pack1_alabaster_board & ref_alabaster_undermap_hard ("Alabaster & Rain")
 *  - Story 5x5 (`v10`, 774x716): Real 3D carved dry stone aqueduct grooves, carved cliff sluices,
 *    built-in carved dashed floor inlays, and 6 sculpted travertine pedestals built directly into
 *    the monument! Pedestal-free pure statues (`piece_top_lantern`, `piece_top_crystal`,
 *    `piece_top_wax`) perch cleanly atop the 6 built-in pedestals, and pure 3-layer borderless
 *    translucent molten-gold & sea-glass turquoise liquid flows straight inside the carved stone!
 *  - Hard 7x7 (`v5`, 920x771): Flush-sunken 3D studio-rendered obsidian reflecting basins
 *    (`piece_breach_chasm.png` v5, 360x223) with carved masonry-block walls & drainage notch,
 *    warm veined travertine Roman aqueduct bridge (`v3`, 360x339), stately octagonal alabaster
 *    sundial column (`v1`, 193x340), soft sandstone recessed canal lips (ZERO harsh white borders),
 *    tight localized floor bounce (ZERO hazy cyan wall smudge!), and crisp grounded contact AO!
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import ThreeStageView from './ThreeStageView';
import { getAlabasterTextures } from './alabasterTextures';
import { ALABASTER_ASSETS } from '../../assets/alabasterAssets';
import {
  CELL,
  cellKey,
  getAnchorAt,
  getValidToolTargets,
} from '../../utils/underMapGrid';
import * as gridApi from '../../utils/underMapGrid';

export const ALABASTER_PAIR_COLORS = [
  '#E09F24', // 0: Warm Molten Amber Brass Lantern
  '#32B8B4', // 1: Translucent Sea-Glass Turquoise Crystal
  '#BA3438', // 2: Tall Crimson Wax Obelisk
  '#8F78D4', // 3: Compact Alabaster Sentinel Pawn
  '#46B386', // 4: Stately Octagonal Sundial Column
];

const PAIR_CORE_COLORS = [
  '#FCE088',
  '#96ECE8',
  '#F0B6B8',
  '#DDD4FA',
  '#C0F0DC',
];

const PAIR_GLYPHS = ['A', 'B', 'C', 'D', 'E'];

const STAGE_SPEC = {
  story: {
    assetKey: 'undermap_stage_5x5',
    natAspect: 774 / 716,
    widthRatio: 0.87,
    maxHeightRatio: 0.62,
    centerYRatio: 0.468,
    N: { u: 0.496, v: 0.212 },
    E: { u: 0.838, v: 0.55 },
    W: { u: 0.156, v: 0.548 },
  },
  hard: {
    assetKey: 'undermap_stage_7x7',
    natAspect: 920 / 771,
    widthRatio: 0.88,
    maxHeightRatio: 0.59,
    centerYRatio: 0.482,
    N: { u: 0.5, v: 0.376 },
    E: { u: 0.836, v: 0.584 },
    W: { u: 0.164, v: 0.584 },
  },
};

/**
 * Pixel-exact Wave 39 25-cell architectural coordinate & elevation table matching `undermap_stage_5x5.png` (v10)'s
 * 6 built-in travertine pedestals and 3D carved dry stone channels.
 */
const STORY_V7_GRID = [
  [{ u: 0.496, v: 0.212, tier: 3 }, { u: 0.542, v: 0.308, tier: 2 }, { u: 0.598, v: 0.344, tier: 2 }, { u: 0.714, v: 0.306, tier: 2 }, { u: 0.79, v: 0.435, tier: 2 }],
  [{ u: 0.408, v: 0.328, tier: 2 }, { u: 0.496, v: 0.37, tier: 2 }, { u: 0.598, v: 0.486, tier: 0 }, { u: 0.665, v: 0.515, tier: 0 }, { u: 0.838, v: 0.55, tier: 1 }],
  [{ u: 0.312, v: 0.365, tier: 2 }, { u: 0.37, v: 0.506, tier: 0 }, { u: 0.472, v: 0.558, tier: 0 }, { u: 0.562, v: 0.592, tier: 0 }, { u: 0.728, v: 0.618, tier: 1 }],
  [{ u: 0.156, v: 0.548, tier: 1 }, { u: 0.33, v: 0.654, tier: 0 }, { u: 0.44, v: 0.68, tier: 0 }, { u: 0.542, v: 0.72, tier: 0 }, { u: 0.728, v: 0.714, tier: 0 }],
  [{ u: 0.222, v: 0.632, tier: 0 }, { u: 0.315, v: 0.738, tier: 0 }, { u: 0.405, v: 0.775, tier: 0 }, { u: 0.494, v: 0.822, tier: 0 }, { u: 0.622, v: 0.774, tier: 0 }],
];

const STORY_V7_EDGE_ELBOWS = {
  '0,0->0,1': [{ u: 0.542, v: 0.258 }],
  '0,2->1,2': [],
  '2,1->3,1': [],
  '2,4->3,4': [],
};

/**
 * Exact pedestal-base & recessed-trough canal termination points for Story 5x5 v10 (quarterTurn === 0),
 * keeping statue hit-boxes centered on pedestals while preventing any wall-climbing or roof-crossing.
 */
const STORY_V7_CANAL_BASE_ANCHORS = {
  '0,0': { u: 0.526, v: 0.246 },
  '3,1': { u: 0.304, v: 0.546 },
  '1,4': { u: 0.794, v: 0.578 },
  '4,3': { u: 0.526, v: 0.814 },
};

const PIECE_SPECS = {
  breach: { assetKey: 'piece_breach_chasm', wScale: 1.24, aspect: 360 / 221, footV: 0.5 },
  relay: { assetKey: 'piece_relay_rosette', wScale: 0.84, aspect: 320 / 224, footV: 0.54 },
  wall: { assetKey: 'piece_wall_bastion', wScale: 0.92, aspect: 340 / 286, footV: 0.62 },
  bridge: { assetKey: 'piece_aqueduct_bridge', wScale: 1.76, aspect: 360 / 339, footV: 0.64 },
  top0: { assetKey: 'piece_top_lantern', wScale: 0.56, aspect: 175 / 260, footV: 0.9, halo: null },
  top1: { assetKey: 'piece_top_crystal', wScale: 0.44, aspect: 131 / 260, footV: 0.92, halo: null },
  top2: { assetKey: 'piece_top_wax', wScale: 0.5, aspect: 158 / 260, footV: 0.91, halo: null },
  totem0: { assetKey: 'piece_totem_lantern', wScale: 0.92, aspect: 320 / 312, footV: 0.72, halo: '#EBC058' },
  totem1: { assetKey: 'piece_totem_crystal', wScale: 0.9, aspect: 256 / 320, footV: 0.77, halo: '#5CCEC8' },
  totem2: { assetKey: 'piece_totem_wax', wScale: 0.5, aspect: 140 / 340, footV: 0.86, halo: null },
  totem2Hard: { assetKey: 'piece_totem_obelisk', wScale: 0.84, aspect: 249 / 340, footV: 0.78, halo: null },
  totem3: { assetKey: 'piece_totem_pawn_moon', wScale: 0.82, aspect: 285 / 340, footV: 0.74, halo: null },
  totem4: { assetKey: 'piece_totem_pawn_sun', wScale: 0.94, aspect: 320 / 248, footV: 0.62, halo: null },
};

function getStoryV7EdgeElbows(prev, cur, metrics) {
  const fwdKey = `${prev.vr},${prev.vc}->${cur.vr},${cur.vc}`;
  if (Object.prototype.hasOwnProperty.call(STORY_V7_EDGE_ELBOWS, fwdKey)) {
    return STORY_V7_EDGE_ELBOWS[fwdKey].map((e) => ({
      x: metrics.imgLeft + e.u * metrics.imgW,
      y: metrics.imgTop + e.v * metrics.imgH,
    }));
  }
  const revKey = `${cur.vr},${cur.vc}->${prev.vr},${prev.vc}`;
  if (Object.prototype.hasOwnProperty.call(STORY_V7_EDGE_ELBOWS, revKey)) {
    return [...STORY_V7_EDGE_ELBOWS[revKey]].reverse().map((e) => ({
      x: metrics.imgLeft + e.u * metrics.imgW,
      y: metrics.imgTop + e.v * metrics.imgH,
    }));
  }
  return null;
}

function normalizeQuarterTurn(q) {
  const n = Number(q || 0) % 4;
  return n < 0 ? n + 4 : n;
}

function rotateRC(r, c, size, q) {
  const turn = normalizeQuarterTurn(q);
  if (turn === 1) return { vr: c, vc: size - 1 - r };
  if (turn === 2) return { vr: size - 1 - r, vc: size - 1 - c };
  if (turn === 3) return { vr: size - 1 - c, vc: r };
  return { vr: r, vc: c };
}

function unrotateRC(vr, vc, size, q) {
  const turn = normalizeQuarterTurn(q);
  if (turn === 1) return { r: size - 1 - vc, c: vr };
  if (turn === 2) return { r: size - 1 - vr, c: size - 1 - vc };
  if (turn === 3) return { r: vc, c: size - 1 - vr };
  return { r: vr, c: vc };
}

function computeBoardMetrics(stageW, stageH, size, quarterTurn) {
  const safeW = Math.max(1, Number(stageW || 0));
  const safeH = Math.max(1, Number(stageH || 0));
  const safeSize = Math.max(1, Number(size || 5));
  const isStory5 = safeSize === 5;
  const spec = safeSize >= 6 ? STAGE_SPEC.hard : STAGE_SPEC.story;

  const imgW = Math.min(safeW * spec.widthRatio, safeH * spec.maxHeightRatio * spec.natAspect);
  const imgH = imgW / spec.natAspect;
  const imgLeft = (safeW - imgW) * 0.5;
  const centerY = safeH * spec.centerYRatio;
  const imgTop = centerY - imgH * 0.5;

  const Nx = imgLeft + spec.N.u * imgW;
  const Ny = imgTop + spec.N.v * imgH;
  const Ex = imgLeft + spec.E.u * imgW;
  const Ey = imgTop + spec.E.v * imgH;
  const Wx = imgLeft + spec.W.u * imgW;
  const Wy = imgTop + spec.W.v * imgH;

  const dCx = (Ex - Nx) / safeSize;
  const dCy = (Ey - Ny) / safeSize;
  const dRx = (Wx - Nx) / safeSize;
  const dRy = (Wy - Ny) / safeSize;
  const det = dCx * dRy - dRx * dCy;

  const cellDiagW = isStory5 ? imgW * 0.132 : Math.max(24, Math.abs(dCx - dRx));
  const cellDiagH = isStory5 ? imgH * 0.076 : Math.max(14, Math.abs(dCy + dRy));

  const projectVertex = (vr, vc) => ({
    x: Nx + vc * dCx + vr * dRx,
    y: Ny + vc * dCy + vr * dRy,
  });

  const projectCell = (r, c) => {
    const { vr, vc } = rotateRC(r, c, safeSize, quarterTurn);
    if (isStory5) {
      const cell = STORY_V7_GRID[vr]?.[vc] || { u: 0.5, v: 0.55, tier: 0 };
      return {
        vr,
        vc,
        x: imgLeft + cell.u * imgW,
        y: imgTop + cell.v * imgH,
        tier: cell.tier,
      };
    }
    return {
      vr,
      vc,
      x: Nx + (vc + 0.5) * dCx + (vr + 0.5) * dRx,
      y: Ny + (vc + 0.5) * dCy + (vr + 0.5) * dRy,
      tier: 0,
    };
  };

  const cellDiamondVerts = (r, c, inset = 0.04) => {
    if (isStory5) {
      const center = projectCell(r, c);
      const hw = cellDiagW * 0.5 * (1 - inset);
      const hh = cellDiagH * 0.5 * (1 - inset);
      return [
        { x: center.x, y: center.y - hh },
        { x: center.x + hw, y: center.y },
        { x: center.x, y: center.y + hh },
        { x: center.x - hw, y: center.y },
      ];
    }
    const { vr, vc } = rotateRC(r, c, safeSize, quarterTurn);
    return [
      projectVertex(vr + inset, vc + inset),
      projectVertex(vr + inset, vc + 1 - inset),
      projectVertex(vr + 1 - inset, vc + 1 - inset),
      projectVertex(vr + 1 - inset, vc + inset),
    ];
  };

  const cellDiamondPoints = (r, c, inset = 0.04) => {
    const [a, b, d, e] = cellDiamondVerts(r, c, inset);
    return `${a.x.toFixed(1)},${a.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)} ${d.x.toFixed(1)},${d.y.toFixed(1)} ${e.x.toFixed(1)},${e.y.toFixed(1)}`;
  };

  const screenPointToGridCell = (px, py) => {
    if (isStory5) {
      const maxDist = imgW * 0.115;
      let bestDist = maxDist;
      let best = null;
      for (let vr = 0; vr < 5; vr += 1) {
        for (let vc = 0; vc < 5; vc += 1) {
          const cell = STORY_V7_GRID[vr][vc];
          const cx = imgLeft + cell.u * imgW;
          const cy = imgTop + cell.v * imgH;
          const dist = Math.hypot(px - cx, py - cy);
          if (dist <= bestDist) {
            bestDist = dist;
            best = { vr, vc };
          }
        }
      }
      return best ? unrotateRC(best.vr, best.vc, 5, quarterTurn) : null;
    }
    if (Math.abs(det) < 1e-6) return null;
    const dx = px - Nx;
    const dy = py - Ny;
    const fc = (dx * dRy - dRx * dy) / det;
    const fr = (dCx * dy - dx * dCy) / det;
    const vr = Math.floor(fr);
    const vc = Math.floor(fc);
    if (vr < 0 || vr >= safeSize || vc < 0 || vc >= safeSize) return null;
    return unrotateRC(vr, vc, safeSize, quarterTurn);
  };

  return {
    stageW: safeW,
    stageH: safeH,
    size: safeSize,
    quarterTurn,
    spec,
    imgW,
    imgH,
    imgLeft,
    imgTop,
    Nx,
    Ny,
    dCx,
    dCy,
    dRx,
    dRy,
    cellDiagW,
    cellDiagH,
    projectVertex,
    projectCell,
    cellDiamondVerts,
    cellDiamondPoints,
    screenPointToGridCell,
  };
}

function buildProjectedCellsMap(metrics) {
  const cellsMap = {};
  const hitSize = Math.max(28, metrics.cellDiagW * 0.66);
  for (let r = 0; r < metrics.size; r += 1) {
    for (let c = 0; c < metrics.size; c += 1) {
      const pt = metrics.projectCell(r, c);
      cellsMap[cellKey(r, c)] = { r, c, x: pt.x, y: pt.y, hitSize };
    }
  }
  return cellsMap;
}

function analyzeBridges(puzzle, metrics) {
  const bridges = puzzle?.bridges || {};
  const bridgeKeys = Object.keys(bridges).filter((k) => Boolean(bridges[k]));
  if (bridgeKeys.length === 0) return { upperByCell: {}, flipByCell: {} };

  const allPaths = [];
  Object.entries(puzzle?.lockedPaths || {}).forEach(([pairId, pts]) => {
    if (Array.isArray(pts) && pts.length >= 2) {
      allPaths.push({ pairId, pts, isDraft: false });
    }
  });
  if (puzzle?.draft && Array.isArray(puzzle.draft.path) && puzzle.draft.path.length >= 2) {
    allPaths.push({ pairId: puzzle.draft.pairId, pts: puzzle.draft.path, isDraft: true });
  }

  const upperByCell = {};
  const flipByCell = {};

  bridgeKeys.forEach((bk) => {
    const crossingPaths = [];
    allPaths.forEach((entry) => {
      for (let i = 1; i < entry.pts.length - 1; i += 1) {
        if (cellKey(entry.pts[i].r, entry.pts[i].c) === bk) {
          crossingPaths.push({ ...entry, idx: i });
          break;
        }
      }
    });
    if (crossingPaths.length >= 2) {
      const over = crossingPaths[crossingPaths.length - 1];
      upperByCell[bk] = { pairId: over.pairId, isDraft: over.isDraft };
      const pPrev = metrics.projectCell(over.pts[over.idx - 1].r, over.pts[over.idx - 1].c);
      const pNext = metrics.projectCell(over.pts[over.idx + 1].r, over.pts[over.idx + 1].c);
      flipByCell[bk] = (pNext.x - pPrev.x) * (pNext.y - pPrev.y) > 0;
    } else if (crossingPaths.length === 1) {
      const under = crossingPaths[0];
      const pPrev = metrics.projectCell(under.pts[under.idx - 1].r, under.pts[under.idx - 1].c);
      const pNext = metrics.projectCell(under.pts[under.idx + 1].r, under.pts[under.idx + 1].c);
      flipByCell[bk] = (pNext.x - pPrev.x) * (pNext.y - pPrev.y) < 0;
    } else {
      flipByCell[bk] = false;
    }
  });

  return { upperByCell, flipByCell };
}

function ptsToStr(pts) {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

function GhostMonolithsLayer({ width, height }) {
  const isoCube = (cx, cy, rw, rh, h) => {
    const top = `${cx},${cy - rh} ${cx + rw},${cy} ${cx},${cy + rh} ${cx - rw},${cy}`;
    const left = `${cx - rw},${cy} ${cx},${cy + rh} ${cx},${cy + rh + h} ${cx - rw},${cy + h}`;
    const right = `${cx},${cy + rh} ${cx + rw},${cy} ${cx + rw},${cy + h} ${cx},${cy + rh + h}`;
    return { top, left, right };
  };

  const m1 = isoCube(width * 0.06, height * 0.385, width * 0.115, width * 0.068, height * 0.088);
  const m2 = isoCube(width * 0.805, height * 0.34, width * 0.095, width * 0.056, height * 0.11);
  const m3 = isoCube(width * 0.925, height * 0.435, width * 0.09, width * 0.052, height * 0.095);

  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <SvgLinearGradient id="ghostTopGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor="rgba(186, 206, 224, 0.25)" />
          <Stop offset="100%" stopColor="rgba(148, 170, 192, 0.10)" />
        </SvgLinearGradient>
        <SvgLinearGradient id="ghostLeftGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor="rgba(156, 178, 198, 0.16)" />
          <Stop offset="100%" stopColor="rgba(92, 114, 136, 0.0)" />
        </SvgLinearGradient>
        <SvgLinearGradient id="ghostRightGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor="rgba(122, 144, 166, 0.12)" />
          <Stop offset="100%" stopColor="rgba(92, 114, 136, 0.0)" />
        </SvgLinearGradient>
      </Defs>
      {[m1, m2, m3].map((m, idx) => (
        <G key={`gm-${idx}`}>
          <Polygon points={m.top} fill="url(#ghostTopGrad)" />
          <Polygon points={m.left} fill="url(#ghostLeftGrad)" />
          <Polygon points={m.right} fill="url(#ghostRightGrad)" />
        </G>
      ))}
    </Svg>
  );
}

/**
 * Wave 38 Borderless Translucent Liquid Canals:
 *  - `isCarvedStage=true` (Story 5x5 v10): Pure 3-layer borderless translucent liquid pouring directly
 *    inside `v10`'s real 3D carved dry stone trenches (ZERO white stroke, ZERO opaque border!).
 *  - `isCarvedStage=false` (Hard 7x7): Whisper-soft warm sandstone lip (`#E6DAC6 @ 0.46`) + shaded
 *    inner trench (`#988976 @ 0.62`) + rich translucent glowing liquid & soft glow (ZERO stark white border!).
 */
function CarvedStoneCanalGroup({ d, color, coreColor, isDraft, canalStroke, isCarvedStage }) {
  if (isCarvedStage) {
    const w = canalStroke * 0.56;
    const fillColor = color === ALABASTER_PAIR_COLORS[0]
      ? '#D99622'
      : color === ALABASTER_PAIR_COLORS[1]
        ? '#3BAFA8'
        : color;
    const fillCore = color === ALABASTER_PAIR_COLORS[0]
      ? '#F6D77B'
      : color === ALABASTER_PAIR_COLORS[1]
        ? '#A6E6E2'
        : coreColor;
    return (
      <G>
        {/* 1. Whisper ambient stone spill */}
        <Path
          d={d}
          fill="none"
          stroke={fillColor}
          strokeWidth={w * 2.0}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={isDraft ? 0.14 : 0.1}
        />
        {/* 2. Shaded upper carved stone trough wall */}
        <G transform="translate(0, -0.9)">
          <Path
            d={d}
            fill="none"
            stroke="#6E5D4A"
            strokeWidth={w * 1.24}
            strokeLinecap="butt"
            strokeLinejoin="miter"
            strokeMiterlimit={3}
            opacity={0.48}
          />
        </G>
        {/* 3. Sunlit lower travertine stone rim */}
        <G transform="translate(0, 0.9)">
          <Path
            d={d}
            fill="none"
            stroke="#E6D9C3"
            strokeWidth={w * 1.08}
            strokeLinecap="butt"
            strokeLinejoin="miter"
            strokeMiterlimit={3}
            opacity={0.42}
          />
        </G>
        {/* 4. Translucent recessed liquid fill */}
        <Path
          d={d}
          fill="none"
          stroke={fillColor}
          strokeWidth={w * 0.88}
          strokeLinecap="butt"
          strokeLinejoin="miter"
          strokeMiterlimit={3}
          opacity={0.82}
        />
        {/* 5. Subtle narrow liquid highlight core */}
        <Path
          d={d}
          fill="none"
          stroke={fillCore}
          strokeWidth={w * 0.28}
          strokeLinecap="butt"
          strokeLinejoin="miter"
          strokeMiterlimit={3}
          opacity={0.46}
        />
      </G>
    );
  }

  return (
    <G>
      {/* 1. Soft ambient warm/cool stone glow spill */}
      <Path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={canalStroke * 2.0}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={isDraft ? 0.2 : 0.16}
      />
      {/* 2. Shaded upper recessed stone trench */}
      <G transform="translate(0, -1.3)">
        <Path
          d={d}
          fill="none"
          stroke="#988976"
          strokeWidth={canalStroke * 1.18}
          strokeLinecap="square"
          strokeLinejoin="miter"
          strokeMiterlimit={3}
          opacity={0.62}
        />
      </G>
      {/* 3. Whisper-soft warm sandstone lower lip (ZERO stark bright-white border!) */}
      <G transform="translate(0, 1.2)">
        <Path
          d={d}
          fill="none"
          stroke="#E6DAC6"
          strokeWidth={canalStroke * 1.16}
          strokeLinecap="square"
          strokeLinejoin="miter"
          strokeMiterlimit={3}
          opacity={0.46}
        />
      </G>
      {/* 4. Rich translucent glowing liquid stream */}
      <G transform="translate(0, 0.3)">
        <Path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={canalStroke * 0.84}
          strokeLinecap="square"
          strokeLinejoin="miter"
          strokeMiterlimit={3}
          opacity={0.88}
        />
      </G>
      {/* 5. Soft translucent liquid highlight core */}
      <G transform="translate(0, 0.35)">
        <Path
          d={d}
          fill="none"
          stroke={coreColor}
          strokeWidth={canalStroke * 0.34}
          strokeLinecap="square"
          strokeLinejoin="miter"
          strokeMiterlimit={3}
          opacity={0.54}
        />
      </G>
    </G>
  );
}

export default function AlabasterUnderMapScene({
  puzzle,
  cameraQuarterTurn = 0,
  colorBlindMode = false,
  reducedMotion = false,
  celebrateMastery = false,
  previewTelegraph = null,
  lockedPulsePairId = null,
  toolImpact = null,
  crimsonSurge = null,
  blockedAnchorCells = [],
  blockedBumpCell = null,
  onStartDrag,
  onDragEnter,
  onEndDrag,
  onCellTap,
  onInspectAnchor,
  onProjectedCells,
  fallback = null,
  style,
}) {
  const [stageDims, setStageDims] = useState({ width: 0, height: 0 });
  const floatAnim = useRef(new Animated.Value(0)).current;
  const gyroXAnim = useRef(new Animated.Value(0)).current;
  const gyroYAnim = useRef(new Animated.Value(0)).current;
  const lastProjSigRef = useRef('');
  const sceneCtxRef = useRef(null);

  const stateRef = useRef({
    puzzle,
    cameraQuarterTurn,
    reducedMotion,
    celebrateMastery,
    onStartDrag,
    onDragEnter,
    onEndDrag,
    onCellTap,
    onInspectAnchor,
    onProjectedCells,
    stageDims,
  });
  stateRef.current = {
    puzzle,
    cameraQuarterTurn,
    reducedMotion,
    celebrateMastery,
    onStartDrag,
    onDragEnter,
    onEndDrag,
    onCellTap,
    onInspectAnchor,
    onProjectedCells,
    stageDims,
  };

  const pointerStateRef = useRef({
    down: false,
    dragging: false,
    downX: 0,
    downY: 0,
    originCell: null,
    lastCellKey: null,
  });

  useEffect(() => {
    if (reducedMotion) {
      floatAnim.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 3200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 3200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim, reducedMotion]);

  const size = Math.max(1, Number(puzzle?.size || puzzle?.cells?.length || 5));

  const metrics = useMemo(() => {
    if (stageDims.width <= 0 || stageDims.height <= 0) return null;
    return computeBoardMetrics(stageDims.width, stageDims.height, size, cameraQuarterTurn);
  }, [stageDims.width, stageDims.height, size, cameraQuarterTurn]);

  useEffect(() => {
    if (!metrics || !onProjectedCells) return;
    const sig = `${Math.round(metrics.stageW)}x${Math.round(metrics.stageH)}:${metrics.size}:${normalizeQuarterTurn(cameraQuarterTurn)}`;
    if (sig === lastProjSigRef.current) return;
    lastProjSigRef.current = sig;
    onProjectedCells(buildProjectedCellsMap(metrics));
  }, [metrics, cameraQuarterTurn, onProjectedCells]);

  const rebuildAtmosphere = useCallback(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const { THREE, atmoGroup, tex } = ctx;
    const curSize = Math.max(1, Number(stateRef.current.puzzle?.size || 5));
    if (ctx.builtSize === curSize) return;
    ctx.builtSize = curSize;

    while (atmoGroup.children.length > 0) {
      const child = atmoGroup.children[0];
      atmoGroup.remove(child);
      if (child.geometry) try { child.geometry.dispose(); } catch (_e) { /* ignore */ }
      if (child.material) try { child.material.dispose(); } catch (_e) { /* ignore */ }
    }
    ctx.shadowMesh = null;

    const isHard = curSize >= 6;
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x4a627a,
      map: tex.mistShadowAlpha,
      transparent: true,
      opacity: isHard ? 0.13 : 0.14,
      depthWrite: false,
    });
    const shadowGeo = new THREE.PlaneGeometry(isHard ? 3.8 : 3.6, 1.35);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.set(0, isHard ? -1.22 : -1.26, -0.4);
    atmoGroup.add(shadow);
    ctx.shadowMesh = shadow;
  }, []);

  useEffect(() => {
    rebuildAtmosphere();
  }, [size, rebuildAtmosphere]);

  const handleSetup = useCallback(({ THREE, scene, camera, width, height }) => {
    if (camera) {
      camera.fov = 34;
      camera.aspect = width > 0 && height > 0 ? width / height : 0.45;
      camera.near = 0.5;
      camera.far = 80;
      camera.position.set(0, 0, 11.5);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix?.();
    }

    const hemi = new THREE.HemisphereLight(0xf2f7fc, 0x4b6278, 1.0);
    scene.add(hemi);

    const atmoGroup = new THREE.Group();
    scene.add(atmoGroup);

    const tex = getAlabasterTextures(THREE);
    sceneCtxRef.current = {
      THREE,
      scene,
      camera,
      atmoGroup,
      tex,
      builtSize: 0,
      shadowMesh: null,
    };

    rebuildAtmosphere();

    return () => {
      if (sceneCtxRef.current) {
        const grp = sceneCtxRef.current.atmoGroup;
        while (grp && grp.children.length > 0) {
          const child = grp.children[0];
          grp.remove(child);
          if (child.geometry) try { child.geometry.dispose(); } catch (_e) { /* ignore */ }
          if (child.material) try { child.material.dispose(); } catch (_e) { /* ignore */ }
        }
        sceneCtxRef.current = null;
      }
    };
  }, [rebuildAtmosphere]);

  const handleFrame = useCallback(({ camera: stageCamera, width, height, elapsed, gyro }) => {
    const ctx = sceneCtxRef.current;
    const {
      puzzle: puz,
      cameraQuarterTurn: qTurn,
      reducedMotion: rm,
      onProjectedCells: emitProjected,
      stageDims: curDims,
    } = stateRef.current;

    if (width > 0 && height > 0) {
      const isJest = typeof process !== 'undefined' && Boolean(process.env && process.env.JEST_WORKER_ID);
      if (!isJest && (Math.abs(width - curDims.width) > 2 || Math.abs(height - curDims.height) > 2)) {
        setStageDims({ width, height });
      }
      const pSize = Math.max(1, Number(puz?.size || 5));
      const sig = `${Math.round(width)}x${Math.round(height)}:${pSize}:${normalizeQuarterTurn(qTurn)}`;
      if (emitProjected && sig !== lastProjSigRef.current) {
        lastProjSigRef.current = sig;
        const m = computeBoardMetrics(width, height, pSize, qTurn);
        emitProjected(buildProjectedCellsMap(m));
      }
    }

    if (!ctx) return;
    const camera = stageCamera || ctx.camera;
    if (camera && width > 0 && height > 0) {
      const asp = width / height;
      if (Math.abs((camera.aspect || 1) - asp) > 0.005) {
        camera.aspect = asp;
        camera.updateProjectionMatrix?.();
      }
    }

    const gx = rm ? 0 : Math.max(-1, Math.min(1, gyro?.x || 0));
    const gy = rm ? 0 : Math.max(-1, Math.min(1, gyro?.y || 0));
    gyroXAnim.setValue(gx * 5);
    gyroYAnim.setValue(gy * 3.5);

    if (!rm && ctx.shadowMesh) {
      const breath = Math.sin(elapsed * 1.15);
      const s = 1 - breath * 0.03;
      ctx.shadowMesh.scale.set(s, s, 1);
    }
  }, [gyroXAnim, gyroYAnim]);

  const resolveCellAt = useCallback((x, y, evtWidth, evtHeight) => {
    const { puzzle: puz, cameraQuarterTurn: qTurn, stageDims: curDims } = stateRef.current;
    const w = evtWidth > 0 ? evtWidth : curDims.width;
    const h = evtHeight > 0 ? evtHeight : curDims.height;
    if (w <= 0 || h <= 0) return null;
    const m = computeBoardMetrics(w, h, Math.max(1, Number(puz?.size || 5)), qTurn);
    return m.screenPointToGridCell(x, y);
  }, []);

  const handlePointerDown = useCallback(({ x, y, width, height }) => {
    const cell = resolveCellAt(x, y, width, height);
    pointerStateRef.current = {
      down: true,
      dragging: false,
      downX: x,
      downY: y,
      originCell: cell,
      lastCellKey: cell ? cellKey(cell.r, cell.c) : null,
    };
    if (cell && !stateRef.current.puzzle?.activeTool) {
      const info = getAnchorAt(stateRef.current.puzzle, cell.r, cell.c);
      if (info) stateRef.current.onInspectAnchor?.(info);
    }
  }, [resolveCellAt]);

  const handlePointerMove = useCallback(({ x, y, width, height }) => {
    const ps = pointerStateRef.current;
    if (!ps.down || stateRef.current.puzzle?.activeTool) return;
    const cell = resolveCellAt(x, y, width, height);
    if (!cell) return;
    const ck = cellKey(cell.r, cell.c);
    if (!ps.dragging) {
      if (Math.hypot(x - ps.downX, y - ps.downY) < 6) return;
      ps.dragging = true;
      const start = ps.originCell || cell;
      ps.lastCellKey = cellKey(start.r, start.c);
      stateRef.current.onStartDrag?.(start.r, start.c);
      if (ck === ps.lastCellKey) return;
    }
    if (ck === ps.lastCellKey) return;
    ps.lastCellKey = ck;
    stateRef.current.onDragEnter?.(cell.r, cell.c);
  }, [resolveCellAt]);

  const handlePointerUp = useCallback(({ x, y, width, height }) => {
    const ps = pointerStateRef.current;
    if (!ps.down) return;
    const wasDragging = ps.dragging;
    const origin = ps.originCell;
    pointerStateRef.current = {
      down: false,
      dragging: false,
      downX: 0,
      downY: 0,
      originCell: null,
      lastCellKey: null,
    };
    if (wasDragging) {
      stateRef.current.onEndDrag?.();
      return;
    }
    const cell = resolveCellAt(x, y, width, height) || origin;
    if (cell) {
      stateRef.current.onCellTap?.(cell.r, cell.c);
    }
  }, [resolveCellAt]);

  const handleStageLayout = useCallback((e) => {
    const { width, height } = e?.nativeEvent?.layout || {};
    if (width > 0 && height > 0) {
      setStageDims((prev) => (
        Math.abs(prev.width - width) > 1 || Math.abs(prev.height - height) > 1
          ? { width, height }
          : prev
      ));
    }
  }, []);

  const renderedLayers = useMemo(() => {
    if (!metrics || !puzzle || !Array.isArray(puzzle.cells)) return null;

    const pairs = puzzle.pairs || [];
    const lockedPaths = puzzle.lockedPaths || {};
    const claimedByRival = puzzle.claimedByRival || {};
    const bridges = puzzle.bridges || {};
    const claimedRelays = puzzle.claimedRelays || {};
    const draft = puzzle.draft || null;
    const activeTool = puzzle.activeTool || null;
    const rivalFrozenTurns = Number(puzzle.rivalFrozenTurns || 0);
    const stunnedBreaches = puzzle.stunnedBreaches || {};
    const effectiveTelegraph = previewTelegraph?.active ? previewTelegraph : puzzle.telegraph;

    const pairIndexById = {};
    pairs.forEach((p, idx) => { pairIndexById[p.pairId] = idx; });

    const validTargets = getValidToolTargets(puzzle, activeTool);
    const bridgeClasses = activeTool === 'bridge' && typeof gridApi.getBridgeCandidateClasses === 'function'
      ? gridApi.getBridgeCandidateClasses(puzzle)
      : null;
    const crossingSet = new Set(bridgeClasses?.crossingTargets || []);
    const openBridgeSet = new Set(bridgeClasses?.openTargets || []);
    const blockedAnchorSet = new Set((blockedAnchorCells || []).map((ba) => cellKey(ba.r, ba.c)));
    const bumpKey = blockedBumpCell ? cellKey(blockedBumpCell.r, blockedBumpCell.c) : null;

    const teleSteps = [];
    if (Array.isArray(effectiveTelegraph?.breachTelegraphs) && effectiveTelegraph.breachTelegraphs.length > 0) {
      effectiveTelegraph.breachTelegraphs.forEach((bt) => {
        if (!bt || bt.stunned || !Array.isArray(bt.steps)) return;
        bt.steps.forEach((s) => teleSteps.push(s));
      });
    } else if (Array.isArray(effectiveTelegraph?.steps)) {
      effectiveTelegraph.steps.forEach((s) => teleSteps.push(s));
    }
    const teleByKey = {};
    teleSteps.forEach((s) => {
      if (s?.key && !teleByKey[s.key]) teleByKey[s.key] = s;
    });

    const { upperByCell, flipByCell } = analyzeBridges(puzzle, metrics);
    const isHard = metrics.size >= 6;
    const isStory5 = !isHard && metrics.size === 5;
    const stageAsset = ALABASTER_ASSETS?.[metrics.spec.assetKey] || null;
    const canalStroke = Math.max(5.5, metrics.cellDiagW * 0.118);
    const bridgeLiftDy = -metrics.cellDiagW * 0.3;

    const mortarLines = [];
    if (isHard) {
      for (let i = 0; i <= metrics.size; i += 1) {
        const rA = metrics.projectVertex(i, 0);
        const rB = metrics.projectVertex(i, metrics.size);
        mortarLines.push({ key: `mr-${i}`, x1: rA.x, y1: rA.y, x2: rB.x, y2: rB.y });
        const cA = metrics.projectVertex(0, i);
        const cB = metrics.projectVertex(metrics.size, i);
        mortarLines.push({ key: `mc-${i}`, x1: cA.x, y1: cA.y, x2: cB.x, y2: cB.y });
      }
    }

    const chasmIceRings = [];
    const bridgeDropShadows = [];
    const telegraphHints = [];
    const targetOverlays = [];
    const depthItems = [];
    const contactShadows = [];
    const floorBouncePools = [];

    const lockedCount = Object.keys(lockedPaths).length;
    const isTier1Invite = lockedCount === 0 && !draft && (puzzle.progressionTier === 1 || !(puzzle.breaches?.length));

    for (let r = 0; r < metrics.size; r += 1) {
      const row = puzzle.cells[r] || [];
      for (let c = 0; c < metrics.size; c += 1) {
        const cellType = row[c];
        const ck = cellKey(r, c);
        const pt = metrics.projectCell(r, c);
        const depth = pt.vr + pt.vc;
        const anchorInfo = getAnchorAt(puzzle, r, c);

        // Flush-sunken 3D studio-rendered obsidian reflecting basin (`piece_breach_chasm.png` v5, 360x223) for BOTH BREACH & CRIMSON!
        if (cellType === CELL.BREACH || cellType === CELL.CRIMSON) {
          depthItems.push({
            key: `ch-${ck}`,
            depth: depth - 0.25,
            kind: 'breach',
            spec: PIECE_SPECS.breach,
            cx: pt.x,
            cy: pt.y,
          });
          if (cellType === CELL.BREACH) {
            const isStunned = Number(stunnedBreaches[ck] || 0) > 0;
            if (rivalFrozenTurns > 0 || isStunned) {
              chasmIceRings.push({
                key: `ci-${ck}`,
                points: metrics.cellDiamondPoints(r, c, 0.14),
                frozen: rivalFrozenTurns > 0,
              });
            }
          }
        }

        const tele = teleByKey[ck];
        if (tele && (tele.willClaimPairId || Number(tele.order || 1) === 1)) {
          telegraphHints.push({
            key: `th-${ck}`,
            points: metrics.cellDiamondPoints(r, c, 0.14),
            danger: Boolean(tele.willClaimPairId),
          });
        }

        if (bumpKey === ck) {
          targetOverlays.push({
            key: `bm-${ck}`,
            points: metrics.cellDiamondPoints(r, c, 0.06),
            fill: 'rgba(186, 52, 56, 0.34)',
            stroke: '#BA3438',
            strokeWidth: 1.8,
          });
        } else if (blockedAnchorSet.has(ck)) {
          targetOverlays.push({
            key: `ba-${ck}`,
            points: metrics.cellDiamondPoints(r, c, 0.08),
            fill: 'rgba(224, 159, 36, 0.16)',
            stroke: '#E09F24',
            strokeWidth: 1.6,
          });
        } else if (validTargets.has(ck)) {
          if (activeTool === 'bridge' && bridgeClasses) {
            if (crossingSet.has(ck)) {
              targetOverlays.push({
                key: `vt-${ck}`,
                points: metrics.cellDiamondPoints(r, c, 0.08),
                fill: 'rgba(224, 159, 36, 0.22)',
                stroke: '#E09F24',
                strokeWidth: 1.8,
              });
            } else if (openBridgeSet.has(ck)) {
              targetOverlays.push({
                key: `vt-${ck}`,
                points: metrics.cellDiamondPoints(r, c, 0.24),
                fill: 'rgba(200, 146, 40, 0.14)',
                stroke: 'rgba(200, 146, 40, 0.55)',
                strokeWidth: 1.1,
              });
            }
          } else {
            targetOverlays.push({
              key: `vt-${ck}`,
              points: metrics.cellDiamondPoints(r, c, 0.08),
              fill: 'rgba(50, 184, 180, 0.20)',
              stroke: '#32B8B4',
              strokeWidth: 1.6,
            });
          }
        }

        if (cellType === CELL.RELAY) {
          depthItems.push({
            key: `rl-${ck}`,
            depth: depth - 0.1,
            kind: 'relay',
            spec: PIECE_SPECS.relay,
            cx: pt.x,
            cy: pt.y,
            opacity: claimedRelays[ck] ? 0.5 : 1,
          });
          contactShadows.push({ key: `cs-rl-${ck}`, kind: 'relay', cx: pt.x, cy: pt.y });
        } else if (cellType === CELL.BLOCKED && !isStory5) {
          depthItems.push({
            key: `wl-${ck}`,
            depth: depth + 0.05,
            kind: 'wall',
            spec: PIECE_SPECS.wall,
            cx: pt.x,
            cy: pt.y,
          });
          contactShadows.push({ key: `cs-wl-${ck}`, kind: 'wall', cx: pt.x, cy: pt.y });
        }

        if (anchorInfo?.pair) {
          const pIdx = pairIndexById[anchorInfo.pair.pairId] ?? 0;
          const locked = Boolean(lockedPaths[anchorInfo.pair.pairId]);
          const claimed = Boolean(claimedByRival[anchorInfo.pair.pairId]);
          const isInvite = isTier1Invite && pIdx === 0;
          // Story 5x5 v10 uses pedestal-free pure statues (`top0/top1/top2`) perching directly on built-in stone pedestals!
          const tSpec = isStory5
            ? (PIECE_SPECS[`top${pIdx % 3}`] || PIECE_SPECS.top0)
            : (isHard && (pIdx % 5) === 2)
              ? PIECE_SPECS.totem2Hard
              : (PIECE_SPECS[`totem${pIdx % 5}`] || PIECE_SPECS.totem0);
          depthItems.push({
            key: `tm-${ck}`,
            depth: depth + 0.12,
            kind: 'totem',
            spec: tSpec,
            cx: pt.x,
            cy: pt.y,
            pairIdx: pIdx,
            color: ALABASTER_PAIR_COLORS[pIdx % ALABASTER_PAIR_COLORS.length],
            glyph: PAIR_GLYPHS[pIdx % PAIR_GLYPHS.length],
            locked,
            claimed,
            isInvite,
          });
          contactShadows.push({
            key: `cs-tm-${ck}`,
            kind: isStory5 ? 'topStatue' : 'totem',
            cx: pt.x,
            cy: pt.y,
          });
          // Localized pedestal / floor bounce directly beneath lanterns & crystals (Hard 7x7 unchanged!)
          if (!claimed && (pIdx % 5 === 0 || pIdx % 5 === 1)) {
            floorBouncePools.push({
              key: `fb-${ck}`,
              cx: pt.x,
              cy: pt.y,
              rx: metrics.cellDiagW * (isStory5 ? 0.34 : 0.48),
              ry: metrics.cellDiagH * (isStory5 ? 0.3 : 0.44),
              color: pIdx % 5 === 0 ? '#F0BE4C' : '#5CCEC8',
              opacity: isStory5 ? 0.14 : (pIdx % 5 === 1 ? 0.22 : 0.16),
            });
          }
        }

        if (bridges[ck]) {
          depthItems.push({
            key: `bg-${ck}`,
            depth: depth + 0.22,
            kind: 'bridge',
            spec: PIECE_SPECS.bridge,
            cx: pt.x,
            cy: pt.y,
            flipX: Boolean(flipByCell[ck]),
          });
          contactShadows.push({ key: `cs-bg-${ck}`, kind: 'bridge', cx: pt.x, cy: pt.y });
          const [bN, bE, bS, bW] = metrics.cellDiamondVerts(r, c, -0.05);
          const shDx = metrics.cellDiagW * 0.13;
          const shDy = metrics.cellDiagH * 0.15;
          bridgeDropShadows.push({
            key: `bds-${ck}`,
            points: ptsToStr([
              { x: bN.x + shDx, y: bN.y + shDy },
              { x: bE.x + shDx * 1.08, y: bE.y + shDy * 1.08 },
              { x: bS.x + shDx * 1.08, y: bS.y + shDy * 1.08 },
              { x: bW.x + shDx * 0.85, y: bW.y + shDy * 0.85 },
            ]),
          });
        }
      }
    }

    depthItems.sort((a, b) => a.depth - b.depth);

    const floorCanalPaths = [];
    const overBridgePaths = [];
    const allRenderPaths = [];
    Object.entries(lockedPaths).forEach(([pairId, pts]) => {
      if (Array.isArray(pts) && pts.length >= 2) {
        allRenderPaths.push({ pairId, pts, isDraft: false });
      }
    });
    if (draft && Array.isArray(draft.path) && draft.path.length >= 2) {
      allRenderPaths.push({ pairId: draft.pairId, pts: draft.path, isDraft: true });
    }

    allRenderPaths.forEach(({ pairId, pts, isDraft }) => {
      const pIdx = pairIndexById[pairId] ?? 0;
      const color = ALABASTER_PAIR_COLORS[pIdx % ALABASTER_PAIR_COLORS.length];
      const coreColor = PAIR_CORE_COLORS[pIdx % PAIR_CORE_COLORS.length];
      const projectedPts = pts.map((p) => ({ ...p, ...metrics.projectCell(p.r, p.c), ck: cellKey(p.r, p.c) }));

      const useStoryBaseAnchors = isStory5 && normalizeQuarterTurn(metrics.quarterTurn) === 0;
      if (projectedPts.length >= 2) {
        const p0 = projectedPts[0];
        const p1 = projectedPts[1];
        const startSnap = useStoryBaseAnchors ? STORY_V7_CANAL_BASE_ANCHORS[p0.ck] : null;
        if (startSnap) {
          projectedPts[0] = {
            ...p0,
            x: metrics.imgLeft + startSnap.u * metrics.imgW,
            y: metrics.imgTop + startSnap.v * metrics.imgH,
          };
        } else if (getAnchorAt(puzzle, p0.r, p0.c)) {
          const firstElbows = isStory5 ? getStoryV7EdgeElbows(p0, p1, metrics) : null;
          const targetStart = firstElbows && firstElbows.length > 0 ? firstElbows[0] : p1;
          projectedPts[0] = {
            ...p0,
            x: p0.x + (targetStart.x - p0.x) * 0.22,
            y: p0.y + (targetStart.y - p0.y) * 0.22,
          };
        }
        const lastIdx = projectedPts.length - 1;
        const pLast = projectedPts[lastIdx];
        const pPrev = projectedPts[lastIdx - 1];
        const endSnap = useStoryBaseAnchors ? STORY_V7_CANAL_BASE_ANCHORS[pLast.ck] : null;
        if (endSnap) {
          projectedPts[lastIdx] = {
            ...pLast,
            x: metrics.imgLeft + endSnap.u * metrics.imgW,
            y: metrics.imgTop + endSnap.v * metrics.imgH,
          };
        } else if (getAnchorAt(puzzle, pLast.r, pLast.c)) {
          const lastElbows = isStory5 ? getStoryV7EdgeElbows(pPrev, pLast, metrics) : null;
          const targetEnd = lastElbows && lastElbows.length > 0 ? lastElbows[lastElbows.length - 1] : pPrev;
          projectedPts[lastIdx] = {
            ...pLast,
            x: pLast.x + (targetEnd.x - pLast.x) * 0.22,
            y: pLast.y + (targetEnd.y - pLast.y) * 0.22,
          };
        }
      }

      let curFloorD = '';
      for (let i = 0; i < projectedPts.length; i += 1) {
        const cur = projectedPts[i];
        const prev = i > 0 ? projectedPts[i - 1] : null;
        const curOver = i > 0 && i < projectedPts.length - 1
          && upperByCell[cur.ck]
          && upperByCell[cur.ck].pairId === pairId
          && upperByCell[cur.ck].isDraft === isDraft;
        const prevOver = prev && i - 1 > 0 && i - 1 < projectedPts.length - 1
          && upperByCell[prev.ck]
          && upperByCell[prev.ck].pairId === pairId
          && upperByCell[prev.ck].isDraft === isDraft;

        if (i === 0) {
          curFloorD = `M ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
        } else if (curOver || prevOver) {
          const mx = (prev.x + cur.x) * 0.5;
          const my = (prev.y + cur.y) * 0.5 + bridgeLiftDy * 0.85;
          const startY = prevOver ? prev.y + bridgeLiftDy : prev.y;
          const endY = curOver ? cur.y + bridgeLiftDy : cur.y;
          overBridgePaths.push({
            key: `ob-${pairId}-${isDraft ? 'd' : 'l'}-${i}`,
            d: `M ${prev.x.toFixed(1)} ${startY.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${cur.x.toFixed(1)} ${endY.toFixed(1)}`,
            color,
            coreColor,
            isDraft,
          });
          if (!curOver) {
            if (curFloorD) {
              floorCanalPaths.push({
                key: `fc-${pairId}-${isDraft ? 'd' : 'l'}-${i}`,
                d: curFloorD,
                color,
                coreColor,
                isDraft,
              });
            }
            curFloorD = `M ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
          }
        } else if (isStory5 && prev) {
          const exactElbows = getStoryV7EdgeElbows(prev, cur, metrics);
          if (exactElbows !== null) {
            exactElbows.forEach((eb) => {
              curFloorD += ` L ${eb.x.toFixed(1)} ${eb.y.toFixed(1)}`;
            });
            curFloorD += ` L ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
          } else if (prev.tier !== cur.tier) {
            const dx = cur.x - prev.x;
            const dy = cur.y - prev.y;
            if (prev.tier > cur.tier) {
              const e1x = prev.x + dx * 0.65;
              const e1y = prev.y + dy * 0.24;
              const e2x = prev.x + dx * 0.65;
              const e2y = prev.y + dy * 0.84;
              curFloorD += ` L ${e1x.toFixed(1)} ${e1y.toFixed(1)} L ${e2x.toFixed(1)} ${e2y.toFixed(1)} L ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
            } else {
              const e1x = prev.x + dx * 0.35;
              const e1y = prev.y + dy * 0.76;
              const e2x = prev.x + dx * 0.35;
              const e2y = prev.y + dy * 0.16;
              curFloorD += ` L ${e1x.toFixed(1)} ${e1y.toFixed(1)} L ${e2x.toFixed(1)} ${e2y.toFixed(1)} L ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
            }
          } else {
            curFloorD += ` L ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
          }
        } else {
          curFloorD += ` L ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
        }
      }
      if (curFloorD && curFloorD.includes('L')) {
        floorCanalPaths.push({
          key: `fc-${pairId}-${isDraft ? 'd' : 'l'}-end`,
          d: curFloorD,
          color,
          coreColor,
          isDraft,
        });
      }
    });

    // Monument Activation Architectural Overflow Spillways on Story 5x5 (`v10` carved parapet & boss grooves!)
    let storyGoldMedallion = null;
    if (isStory5 && normalizeQuarterTurn(metrics.quarterTurn) === 0) {
      const uvPath = (pts) => pts
        .map(([u, v], idx) => `${idx === 0 ? 'M' : 'L'} ${(metrics.imgLeft + u * metrics.imgW).toFixed(1)} ${(metrics.imgTop + v * metrics.imgH).toFixed(1)}`)
        .join(' ');

      if (pairs[0] && lockedPaths[pairs[0].pairId]) {
        floorCanalPaths.push({
          key: 'fc-story-gold-spill',
          d: uvPath([
            [0.472, 0.558],
            [0.588, 0.635],
            [0.415, 0.746],
            [0.352, 0.788],
            [0.352, 0.818],
          ]),
          color: ALABASTER_PAIR_COLORS[0],
          coreColor: PAIR_CORE_COLORS[0],
          isDraft: false,
        });
        storyGoldMedallion = {
          cx: metrics.imgLeft + 0.415 * metrics.imgW,
          cy: metrics.imgTop + 0.746 * metrics.imgH,
          rx: canalStroke * 0.85,
          ry: canalStroke * 0.5,
        };
      }
      if (pairs[1] && lockedPaths[pairs[1].pairId]) {
        floorCanalPaths.push({
          key: 'fc-story-aqua-spill',
          d: uvPath([
            [0.648, 0.72],
            [0.712, 0.764],
            [0.712, 0.786],
          ]),
          color: ALABASTER_PAIR_COLORS[1],
          coreColor: PAIR_CORE_COLORS[1],
          isDraft: false,
        });
        floorCanalPaths.push({
          key: 'fc-story-aqua-arch',
          d: uvPath([
            [0.398, 0.398],
            [0.436, 0.42],
          ]),
          color: ALABASTER_PAIR_COLORS[1],
          coreColor: PAIR_CORE_COLORS[1],
          isDraft: false,
        });
      }
    }

    return {
      isHard,
      isStory5,
      stageAsset,
      canalStroke,
      mortarLines,
      chasmIceRings,
      bridgeDropShadows,
      telegraphHints,
      targetOverlays,
      contactShadows,
      floorBouncePools,
      floorCanalPaths,
      storyGoldMedallion,
      depthItems,
      overBridgePaths,
    };
  }, [
    metrics,
    puzzle,
    previewTelegraph,
    blockedAnchorCells,
    blockedBumpCell,
  ]);

  const floatTranslateY = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -3],
  });

  return (
    <View
      style={[styles.stage, style]}
      onLayout={handleStageLayout}
    >
      {/* Live Three.js 3D Atmospheric Stage */}
      <ThreeStageView
        testID="alabaster-undermap-3d"
        sceneName="under-map"
        style={StyleSheet.absoluteFill}
        reducedMotion={reducedMotion}
        enableGyro={!reducedMotion}
        onSetup={handleSetup}
        onFrame={handleFrame}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        fallback={fallback}
      />

      {/* Hard 7x7 ONLY: Ghostly receding isometric Monument Valley fog monoliths */}
      {metrics && renderedLayers?.isHard ? (
        <GhostMonolithsLayer width={metrics.stageW} height={metrics.stageH} />
      ) : null}

      {/* Stationary Centered Soft Floating Slate Shadow beneath the Floating Temple */}
      {metrics && renderedLayers ? (
        <Svg
          width={metrics.stageW}
          height={metrics.stageH}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            <RadialGradient id="floatingIslandShadow" cx="50%" cy="50%" r="50%">
              <Stop
                offset="0%"
                stopColor="#3A5168"
                stopOpacity={renderedLayers.isHard ? 0.16 : 0.34}
              />
              <Stop
                offset="55%"
                stopColor="#3A5168"
                stopOpacity={renderedLayers.isHard ? 0.06 : 0.15}
              />
              <Stop offset="100%" stopColor="#3A5168" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse
            cx={metrics.stageW * 0.5}
            cy={metrics.imgTop + metrics.imgH * (renderedLayers.isHard ? 1.04 : 1.075)}
            rx={metrics.imgW * (renderedLayers.isHard ? 0.32 : 0.3)}
            ry={metrics.imgH * (renderedLayers.isHard ? 0.06 : 0.068)}
            fill="url(#floatingIslandShadow)"
          />
        </Svg>
      ) : null}

      {/* Studio-Rendered Hybrid Isometric Monument Valley Board */}
      {metrics && renderedLayers ? (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              transform: [
                { translateX: gyroXAnim },
                { translateY: Animated.add(floatTranslateY, gyroYAnim) },
              ],
            },
          ]}
        >
          {/* Base Studio-Rendered Isometric Monument Valley Stage */}
          {renderedLayers.stageAsset ? (
            <Image
              source={renderedLayers.stageAsset}
              resizeMode="contain"
              style={{
                position: 'absolute',
                left: metrics.imgLeft,
                top: metrics.imgTop,
                width: metrics.imgW,
                height: metrics.imgH,
              }}
            />
          ) : null}

          {/* LAYER 1: Mortar, Borderless Translucent Liquid Canals, Localized Floor Bounce, Carved Relay Collars & AO */}
          <Svg
            width={metrics.stageW}
            height={metrics.stageH}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Defs>
              {renderedLayers.floorBouncePools.map((fb) => (
                <RadialGradient key={`def-${fb.key}`} id={`grad-${fb.key}`} cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor={fb.color} stopOpacity={fb.opacity} />
                  <Stop offset="55%" stopColor={fb.color} stopOpacity={fb.opacity * 0.38} />
                  <Stop offset="100%" stopColor={fb.color} stopOpacity={0} />
                </RadialGradient>
              ))}
            </Defs>

            {renderedLayers.mortarLines.map((ln) => (
              <Line
                key={ln.key}
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke="rgba(116, 102, 82, 0.14)"
                strokeWidth={0.8}
              />
            ))}

            {/* Frozen / Stunned crystalline rim over frozen/stunned breach tiles */}
            {renderedLayers.chasmIceRings.map((ci) => (
              <Polygon
                key={ci.key}
                points={ci.points}
                fill={ci.frozen ? 'rgba(103, 232, 249, 0.22)' : 'rgba(196, 181, 253, 0.24)'}
                stroke={ci.frozen ? '#67E8F9' : '#C4B5FD'}
                strokeWidth={1.6}
              />
            ))}

            {/* Soft Directional Cast Arch Shadow Polygons south-east beneath Roman Aqueduct Bridges */}
            {renderedLayers.bridgeDropShadows.map((bds) => (
              <Polygon key={bds.key} points={bds.points} fill="rgba(20, 26, 34, 0.24)" />
            ))}

            {renderedLayers.telegraphHints.map((th) => (
              <Polygon
                key={th.key}
                points={th.points}
                fill={th.danger ? 'rgba(186, 52, 56, 0.16)' : 'rgba(224, 159, 36, 0.10)'}
                stroke={th.danger ? 'rgba(186, 52, 56, 0.65)' : 'rgba(214, 152, 54, 0.44)'}
                strokeWidth={1.25}
              />
            ))}

            {renderedLayers.targetOverlays.map((ov) => (
              <Polygon
                key={ov.key}
                points={ov.points}
                fill={ov.fill}
                stroke={ov.stroke}
                strokeWidth={ov.strokeWidth}
              />
            ))}

            {/* Pure Borderless Translucent Canals (5x5 carved stage) / Soft Sandstone Recessed Canals (7x7) */}
            {renderedLayers.floorCanalPaths.map((cp) => (
              <CarvedStoneCanalGroup
                key={cp.key}
                d={cp.d}
                color={cp.color}
                coreColor={cp.coreColor}
                isDraft={cp.isDraft}
                canalStroke={renderedLayers.canalStroke}
                isCarvedStage={renderedLayers.isStory5}
              />
            ))}

            {/* Subtle Recessed Golden Medallion Boss seated inside v10's carved front-center stone boss when Pair 0 locks */}
            {renderedLayers.storyGoldMedallion ? (
              <Ellipse
                cx={renderedLayers.storyGoldMedallion.cx}
                cy={renderedLayers.storyGoldMedallion.cy}
                rx={renderedLayers.storyGoldMedallion.rx}
                ry={renderedLayers.storyGoldMedallion.ry}
                fill="rgba(232, 180, 62, 0.42)"
                stroke="#B87E1A"
                strokeWidth={1.15}
              />
            ) : null}

            {/* Tight Localized Stone Floor Bounce Pools Directly Beneath Lanterns & Crystals */}
            {renderedLayers.floorBouncePools.map((fb) => (
              <Ellipse
                key={fb.key}
                cx={fb.cx}
                cy={fb.cy}
                rx={fb.rx}
                ry={fb.ry}
                fill={`url(#grad-${fb.key})`}
              />
            ))}

            {/* Grounded Contact AO Shadows (tight pedestal-top shadow for 5x5 pure statues; carved collar for relays!) */}
            {renderedLayers.contactShadows.map((cs) => (
              cs.kind === 'topStatue' ? (
                <Ellipse
                  key={cs.key}
                  cx={cs.cx}
                  cy={cs.cy + 1.0}
                  rx={metrics.cellDiagW * 0.24}
                  ry={metrics.cellDiagH * 0.22}
                  fill="rgba(42, 32, 22, 0.28)"
                />
              ) : cs.kind === 'relay' ? (
                <G key={cs.key}>
                  <Ellipse
                    cx={cs.cx}
                    cy={cs.cy - 1.2}
                    rx={metrics.cellDiagW * 0.4}
                    ry={metrics.cellDiagH * 0.37}
                    fill="none"
                    stroke="#9A8C7A"
                    strokeWidth={1.5}
                    opacity={0.45}
                  />
                  <Ellipse
                    cx={cs.cx}
                    cy={cs.cy + 1.2}
                    rx={metrics.cellDiagW * 0.4}
                    ry={metrics.cellDiagH * 0.37}
                    fill="none"
                    stroke="#F5EDE0"
                    strokeWidth={1.5}
                    opacity={0.72}
                  />
                  <Ellipse
                    cx={cs.cx}
                    cy={cs.cy + 0.8}
                    rx={metrics.cellDiagW * 0.36}
                    ry={metrics.cellDiagH * 0.33}
                    fill="rgba(44, 34, 24, 0.28)"
                  />
                </G>
              ) : (
                <G key={cs.key}>
                  <Ellipse
                    cx={cs.cx}
                    cy={cs.cy + 1.1}
                    rx={metrics.cellDiagW * (cs.kind === 'bridge' ? 0.38 : 0.32)}
                    ry={metrics.cellDiagH * (cs.kind === 'bridge' ? 0.32 : 0.27)}
                    fill={cs.kind === 'bridge' ? 'rgba(32, 26, 20, 0.32)' : 'rgba(40, 32, 24, 0.28)'}
                  />
                  <Ellipse
                    cx={cs.cx + metrics.cellDiagW * 0.08}
                    cy={cs.cy + metrics.cellDiagH * 0.07}
                    rx={metrics.cellDiagW * 0.35}
                    ry={metrics.cellDiagH * 0.3}
                    fill="rgba(56, 44, 32, 0.16)"
                  />
                </G>
              )
            ))}
          </Svg>

          {/* LAYER 2: Painter Depth-Sorted (`vr + vc` ascending) Studio-Rendered Pieces (incl. Flush v5 Obsidian Basins!) */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {renderedLayers.depthItems.map((item) => {
              const src = ALABASTER_ASSETS?.[item.spec.assetKey] || null;
              const hardFactor = renderedLayers.isHard
                && (item.kind === 'totem' || item.kind === 'wall' || item.kind === 'relay')
                ? 0.9
                : 1;
              const pw = metrics.cellDiagW * item.spec.wScale * hardFactor;
              const ph = pw / item.spec.aspect;
              const left = item.cx - pw * 0.5;
              const top = item.cy - ph * item.spec.footV;

              return (
                <View
                  key={item.key}
                  style={{
                    position: 'absolute',
                    left,
                    top,
                    width: pw,
                    height: ph,
                    opacity: item.opacity ?? 1,
                  }}
                >
                  {!renderedLayers.isStory5 && item.kind === 'totem' && (item.spec.halo || item.locked || item.isInvite) ? (
                    <Svg
                      width={pw * 1.45}
                      height={pw * 1.45}
                      style={{
                        position: 'absolute',
                        left: -pw * 0.225,
                        top: ph * 0.14 - pw * 0.225,
                      }}
                    >
                      <Defs>
                        <RadialGradient id={`halo-${item.key}`} cx="50%" cy="50%" r="50%">
                          <Stop
                            offset="0%"
                            stopColor={item.claimed ? '#BA3438' : (item.spec.halo || item.color)}
                            stopOpacity={item.locked ? 0.3 : item.isInvite ? 0.24 : 0.18}
                          />
                          <Stop
                            offset="55%"
                            stopColor={item.claimed ? '#BA3438' : (item.spec.halo || item.color)}
                            stopOpacity={item.locked ? 0.12 : 0.08}
                          />
                          <Stop
                            offset="100%"
                            stopColor={item.claimed ? '#BA3438' : (item.spec.halo || item.color)}
                            stopOpacity={0}
                          />
                        </RadialGradient>
                      </Defs>
                      <Circle cx={pw * 0.725} cy={pw * 0.725} r={pw * 0.7} fill={`url(#halo-${item.key})`} />
                    </Svg>
                  ) : null}

                  {src ? (
                    <Image
                      source={src}
                      resizeMode="contain"
                      style={[
                        styles.pieceImg,
                        item.flipX && { transform: [{ scaleX: -1 }] },
                        item.claimed && { opacity: 0.62 },
                      ]}
                    />
                  ) : null}

                  {item.kind === 'totem' && item.claimed ? (
                    <View
                      style={[
                        styles.claimedRing,
                        {
                          left: pw * 0.18,
                          bottom: ph * 0.08,
                          width: pw * 0.64,
                          height: pw * 0.34,
                        },
                      ]}
                    />
                  ) : null}

                  {item.kind === 'totem' && colorBlindMode ? (
                    <View style={styles.cbBadge}>
                      <Text style={styles.cbBadgeText}>{item.glyph}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>

          {/* LAYER 3: Elevated Over-Bridge Translucent Liquid Canal Ribbons */}
          {renderedLayers.overBridgePaths.length > 0 ? (
            <Svg
              width={metrics.stageW}
              height={metrics.stageH}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            >
              {renderedLayers.overBridgePaths.map((op) => (
                <CarvedStoneCanalGroup
                  key={op.key}
                  d={op.d}
                  color={op.color}
                  coreColor={op.coreColor}
                  isDraft={op.isDraft}
                  canalStroke={renderedLayers.canalStroke}
                  isCarvedStage={renderedLayers.isStory5}
                />
              ))}
            </Svg>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  pieceImg: {
    width: '100%',
    height: '100%',
  },
  claimedRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#B22A2A',
    backgroundColor: 'rgba(178, 42, 42, 0.22)',
  },
  cbBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(31, 34, 36, 0.88)',
    borderWidth: 1,
    borderColor: '#FDFBF7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cbBadgeText: {
    color: '#FDFBF7',
    fontSize: 10,
    fontWeight: '700',
  },
});
