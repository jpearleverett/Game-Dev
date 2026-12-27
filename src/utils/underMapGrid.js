/**
 * Marden Ley-Line Cartography — Pure Grid Puzzle Engine for the Under-Map.
 *
 * Replaces the old blind-pair constellation quiz with a tactile, replayable
 * spatial routing game inspired by Flow Free + Into the Breach:
 *   - 5x5 (Ch 1) -> 6x6 (Ch 2-8 / Daily) -> 7x7 (Ch 9-12 Finale)
 *   - Guaranteed-solvable disjoint non-crossing routes carved before placing
 *     barricades, Signal Relays, and The Other Reader's Crimson Breaches.
 *   - Deterministic BFS rival telegraphing shows the exact next 2 tiles
 *     The Other Reader will corrupt when you lock a circuit — turning route
 *     order, walling-off corridors, and the 4 story-fueled Clue Tools
 *     (BRIDGE, CLEAR, FREEZE, PURGE) into genuine tactical decisions.
 *
 * Pure JS, zero React Native dependencies, 100% deterministic for a given seed.
 */

import { FRAGMENT_KIND, isMotif, normalizeUnderMap } from '../data/underMap';

const relationKey = (a, b) => {
  const sa = String(a || '');
  const sb = String(b || '');
  return sa < sb ? `${sa}|${sb}` : `${sb}|${sa}`;
};

export const CELL = {
  OPEN: 'open',
  BLOCKED: 'blocked',
  RELAY: 'relay',
  BREACH: 'breach',
  CRIMSON: 'crimson',
};

export const TOOL_IDS = ['bridge', 'clear', 'freeze', 'purge'];

export const TOOL_META = {
  bridge: {
    id: 'bridge',
    label: 'BRIDGE',
    icon: 'bridge',
    kind: FRAGMENT_KIND.SYMBOL,
    color: '#F1C572',
    shortDesc: 'Place on a street so two lines can cross.',
    needsTarget: true,
  },
  clear: {
    id: 'clear',
    label: 'CLEAR',
    icon: 'pickaxe',
    kind: FRAGMENT_KIND.PLACE,
    color: '#67E8F9',
    shortDesc: 'Shatter a barricaded alley into open street.',
    needsTarget: true,
  },
  freeze: {
    id: 'freeze',
    label: 'FREEZE',
    icon: 'snowflake',
    kind: FRAGMENT_KIND.PERSON,
    color: '#F48A78',
    shortDesc: 'Stall The Other Reader on your next lock.',
    needsTarget: false,
  },
  purge: {
    id: 'purge',
    label: 'PURGE',
    icon: 'fire',
    kind: FRAGMENT_KIND.PHENOMENON,
    color: '#A78BFA',
    shortDesc: 'Burn away 1 crimson tile or stun a breach.',
    needsTarget: true,
  },
};

export const PAIR_PALETTE = [
  {
    id: 'amber',
    color: '#F1C572',
    glow: 'rgba(241, 197, 114, 0.48)',
    bg: 'rgba(241, 197, 114, 0.16)',
    glyph: 'A',
    icon: 'seal-variant',
  },
  {
    id: 'cyan',
    color: '#67E8F9',
    glow: 'rgba(103, 232, 249, 0.48)',
    bg: 'rgba(103, 232, 249, 0.16)',
    glyph: 'B',
    icon: 'compass-outline',
  },
  {
    id: 'violet',
    color: '#A78BFA',
    glow: 'rgba(167, 139, 250, 0.48)',
    bg: 'rgba(167, 139, 250, 0.16)',
    glyph: 'C',
    icon: 'shimmer',
  },
  {
    id: 'coral',
    color: '#F48A78',
    glow: 'rgba(244, 138, 120, 0.48)',
    bg: 'rgba(244, 138, 120, 0.16)',
    glyph: 'D',
    icon: 'eye-outline',
  },
];

const KIND_ICON = {
  [FRAGMENT_KIND.SYMBOL]: 'seal-variant',
  [FRAGMENT_KIND.PLACE]: 'map-marker-outline',
  [FRAGMENT_KIND.PERSON]: 'account-outline',
  [FRAGMENT_KIND.PHENOMENON]: 'shimmer',
};

const PRACTICE_PAIRS = [
  {
    aLabel: 'Cold Wax Seal',
    bLabel: 'Silver Ledger Ink',
    aDetail: 'Wax that stays chilled to the touch even beside a desk lamp.',
    bDetail: 'Ink that only resolves when tilted away from direct light.',
    revelation: 'The seal and ink share a temperature Marden no longer records on surface maps.',
    kind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Fulton Exchange',
    bLabel: 'Drowned Arcade',
    aDetail: 'Soaped windows where the harbor freight ledgers used to clear.',
    bDetail: 'A brick arcade visible only in puddles after midnight rain.',
    revelation: 'The old exchange basement opens directly onto a street erased in 1952.',
    kind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Tully’s Back Booth',
    bLabel: 'Unmailed Envelope',
    aDetail: 'Corner booth with a brass payphone that still clicks when lifted.',
    bDetail: 'Postmarked three days ahead of tonight’s date.',
    revelation: 'Whoever leaves the dead letters uses routes that cut under the waterfront.',
    kind: FRAGMENT_KIND.PHENOMENON,
  },
  {
    aLabel: 'Margot’s Key',
    bLabel: 'Harbor Signal Bell',
    aDetail: 'Stamped with an annex vault number missing from civic rolls.',
    bDetail: 'Rings once on fogless nights when no vessel enters port.',
    revelation: 'Every bell strike aligns with an erased doorway reappearing in Marden.',
    kind: FRAGMENT_KIND.PERSON,
  },
];

export const cellKey = (r, c) => `${r},${c}`;

export const parseCellKey = (k) => {
  const [r, c] = String(k).split(',').map(Number);
  return { r, c };
};

export const isAdjacent = (a, b) => (
  Boolean(a && b) && (Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1)
);

export const directionBetween = (from, to) => {
  if (!from || !to) return 'right';
  if (to.r < from.r) return 'up';
  if (to.r > from.r) return 'down';
  if (to.c < from.c) return 'left';
  return 'right';
};

