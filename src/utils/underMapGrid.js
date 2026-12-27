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

import { FRAGMENT_KIND, normalizeUnderMap } from '../data/underMap';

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

export const STORY_TOOL_CLUE_CAP = 2;
export const STORY_TOOL_MAX_CAP = 3;
export const MAX_UNDO_HISTORY = 5;

export const TOOL_IDS = ['bridge', 'clear', 'freeze', 'purge'];

export const TOOL_META = {
  bridge: {
    id: 'bridge',
    label: 'BRIDGE',
    icon: 'bridge',
    kind: FRAGMENT_KIND.SYMBOL,
    color: '#F1C572',
    shortDesc: 'Place on a straight street so two lines can cross.',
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
    shortDesc: 'Stall all crimson breaches on your next lock.',
    needsTarget: false,
  },
  purge: {
    id: 'purge',
    label: 'PURGE',
    icon: 'fire',
    kind: FRAGMENT_KIND.PHENOMENON,
    color: '#A78BFA',
    shortDesc: 'Erase crimson ink, rescue a claimed landmark, or stun 1 breach for 2 locks.',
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
  {
    id: 'emerald',
    color: '#34D399',
    glow: 'rgba(52, 211, 153, 0.48)',
    bg: 'rgba(52, 211, 153, 0.16)',
    glyph: 'E',
    icon: 'compass-outline',
  },
];

const KIND_ICON = {
  [FRAGMENT_KIND.SYMBOL]: 'seal-variant',
  [FRAGMENT_KIND.PLACE]: 'map-marker-outline',
  [FRAGMENT_KIND.PERSON]: 'account-outline',
  [FRAGMENT_KIND.PHENOMENON]: 'shimmer',
};

/**
 * Category-aware Marden noir micro-revelation pools (zero em dashes, zero Mad-Libs).
 * Spatial prepositions ("Beneath", "alley linking") appear ONLY in the `place` pool
 * when BOTH landmarks are physical places.
 */
export const DRIFT_REVELATION_POOLS = {
  place: [
    (a, b) => `The alley linking "${a}" to "${b}" never appears on the city plat, yet both keys fit its lock.`,
    (a, b) => `Beneath "${a}", a bricked drainage tunnel runs straight toward "${b}" in damp silver chalk.`,
    (a, b) => `Follow the cold draft out of "${a}" toward "${b}" and the masonry yields a doorway nobody remembers.`,
    (a, b) => `The courier route between "${a}" and "${b}" was sealed in 1952, yet fresh rain tracks cross it nightly.`,
    (a, b) => `Night watchmen swear the harbor fog lifts first along the street joining "${a}" and "${b}".`,
    (a, b) => `At low tide, the storm drains under "${a}" echo every footstep crossing "${b}".`,
  ],
  person: [
    (person, item) => `Old annex clerks filed "${person}" alongside "${item}" in a folder nobody was meant to open.`,
    (person, item) => `Every margin note naming "${person}" circles back to "${item}" in ink that refuses to fade.`,
    (person, item) => `Ray's ledger ties "${person}" directly to "${item}", three nights before the harbor bell failed.`,
    (person, item) => `Whoever crossed "${person}" off the 1952 roll left "${item}" pinned to the back of the sheet.`,
    (person, item) => `Mention "${person}" near the docks and the room goes quiet the instant "${item}" comes up.`,
    (person, item) => `Nothing in the city register connects "${person}" to "${item}", yet both carry the same annex mark.`,
  ],
  symbol: [
    (a, b) => `Under a tilted desk lamp, "${a}" and "${b}" reveal the same salt-rimmed municipal watermark.`,
    (a, b) => `Catalog slips pair "${a}" with "${b}" under a clerk's stamp dated a week ahead of tonight.`,
    (a, b) => `Set "${a}" beside "${b}" on the blotter and the silver ink settles into a forgotten street grid.`,
    (a, b) => `Both "${a}" and "${b}" bear the crescent punch used on sealed 1952 waterfront transfers.`,
    (a, b) => `Line up "${a}" against "${b}" and the censored margin note finishes its own sentence.`,
    (a, b) => `Archive receipts tie "${a}" directly to "${b}", though neither entry survived the civic audit.`,
  ],
  phenomenon: [
    (a, b) => `Whenever "${a}" surfaces in the harbor fog, "${b}" answers three seconds out of step with the clock.`,
    (a, b) => `Marden's tide tables skip the exact minute when "${a}" coincides with "${b}".`,
    (a, b) => `Ray's field notes log "${a}" beside "${b}" every night the cannery turbines go quiet.`,
    (a, b) => `The compass needle stops trembling the instant "${a}" aligns with "${b}" on the wet blueprint.`,
    (a, b) => `Across the waterfront, gaslamps burn cooler whenever "${a}" overlaps with "${b}".`,
    (a, b) => `Witnesses on the night ferry never mention "${a}" without recalling "${b}" in the same breath.`,
  ],
  general: [
    (a, b) => `Case notes link "${a}" with "${b}" along a thread the civic archive tried to bury in 1952.`,
    (a, b) => `Nothing on the surface map connects "${a}" to "${b}", which is precisely how you know the link holds.`,
    (a, b) => `Pair "${a}" with "${b}" in the ledger and the missing quarter of Lower Marden snaps into focus.`,
    (a, b) => `The ink joining "${a}" and "${b}" holds steady now, locking a stray fragment back into the record.`,
    (a, b) => `Whoever redrew Marden's books kept "${a}" apart from "${b}", and still missed the seam between them.`,
    (a, b) => `Cross-referencing "${a}" with "${b}" makes the margin notes break off mid-sentence.`,
    (a, b) => `Once "${a}" locks into "${b}", the stray postmarks stop drifting out of sequence.`,
    (a, b) => `On the blueprint, "${a}" and "${b}" balance each other like twin counterweights in an erased vault.`,
  ],
};

export const DRIFT_REVELATION_TEMPLATES = [
  ...DRIFT_REVELATION_POOLS.general,
  ...DRIFT_REVELATION_POOLS.symbol,
  ...DRIFT_REVELATION_POOLS.phenomenon,
  ...DRIFT_REVELATION_POOLS.person,
  ...DRIFT_REVELATION_POOLS.place,
];

const PRACTICE_PAIRS = [
  {
    aLabel: 'Cold Wax Seal',
    bLabel: 'Silver Ledger Ink',
    aDetail: 'Wax that stays chilled to the touch even beside a desk lamp.',
    bDetail: 'Ink that only resolves when tilted away from direct light.',
    revelation: 'The seal and ink share a temperature Marden no longer records on surface maps.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Fulton Exchange',
    bLabel: 'Drowned Arcade',
    aDetail: 'Soaped windows where the harbor freight ledgers used to clear.',
    bDetail: 'A brick arcade visible only in puddles after midnight rain.',
    revelation: 'The old exchange basement opens directly onto a street erased in 1952.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Tully’s Back Booth',
    bLabel: 'Unmailed Envelope',
    aDetail: 'Corner booth with a brass payphone that still clicks when lifted.',
    bDetail: 'Postmarked three days ahead of tonight’s date.',
    revelation: 'Whoever leaves the dead letters uses routes that cut under the waterfront.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.PHENOMENON,
  },
  {
    aLabel: 'Margot’s Key',
    bLabel: 'Harbor Signal Bell',
    aDetail: 'Stamped with an annex vault number missing from civic rolls.',
    bDetail: 'Rings once on fogless nights when no vessel enters port.',
    revelation: 'Every bell strike aligns with an erased doorway reappearing in Marden.',
    aKind: FRAGMENT_KIND.PERSON,
    bKind: FRAGMENT_KIND.PHENOMENON,
  },
  {
    aLabel: 'Submerged Turnstile',
    bLabel: 'Noon Foghorn',
    aDetail: 'Iron ferry gate half-buried beneath the cannery seawall.',
    bDetail: 'Sounds across the bay at twelve sharp even under clear skies.',
    revelation: 'The noon horn still clears a crossing that sank before the current pier was poured.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.PHENOMENON,
  },
  {
    aLabel: 'Clerk’s Brass Punch',
    bLabel: '1952 Annex Stub',
    aDetail: 'Notches a crescent into heavy bond paper that matches no living office.',
    bDetail: 'Receipts a parcel accepted thirty years before the building opened.',
    revelation: 'The annex clerk stamped transfers for blocks the city claims were never built.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Vesper Ferry Slip',
    bLabel: 'Salt-Warped Ledger',
    aDetail: 'Rotting pilings where the last night boat still casts a wake.',
    bDetail: 'Passenger names reappear in fresh graphite whenever the air turns damp.',
    revelation: 'Half the signatures on the ferry roll belong to tenants of Marden’s missing ninth street.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Watchman’s Lantern',
    bLabel: 'Missing Sixth Pier',
    aDetail: 'Blue-glass oil lamp left burning at an empty customs gate.',
    bDetail: 'Numbers on the pilings jump straight from five to seven in the fog.',
    revelation: 'The watchman only trims the wick when the sixth pier drifts back into view.',
    aKind: FRAGMENT_KIND.PERSON,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Tide-Marked Telegram',
    bLabel: 'Dead-Letter Chute',
    aDetail: 'Yellow wire slip damp with harbor brine before it ever left the counter.',
    bDetail: 'Brass mail slot behind the post office that drops straight into bedrock.',
    revelation: 'Messages dropped down the chute surface dry at the waterfront two tides later.',
    aKind: FRAGMENT_KIND.PHENOMENON,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Archivist’s Loupe',
    bLabel: 'Redacted Parcel Tag',
    aDetail: 'Cracked jeweler’s lens that turns black censor ink translucent.',
    bDetail: 'Manila freight slip tied with twine that smells of coal smoke and ozone.',
    revelation: 'Through the cracked lens, the censored street address is Ray’s own office floor.',
    aKind: FRAGMENT_KIND.PERSON,
    bKind: FRAGMENT_KIND.SYMBOL,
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

/** Board spec scaling cleanly across Acts 1-4 (incl. 001A -> 001B escalation) and Desk Daily/Practice modes. */
export function getBoardSpec({
  chapter = 1,
  caseNumber = '',
  subchapter = null,
  mode = 'story',
  availableRelations = 3,
  difficulty = 'standard',
} = {}) {
  const ch = Number.isFinite(Number(chapter)) ? Math.max(1, Number(chapter)) : 1;
  const diff = difficulty === 'hard' ? 'hard' : 'standard';
  const cn = String(caseNumber || '').trim().toUpperCase();
  const parsedSub = Number.isFinite(Number(subchapter)) && subchapter !== null && subchapter !== ''
    ? Number(subchapter)
    : (cn.endsWith('C') ? 3 : cn.endsWith('B') ? 2 : 1);

  if (mode === 'daily') {
    if (diff === 'hard') {
      return {
        size: 7,
        targetPairs: 5,
        breachCount: 2,
        relayCount: 2,
        barricadeCount: 5,
        surgeSteps: 2,
        difficulty: 'hard',
        actLabel: 'DAILY DRIFT · 7×7 HARD',
      };
    }
    return {
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 4,
      surgeSteps: 2,
      difficulty: 'standard',
      actLabel: 'DAILY DRIFT · 6×6',
    };
  }
  if (mode === 'practice') {
    if (diff === 'hard') {
      return {
        size: 7,
        targetPairs: 5,
        breachCount: 2,
        relayCount: 2,
        barricadeCount: 5,
        surgeSteps: 2,
        difficulty: 'hard',
        actLabel: 'PRACTICE · 7×7 HARD',
      };
    }
    return {
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 4,
      surgeSteps: 2,
      difficulty: 'standard',
      actLabel: 'PRACTICE GRID',
    };
  }
  if (ch <= 1) {
    if (cn.endsWith('B') || parsedSub >= 2) {
      return {
        size: 6,
        targetPairs: 4,
        breachCount: 1,
        relayCount: 1,
        barricadeCount: 4,
        surgeSteps: 2,
        difficulty: diff,
        actLabel: 'ISSUE 01·B · 6×6',
      };
    }
    return {
      size: 5,
      targetPairs: 3,
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 2,
      surgeSteps: 2,
      difficulty: diff,
      actLabel: 'ISSUE 01·A · 5×5',
    };
  }
  if (ch <= 4) {
    return {
      size: 6,
      targetPairs: diff === 'hard' ? 4 : Math.max(3, Math.min(4, availableRelations || 3)),
      breachCount: 1,
      relayCount: 1,
      barricadeCount: 4,
      surgeSteps: 2,
      difficulty: diff,
      actLabel: 'ACT II · 6×6',
    };
  }
  if (ch <= 8) {
    return {
      size: 6,
      targetPairs: diff === 'hard' ? 4 : Math.max(3, Math.min(4, availableRelations || 4)),
      breachCount: 2,
      relayCount: 1,
      barricadeCount: 4,
      surgeSteps: 2,
      difficulty: diff,
      actLabel: 'ACT III · 6×6',
    };
  }
  return {
    size: 7,
    targetPairs: diff === 'hard' ? 5 : Math.max(4, Math.min(5, availableRelations || 4)),
    breachCount: 2,
    relayCount: 2,
    barricadeCount: 5,
    surgeSteps: 2,
    difficulty: diff,
    actLabel: 'FINALE · 7×7',
  };
}

/**
 * Determine which Story Descent tool charge a Daily Grid completion banks,
 * matching the alternating bonus allocation in `computeToolLoadout`.
 */
export function getBankedToolForDailyBonus(priorBonusCount = 0) {
  const idx = Math.max(0, Number(priorBonusCount) || 0);
  const toolId = idx % 2 === 0 ? 'purge' : 'bridge';
  const toolLabel = TOOL_META[toolId].label;
  return {
    toolId,
    toolLabel,
    label: `+1 ${toolLabel}`,
    description: `+1 ${toolLabel} banked for your next Story Descent`,
  };
}

/**
 * Raw clue-earned tool counts (1 per distinct fragment of that kind, capped at
 * `STORY_TOOL_CLUE_CAP = 2`), BEFORE minimal floor or daily banked bonuses.
 */
export function getClueToolCounts(map) {
  const m = normalizeUnderMap(map);
  const frags = Array.isArray(m.fragments) ? m.fragments : [];

  const countKind = (kind) => {
    const seen = new Set();
    let count = 0;
    for (const f of frags) {
      if (!f || f.kind !== kind) continue;
      const key = f.id || f.label || `idx_${count}`;
      if (seen.has(key)) continue;
      seen.add(key);
      count += 1;
    }
    return Math.min(STORY_TOOL_CLUE_CAP, count);
  };

  return {
    bridge: countKind(FRAGMENT_KIND.SYMBOL),
    clear: countKind(FRAGMENT_KIND.PLACE),
    freeze: countKind(FRAGMENT_KIND.PERSON),
    purge: countKind(FRAGMENT_KIND.PHENOMENON),
  };
}

/**
 * Single source of truth for tactical Clue Tool charges across CaseFileScreen & UnderMapScreen.
 *
 * For `mode === 'story'`:
 *  - Grants 1 charge per distinct fragment of that kind in `map.fragments`,
 *    capped at `STORY_TOOL_CLUE_CAP` (2) from clues.
 *  - Applies a minimal floor of 2 total tools (`1 purge, 1 bridge`) ONLY when
 *    total clue-earned tools < 2.
 *  - Adds Daily banked bonus (`+1` alternating `purge` / `bridge`), capped at `STORY_TOOL_MAX_CAP` (3).
 */
export function computeToolLoadout(map, { dailyBonus = 0, mode = 'story' } = {}) {
  let bridge = 0;
  let clear = 0;
  let freeze = 0;
  let purge = 0;

  if (mode === 'daily' || mode === 'practice') {
    // Standardized tactical kit for Desk Daily & Practice grids (extra charges earned via Relays)
    bridge = 1;
    clear = 1;
    freeze = 1;
    purge = 1;
  } else {
    const earned = getClueToolCounts(map);
    bridge = earned.bridge;
    clear = earned.clear;
    freeze = earned.freeze;
    purge = earned.purge;

    // Minimal floor of 2 total tools ONLY when total clue-earned tools < 2.
    let total = bridge + clear + freeze + purge;
    if (total < 2 && purge === 0) {
      purge = 1;
      total += 1;
    }
    if (total < 2 && bridge === 0) {
      bridge = 1;
      total += 1;
    }
  }

  // Daily banked bonus grants an extra tactical tool charge (preferring purge then bridge).
  const bonus = Math.max(0, Number(dailyBonus) || 0);
  for (let i = 0; i < bonus; i += 1) {
    if (i % 2 === 0) purge += 1;
    else bridge += 1;
  }

  return {
    bridge: Math.min(STORY_TOOL_MAX_CAP, bridge),
    clear: Math.min(STORY_TOOL_MAX_CAP, clear),
    freeze: Math.min(STORY_TOOL_MAX_CAP, freeze),
    purge: Math.min(STORY_TOOL_MAX_CAP, purge),
  };
}

/**
 * Select a kind-appropriate pool and clean argument ordering for non-story drift truths
 * so dates/people/symbols NEVER get slotted into spatial phrases like "Beneath Margot Perrin".
 */
function resolveDriftPoolAndArgs(aLabel, bLabel, aKind = null, bKind = null) {
  if (aKind === FRAGMENT_KIND.PLACE && bKind === FRAGMENT_KIND.PLACE) {
    return { pool: [...DRIFT_REVELATION_POOLS.place, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (aKind === FRAGMENT_KIND.PERSON && bKind === FRAGMENT_KIND.PERSON) {
    return { pool: [...DRIFT_REVELATION_POOLS.person, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (aKind === FRAGMENT_KIND.PERSON) {
    return { pool: [...DRIFT_REVELATION_POOLS.person, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (bKind === FRAGMENT_KIND.PERSON) {
    return { pool: [...DRIFT_REVELATION_POOLS.person, ...DRIFT_REVELATION_POOLS.general], first: bLabel, second: aLabel };
  }
  if (aKind === FRAGMENT_KIND.PHENOMENON && bKind === FRAGMENT_KIND.PHENOMENON) {
    return { pool: [...DRIFT_REVELATION_POOLS.phenomenon, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (aKind === FRAGMENT_KIND.SYMBOL && bKind === FRAGMENT_KIND.SYMBOL) {
    return { pool: [...DRIFT_REVELATION_POOLS.symbol, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (aKind === FRAGMENT_KIND.PHENOMENON) {
    return { pool: [...DRIFT_REVELATION_POOLS.phenomenon, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (bKind === FRAGMENT_KIND.PHENOMENON) {
    return { pool: [...DRIFT_REVELATION_POOLS.phenomenon, ...DRIFT_REVELATION_POOLS.general], first: bLabel, second: aLabel };
  }
  if (aKind === FRAGMENT_KIND.SYMBOL) {
    return { pool: [...DRIFT_REVELATION_POOLS.symbol, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (bKind === FRAGMENT_KIND.SYMBOL) {
    return { pool: [...DRIFT_REVELATION_POOLS.symbol, ...DRIFT_REVELATION_POOLS.general], first: bLabel, second: aLabel };
  }
  // Safe fallback for missing/unknown kinds: universal general dossier pool (never spatial!)
  return { pool: DRIFT_REVELATION_POOLS.general, first: aLabel, second: bLabel };
}

/** Deterministic category-aware atmospheric Marden noir revelation for non-story drift pairs. */
export function formatDriftRevelation(aLabel, bLabel, seed = '', aKind = null, bKind = null) {
  const { pool, first, second } = resolveDriftPoolAndArgs(aLabel, bLabel, aKind, bKind);
  const idx = hashSeed(`${seed}|${aLabel}|${bLabel}|${aKind || ''}|${bKind || ''}`) % pool.length;
  return pool[idx](first, second);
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
    const usedTruths = new Set(picked.map((p) => p.revelation));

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
        usedFragLabels.add(fa.label);
        usedFragLabels.add(fb.label);
        const { pool: kindPool, first, second } = resolveDriftPoolAndArgs(
          fa.label,
          fb.label,
          fa.kind,
          fb.kind,
        );
        const startIdx = hashSeed(`${seed}|${idx}|${fa.label}|${fb.label}`) % kindPool.length;
        let revelation = kindPool[startIdx](first, second);
        for (let step = 0; step < kindPool.length; step += 1) {
          const cand = kindPool[(startIdx + step) % kindPool.length](first, second);
          if (!usedTruths.has(cand)) {
            revelation = cand;
            break;
          }
        }
        usedTruths.add(revelation);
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
          revelation,
          scope: 'drift',
        });
      } else {
        // Pick an unused practice pair template so landmark labels never duplicate on a board
        let template = null;
        for (let tries = 0; tries < pool.length; tries += 1) {
          const cand = pool[(poolIdx + tries) % pool.length];
          if (!usedFragLabels.has(cand.aLabel) && !usedFragLabels.has(cand.bLabel)) {
            template = cand;
            poolIdx = poolIdx + tries + 1;
            break;
          }
        }
        if (!template) {
          template = pool[poolIdx % pool.length];
          poolIdx += 1;
        }
        usedFragLabels.add(template.aLabel);
        usedFragLabels.add(template.bLabel);
        usedTruths.add(template.revelation);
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
          aKind: template.aKind || template.kind,
          bKind: template.bKind || template.kind,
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
      pairIcon: palette.icon,
      aIcon: KIND_ICON[pair.aKind] || palette.icon,
      bIcon: KIND_ICON[pair.bKind] || palette.icon,
    };
  });
}

/**
 * Carve `pairCount` guaranteed disjoint, non-crossing twisting solution paths
 * on a `size x size` grid while preserving interior free cells for multi-exit breaches.
 * Returns array of paths, where each path is `[{ r, c }, ...]` of length >= 4
 * with endpoints at Manhattan distance >= 2.
 */
function carveDisjointRoutes(size, pairCount, rng, minFreeCells = 3) {
  const minLen = size <= 5 ? 4 : (size === 6 && pairCount >= 4 ? 4 : 5);
  const maxLen = size <= 5
    ? 6
    : size === 6
      ? (pairCount >= 4 ? 7 : 9)
      : (pairCount >= 5 ? 8 : 10);
  const requiredFree = Math.max(3, minFreeCells);
  const minNeededInterior = size >= 7 ? 2 : 1;
  let best = null;
  let bestScore = -Infinity;

  const allCells = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      allCells.push({ r, c });
    }
  }

  for (let attempt = 0; attempt < 96; attempt += 1) {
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

      for (let sIdx = 0; sIdx < Math.min(candidates.length, 16); sIdx += 1) {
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
    if (freeCount < requiredFree) continue;

    // Count free interior cells so Crimson Breach(es) can spawn on >= 3-exit interior streets
    let interiorFreeCount = 0;
    for (let r = 1; r <= size - 2; r += 1) {
      for (let c = 1; c <= size - 2; c += 1) {
        if (!used.has(cellKey(r, c))) interiorFreeCount += 1;
      }
    }

    const minDist = Math.min(...routes.map((rt) => rt.dist));
    const totalTurns = routes.reduce((acc, rt) => acc + rt.turns, 0);
    const idealFree = Math.round(size * size * 0.3);
    const freeScore = Math.max(0, 12 - Math.abs(freeCount - idealFree));
    const interiorBonus = interiorFreeCount >= minNeededInterior
      ? 60 + Math.min(4, interiorFreeCount) * 8
      : interiorFreeCount > 0
        ? 30
        : -120;
    const score = minDist * 6 + totalTurns * 3 + freeScore + interiorBonus;

    if (score > bestScore) {
      bestScore = score;
      best = routes.map((rt) => rt.path);
    }
  }

  if (best) return best;

  // Deterministic guaranteed-solvable fallback: disjoint non-colliding horizontal bands
  const fallback = [];
  const stride = (pairCount * 2 - 1 <= size) ? 2 : 1;
  for (let p = 0; p < pairCount; p += 1) {
    const r = Math.min(size - 1, p * stride);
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
 * Assign each `CELL.CRIMSON` tile to its nearest `CELL.BREACH` via multi-source BFS
 * through crimson cells so dual-breach boards attribute spread accurately even when
 * one breach is stunned.
 */
function buildBreachSourceMap(size, cells, breachCells) {
  const sourceMap = new Map();
  const ownerByKey = new Map();
  const queue = [];

  for (const b of breachCells) {
    const bk = cellKey(b.r, b.c);
    sourceMap.set(bk, [{ r: b.r, c: b.c }]);
    ownerByKey.set(bk, bk);
    queue.push({ r: b.r, c: b.c, owner: bk });
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    for (const d of DIRS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      if (cells[nr][nc] !== CELL.CRIMSON) continue;
      const nk = cellKey(nr, nc);
      if (ownerByKey.has(nk)) continue;
      ownerByKey.set(nk, cur.owner);
      sourceMap.get(cur.owner).push({ r: nr, c: nc });
      queue.push({ r: nr, c: nc, owner: cur.owner });
    }
  }

  // Assign any disconnected orphan crimson cells (e.g., severed by PURGE) to closest breach
  const orphanCrimson = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (cells[r][c] !== CELL.CRIMSON) continue;
      const k = cellKey(r, c);
      if (!ownerByKey.has(k)) orphanCrimson.push({ r, c });
    }
  }

  return { sourceMap, orphanCrimson };
}

/**
 * Compute Crimson Drift's *Into the Breach*-style telegraphed next surge for EVERY breach.
 * Returns:
 *  - `breachTelegraphs`: per-breach `{ breachKey, r, c, steps, targetPairId, distance, contained, stunned, stunnedTurns }`
 *  - `allSteps`: flattened & deduped next-step annotations across ALL active unstunned uncontained breaches
 *  - `steps`: primary (most urgent) breach's 1..`surgeSteps` steps (backwards-compatible)
 *  - `contained`: strictly true ONLY when active unlinked pairs remain AND every breach is
 *    genuinely walled off (NOT merely frozen or stunned).
 */
export function computeRivalTelegraph(state) {
  const {
    size,
    cells,
    pairs,
    lockedPaths = {},
    claimedByRival = {},
    rivalFrozenTurns = 0,
    stunnedBreaches = {},
    surgeSteps = 2,
  } = state;

  const breachCells = [];
  const wallSet = new Set();

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const t = cells[r][c];
      const k = cellKey(r, c);
      if (t === CELL.BREACH) {
        breachCells.push({ r, c });
      } else if (t === CELL.BLOCKED) {
        wallSet.add(k);
      }
    }
  }

  const makeEmptyBreachEntries = () => breachCells.map((b) => {
    const bk = cellKey(b.r, b.c);
    const stunnedTurns = Math.max(0, Math.floor(Number(stunnedBreaches?.[bk]) || 0));
    return {
      breachKey: bk,
      r: b.r,
      c: b.c,
      steps: [],
      targetPairId: null,
      distance: null,
      contained: false,
      stunned: stunnedTurns > 0,
      stunnedTurns,
    };
  });

  const activePairs = pairs.filter((p) => !lockedPaths[p.pairId] && !claimedByRival[p.pairId]);
  if (activePairs.length === 0 || (state.status && state.status !== 'playing')) {
    return {
      frozen: false,
      contained: false,
      steps: [],
      allSteps: [],
      breachTelegraphs: makeEmptyBreachEntries(),
      targetKeys: [],
      threatenedPairId: null,
    };
  }

  if (rivalFrozenTurns > 0) {
    return {
      frozen: true,
      contained: false,
      steps: [],
      allSteps: [],
      breachTelegraphs: makeEmptyBreachEntries(),
      targetKeys: [],
      threatenedPairId: null,
    };
  }

  // All locked conduit cells act as glowing walls against Crimson Drift!
  Object.values(lockedPaths).forEach((path) => {
    if (!Array.isArray(path)) return;
    path.forEach((pt) => wallSet.add(cellKey(pt.r, pt.c)));
  });

  // Already-claimed or locked anchor endpoints also act as static walls
  pairs.forEach((p) => {
    if (claimedByRival[p.pairId] || lockedPaths[p.pairId]) {
      wallSet.add(cellKey(p.a.r, p.a.c));
      wallSet.add(cellKey(p.b.r, p.b.c));
    }
  });

  const anchorTargets = new Map();
  activePairs.forEach((p) => {
    anchorTargets.set(cellKey(p.a.r, p.a.c), p.pairId);
    anchorTargets.set(cellKey(p.b.r, p.b.c), p.pairId);
  });
  const targetSet = new Set(anchorTargets.keys());

  const { sourceMap, orphanCrimson } = buildBreachSourceMap(size, cells, breachCells);

  // Attach orphan crimson tiles to nearest unstunned breach (if any)
  const unstunnedBreaches = breachCells.filter(
    (b) => Math.max(0, Math.floor(Number(stunnedBreaches?.[cellKey(b.r, b.c)]) || 0)) === 0,
  );
  if (orphanCrimson.length > 0 && unstunnedBreaches.length > 0) {
    for (const oc of orphanCrimson) {
      let closest = unstunnedBreaches[0];
      let bestDist = Infinity;
      for (const ub of unstunnedBreaches) {
        const d = Math.abs(ub.r - oc.r) + Math.abs(ub.c - oc.c);
        if (d < bestDist) {
          bestDist = d;
          closest = ub;
        }
      }
      sourceMap.get(cellKey(closest.r, closest.c)).push(oc);
    }
  }

  const breachTelegraphs = breachCells.map((b) => {
    const bk = cellKey(b.r, b.c);
    const stunnedTurns = Math.max(0, Math.floor(Number(stunnedBreaches?.[bk]) || 0));
    if (stunnedTurns > 0) {
      return {
        breachKey: bk,
        r: b.r,
        c: b.c,
        steps: [],
        targetPairId: null,
        distance: null,
        contained: false,
        stunned: true,
        stunnedTurns,
      };
    }

    const sources = sourceMap.get(bk) || [{ r: b.r, c: b.c }];
    const fullPath = bfsShortestPath(size, sources, targetSet, wallSet);
    if (!fullPath || fullPath.length === 0) {
      return {
        breachKey: bk,
        r: b.r,
        c: b.c,
        steps: [],
        targetPairId: null,
        distance: null,
        contained: true,
        stunned: false,
        stunnedTurns: 0,
      };
    }

    const steps = fullPath.slice(0, surgeSteps).map((seg, idx) => {
      const tk = cellKey(seg.to.r, seg.to.c);
      return {
        from: seg.from,
        to: seg.to,
        key: tk,
        dir: directionBetween(seg.from, seg.to),
        order: idx + 1,
        breachKey: bk,
        willClaimPairId: anchorTargets.get(tk) || null,
      };
    });
    const lastStep = fullPath[fullPath.length - 1];
    const targetPairId = anchorTargets.get(cellKey(lastStep.to.r, lastStep.to.c)) || null;

    return {
      breachKey: bk,
      r: b.r,
      c: b.c,
      steps,
      targetPairId,
      distance: fullPath.length,
      contained: false,
      stunned: false,
      stunnedTurns: 0,
    };
  });

  // Fallback for synthetic crimson-only grids without CELL.BREACH cells
  if (breachCells.length === 0) {
    if (orphanCrimson.length === 0) {
      return {
        frozen: false,
        contained: true,
        steps: [],
        allSteps: [],
        breachTelegraphs: [],
        targetKeys: [],
        threatenedPairId: null,
      };
    }
    const fullPath = bfsShortestPath(size, orphanCrimson, targetSet, wallSet);
    if (!fullPath || fullPath.length === 0) {
      return {
        frozen: false,
        contained: true,
        steps: [],
        allSteps: [],
        breachTelegraphs: [],
        targetKeys: [],
        threatenedPairId: null,
      };
    }
    const steps = fullPath.slice(0, surgeSteps).map((seg, idx) => {
      const tk = cellKey(seg.to.r, seg.to.c);
      return {
        from: seg.from,
        to: seg.to,
        key: tk,
        dir: directionBetween(seg.from, seg.to),
        order: idx + 1,
        breachKey: null,
        willClaimPairId: anchorTargets.get(tk) || null,
      };
    });
    const lastStep = fullPath[fullPath.length - 1];
    return {
      frozen: false,
      contained: false,
      steps,
      allSteps: steps,
      breachTelegraphs: [],
      targetKeys: steps.map((s) => s.key),
      threatenedPairId: anchorTargets.get(cellKey(lastStep.to.r, lastStep.to.c)) || null,
      distanceToAnchor: fullPath.length,
    };
  }

  const activeTelegraphs = breachTelegraphs
    .filter((bt) => !bt.stunned && !bt.contained && bt.steps.length > 0)
    .sort((a, b) => (a.distance - b.distance) || a.breachKey.localeCompare(b.breachKey));

  const anyStunned = breachTelegraphs.some((bt) => bt.stunned);
  if (activeTelegraphs.length === 0) {
    return {
      frozen: false,
      contained: !anyStunned,
      steps: [],
      allSteps: [],
      breachTelegraphs,
      targetKeys: [],
      threatenedPairId: null,
    };
  }

  // Dedupe allSteps by target cellKey, preserving lowest step order (1 beats 2)
  const stepByKey = new Map();
  for (const bt of activeTelegraphs) {
    for (const step of bt.steps) {
      const existing = stepByKey.get(step.key);
      if (!existing || step.order < existing.order) {
        stepByKey.set(step.key, step);
      }
    }
  }
  const allSteps = Array.from(stepByKey.values()).sort(
    (a, b) => (a.order - b.order) || a.key.localeCompare(b.key),
  );

  const primary = activeTelegraphs[0];
  return {
    frozen: false,
    contained: false,
    steps: primary.steps,
    allSteps,
    breachTelegraphs,
    targetKeys: allSteps.map((s) => s.key),
    threatenedPairId: primary.targetPairId,
    distanceToAnchor: primary.distance,
  };
}

/**
 * Count how many (breach, pair) combinations allow locking a SINGLE pair's carved
 * solutionRoute to isolate that breach from all remaining pairs' anchors on Turn 1.
 */
function countSinglePairIsolations(size, breaches, pairs, wallSet) {
  if (pairs.length <= 1 || breaches.length === 0) return 0;
  let count = 0;
  for (const b of breaches) {
    for (const p of pairs) {
      const otherAnchors = new Set();
      for (const op of pairs) {
        if (op.pairId === p.pairId) continue;
        otherAnchors.add(cellKey(op.a.r, op.a.c));
        otherAnchors.add(cellKey(op.b.r, op.b.c));
      }
      if (otherAnchors.size === 0) continue;
      const wallsWithPair = new Set(wallSet);
      p.solutionRoute.forEach((pt) => wallsWithPair.add(cellKey(pt.r, pt.c)));
      const path = bfsShortestPath(size, [b], otherAnchors, wallsWithPair);
      if (!path || path.length === 0) count += 1;
    }
  }
  return count;
}

function countOpenNeighbors(size, cell, wallSet, breachKeySet) {
  let open = 0;
  for (const d of DIRS) {
    const nr = cell.r + d.dr;
    const nc = cell.c + d.dc;
    if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
    const nk = cellKey(nr, nc);
    if (wallSet.has(nk) || breachKeySet.has(nk)) continue;
    open += 1;
  }
  return open;
}

/**
 * Build a fresh, guaranteed-solvable Under-Map grid puzzle state.
 */
export function buildUnderMapPuzzle({
  map,
  chapter = 1,
  caseNumber = '001A',
  subchapter = null,
  mode = 'story', // 'story' | 'daily' | 'practice'
  difficulty = 'standard', // 'standard' | 'hard'
  seedSalt = 0,
  dailyBonus = 0,
} = {}) {
  const m = normalizeUnderMap(map);
  const unmappedCount = m.relations.filter((rel) => {
    const k = relationKey(rel.a, rel.b);
    const conn = m.connections.find((c) => relationKey(c.a, c.b) === k);
    return !conn || conn.foilClaimed || conn.unresolvedReading;
  }).length;

  const spec = getBoardSpec({
    chapter,
    caseNumber,
    subchapter,
    mode,
    availableRelations: unmappedCount,
    difficulty,
  });
  const seed = spec.difficulty === 'hard'
    ? `${mode}_${caseNumber || '001A'}_ch${chapter}_s${seedSalt}_hard`
    : `${mode}_${caseNumber || '001A'}_ch${chapter}_s${seedSalt}`;
  const rng = createRng(seed);

  const selectedPairs = selectBoardPairs(m, {
    targetPairs: spec.targetPairs,
    mode,
    seed,
  });

  const routes = carveDisjointRoutes(spec.size, selectedPairs.length, rng, spec.breachCount + 2);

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

  const isInteriorCell = (pt) => (
    pt.r >= 1 && pt.r <= spec.size - 2 && pt.c >= 1 && pt.c <= spec.size - 2
  );
  const isCornerCell = (pt) => (
    (pt.r === 0 || pt.r === spec.size - 1) && (pt.c === 0 || pt.c === spec.size - 1)
  );

  // Place Crimson Breaches strictly preferring interior multi-exit cells (1..size-2)
  // that cannot be trivially isolated on Move 1 by locking a single carved route!
  const breaches = [];
  const emptyWalls = new Set();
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
      const interior = isInteriorCell(cell);
      const corner = isCornerCell(cell);
      const singlePairIso = countSinglePairIsolations(spec.size, [cell], pairs, emptyWalls);
      const posScore = interior ? 240 : (corner ? -240 : 40);
      const isoScore = singlePairIso === 0 ? 140 : -70 * singlePairIso;
      const distScore = minAnchorDist === 3 ? 30 : minAnchorDist >= 4 ? 22 : minAnchorDist === 2 ? 12 : 1;
      const totalScore = posScore + isoScore + distScore + rng() * 3;
      return { ...cell, minAnchorDist, interior, corner, singlePairIso, totalScore };
    })
    .sort((x, y) => y.totalScore - x.totalScore);

  const usedSpecial = new Set();
  const breachKeySet = new Set();
  for (const cand of breachCandidates) {
    if (breaches.length >= spec.breachCount) break;
    // Keep dual breaches spaced apart
    if (breaches.some((b) => Math.abs(b.r - cand.r) + Math.abs(b.c - cand.c) < 2)) continue;
    cells[cand.r][cand.c] = CELL.BREACH;
    breaches.push({ r: cand.r, c: cand.c });
    const k = cellKey(cand.r, cand.c);
    usedSpecial.add(k);
    breachKeySet.add(k);
  }
  // If spacing left us short of spec.breachCount, relax spacing so every requested breach spawns
  if (breaches.length < spec.breachCount) {
    for (const cand of breachCandidates) {
      if (breaches.length >= spec.breachCount) break;
      const k = cellKey(cand.r, cand.c);
      if (usedSpecial.has(k)) continue;
      cells[cand.r][cand.c] = CELL.BREACH;
      breaches.push({ r: cand.r, c: cand.c });
      usedSpecial.add(k);
      breachKeySet.add(k);
    }
  }

  // Place Barricades strictly on remaining unused cells while guaranteeing:
  //  1) EVERY placed Crimson Breach retains a live BFS path to at least one unlinked anchor (Turn 0)
  //  2) EVERY interior breach keeps >= 3 open orthogonal exits (anti-Move-1 trivial containment)
  //  3) Barricades do NOT introduce new single-pair Turn-1 breach isolation traps!
  const barricadePool = shuffled(
    freeCells.filter((cell) => !usedSpecial.has(cellKey(cell.r, cell.c))),
    rng,
  );
  const barricadeWalls = new Set();
  let baselineIsoCount = countSinglePairIsolations(spec.size, breaches, pairs, barricadeWalls);
  let barricadesPlaced = 0;
  for (const cell of barricadePool) {
    if (barricadesPlaced >= spec.barricadeCount) break;
    const k = cellKey(cell.r, cell.c);
    barricadeWalls.add(k);

    const everyBreachLive = breaches.every((b) => {
      const path = bfsShortestPath(spec.size, [b], anchorSet, barricadeWalls);
      return Boolean(path && path.length > 0);
    });
    const exitsPreserved = breaches.every((b) => {
      const openExits = countOpenNeighbors(spec.size, b, barricadeWalls, breachKeySet);
      return isInteriorCell(b) ? openExits >= 3 : openExits >= 2;
    });
    const nextIsoCount = (everyBreachLive && exitsPreserved)
      ? countSinglePairIsolations(spec.size, breaches, pairs, barricadeWalls)
      : Infinity;

    if (!everyBreachLive || !exitsPreserved || nextIsoCount > baselineIsoCount) {
      barricadeWalls.delete(k);
      continue;
    }

    baselineIsoCount = nextIsoCount;
    cells[cell.r][cell.c] = CELL.BLOCKED;
    usedSpecial.add(k);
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
  const priorDailyBonus = Math.max(0, Number(m.pendingProbeBonus) || 0);

  const baseState = {
    seed,
    mode,
    difficulty: spec.difficulty,
    size: spec.size,
    actLabel: spec.actLabel,
    surgeSteps: spec.surgeSteps,
    parMoves: pairs.length,
    zeroToolBonus: false,
    priorDailyBonus,
    bankedToolId: null,
    bankedToolLabel: null,
    cells,
    pairs,
    breaches,
    bridges: {},           // { "r,c": true } — street cells supporting 2 perpendicular crossing conduits
    claimedRelays: {},     // { "r,c": pairId }
    lockedPaths: {},       // { [pairId]: [{ r, c }, ...] }
    claimedByRival: {},    // { [pairId]: true }
    stunnedBreaches: {},   // { "r,c": remainingLocks }
    undoStack: [],         // bounded (MAX_UNDO_HISTORY) pre-action snapshots for 1-step UNDO
    canUndo: false,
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

/**
 * Determine how a single path traverses `(r, c)`:
 *  - 'horizontal' : straight interior L <-> R segment
 *  - 'vertical'   : straight interior U <-> D segment
 *  - 'corner'     : 90-degree interior bend (cannot be bridged/crossed)
 *  - 'endpoint'   : anchor endpoint of the path
 *  - null         : path does not pass through (r, c)
 */
export function getPathAxisAt(path, r, c) {
  if (!Array.isArray(path) || path.length === 0) return null;
  const idx = path.findIndex((pt) => pt.r === r && pt.c === c);
  if (idx === -1) return null;
  if (idx === 0 || idx === path.length - 1) return 'endpoint';
  const prev = path[idx - 1];
  const next = path[idx + 1];
  if (prev.r === r && next.r === r) return 'horizontal';
  if (prev.c === c && next.c === c) return 'vertical';
  return 'corner';
}

/**
 * Determine the traversal axis of existing locked conduit(s) at `(r, c)`
 * (optionally excluding `excludePairId`).
 * Returns null (empty), 'horizontal', 'vertical', 'corner', 'endpoint', or 'crossed' (>=2 paths).
 */
export function getLockedPathAxisAt(state, r, c, excludePairId = null) {
  const occupiers = getLockedPairsAt(state, r, c).filter((id) => id !== excludePairId);
  if (occupiers.length === 0) return null;
  if (occupiers.length >= 2) return 'crossed';
  return getPathAxisAt(state.lockedPaths?.[occupiers[0]], r, c);
}

/**
 * Can a draft conduit for `pairId` legally enter cell `(r, c)`?
 * When stepping from `fromCell` (or inferred from `state.draft` when adjacent),
 * enforces strict perpendicular crossings through bridged straight segments:
 *  - Never enter a bridged 90-degree corner or endpoint
 *  - Must enter perpendicular to the locked straight path
 *  - When leaving a bridged occupied cell, must continue straight to the opposite side
 */
export function canEnterCell(state, pairId, r, c, fromCell = null, prevCell = null) {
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

  // Resolve incoming step context (explicit args take precedence; else infer from active draft)
  let from = fromCell;
  let prev = prevCell;
  if (
    !from
    && state.draft
    && state.draft.pairId === pairId
    && Array.isArray(state.draft.path)
    && state.draft.path.length > 0
  ) {
    const tip = state.draft.path[state.draft.path.length - 1];
    if (isAdjacent(tip, { r, c })) {
      from = tip;
      if (!prev && state.draft.path.length >= 2) {
        prev = state.draft.path[state.draft.path.length - 2];
      }
    }
  }

  // Rule A: Leaving a bridged cell occupied by a locked path must continue straight
  // perpendicular to that locked path (never turning onto or riding atop it).
  if (from) {
    const fromKey = cellKey(from.r, from.c);
    const fromAxis = getLockedPathAxisAt(state, from.r, from.c, pairId);
    if (fromAxis !== null) {
      if (!state.bridges?.[fromKey] || (fromAxis !== 'horizontal' && fromAxis !== 'vertical')) {
        return false;
      }
      const outDir = directionBetween(from, { r, c });
      const outPerp = fromAxis === 'horizontal'
        ? (outDir === 'up' || outDir === 'down')
        : (outDir === 'left' || outDir === 'right');
      if (!outPerp) return false;
      if (prev) {
        const inDir = directionBetween(prev, from);
        if (outDir !== inDir) return false;
      }
    }
  }

  // Rule B: Entering a cell occupied by another locked path requires a BRIDGE on a
  // straight interior segment (horizontal or vertical) AND perpendicular entry if `from` is known.
  const targetAxis = getLockedPathAxisAt(state, r, c, pairId);
  if (targetAxis !== null) {
    if (!state.bridges?.[k]) return false;
    if (targetAxis !== 'horizontal' && targetAxis !== 'vertical') return false;
    if (from) {
      const inDir = directionBetween(from, { r, c });
      const inPerp = targetAxis === 'horizontal'
        ? (inDir === 'up' || inDir === 'down')
        : (inDir === 'left' || inDir === 'right');
      if (!inPerp) return false;
    }
    return true;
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

  const prev = path.length >= 2 ? path[path.length - 2] : null;
  const pair = state.pairs.find((p) => p.pairId === pairId);
  const start = path[0];
  const targetEnd = pair && (start.r === pair.a.r && start.c === pair.a.c) ? pair.b : pair?.a;

  // Must step orthogonally from current draft tip — also gracefully bridge
  // a fast 2-cell swipe or diagonal corner-cut when a clean legal intermediate tile exists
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
    const mid = candidates.find((pt) => {
      if (path.some((p) => p.r === pt.r && p.c === pt.c)) return false;
      if (!canEnterCell(state, pairId, pt.r, pt.c, last, prev)) return false;
      if (targetEnd && pt.r === targetEnd.r && pt.c === targetEnd.c) return true;
      return canEnterCell(state, pairId, r, c, pt, last);
    });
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
  if (!canEnterCell(state, pairId, r, c, last, prev)) return state;

  const nextPath = [...path, { r, c }];

  // Reached matching partner anchor -> LOCK CIRCUIT!
  if (targetEnd && r === targetEnd.r && c === targetEnd.c) {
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

/** Capture a compact immutable snapshot of mutable board state for 1-step UNDO. */
function captureUndoSnapshot(state) {
  const lockedPaths = {};
  for (const [pid, path] of Object.entries(state.lockedPaths || {})) {
    if (Array.isArray(path)) {
      lockedPaths[pid] = path.map((pt) => ({ r: pt.r, c: pt.c }));
    }
  }
  return {
    cells: state.cells.map((row) => [...row]),
    breaches: Array.isArray(state.breaches) ? state.breaches.map((b) => ({ r: b.r, c: b.c })) : [],
    bridges: { ...(state.bridges || {}) },
    claimedRelays: { ...(state.claimedRelays || {}) },
    lockedPaths,
    claimedByRival: { ...(state.claimedByRival || {}) },
    stunnedBreaches: { ...(state.stunnedBreaches || {}) },
    tools: {
      bridge: state.tools?.bridge || 0,
      clear: state.tools?.clear || 0,
      freeze: state.tools?.freeze || 0,
      purge: state.tools?.purge || 0,
    },
    rivalFrozenTurns: state.rivalFrozenTurns || 0,
    turnsTaken: state.turnsTaken || 0,
    toolsUsed: state.toolsUsed || 0,
    lastEvent: state.lastEvent && typeof state.lastEvent === 'object' ? { ...state.lastEvent } : null,
  };
}

function pushUndoSnapshot(state) {
  const stack = Array.isArray(state.undoStack) ? state.undoStack : [];
  return [...stack, captureUndoSnapshot(state)].slice(-MAX_UNDO_HISTORY);
}

/**
 * Restore the most recent pre-move board snapshot (pair lock or tool execution),
 * updating `canUndo` and recomputing telegraph & status cleanly.
 */
export function undoLastMove(state) {
  if (!state || !Array.isArray(state.undoStack) || state.undoStack.length === 0) {
    return state;
  }
  const prev = state.undoStack[state.undoStack.length - 1];
  const remaining = state.undoStack.slice(0, -1);

  const lockedPaths = {};
  for (const [pid, path] of Object.entries(prev.lockedPaths || {})) {
    if (Array.isArray(path)) {
      lockedPaths[pid] = path.map((pt) => ({ r: pt.r, c: pt.c }));
    }
  }

  return finalizeStatus({
    ...state,
    cells: prev.cells.map((row) => [...row]),
    breaches: prev.breaches.map((b) => ({ r: b.r, c: b.c })),
    bridges: { ...(prev.bridges || {}) },
    claimedRelays: { ...(prev.claimedRelays || {}) },
    lockedPaths,
    claimedByRival: { ...(prev.claimedByRival || {}) },
    stunnedBreaches: { ...(prev.stunnedBreaches || {}) },
    tools: { ...(prev.tools || {}) },
    rivalFrozenTurns: prev.rivalFrozenTurns || 0,
    turnsTaken: prev.turnsTaken || 0,
    toolsUsed: prev.toolsUsed || 0,
    draft: null,
    activeTool: null,
    undoStack: remaining,
    canUndo: remaining.length > 0,
    lastEvent: {
      type: 'undo',
      tone: 'muted',
      message: 'Last move undone.',
    },
  });
}

function tickStunnedBreaches(stunnedBreaches) {
  const next = {};
  for (const [bk, turns] of Object.entries(stunnedBreaches || {})) {
    const remaining = Math.floor(Number(turns) || 0) - 1;
    if (remaining > 0) {
      next[bk] = remaining;
    }
  }
  return next;
}

/**
 * Advance Crimson Drift by one rival surge turn:
 *  - Respects global `rivalFrozenTurns` (FREEZE stalls all breaches for 1 lock)
 *  - Respects per-breach `stunnedBreaches` (PURGE stuns 1 breach for 2 locks)
 *  - Advances EVERY active unstunned uncontained breach along its telegraphed steps
 *    and decrements stunned breach counters cleanly.
 */
export function advanceRivalSurge(state, { pairId = null, relayAwarded = null } = {}) {
  const unresolved = state.pairs.filter(
    (p) => !state.lockedPaths?.[p.pairId] && !state.claimedByRival?.[p.pairId],
  );
  if (unresolved.length === 0) {
    return finalizeStatus(state);
  }

  const nextStunned = tickStunnedBreaches(state.stunnedBreaches);

  // Global FREEZE skips all breach surges for this lock
  if ((state.rivalFrozenTurns || 0) > 0) {
    return finalizeStatus({
      ...state,
      rivalFrozenTurns: Math.max(0, state.rivalFrozenTurns - 1),
      stunnedBreaches: nextStunned,
      lastEvent: {
        type: 'rival_frozen_skip',
        pairId,
        tone: 'cyan',
        relayAwarded,
        message: 'Circuit locked · Crimson Drift stayed frozen.',
      },
    });
  }

  // Recompute per-breach telegraphs with the NEW locked conduit acting as a wall
  const surgePlan = computeRivalTelegraph(state);
  const activeBreaches = (surgePlan.breachTelegraphs || []).filter(
    (bt) => !bt.stunned && !bt.contained && bt.steps.length > 0,
  );
  const hasSyntheticSteps = activeBreaches.length === 0
    && (surgePlan.breachTelegraphs || []).length === 0
    && (surgePlan.steps || []).length > 0;

  if (activeBreaches.length === 0 && !hasSyntheticSteps) {
    const anyWasStunned = (surgePlan.breachTelegraphs || []).some((bt) => bt.stunned);
    return finalizeStatus({
      ...state,
      stunnedBreaches: nextStunned,
      lastEvent: anyWasStunned
        ? {
            type: 'rival_stunned_skip',
            pairId,
            tone: 'violet',
            relayAwarded,
            message: 'Circuit locked · Stunned breach held back.',
          }
        : {
            type: 'rival_contained',
            pairId,
            tone: 'amber',
            relayAwarded,
            message: 'Rival Breach walled off! Route the remaining streets freely.',
          },
    });
  }

  const nextCells = state.cells.map((row) => [...row]);
  const nextClaimedByRival = { ...(state.claimedByRival || {}) };
  let claimedPair = null;

  const stepGroups = activeBreaches.length > 0
    ? activeBreaches.map((bt) => bt.steps)
    : [surgePlan.steps];

  for (const steps of stepGroups) {
    for (const step of steps) {
      if (step.willClaimPairId) {
        if (!nextClaimedByRival[step.willClaimPairId] && !state.lockedPaths?.[step.willClaimPairId]) {
          nextClaimedByRival[step.willClaimPairId] = true;
          if (!claimedPair) {
            claimedPair = state.pairs.find((p) => p.pairId === step.willClaimPairId) || null;
          }
        }
        nextCells[step.to.r][step.to.c] = CELL.CRIMSON;
        break;
      }
      nextCells[step.to.r][step.to.c] = CELL.CRIMSON;
    }
  }

  return finalizeStatus({
    ...state,
    cells: nextCells,
    claimedByRival: nextClaimedByRival,
    stunnedBreaches: nextStunned,
    lastEvent: claimedPair
      ? {
          type: 'rival_claimed',
          pairId,
          claimedPairId: claimedPair.pairId,
          tone: 'danger',
          message: `Crimson Drift reached "${claimedPair.aLabel}" first!`,
        }
      : state.lastEvent,
  });
}

/**
 * Lock a completed circuit, push an undo snapshot, check Relay bonuses, then execute
 * Crimson Drift's telegraphed surge via `advanceRivalSurge`!
 */
function lockCircuitAndAdvanceRival(state, pair, completedPath) {
  const nextUndoStack = pushUndoSnapshot(state);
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
      nextTools[pick] = Math.min(STORY_TOOL_MAX_CAP, (nextTools[pick] || 0) + 1);
      relayAwarded = TOOL_META[pick].label;
    }
  }

  const nextState = {
    ...state,
    lockedPaths: nextLocked,
    claimedRelays: nextClaimedRelays,
    tools: nextTools,
    undoStack: nextUndoStack,
    canUndo: nextUndoStack.length > 0,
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

  return advanceRivalSurge(nextState, { pairId: pair.pairId, relayAwarded });
}

/** Check whether all pairs are resolved and compute final rank, zeroToolBonus, and bankedToolLabel. */
function finalizeStatus(state) {
  const lockedCount = Object.keys(state.lockedPaths || {}).length;
  const rivalCount = Object.keys(state.claimedByRival || {}).length;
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

  const zeroToolBonus = status === 'mastery' && (state.toolsUsed || 0) === 0;
  let bankedToolId = null;
  let bankedToolLabel = null;
  if (state.mode === 'daily' && (status === 'mastery' || status === 'complete')) {
    const banked = getBankedToolForDailyBonus(state.priorDailyBonus || 0);
    bankedToolId = banked.toolId;
    bankedToolLabel = banked.label;
  }

  const undoStack = Array.isArray(state.undoStack) ? state.undoStack : [];
  const next = {
    ...state,
    stunnedBreaches: state.stunnedBreaches || {},
    undoStack,
    canUndo: undoStack.length > 0,
    parMoves: Number.isFinite(state.parMoves) ? state.parMoves : total,
    zeroToolBonus,
    bankedToolId,
    bankedToolLabel,
    status,
  };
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
  const claimedAnchorKeys = new Set();
  state.pairs.forEach((p) => {
    const ak = cellKey(p.a.r, p.a.c);
    const bk = cellKey(p.b.r, p.b.c);
    anchorKeys.add(ak);
    anchorKeys.add(bk);
    if (state.claimedByRival?.[p.pairId]) {
      claimedAnchorKeys.add(ak);
      claimedAnchorKeys.add(bk);
    }
  });

  if (toolId === 'purge') {
    // (a) Non-anchor crimson spread tiles
    // (b) Rival-claimed landmark endpoints (rescuable!)
    // (c) Active unstunned breach cells (stun for 2 locks!)
    for (let r = 0; r < state.size; r += 1) {
      for (let c = 0; c < state.size; c += 1) {
        const k = cellKey(r, c);
        const t = state.cells[r][c];
        if (t === CELL.CRIMSON && !anchorKeys.has(k)) {
          targets.add(k);
        } else if (t === CELL.BREACH && !((state.stunnedBreaches?.[k] || 0) > 0)) {
          targets.add(k);
        }
      }
    }
    claimedAnchorKeys.forEach((ck) => targets.add(ck));
    return targets;
  }

  for (let r = 0; r < state.size; r += 1) {
    for (let c = 0; c < state.size; c += 1) {
      const k = cellKey(r, c);
      const t = state.cells[r][c];

      if (toolId === 'bridge') {
        // Place overpass on any non-anchor open/relay street cell that is either empty
        // OR on a straight interior segment (L<->R or U<->D) of a locked path — never a 90-degree corner!
        if ((t === CELL.OPEN || t === CELL.RELAY) && !anchorKeys.has(k) && !state.bridges[k]) {
          const axis = getLockedPathAxisAt(state, r, c);
          if (axis === null || axis === 'horizontal' || axis === 'vertical') {
            targets.add(k);
          }
        }
      } else if (toolId === 'clear') {
        if (t === CELL.BLOCKED) {
          targets.add(k);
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

  // FREEZE fires immediately on tap (zero target needed!), capped at max 1 frozen turn!
  if (toolId === 'freeze') {
    if ((state.rivalFrozenTurns || 0) >= 1) {
      return {
        ...state,
        activeTool: null,
        lastEvent: {
          type: 'tool_no_target',
          tone: 'muted',
          message: 'The Other Reader is already frozen this turn.',
        },
      };
    }
    const nextUndoStack = pushUndoSnapshot(state);
    const next = {
      ...state,
      activeTool: null,
      draft: null,
      undoStack: nextUndoStack,
      canUndo: nextUndoStack.length > 0,
      rivalFrozenTurns: Math.min(1, (state.rivalFrozenTurns || 0) + 1),
      toolsUsed: state.toolsUsed + 1,
      tools: { ...state.tools, freeze: state.tools.freeze - 1 },
      lastEvent: {
        type: 'tool_freeze',
        tone: 'cyan',
        message: 'FREEZE active · All crimson breaches will skip your next lock.',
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

  const nextUndoStack = pushUndoSnapshot(state);
  const nextTools = { ...state.tools, [toolId]: state.tools[toolId] - 1 };

  if (toolId === 'bridge') {
    const next = {
      ...state,
      activeTool: null,
      tools: nextTools,
      toolsUsed: state.toolsUsed + 1,
      undoStack: nextUndoStack,
      canUndo: nextUndoStack.length > 0,
      bridges: { ...state.bridges, [k]: true },
      lastEvent: {
        type: 'tool_bridge',
        tone: 'amber',
        message: 'Overpass built · Two lines can cross perpendicularly here.',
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
      undoStack: nextUndoStack,
      canUndo: nextUndoStack.length > 0,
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
    const anchor = getAnchorAt(state, r, c);
    const isClaimedLandmark = Boolean(anchor && state.claimedByRival?.[anchor.pair.pairId]);
    const nextCells = state.cells.map((row) => [...row]);

    // (1) Rescue a rival-claimed landmark pair!
    if (isClaimedLandmark) {
      const rescuedPair = anchor.pair;
      if (nextCells[rescuedPair.a.r][rescuedPair.a.c] === CELL.CRIMSON) {
        nextCells[rescuedPair.a.r][rescuedPair.a.c] = CELL.OPEN;
      }
      if (nextCells[rescuedPair.b.r][rescuedPair.b.c] === CELL.CRIMSON) {
        nextCells[rescuedPair.b.r][rescuedPair.b.c] = CELL.OPEN;
      }
      if (nextCells[r][c] === CELL.CRIMSON) {
        nextCells[r][c] = CELL.OPEN;
      }
      const nextClaimedByRival = { ...(state.claimedByRival || {}) };
      delete nextClaimedByRival[rescuedPair.pairId];

      return finalizeStatus({
        ...state,
        activeTool: null,
        tools: nextTools,
        toolsUsed: state.toolsUsed + 1,
        undoStack: nextUndoStack,
        canUndo: nextUndoStack.length > 0,
        cells: nextCells,
        claimedByRival: nextClaimedByRival,
        lastEvent: {
          type: 'rescue',
          pairId: rescuedPair.pairId,
          glyph: rescuedPair.glyph,
          tone: 'violet',
          message: `Landmark rescued! Pair ${rescuedPair.glyph || rescuedPair.pairId} is open again.`,
        },
      });
    }

    // (2) Stun a single breach for 2 locks (distinct from global 1-lock FREEZE!)
    if (state.cells[r][c] === CELL.BREACH) {
      const nextStunned = { ...(state.stunnedBreaches || {}), [k]: 2 };
      const next = {
        ...state,
        activeTool: null,
        tools: nextTools,
        toolsUsed: state.toolsUsed + 1,
        undoStack: nextUndoStack,
        canUndo: nextUndoStack.length > 0,
        stunnedBreaches: nextStunned,
        lastEvent: {
          type: 'tool_purge',
          breachKey: k,
          tone: 'violet',
          message: 'Breach stunned · Dormant for your next 2 locks.',
        },
      };
      return { ...next, telegraph: computeRivalTelegraph(next) };
    }

    // (3) Erase a crimson spread tile back to open street
    nextCells[r][c] = CELL.OPEN;
    const next = {
      ...state,
      activeTool: null,
      tools: nextTools,
      toolsUsed: state.toolsUsed + 1,
      undoStack: nextUndoStack,
      canUndo: nextUndoStack.length > 0,
      cells: nextCells,
      lastEvent: {
        type: 'tool_purge',
        tone: 'violet',
        message: 'Crimson ink purged back to clean street.',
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
  const prev = state.draft.path.length >= 2 ? state.draft.path[state.draft.path.length - 2] : null;
  if (isAdjacent(tip, { r, c }) && canEnterCell(state, state.draft.pairId, r, c, tip, prev)) {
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
  const queue = [{ r: pair.a.r, c: pair.a.c, prev: null }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    if (cellKey(cur.r, cur.c) === goalKey) return true;
    for (const d of DIRS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;
      if (!canEnterCell(state, pair.pairId, nr, nc, cur, cur.prev)) continue;
      const nk = cellKey(nr, nc);
      const occ = getLockedPairsAt(state, nr, nc).filter((id) => id !== pair.pairId);
      const isOccupiedBridge = occ.length > 0 && Boolean(state.bridges?.[nk]);
      const visitKey = isOccupiedBridge ? `${nk}|${d.dir}` : nk;
      if (visited.has(visitKey)) continue;
      visited.add(visitKey);
      queue.push({ r: nr, c: nc, prev: { r: cur.r, c: cur.c } });
    }
  }
  return false;
}

/**
 * Tool-budget BFS checking whether `pair` can still connect if the player spends
 * available BRIDGE (on straight interior locked segments, strict perpendicular crossing),
 * CLEAR (on barricades), and PURGE (on crimson spread tiles — never breaches).
 */
function isPairReachableWithTools(state, pair) {
  if (isPairReachable(state, pair)) return true;

  const maxBridge = Math.max(0, Math.floor(Number(state.tools?.bridge) || 0));
  const maxClear = Math.max(0, Math.floor(Number(state.tools?.clear) || 0));
  const maxPurge = Math.max(0, Math.floor(Number(state.tools?.purge) || 0));
  if (maxBridge === 0 && maxClear === 0 && maxPurge === 0) return false;

  const startKey = cellKey(pair.a.r, pair.a.c);
  const goalKey = cellKey(pair.b.r, pair.b.c);
  const bestSeen = new Map([[startKey, [[0, 0, 0]]]]);
  const queue = [{
    r: pair.a.r,
    c: pair.a.c,
    prev: null,
    bUsed: 0,
    cUsed: 0,
    pUsed: 0,
    onLockedAxis: null,
  }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head];
    head += 1;

    for (const d of DIRS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;

      // Strict straight-through exit when leaving a crossed locked segment
      if (cur.onLockedAxis !== null) {
        const outPerp = cur.onLockedAxis === 'horizontal'
          ? (d.dir === 'up' || d.dir === 'down')
          : (d.dir === 'left' || d.dir === 'right');
        if (!outPerp) continue;
        if (cur.prev && d.dir !== directionBetween(cur.prev, cur)) continue;
      }

      const nk = cellKey(nr, nc);
      if (nk === goalKey) return true;

      // Cannot cross another pair's anchor
      const anchor = getAnchorAt(state, nr, nc);
      if (anchor && anchor.pair.pairId !== pair.pairId) continue;

      const t = state.cells[nr][nc];
      if (t === CELL.BREACH) continue;

      let nextC = cur.cUsed;
      let nextP = cur.pUsed;
      if (t === CELL.BLOCKED) {
        if (nextC + 1 > maxClear) continue;
        nextC += 1;
      } else if (t === CELL.CRIMSON) {
        if (nextP + 1 > maxPurge) continue;
        nextP += 1;
      }

      let nextB = cur.bUsed;
      let nextLockedAxis = null;
      const targetAxis = getLockedPathAxisAt(state, nr, nc, pair.pairId);
      if (targetAxis !== null) {
        if (targetAxis !== 'horizontal' && targetAxis !== 'vertical') continue;
        const inPerp = targetAxis === 'horizontal'
          ? (d.dir === 'up' || d.dir === 'down')
          : (d.dir === 'left' || d.dir === 'right');
        if (!inPerp) continue;
        if (!state.bridges?.[nk]) {
          if (anchor) continue;
          if (nextB + 1 > maxBridge) continue;
          nextB += 1;
        }
        nextLockedAxis = targetAxis;
      }

      const sk = nextLockedAxis ? `${nk}|${d.dir}` : nk;
      const seenList = bestSeen.get(sk) || [];
      let dominated = false;
      for (let i = 0; i < seenList.length; i += 1) {
        const [eb, ec, ep] = seenList[i];
        if (eb <= nextB && ec <= nextC && ep <= nextP) {
          dominated = true;
          break;
        }
      }
      if (dominated) continue;
      seenList.push([nextB, nextC, nextP]);
      bestSeen.set(sk, seenList);

      queue.push({
        r: nr,
        c: nc,
        prev: { r: cur.r, c: cur.c },
        bUsed: nextB,
        cUsed: nextC,
        pUsed: nextP,
        onLockedAxis: nextLockedAxis,
      });
    }
  }

  return false;
}

/**
 * Automatic deadlock detector: while `status === 'playing'`, checks whether ANY
 * unlinked, non-claimed pair has ZERO legal routes (accounting for perpendicular
 * straight-segment BRIDGE crossings if `tools.bridge > 0`, barricades if
 * `tools.clear > 0`, and crimson ink if `tools.purge > 0`).
 */
export function detectDeadlock(state) {
  if (!state || state.status !== 'playing') {
    return { deadlocked: false, blockedPairIds: [], hint: null };
  }
  const activePairs = state.pairs.filter(
    (p) => !state.lockedPaths?.[p.pairId] && !state.claimedByRival?.[p.pairId],
  );
  if (activePairs.length === 0) {
    return { deadlocked: false, blockedPairIds: [], hint: null };
  }

  const blockedPairs = activePairs.filter((pair) => !isPairReachableWithTools(state, pair));
  if (blockedPairs.length === 0) {
    return { deadlocked: false, blockedPairIds: [], hint: null };
  }

  const blockedPairIds = blockedPairs.map((p) => p.pairId);
  const labels = blockedPairs.map((p) => p.glyph || p.pairId);
  const pairDesc = labels.length === 1 ? `Pair ${labels[0]}` : `Pairs ${labels.join(', ')}`;
  const hint = state.canUndo
    ? `Route blocked for ${pairDesc}. Tap UNDO or RETRY to reroute.`
    : `Route blocked for ${pairDesc}. Tap RETRY to reset the grid.`;

  return {
    deadlocked: true,
    blockedPairIds,
    hint,
  };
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

const PUZZLE_SERIALIZATION_VERSION = 1;
const VALID_CELL_VALUES = new Set(Object.values(CELL));

function isValidCoord(pt, size) {
  return Boolean(
    pt
    && typeof pt === 'object'
    && Number.isInteger(pt.r)
    && Number.isInteger(pt.c)
    && pt.r >= 0
    && pt.r < size
    && pt.c >= 0
    && pt.c < size,
  );
}

/**
 * Serialize an active or completed puzzle state into a clean, JSON-safe snapshot
 * suitable for persistence across screen reloads without shrinking the board.
 * Strips transient drag/tool-arm state (`draft`, `activeTool`), `undoStack`, and derived `telegraph`.
 */
export function serializePuzzleState(puzzle) {
  if (
    !puzzle
    || typeof puzzle !== 'object'
    || !Number.isInteger(puzzle.size)
    || !Array.isArray(puzzle.cells)
    || !Array.isArray(puzzle.pairs)
  ) {
    return null;
  }

  const cloneCoord = (pt) => ({ r: pt.r, c: pt.c });
  const lockedPaths = {};
  for (const [pairId, path] of Object.entries(puzzle.lockedPaths || {})) {
    if (Array.isArray(path)) {
      lockedPaths[pairId] = path.map(cloneCoord);
    }
  }

  const stunnedBreaches = {};
  for (const [bk, turns] of Object.entries(puzzle.stunnedBreaches || {})) {
    const val = Math.max(0, Math.min(2, Math.floor(Number(turns) || 0)));
    if (val > 0) stunnedBreaches[bk] = val;
  }

  return {
    version: PUZZLE_SERIALIZATION_VERSION,
    seed: String(puzzle.seed || ''),
    mode: puzzle.mode || 'story',
    difficulty: puzzle.difficulty === 'hard' ? 'hard' : 'standard',
    size: puzzle.size,
    actLabel: String(puzzle.actLabel || ''),
    surgeSteps: Number.isFinite(puzzle.surgeSteps) ? Math.max(1, Math.floor(puzzle.surgeSteps)) : 2,
    parMoves: Number.isFinite(puzzle.parMoves) ? Math.max(1, Math.floor(puzzle.parMoves)) : puzzle.pairs.length,
    priorDailyBonus: Number.isFinite(puzzle.priorDailyBonus) ? Math.max(0, Math.floor(puzzle.priorDailyBonus)) : 0,
    cells: puzzle.cells.map((row) => (Array.isArray(row) ? [...row] : [])),
    pairs: puzzle.pairs.map((p, idx) => {
      const palette = PAIR_PALETTE[idx % PAIR_PALETTE.length];
      return {
        pairId: p.pairId,
        relationId: p.relationId ?? null,
        isStoryRelation: Boolean(p.isStoryRelation),
        wasFoilClaimed: Boolean(p.wasFoilClaimed),
        aId: p.aId,
        bId: p.bId,
        aLabel: p.aLabel,
        bLabel: p.bLabel,
        aDetail: p.aDetail || '',
        bDetail: p.bDetail || '',
        aKind: p.aKind,
        bKind: p.bKind,
        revelation: p.revelation || '',
        scope: p.scope || 'chapter',
        color: p.color,
        glow: p.glow,
        bg: p.bg,
        glyph: p.glyph,
        pairIcon: p.pairIcon || palette.icon,
        aIcon: p.aIcon,
        bIcon: p.bIcon,
        a: cloneCoord(p.a),
        b: cloneCoord(p.b),
        solutionRoute: Array.isArray(p.solutionRoute) ? p.solutionRoute.map(cloneCoord) : [],
      };
    }),
    breaches: Array.isArray(puzzle.breaches) ? puzzle.breaches.map(cloneCoord) : [],
    bridges: { ...(puzzle.bridges || {}) },
    claimedRelays: { ...(puzzle.claimedRelays || {}) },
    lockedPaths,
    claimedByRival: { ...(puzzle.claimedByRival || {}) },
    stunnedBreaches,
    tools: {
      bridge: Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(puzzle.tools?.bridge) || 0))),
      clear: Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(puzzle.tools?.clear) || 0))),
      freeze: Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(puzzle.tools?.freeze) || 0))),
      purge: Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(puzzle.tools?.purge) || 0))),
    },
    rivalFrozenTurns: Math.max(0, Math.min(1, Math.floor(Number(puzzle.rivalFrozenTurns) || 0))),
    turnsTaken: Math.max(0, Math.floor(Number(puzzle.turnsTaken) || 0)),
    toolsUsed: Math.max(0, Math.floor(Number(puzzle.toolsUsed) || 0)),
    lastEvent: puzzle.lastEvent && typeof puzzle.lastEvent === 'object' ? { ...puzzle.lastEvent } : null,
    status: puzzle.status || 'playing',
    zeroToolBonus: Boolean(puzzle.zeroToolBonus),
    bankedToolId: puzzle.bankedToolId || null,
    bankedToolLabel: puzzle.bankedToolLabel || null,
  };
}

/**
 * Validate and restore a serialized puzzle snapshot (plain object or JSON string)
 * back into a full live puzzle state with freshly computed `telegraph` & status metadata.
 * Initializes `undoStack: []` and `canUndo: false`.
 * Returns `null` on corrupted, missing, or version-incompatible payloads.
 */
export function restorePuzzleState(saved) {
  let raw = saved;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (_e) {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object') return null;
  if (raw.version != null && raw.version !== PUZZLE_SERIALIZATION_VERSION) return null;

  const { size } = raw;
  if (!Number.isInteger(size) || size < 3 || size > 12) return null;

  if (!Array.isArray(raw.cells) || raw.cells.length !== size) return null;
  const cells = [];
  const derivedBreaches = [];
  for (let r = 0; r < size; r += 1) {
    const row = raw.cells[r];
    if (!Array.isArray(row) || row.length !== size) return null;
    const clonedRow = [];
    for (let c = 0; c < size; c += 1) {
      const val = row[c];
      if (!VALID_CELL_VALUES.has(val)) return null;
      clonedRow.push(val);
      if (val === CELL.BREACH) derivedBreaches.push({ r, c });
    }
    cells.push(clonedRow);
  }

  if (!Array.isArray(raw.pairs) || raw.pairs.length === 0) return null;
  const pairIds = new Set();
  const pairs = [];
  for (let idx = 0; idx < raw.pairs.length; idx += 1) {
    const p = raw.pairs[idx];
    if (!p || typeof p !== 'object' || typeof p.pairId !== 'string' || !p.pairId) return null;
    if (pairIds.has(p.pairId)) return null;
    if (!isValidCoord(p.a, size) || !isValidCoord(p.b, size)) return null;
    const solutionRoute = Array.isArray(p.solutionRoute)
      ? p.solutionRoute.map((pt) => (isValidCoord(pt, size) ? { r: pt.r, c: pt.c } : null))
      : [];
    if (solutionRoute.some((pt) => pt === null)) return null;

    const palette = PAIR_PALETTE[idx % PAIR_PALETTE.length];
    pairIds.add(p.pairId);
    pairs.push({
      pairId: p.pairId,
      relationId: p.relationId ?? null,
      isStoryRelation: Boolean(p.isStoryRelation),
      wasFoilClaimed: Boolean(p.wasFoilClaimed),
      aId: p.aId ?? `a_${idx}`,
      bId: p.bId ?? `b_${idx}`,
      aLabel: String(p.aLabel || ''),
      bLabel: String(p.bLabel || ''),
      aDetail: String(p.aDetail || ''),
      bDetail: String(p.bDetail || ''),
      aKind: p.aKind,
      bKind: p.bKind,
      revelation: String(p.revelation || ''),
      scope: p.scope || 'chapter',
      color: p.color || palette.color,
      glow: p.glow || palette.glow,
      bg: p.bg || palette.bg,
      glyph: p.glyph || palette.glyph,
      pairIcon: p.pairIcon || palette.icon,
      aIcon: p.aIcon || KIND_ICON[p.aKind] || palette.icon,
      bIcon: p.bIcon || KIND_ICON[p.bKind] || palette.icon,
      a: { r: p.a.r, c: p.a.c },
      b: { r: p.b.r, c: p.b.c },
      solutionRoute,
    });
  }

  if (raw.lockedPaths != null && typeof raw.lockedPaths !== 'object') return null;
  const lockedPaths = {};
  for (const [pairId, path] of Object.entries(raw.lockedPaths || {})) {
    if (!pairIds.has(pairId)) continue;
    if (!Array.isArray(path) || path.length < 2) return null;
    const clonedPath = [];
    for (const pt of path) {
      if (!isValidCoord(pt, size)) return null;
      clonedPath.push({ r: pt.r, c: pt.c });
    }
    lockedPaths[pairId] = clonedPath;
  }

  if (raw.claimedByRival != null && typeof raw.claimedByRival !== 'object') return null;
  const claimedByRival = {};
  for (const [pairId, claimed] of Object.entries(raw.claimedByRival || {})) {
    if (claimed && pairIds.has(pairId) && !lockedPaths[pairId]) {
      claimedByRival[pairId] = true;
    }
  }

  const bridges = {};
  if (raw.bridges && typeof raw.bridges === 'object') {
    for (const [k, val] of Object.entries(raw.bridges)) {
      if (!val) continue;
      const pt = parseCellKey(k);
      if (isValidCoord(pt, size)) {
        bridges[cellKey(pt.r, pt.c)] = true;
      }
    }
  }

  const claimedRelays = {};
  if (raw.claimedRelays && typeof raw.claimedRelays === 'object') {
    for (const [k, pairId] of Object.entries(raw.claimedRelays)) {
      if (!pairId || !pairIds.has(pairId)) continue;
      const pt = parseCellKey(k);
      if (isValidCoord(pt, size)) {
        claimedRelays[cellKey(pt.r, pt.c)] = pairId;
      }
    }
  }

  const stunnedBreaches = {};
  if (raw.stunnedBreaches && typeof raw.stunnedBreaches === 'object') {
    for (const [k, turns] of Object.entries(raw.stunnedBreaches)) {
      const pt = parseCellKey(k);
      const val = Math.max(0, Math.min(2, Math.floor(Number(turns) || 0)));
      if (val > 0 && isValidCoord(pt, size) && cells[pt.r][pt.c] === CELL.BREACH) {
        stunnedBreaches[cellKey(pt.r, pt.c)] = val;
      }
    }
  }

  const breaches = Array.isArray(raw.breaches) && raw.breaches.every((b) => isValidCoord(b, size))
    ? raw.breaches.map((b) => ({ r: b.r, c: b.c }))
    : derivedBreaches;

  const clampTool = (n) => Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(n) || 0)));
  const tools = {
    bridge: clampTool(raw.tools?.bridge),
    clear: clampTool(raw.tools?.clear),
    freeze: clampTool(raw.tools?.freeze),
    purge: clampTool(raw.tools?.purge),
  };

  const baseRestored = {
    seed: String(raw.seed || ''),
    mode: raw.mode === 'daily' || raw.mode === 'practice' ? raw.mode : 'story',
    difficulty: raw.difficulty === 'hard' ? 'hard' : 'standard',
    size,
    actLabel: String(raw.actLabel || ''),
    surgeSteps: Number.isFinite(raw.surgeSteps) ? Math.max(1, Math.floor(raw.surgeSteps)) : 2,
    parMoves: Number.isFinite(raw.parMoves) ? Math.max(1, Math.floor(raw.parMoves)) : pairs.length,
    priorDailyBonus: Number.isFinite(raw.priorDailyBonus) ? Math.max(0, Math.floor(raw.priorDailyBonus)) : 0,
    cells,
    pairs,
    breaches,
    bridges,
    claimedRelays,
    lockedPaths,
    claimedByRival,
    stunnedBreaches,
    undoStack: [],
    canUndo: false,
    draft: null,
    activeTool: null,
    tools,
    rivalFrozenTurns: Math.max(0, Math.min(1, Math.floor(Number(raw.rivalFrozenTurns) || 0))),
    turnsTaken: Math.max(0, Math.floor(Number(raw.turnsTaken) || 0)),
    toolsUsed: Math.max(0, Math.floor(Number(raw.toolsUsed) || 0)),
    lastEvent: raw.lastEvent && typeof raw.lastEvent === 'object' ? { ...raw.lastEvent } : null,
    status: 'playing',
  };

  return finalizeStatus(baseRestored);
}