const DIRS = [
  { dr: -1, dc: 0, dir: 'up' },
  { dr: 1, dc: 0, dir: 'down' },
  { dr: 0, dc: -1, dir: 'left' },
  { dr: 0, dc: 1, dir: 'right' },
];

/** Deterministic 32-bit FNV-1a string hash. */
export function hashSeed(input) {
  let h = 2166136261 >>> 0;
  const s = String(input || 'marden');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

/** Deterministic PRNG (mulberry32). */
export function createRng(seed) {
  let a = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Board spec scaling cleanly across Acts 1-4 and Desk Daily/Practice modes. */
export function getBoardSpec({ chapter = 1, mode = 'story', availableRelations = 3 } = {}) {
  const ch = Number.isFinite(Number(chapter)) ? Math.max(1, Number(chapter)) : 1;
  if (mode === 'daily' || mode === 'practice') {
    return {
      size: 6,
      targetPairs: 3,
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 4,
      surgeSteps: 2,
      actLabel: mode === 'daily' ? 'DAILY DRIFT' : 'PRACTICE GRID',
    };
  }
  if (ch <= 1) {
    return {
      size: 5,
      targetPairs: Math.max(2, Math.min(3, availableRelations || 3)),
      breachCount: 1,
      relayCount: 0,
      barricadeCount: 2,
      surgeSteps: 2,
      actLabel: 'ACT I · 5×5',
    };
  }
  if (ch <= 4) {
    return {
      size: 6,
      targetPairs: Math.max(2, Math.min(3, availableRelations || 3)),
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 4,
      surgeSteps: 2,
      actLabel: 'ACT II · 6×6',
    };
  }
  if (ch <= 8) {
    return {
      size: 6,
      targetPairs: Math.max(3, Math.min(4, availableRelations || 3)),
      breachCount: 2,
      relayCount: 1,
      barricadeCount: 4,
      surgeSteps: 2,
      actLabel: 'ACT III · 6×6',
    };
  }
  return {
    size: 7,
    targetPairs: Math.max(3, Math.min(4, availableRelations || 4)),
    breachCount: 2,
    relayCount: 2,
    barricadeCount: 5,
    surgeSteps: 2,
    actLabel: 'FINALE · 7×7',
  };
}

/**
 * Derive tactical Clue Tool charges directly from the story fragments & motifs
 * Ray Coyle collected while reading (plus any banked daily bonus charge).
 */
export function computeToolLoadout(map, { dailyBonus = 0, mode = 'story' } = {}) {
  const m = normalizeUnderMap(map);
  const frags = Array.isArray(m.fragments) ? m.fragments : [];

  const countKind = (kind) => frags.filter((f) => f && f.kind === kind).length;
  const motifKind = (kind) => frags.filter((f) => f && f.kind === kind && isMotif(f)).length;

  let bridge = countKind(FRAGMENT_KIND.SYMBOL) > 0 ? 1 : 0;
  let clear = countKind(FRAGMENT_KIND.PLACE) > 0 ? 1 : 0;
  let freeze = countKind(FRAGMENT_KIND.PERSON) > 0 ? 1 : 0;
  let purge = countKind(FRAGMENT_KIND.PHENOMENON) > 0 ? 1 : 0;

  if (motifKind(FRAGMENT_KIND.SYMBOL) > 0) bridge += 1;
  if (motifKind(FRAGMENT_KIND.PLACE) > 0) clear += 1;
  if (motifKind(FRAGMENT_KIND.PERSON) > 0) freeze += 1;
  if (motifKind(FRAGMENT_KIND.PHENOMENON) > 0) purge += 1;

  // Baseline kit so even fresh/practice/empty-clue boards always have fun agency.
  if (mode === 'daily' || mode === 'practice') {
    bridge = Math.max(bridge, 1);
    clear = Math.max(clear, 1);
    freeze = Math.max(freeze, 1);
    purge = Math.max(purge, 1);
  } else {
    const total = bridge + clear + freeze + purge;
    if (total < 2) {
      bridge = Math.max(bridge, 1);
      purge = Math.max(purge, 1);
    }
  }

  // Daily banked bonus grants an extra tactical tool charge (preferring purge then bridge).
  const bonus = Math.max(0, Number(dailyBonus) || 0);
  for (let i = 0; i < bonus; i += 1) {
    if (i % 2 === 0) purge += 1;
    else bridge += 1;
  }

  return {
    bridge: Math.min(3, bridge),
    clear: Math.min(3, clear),
    freeze: Math.min(3, freeze),
    purge: Math.min(3, purge),
  };
}

/**
 * Pick which truth pairs appear on this board:
 *  - Story / Daily mode prioritizes unmapped & foil-claimed relations from `map.relations`
 *  - If fewer than `targetPairs` real relations exist (e.g. player already mapped
 *    most of the chapter, or Practice mode), supplements with evocative Marden
 *    landmark pairs built from held fragments or atmospheric defaults.
 */
export function selectBoardPairs(map, { targetPairs = 3, mode = 'story', seed = '001A' } = {}) {
  const m = normalizeUnderMap(map);
  const fragById = new Map(m.fragments.map((f) => [f.id, f]));
  const connByKey = new Map(m.connections.map((c) => [relationKey(c.a, c.b), c]));

  const storyCandidates = [];
  if (mode !== 'practice') {
    for (const rel of m.relations) {
      const k = relationKey(rel.a, rel.b);
      const existing = connByKey.get(k);
      // Include unmapped relations AND foil-claimed / unresolved ones so players can reclaim them!
      if (!existing || existing.foilClaimed || existing.unresolvedReading) {
        const fa = fragById.get(rel.a);
        const fb = fragById.get(rel.b);
        if (fa && fb) {
          storyCandidates.push({
            pairId: `rel_${rel.id || k}`,
            relationId: rel.id || k,
            isStoryRelation: true,
            wasFoilClaimed: Boolean(existing?.foilClaimed),
            aId: fa.id,
            bId: fb.id,
            aLabel: fa.label,
            bLabel: fb.label,
            aDetail: fa.detail || '',
            bDetail: fb.detail || '',
            aKind: fa.kind,
            bKind: fb.kind,
            revelation: rel.revelation,
            scope: rel.scope === 'arc' ? 'arc' : 'chapter',
          });
        }
      }
    }
  }

  // Deterministic order: prioritize foil-claimed first, then unmapped newest-first.
  storyCandidates.sort((x, y) => Number(y.wasFoilClaimed) - Number(x.wasFoilClaimed));

  const picked = storyCandidates.slice(0, targetPairs);

  // Supplement with fragment-flavored or atmospheric Marden pairs when needed
  // (e.g. Practice mode or Daily Stir on an already-clean map).
  if (picked.length < targetPairs) {
    const rng = createRng(`${seed}_practice_pairs`);
    const pool = shuffled(PRACTICE_PAIRS, rng);
    const usedFragLabels = new Set();
    picked.forEach((p) => {
      usedFragLabels.add(p.aLabel);
      usedFragLabels.add(p.bLabel);
    });

    const spareFrags = m.fragments.filter((f) => f && !usedFragLabels.has(f.label));

    let poolIdx = 0;
    while (picked.length < targetPairs) {
      const idx = picked.length;
      if (spareFrags.length >= 2) {
        const fa = spareFrags.shift();
        const fb = spareFrags.shift();
        picked.push({
          pairId: `drift_${idx}_${fa.id}`,
          relationId: null,
          isStoryRelation: false,
          wasFoilClaimed: false,
          aId: fa.id,
          bId: fb.id,
          aLabel: fa.label,
          bLabel: fb.label,
          aDetail: fa.detail || 'An anomaly pinned from Marden.',
          bDetail: fb.detail || 'A drifting echo on the Under-Map.',
          aKind: fa.kind,
          bKind: fb.kind,
          revelation: `Linking "${fa.label}" and "${fb.label}" stabilizes the hidden district around them.`,
          scope: 'drift',
        });
      } else {
        const template = pool[poolIdx % pool.length];
        poolIdx += 1;
        picked.push({
          pairId: `synth_${idx}_${poolIdx}`,
          relationId: null,
          isStoryRelation: false,
          wasFoilClaimed: false,
          aId: `synth_a_${idx}`,
          bId: `synth_b_${idx}`,
          aLabel: template.aLabel,
          bLabel: template.bLabel,
          aDetail: template.aDetail,
          bDetail: template.bDetail,
          aKind: template.kind,
          bKind: template.kind,
          revelation: template.revelation,
          scope: 'drift',
        });
      }
    }
  }

  return picked.map((pair, idx) => {
    const palette = PAIR_PALETTE[idx % PAIR_PALETTE.length];
    return {
      ...pair,
      color: palette.color,
      glow: palette.glow,
      bg: palette.bg,
      glyph: palette.glyph,
      aIcon: KIND_ICON[pair.aKind] || palette.icon,
      bIcon: KIND_ICON[pair.bKind] || palette.icon,
    };
  });
}

/**
 * Carve `pairCount` guaranteed disjoint, non-crossing twisting solution paths
 * on a `size x size` grid. Returns array of paths, where each path is
 * `[{ r, c }, ...]` of length >= 4 with endpoints at Manhattan distance >= 2.
 */
function carveDisjointRoutes(size, pairCount, rng) {
  const minLen = size <= 5 ? 4 : 5;
  const maxLen = size <= 5 ? 7 : size === 6 ? 9 : 11;
  let best = null;
  let bestScore = -1;

  const allCells = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      allCells.push({ r, c });
    }
  }

  for (let attempt = 0; attempt < 48; attempt += 1) {
    const used = new Set();
    const routes = [];
    let ok = true;

    for (let p = 0; p < pairCount; p += 1) {
      const candidates = shuffled(
        allCells.filter((cell) => !used.has(cellKey(cell.r, cell.c))),
        rng,
      );
      let carved = null;
      const targetLen = minLen + Math.floor(rng() * (maxLen - minLen + 1));

      for (let sIdx = 0; sIdx < Math.min(candidates.length, 10); sIdx += 1) {
        const start = candidates[sIdx];
        const path = [start];
        const localUsed = new Set([cellKey(start.r, start.c)]);
        let lastDir = null;
        let turns = 0;

        for (let step = 0; step < targetLen - 1; step += 1) {
          const cur = path[path.length - 1];
          const nexts = [];
          for (const d of DIRS) {
            const nr = cur.r + d.dr;
            const nc = cur.c + d.dc;
            if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
            const nk = cellKey(nr, nc);
            if (used.has(nk) || localUsed.has(nk)) continue;

            // Avoid self-touching corners (prevents trivial shortcuts that bypass the carved route)
            let touchesEarlier = false;
            for (let k = 0; k < path.length - 1; k += 1) {
              if (Math.abs(path[k].r - nr) + Math.abs(path[k].c - nc) === 1) {
                touchesEarlier = true;
                break;
              }
            }
            if (touchesEarlier) continue;

            const isTurn = lastDir != null && lastDir !== d.dir;
            const weight = (isTurn ? 2.2 : 1.0) + rng() * 1.4;
            nexts.push({ r: nr, c: nc, dir: d.dir, isTurn, weight });
          }
          if (!nexts.length) break;
          nexts.sort((a, b) => b.weight - a.weight);
          const pick = nexts[0];
          if (pick.isTurn) turns += 1;
          lastDir = pick.dir;
          path.push({ r: pick.r, c: pick.c });
          localUsed.add(cellKey(pick.r, pick.c));
        }

        const end = path[path.length - 1];
        const dist = Math.abs(start.r - end.r) + Math.abs(start.c - end.c);
        if (path.length >= minLen && dist >= 2 && (turns >= 1 || path.length >= 4)) {
          carved = { path, turns, dist };
          break;
        }
      }

      if (!carved) {
        ok = false;
        break;
      }
      carved.path.forEach((cell) => used.add(cellKey(cell.r, cell.c)));
      routes.push(carved);
    }

    if (!ok) continue;

    // Require enough remaining space for obstacles + rival breach(es)
    const freeCount = size * size - used.size;
    if (freeCount < 3) continue;

    const minDist = Math.min(...routes.map((rt) => rt.dist));
    const totalTurns = routes.reduce((acc, rt) => acc + rt.turns, 0);
    const idealFree = Math.round(size * size * 0.34);
    const freeScore = Math.max(0, 12 - Math.abs(freeCount - idealFree));
    const score = minDist * 6 + totalTurns * 3 + freeScore;

    if (score > bestScore) {
      bestScore = score;
      best = routes.map((rt) => rt.path);
    }
  }

  if (best) return best;

  // Deterministic guaranteed-solvable fallback: clean serpentine bands
  const fallback = [];
  for (let p = 0; p < pairCount; p += 1) {
    const r = Math.min(size - 1, p * (size >= 6 ? 1 : 2));
    const path = [];
    for (let c = 0; c < size - 1; c += 1) {
      path.push({ r, c });
    }
    fallback.push(path);
  }
  return fallback;
}

/**
 * Shortest BFS distance from `start` to any cell in `targets` avoiding `blockedSet`.
 */
function bfsShortestPath(size, startCells, targetSet, wallSet) {
  const queue = [];
  const visited = new Set();
  const parent = new Map();

  for (const sc of startCells) {
    const sk = cellKey(sc.r, sc.c);
    visited.add(sk);
    queue.push({ r: sc.r, c: sc.c, dist: 0 });
  }

  let foundKey = null;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    const ck = cellKey(cur.r, cur.c);
    if (cur.dist > 0 && targetSet.has(ck)) {
      foundKey = ck;
      break;
    }
    for (const d of DIRS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      const nk = cellKey(nr, nc);
      if (visited.has(nk)) continue;
      // Target anchors are enterable even if they are special cells; walls are not
      if (wallSet.has(nk) && !targetSet.has(nk)) continue;
      visited.add(nk);
      parent.set(nk, ck);
      queue.push({ r: nr, c: nc, dist: cur.dist + 1 });
    }
  }

  if (!foundKey) return null;

  // Reconstruct path excluding the starting crimson cell
  const steps = [];
  let cursor = foundKey;
  while (parent.has(cursor)) {
    const prev = parent.get(cursor);
    steps.push({ from: parseCellKey(prev), to: parseCellKey(cursor) });
    cursor = prev;
  }
  steps.reverse();
  return steps;
}

/**
 * Compute The Other Reader's *Into the Breach*-style telegraphed next surge.
 * Shows the exact 1..`surgeSteps` cells the crimson ink will claim next unless
 * blocked by a locked conduit, frozen, or purged.
 */
export function computeRivalTelegraph(state) {
  const { size, cells, pairs, lockedPaths, claimedByRival, rivalFrozenTurns, surgeSteps = 2 } = state;

  const activePairs = pairs.filter((p) => !lockedPaths[p.pairId] && !claimedByRival[p.pairId]);
  if (activePairs.length === 0) {
    return { frozen: false, contained: true, steps: [], targetKeys: [], threatenedPairId: null };
  }

  if (rivalFrozenTurns > 0) {
    return { frozen: true, contained: false, steps: [], targetKeys: [], threatenedPairId: null };
  }

  const crimsonSources = [];
  const wallSet = new Set();

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const t = cells[r][c];
      const k = cellKey(r, c);
      if (t === CELL.BREACH || t === CELL.CRIMSON) {
        crimsonSources.push({ r, c });
      } else if (t === CELL.BLOCKED) {
        wallSet.add(k);
      }
    }
  }

  // All locked conduit cells act as glowing walls against The Other Reader!
  Object.values(lockedPaths).forEach((path) => {
    if (!Array.isArray(path)) return;
    path.forEach((pt) => wallSet.add(cellKey(pt.r, pt.c)));
  });

  // Already-claimed anchor endpoints also act as static walls
  pairs.forEach((p) => {
    if (claimedByRival[p.pairId] || lockedPaths[p.pairId]) {
      wallSet.add(cellKey(p.a.r, p.a.c));
      wallSet.add(cellKey(p.b.r, p.b.c));
    }
  });

  if (crimsonSources.length === 0) {
    return { frozen: false, contained: true, steps: [], targetKeys: [], threatenedPairId: null };
  }

  const anchorTargets = new Map();
  activePairs.forEach((p) => {
    anchorTargets.set(cellKey(p.a.r, p.a.c), p.pairId);
    anchorTargets.set(cellKey(p.b.r, p.b.c), p.pairId);
  });

  const targetSet = new Set(anchorTargets.keys());
  const fullPath = bfsShortestPath(size, crimsonSources, targetSet, wallSet);
  if (!fullPath || fullPath.length === 0) {
    return { frozen: false, contained: true, steps: [], targetKeys: [], threatenedPairId: null };
  }

  const steps = fullPath.slice(0, surgeSteps).map((seg) => {
    const tk = cellKey(seg.to.r, seg.to.c);
    return {
      from: seg.from,
      to: seg.to,
      key: tk,
      dir: directionBetween(seg.from, seg.to),
      willClaimPairId: anchorTargets.get(tk) || null,
    };
  });

  const targetKeys = steps.map((s) => s.key);
  const lastStep = fullPath[fullPath.length - 1];
  const threatenedPairId = anchorTargets.get(cellKey(lastStep.to.r, lastStep.to.c)) || null;

  return {
    frozen: false,
    contained: false,
    steps,
    targetKeys,
    threatenedPairId,
    distanceToAnchor: fullPath.length,
  };
}

/**
 * Build a fresh, guaranteed-solvable Under-Map grid puzzle state.
 */
export function buildUnderMapPuzzle({
  map,
  chapter = 1,
  caseNumber = '001A',
  mode = 'story', // 'story' | 'daily' | 'practice'
  seedSalt = 0,
  dailyBonus = 0,
} = {}) {
  const m = normalizeUnderMap(map);
  const unmappedCount = m.relations.filter((rel) => {
    const k = relationKey(rel.a, rel.b);
    const conn = m.connections.find((c) => relationKey(c.a, c.b) === k);
    return !conn || conn.foilClaimed || conn.unresolvedReading;
  }).length;

  const spec = getBoardSpec({ chapter, mode, availableRelations: unmappedCount });
  const seed = `${mode}_${caseNumber || '001A'}_ch${chapter}_s${seedSalt}`;
  const rng = createRng(seed);

  const selectedPairs = selectBoardPairs(m, {
    targetPairs: spec.targetPairs,
    mode,
    seed,
  });

  const routes = carveDisjointRoutes(spec.size, selectedPairs.length, rng);

  const pairs = selectedPairs.map((pair, idx) => {
    const route = routes[idx];
    return {
      ...pair,
      a: { ...route[0] },
      b: { ...route[route.length - 1] },
      solutionRoute: route,
    };
  });

  const solutionSet = new Set();
  const anchorSet = new Set();
  pairs.forEach((p) => {
    p.solutionRoute.forEach((pt) => solutionSet.add(cellKey(pt.r, pt.c)));
    anchorSet.add(cellKey(p.a.r, p.a.c));
    anchorSet.add(cellKey(p.b.r, p.b.c));
  });

  // Initialize blank open grid
  const cells = Array.from({ length: spec.size }, () => (
    Array.from({ length: spec.size }, () => CELL.OPEN)
  ));

  // Collect unused cells (strictly NOT on any guaranteed solution route!)
  const freeCells = [];
  for (let r = 0; r < spec.size; r += 1) {
    for (let c = 0; c < spec.size; c += 1) {
      const k = cellKey(r, c);
      if (!solutionSet.has(k)) {
        freeCells.push({ r, c });
      }
    }
  }

  // Place Crimson Breaches at fair tactical distance (>= 2 from nearest anchor)
  const breaches = [];
  const breachCandidates = shuffled(freeCells, rng)
    .map((cell) => {
      let minAnchorDist = Infinity;
      pairs.forEach((p) => {
        minAnchorDist = Math.min(
          minAnchorDist,
          Math.abs(cell.r - p.a.r) + Math.abs(cell.c - p.a.c),
          Math.abs(cell.r - p.b.r) + Math.abs(cell.c - p.b.c),
        );
      });
      return { ...cell, minAnchorDist };
    })
    // Prefer distance 3 (dramatic 2-tile Turn 1 surge stopping 1 step shy of anchor -> fair response!)
    .sort((x, y) => {
      const score = (d) => (d === 3 ? 24 : d >= 4 ? 16 : d === 2 ? 10 : 1);
      return score(y.minAnchorDist) - score(x.minAnchorDist);
    });

  const usedSpecial = new Set();
  for (const cand of breachCandidates) {
    if (breaches.length >= spec.breachCount) break;
    // Keep dual breaches spaced apart
    if (breaches.some((b) => Math.abs(b.r - cand.r) + Math.abs(b.c - cand.c) < 2)) continue;
    cells[cand.r][cand.c] = CELL.BREACH;
    breaches.push({ r: cand.r, c: cand.c });
    usedSpecial.add(cellKey(cand.r, cand.c));
  }

  // Place Barricades strictly on remaining unused cells
  const barricadePool = shuffled(
    freeCells.filter((cell) => !usedSpecial.has(cellKey(cell.r, cell.c))),
    rng,
  );
  let barricadesPlaced = 0;
  for (const cell of barricadePool) {
    if (barricadesPlaced >= spec.barricadeCount) break;
    cells[cell.r][cell.c] = CELL.BLOCKED;
    usedSpecial.add(cellKey(cell.r, cell.c));
    barricadesPlaced += 1;
  }

  // Place Signal Relays on interior route cells (non-anchor) so routing rewards tactical detours
  let relaysPlaced = 0;
  const interiorCells = [];
  pairs.forEach((p) => {
    for (let i = 1; i < p.solutionRoute.length - 1; i += 1) {
      const pt = p.solutionRoute[i];
      if (!anchorSet.has(cellKey(pt.r, pt.c))) {
        interiorCells.push(pt);
      }
    }
  });
  for (const pt of shuffled(interiorCells, rng)) {
    if (relaysPlaced >= spec.relayCount) break;
    const k = cellKey(pt.r, pt.c);
    if (usedSpecial.has(k)) continue;
    cells[pt.r][pt.c] = CELL.RELAY;
    usedSpecial.add(k);
    relaysPlaced += 1;
  }

  const tools = computeToolLoadout(m, { dailyBonus, mode });

  const baseState = {
    seed,
    mode,
    size: spec.size,
    actLabel: spec.actLabel,
    surgeSteps: spec.surgeSteps,
    cells,
    pairs,
    breaches,
    bridges: {},           // { "r,c": true } — street cells supporting 2 crossing conduits
    claimedRelays: {},     // { "r,c": pairId }
    lockedPaths: {},       // { [pairId]: [{ r, c }, ...] }
    claimedByRival: {},    // { [pairId]: true }
    draft: null,           // { pairId, path: [{ r, c }, ...] }
    activeTool: null,      // 'bridge' | 'clear' | 'freeze' | 'purge' | null
    tools,
    rivalFrozenTurns: 0,
    turnsTaken: 0,
    toolsUsed: 0,
    lastEvent: null,       // { type, message, pairId?, tone }
    status: 'playing',     // 'playing' | 'mastery' | 'complete' | 'scarred'
  };

  return {
    ...baseState,
    telegraph: computeRivalTelegraph(baseState),
  };
}

/** Return the pair (and endpoint 'a'|'b') located at (r, c), if any. */
export function getAnchorAt(state, r, c) {
  for (const p of state.pairs) {
    if (p.a.r === r && p.a.c === c) return { pair: p, end: 'a' };
    if (p.b.r === r && p.b.c === c) return { pair: p, end: 'b' };
  }
  return null;
}

/** Return array of pairIds whose locked conduit passes through (r, c). */
export function getLockedPairsAt(state, r, c) {
  const hits = [];
  for (const [pairId, path] of Object.entries(state.lockedPaths || {})) {
    if (Array.isArray(path) && path.some((pt) => pt.r === r && pt.c === c)) {
      hits.push(pairId);
    }
  }
  return hits;
}

/** Can a draft conduit for `pairId` legally enter cell `(r, c)`? */
export function canEnterCell(state, pairId, r, c) {
  if (r < 0 || r >= state.size || c < 0 || c >= state.size) return false;
  const k = cellKey(r, c);
  const cellType = state.cells[r][c];

  // Cannot enter barricades, breaches, or crimson spread
  if (cellType === CELL.BLOCKED || cellType === CELL.BREACH || cellType === CELL.CRIMSON) {
    return false;
  }

  // Check anchors: can ONLY enter our OWN pair's anchors
  const anchor = getAnchorAt(state, r, c);
  if (anchor && anchor.pair.pairId !== pairId) {
    return false;
  }

  // Check existing locked paths: blocked UNLESS this cell has a BRIDGE and < 2 conduits
  const occupiers = getLockedPairsAt(state, r, c).filter((id) => id !== pairId);
  if (occupiers.length > 0) {
    if (state.bridges[k] && occupiers.length < 2) {
      return true;
    }
    return false;
  }

  return true;
}

/** Begin dragging/routing from an unlinked anchor at `(r, c)`. */
export function startDraftAt(state, r, c) {
  if (state.status !== 'playing') return state;
  const anchor = getAnchorAt(state, r, c);
  if (!anchor) return state;
  const { pair } = anchor;
  if (state.lockedPaths[pair.pairId] || state.claimedByRival[pair.pairId]) {
    return state;
  }
  return {
    ...state,
    activeTool: null,
    draft: {
      pairId: pair.pairId,
      startEnd: anchor.end,
      path: [{ r, c }],
    },
  };
}

/**
 * Advance (or backtrack) the active draft conduit to `(r, c)`.
 * If `(r, c)` is the matching partner anchor, immediately locks the circuit
 * and triggers The Other Reader's telegraphed surge!
 */
export function extendDraftTo(state, r, c) {
  if (state.status !== 'playing' || !state.draft) return state;
  const { pairId, path } = state.draft;
  if (!path.length) return state;

  const last = path[path.length - 1];
  if (last.r === r && last.c === c) return state;

  // Backtrack cleanly if user drags/taps onto any earlier cell in their own draft
  const existingIdx = path.findIndex((pt) => pt.r === r && pt.c === c);
  if (existingIdx !== -1) {
    return {
      ...state,
      draft: {
        ...state.draft,
        path: path.slice(0, existingIdx + 1),
      },
    };
  }

  // Must step orthogonally from current draft tip — also gracefully bridge
  // a fast 2-cell swipe or diagonal corner-cut when a clean intermediate tile exists
  const manhattan = Math.abs(last.r - r) + Math.abs(last.c - c);
  if (manhattan === 2) {
    const candidates = [];
    if (last.r === r) {
      candidates.push({ r, c: (last.c + c) / 2 });
    } else if (last.c === c) {
      candidates.push({ r: (last.r + r) / 2, c });
    } else {
      // Diagonal corner cut: prefer the open corner not already in path
      candidates.push({ r: last.r, c }, { r, c: last.c });
    }
    const mid = candidates.find(
      (pt) => !path.some((p) => p.r === pt.r && p.c === pt.c) && canEnterCell(state, pairId, pt.r, pt.c),
    );
    if (mid) {
      const stepped = extendDraftTo(state, mid.r, mid.c);
      if (stepped !== state && stepped.draft && stepped.status === 'playing') {
        return extendDraftTo(stepped, r, c);
      }
      return stepped;
    }
    return state;
  }
  if (manhattan !== 1) return state;

  // Must be a legally enterable street or the matching partner anchor
  if (!canEnterCell(state, pairId, r, c)) return state;

  const nextPath = [...path, { r, c }];
  const pair = state.pairs.find((p) => p.pairId === pairId);
  const start = path[0];
  const targetEnd = (start.r === pair.a.r && start.c === pair.a.c) ? pair.b : pair.a;

  // Reached matching partner anchor -> LOCK CIRCUIT!
  if (r === targetEnd.r && c === targetEnd.c) {
    return lockCircuitAndAdvanceRival(state, pair, nextPath);
  }

  return {
    ...state,
    draft: {
      ...state.draft,
      path: nextPath,
    },
  };
}

export function cancelDraft(state) {
  if (!state.draft) return state;
  return { ...state, draft: null };
}

/**
 * Lock a completed circuit, check Relay bonuses, then execute The Other Reader's
 * telegraphed crimson surge!
 */
function lockCircuitAndAdvanceRival(state, pair, completedPath) {
  const nextLocked = {
    ...state.lockedPaths,
    [pair.pairId]: completedPath,
  };
  const nextClaimedRelays = { ...state.claimedRelays };
  const nextTools = { ...state.tools };
  let relayAwarded = null;

  // Check if the locked route passed through any unclaimed Signal Relay!
  for (const pt of completedPath) {
    const k = cellKey(pt.r, pt.c);
    if (state.cells[pt.r][pt.c] === CELL.RELAY && !nextClaimedRelays[k]) {
      nextClaimedRelays[k] = pair.pairId;
      // Grant +1 charge to the tool with the lowest count (preferring purge/bridge)
      const order = ['purge', 'bridge', 'freeze', 'clear'];
      const pick = order.reduce((best, id) => (nextTools[id] < nextTools[best] ? id : best), order[0]);
      nextTools[pick] = Math.min(3, (nextTools[pick] || 0) + 1);
      relayAwarded = TOOL_META[pick].label;
    }
  }

  let nextState = {
    ...state,
    lockedPaths: nextLocked,
    claimedRelays: nextClaimedRelays,
    tools: nextTools,
    draft: null,
    turnsTaken: state.turnsTaken + 1,
    lastEvent: {
      type: 'circuit_locked',
      pairId: pair.pairId,
      tone: 'success',
      relayAwarded,
      message: relayAwarded
        ? `Circuit locked · Relay charged +1 ${relayAwarded}!`
        : 'Circuit locked · Truth surfaced.',
    },
  };

  // Check if all pairs are already resolved before rival surges
  const unresolvedAfterLock = nextState.pairs.filter(
    (p) => !nextState.lockedPaths[p.pairId] && !nextState.claimedByRival[p.pairId],
  );
  if (unresolvedAfterLock.length === 0) {
    return finalizeStatus(nextState);
  }

  // Execute Rival Surge (unless frozen!)
  if (nextState.rivalFrozenTurns > 0) {
    nextState = {
      ...nextState,
      rivalFrozenTurns: nextState.rivalFrozenTurns - 1,
      lastEvent: {
        type: 'rival_frozen_skip',
        pairId: pair.pairId,
        tone: 'cyan',
        relayAwarded,
        message: 'Circuit locked · The Other Reader stayed frozen.',
      },
    };
    return finalizeStatus(nextState);
  }

  // Recompute shortest path with the NEW locked conduit acting as a wall!
  const surgePlan = computeRivalTelegraph(nextState);
  if (surgePlan.contained || surgePlan.steps.length === 0) {
    nextState = {
      ...nextState,
      lastEvent: {
        type: 'rival_contained',
        pairId: pair.pairId,
        tone: 'amber',
        relayAwarded,
        message: 'Rival Breach walled off! Route the remaining streets freely.',
      },
    };
    return finalizeStatus(nextState);
  }

  // Clone grid cells and apply crimson spread
  const nextCells = nextState.cells.map((row) => [...row]);
  const nextClaimedByRival = { ...nextState.claimedByRival };
  let claimedPair = null;

  for (const step of surgePlan.steps) {
    if (step.willClaimPairId) {
      nextClaimedByRival[step.willClaimPairId] = true;
      claimedPair = nextState.pairs.find((p) => p.pairId === step.willClaimPairId) || null;
      // Mark the captured anchor's cell as crimson too so spread visibly hits it
      nextCells[step.to.r][step.to.c] = CELL.CRIMSON;
      break;
    }
    nextCells[step.to.r][step.to.c] = CELL.CRIMSON;
  }

  nextState = {
    ...nextState,
    cells: nextCells,
    claimedByRival: nextClaimedByRival,
    lastEvent: claimedPair
      ? {
          type: 'rival_claimed',
          pairId: pair.pairId,
          claimedPairId: claimedPair.pairId,
          tone: 'danger',
          message: `The Other Reader reached "${claimedPair.aLabel}" first!`,
        }
      : nextState.lastEvent,
  };

  return finalizeStatus(nextState);
}

/** Check whether all pairs are resolved (or unreachable due to rival cutoffs) and compute final rank. */
function finalizeStatus(state) {
  const lockedCount = Object.keys(state.lockedPaths).length;
  const rivalCount = Object.keys(state.claimedByRival).length;
  const total = state.pairs.length;

  let status = 'playing';
  if (lockedCount + rivalCount >= total) {
    if (rivalCount === 0) {
      status = 'mastery';
    } else if (lockedCount > 0) {
      status = 'complete';
    } else {
      status = 'scarred';
    }
  }

  const next = { ...state, status };
  return {
    ...next,
    telegraph: computeRivalTelegraph(next),
  };
}

/** Return Set of valid target cellKeys for a given tactical Clue Tool. */
export function getValidToolTargets(state, toolId) {
  const targets = new Set();
  if (!toolId || (state.tools[toolId] || 0) <= 0 || state.status !== 'playing') {
    return targets;
  }

  const anchorKeys = new Set();
  state.pairs.forEach((p) => {
    anchorKeys.add(cellKey(p.a.r, p.a.c));
    anchorKeys.add(cellKey(p.b.r, p.b.c));
  });

  for (let r = 0; r < state.size; r += 1) {
    for (let c = 0; c < state.size; c += 1) {
      const k = cellKey(r, c);
      const t = state.cells[r][c];

      if (toolId === 'bridge') {
        // Place overpass on any non-anchor open/relay street cell that doesn't already have one
        if ((t === CELL.OPEN || t === CELL.RELAY) && !anchorKeys.has(k) && !state.bridges[k]) {
          targets.add(k);
        }
      } else if (toolId === 'clear') {
        if (t === CELL.BLOCKED) {
          targets.add(k);
        }
      } else if (toolId === 'purge') {
        // Burn crimson spread tiles; if none exist yet, can stun a breach directly!
        if (t === CELL.CRIMSON) {
          targets.add(k);
        }
      }
    }
  }

  // If PURGE selected and rival hasn't spread beyond breach yet, allow purging/stunning a breach
  if (toolId === 'purge' && targets.size === 0) {
    for (let r = 0; r < state.size; r += 1) {
      for (let c = 0; c < state.size; c += 1) {
        if (state.cells[r][c] === CELL.BREACH) {
          targets.add(cellKey(r, c));
        }
      }
    }
  }

  return targets;
}

/** Select or immediately trigger a Clue Tool (FREEZE triggers immediately!). */
export function activateTool(state, toolId) {
  if (state.status !== 'playing') return state;
  if (!toolId || state.activeTool === toolId) {
    return { ...state, activeTool: null };
  }
  if ((state.tools[toolId] || 0) <= 0) return state;

  // FREEZE fires immediately on tap (zero target needed!)
  if (toolId === 'freeze') {
    const next = {
      ...state,
      activeTool: null,
      draft: null,
      rivalFrozenTurns: state.rivalFrozenTurns + 1,
      toolsUsed: state.toolsUsed + 1,
      tools: { ...state.tools, freeze: state.tools.freeze - 1 },
      lastEvent: {
        type: 'tool_freeze',
        tone: 'cyan',
        message: 'FREEZE active · The Other Reader will skip their next surge.',
      },
    };
    return { ...next, telegraph: computeRivalTelegraph(next) };
  }

  const targets = getValidToolTargets(state, toolId);
  if (targets.size === 0) {
    return {
      ...state,
      activeTool: null,
      lastEvent: {
        type: 'tool_no_target',
        tone: 'muted',
        message: `No valid targets for ${TOOL_META[toolId]?.label || toolId} right now.`,
      },
    };
  }

  return {
    ...state,
    draft: null,
    activeTool: toolId,
    lastEvent: {
      type: 'tool_armed',
      tone: 'amber',
      message: `${TOOL_META[toolId].label}: ${TOOL_META[toolId].shortDesc}`,
    },
  };
}

/** Execute the currently armed target-based tool (`bridge`, `clear`, `purge`) at `(r, c)`. */
export function applyToolAt(state, r, c) {
  const toolId = state.activeTool;
  if (!toolId || state.status !== 'playing') return state;
  if ((state.tools[toolId] || 0) <= 0) return { ...state, activeTool: null };

  const k = cellKey(r, c);
  const validTargets = getValidToolTargets(state, toolId);
  if (!validTargets.has(k)) return state;

  const nextTools = { ...state.tools, [toolId]: state.tools[toolId] - 1 };

  if (toolId === 'bridge') {
    const next = {
      ...state,
      activeTool: null,
      tools: nextTools,
      toolsUsed: state.toolsUsed + 1,
      bridges: { ...state.bridges, [k]: true },
      lastEvent: {
        type: 'tool_bridge',
        tone: 'amber',
        message: 'Overpass built · Two conduits can cross here.',
      },
    };
    return { ...next, telegraph: computeRivalTelegraph(next) };
  }

  if (toolId === 'clear') {
    const nextCells = state.cells.map((row) => [...row]);
    nextCells[r][c] = CELL.OPEN;
    const next = {
      ...state,
      activeTool: null,
      tools: nextTools,
      toolsUsed: state.toolsUsed + 1,
      cells: nextCells,
      lastEvent: {
        type: 'tool_clear',
        tone: 'cyan',
        message: 'Barricade shattered · New corridor opened.',
      },
    };
    return { ...next, telegraph: computeRivalTelegraph(next) };
  }

  if (toolId === 'purge') {
    const wasBreach = state.cells[r][c] === CELL.BREACH;
    const nextCells = state.cells.map((row) => [...row]);
    let nextFrozen = state.rivalFrozenTurns;
    if (wasBreach) {
      // Stunning a breach directly stalls the rival for 1 turn!
      nextFrozen += 1;
    } else {
      nextCells[r][c] = CELL.OPEN;
    }
    const next = {
      ...state,
      activeTool: null,
      tools: nextTools,
      toolsUsed: state.toolsUsed + 1,
      cells: nextCells,
      rivalFrozenTurns: nextFrozen,
      lastEvent: {
        type: 'tool_purge',
        tone: 'violet',
        message: wasBreach
          ? 'Breach scorched · The Other Reader skips their next surge.'
          : 'Crimson ink purged back to clean street.',
      },
    };
    return { ...next, telegraph: computeRivalTelegraph(next) };
  }

  return state;
}

/**
 * Convenience handler for Tap-to-Step play & accessibility:
 *  - If a tool is armed, tapping a valid target executes it.
 *  - If no draft active, tapping an unlinked anchor starts a draft from it.
 *  - If a draft is active:
 *     - Tapping an adjacent legal cell extends the draft (and auto-locks on partner!).
 *     - Tapping an earlier draft cell backtracks cleanly.
 *     - Tapping another unlinked anchor switches drafts smoothly.
 */
export function handleCellTap(state, r, c) {
  if (state.status !== 'playing') return state;

  if (state.activeTool) {
    const targets = getValidToolTargets(state, state.activeTool);
    if (targets.has(cellKey(r, c))) {
      return applyToolAt(state, r, c);
    }
    // Tapping outside valid target disarms tool cleanly
    return { ...state, activeTool: null };
  }

  const anchor = getAnchorAt(state, r, c);

  if (!state.draft) {
    if (anchor) {
      return startDraftAt(state, r, c);
    }
    return state;
  }

  // If tapping a cell already in draft (including start cell when length === 1 -> cancel)
  const inDraftIdx = state.draft.path.findIndex((pt) => pt.r === r && pt.c === c);
  if (inDraftIdx === 0 && state.draft.path.length === 1) {
    return cancelDraft(state);
  }
  if (inDraftIdx !== -1) {
    return extendDraftTo(state, r, c);
  }

  // Try extending draft adjacently first (handles completing a circuit!)
  const tip = state.draft.path[state.draft.path.length - 1];
  if (isAdjacent(tip, { r, c }) && canEnterCell(state, state.draft.pairId, r, c)) {
    return extendDraftTo(state, r, c);
  }

  // Otherwise, if tapping another unlinked anchor, switch cleanly to routing that pair
  if (anchor && !state.lockedPaths[anchor.pair.pairId] && !state.claimedByRival[anchor.pair.pairId]) {
    return startDraftAt(state, r, c);
  }

  return state;
}

/** Check via BFS whether an unresolved pair still has at least one legal street path. */
export function isPairReachable(state, pair) {
  if (!pair || state.lockedPaths[pair.pairId] || state.claimedByRival[pair.pairId]) return false;
  const startKey = cellKey(pair.a.r, pair.a.c);
  const goalKey = cellKey(pair.b.r, pair.b.c);
  const visited = new Set([startKey]);
  const queue = [pair.a];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    if (cellKey(cur.r, cur.c) === goalKey) return true;
    for (const d of DIRS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;
      const nk = cellKey(nr, nc);
      if (visited.has(nk)) continue;
      if (!canEnterCell(state, pair.pairId, nr, nc)) continue;
      visited.add(nk);
      queue.push({ r: nr, c: nc });
    }
  }
  return false;
}

/** True when playing, unresolved pairs remain, none are currently routable, and no path-opening tools remain. */
export function isBoardStalled(state) {
  if (state.status !== 'playing') return false;
  const unresolved = state.pairs.filter(
    (p) => !state.lockedPaths[p.pairId] && !state.claimedByRival[p.pairId],
  );
  if (!unresolved.length) return false;
  if (unresolved.some((p) => isPairReachable(state, p))) return false;
  const canOpenPath = (state.tools.bridge > 0 && getValidToolTargets(state, 'bridge').size > 0)
    || (state.tools.clear > 0 && getValidToolTargets(state, 'clear').size > 0)
    || (state.tools.purge > 0 && getValidToolTargets(state, 'purge').size > 0);
  return !canOpenPath;
}

