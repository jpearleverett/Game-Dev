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

export const STORY_TOOL_CLUE_CAP = 1;
export const CLUE_TOOL_BASE_CAP = STORY_TOOL_CLUE_CAP;
export const STORY_TOOL_STORY_CAP = 3;
export const STORY_TOOL_MAX_CAP = 3;
export const STORY_TOOL_TOTAL_CLUE_CAP = 4;
export const OVEREXTENDED_PATH_LEN = 9;
export const MAX_UNDO_HISTORY = 5;
export const MAX_PERSISTED_UNDO = 3;

/** Par Clue Tools allowed for top Gold Mastery rank (`5x5 -> 1`, `6x6 -> 2`, `7x7 -> 3`). */
export const getParToolsForBoard = (size) => (size <= 5 ? 1 : size === 6 ? 2 : 3);

/** Normalize case identifiers so `'001-B'`, `'001B'`, and `' 001 b '` match identically. */
export const normalizeCaseKey = (cn) => String(cn || '').replace(/[\s-]+/g, '').trim().toUpperCase();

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
    shortDesc: 'Erase crimson ink, rescue a claimed landmark, or stun 1 breach for 1 lock.',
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
    icon: 'key-variant',
  },
];

const KIND_ICON = {
  [FRAGMENT_KIND.SYMBOL]: 'seal-variant',
  [FRAGMENT_KIND.PLACE]: 'map-marker-outline',
  [FRAGMENT_KIND.PERSON]: 'account-outline',
  [FRAGMENT_KIND.PHENOMENON]: 'shimmer',
};

export const STORY_EDGE_LABELS = {
  methodical: 'METHODICAL ROUTE · +1 SIGNAL RELAY',
  bold: 'BOLD ROUTE · +1 CLEAR CHARGE',
  observant: 'OBSERVANT · BREACH DELAYED (1 LOCK)',
  barricade_breach: 'BREACH CUT · -2 BARRICADES · +1 CLEAR',
  fortified: 'FORTIFIED · +1 BRIDGE · +1 PURGE',
  stalled: 'STALLED · BREACH DELAYED (1 LOCK)',
  scouted: 'SCOUTED · +1 SIGNAL RELAY · +1 BRIDGE',
};

export const STORY_PREP_LABELS = {
  bridge: 'PREP · +1 BRIDGE',
  clear: 'PREP · +1 CLEAR',
  freeze: 'PREP · +1 FREEZE',
  purge: 'PREP · +1 PURGE',
  relay_surge: 'PREP · RELAY SURGE (+2 CHARGES)',
  double_freeze: 'PREP · +1 FREEZE',
  purge_ready: 'PREP · +1 PURGE',
};

export const DAILY_DRIFT_MODIFIERS = [
  {
    id: 'relay_surge',
    name: 'RELAY SURGE',
    label: 'RELAY SURGE · RELAYS RECHARGE +2',
    shortDesc: 'Two Signal Relays pulse across the district, each recharging +2 tool charges.',
    minRelays: 2,
    extraBarricades: 0,
    minBreaches: 0,
    relayCharges: 2,
    bonusTool: null,
  },
  {
    id: 'iron_blockade',
    name: 'IRON BLOCKADE',
    label: 'IRON BLOCKADE · +1 CLEAR · EXTRA BARRICADES',
    shortDesc: 'Heavy barricades seal two extra alleys. Start with +1 CLEAR.',
    minRelays: 0,
    extraBarricades: 2,
    minBreaches: 0,
    bonusTool: 'clear',
  },
  {
    id: 'cold_snap',
    name: 'COLD SNAP',
    label: 'COLD SNAP · +1 FREEZE · TWIN SURGE',
    shortDesc: 'Two Crimson Breaches surge across the district at once. Start with +1 FREEZE.',
    minRelays: 0,
    extraBarricades: 0,
    minBreaches: 2,
    surgeStepsOverride: 3,
    bonusTool: 'freeze',
  },
  {
    id: 'crossing_night',
    name: 'CROSSING NIGHT',
    label: 'CROSSING NIGHT · +1 BRIDGE · EXTRA CROSSINGS',
    shortDesc: 'Interleaved waterfront corridors reward bold overpasses. Start with +1 BRIDGE.',
    minRelays: 0,
    extraBarricades: 0,
    minBreaches: 0,
    extraCrossings: true,
    bonusTool: 'bridge',
  },
];

export const DAILY_MODIFIERS = DAILY_DRIFT_MODIFIERS;

/**
 * Deterministic rotating Daily Drift modifier for a given `dateKey` (e.g. '2026-12-27').
 * Consecutive YYYY-MM-DD calendar days rotate sequentially without back-to-back repeats.
 */
export function getDailyDriftModifier(dateKey = '') {
  const s = String(dateKey || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  let idx;
  if (match) {
    const dayNum = Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000);
    idx = ((dayNum % DAILY_DRIFT_MODIFIERS.length) + DAILY_DRIFT_MODIFIERS.length) % DAILY_DRIFT_MODIFIERS.length;
  } else {
    idx = hashSeed(s || 'today') % DAILY_DRIFT_MODIFIERS.length;
  }
  return { ...DAILY_DRIFT_MODIFIERS[idx] };
}

/**
 * Pure standalone Marden noir revelations (zero bracketed prefixes, zero Mad-Libs, zero em dashes).
 * Each pool delivers razor-sharp detective prose matched to clue kind.
 */
export const DRIFT_REVELATION_POOLS = {
  place: [
    () => 'The service alley linking these blocks vanished from the 1952 city plat, yet both keys still turn its lock.',
    () => 'A bricked drainage cut runs between both sites in damp silver chalk that refuses to wash away.',
    () => 'Follow the salt draft between these addresses and the masonry yields a cellar door no resident admits exists.',
    () => 'The freight cut between these quarters was bricked over in 1952, yet fresh rain tracks cross it nightly.',
    () => 'Dock patrol logs show harbor fog lifts first along the unmapped seam between these two streets.',
    () => 'At dead low water, the storm culverts beneath both locations echo in lockstep.',
  ],
  person: [
    () => 'Old annex clerks buried both references inside a gray folder nobody on the current payroll can pull.',
    () => 'Every penciled annotation around this witness circles back to the same missing dockside transfer.',
    () => 'Ray’s carbon log links both leads to the third night the harbor signal bell rang without a ship in sight.',
    () => 'Whoever struck that name from the 1952 register pinned the matching stub to the back of the sheet.',
    () => 'Ask along the cannery piers and the room goes quiet the instant these two leads land on the table together.',
    () => 'Nothing in the public directory joins these entries, yet both carry the same crescent annex stamp.',
  ],
  symbol: [
    () => 'Tilt the paper away from the desk lamp and both marks reveal the same salt-rimmed municipal watermark.',
    () => 'Both exhibits cleared an annex counter stamp dated three days ahead of tonight.',
    () => 'Set these side by side under amber glass and the silver ink settles into a forgotten street number.',
    () => 'Both pieces bear the notched brass punch used on sealed waterfront transfers during the 1952 audit.',
    () => 'Align the two exhibits and the censored ink across the bottom margin finishes its own sentence.',
    () => 'Both entries cleared the harbor exchange on the same rain-soaked Tuesday nobody remembers.',
  ],
  phenomenon: [
    () => 'Whenever this disturbance lifts off the bay, the harbor clock drops three full seconds without skipping a chime.',
    () => 'Marden’s printed harbor schedule omits the exact minute when these two signs overlap.',
    () => 'Ray’s pocket notebook pairs both readings on every evening the cannery turbines fall silent.',
    () => 'The brass compass stops trembling the instant this line locks across the wet blueprint.',
    () => 'Gaslamps along the lower wharf burn cooler than the rain whenever these two leads align.',
    () => 'Vault wardens logged both readings in the same column before the annex doors sealed shut.',
  ],
  general: [
    () => 'Both leads anchor a forgotten block of Lower Marden that civic surveyors wrote out of the books in 1952.',
    () => 'Nothing on the surface map connects these entries, which is precisely how you know the seam is real.',
    () => 'Pair these slips on the blotter and the missing municipal quarter snaps sharply back into focus.',
    () => 'Put both exhibits beside the 1952 plat and the erased corridor reappears along the fold.',
    () => 'Whoever redrew the civic records kept these two files apart, and still missed the joint between them.',
    () => 'Cross-referencing these entries makes the rival margin notes break off cleanly mid-line.',
    () => 'Once this circuit locks, the stray dead-letter dates stop drifting out of sequence.',
    () => 'On the wet blueprint, these two leads balance like twin counterweights inside a sealed annex door.',
  ],
};

const PROPER_NOUN_WORDS = new Set([
  'ray', 'coyle', 'margot', 'perrin', 'benny', 'tully', 'sal', 'petrosian',
  'fulton', 'exchange', 'marden', 'civic', 'archive', 'mercer',
  'january', 'february', 'march', 'april', 'may', 'june', 'july',
  'august', 'september', 'october', 'november', 'december',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'am', 'pm', 'i',
]);

function lowercaseNonProperWords(text) {
  return String(text || '').replace(/\b[A-Za-z]+(?:['’][A-Za-z]+)?\b/g, (word) => {
    const stem = word.replace(/['’]s$/i, '').toLowerCase();
    if (PROPER_NOUN_WORDS.has(stem)) return word;
    if (/^[A-Z]{2,}$/.test(word)) return word; // acronyms like AM/PM
    return word.toLowerCase();
  });
}

const LEADING_DETERMINER_OR_NUMERAL_RE = /^(?:the|a|an|another|this|that|these|those|his|her|its|their|my|our|some|no|every|each|any|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|thirteenth|nineteenth)\b/i;

/**
 * Scrub accidental duplicate adjacent root words & possessive echoes
 * (e.g. "visitor's visit" -> "visit", "seal's seal" -> "seal", "door's door" -> "door",
 * "letter's letter" -> "letter", "cold cold" -> "cold").
 */
export function dedupeAdjacentRootWords(text) {
  let out = String(text || '').trim();
  if (!out) return '';
  out = out.replace(/\b([a-z]{3,})(?:or|er)?['’]s\s+(\1(?:s|ed|ing|or|er)?)\b/gi, '$2');
  out = out.replace(/\b([a-z]{3,})(?:s|ed|ing)?\s+\1(?:s|ed|ing)?\b/gi, '$1');
  return out.replace(/\s{2,}/g, ' ').trim();
}

export function toNaturalClauseLabel(label) {
  const s = dedupeAdjacentRootWords(String(label || '').trim());
  if (!s) return 'the clue';
  const normalized = dedupeAdjacentRootWords(lowercaseNonProperWords(s));
  if (LEADING_DETERMINER_OR_NUMERAL_RE.test(normalized)) {
    return normalized;
  }
  // Never prepend "the " before any possessive (e.g., "Tully's...", "Margot's...", "Ray's...")
  if (/^[A-Za-z]+['’]s\b/.test(s)) {
    return normalized;
  }
  const firstStem = normalized.split(/[\s-]+/)[0].replace(/['’]s$/i, '').toLowerCase();
  if (PROPER_NOUN_WORDS.has(firstStem) || /^\d/.test(normalized)) {
    return normalized;
  }
  return `the ${normalized}`;
}

function capSentenceStart(str) {
  const s = String(str || '').trim();
  return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s;
}

/**
 * Scene-grounded noir truth pool for synthesized current-chapter Story pairs
 * (references the two actual fragment labels naturally, 0 em dashes, 0 Mad-Libs physicality bugs).
 */
export const STORY_SYNTHESIS_TRUTH_TEMPLATES = [
  (a, b) => `${capSentenceStart(a)} and ${b} trace back to the same quiet intervention in Marden tonight.`,
  (a, b) => `Put ${a} beside ${b} and the timing stops looking like coincidence.`,
  (a, b) => `Whoever covered their tracks left a clear link between ${a} and ${b}.`,
  (a, b) => `Between ${a} and ${b}, Marden’s official account drops an entire missing hour.`,
  (a, b) => `Cross-check ${a} against ${b} and both point toward the same locked corridor.`,
  (a, b) => `Follow ${a} straight to ${b} and the hidden route through the district locks into view.`,
];

/** Format a crisp, scene-grounded Story revelation referencing both connected chapter fragments naturally. */
export function formatStoryPairRevelation(aLabel, bLabel, seed = '', usedTruths = null) {
  const na = toNaturalClauseLabel(aLabel);
  const nb = toNaturalClauseLabel(bLabel);
  const startIdx = hashSeed(`${seed}|story_synth|${aLabel}|${bLabel}`) % STORY_SYNTHESIS_TRUTH_TEMPLATES.length;
  for (let step = 0; step < STORY_SYNTHESIS_TRUTH_TEMPLATES.length; step += 1) {
    const cand = dedupeAdjacentRootWords(
      STORY_SYNTHESIS_TRUTH_TEMPLATES[(startIdx + step) % STORY_SYNTHESIS_TRUTH_TEMPLATES.length](na, nb),
    );
    if (!usedTruths || !usedTruths.has(cand)) {
      return cand;
    }
  }
  return dedupeAdjacentRootWords(STORY_SYNTHESIS_TRUTH_TEMPLATES[startIdx](na, nb));
}

export const DRIFT_REVELATION_TEMPLATES = [
  ...DRIFT_REVELATION_POOLS.general,
  ...DRIFT_REVELATION_POOLS.symbol,
  ...DRIFT_REVELATION_POOLS.phenomenon,
  ...DRIFT_REVELATION_POOLS.person,
  ...DRIFT_REVELATION_POOLS.place,
];

export const PRACTICE_PAIRS = [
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
  {
    aLabel: 'Switchboard Jack Nine',
    bLabel: 'Unlisted Wharf Gate',
    aDetail: 'Worn bakelite socket that hums with a dial tone from an extinct exchange.',
    bDetail: 'Padlocked iron grille tucked between two bricked-up fish houses.',
    revelation: 'Lifting plug nine clicks the solenoid behind a wharf gate nobody owns on paper.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Dry-Dock Semaphore',
    bLabel: 'Midnight Bailiff Receipt',
    aDetail: 'Rusted signal arm that swings upright whenever barometric pressure drops.',
    bDetail: 'Carbon voucher for seized furniture from an apartment block torn down in 1949.',
    revelation: 'The semaphore still clears midnight removals for tenants the county listed as departed.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Pawnshop Safe Key',
    bLabel: 'Iron Cistern Hatch',
    aDetail: 'Nickel skeleton key filed down to fit a dual-ward maritime vault.',
    bDetail: 'Bolted manhole beneath the railyard overpass that stays dry in a downpour.',
    revelation: 'Beneath the cistern iron sits a dry brick room stacked with unopened mail sacks.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Stolen Surveyor Chain',
    bLabel: 'Rain-Slick Mezzanine',
    aDetail: 'Sixty-six feet of tarnished brass links marked in forgotten harbor rods.',
    bDetail: 'Upper gallery inside the old customs house locked since the spring flood.',
    revelation: 'Measure the mezzanine with the brass chain and the building comes out twenty feet too wide.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Back-Alley Callbox',
    bLabel: 'Night-Shift Dispatcher',
    aDetail: 'Cast-iron police phone box whose bell rings once at 2:14 every morning.',
    bDetail: 'A calm voice reading street numbers that stopped existing before the war.',
    revelation: 'The midnight dispatcher is still routing patrol cars through Marden’s buried canal district.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.PERSON,
  },
  {
    aLabel: 'Brine-Stained Blueprint',
    bLabel: 'Soot-Darkened Streetlamp',
    aDetail: 'Cyanotype roll showing a fourth bridge span across the industrial basin.',
    bDetail: 'Crooked iron lamp on Mercer Row that throws a shadow against the rain.',
    revelation: 'Under the crooked lamp, the wet cobbles trace the exact footings of the unbuilt span.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Fog-Clock Dial',
    bLabel: 'Harbor Pilot Logbook',
    aDetail: 'Glass-faced chronometer frozen at 4:47 while its second hand ticks backward.',
    bDetail: 'Oilskin notebook recording tugboat crossings on nights the channel was icebound.',
    revelation: 'Every backward tick matches an entry where a vessel docked in Marden before it sailed.',
    aKind: FRAGMENT_KIND.PHENOMENON,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Stamped Customs Manifest',
    bLabel: 'Coal-Barge Berth',
    aDetail: 'Triplicate cargo sheet listing twelve crates of unexposed silver plate.',
    bDetail: 'Timber slip at the foot of Canal Street where no collier has tied up in years.',
    revelation: 'The silver plates were offloaded after dark to photograph streets before the city erased them.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Rusted Mail Scale',
    bLabel: 'Counterweight Shaft',
    aDetail: 'Brass postal balance that tips heavy whenever an empty envelope rests on its pan.',
    bDetail: 'Narrow elevator well behind the annex vault smelling of wet limestone.',
    revelation: 'Whatever rides up the counterweight shaft weighs more than paper and leaves no dust.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Smoked-Glass Transom',
    bLabel: 'Typist’s Carbon Ribbon',
    aDetail: 'Stained hallway window above Room 408 where a desk lamp still burns past dawn.',
    bDetail: 'Black silk reel carrying mirror-reversed transcripts of interviews never held.',
    revelation: 'Someone typed tonight’s witness statements behind that transom before Ray ever climbed the stairs.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Breakwater Beacon',
    bLabel: 'Upward Harbor Mist',
    aDetail: 'Amber Fresnel lens blinking a three-dash pattern absent from coastal charts.',
    bDetail: 'Pale spray lifting straight off the pilings against a dead-calm sky.',
    revelation: 'The beacon is not warning ships away from rock. It is signaling the street grid beneath the tide.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.PHENOMENON,
  },
  {
    aLabel: 'Tailor’s Chalk Mark',
    bLabel: 'Locker Seventeen',
    aDetail: 'Three pale ticks drawn on the inside lapel of a rain-soaked trench coat.',
    bDetail: 'Dented tin locker at the bus depot paid up in silver quarters through next winter.',
    revelation: 'Every coat marked with three chalk ticks belongs to a courier who traded shifts with a ghost.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Stationmaster’s Whistle',
    bLabel: 'Siding Four',
    aDetail: 'Pea-less brass whistle that draws a faint silver shimmer out of damp brick.',
    bDetail: 'Overgrown freight spur terminating squarely against a solid retaining wall.',
    revelation: 'On moonless Tuesdays, the retaining wall at Siding Four opens long enough for one boxcar.',
    aKind: FRAGMENT_KIND.PERSON,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Faded Press Badge',
    bLabel: 'Basement Darkroom Sink',
    aDetail: 'Laminated Marden Chronicle pass issued to a reporter who vanished in October.',
    bDetail: 'Porcelain tray where blank photographic paper still develops street maps in cold water.',
    revelation: 'The missing reporter never left town. His darkroom prints still chart Marden’s second layer.',
    aKind: FRAGMENT_KIND.PERSON,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Customs Wax Stamp',
    bLabel: 'Sunken Berth Nine',
    aDetail: 'Heavy brass signet engraved with a harbor crescent no living notary recognizes.',
    bDetail: 'Flooded concrete slip where mooring ropes still tighten at midnight.',
    revelation: 'Goods sealed with that brass crescent never entered Marden through any dock above water.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Harbor Pilot Cap',
    bLabel: 'Fog-Bound Breakwater',
    aDetail: 'Salt-stiffened wool cap left dry on a bench soaked by four hours of squall.',
    bDetail: 'Granite jetty where lantern signals answer even when the lighthouse is dark.',
    revelation: 'The harbor pilot still guides midnight launches along a channel dredged off every civic map.',
    aKind: FRAGMENT_KIND.PERSON,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Brass Pneumatic Tube',
    bLabel: 'Basement Sorting Cage',
    aDetail: 'Tarnished dispatch pipe embedded behind the old telegraph counter.',
    bDetail: 'Wire-mesh mail crib locked from the inside with a key nobody carries.',
    revelation: 'Canisters still drop through that pipe at four in the morning, warm from a furnace two streets down.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Uncanceled Ten-Cent Stamp',
    bLabel: 'Postmark Die Seven',
    aDetail: 'Carmine engraving of the Marden viaduct printed six months before ground broke.',
    bDetail: 'Steel cancelling head filed smooth on the year digit so every letter reads timeless.',
    revelation: 'Whoever runs Die Seven decides which day an envelope arrives, not when it was mailed.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Night Watch Roster',
    bLabel: 'Locked Boiler Room',
    aDetail: 'Clipped time-card sheet signed by a guard who retired before the annex opened.',
    bDetail: 'Sub-basement iron door vibrating with steam pressure inside a condemned block.',
    revelation: 'The night watchman is still punching in for a boiler room that heats three phantom floors.',
    aKind: FRAGMENT_KIND.PERSON,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Cracked Compass Glass',
    bLabel: 'Canal Lock Four',
    aDetail: 'Pocket brass dial whose needle settles dead east whenever rain hits brick.',
    bDetail: 'Timber sluice gate silted shut since the cannery strike of 1951.',
    revelation: 'Follow that stubborn eastern needle and the silted sluice hides an iron stair descending dry.',
    aKind: FRAGMENT_KIND.PHENOMENON,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Salt-Crusted Bootprint',
    bLabel: 'Freight Elevator Gate',
    aDetail: 'Single damp tread left on a third-floor landing far from any open window.',
    bDetail: 'Scissor-iron cage whose indicator needle points to a sub-level marked zero.',
    revelation: 'Someone rode the freight cage straight up from the seawall without waking a soul on the street.',
    aKind: FRAGMENT_KIND.PHENOMENON,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Damp Telegraph Tape',
    bLabel: 'Cannery Clocktower',
    aDetail: 'Perforated paper ribbon spitting three identical harbor coordinates every hour.',
    bDetail: 'Slate-roofed bell tower whose minute hand skips from twelve to fourteen.',
    revelation: 'Those two missing minutes are the only window when the cannery wire speaks clear.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Unclaimed Hatcheck Stub',
    bLabel: 'Velvet Mezzanine Booth',
    aDetail: 'Numbered pasteboard ticket folded around a silver dime from 1948.',
    bDetail: 'Corner banquette upstairs at the Harbor Club reserved every Friday under a dead name.',
    revelation: 'The coat never left the checkroom because its owner walked out through the back stairwell.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Notched Brass Token',
    bLabel: 'Old Ferry Ticket Window',
    aDetail: 'Heavy transit slug stamped for a late crossing to North Breakwater.',
    bDetail: 'Boarded oak booth smelling of wet cedar and fresh printer’s ink.',
    revelation: 'Slide the notched token under the boarded sill and the booth lamp flickers on for ten seconds.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Torn Harbor Chart',
    bLabel: 'Submerged Seawall Arch',
    aDetail: 'Linen sounding map missing a neat square right across Lower Fulton.',
    bDetail: 'Brick culvert mouth visible only during the lowest November spring tide.',
    revelation: 'The missing square on the linen chart is the exact span arched beneath the seawall bricks.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Silver-Backed Mirror',
    bLabel: 'Annex Vestibule Door',
    aDetail: 'Pocket vanity glass reflecting corridor sconces that were pulled out years ago.',
    bDetail: 'Frosted mahogany door locked behind a brass mail slot cold as winter iron.',
    revelation: 'Hold the mirror up to the vestibule glass and the corridor inside still burns full gaslight.',
    aKind: FRAGMENT_KIND.PHENOMENON,
    bKind: FRAGMENT_KIND.PLACE,
  },
];

/**
 * Case-001-authentic story fallback pairs (8 pairs, 16 unique labels, 0 em dashes)
 * used ONLY if a generated Case 001A/001B/001C story board needs a unique pair
 * beyond its authored chapter relations — never falling back to generic harbor pairs!
 */
export const CASE_001_STORY_FALLBACK_PAIRS = [
  {
    aLabel: 'Sheet Nineteen',
    bLabel: 'Razor-Cut Spine',
    aDetail: 'The missing 1953 civic survey sheet covering Lower Fulton and the annex basement.',
    bDetail: 'Clean surgical slice along the Civic Archive linen binding thread.',
    revelation: 'Whoever took Sheet Nineteen from the Civic Archive ledger did not tear it in haste. They sliced it cleanly along the binding thread.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Fulton Brass Gate',
    bLabel: 'Dry Interior Threshold',
    aDetail: 'Padlocked iron vestibule gate at the south entrance of Fulton Exchange.',
    bDetail: 'Marble sill that remained completely bone dry through four hours of storm.',
    revelation: 'Rain hammered the ironwork all night, yet the marble step inside the locked Fulton vestibule stayed bone dry.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.PHENOMENON,
  },
  {
    aLabel: 'Tully’s Cedar Floorboards',
    bLabel: 'Hollow Sub-Floor Draft',
    aDetail: 'Scuffed plank seam directly beneath Tully’s corner booth.',
    bDetail: 'Chilled limestone air rising through timber built straight over bedrock.',
    revelation: 'Beneath the corner booth at Tully’s, a draft colder than the harbor rises between boards never laid over a cellar.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.PHENOMENON,
  },
  {
    aLabel: '3:00 AM Brass Horn',
    bLabel: 'Stopped Lobby Pendulum',
    aDetail: 'Low single-note foghorn sounding off an empty industrial basin at three sharp.',
    bDetail: 'Wall clock behind Benny’s front desk that loses two seconds on every chime.',
    revelation: 'Every night the brass horn sounds from the empty basin, the pendulum above Ray’s front desk hesitates for two full beats.',
    aKind: FRAGMENT_KIND.PHENOMENON,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Margot’s Annex Ledger',
    bLabel: 'Unlisted Vault Stamp',
    aDetail: 'Faded tenant register bearing Margot Perrin’s neat cursive margin notes.',
    bDetail: 'Crescent clerk stamp assigned to a sub-basement floor absent from city rolls.',
    revelation: 'The margin initials beside Fulton Exchange belong to a vault clerk who transferred off Marden’s payroll in 1952.',
    aKind: FRAGMENT_KIND.PERSON,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Inkless Paper Embossing',
    bLabel: 'Cold Mortar Seam',
    aDetail: 'Raised impression along the envelope’s bottom margin visible only under graphite.',
    bDetail: 'Repointed brickwork behind Fulton Exchange chilled ten degrees below street air.',
    revelation: 'Rub soft graphite across the blank lower margin and the raised coordinates match the patched brickwork behind Fulton Exchange.',
    aKind: FRAGMENT_KIND.SYMBOL,
    bKind: FRAGMENT_KIND.PLACE,
  },
  {
    aLabel: 'Rain-Locked Service Door',
    bLabel: 'Numbered Brass Tag',
    aDetail: 'Recessed steel service door facing the narrow alley off Fulton Street.',
    bDetail: 'Heavy brass key fob stamped with an annex sub-level number.',
    revelation: 'The heavy key tag left in the letterbox opens the rear service entrance civic surveyors walled off after the spring flood.',
    aKind: FRAGMENT_KIND.PLACE,
    bKind: FRAGMENT_KIND.SYMBOL,
  },
  {
    aLabel: 'Unmatched Return Postmark',
    bLabel: 'Fulton Freight Chute',
    aDetail: 'Sharp ink date cancellation struck with a steel die retired before 1954.',
    bDetail: 'Tin-lined parcel slide descending two floors under Fulton’s receiving dock.',
    revelation: 'The envelope’s date stamp was struck on a brass die stored two floors beneath Fulton’s abandoned receiving dock.',
    aKind: FRAGMENT_KIND.PHENOMENON,
    bKind: FRAGMENT_KIND.PLACE,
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

const TIER_CONFIGS = {
  1: {
    tier: 1,
    activeTools: [],
    activeMechanics: {
      redInk: false,
      freeze: false,
      bridge: false,
      clear: false,
      purge: false,
      relays: false,
      dualBreach: false,
    },
    spreadPerLock: 0,
    guideHint: 'Drag from one matching symbol to its twin without crossing paths.',
  },
  2: {
    tier: 2,
    activeTools: ['freeze'],
    activeMechanics: {
      redInk: true,
      freeze: true,
      bridge: false,
      clear: false,
      purge: false,
      relays: false,
      dualBreach: false,
    },
    spreadPerLock: 1,
    guideHint: 'Red ink spreads 1 tile after each pipe. Block its path, or tap Freeze.',
  },
  3: {
    tier: 3,
    activeTools: ['freeze', 'bridge'],
    activeMechanics: {
      redInk: true,
      freeze: true,
      bridge: true,
      clear: false,
      purge: false,
      relays: false,
      dualBreach: false,
    },
    spreadPerLock: 2,
    guideHint: 'Tap Bridge on a straight pipe to cross another line right over it.',
  },
  4: {
    tier: 4,
    activeTools: ['bridge', 'clear', 'freeze', 'purge'],
    activeMechanics: {
      redInk: true,
      freeze: true,
      bridge: true,
      clear: true,
      purge: true,
      relays: true,
      dualBreach: true,
    },
    spreadPerLock: 2,
    guideHint: 'Dual breaches spread fast. Combine Bridge, Freeze, Clear, and Purge.',
  },
};

/**
 * Deterministic 4-tier progressive learning curve resolver:
 *  - Tier 1 (`001A` / `case_001_a` Story Board 1): Pure connect-the-pipes (5x5, 3 pairs, 2 stone walls, 0 breaches, 0 relays, 0 tools).
 *  - Tier 2 (`001B` / `001C` Story Board 2): Slow 1-tile Red Ink + Freeze (6x6, 4 pairs, 1 breach @ 1/lock, 0 relays, activeTools: ['freeze']).
 *  - Tier 3 (`002+` Story Boards AND Daily/Practice Standard): Adds Bridge overpass (6x6, 4 pairs, 1 breach @ 2/lock, 0 relays, activeTools: ['freeze', 'bridge']).
 *  - Tier 4 (Daily/Practice Hard): Full 4-tool 7x7 dual-breach sandbox (7x7, 5 pairs, 2 breaches @ 2/lock, relays enabled, all 4 tools).
 */
export function resolveUnderMapTier({
  chapterId = '',
  caseNumber = '',
  chapter = 1,
  subchapter = null,
  mode = 'story',
  asPuzzle = false,
  difficulty = 'standard',
} = {}) {
  const diff = difficulty === 'hard' ? 'hard' : 'standard';
  const isStandalone = Boolean(asPuzzle || mode === 'daily' || mode === 'practice');

  let tier = 1;
  if (diff === 'hard') {
    tier = 4;
  } else if (isStandalone) {
    tier = 3;
  } else {
    const rawId = String(chapterId || '').trim().toLowerCase();
    const rawCase = String(caseNumber || '').trim();
    const normalizedKey = normalizeCaseKey(rawCase || rawId.replace(/^case_/, ''));
    const chNum = (() => {
      const m = normalizedKey.match(/^(\d+)/);
      if (m) return Math.max(1, parseInt(m[1], 10));
      return Number.isFinite(Number(chapter)) ? Math.max(1, Number(chapter)) : 1;
    })();
    const subNum = Number.isFinite(Number(subchapter)) && subchapter !== null && subchapter !== ''
      ? Number(subchapter)
      : (normalizedKey.endsWith('C') || rawId.endsWith('_c') ? 3 : normalizedKey.endsWith('B') || rawId.endsWith('_b') ? 2 : 1);

    if (chNum >= 2) {
      tier = 3;
    } else if (subNum >= 2) {
      tier = 2;
    } else {
      tier = 1;
    }
  }

  const cfg = TIER_CONFIGS[tier];
  return {
    tier: cfg.tier,
    activeTools: [...cfg.activeTools],
    activeMechanics: { ...cfg.activeMechanics },
    spreadPerLock: cfg.spreadPerLock,
    guideHint: cfg.guideHint,
  };
}

/** Board spec scaling cleanly across Wave 20's 4-tier progressive learning ramp & Daily/Practice modes. */
export function getBoardSpec({
  chapter = 1,
  chapterId = '',
  caseNumber = '',
  subchapter = null,
  mode = 'story',
  asPuzzle = false,
  availableRelations = 3,
  difficulty = 'standard',
} = {}) {
  const diff = difficulty === 'hard' ? 'hard' : 'standard';
  const tierInfo = resolveUnderMapTier({
    chapterId,
    caseNumber,
    chapter,
    subchapter,
    mode,
    asPuzzle,
    difficulty: diff,
  });

  if (tierInfo.tier === 4) {
    return {
      size: 7,
      targetPairs: 5,
      breachCount: 2,
      relayCount: 2,
      barricadeCount: 3,
      surgeSteps: 2,
      difficulty: 'hard',
      progressionTier: 4,
      actLabel: mode === 'practice' ? 'PRACTICE · 7×7 HARD' : 'DAILY MAP · HARD',
    };
  }

  if (tierInfo.tier === 3) {
    return {
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 0,
      barricadeCount: 2,
      surgeSteps: 2,
      difficulty: 'standard',
      progressionTier: 3,
      actLabel: mode === 'daily'
        ? 'DAILY MAP · STANDARD'
        : (mode === 'practice' ? 'PRACTICE · 6×6' : `CASE ${String(chapter).padStart(3, '0')} · 6×6`),
    };
  }

  if (tierInfo.tier === 2) {
    return {
      size: 6,
      targetPairs: 4,
      breachCount: 1,
      relayCount: 0,
      barricadeCount: 2,
      surgeSteps: 1,
      difficulty: 'standard',
      progressionTier: 2,
      actLabel: 'CASE 001 · B',
    };
  }

  // Tier 1: Pure connect-the-pipes (5x5, 3 pairs, 2 carved stone walls, 0 breaches, 0 relays, 0 tools!)
  return {
    size: 5,
    targetPairs: 3,
    breachCount: 0,
    relayCount: 0,
    barricadeCount: 2,
    surgeSteps: 0,
    difficulty: 'standard',
    progressionTier: 1,
    actLabel: 'CASE 001 · A',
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

const KIND_TO_TOOL = {
  [FRAGMENT_KIND.SYMBOL]: 'bridge',
  [FRAGMENT_KIND.PLACE]: 'clear',
  [FRAGMENT_KIND.PERSON]: 'freeze',
  [FRAGMENT_KIND.PHENOMENON]: 'purge',
};

function fragmentMatchesCase(f, targetCaseKey) {
  if (!f || !targetCaseKey) return false;
  if (normalizeCaseKey(f.caseNumber) === targetCaseKey) return true;
  if (normalizeCaseKey(f.lastCaseNumber) === targetCaseKey) return true;
  if (normalizeCaseKey(f.firstCaseNumber) === targetCaseKey) return true;
  if (Array.isArray(f.discoveredInCases)) {
    return f.discoveredInCases.some((cn) => normalizeCaseKey(cn) === targetCaseKey);
  }
  return false;
}

function filterFragmentsForCase(frags, caseNumber) {
  const target = normalizeCaseKey(caseNumber);
  if (!target) return frags;
  return frags.filter((f) => fragmentMatchesCase(f, target));
}

function orderDistinctFragmentsForEconomy(frags) {
  const hasTimestamps = frags.some((f) => Boolean(f && f.discoveredAt));
  const indexed = frags
    .filter((f) => Boolean(f && f.kind))
    .map((f, idx) => ({ f, idx }));

  // `addFragments` prepends newest-first; sort chronologically oldest-first when timestamps exist
  // so primary/overflow awards stay permanently monotonic as the player pins clues!
  if (hasTimestamps) {
    indexed.sort((a, b) => {
      const ta = a.f.discoveredAt || '';
      const tb = b.f.discoveredAt || '';
      if (ta !== tb) return ta < tb ? -1 : 1;
      return b.idx - a.idx;
    });
  }

  const seen = new Set();
  const distinct = [];
  for (const { f } of indexed) {
    const key = f.id || `${f.kind}:${f.label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    distinct.push(f);
  }
  return distinct;
}

function normalizeToolId(toolId) {
  const k = String(toolId || '').trim().toLowerCase();
  return TOOL_IDS.includes(k) ? k : null;
}

/**
 * Single source of truth for 1:1 per-case tactical Clue Tool economy across CaseFileScreen & UnderMapScreen.
 *
 * Returns `{ tools, rawEarned, toolCaps, fragmentAwardsByKey, overflowAwards, specialtyAward, floorApplied, dailyBonusTool, dailyBonusTools, caseFragmentCount, atTotalClueCap, allClueToolsFull }`:
 *  - Normalizes `caseNumber` (`"001-B"` === `"001B"`) and strictly scopes `map.fragments` to that case
 *    whenever `caseNumber` is provided (falling back to all fragments ONLY if `caseNumber` is null/empty).
 *  - Uniform base clue cap of `1` per tool across ALL 4 tools (`STORY_TOOL_CLUE_CAP = 1`, `4` base slots):
 *    native tool `0 -> 1`, else overflows into first `0`-charge tool (`wasOverflow: true`),
 *    else marks `{ capped: true, allClueToolsFull: true }`.
 *  - `applyFloor` (when `true` on `UnderMapScreen`) grants baseline `1/1/1/1` ONLY if `caseFragmentCount === 0`
 *    (player skipped pinning clues); otherwise preserves exact earned charges 100% 1:1 with `CaseFileScreen`.
 *  - Adds transparent `+1` bonus charges (raising `toolCaps[t]` up to `STORY_TOOL_MAX_CAP = 3`) for:
 *    `storyEdge` (`bold`/`barricade_breach` +1 clear, `fortified` +1 bridge/+1 purge, `scouted` +1 bridge),
 *    `storyPrep` (+1 tool), `deductionBonusTool` (+1 tool), and `dailyBonus` (+1 purge, then +1 bridge).
 */
function normalizeStoryPrep(prep) {
  const k = String(prep || '').trim().toLowerCase();
  return STORY_PREP_LABELS[k] ? k : null;
}

function resolveStoryPrepBonusTool(normPrep) {
  if (!normPrep) return null;
  if (TOOL_IDS.includes(normPrep)) return normPrep;
  if (normPrep === 'double_freeze') return 'freeze';
  if (normPrep === 'purge_ready') return 'purge';
  return null;
}

function normalizePinnedLabelsSet(pinnedLabels) {
  if (pinnedLabels == null) return null;
  if (pinnedLabels instanceof Set) {
    return new Set(Array.from(pinnedLabels, (s) => String(s || '').trim().toLowerCase()).filter(Boolean));
  }
  if (Array.isArray(pinnedLabels)) {
    return new Set(pinnedLabels.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean));
  }
  return null;
}

export function computeCaseToolDetails(map, {
  dailyBonus = 0,
  mode = 'story',
  caseNumber = null,
  applyFloor = true,
  storyEdge = null,
  storyPrep = null,
  deductionBonusTool = null,
  pinnedLabels = null,
  allCluesFound = false,
  dossierLockedReady = true,
} = {}) {
  const m = normalizeUnderMap(map);
  const allFrags = Array.isArray(m.fragments) ? m.fragments : [];

  const rawEarned = { bridge: 0, clear: 0, freeze: 0, purge: 0 };
  const overflowAwards = [];
  const recordedAwards = [];
  const specialtyAward = null;
  let floorApplied = false;
  let caseFragmentCount = 0;
  let overflowRelayIndex = 0;

  if (mode === 'daily' || mode === 'practice') {
    rawEarned.bridge = 1;
    rawEarned.clear = 1;
    rawEarned.freeze = 1;
    rawEarned.purge = 1;
  } else {
    const scopedFrags = filterFragmentsForCase(allFrags, caseNumber);
    const pinnedSet = normalizePinnedLabelsSet(pinnedLabels);
    const eligibleFrags = pinnedSet !== null
      ? scopedFrags.filter((f) => {
          if (!f) return false;
          const lk = String(f.label || '').trim().toLowerCase();
          const ik = String(f.id || '').trim().toLowerCase();
          return (lk && pinnedSet.has(lk)) || (ik && pinnedSet.has(ik));
        })
      : scopedFrags;
    const distinctFrags = orderDistinctFragmentsForEconomy(eligibleFrags);
    caseFragmentCount = distinctFrags.length;

    for (const f of distinctFrags) {
      const primary = KIND_TO_TOOL[f.kind];
      if (!primary) continue;

      let grantedToolId = null;
      let wasOverflow = false;
      let capped = false;
      let allClueToolsFull = false;
      let bonusRelayFromClues = false;
      let isFirstBonusRelayClue = false;
      let chargeAfter = rawEarned[primary];

      if (rawEarned[primary] < STORY_TOOL_CLUE_CAP) {
        rawEarned[primary] += 1;
        grantedToolId = primary;
        chargeAfter = rawEarned[primary];
      } else {
        const overflowTarget = TOOL_IDS.find((tid) => rawEarned[tid] === 0);
        if (overflowTarget) {
          rawEarned[overflowTarget] += 1;
          grantedToolId = overflowTarget;
          wasOverflow = true;
          chargeAfter = rawEarned[overflowTarget];
          overflowAwards.push({
            fragmentId: f.id || null,
            fragmentLabel: f.label || '',
            kind: f.kind,
            fromTool: primary,
            toTool: overflowTarget,
          });
        } else {
          capped = true;
          allClueToolsFull = true;
          bonusRelayFromClues = false;
          overflowRelayIndex += 1;
          isFirstBonusRelayClue = false;
          chargeAfter = rawEarned[primary];
        }
      }

      recordedAwards.push({
        frag: f,
        nativeToolId: primary,
        grantedToolId,
        wasOverflow,
        wasSpecialty: false,
        capped,
        allClueToolsFull,
        bonusRelayFromClues,
        isFirstBonusRelayClue,
        chargeAfter,
      });
    }
  }

  const tools = { ...rawEarned };

  // Baseline floor (`1/1/1/1`) ONLY when `applyFloor === true` AND player skipped pinning clues (`caseFragmentCount === 0`)!
  if (mode === 'story' && applyFloor && caseFragmentCount === 0) {
    floorApplied = true;
    tools.bridge = 1;
    tools.clear = 1;
    tools.freeze = 1;
    tools.purge = 1;
  }

  // Unified 3-Charge Campaign Economy:
  //  - Base clues charge each tool up to STORY_TOOL_CLUE_CAP (1).
  //  - Narrative perks (storyEdge, storyPrep, deductionBonusTool) and Daily Drift banked bonuses
  //    stack cleanly up to STORY_TOOL_MAX_CAP (3) with deterministic cap-3 overflow!
  //  - Full Dossier (`allCluesFound`) awards `+1 BONUS SIGNAL RELAY` (`bonusRelays: 1`, ZERO extra
  //    tool-charge inflation and ZERO retroactive Deduction mutation!).
  const extraBonusCounts = { bridge: 0, clear: 0, freeze: 0, purge: 0 };
  const bonusOverflows = [];
  const overflowPriority = ['clear', 'freeze', 'bridge', 'purge'];

  const grantBonusWithOverflow = (preferred, source) => {
    if (!preferred || !TOOL_IDS.includes(preferred)) return null;
    let granted = null;
    let overflowedFrom = null;
    if ((tools[preferred] || 0) < STORY_TOOL_MAX_CAP) {
      granted = preferred;
    } else {
      const belowCap = overflowPriority.filter((tid) => (tools[tid] || 0) < STORY_TOOL_MAX_CAP);
      if (belowCap.length > 0) {
        granted = belowCap.reduce(
          (best, tid) => ((tools[tid] || 0) < (tools[best] || 0) ? tid : best),
          belowCap[0],
        );
        overflowedFrom = preferred;
      }
    }
    if (granted) {
      tools[granted] = Math.min(STORY_TOOL_MAX_CAP, (tools[granted] || 0) + 1);
      extraBonusCounts[granted] += 1;
      const record = { source, preferred, granted, overflowedFrom };
      if (overflowedFrom) bonusOverflows.push(record);
      return record;
    }
    return { source, preferred, granted: null, overflowedFrom: preferred };
  };

  const normEdge = String(storyEdge || '').trim().toLowerCase();
  if (normEdge === 'bold' || normEdge === 'barricade_breach' || normEdge === 'breach_cut') {
    grantBonusWithOverflow('clear', 'storyEdge');
  } else if (normEdge === 'fortified') {
    grantBonusWithOverflow('bridge', 'storyEdge');
    grantBonusWithOverflow('purge', 'storyEdge');
  } else if (normEdge === 'scouted') {
    grantBonusWithOverflow('bridge', 'storyEdge');
  }

  const normPrep = normalizeStoryPrep(storyPrep);
  const prepBonusTool = resolveStoryPrepBonusTool(normPrep);
  if (prepBonusTool) {
    grantBonusWithOverflow(prepBonusTool, 'storyPrep');
  }

  const normDeduction = normalizeToolId(deductionBonusTool);
  let deductionBonusGrantedTool = null;
  let deductionOverflowedFrom = null;
  if (normDeduction) {
    // Prevent Deduction anti-synergy: when `barricade_breach` / `breach_cut` (-2 BARRICADES · +1 CLEAR)
    // already lifted CLEAR >= 2, smartly redirect Deduction's +1 CLEAR to BRIDGE (or lowest of bridge/freeze/purge < 3)!
    const hasReducedBarricadesEdge = normEdge === 'barricade_breach' || normEdge === 'breach_cut';
    let effectivePreferred = normDeduction;
    let antiSynergyRedirectFrom = null;
    if (hasReducedBarricadesEdge && normDeduction === 'clear' && (tools.clear || 0) >= 2) {
      const altCandidates = ['bridge', 'freeze', 'purge'].filter((tid) => (tools[tid] || 0) < STORY_TOOL_MAX_CAP);
      if (altCandidates.length > 0) {
        effectivePreferred = (tools.bridge || 0) < STORY_TOOL_MAX_CAP
          ? 'bridge'
          : altCandidates.reduce(
              (best, tid) => ((tools[tid] || 0) < (tools[best] || 0) ? tid : best),
              altCandidates[0],
            );
        antiSynergyRedirectFrom = 'clear';
      }
    }
    const rec = grantBonusWithOverflow(effectivePreferred, 'deduction');
    deductionBonusGrantedTool = rec?.granted || null;
    deductionOverflowedFrom = antiSynergyRedirectFrom || rec?.overflowedFrom || null;
    if (antiSynergyRedirectFrom && rec?.granted && !rec.overflowedFrom) {
      bonusOverflows.push({
        source: 'deduction',
        preferred: antiSynergyRedirectFrom,
        granted: rec.granted,
        overflowedFrom: antiSynergyRedirectFrom,
      });
    }
  }

  // Full Dossier Bonus (`allCluesFound` AND `dossierLockedReady !== false`):
  // Awards `+1 BONUS SIGNAL RELAY` on the Under-Map (`bonusRelays: 1`, `fullDossierBonusTool: null`)
  // instead of mutating tool charges — keeping Deduction 100% deterministic and the starting kit taut!
  const hasFullDossier = mode === 'story' && dossierLockedReady !== false && (
    allCluesFound === true
    || (
      allCluesFound
      && typeof allCluesFound === 'object'
      && Number(allCluesFound.totalCount) >= 5
      && Number(allCluesFound.foundCount) >= Number(allCluesFound.totalCount)
    )
  );
  const bonusRelays = hasFullDossier ? 1 : 0;
  const fullDossierBonusTool = null;
  const fullDossierBonusLabel = hasFullDossier ? 'FULL DOSSIER · +1 BONUS RELAY' : null;

  const bonus = Math.max(0, Number(dailyBonus) || 0);
  const dailyBonusTools = [];
  const dailyBonusGrantRecords = [];
  for (let i = 0; i < bonus; i += 1) {
    const preferred = i % 2 === 0 ? 'purge' : 'bridge';
    const rec = grantBonusWithOverflow(preferred, 'dailyBonus');
    if (rec?.granted) {
      dailyBonusTools.push(rec.granted);
      dailyBonusGrantRecords.push({ granted: rec.granted, overflowedFrom: rec.overflowedFrom });
    }
  }

  const dailyBonusGrantedTool = dailyBonusTools.length > 0 ? dailyBonusTools[0] : null;
  let dailyBonusLabel = null;
  if (dailyBonusGrantRecords.length === 1) {
    const rec = dailyBonusGrantRecords[0];
    const grantedName = TOOL_META[rec.granted].label;
    dailyBonusLabel = rec.overflowedFrom
      ? `DAILY DRIFT · +1 ${grantedName} (${TOOL_META[rec.overflowedFrom].label} FULL)`
      : `DAILY DRIFT · +1 ${grantedName}`;
  } else if (dailyBonusGrantRecords.length > 1) {
    const parts = dailyBonusGrantRecords.map((r) => `+1 ${TOOL_META[r.granted].label}`);
    dailyBonusLabel = `DAILY DRIFT · ${parts.join(' & ')}`;
  }

  const finalTools = {
    bridge: Math.min(STORY_TOOL_MAX_CAP, tools.bridge),
    clear: Math.min(STORY_TOOL_MAX_CAP, tools.clear),
    freeze: Math.min(STORY_TOOL_MAX_CAP, tools.freeze),
    purge: Math.min(STORY_TOOL_MAX_CAP, tools.purge),
  };

  // Uniform base cap (1) + transparent earned bonuses, cleanly capped at STORY_TOOL_MAX_CAP (3)
  const toolCaps = {};
  for (const tid of TOOL_IDS) {
    const rawCap = Math.min(STORY_TOOL_MAX_CAP, STORY_TOOL_CLUE_CAP + extraBonusCounts[tid]);
    toolCaps[tid] = Math.min(STORY_TOOL_MAX_CAP, Math.max(rawCap, finalTools[tid]));
  }

  // Map every counted fragment by lowercase label AND lowercase id to its exact 1:1 tool grant
  const fragmentAwardsByKey = {};
  for (const rec of recordedAwards) {
    const effectiveTool = rec.grantedToolId || rec.nativeToolId;
    const entry = {
      nativeToolId: rec.nativeToolId,
      grantedToolId: rec.grantedToolId,
      wasOverflow: rec.wasOverflow,
      wasSpecialty: false,
      capped: rec.capped,
      allClueToolsFull: rec.allClueToolsFull,
      bonusRelayFromClues: hasFullDossier && rec.capped,
      isFirstBonusRelayClue: false,
      chargeAfter: rec.capped ? finalTools[effectiveTool] : Math.min(toolCaps[effectiveTool], rec.chargeAfter + extraBonusCounts[effectiveTool]),
      capForTool: toolCaps[effectiveTool] || STORY_TOOL_CLUE_CAP,
    };
    const labelKey = String(rec.frag.label || '').trim().toLowerCase();
    const idKey = String(rec.frag.id || '').trim().toLowerCase();
    if (labelKey) fragmentAwardsByKey[labelKey] = entry;
    if (idKey) fragmentAwardsByKey[idKey] = entry;
  }

  const totalBaseClueCap = STORY_TOOL_TOTAL_CLUE_CAP;
  const totalRawEarned = rawEarned.bridge + rawEarned.clear + rawEarned.freeze + rawEarned.purge;
  const allClueToolsFull = totalRawEarned >= totalBaseClueCap;
  const extraClueCount = mode === 'story' ? Math.max(0, caseFragmentCount - totalBaseClueCap) : 0;
  const bonusRelayFromClues = bonusRelays > 0;
  const clueTelemetryLabel = hasFullDossier
    ? fullDossierBonusLabel
    : (allClueToolsFull ? 'ALL 4 TOOLS ARMED' : null);

  return {
    tools: finalTools,
    rawEarned,
    toolCaps,
    clueToolBaseCap: CLUE_TOOL_BASE_CAP,
    fragmentAwardsByKey,
    overflowAwards,
    bonusOverflows,
    specialtyAward,
    floorApplied,
    deductionBonusGrantedTool,
    deductionOverflowedFrom,
    fullDossierBonusTool,
    fullDossierBonusLabel,
    clueTelemetryLabel,
    bonusRelays,
    dailyBonusTool: dailyBonusGrantedTool,
    dailyBonusGrantedTool,
    dailyBonusLabel,
    dailyBonusTools,
    caseFragmentCount,
    totalBaseClueCap,
    extraClueCount,
    bonusRelayFromClues,
    atTotalClueCap: allClueToolsFull,
    allClueToolsFull,
    allFourToolsArmed: allClueToolsFull,
  };
}

/** Alias for `computeCaseToolDetails` exposing unified 3-charge loadout, caps, overflows & Full Dossier metadata. */
export const computeChapterToolLoadout = computeCaseToolDetails;

/**
 * Pure helper resolving a choice's tool reward against current charges & cap (`cap = 3`):
 *  - If `(tools[toolKey] || 0) < cap`: applies normally (`overflowed: false`).
 *  - If already at `cap`: overflows cleanly to the lowest uncapped tool (`previewLabel: '3/3 FULL → +1 <TOOL>'`).
 *  - If all 4 tools are capped: converts into `+1 SIGNAL RELAY` (`bonusRelay: true, previewLabel: '3/3 FULL → +1 RELAY'`).
 */
export function resolveChoiceToolReward(tools, toolKey, cap = STORY_TOOL_MAX_CAP) {
  const maxCap = Math.max(1, Math.floor(Number(cap) || STORY_TOOL_MAX_CAP));
  const safeTools = tools && typeof tools === 'object' ? tools : {};
  const normalizedKey = normalizeToolId(toolKey);
  if (!normalizedKey) {
    return {
      appliedTool: null,
      overflowed: false,
      bonusRelay: false,
      previewLabel: '',
    };
  }

  const currentCount = Math.max(0, Math.floor(Number(safeTools[normalizedKey]) || 0));
  if (currentCount < maxCap) {
    return {
      appliedTool: normalizedKey,
      overflowed: false,
      bonusRelay: false,
      previewLabel: `+1 ${TOOL_META[normalizedKey].label}`,
    };
  }

  const overflowPriority = ['clear', 'freeze', 'bridge', 'purge'].filter((tid) => tid !== normalizedKey);
  const uncapped = overflowPriority.filter(
    (tid) => Math.max(0, Math.floor(Number(safeTools[tid]) || 0)) < maxCap,
  );
  if (uncapped.length > 0) {
    const pick = uncapped.reduce(
      (best, tid) => (
        Math.max(0, Math.floor(Number(safeTools[tid]) || 0))
          < Math.max(0, Math.floor(Number(safeTools[best]) || 0))
          ? tid
          : best
      ),
      uncapped[0],
    );
    return {
      appliedTool: pick,
      overflowed: true,
      bonusRelay: false,
      previewLabel: `${maxCap}/${maxCap} FULL → +1 ${TOOL_META[pick].label}`,
    };
  }

  return {
    appliedTool: null,
    overflowed: true,
    bonusRelay: true,
    previewLabel: `${maxCap}/${maxCap} FULL → +1 RELAY`,
  };
}

/**
 * Look up the exact 1:1 tool grant for a specific pinned fragment (by label, id, or fragment object).
 * Accepts and forwards `storyEdge`, `storyPrep`, `deductionBonusTool`, `pinnedLabels`, `allCluesFound`,
 * and `dossierLockedReady` so ObservationToast caps ALWAYS match the CaseFileScreen header pills 1:1!
 */
export function getFragmentToolGrant(map, fragLabelOrId, {
  dailyBonus = 0,
  caseNumber = null,
  mode = 'story',
  applyFloor = false,
  storyEdge = null,
  storyPrep = null,
  deductionBonusTool = null,
  pinnedLabels = null,
  allCluesFound = false,
  dossierLockedReady = true,
} = {}) {
  const details = computeCaseToolDetails(map, {
    dailyBonus,
    mode,
    caseNumber,
    applyFloor,
    storyEdge,
    storyPrep,
    deductionBonusTool,
    pinnedLabels,
    allCluesFound,
    dossierLockedReady,
  });
  if (!fragLabelOrId) return null;

  if (typeof fragLabelOrId === 'string') {
    const key = fragLabelOrId.trim().toLowerCase();
    return key ? (details.fragmentAwardsByKey[key] || null) : null;
  }

  if (typeof fragLabelOrId === 'object') {
    const labelKey = String(fragLabelOrId.label || '').trim().toLowerCase();
    const idKey = String(fragLabelOrId.id || '').trim().toLowerCase();
    if (labelKey && details.fragmentAwardsByKey[labelKey]) {
      return details.fragmentAwardsByKey[labelKey];
    }
    if (idKey && details.fragmentAwardsByKey[idKey]) {
      return details.fragmentAwardsByKey[idKey];
    }
    // Simulate granting this fragment next if not yet ingested into map.fragments
    const primary = KIND_TO_TOOL[fragLabelOrId.kind];
    if (!primary) return null;
    const raw = details.rawEarned;
    if (raw[primary] < STORY_TOOL_CLUE_CAP) {
      const capForTool = details.toolCaps[primary] || STORY_TOOL_CLUE_CAP;
      const chargeAfter = Math.min(capForTool, (details.tools[primary] || 0) + 1);
      return {
        nativeToolId: primary,
        grantedToolId: primary,
        wasOverflow: false,
        wasSpecialty: false,
        capped: false,
        allClueToolsFull: false,
        bonusRelayFromClues: false,
        isFirstBonusRelayClue: false,
        chargeAfter,
        capForTool,
      };
    }
    const overflowTarget = TOOL_IDS.find((tid) => raw[tid] === 0);
    if (overflowTarget) {
      const capForTool = details.toolCaps[overflowTarget] || STORY_TOOL_CLUE_CAP;
      const chargeAfter = Math.min(capForTool, (details.tools[overflowTarget] || 0) + 1);
      return {
        nativeToolId: primary,
        grantedToolId: overflowTarget,
        wasOverflow: true,
        wasSpecialty: false,
        capped: false,
        allClueToolsFull: false,
        bonusRelayFromClues: false,
        isFirstBonusRelayClue: false,
        chargeAfter,
        capForTool,
      };
    }
    return {
      nativeToolId: primary,
      grantedToolId: null,
      wasOverflow: false,
      wasSpecialty: false,
      capped: true,
      allClueToolsFull: true,
      bonusRelayFromClues: details.bonusRelays > 0,
      isFirstBonusRelayClue: false,
      chargeAfter: details.tools[primary] || raw[primary],
      capForTool: details.toolCaps[primary] || STORY_TOOL_CLUE_CAP,
    };
  }

  return null;
}

/**
 * Raw clue-earned tool counts (uniform base cap 1 per tool with overflow, BEFORE floor or bonuses).
 */
export function getClueToolCounts(map, { caseNumber = null, pinnedLabels = null } = {}) {
  return computeCaseToolDetails(map, {
    mode: 'story',
    caseNumber,
    dailyBonus: 0,
    applyFloor: false,
    pinnedLabels,
  }).rawEarned;
}

/**
 * Single source of truth for tactical Clue Tool charges across CaseFileScreen & UnderMapScreen.
 */
export function computeToolLoadout(map, {
  dailyBonus = 0,
  mode = 'story',
  caseNumber = null,
  applyFloor = true,
  storyEdge = null,
  storyPrep = null,
  deductionBonusTool = null,
  pinnedLabels = null,
  allCluesFound = false,
  dossierLockedReady = true,
} = {}) {
  return computeCaseToolDetails(map, {
    dailyBonus,
    mode,
    caseNumber,
    applyFloor,
    storyEdge,
    storyPrep,
    deductionBonusTool,
    pinnedLabels,
    allCluesFound,
    dossierLockedReady,
  }).tools;
}

/**
 * Select a kind-appropriate pool of standalone noir revelations (zero boilerplate prefixes, zero Mad-Libs).
 */
function resolveDriftPoolAndArgs(aLabel, bLabel, aKind = null, bKind = null) {
  if (aKind === FRAGMENT_KIND.PLACE && bKind === FRAGMENT_KIND.PLACE) {
    return { pool: [...DRIFT_REVELATION_POOLS.place, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (aKind === FRAGMENT_KIND.PERSON || bKind === FRAGMENT_KIND.PERSON) {
    return { pool: [...DRIFT_REVELATION_POOLS.person, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (aKind === FRAGMENT_KIND.PHENOMENON || bKind === FRAGMENT_KIND.PHENOMENON) {
    return { pool: [...DRIFT_REVELATION_POOLS.phenomenon, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  if (aKind === FRAGMENT_KIND.SYMBOL || bKind === FRAGMENT_KIND.SYMBOL) {
    return { pool: [...DRIFT_REVELATION_POOLS.symbol, ...DRIFT_REVELATION_POOLS.general], first: aLabel, second: bLabel };
  }
  return { pool: DRIFT_REVELATION_POOLS.general, first: aLabel, second: bLabel };
}

/** Deterministic standalone Marden noir revelation for non-story drift pairs (zero prefixes, zero em dashes). */
export function formatDriftRevelation(aLabel, bLabel, seed = '', aKind = null, bKind = null) {
  const { pool, first, second } = resolveDriftPoolAndArgs(aLabel, bLabel, aKind, bKind);
  const idx = hashSeed(`${seed}|${aLabel}|${bLabel}|${aKind || ''}|${bKind || ''}`) % pool.length;
  return pool[idx](first, second);
}

const LABEL_STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'by', 'with',
  'from', 'and', 'or', 'that', 'this', 'its', 'his', 'her', 'their', 'was', 'is', 'are',
]);

const LABEL_NUMERAL_MAP = {
  one: '1', first: '1', '1st': '1',
  two: '2', second: '2', '2nd': '2',
  three: '3', third: '3', '3rd': '3',
  four: '4', fourth: '4', '4th': '4',
  five: '5', fifth: '5', '5th': '5',
  six: '6', sixth: '6', '6th': '6',
  seven: '7', seventh: '7', '7th': '7',
  eight: '8', eighth: '8', '8th': '8',
  nine: '9', ninth: '9', '9th': '9',
  ten: '10', tenth: '10', '10th': '10',
  eleven: '11', eleventh: '11', '11th': '11',
  twelve: '12', twelfth: '12', '12th': '12',
  thirteen: '13', thirteenth: '13', '13th': '13',
  fourteen: '14', fourteenth: '14', '14th': '14',
  fifteen: '15', fifteenth: '15', '15th': '15',
  sixteen: '16', sixteenth: '16', '16th': '16',
  seventeen: '17', seventeenth: '17', '17th': '17',
  eighteen: '18', eighteenth: '18', '18th': '18',
  nineteen: '19', nineteenth: '19', '19th': '19',
  twenty: '20', twentieth: '20', '20th': '20',
};

const LABEL_SYNONYM_STEMS = {
  stair: 'step', stairs: 'step', stairway: 'step', stairwell: 'step',
  step: 'step', steps: 'step', riser: 'step', risers: 'step', tread: 'step', treads: 'step',
  ink: 'ink', inkless: 'ink', inked: 'ink',
  seal: 'seal', sealed: 'seal', unsealed: 'seal', wax: 'seal',
  ledger: 'ledger', ledgers: 'ledger', filing: 'ledger', filings: 'ledger', record: 'ledger', records: 'ledger',
  door: 'door', doorway: 'door', threshold: 'door',
  clock: 'clock', pendulum: 'clock', chime: 'clock',
  note: 'note', notes: 'note', letter: 'note', letters: 'note', slip: 'note', slips: 'note',
};

function stemLabelToken(rawToken) {
  const clean = String(rawToken || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean || LABEL_STOP_WORDS.has(clean)) return '';
  if (LABEL_NUMERAL_MAP[clean]) return LABEL_NUMERAL_MAP[clean];
  if (LABEL_SYNONYM_STEMS[clean]) return LABEL_SYNONYM_STEMS[clean];
  let w = clean;
  if (w.length >= 5) {
    w = w.replace(/(ing|ed|es|er|ly|th)$/i, '');
  } else if (w.length >= 4 && w.endsWith('s')) {
    w = w.slice(0, -1);
  }
  return LABEL_NUMERAL_MAP[w] || LABEL_SYNONYM_STEMS[w] || w;
}

/**
 * Return true when two clue labels are near-duplicate phrasings of the same observation
 * (e.g. "Thirteen counted steps" vs "Thirteenth Stair Count"):
 *  - >= 50% content-word stem overlap, OR
 *  - matching key numeral + at least one shared content noun/stem.
 */
export function areLabelsNearDuplicate(a, b) {
  const na = String(a || '').trim().toLowerCase();
  const nb = String(b || '').trim().toLowerCase();
  if (!na || !nb) return false;
  if (na === nb) return true;
  if ((na.length >= 6 && nb.includes(na)) || (nb.length >= 6 && na.includes(nb))) return true;

  const stemsA = new Set(na.split(/[\s\-/,.:;'"’]+/).map(stemLabelToken).filter(Boolean));
  const stemsB = new Set(nb.split(/[\s\-/,.:;'"’]+/).map(stemLabelToken).filter(Boolean));
  if (stemsA.size === 0 || stemsB.size === 0) return false;

  let shared = 0;
  let sharedNumeral = false;
  let sharedNonNumeral = false;
  for (const s of stemsA) {
    if (stemsB.has(s)) {
      shared += 1;
      if (/^\d+$/.test(s)) sharedNumeral = true;
      else sharedNonNumeral = true;
    }
  }
  if (sharedNumeral && sharedNonNumeral) return true;
  const minSize = Math.min(stemsA.size, stemsB.size);
  return minSize > 0 && (shared / minSize) >= 0.5;
}

/**
 * Pick which truth pairs appear on this board:
 *  - Daily & Practice modes draw EXCLUSIVELY from curated 36-pair `PRACTICE_PAIRS`
 *    (NEVER pulling campaign `map.relations`!), slicing disjoint ranges for `standard`
 *    (`[0..3]`) vs `hard` (`[4..8]`) on the same day so switching 6x6 <-> 7x7 HARD
 *    NEVER repeats a single landmark or truth back-to-back!
 *  - Story mode prioritizes unmapped / foil-claimed authored `map.relations` whose BOTH
 *    endpoints exist in the player's collected `map.fragments` (current `caseNumber` first),
 *    strictly enforcing ZERO duplicate or near-duplicate landmark labels, and supplementing
 *    ONLY from Case-001-authentic `CASE_001_STORY_FALLBACK_PAIRS` before ever touching `PRACTICE_PAIRS`!
 */
export function selectBoardPairs(map, {
  targetPairs = 3,
  mode = 'story',
  seed = '001A',
  caseNumber = null,
  difficulty = 'standard',
  seedSalt = 0,
  size = null,
  pinnedLabels = null,
  realizedLabels = null,
} = {}) {
  const m = normalizeUnderMap(map);
  const fragById = new Map(m.fragments.map((f) => [f.id, f]));
  const connByKey = new Map(m.connections.map((c) => [relationKey(c.a, c.b), c]));
  const targetCaseKey = normalizeCaseKey(caseNumber);
  const normLabel = (s) => String(s || '').trim().toLowerCase();
  const realizedSet = normalizePinnedLabelsSet(realizedLabels ?? pinnedLabels);
  const isFragmentRealized = (f) => {
    if (!f) return false;
    if (!realizedSet || realizedSet.size === 0) return true;
    const lk = normLabel(f.label);
    const ik = normLabel(f.id);
    return (lk && realizedSet.has(lk)) || (ik && realizedSet.has(ik));
  };

  const picked = [];
  const usedLabels = new Set();

  // Daily & Practice: mathematically disjoint halves of curated 36-pair PRACTICE_PAIRS!
  //   - Daily draws exclusively from [0..17] (standard: [0..8], hard: [9..17])
  //   - Practice draws exclusively from [18..35] (standard: [0..8], hard: [9..17])
  // Result: ZERO repeated landmarks or truths across Daily 6x6, Daily 7x7 HARD,
  // Practice 6x6, Practice 7x7 HARD, AND consecutive seedSalt boards!
  if (mode === 'daily' || mode === 'practice') {
    const halfSize = Math.floor(PRACTICE_PAIRS.length / 2); // 18
    const modeSlice = mode === 'daily'
      ? PRACTICE_PAIRS.slice(0, halfSize)
      : PRACTICE_PAIRS.slice(halfSize);
    const deckKey = String(caseNumber || seed || mode).trim();
    const deck = shuffled(modeSlice, createRng(`${mode}:${deckKey}_marden_half_deck`));
    const salt = Math.max(0, Math.floor(Number(seedSalt) || 0));
    const bandLen = Math.floor(deck.length / 2); // 9
    const bandStart = difficulty === 'hard' ? bandLen : 0;
    const stride = difficulty === 'hard' ? 5 : 4;
    const withinBandOffset = (salt * stride) % bandLen;

    for (let i = 0; picked.length < targetPairs && i < deck.length; i += 1) {
      const idxInDeck = i < bandLen
        ? bandStart + ((withinBandOffset + i) % bandLen)
        : (bandStart + i) % deck.length;
      const template = deck[idxInDeck];
      const la = normLabel(template.aLabel);
      const lb = normLabel(template.bLabel);
      if (usedLabels.has(la) || usedLabels.has(lb)) continue;
      usedLabels.add(la);
      usedLabels.add(lb);
      const idx = picked.length;
      picked.push({
        pairId: `synth_${mode}_${difficulty}_${salt}_${idx}_${idxInDeck}`,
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
  } else {
    // When explicit realized/pinned branch clues exist for this chapter, strictly exclude
    // unvisited sibling-branch clues (e.g., Tully contacts when player skipped Tully on 1A!)
    const hasExplicitRealized = Boolean(realizedSet && realizedSet.size >= 2);
    const realizedCurrentCaseCount = hasExplicitRealized && targetCaseKey
      ? m.fragments.filter((f) => f && fragmentMatchesCase(f, targetCaseKey) && isFragmentRealized(f)).length
      : 0;
    const enforceStrictRealized = Boolean(hasExplicitRealized && realizedCurrentCaseCount >= 2);

    // Story mode: realized unique-endpoint authored relations first (current case prioritized)
    const storyCandidates = [];
    for (let relIdx = 0; relIdx < m.relations.length; relIdx += 1) {
      const rel = m.relations[relIdx];
      const k = relationKey(rel.a, rel.b);
      const existing = connByKey.get(k);
      if (!existing || existing.foilClaimed || existing.unresolvedReading) {
        const fa = fragById.get(rel.a);
        const fb = fragById.get(rel.b);
        if (
          fa
          && fb
          && normLabel(fa.label)
          && normLabel(fb.label)
          && normLabel(fa.label) !== normLabel(fb.label)
          && !areLabelsNearDuplicate(fa.label, fb.label)
        ) {
          const relCaseMatch = Boolean(
            targetCaseKey && (
              normalizeCaseKey(rel.caseNumber) === targetCaseKey
              || (fragmentMatchesCase(fa, targetCaseKey) && fragmentMatchesCase(fb, targetCaseKey))
            ),
          );
          const bothRealized = isFragmentRealized(fa) && isFragmentRealized(fb);
          // Never pull unvisited sibling-branch clues into current chapter when realized clues exist!
          if (enforceStrictRealized && relCaseMatch && !bothRealized) {
            continue;
          }
          storyCandidates.push({
            pairId: `rel_${rel.id || k}`,
            relationId: rel.id || k,
            isStoryRelation: true,
            wasFoilClaimed: Boolean(existing?.foilClaimed),
            _isCurrentCase: relCaseMatch,
            _bothRealized: bothRealized,
            _order: relIdx,
            aId: fa.id,
            bId: fb.id,
            aLabel: fa.label,
            bLabel: fb.label,
            aDetail: fa.detail || '',
            bDetail: fb.detail || '',
            aKind: fa.kind,
            bKind: fb.kind,
            revelation: dedupeAdjacentRootWords(rel.revelation || ''),
            scope: rel.scope === 'arc' ? 'arc' : 'chapter',
          });
        }
      }
    }

    storyCandidates.sort((x, y) => (
      (Number(y._isCurrentCase) - Number(x._isCurrentCase))
      || (Number(y._bothRealized) - Number(x._bothRealized))
      || (Number(y.wasFoilClaimed) - Number(x.wasFoilClaimed))
      || (x._order - y._order)
    ));

    const isLaterSubchapter = targetCaseKey.endsWith('B') || targetCaseKey.endsWith('C');
    const primaryRelations = isLaterSubchapter
      ? storyCandidates.filter((c) => c._isCurrentCase)
      : storyCandidates;
    const secondaryRelations = isLaterSubchapter
      ? storyCandidates.filter((c) => !c._isCurrentCase)
      : [];

    const takeFromCandidates = (list) => {
      for (const cand of list) {
        if (picked.length >= targetPairs) break;
        const la = normLabel(cand.aLabel);
        const lb = normLabel(cand.bLabel);
        if (usedLabels.has(la) || usedLabels.has(lb)) continue;
        if (areLabelsNearDuplicate(cand.aLabel, cand.bLabel)) continue;
        usedLabels.add(la);
        usedLabels.add(lb);
        const { _isCurrentCase, _bothRealized, _order, ...clean } = cand;
        picked.push(clean);
      }
    };

    // Tier 1a: Current-chapter authored relations first!
    takeFromCandidates(primaryRelations);

    // Tier 1b (Part B / Part C / Story): pair ANY 2 unpaired, non-near-duplicate CURRENT-CHAPTER
    // realized fragments using scene-grounded noir revelations BEFORE touching fallbacks!
    if (picked.length < targetPairs && targetCaseKey) {
      const usedTruths = new Set(picked.map((p) => p.revelation));
      const unpairedCaseFrags = [];
      const seenFragLabels = new Set(usedLabels);
      for (const f of m.fragments) {
        if (!f || !fragmentMatchesCase(f, targetCaseKey)) continue;
        if (enforceStrictRealized && !isFragmentRealized(f)) continue;
        const fl = normLabel(f.label);
        if (!fl || seenFragLabels.has(fl)) continue;
        seenFragLabels.add(fl);
        unpairedCaseFrags.push(f);
      }
      while (picked.length < targetPairs && unpairedCaseFrags.length >= 2) {
        const fa = unpairedCaseFrags.shift();
        const partnerIdx = unpairedCaseFrags.findIndex((cand) => !areLabelsNearDuplicate(fa.label, cand.label));
        if (partnerIdx === -1) continue;
        const [fb] = unpairedCaseFrags.splice(partnerIdx, 1);
        usedLabels.add(normLabel(fa.label));
        usedLabels.add(normLabel(fb.label));
        const revelation = formatStoryPairRevelation(
          fa.label,
          fb.label,
          `${seed}|${picked.length}`,
          usedTruths,
        );
        usedTruths.add(revelation);
        picked.push({
          pairId: `case_frag_${picked.length}_${fa.id}`,
          relationId: null,
          isStoryRelation: false,
          wasFoilClaimed: false,
          aId: fa.id,
          bId: fb.id,
          aLabel: fa.label,
          bLabel: fb.label,
          aDetail: fa.detail || 'Pinned in this chapter.',
          bDetail: fb.detail || 'Linked across the district.',
          aKind: fa.kind,
          bKind: fb.kind,
          revelation,
          scope: 'chapter',
        });
      }
    }

    // Tier 2: Reclaimable / unmapped older-chapter authored relations (if still short)
    if (picked.length < targetPairs && secondaryRelations.length > 0) {
      takeFromCandidates(secondaryRelations);
    }

    // Tier 3: Supplement remaining Story slots with Case-001-authentic fallback pairs
    // (deprioritizing Part A's 3:00 AM Brass Horn on Part B / Part C boards!)
    if (picked.length < targetPairs) {
      const rng = createRng(`${seed}:${size || ''}_story_fallback`);
      const primaryCaseFallbacks = isLaterSubchapter
        ? CASE_001_STORY_FALLBACK_PAIRS.filter((p) => !/brass horn/i.test(p.aLabel) && !/brass horn/i.test(p.bLabel))
        : CASE_001_STORY_FALLBACK_PAIRS;
      const deferredCaseFallbacks = isLaterSubchapter
        ? CASE_001_STORY_FALLBACK_PAIRS.filter((p) => /brass horn/i.test(p.aLabel) || /brass horn/i.test(p.bLabel))
        : [];
      const storyPool = [
        ...shuffled(primaryCaseFallbacks, rng),
        ...deferredCaseFallbacks,
        ...shuffled(PRACTICE_PAIRS, rng),
      ];
      let poolIdx = 0;
      while (picked.length < targetPairs && poolIdx < storyPool.length) {
        const template = storyPool[poolIdx];
        poolIdx += 1;
        const la = normLabel(template.aLabel);
        const lb = normLabel(template.bLabel);
        if (usedLabels.has(la) || usedLabels.has(lb)) continue;
        usedLabels.add(la);
        usedLabels.add(lb);
        const idx = picked.length;
        picked.push({
          pairId: `story_fb_${idx}_${poolIdx}`,
          relationId: null,
          isStoryRelation: false,
          wasFoilClaimed: false,
          aId: `story_fb_a_${idx}`,
          bId: `story_fb_b_${idx}`,
          aLabel: template.aLabel,
          bLabel: template.bLabel,
          aDetail: template.aDetail,
          bDetail: template.bDetail,
          aKind: template.aKind || template.kind,
          bKind: template.bKind || template.kind,
          revelation: template.revelation,
          scope: 'chapter',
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
 * Measure BRIDGE overpass crossing shortcut opportunities across carved disjoint routes:
 *  - `hasOpportunity`: true when a route detours >= 2 tiles around another route's straight interior
 *  - `maxSavings`: largest tile savings (`(carvedLen - 1) - directManhattan`) across an opposing
 *    straight corridor (savings >= 4 = dramatic interleaved non-planar crossing!)
 *  - `crossingCells`: straight interior cells ideal for a BRIDGE overpass / Signal Relay
 */
function evaluateBridgeCrossingMetrics(routes) {
  let hasOpportunity = false;
  let maxSavings = 0;
  const crossingCells = [];
  const seenCross = new Set();

  for (let i = 0; i < routes.length; i += 1) {
    const p = routes[i].path || routes[i];
    const a = p[0];
    const b = p[p.length - 1];
    const direct = Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
    const savings = (p.length - 1) - direct;
    if (savings < 2) continue;
    const minR = Math.min(a.r, b.r);
    const maxR = Math.max(a.r, b.r);
    const minC = Math.min(a.c, b.c);
    const maxC = Math.max(a.c, b.c);

    for (let j = 0; j < routes.length; j += 1) {
      if (i === j) continue;
      const other = routes[j].path || routes[j];
      for (let k = 1; k < other.length - 1; k += 1) {
        const pt = other[k];
        const isHoriz = other[k - 1].r === pt.r && other[k + 1].r === pt.r;
        const isVert = other[k - 1].c === pt.c && other[k + 1].c === pt.c;
        if (!isHoriz && !isVert) continue;
        if (pt.r >= minR && pt.r <= maxR && pt.c >= minC && pt.c <= maxC) {
          hasOpportunity = true;
          const strictPerp = (isHoriz && a.r !== b.r && a.r < pt.r && b.r > pt.r)
            || (isHoriz && a.r !== b.r && b.r < pt.r && a.r > pt.r)
            || (isVert && a.c !== b.c && a.c < pt.c && b.c > pt.c)
            || (isVert && a.c !== b.c && b.c < pt.c && a.c > pt.c);
          const effectiveSavings = strictPerp ? savings : Math.max(2, savings - 1);
          if (effectiveSavings > maxSavings) maxSavings = effectiveSavings;
          const ck = cellKey(pt.r, pt.c);
          if (strictPerp && !seenCross.has(ck)) {
            seenCross.add(ck);
            crossingCells.push({ r: pt.r, c: pt.c });
          }
        }
      }
    }
  }

  return { hasOpportunity, maxSavings, crossingCells };
}

/**
 * Construct a guaranteed-valid interleaved non-planar BRIDGE crossing seed on size >= 6:
 *  - Pair 0: 4-tile straight interior corridor (horizontal or vertical)
 *  - Pair 1: disjoint 7-to-9-tile wrap-around connecting two opposite-side anchors directly
 *    across Pair 0's interior — 100% 0-tool solvable via the wrap, while 1 BRIDGE cuts a
 *    dramatic 3-tile direct overpass saving 4-6 tiles!
 */
function buildInterleavedCrossingPair(size, rng, crossingWeight = 1) {
  if (size < 6) return null;
  const horizontal = rng() < 0.5;
  const midChoices = [];
  for (let m = 1; m <= size - 2; m += 1) midChoices.push(m);
  const mid = midChoices[Math.floor(rng() * midChoices.length)];
  const wrapFar = rng() < 0.5;
  // On CROSSING NIGHT (`crossingWeight >= 2`), build a bold 5-tile wall forcing a deep 9-11 tile
  // wrap-around vs a crisp 3-tile BRIDGE overpass (6-8 tiles saved!)
  const corridorLen = crossingWeight >= 2 ? Math.min(size - 1, 5) : 4;

  let p0;
  let p1;

  if (wrapFar) {
    const startChoices = [];
    for (let s = 0; s <= size - (corridorLen + 1); s += 1) startChoices.push(s);
    const s = startChoices[Math.floor(rng() * startChoices.length)];
    const wrapIdx = s + corridorLen;
    const anchorOffset = crossingWeight >= 2 ? 1 : (rng() < 0.65 ? 1 : 2);
    const anchorIdx = s + anchorOffset;
    p0 = [];
    for (let k = 0; k < corridorLen; k += 1) {
      p0.push(horizontal ? { r: mid, c: s + k } : { r: s + k, c: mid });
    }
    p1 = [];
    for (let c = anchorIdx; c <= wrapIdx; c += 1) {
      p1.push(horizontal ? { r: mid - 1, c } : { r: c, c: mid - 1 });
    }
    p1.push(horizontal ? { r: mid, c: wrapIdx } : { r: wrapIdx, c: mid });
    for (let c = wrapIdx; c >= anchorIdx; c -= 1) {
      p1.push(horizontal ? { r: mid + 1, c } : { r: c, c: mid + 1 });
    }
  } else {
    const startChoices = [];
    for (let s = 1; s <= size - corridorLen; s += 1) startChoices.push(s);
    const s = startChoices[Math.floor(rng() * startChoices.length)];
    const wrapIdx = s - 1;
    const anchorOffset = crossingWeight >= 2 ? Math.max(1, corridorLen - 2) : (rng() < 0.65 ? 2 : 1);
    const anchorIdx = s + anchorOffset;
    p0 = [];
    for (let k = 0; k < corridorLen; k += 1) {
      p0.push(horizontal ? { r: mid, c: s + k } : { r: s + k, c: mid });
    }
    p1 = [];
    for (let c = anchorIdx; c >= wrapIdx; c -= 1) {
      p1.push(horizontal ? { r: mid - 1, c } : { r: c, c: mid - 1 });
    }
    p1.push(horizontal ? { r: mid, c: wrapIdx } : { r: wrapIdx, c: mid });
    for (let c = wrapIdx; c <= anchorIdx; c += 1) {
      p1.push(horizontal ? { r: mid + 1, c } : { r: c, c: mid + 1 });
    }
  }

  return [
    { path: p0, turns: 0, dist: corridorLen - 1 },
    { path: p1, turns: 2, dist: 2 },
  ];
}

/**
 * Carve `pairCount` guaranteed disjoint, non-crossing twisting solution paths
 * on a `size x size` grid while preserving interior free cells for multi-exit breaches
 * and actively generating thrilling interleaved BRIDGE crossing topologies on 6x6 / 7x7
 * and `crossing_night` boards (still 100% 0-tool disjoint solvable!).
 * Returns array of paths, where each path is `[{ r, c }, ...]` of length >= 4
 * with endpoints at Manhattan distance >= 2.
 */
function carveDisjointRoutes(
  size,
  pairCount,
  rng,
  minFreeCells = 3,
  minInteriorOverride = null,
  { preferCrossing = false, crossingWeight = 1 } = {},
) {
  const minLen = size <= 5 ? 4 : (size === 6 && pairCount >= 4 ? 4 : 5);
  const maxLen = size <= 5
    ? 6
    : size === 6
      ? (pairCount >= 4 ? 7 : 9)
      : (pairCount >= 5 ? 8 : 10);
  const requiredFree = Math.max(3, minFreeCells);
  const minNeededInterior = Number.isInteger(minInteriorOverride)
    ? Math.max(1, minInteriorOverride)
    : (size >= 7 ? 2 : 1);
  let best = null;
  let bestScore = -Infinity;

  const allCells = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      allCells.push({ r, c });
    }
  }

  const seededCrossingAttempts = (preferCrossing && size >= 6 && pairCount >= 2)
    ? (crossingWeight >= 2 ? 56 : 28)
    : 0;

  for (let attempt = 0; attempt < 96; attempt += 1) {
    const used = new Set();
    const routes = [];
    let ok = true;

    let startPairIdx = 0;
    if (attempt < seededCrossingAttempts) {
      const seedPair = buildInterleavedCrossingPair(size, rng, crossingWeight);
      if (seedPair) {
        for (const rt of seedPair) {
          rt.path.forEach((cell) => used.add(cellKey(cell.r, cell.c)));
          routes.push(rt);
        }
        startPairIdx = 2;
      }
    }

    for (let p = startPairIdx; p < pairCount; p += 1) {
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

    // Count free interior cells AND zero-tool-safe interior cells (<= 1 pair within dist <= 2)
    let interiorFreeCount = 0;
    let zeroToolInteriorCount = 0;
    for (let r = 1; r <= size - 2; r += 1) {
      for (let c = 1; c <= size - 2; c += 1) {
        if (used.has(cellKey(r, c))) continue;
        interiorFreeCount += 1;
        let closePairs = 0;
        for (let rp = 0; rp < routes.length; rp += 1) {
          const rt = routes[rp].path;
          const a = rt[0];
          const b = rt[rt.length - 1];
          const d = Math.min(
            Math.abs(r - a.r) + Math.abs(c - a.c),
            Math.abs(r - b.r) + Math.abs(c - b.c),
          );
          if (d <= 2) closePairs += 1;
        }
        if (closePairs <= 1) zeroToolInteriorCount += 1;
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
    const zeroToolBonusScore = zeroToolInteriorCount > 0 ? 110 + Math.min(3, zeroToolInteriorCount) * 10 : -90;
    const crossing = size >= 6 ? evaluateBridgeCrossingMetrics(routes) : { hasOpportunity: false, maxSavings: 0 };
    const bridgeChokepointBonus = crossing.maxSavings >= 4
      ? (crossingWeight >= 2 ? 220 : 140)
      : crossing.hasOpportunity
        ? (crossingWeight >= 2 ? 120 : 75)
        : 0;
    const score = minDist * 6 + totalTurns * 3 + freeScore + interiorBonus + zeroToolBonusScore + bridgeChokepointBonus;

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
 * Find every unlinked, non-claimed landmark cellKey within BFS distance <= `maxDist` (2)
 * of ANY existing `CELL.CRIMSON` tile or active unstunned `CELL.BREACH`.
 */
function computeDangerLandmarkKeys(size, cells, breachCells, stunnedBreaches, targetSet, wallSet, maxDist = 2) {
  if (!targetSet || targetSet.size === 0) return [];
  const queue = [];
  const visited = new Set();

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const t = cells[r][c];
      const k = cellKey(r, c);
      const isActiveBreach = t === CELL.BREACH && Math.max(0, Math.floor(Number(stunnedBreaches?.[k]) || 0)) === 0;
      if (t === CELL.CRIMSON || isActiveBreach) {
        visited.add(k);
        queue.push({ r, c, dist: 0 });
      }
    }
  }

  if (queue.length === 0) return [];
  const dangerSet = new Set();
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    if (cur.dist >= maxDist) continue;
    for (const d of DIRS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      const nk = cellKey(nr, nc);
      if (visited.has(nk)) continue;
      if (wallSet.has(nk) && !targetSet.has(nk)) continue;
      visited.add(nk);
      const nextDist = cur.dist + 1;
      if (targetSet.has(nk)) {
        dangerSet.add(nk);
      }
      if (nextDist < maxDist) {
        queue.push({ r: nr, c: nc, dist: nextDist });
      }
    }
  }

  return Array.from(dangerSet).sort();
}

/**
 * Compute Crimson Drift's *Into the Breach*-style telegraphed next surge for EVERY breach.
 * Returns:
 *  - `breachTelegraphs`: per-breach `{ breachKey, r, c, steps, targetPairId, distance, contained, stunned, stunnedTurns }`
 *  - `allSteps`: flattened & deduped next-step annotations across ALL active unstunned uncontained breaches
 *  - `steps`: primary (most urgent) breach's 1..`surgeSteps` steps (backwards-compatible)
 *  - `dangerLandmarkKeys`: array of `cellKey(r, c)` for any unlinked non-claimed landmark within
 *    BFS distance <= 2 of ANY existing `CELL.CRIMSON` tile or active unstunned `CELL.BREACH`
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
  let hasCrimsonCell = false;

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const t = cells[r][c];
      const k = cellKey(r, c);
      if (t === CELL.BREACH) {
        breachCells.push({ r, c });
      } else if (t === CELL.CRIMSON) {
        hasCrimsonCell = true;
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

  const totalBreachCount = breachCells.length;
  const activePairs = pairs.filter((p) => !lockedPaths[p.pairId] && !claimedByRival[p.pairId]);
  if (
    activePairs.length === 0
    || (state.status && state.status !== 'playing')
    || (!hasCrimsonCell && totalBreachCount === 0)
    || surgeSteps <= 0
  ) {
    return {
      frozen: false,
      contained: false,
      steps: [],
      allSteps: [],
      projectedThawSteps: [],
      breachTelegraphs: makeEmptyBreachEntries(),
      targetKeys: [],
      dangerLandmarkKeys: [],
      threatenedPairId: null,
      threatenedPairIds: [],
      threatenedPairGlyphs: [],
      nextClaimTiles: [],
      step1ClaimsLandmark: false,
      totalBreachCount,
      blockedBreachCount: 0,
      activeBreachCount: 0,
      tilesPerLock: 0,
    };
  }

  const formatProjectedStep = (st) => ({
    key: st.key,
    r: st.to.r,
    c: st.to.c,
    from: st.from,
    to: st.to,
    dir: st.dir,
    step: st.order,
    order: st.order,
    breachKey: st.breachKey,
    willClaimPairId: st.willClaimPairId || null,
  });

  if (rivalFrozenTurns > 0) {
    let projectedThawSteps = [];
    let blockedWhileFrozen = 0;
    if (!state._projectingThaw) {
      const thawed = computeRivalTelegraph({
        ...state,
        rivalFrozenTurns: 0,
        stunnedBreaches: {},
        _projectingThaw: true,
      });
      projectedThawSteps = (thawed.allSteps || []).map(formatProjectedStep);
      blockedWhileFrozen = thawed.blockedBreachCount || 0;
    }
    return {
      frozen: true,
      contained: false,
      steps: [],
      allSteps: [],
      projectedThawSteps,
      breachTelegraphs: makeEmptyBreachEntries(),
      targetKeys: [],
      dangerLandmarkKeys: [],
      threatenedPairId: null,
      threatenedPairIds: [],
      threatenedPairGlyphs: [],
      nextClaimTiles: [],
      step1ClaimsLandmark: false,
      totalBreachCount,
      blockedBreachCount: blockedWhileFrozen,
      activeBreachCount: 0,
      tilesPerLock: 0,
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

  const dangerLandmarkKeys = computeDangerLandmarkKeys(
    size,
    cells,
    breachCells,
    stunnedBreaches,
    targetSet,
    wallSet,
    surgeSteps,
  );

  // Collect all existing CELL.CRIMSON and CELL.BREACH keys so no breach EVER emits [1]/[2] onto already-crimson cells!
  const allCrimsonOrBreachKeys = new Set();
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (cells[r][c] === CELL.CRIMSON || cells[r][c] === CELL.BREACH) {
        allCrimsonOrBreachKeys.add(cellKey(r, c));
      }
    }
  }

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

  const pairOrderById = new Map(pairs.map((p, idx) => [p.pairId, idx]));
  const pairGlyphById = new Map(pairs.map((p) => [p.pairId, p.glyph || null]));
  const collectClaimedPairSummary = (stepsList) => {
    const idSet = new Set();
    for (const st of stepsList || []) {
      if (st?.willClaimPairId) idSet.add(st.willClaimPairId);
    }
    const ids = Array.from(idSet).sort(
      (a, b) => (pairOrderById.get(a) ?? 99) - (pairOrderById.get(b) ?? 99),
    );
    const glyphs = ids.map((id) => pairGlyphById.get(id)).filter(Boolean);
    return { ids, glyphs };
  };

  const computeStepsForBreach = (b, bk) => {
    const sources = sourceMap.get(bk) || [{ r: b.r, c: b.c }];
    const ownSourceKeys = new Set(sources.map((s) => cellKey(s.r, s.c)));
    const breachWallSet = new Set(wallSet);
    for (const ck of allCrimsonOrBreachKeys) {
      if (!ownSourceKeys.has(ck)) breachWallSet.add(ck);
    }

    const fullPath = bfsShortestPath(size, sources, targetSet, breachWallSet);
    if (!fullPath || fullPath.length === 0) {
      return { steps: [], targetPairId: null, distance: null };
    }
    const steps = [];
    for (const seg of fullPath.slice(0, surgeSteps)) {
      const destCell = cells[seg.to.r][seg.to.c];
      if (destCell === CELL.CRIMSON || destCell === CELL.BREACH) continue;
      const tk = cellKey(seg.to.r, seg.to.c);
      const willClaimPairId = anchorTargets.get(tk) || null;
      steps.push({
        from: seg.from,
        to: seg.to,
        key: tk,
        dir: directionBetween(seg.from, seg.to),
        order: steps.length + 1,
        breachKey: bk,
        willClaimPairId,
      });
      if (willClaimPairId) break;
    }
    const lastStep = fullPath[fullPath.length - 1];
    const targetPairId = anchorTargets.get(cellKey(lastStep.to.r, lastStep.to.c)) || null;
    return { steps, targetPairId, distance: fullPath.length };
  };

  const stunnedProjectedStepsRaw = [];
  const breachTelegraphs = breachCells.map((b) => {
    const bk = cellKey(b.r, b.c);
    const stunnedTurns = Math.max(0, Math.floor(Number(stunnedBreaches?.[bk]) || 0));
    if (stunnedTurns > 0) {
      if (!state._projectingThaw) {
        const projected = computeStepsForBreach(b, bk);
        projected.steps.forEach((st) => stunnedProjectedStepsRaw.push(st));
      }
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

    const computed = computeStepsForBreach(b, bk);
    if (!computed.distance) {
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

    return {
      breachKey: bk,
      r: b.r,
      c: b.c,
      steps: computed.steps,
      targetPairId: computed.targetPairId,
      distance: computed.distance,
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
        projectedThawSteps: [],
        breachTelegraphs: [],
        targetKeys: [],
        dangerLandmarkKeys: [],
        threatenedPairId: null,
        threatenedPairIds: [],
        threatenedPairGlyphs: [],
        nextClaimTiles: [],
        totalBreachCount: 0,
        blockedBreachCount: 0,
        activeBreachCount: 0,
        tilesPerLock: 0,
      };
    }
    const fullPath = bfsShortestPath(size, orphanCrimson, targetSet, wallSet);
    if (!fullPath || fullPath.length === 0) {
      return {
        frozen: false,
        contained: true,
        steps: [],
        allSteps: [],
        projectedThawSteps: [],
        breachTelegraphs: [],
        targetKeys: [],
        dangerLandmarkKeys: [],
        threatenedPairId: null,
        threatenedPairIds: [],
        threatenedPairGlyphs: [],
        nextClaimTiles: [],
        totalBreachCount: 0,
        blockedBreachCount: 0,
        activeBreachCount: 0,
        tilesPerLock: 0,
      };
    }
    const steps = [];
    for (const seg of fullPath.slice(0, surgeSteps)) {
      if (cells[seg.to.r][seg.to.c] === CELL.CRIMSON || cells[seg.to.r][seg.to.c] === CELL.BREACH) continue;
      const tk = cellKey(seg.to.r, seg.to.c);
      const willClaimPairId = anchorTargets.get(tk) || null;
      steps.push({
        from: seg.from,
        to: seg.to,
        key: tk,
        dir: directionBetween(seg.from, seg.to),
        order: steps.length + 1,
        breachKey: null,
        willClaimPairId,
      });
      if (willClaimPairId) break;
    }
    const lastStep = fullPath[fullPath.length - 1];
    const claimed = collectClaimedPairSummary(steps);
    const stepKeys = steps.map((s) => s.key);
    return {
      frozen: false,
      contained: false,
      steps,
      allSteps: steps,
      projectedThawSteps: [],
      breachTelegraphs: [],
      targetKeys: stepKeys,
      dangerLandmarkKeys,
      threatenedPairId: anchorTargets.get(cellKey(lastStep.to.r, lastStep.to.c)) || null,
      threatenedPairIds: claimed.ids,
      threatenedPairGlyphs: claimed.glyphs,
      nextClaimTiles: stepKeys,
      step1ClaimsLandmark: Boolean(steps[0]?.willClaimPairId),
      distanceToAnchor: fullPath.length,
      totalBreachCount: 1,
      blockedBreachCount: 0,
      activeBreachCount: 1,
      tilesPerLock: surgeSteps,
    };
  }

  const buildStunnedProjectedThawSteps = (activeKeySet) => {
    if (stunnedProjectedStepsRaw.length === 0) return [];
    const mapByKey = new Map();
    for (const st of stunnedProjectedStepsRaw) {
      if (activeKeySet && activeKeySet.has(st.key)) continue;
      const existing = mapByKey.get(st.key);
      if (!existing || st.order < existing.order) {
        mapByKey.set(st.key, st);
      }
    }
    return Array.from(mapByKey.values())
      .sort((a, b) => (a.order - b.order) || a.key.localeCompare(b.key))
      .map(formatProjectedStep);
  };

  const activeTelegraphs = breachTelegraphs
    .filter((bt) => !bt.stunned && !bt.contained && bt.steps.length > 0)
    .sort((a, b) => (a.distance - b.distance) || a.breachKey.localeCompare(b.breachKey));
  const blockedBreachCount = breachTelegraphs.filter((bt) => bt.contained).length;

  const anyStunned = breachTelegraphs.some((bt) => bt.stunned);
  if (activeTelegraphs.length === 0) {
    return {
      frozen: false,
      contained: !anyStunned,
      steps: [],
      allSteps: [],
      projectedThawSteps: buildStunnedProjectedThawSteps(null),
      breachTelegraphs,
      targetKeys: [],
      dangerLandmarkKeys,
      threatenedPairId: null,
      threatenedPairIds: [],
      threatenedPairGlyphs: [],
      nextClaimTiles: [],
      step1ClaimsLandmark: false,
      totalBreachCount,
      blockedBreachCount,
      activeBreachCount: 0,
      tilesPerLock: 0,
    };
  }

  // Dedupe allSteps by target cellKey across ALL active unfrozen breaches, preserving lowest step order (1 beats 2)
  const stepByKey = new Map();
  for (const bt of activeTelegraphs) {
    bt.endsOnLandmarkClaim = Boolean(bt.steps.some((st) => Boolean(st.willClaimPairId)));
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
  const claimed = collectClaimedPairSummary(allSteps);
  const projectedThawSteps = buildStunnedProjectedThawSteps(stepByKey);
  const activeBreachCount = activeTelegraphs.length;
  const tilesPerLock = activeBreachCount * surgeSteps;
  const nextClaimTiles = allSteps.map((s) => s.key);
  const step1ClaimsLandmark = activeTelegraphs.some((bt) => Boolean(bt.steps[0]?.willClaimPairId));

  const primary = activeTelegraphs[0];
  return {
    frozen: false,
    contained: false,
    steps: primary.steps,
    allSteps,
    projectedThawSteps,
    breachTelegraphs,
    targetKeys: nextClaimTiles,
    nextClaimTiles,
    step1ClaimsLandmark,
    dangerLandmarkKeys,
    threatenedPairId: claimed.ids[0] || primary.targetPairId,
    threatenedPairIds: claimed.ids,
    threatenedPairGlyphs: claimed.glyphs,
    distanceToAnchor: primary.distance,
    totalBreachCount,
    blockedBreachCount,
    activeBreachCount,
    tilesPerLock,
  };
}

function isOverextendedPath(size, path) {
  return Boolean(size >= 6 && Array.isArray(path) && path.length >= OVEREXTENDED_PATH_LEN);
}

/**
 * Live drag/tap threat-reroute preview: when `state.status === 'playing'` and
 * `state.draft.path.length >= 2`, simulates locking `state.draft.pairId` along
 * `state.draft.path` and runs `computeRivalTelegraph` on that hypothetical board.
 *
 * On `size >= 6` boards, dragging a path of length >= `OVEREXTENDED_PATH_LEN` (9) while
 * an uncontained active breach can still surge previews `+1` bonus surge tile LIVE
 * (`overextendedDraft: true`) so the extra tactical risk is 100% transparent before release!
 *
 * Returns `{ active, pivoted, overextendedDraft, overextendedBonusSteps, threatensPairId, threatGlyph, threatenedPairIds, threatenedPairGlyphs, projectedThawSteps, nextClaimTiles, step1ClaimsLandmark, totalBreachCount, blockedBreachCount, activeBreachCount, tilesPerLock, ...telegraph }`.
 */
export function computeDraftPreviewTelegraph(state) {
  const baseTelegraph = state?.telegraph || (state ? computeRivalTelegraph(state) : {
    frozen: false,
    contained: false,
    steps: [],
    allSteps: [],
    projectedThawSteps: [],
    breachTelegraphs: [],
    targetKeys: [],
    nextClaimTiles: [],
    step1ClaimsLandmark: false,
    dangerLandmarkKeys: [],
    threatenedPairId: null,
    threatenedPairIds: [],
    threatenedPairGlyphs: [],
    totalBreachCount: 0,
    blockedBreachCount: 0,
    activeBreachCount: 0,
    tilesPerLock: 0,
  });

  if (
    !state
    || state.status !== 'playing'
    || !state.draft
    || !Array.isArray(state.draft.path)
    || state.draft.path.length < 2
  ) {
    return {
      ...baseTelegraph,
      projectedThawSteps: baseTelegraph.projectedThawSteps || [],
      active: false,
      pivoted: false,
      overextendedDraft: false,
      overextendedBonusSteps: 0,
      threatensPairId: null,
      threatGlyph: null,
      threatenedPairIds: baseTelegraph.threatenedPairIds || [],
      threatenedPairGlyphs: baseTelegraph.threatenedPairGlyphs || [],
      willClaimPairId: null,
      willClaimGlyph: null,
    };
  }

  const { pairId, path } = state.draft;
  const pair = (state.pairs || []).find((p) => p.pairId === pairId) || null;

  const simLockedPaths = { ...(state.lockedPaths || {}) };
  if (pair) {
    simLockedPaths[pair.pairId] = path;
  } else {
    simLockedPaths.__draft_preview__ = path;
  }

  const baseSimTelegraph = computeRivalTelegraph({
    ...state,
    lockedPaths: simLockedPaths,
  });

  const canOverextendSurge = Boolean(
    isOverextendedPath(state.size, path)
    && !baseSimTelegraph.frozen
    && !baseSimTelegraph.contained
    && (baseSimTelegraph.activeBreachCount || 0) > 0,
  );
  const overextendedBonusSteps = canOverextendSurge ? 1 : 0;
  const simTelegraph = canOverextendSurge
    ? computeRivalTelegraph({
        ...state,
        lockedPaths: simLockedPaths,
        surgeSteps: (state.surgeSteps || 2) + 1,
      })
    : baseSimTelegraph;

  const stepSignature = (tg) => (tg?.allSteps || tg?.steps || [])
    .map((s) => `${s.key}:${s.order || 1}:${s.dir || ''}`)
    .join('|');

  const pivoted = !simTelegraph.frozen && (
    canOverextendSurge
    || stepSignature(baseTelegraph) !== stepSignature(simTelegraph)
    || Boolean(baseTelegraph.contained) !== Boolean(simTelegraph.contained)
    || (baseTelegraph.threatenedPairId || null) !== (simTelegraph.threatenedPairId || null)
    || (baseTelegraph.threatenedPairIds || []).join(',') !== (simTelegraph.threatenedPairIds || []).join(',')
  );

  const threatenedPairIds = Array.isArray(simTelegraph.threatenedPairIds) ? simTelegraph.threatenedPairIds : [];
  const threatenedPairGlyphs = Array.isArray(simTelegraph.threatenedPairGlyphs) ? simTelegraph.threatenedPairGlyphs : [];
  const willClaimPairId = threatenedPairIds[0] || null;
  const threatensPairId = willClaimPairId || simTelegraph.threatenedPairId || null;
  const threatenedPair = threatensPairId
    ? (state.pairs || []).find((p) => p.pairId === threatensPairId) || null
    : null;
  const willClaimPair = willClaimPairId
    ? (state.pairs || []).find((p) => p.pairId === willClaimPairId) || null
    : null;

  return {
    ...simTelegraph,
    active: true,
    pivoted,
    overextendedDraft: canOverextendSurge,
    overextendedBonusSteps,
    threatensPairId,
    threatGlyph: threatenedPair?.glyph || null,
    threatenedPairIds,
    threatenedPairGlyphs,
    willClaimPairId,
    willClaimGlyph: willClaimPair?.glyph || null,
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

/**
 * Evaluate Turn-1 zero-tool Pure Cartography safety for a candidate breach cell:
 *  - `closePairs`: distinct pairs with BFS distance <= 2 from `cell`
 *  - `zeroToolTurn1Safe`: true when Turn 1 can survive without spending any Clue Tool
 *    (either 0 pairs within dist <= 2, or locking a single threatened pair's carved route
 *    keeps every remaining pair outside Turn-1 surge reach `>= 3`!).
 */
function evaluateBreachTurn1Fairness(size, cell, pairs, wallSet) {
  const closePairs = [];
  let minPairDist = Infinity;

  for (const p of pairs) {
    const pairTargets = new Set([cellKey(p.a.r, p.a.c), cellKey(p.b.r, p.b.c)]);
    const path = bfsShortestPath(size, [cell], pairTargets, wallSet);
    const dist = path ? path.length : Infinity;
    if (dist < minPairDist) minPairDist = dist;
    if (dist <= 2) closePairs.push(p);
  }

  if (closePairs.length === 0) {
    return { closePairCount: 0, minPairDist, zeroToolTurn1Safe: true };
  }

  // Check whether locking one of the close pairs on Turn 1 protects all remaining pairs (dist >= 3)
  let zeroToolTurn1Safe = false;
  for (const protectPair of closePairs) {
    const otherAnchors = new Set();
    for (const op of pairs) {
      if (op.pairId === protectPair.pairId) continue;
      otherAnchors.add(cellKey(op.a.r, op.a.c));
      otherAnchors.add(cellKey(op.b.r, op.b.c));
    }
    if (otherAnchors.size === 0) {
      zeroToolTurn1Safe = true;
      break;
    }
    const wallsWithPair = new Set(wallSet);
    protectPair.solutionRoute.forEach((pt) => wallsWithPair.add(cellKey(pt.r, pt.c)));
    const nextPath = bfsShortestPath(size, [cell], otherAnchors, wallsWithPair);
    if (!nextPath || nextPath.length >= 3) {
      zeroToolTurn1Safe = true;
      break;
    }
  }

  return { closePairCount: closePairs.length, minPairDist, zeroToolTurn1Safe };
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

function getBoardQuadrant(size, pt) {
  const half = Math.floor(size / 2);
  return (pt.r < half ? 0 : 2) + (pt.c < half ? 0 : 1);
}

/**
 * Spatial separation rule for dual-breach boards:
 *  - `7x7`: Manhattan distance >= 4 AND distinct quadrants
 *  - `6x6`: Manhattan distance >= 3 AND distinct halves (top/bottom or left/right)
 *  - `5x5`: Manhattan distance >= 2
 */
function breachesWellSeparated(size, b1, b2) {
  const dist = Math.abs(b1.r - b2.r) + Math.abs(b1.c - b2.c);
  if (size >= 7) {
    return dist >= 4 && getBoardQuadrant(size, b1) !== getBoardQuadrant(size, b2);
  }
  if (size === 6) {
    const half = 3;
    const distinctHalf = (Math.floor(b1.r / half) !== Math.floor(b2.r / half))
      || (Math.floor(b1.c / half) !== Math.floor(b2.c / half));
    return dist >= 3 && distinctHalf;
  }
  return dist >= 2;
}

/**
 * Check whether locking ANY single pair on Lock #1 (via either its carved `solutionRoute`
 * OR its shortest non-crossing BFS path between endpoints) can simultaneously wall off
 * ALL active breaches (`RIVAL CONTAINED` on Move 1!).
 */
export function anySinglePairContainsAllBreaches(size, breaches, pairs, wallSet) {
  if (!Array.isArray(breaches) || breaches.length === 0 || !Array.isArray(pairs) || pairs.length < 2) {
    return false;
  }
  const breachKeySet = new Set(breaches.map((b) => cellKey(b.r, b.c)));

  for (const p of pairs) {
    const otherAnchors = new Set();
    for (const op of pairs) {
      if (op.pairId === p.pairId) continue;
      otherAnchors.add(cellKey(op.a.r, op.a.c));
      otherAnchors.add(cellKey(op.b.r, op.b.c));
    }
    if (otherAnchors.size === 0) continue;

    // 1. Check carved solutionRoute AND 2. shortest non-crossing BFS path between p.a & p.b
    const candidatePaths = [];
    if (Array.isArray(p.solutionRoute) && p.solutionRoute.length >= 2) {
      candidatePaths.push(p.solutionRoute);
    }

    const pairBlocked = new Set(wallSet);
    for (const bk of breachKeySet) pairBlocked.add(bk);
    for (const ak of otherAnchors) pairBlocked.add(ak);
    const shortestSteps = bfsShortestPath(size, [p.a], new Set([cellKey(p.b.r, p.b.c)]), pairBlocked);
    if (shortestSteps && shortestSteps.length > 0) {
      candidatePaths.push([
        { r: p.a.r, c: p.a.c },
        ...shortestSteps.map((s) => ({ r: s.to.r, c: s.to.c })),
      ]);
    }

    for (const path of candidatePaths) {
      const wallsAfterLock1 = new Set(wallSet);
      for (const pt of path) wallsAfterLock1.add(cellKey(pt.r, pt.c));
      const allContained = breaches.every((b) => {
        const reach = bfsShortestPath(size, [b], otherAnchors, wallsAfterLock1);
        return !reach || reach.length === 0;
      });
      if (allContained) return true;
    }
  }

  return false;
}

function normalizeStoryEdge(storyEdge) {
  const rawKey = String(storyEdge || '').trim().toLowerCase();
  const key = rawKey === 'breach_cut'
    ? 'barricade_breach'
    : (rawKey === 'breach_delayed' ? 'observant' : rawKey);
  return STORY_EDGE_LABELS[key] ? key : null;
}

/**
 * Build a fresh, guaranteed-solvable Under-Map grid puzzle state.
 * Accepts optional:
 *  - `pinnedPairs`: freezes exact canonical story pairs across RETRY
 *  - `storyEdge`: `'methodical' | 'bold' | 'observant' | null` (Choice 1 district edge)
 *  - `storyPrep`: `'bridge' | 'clear' | 'freeze' | 'purge' | null` (Choice 2 tactical prep)
 *  - `deductionBonusTool`: `'bridge' | 'clear' | 'freeze' | 'purge' | null` (Deduce the Lead reward)
 */
/**
 * Signature handcrafted Tier 1 5x5 full-island multi-tiered Monument Valley puzzle for Case 001A (`seedSalt === 0`):
 *  - ZERO breaches, ZERO Signal Relays, ZERO tools: pure, tactile Flow-Free pipe satisfaction across v7 terraces.
 *  - 2 carved stone piers built directly into the central retaining wall pier (1,1) and West bell-tower pier (2,0).
 *  - Pair 0 (Gold Lanterns, 7 tiles): North bastion (0,0) -> cascades down sheer wall -> front-left court (3,1).
 *  - Pair 1 (Aqua Crystals, 5 tiles): East bastion terrace (1,4) -> cascades down right wall -> front-south terrace (4,3).
 *  - Pair 2 (Crimson Wax Shrines, 9 tiles): Upper-right terrace (0,3) -> sweeps around front court -> West bastion (3,0).
 *  - 23/25 tiles engaged (92% fill), 100% planar disjoint solvable with rewarding multi-tier spatial routing.
 */
const CASE_001A_SIGNATURE_5X5 = {
  routes: [
    // Pair 0 (Gold Lanterns): North upper bastion (0,0) -> cascades down sheer wall -> front-left sunken court (3,1)
    [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 1, c: 2 }, { r: 2, c: 2 }, { r: 2, c: 1 }, { r: 3, c: 1 }],
    // Pair 1 (Aqua Crystals): East bastion terrace (1,4) -> cascades down right wall -> front-south terrace (4,3)
    [{ r: 1, c: 4 }, { r: 2, c: 4 }, { r: 3, c: 4 }, { r: 4, c: 4 }, { r: 4, c: 3 }],
    // Pair 2 (Crimson Wax Shrines): Upper-right terrace (0,3) -> sweeps cleanly around front court -> West bastion (3,0)
    [{ r: 0, c: 3 }, { r: 1, c: 3 }, { r: 2, c: 3 }, { r: 3, c: 3 }, { r: 3, c: 2 }, { r: 4, c: 2 }, { r: 4, c: 1 }, { r: 4, c: 0 }, { r: 3, c: 0 }],
  ],
  breach: null,
  relayOrder: [],
  // Built directly into the central retaining wall pier (1,1) & West bell-tower bridge pier (2,0) of v7!
  barricades: [{ r: 1, c: 1 }, { r: 2, c: 0 }],
};

export function buildUnderMapPuzzle({
  map,
  chapter = 1,
  chapterId = '',
  caseNumber = '001A',
  subchapter = null,
  mode = 'story', // 'story' | 'daily' | 'practice'
  asPuzzle = false,
  difficulty = 'standard', // 'standard' | 'hard'
  seedSalt = 0,
  dailyBonus = 0,
  pinnedPairs = null,
  storyEdge = null,
  storyPrep = null,
  deductionBonusTool = null,
  pinnedLabels = null,
  realizedLabels = null,
  allCluesFound = false,
  dossierLockedReady = true,
} = {}) {
  const m = normalizeUnderMap(map);
  const unmappedCount = m.relations.filter((rel) => {
    const k = relationKey(rel.a, rel.b);
    const conn = m.connections.find((c) => relationKey(c.a, c.b) === k);
    return !conn || conn.foilClaimed || conn.unresolvedReading;
  }).length;

  const tierInfo = resolveUnderMapTier({
    chapterId,
    caseNumber,
    chapter,
    subchapter,
    mode,
    asPuzzle,
    difficulty,
  });
  const progressionTier = tierInfo.tier;

  const normalizedStoryEdge = normalizeStoryEdge(storyEdge);
  const storyEdgeLabel = normalizedStoryEdge ? STORY_EDGE_LABELS[normalizedStoryEdge] : null;
  const normalizedStoryPrep = normalizeStoryPrep(storyPrep);
  const storyPrepLabel = normalizedStoryPrep ? STORY_PREP_LABELS[normalizedStoryPrep] : null;
  const normalizedDeductionTool = normalizeToolId(deductionBonusTool);

  const toolDetails = computeCaseToolDetails(m, {
    dailyBonus,
    mode,
    caseNumber: mode === 'story' ? caseNumber : null,
    applyFloor: true,
    storyEdge: normalizedStoryEdge,
    storyPrep: normalizedStoryPrep,
    deductionBonusTool: normalizedDeductionTool,
    pinnedLabels,
    allCluesFound,
    dossierLockedReady,
  });
  const effectiveDeductionTool = toolDetails.deductionBonusGrantedTool || normalizedDeductionTool;
  const deductionBonusLabel = effectiveDeductionTool
    ? `DEDUCTION · +1 ${TOOL_META[effectiveDeductionTool].label}`
    : null;
  const bonusRelays = progressionTier >= 4 && mode === 'story' ? (toolDetails.bonusRelays || 0) : 0;
  const bonusRelayFromClues = bonusRelays > 0;
  const fullDossierBonusTool = null;
  const fullDossierBonusLabel = progressionTier >= 4 && mode === 'story' ? (toolDetails.fullDossierBonusLabel || null) : null;

  const spec = getBoardSpec({
    chapter,
    chapterId,
    caseNumber,
    subchapter,
    mode,
    asPuzzle,
    availableRelations: unmappedCount,
    difficulty,
  });
  const seed = spec.difficulty === 'hard'
    ? `${mode}_${caseNumber || '001A'}_ch${chapter}_s${seedSalt}_hard`
    : `${mode}_${caseNumber || '001A'}_ch${chapter}_s${seedSalt}`;
  const rng = createRng(seed);

  // Rotating Daily Drift modifier (deterministic per dateKey)
  const dailyMod = mode === 'daily' ? getDailyDriftModifier(caseNumber || seed) : null;
  const dailyModifier = dailyMod ? dailyMod.id : null;
  const dailyModifierLabel = dailyMod ? dailyMod.label : null;

  // Strictly honor the 4-tier progressive learning curve:
  //  - Tier 1: 0 breaches, 0 relays, 2 stone walls
  //  - Tier 2: 1 slow breach (1/lock), 0 relays, 2 stone walls
  //  - Tier 3: 1 breach (2/lock, safe dist >= 2), 0 relays, 2 stone walls
  //  - Tier 4: 2 separated breaches (2/lock), relays enabled, 3+ stone walls
  const effectiveBreachCount = progressionTier === 1
    ? 0
    : progressionTier <= 3
      ? 1
      : Math.max(spec.breachCount, dailyMod?.minBreaches || 0);
  const effectiveBarricadeCount = progressionTier <= 3
    ? spec.barricadeCount
    : Math.max(
        0,
        spec.barricadeCount
          + (dailyMod?.extraBarricades || 0)
          - (normalizedStoryEdge === 'barricade_breach' ? 2 : 0),
      );
  const effectiveRelayCount = progressionTier < 4
    ? 0
    : Math.min(
        3,
        Math.max(
          spec.relayCount
            + (normalizedStoryEdge === 'methodical' || normalizedStoryEdge === 'scouted' ? 1 : 0)
            + bonusRelays,
          dailyMod?.minRelays || 0,
        ),
      );

  const selectedPairs = (Array.isArray(pinnedPairs) && pinnedPairs.length > 0)
    ? pinnedPairs.map((p, idx) => {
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
          revelation: dedupeAdjacentRootWords(p.revelation || ''),
          scope: p.scope || 'chapter',
          color: p.color || palette.color,
          glow: p.glow || palette.glow,
          bg: p.bg || palette.bg,
          glyph: p.glyph || palette.glyph,
          pairIcon: p.pairIcon || palette.icon,
          aIcon: p.aIcon || KIND_ICON[p.aKind] || palette.icon,
          bIcon: p.bIcon || KIND_ICON[p.bKind] || palette.icon,
        };
      })
    : selectBoardPairs(m, {
        targetPairs: spec.targetPairs,
        mode,
        seed,
        caseNumber,
        difficulty: spec.difficulty,
        seedSalt,
        size: spec.size,
        pinnedLabels,
        realizedLabels,
      });

  const useSignature001A = (
    progressionTier === 1
    && spec.size === 5
    && seedSalt === 0
    && selectedPairs.length === 3
    && effectiveBreachCount === 0
  );

  const preferCrossing = progressionTier >= 3 && (spec.size >= 6 || dailyModifier === 'crossing_night');
  const crossingWeight = dailyModifier === 'crossing_night' ? 2 : 1;
  const isInteriorCell = (pt) => (
    pt.r >= 1 && pt.r <= spec.size - 2 && pt.c >= 1 && pt.c <= spec.size - 2
  );
  const isCornerCell = (pt) => (
    (pt.r === 0 || pt.r === spec.size - 1) && (pt.c === 0 || pt.c === spec.size - 1)
  );
  const isDelayedEdge = progressionTier >= 2 && (
    normalizedStoryEdge === 'observant'
    || normalizedStoryEdge === 'stalled'
    || String(storyPrep || '').trim().toLowerCase() === 'breach_delayed'
  );

  const assembleBoardLayout = (attemptRng) => {
    const routes = useSignature001A
      ? CASE_001A_SIGNATURE_5X5.routes.map((rt) => rt.map((pt) => ({ r: pt.r, c: pt.c })))
      : carveDisjointRoutes(
          spec.size,
          selectedPairs.length,
          attemptRng,
          Math.max(3, effectiveBreachCount + effectiveBarricadeCount),
          Math.max(1, effectiveBreachCount),
          { preferCrossing, crossingWeight },
        );
    const crossingMetrics = evaluateBridgeCrossingMetrics(routes);
    const hasCrossingOpportunity = Boolean(crossingMetrics.hasOpportunity);

    // On 7x7 Hard boards, avoid assigning a tight crossing U-hop (manhattan <= 3) to Pair 1 (Aqua Crystals)
    // or Pair 2 (Crimson Wax Obelisks) by preferring Pair 3/4 for the short U-hop when a wider route exists!
    if (!useSignature001A && spec.size >= 7 && routes.length >= 4) {
      const r1 = routes[1];
      const r1Dist = Math.abs(r1[0].r - r1[r1.length - 1].r) + Math.abs(r1[0].c - r1[r1.length - 1].c);
      if (r1Dist <= 3) {
        let bestSwapIdx = -1;
        let bestSwapScore = -Infinity;
        for (const k of [3, 4, 2]) {
          if (k >= routes.length) continue;
          const rk = routes[k];
          const a = rk[0];
          const b = rk[rk.length - 1];
          const dr = Math.abs(a.r - b.r);
          const dc = Math.abs(a.c - b.c);
          const md = dr + dc;
          if (md <= 3) continue;
          const distinctFlank = (a.r <= 2 && (b.c <= 1 || b.r >= 3)) || (b.r <= 2 && (a.c <= 1 || a.r >= 3));
          const spanOk = dr >= 3 || dc >= 3;
          const slotPref = k >= 3 ? 400 : 0;
          const sc = slotPref + (distinctFlank ? 200 : 0) + (spanOk ? 100 : 0) + md * 10;
          if (sc > bestSwapScore) {
            bestSwapScore = sc;
            bestSwapIdx = k;
          }
        }
        if (bestSwapIdx !== -1) {
          const tmp = routes[1];
          routes[1] = routes[bestSwapIdx];
          routes[bestSwapIdx] = tmp;
        }
      }

      // Also ensure Pair 0 (Gold Lanterns) receives an unobstructed foreground corridor (0 other-pair
      // anchors at (r+1,c) or (r,c+1) of its interior steps) when a clean swap with Pair 3/4 exists!
      const allAnchors = new Set();
      for (const rt of routes) {
        allAnchors.add(cellKey(rt[0].r, rt[0].c));
        allAnchors.add(cellKey(rt[rt.length - 1].r, rt[rt.length - 1].c));
      }
      const countFgOccluders = (rt) => {
        const own = new Set([cellKey(rt[0].r, rt[0].c), cellKey(rt[rt.length - 1].r, rt[rt.length - 1].c)]);
        const occ = new Set();
        for (let i = 1; i < rt.length - 1; i += 1) {
          const s = rt[i];
          const k1 = s.r + 1 < spec.size ? cellKey(s.r + 1, s.c) : null;
          const k2 = s.c + 1 < spec.size ? cellKey(s.r, s.c + 1) : null;
          if (k1 && allAnchors.has(k1) && !own.has(k1)) occ.add(k1);
          if (k2 && allAnchors.has(k2) && !own.has(k2)) occ.add(k2);
        }
        return occ.size;
      };
      const r0Occ = countFgOccluders(routes[0]);
      if (r0Occ > 0) {
        const r0Dist = Math.abs(routes[0][0].r - routes[0][routes[0].length - 1].r)
          + Math.abs(routes[0][0].c - routes[0][routes[0].length - 1].c);
        const swapSlots = r0Dist >= 4 ? [4, 3, 2] : [4, 3];
        let bestZeroIdx = -1;
        let bestZeroScore = -Infinity;
        for (const k of swapSlots) {
          if (k >= routes.length) continue;
          const rk = routes[k];
          const occ = countFgOccluders(rk);
          const md = Math.abs(rk[0].r - rk[rk.length - 1].r) + Math.abs(rk[0].c - rk[rk.length - 1].c);
          if (occ < r0Occ && md >= 3) {
            const sc = (occ === 0 ? 260 : 80) + (k >= 3 ? 40 : 0) + md * 10 - rk.length * 3;
            if (sc > bestZeroScore) {
              bestZeroScore = sc;
              bestZeroIdx = k;
            }
          }
        }
        if (bestZeroIdx !== -1) {
          const tmp = routes[0];
          routes[0] = routes[bestZeroIdx];
          routes[bestZeroIdx] = tmp;
        }
      }
    }

    // Strictly assign alphabetical glyphs (A, B, C, D, E) in final board order
    const pairs = selectedPairs.map((pair, idx) => {
      const route = routes[idx];
      const palette = PAIR_PALETTE[idx % PAIR_PALETTE.length];
      return {
        ...pair,
        glyph: palette.glyph,
        color: pair.color || palette.color,
        glow: pair.glow || palette.glow,
        bg: pair.bg || palette.bg,
        pairIcon: pair.pairIcon || palette.icon,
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

    const cells = Array.from({ length: spec.size }, () => (
      Array.from({ length: spec.size }, () => CELL.OPEN)
    ));

    const freeCells = [];
    for (let r = 0; r < spec.size; r += 1) {
      for (let c = 0; c < spec.size; c += 1) {
        const k = cellKey(r, c);
        if (!solutionSet.has(k)) {
          freeCells.push({ r, c });
        }
      }
    }

    const breaches = [];
    const relays = [];
    const usedSpecial = new Set();
    const breachKeySet = new Set();
    const barricadeWalls = new Set();

    if (useSignature001A) {
      if (CASE_001A_SIGNATURE_5X5.breach && effectiveBreachCount > 0) {
        const sb = CASE_001A_SIGNATURE_5X5.breach;
        cells[sb.r][sb.c] = CELL.BREACH;
        breaches.push({ r: sb.r, c: sb.c });
        const bk = cellKey(sb.r, sb.c);
        usedSpecial.add(bk);
        breachKeySet.add(bk);
      }

      let placedRelays = 0;
      for (const rp of CASE_001A_SIGNATURE_5X5.relayOrder) {
        if (placedRelays >= effectiveRelayCount) break;
        const rk = cellKey(rp.r, rp.c);
        if (usedSpecial.has(rk)) continue;
        cells[rp.r][rp.c] = CELL.RELAY;
        relays.push({ r: rp.r, c: rp.c });
        usedSpecial.add(rk);
        placedRelays += 1;
      }

      let placedBars = 0;
      for (const bp of CASE_001A_SIGNATURE_5X5.barricades) {
        if (placedBars >= effectiveBarricadeCount) break;
        const bpk = cellKey(bp.r, bp.c);
        if (usedSpecial.has(bpk)) continue;
        cells[bp.r][bp.c] = CELL.BLOCKED;
        usedSpecial.add(bpk);
        barricadeWalls.add(bpk);
        placedBars += 1;
      }

      return {
        pairs,
        anchorSet,
        cells,
        breaches,
        relays,
        barricadeWalls,
        hasCrossingOpportunity,
        crossingMaxSavings: crossingMetrics.maxSavings || 0,
        wellSeparated: true,
        turn1AllContained: false,
      };
    }

    // Place Crimson Breaches strictly preferring:
    //  1) Interior multi-exit cells (1..size-2, NEVER a 2-exit corner when interior exists)
    //  2) NEVER within BFS distance <= 2 of TWO distinct pairs simultaneously (0-tool Pure Cartography safe!)
    //  3) When `storyEdge === 'observant' | 'stalled'`, strictly prefer breaches at distance >= 2 from every landmark!
    //  4) On 6x6 (dist >= 3, distinct halves) & 7x7 (dist >= 4, distinct quadrants), enforce spatial separation
    //     and reject breach combos that allow any single pair to wall off all breaches on Lock #1!
    const emptyWalls = new Set();
    const breachCandidates = shuffled(freeCells, attemptRng)
      .map((cell) => {
        const fairness = evaluateBreachTurn1Fairness(spec.size, cell, pairs, emptyWalls);
        const interior = isInteriorCell(cell);
        const corner = isCornerCell(cell);
        const singlePairIso = countSinglePairIsolations(spec.size, [cell], pairs, emptyWalls);
        const posScore = interior ? 280 : (corner ? -280 : 40);
        const fairnessScore = fairness.closePairCount <= 1
          ? (fairness.closePairCount === 1 && fairness.zeroToolTurn1Safe ? 340 : 300)
          : (fairness.zeroToolTurn1Safe ? 60 : -360);
        const isoScore = singlePairIso === 0 ? 140 : -70 * singlePairIso;
        const d = fairness.minPairDist;
        const observantBonus = isDelayedEdge
          ? (d >= 2 ? 600 : -600)
          : 0;
        const distScore = (fairness.closePairCount === 1 && d === 2)
          ? 36
          : d === 3
            ? 30
            : d >= 4
              ? 22
              : (fairness.closePairCount === 1 && d === 1)
                ? 18
                : 1;
        const totalScore = posScore + fairnessScore + isoScore + observantBonus + distScore + attemptRng() * 3;
        return { ...cell, ...fairness, interior, corner, singlePairIso, totalScore };
      })
      .sort((x, y) => y.totalScore - x.totalScore);

    // Pass 1: strict spatial separation (6x6 dist >= 3 distinct halves; 7x7 dist >= 4 distinct quadrants)
    // AND no Turn-1 single-pair all-breach containment once all breaches are placed!
    for (const cand of breachCandidates) {
      if (breaches.length >= effectiveBreachCount) break;
      if (breaches.some((b) => !breachesWellSeparated(spec.size, b, cand))) continue;
      if (
        spec.size >= 6
        && breaches.length + 1 === effectiveBreachCount
        && anySinglePairContainsAllBreaches(spec.size, [...breaches, cand], pairs, emptyWalls)
      ) {
        continue;
      }
      cells[cand.r][cand.c] = CELL.BREACH;
      breaches.push({ r: cand.r, c: cand.c });
      const k = cellKey(cand.r, cand.c);
      usedSpecial.add(k);
      breachKeySet.add(k);
    }
    // Pass 2: enforce strict distance floor (7x7 >= 4, 6x6 >= 3) if Pass 1 left us short
    if (breaches.length < effectiveBreachCount) {
      const minDist = spec.size >= 7 ? 4 : (spec.size === 6 ? 3 : 2);
      for (const cand of breachCandidates) {
        if (breaches.length >= effectiveBreachCount) break;
        const k = cellKey(cand.r, cand.c);
        if (usedSpecial.has(k)) continue;
        if (breaches.some((b) => Math.abs(b.r - cand.r) + Math.abs(b.c - cand.c) < minDist)) continue;
        cells[cand.r][cand.c] = CELL.BREACH;
        breaches.push({ r: cand.r, c: cand.c });
        usedSpecial.add(k);
        breachKeySet.add(k);
      }
    }
    // Pass 3: guarantee requested breach count even on degenerate free sets
    if (breaches.length < effectiveBreachCount) {
      for (const cand of breachCandidates) {
        if (breaches.length >= effectiveBreachCount) break;
        const k = cellKey(cand.r, cand.c);
        if (usedSpecial.has(k)) continue;
        cells[cand.r][cand.c] = CELL.BREACH;
        breaches.push({ r: cand.r, c: cand.c });
        usedSpecial.add(k);
        breachKeySet.add(k);
      }
    }

    // Place Signal Relays on interior route cells (non-anchor) BEFORE barricades so 6x6/7x7
    // chokepoint barricades can flank Signal Relays & corridors for rewarding CLEAR/BRIDGE plays!
    let relaysPlaced = 0;
    const relayCoords = [];
    const interiorCells = [];
    pairs.forEach((p) => {
      for (let i = 1; i < p.solutionRoute.length - 1; i += 1) {
        const pt = p.solutionRoute[i];
        if (!anchorSet.has(cellKey(pt.r, pt.c))) {
          interiorCells.push(pt);
        }
      }
    });
    const crossingRelayCandidates = (crossingMetrics.crossingCells || []).filter(
      (pt) => !anchorSet.has(cellKey(pt.r, pt.c)),
    );
    const relayCandidateOrder = [
      ...shuffled(crossingRelayCandidates, attemptRng),
      ...shuffled(interiorCells, attemptRng),
    ];
    for (const pt of relayCandidateOrder) {
      if (relaysPlaced >= effectiveRelayCount) break;
      const k = cellKey(pt.r, pt.c);
      if (usedSpecial.has(k)) continue;
      cells[pt.r][pt.c] = CELL.RELAY;
      usedSpecial.add(k);
      relayCoords.push(pt);
      relaysPlaced += 1;
    }

    // Place Barricades strictly on remaining unused cells while guaranteeing:
    //  1) EVERY placed Crimson Breach retains a live BFS path to at least one unlinked anchor (Turn 0)
    //  2) EVERY interior breach keeps >= 3 open orthogonal exits (anti-Move-1 trivial containment)
    //  3) Barricades do NOT introduce new single-pair Turn-1 breach isolation traps or full containment!
    const remainingFree = freeCells.filter((cell) => !usedSpecial.has(cellKey(cell.r, cell.c)));
    const barricadePool = shuffled(remainingFree, attemptRng)
      .map((cell) => {
        const adjRelay = relayCoords.some((rc) => Math.abs(rc.r - cell.r) + Math.abs(rc.c - cell.c) === 1);
        const onDirectPairBox = pairs.some((p) => {
          const direct = Math.abs(p.a.r - p.b.r) + Math.abs(p.a.c - p.b.c);
          if ((p.solutionRoute.length - 1) <= direct) return false;
          const minR = Math.min(p.a.r, p.b.r);
          const maxR = Math.max(p.a.r, p.b.r);
          const minC = Math.min(p.a.c, p.b.c);
          const maxC = Math.max(p.a.c, p.b.c);
          return cell.r >= minR && cell.r <= maxR && cell.c >= minC && cell.c <= maxC;
        });
        let adjCorridorCount = 0;
        for (const d of DIRS) {
          const nk = cellKey(cell.r + d.dr, cell.c + d.dc);
          if (solutionSet.has(nk)) adjCorridorCount += 1;
        }
        let localDensityPenalty = 0;
        if (spec.size >= 7) {
          let localStatic = 0;
          for (let dr = -1; dr <= 1; dr += 1) {
            for (let dc = -1; dc <= 1; dc += 1) {
              const nr = cell.r + dr;
              const nc = cell.c + dc;
              if (nr < 0 || nr >= spec.size || nc < 0 || nc >= spec.size) continue;
              const nk = cellKey(nr, nc);
              if (anchorSet.has(nk) || usedSpecial.has(nk)) localStatic += 1;
            }
          }
          localDensityPenalty = localStatic >= 3 ? localStatic * 40 : localStatic * 14;
        }
        const relayWeight = spec.size >= 7 ? 0 : (adjRelay ? 45 : 0);
        const chokeScore = (onDirectPairBox ? 55 : 0) + relayWeight + adjCorridorCount * 10 - localDensityPenalty + attemptRng() * 6;
        return { ...cell, chokeScore };
      })
      .sort((x, y) => y.chokeScore - x.chokeScore);

    let baselineIsoCount = countSinglePairIsolations(spec.size, breaches, pairs, barricadeWalls);
    const baselineAllContained = spec.size >= 6
      ? anySinglePairContainsAllBreaches(spec.size, breaches, pairs, barricadeWalls)
      : false;
    let barricadesPlaced = 0;
    for (const cell of barricadePool) {
      if (barricadesPlaced >= effectiveBarricadeCount) break;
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
      const introducesAllContain = (
        spec.size >= 6
        && everyBreachLive
        && exitsPreserved
        && !baselineAllContained
        && anySinglePairContainsAllBreaches(spec.size, breaches, pairs, barricadeWalls)
      );

      if (!everyBreachLive || !exitsPreserved || nextIsoCount > baselineIsoCount || introducesAllContain) {
        barricadeWalls.delete(k);
        continue;
      }

      baselineIsoCount = nextIsoCount;
      cells[cell.r][cell.c] = CELL.BLOCKED;
      usedSpecial.add(k);
      barricadesPlaced += 1;
    }

    let wellSeparated = true;
    for (let i = 0; i < breaches.length; i += 1) {
      for (let j = i + 1; j < breaches.length; j += 1) {
        if (!breachesWellSeparated(spec.size, breaches[i], breaches[j])) {
          wellSeparated = false;
        }
      }
    }
    const turn1AllContained = spec.size >= 6
      ? anySinglePairContainsAllBreaches(spec.size, breaches, pairs, barricadeWalls)
      : false;

    return {
      pairs,
      anchorSet,
      cells,
      breaches,
      relays: relayCoords.map((pt) => ({ r: pt.r, c: pt.c })),
      barricadeWalls,
      hasCrossingOpportunity,
      crossingMaxSavings: crossingMetrics.maxSavings || 0,
      wellSeparated,
      turn1AllContained,
    };
  };

  // Deterministic Wave 36 Anti-Clump Gallery Choreography evaluator for 7x7 Hard boards (`spec.size >= 7`):
  // Runs strictly AFTER hard gameplay guarantees (`wellSeparated`, `!turn1AllContained`, `crossingSatisfied`)
  // so gameplay fairness is never compromised while eliminating prop clusters, illuminating the back-center
  // alcove with an Aqua Crystal, and reserving clean Chebyshev-1 breathing room for the central aqueduct Bridge.
  const computeVisualBalanceScore = (layout, size) => {
    if (size < 7) return { score: 0, isGalleryBalanced: false };
    const last = size - 1;
    const mid = Math.floor(size / 2); // 3 on 7x7
    let score = 0;

    // 1. Strict Anti-Clump Density across ALL static props (anchors, barricades, relays, breaches)
    const propGrid = Array.from({ length: size }, () => Array(size).fill(false));
    const anchorCoords = [];
    for (const ak of layout.anchorSet) {
      const [ar, ac] = ak.split(',').map(Number);
      if (Number.isFinite(ar) && Number.isFinite(ac)) {
        propGrid[ar][ac] = true;
        anchorCoords.push({ r: ar, c: ac });
      }
    }
    const propCoords = [];
    for (const bk of layout.barricadeWalls) {
      const [br, bc] = bk.split(',').map(Number);
      if (Number.isFinite(br) && Number.isFinite(bc)) {
        propGrid[br][bc] = true;
        propCoords.push({ r: br, c: bc });
      }
    }
    for (const rc of (layout.relays || [])) {
      propGrid[rc.r][rc.c] = true;
      propCoords.push({ r: rc.r, c: rc.c });
    }
    for (const b of layout.breaches) {
      propGrid[b.r][b.c] = true;
    }

    // Penalize any 2x2 window holding >= 3 static props (-220) or all 4 (-500)
    let dense2x2Count = 0;
    for (let r = 0; r < size - 1; r += 1) {
      for (let c = 0; c < size - 1; c += 1) {
        const cnt = (propGrid[r][c] ? 1 : 0)
          + (propGrid[r][c + 1] ? 1 : 0)
          + (propGrid[r + 1][c] ? 1 : 0)
          + (propGrid[r + 1][c + 1] ? 1 : 0);
        if (cnt === 4) {
          score -= 500;
          dense2x2Count += 1;
        } else if (cnt === 3) {
          score -= 220;
          dense2x2Count += 1;
        }
      }
    }
    if (dense2x2Count === 0) score += 160;

    // Sliding 3x3 anti-clump cap across EVERY 3x3 window on the 7x7 board (anchors + barricades + relays + breaches)
    let maxPropsIn3x3 = 0;
    for (let r0 = 0; r0 <= size - 3; r0 += 1) {
      for (let c0 = 0; c0 <= size - 3; c0 += 1) {
        let cnt = 0;
        for (let dr = 0; dr < 3; dr += 1) {
          for (let dc = 0; dc < 3; dc += 1) {
            if (propGrid[r0 + dr][c0 + dc]) cnt += 1;
          }
        }
        if (cnt > maxPropsIn3x3) maxPropsIn3x3 = cnt;
        if (cnt >= 6) score -= 420;
        else if (cnt === 5) score -= 260;
      }
    }
    if (maxPropsIn3x3 <= 4) score += 180;

    // Penalize ANY two distinct anchors sitting orthogonally adjacent (manhattan === 1) strongly!
    let adjAnchorPairs = 0;
    for (let i = 0; i < anchorCoords.length; i += 1) {
      for (let j = i + 1; j < anchorCoords.length; j += 1) {
        const md = Math.abs(anchorCoords[i].r - anchorCoords[j].r)
          + Math.abs(anchorCoords[i].c - anchorCoords[j].c);
        if (md === 1) adjAnchorPairs += 1;
      }
    }
    score -= adjAnchorPairs * 260;
    if (adjAnchorPairs === 0) score += 140;

    // Penalize any 3x3 corner holding >= 4 anchors
    const cornerBoxes = [
      { r0: 0, r1: 2, c0: 0, c1: 2 },
      { r0: 0, r1: 2, c0: size - 3, c1: last },
      { r0: size - 3, r1: last, c0: 0, c1: 2 },
      { r0: size - 3, r1: last, c0: size - 3, c1: last },
    ];
    let crowded3x3Corners = 0;
    for (const box of cornerBoxes) {
      let aCnt = 0;
      for (const a of anchorCoords) {
        if (a.r >= box.r0 && a.r <= box.r1 && a.c >= box.c0 && a.c <= box.c1) {
          aCnt += 1;
        }
      }
      if (aCnt >= 4) {
        crowded3x3Corners += 1;
        score -= 140 * (aCnt - 3);
      }
    }

    // 2. Prevent same-edge clumped pairs, keep back vertical corner seam (0,0)/(0,1)/(1,0) unpinched,
    //    and separate Pair 1 (Aqua Crystals) cleanly across distinct flanks!
    let sameEdgeCloseCount = 0;
    let closePairCount = 0;
    for (const p of layout.pairs) {
      const shareOuterEdge = (
        (p.a.r === 0 && p.b.r === 0)
        || (p.a.r === last && p.b.r === last)
        || (p.a.c === 0 && p.b.c === 0)
        || (p.a.c === last && p.b.c === last)
      );
      const dist = Math.abs(p.a.r - p.b.r) + Math.abs(p.a.c - p.b.c);
      if (shareOuterEdge && dist <= 3) sameEdgeCloseCount += 1;
      if (dist <= 2) closePairCount += 1;
    }
    score += sameEdgeCloseCount === 0 ? 160 : -160 * sameEdgeCloseCount;
    score += closePairCount === 0 ? 45 : -65 * closePairCount;

    // Pull monuments off the back vertical corner wall seam: (0,0), (0,1), (1,0)
    let backCornerSeamAnchors = 0;
    for (const a of anchorCoords) {
      if ((a.r === 0 && a.c === 0) || (a.r === 0 && a.c === 1) || (a.r === 1 && a.c === 0)) {
        backCornerSeamAnchors += 1;
      }
    }
    score += backCornerSeamAnchors === 0 ? 180 : -320 * backCornerSeamAnchors;

    // Separate Pair 1 (Aqua Crystals) across distinct flanks (+240), heavily penalize dist <= 3 (-300)!
    let aquaDistinctFlanks = false;
    let aquaTooClose = false;
    const pair1 = layout.pairs[1];
    if (pair1) {
      const dr = Math.abs(pair1.a.r - pair1.b.r);
      const dc = Math.abs(pair1.a.c - pair1.b.c);
      const p1Dist = dr + dc;
      aquaTooClose = p1Dist <= 3;
      const wideAxis = dr >= 3 || dc >= 3;
      const upperAndFlank = (
        (pair1.a.r <= 2 && (pair1.b.c <= 1 || pair1.b.r >= 3))
        || (pair1.b.r <= 2 && (pair1.a.c <= 1 || pair1.a.r >= 3))
      );
      aquaDistinctFlanks = wideAxis && upperAndFlank && !aquaTooClose;
      if (aquaTooClose) score -= 300;
      else if (aquaDistinctFlanks) score += 240;
    }

    // 3. Balanced left/right, top/bottom, and quadrant spread of barricades + signal relays,
    //    plus even separation between all barricades (`minDist >= 2`, +120 bonus)!
    const barricadeCoords = [];
    for (const bk of layout.barricadeWalls) {
      const [br, bc] = bk.split(',').map(Number);
      if (Number.isFinite(br) && Number.isFinite(bc)) barricadeCoords.push({ r: br, c: bc });
    }
    let adjBarricadePairs = 0;
    for (let i = 0; i < barricadeCoords.length; i += 1) {
      for (let j = i + 1; j < barricadeCoords.length; j += 1) {
        const bd = Math.abs(barricadeCoords[i].r - barricadeCoords[j].r)
          + Math.abs(barricadeCoords[i].c - barricadeCoords[j].c);
        if (bd < 2) adjBarricadePairs += 1;
      }
    }
    const barricadesWellSpaced = adjBarricadePairs === 0;
    score += barricadesWellSpaced ? 120 : -120 * adjBarricadePairs;

    const quads = [0, 0, 0, 0];
    let leftCol = 0;
    let rightCol = 0;
    let topRow = 0;
    let bottomRow = 0;
    for (const pt of propCoords) {
      const qIdx = (pt.r >= mid ? 2 : 0) + (pt.c >= mid ? 1 : 0);
      quads[qIdx] += 1;
      if (pt.c < mid) leftCol += 1;
      else if (pt.c > mid) rightCol += 1;
      if (pt.r < mid) topRow += 1;
      else if (pt.r > mid) bottomRow += 1;
    }
    let maxQuadProps = 0;
    let crowdPenalty = 0;
    for (const qCount of quads) {
      if (qCount > maxQuadProps) maxQuadProps = qCount;
      if (qCount > 2) crowdPenalty += (qCount - 2) * 75;
    }
    if (leftCol > 3) crowdPenalty += (leftCol - 3) * 65;
    if (rightCol > 3) crowdPenalty += (rightCol - 3) * 65;
    score -= crowdPenalty;
    if (crowdPenalty === 0 && leftCol >= 1 && rightCol >= 1 && topRow >= 1 && bottomRow >= 1) {
      score += 100;
    }

    // 4. Strict 1-tile clearance between EVERY Breach and EVERY Anchor (+200 if all >= 2, -260 per adj anchor!)
    //    + Heroic unobstructed central Bridge cell (`r: 2..4, c: 2..4`) directly NW of an interior Breach!
    let breachAdjAnchors = 0;
    let allBreachesClear = true;
    for (const b of layout.breaches) {
      let minDist = Infinity;
      for (const a of anchorCoords) {
        const md = Math.abs(b.r - a.r) + Math.abs(b.c - a.c);
        if (md < minDist) minDist = md;
        if (md === 1) breachAdjAnchors += 1;
      }
      if (minDist < 2) allBreachesClear = false;
    }
    score += allBreachesClear ? 200 : -260 * breachAdjAnchors;

    const routeSet = new Set();
    for (const p of layout.pairs) {
      for (const pt of p.solutionRoute) {
        routeSet.add(cellKey(pt.r, pt.c));
      }
    }
    let bestBridgeQuality = 0;
    for (const b of layout.breaches) {
      const isAnyInterior = b.r >= 1 && b.r <= last - 1 && b.c >= 1 && b.c <= last - 1;
      if (!isAnyInterior) continue;
      const nwCands = [
        { r: b.r - 1, c: b.c },
        { r: b.r, c: b.c - 1 },
      ];
      for (const cand of nwCands) {
        if (cand.r < 0 || cand.c < 0 || cand.r > last || cand.c > last) continue;
        const ck = cellKey(cand.r, cand.c);
        if (layout.cells[cand.r][cand.c] !== CELL.OPEN) continue;
        if (layout.anchorSet.has(ck) || layout.barricadeWalls.has(ck)) continue;
        // Strict Chebyshev distance 1 clearance: ZERO anchors orthogonally OR diagonally adjacent to bCell!
        let hasChebyshev1Anchor = false;
        for (const a of anchorCoords) {
          if (Math.max(Math.abs(a.r - cand.r), Math.abs(a.c - cand.c)) <= 1) {
            hasChebyshev1Anchor = true;
            break;
          }
        }
        if (hasChebyshev1Anchor) continue;
        const isCentralBridge = cand.r >= 2 && cand.r <= 4 && cand.c >= 2 && cand.c <= 4;
        const onRoute = routeSet.has(ck);
        const q = (isCentralBridge ? 340 : 220) + (onRoute ? 45 : 0);
        if (q > bestBridgeQuality) bestBridgeQuality = q;
      }
    }
    score += bestBridgeQuality;

    // 5. Ensure NO Pair 0/1/2 anchor sits within Manhattan distance <= 2 of BOTH breaches
    let anchorNearBothBreaches = false;
    if (layout.breaches.length >= 2) {
      const b0 = layout.breaches[0];
      const b1 = layout.breaches[1];
      for (let pi = 0; pi < Math.min(3, layout.pairs.length); pi += 1) {
        const pr = layout.pairs[pi];
        for (const ep of [pr.a, pr.b]) {
          const d0 = Math.abs(ep.r - b0.r) + Math.abs(ep.c - b0.c);
          const d1 = Math.abs(ep.r - b1.r) + Math.abs(ep.c - b1.c);
          if (d0 <= 2 && d1 <= 2) {
            anchorNearBothBreaches = true;
            score -= 160;
          }
        }
      }
    }
    if (!anchorNearBothBreaches) score += 60;

    // 6. Unobstructed foreground corridor bonus for First Pair (`pairs[0].solutionRoute`):
    //    Check interior steps (1 .. len-2) for other-pair anchors sitting directly in front visually ((r+1,c) or (r,c+1))
    const p0 = layout.pairs[0];
    let p0ForegroundOccluders = 0;
    if (p0 && p0.solutionRoute && p0.solutionRoute.length >= 3) {
      const p0OwnKeys = new Set([cellKey(p0.a.r, p0.a.c), cellKey(p0.b.r, p0.b.c)]);
      const occludingSet = new Set();
      let jammedSteps = 0;
      for (let i = 1; i < p0.solutionRoute.length - 1; i += 1) {
        const step = p0.solutionRoute[i];
        const fgDown = step.r + 1 < size ? cellKey(step.r + 1, step.c) : null;
        const fgRight = step.c + 1 < size ? cellKey(step.r, step.c + 1) : null;
        if (fgDown && layout.anchorSet.has(fgDown) && !p0OwnKeys.has(fgDown)) {
          occludingSet.add(fgDown);
        }
        if (fgRight && layout.anchorSet.has(fgRight) && !p0OwnKeys.has(fgRight)) {
          occludingSet.add(fgRight);
        }
        let adjStatic = 0;
        for (const d of DIRS) {
          const nr = step.r + d.dr;
          const nc = step.c + d.dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && propGrid[nr][nc]) {
            adjStatic += 1;
          }
        }
        if (adjStatic >= 3) jammedSteps += 1;
      }
      p0ForegroundOccluders = occludingSet.size;
      if (p0ForegroundOccluders === 0) score += 120;
      else score -= p0ForegroundOccluders * 90;
      if (jammedSteps === 0) score += 45;
      else score -= jammedSteps * 30;
    }

    const anchorQuads = new Set();
    for (const a of anchorCoords) {
      anchorQuads.add((a.r >= mid ? 2 : 0) + (a.c >= mid ? 1 : 0));
    }
    score += anchorQuads.size * 12;

    const isGalleryBalanced = (
      sameEdgeCloseCount === 0
      && maxPropsIn3x3 <= 4
      && p0ForegroundOccluders === 0
      && backCornerSeamAnchors === 0
      && dense2x2Count <= (requireStrongCrossing ? 1 : 0)
      && adjAnchorPairs === 0
      && crowded3x3Corners === 0
      && aquaDistinctFlanks
      && allBreachesClear
      && barricadesWellSpaced
      && bestBridgeQuality >= 280
      && !anchorNearBothBreaches
      && maxQuadProps <= 2
      && leftCol >= 1
      && rightCol >= 1
    );
    return { score, isGalleryBalanced };
  };

  // On 6x6 and 7x7 boards, retry deterministic sub-seeds so every generated board enforces:
  //  - dual-breach quadrant/half separation (Tier 4)
  //  - zero Turn-1 single-pair full containment
  //  - on CROSSING NIGHT (`extraCrossings === true`), a genuine high-value interleaved BRIDGE shortcut (`maxSavings >= 4`)
  //  - on 7x7 Hard (`spec.size >= 7`), Wave 36 anti-clump gallery choreography across up to 28 attempts!
  const requireStrongCrossing = Boolean(progressionTier >= 3 && (dailyMod?.extraCrossings || dailyModifier === 'crossing_night'));
  const useGallerySelection = !useSignature001A && spec.size >= 7;
  const maxLayoutAttempts = useGallerySelection
    ? 28
    : ((!useSignature001A && spec.size >= 6)
        ? (requireStrongCrossing ? 14 : 10)
        : 1);
  let chosenLayout = null;
  let bestLayoutScore = -Infinity;
  for (let attempt = 0; attempt < maxLayoutAttempts; attempt += 1) {
    const attemptRng = attempt === 0 ? rng : createRng(`${seed}_topo_${attempt}`);
    const layout = assembleBoardLayout(attemptRng);
    const crossingSatisfied = !requireStrongCrossing
      || (layout.hasCrossingOpportunity && (layout.crossingMaxSavings || 0) >= 4);
    const hardGameplayOk = layout.wellSeparated && !layout.turn1AllContained && crossingSatisfied;
    if (hardGameplayOk && !useGallerySelection) {
      chosenLayout = layout;
      break;
    }
    const visualBalance = useGallerySelection
      ? computeVisualBalanceScore(layout, spec.size)
      : { score: 0, isGalleryBalanced: false };
    if (hardGameplayOk && visualBalance.isGalleryBalanced) {
      chosenLayout = layout;
      break;
    }
    const layoutScore = (hardGameplayOk ? 10000 : 0)
      + (layout.wellSeparated ? 100 : 0)
      + (!layout.turn1AllContained ? 200 : 0)
      + (requireStrongCrossing ? (layout.crossingMaxSavings || 0) * 28 : 0)
      + (layout.hasCrossingOpportunity ? (requireStrongCrossing ? 90 : 20) : 0)
      + visualBalance.score;
    if (layoutScore > bestLayoutScore) {
      bestLayoutScore = layoutScore;
      chosenLayout = layout;
    }
  }

  const {
    pairs,
    anchorSet,
    cells,
    breaches,
    relays = [],
    barricadeWalls,
    hasCrossingOpportunity,
  } = chosenLayout;

  // Enforce clean 4-tier progressive tool kits:
  //  - Tier 1 (`001A`): ZERO tools (`activeTools: []`)
  //  - Tier 2 (`001B` / `001C`): Freeze ONLY (`freeze: 2`, others 0)
  //  - Tier 3 (`002+` Story / Daily & Practice Standard): Freeze (1) + Bridge (2), Daily bonus respected if active
  //  - Tier 4 (Daily / Practice Hard 7x7): Full 4-tool sandbox (`bridge, clear, freeze, purge`)
  const baseTools = toolDetails.tools;
  let tools;
  if (progressionTier === 1) {
    tools = { bridge: 0, clear: 0, freeze: 0, purge: 0 };
  } else if (progressionTier === 2) {
    tools = { bridge: 0, clear: 0, freeze: 2, purge: 0 };
  } else if (progressionTier === 3) {
    const bonusFreeze = dailyMod?.bonusTool === 'freeze' ? 1 : 0;
    const bonusBridge = dailyMod?.bonusTool === 'bridge' ? 1 : 0;
    tools = {
      bridge: Math.min(STORY_TOOL_MAX_CAP, 2 + bonusBridge),
      clear: 0,
      freeze: Math.min(STORY_TOOL_MAX_CAP, 1 + bonusFreeze),
      purge: 0,
    };
  } else {
    tools = dailyMod?.bonusTool
      ? {
          ...baseTools,
          [dailyMod.bonusTool]: Math.min(STORY_TOOL_MAX_CAP, (baseTools[dailyMod.bonusTool] || 0) + 1),
        }
      : { ...baseTools };
  }
  const priorDailyBonus = Math.max(0, Number(m.pendingProbeBonus) || 0);

  // Balanced OBSERVANT / STALLED perk (only applies when breaches exist, Tier 2+):
  let initialFrozenTurns = 0;
  const initialStunnedBreaches = {};
  let effectiveStoryEdgeLabel = storyEdgeLabel;
  if (isDelayedEdge && breaches.length > 0) {
    if (breaches.length >= 2) {
      let closestBreach = breaches[0];
      let bestDist = Infinity;
      for (const b of breaches) {
        const path = bfsShortestPath(spec.size, [b], anchorSet, barricadeWalls);
        const dist = path ? path.length : Infinity;
        if (dist < bestDist) {
          bestDist = dist;
          closestBreach = b;
        }
      }
      if (closestBreach) {
        initialStunnedBreaches[cellKey(closestBreach.r, closestBreach.c)] = 1;
      }
      effectiveStoryEdgeLabel = normalizedStoryEdge === 'stalled'
        ? 'STALLED · 1 BREACH DELAYED'
        : 'OBSERVANT · 1 BREACH DELAYED';
    } else {
      initialFrozenTurns = 1;
    }
  }

  const effectiveSurgeSteps = progressionTier === 1
    ? 0
    : progressionTier === 2
      ? 1
      : (
          mode === 'daily'
          && spec.difficulty !== 'hard'
          && Number.isFinite(dailyMod?.surgeStepsOverride)
        )
          ? dailyMod.surgeStepsOverride
          : spec.surgeSteps;

  const baseState = {
    seed,
    mode,
    difficulty: spec.difficulty,
    size: spec.size,
    gridSize: spec.size,
    actLabel: spec.actLabel,
    progressionTier,
    activeTools: [...tierInfo.activeTools],
    activeMechanics: { ...tierInfo.activeMechanics },
    spreadPerLock: effectiveSurgeSteps,
    guideHint: tierInfo.guideHint,
    surgeSteps: effectiveSurgeSteps,
    parMoves: pairs.length,
    parTools: getParToolsForBoard(spec.size),
    zeroToolBonus: false,
    goldMastery: false,
    parBonus: false,
    puristBonus: false,
    cleanNoUndoMastery: false,
    flawlessMastery: false,
    priorDailyBonus,
    bankedToolId: null,
    bankedToolLabel: null,
    storyEdge: normalizedStoryEdge,
    storyEdgeLabel: effectiveStoryEdgeLabel,
    storyPrep: normalizedStoryPrep,
    storyPrepLabel,
    deductionBonusTool: effectiveDeductionTool,
    deductionBonusLabel,
    fullDossierBonusTool,
    fullDossierBonusLabel,
    dailyModifier,
    dailyModifierLabel,
    dailyBonusAppliedLabel: mode === 'story' ? (toolDetails.dailyBonusLabel || null) : null,
    dailyBonusGrantedTool: mode === 'story' ? (toolDetails.dailyBonusGrantedTool || null) : null,
    hasCrossingOpportunity,
    bonusRelays,
    bonusRelayFromClues,
    everClaimedLandmark: false,
    awaitingRescueDecision: false,
    relaySkippedFreezeCooldown: false,
    lastLockRelaySkippedFreeze: false,
    relaySkippedPurgeCooldown: false,
    lastLockRelaySkippedPurge: false,
    cells,
    pairs,
    breaches,
    relays,
    bridges: {},           // { "r,c": true } — street cells supporting 2 perpendicular crossing conduits
    claimedRelays: {},     // { "r,c": pairId }
    lockedPaths: {},       // { [pairId]: [{ r, c }, ...] }
    claimedByRival: {},    // { [pairId]: true }
    stunnedBreaches: initialStunnedBreaches, // { "r,c": remainingLocks }
    undoStack: [],         // bounded (MAX_UNDO_HISTORY) pre-action snapshots for 1-step UNDO
    canUndo: false,
    draft: null,           // { pairId, path: [{ r, c }, ...] }
    activeTool: null,      // 'bridge' | 'clear' | 'freeze' | 'purge' | null
    tools,
    rivalFrozenTurns: initialFrozenTurns,
    usedFreezeThisTurn: false,
    freezeCooldownLocks: 0,
    usedPurgeStunThisTurn: false,
    purgeStunCooldownLocks: 0,
    purgeStunCooldownLock: 0,
    turnsTaken: 0,
    toolsUsed: 0,
    undosUsed: 0,
    crimsonSurge: null,
    lastEvent: null,       // { type, message, pairId?, tone }
    status: 'playing',     // 'playing' | 'mastery' | 'complete' | 'scarred'
  };

  return {
    ...baseState,
    telegraph: computeRivalTelegraph(baseState),
  };
}

/** Convenience entry point for building Daily Map puzzles (`Tier 3` Standard / `Tier 4` Hard). */
export function buildDailyUnderMapPuzzle(options = {}) {
  return buildUnderMapPuzzle({
    ...options,
    mode: 'daily',
    asPuzzle: true,
  });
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
    usedFreezeThisTurn: Boolean(state.usedFreezeThisTurn),
    freezeCooldownLocks: Math.max(0, Math.floor(Number(state.freezeCooldownLocks) || 0)),
    usedPurgeStunThisTurn: Boolean(state.usedPurgeStunThisTurn),
    purgeStunCooldownLocks: Math.max(0, Math.floor(Number(state.purgeStunCooldownLocks ?? state.purgeStunCooldownLock) || 0)),
    purgeStunCooldownLock: Math.max(0, Math.floor(Number(state.purgeStunCooldownLocks ?? state.purgeStunCooldownLock) || 0)),
    everClaimedLandmark: Boolean(state.everClaimedLandmark),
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
    usedFreezeThisTurn: Boolean(prev.usedFreezeThisTurn),
    freezeCooldownLocks: Math.max(0, Math.floor(Number(prev.freezeCooldownLocks) || 0)),
    usedPurgeStunThisTurn: Boolean(prev.usedPurgeStunThisTurn),
    purgeStunCooldownLocks: Math.max(0, Math.floor(Number(prev.purgeStunCooldownLocks ?? prev.purgeStunCooldownLock) || 0)),
    purgeStunCooldownLock: Math.max(0, Math.floor(Number(prev.purgeStunCooldownLocks ?? prev.purgeStunCooldownLock) || 0)),
    everClaimedLandmark: Boolean(prev.everClaimedLandmark),
    turnsTaken: prev.turnsTaken || 0,
    toolsUsed: prev.toolsUsed || 0,
    undosUsed: (state.undosUsed || 0) + 1,
    draft: null,
    activeTool: null,
    crimsonSurge: null,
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
 *  - Respects per-breach `stunnedBreaches` (PURGE stuns 1 breach for 1 lock)
 *  - Advances EVERY active unstunned uncontained breach along its telegraphed steps
 *    and decrements stunned breach counters cleanly.
 */
export function advanceRivalSurge(state, {
  pairId = null,
  relayAwarded = null,
  relaySkippedFreezeCooldown = false,
  relaySkippedPurgeCooldown = false,
  extraSurgeSteps = 0,
} = {}) {
  const unresolved = state.pairs.filter(
    (p) => !state.lockedPaths?.[p.pairId] && !state.claimedByRival?.[p.pairId],
  );
  const nextStunned = tickStunnedBreaches(state.stunnedBreaches);

  // ALWAYS consume 1 FREEZE lock when a circuit locks — even if 0 unclaimed pairs remain
  // (e.g., entering Last Chance rescue window) so FREEZE never persists across two locks!
  if (unresolved.length === 0) {
    return finalizeStatus({
      ...state,
      rivalFrozenTurns: Math.max(0, (state.rivalFrozenTurns || 0) - 1),
      stunnedBreaches: nextStunned,
    });
  }

  // Global FREEZE skips all breach surges for this lock
  if ((state.rivalFrozenTurns || 0) > 0) {
    const cooldownNote = relaySkippedFreezeCooldown && relaySkippedPurgeCooldown
      ? 'Freeze & Purge cool down 1 lock'
      : relaySkippedFreezeCooldown
        ? 'Freeze cools down 1 lock'
        : relaySkippedPurgeCooldown
          ? 'Purge stun cools down 1 lock'
          : null;
    const frozenMsg = cooldownNote
      ? (relayAwarded
        ? `Relay recharged ${relayAwarded} (${cooldownNote}).`
        : `Circuit locked · ${cooldownNote}.`)
      : (relayAwarded
        ? `Circuit locked · Relay charged ${relayAwarded}!`
        : 'Circuit locked · Crimson Drift stayed frozen.');
    return finalizeStatus({
      ...state,
      rivalFrozenTurns: Math.max(0, state.rivalFrozenTurns - 1),
      stunnedBreaches: nextStunned,
      crimsonSurge: null,
      lastEvent: {
        type: 'rival_frozen_skip',
        pairId,
        tone: 'cyan',
        relayAwarded,
        relaySkippedFreezeCooldown,
        relaySkippedPurgeCooldown,
        claimedSteps: [],
        surgeCells: [],
        message: frozenMsg,
      },
    });
  }

  // Tier 1 pure connect-the-pipes boards have ZERO rival breaches (spreadPerLock === 0):
  // never emit a false 'rival_contained' message when locking a pipe!
  const hasAnyCrimsonOrBreach = (Array.isArray(state.breaches) && state.breaches.length > 0)
    || state.cells.some((row) => row.some((c) => c === CELL.BREACH || c === CELL.CRIMSON));
  if (!hasAnyCrimsonOrBreach || (Number(state.surgeSteps) === 0 && Number(state.spreadPerLock) === 0)) {
    return finalizeStatus({
      ...state,
      stunnedBreaches: nextStunned,
      crimsonSurge: null,
    });
  }

  // Recompute per-breach telegraphs with the NEW locked conduit acting as a wall
  // (plus +1 bonus surge tile when locking an overextended 9+ tile path on 6x6/7x7!)
  const bonusSteps = Math.max(0, Math.floor(Number(extraSurgeSteps) || 0));
  const surgePlan = bonusSteps > 0
    ? computeRivalTelegraph({ ...state, surgeSteps: (state.surgeSteps || 2) + bonusSteps })
    : computeRivalTelegraph(state);
  const activeBreaches = (surgePlan.breachTelegraphs || []).filter(
    (bt) => !bt.stunned && !bt.contained && bt.steps.length > 0,
  );
  const hasSyntheticSteps = activeBreaches.length === 0
    && (surgePlan.breachTelegraphs || []).length === 0
    && (surgePlan.steps || []).length > 0;

  if (activeBreaches.length === 0 && !hasSyntheticSteps) {
    const anyWasStunned = (surgePlan.breachTelegraphs || []).some((bt) => bt.stunned);
    const stunnedMsg = relaySkippedPurgeCooldown
      ? (relayAwarded
        ? `Relay recharged ${relayAwarded} (Purge stun cools down 1 lock).`
        : 'Circuit locked · Stunned breach held back (Purge cools down 1 lock).')
      : (relayAwarded
        ? `Circuit locked · Relay charged ${relayAwarded}! Stunned breach held back.`
        : 'Circuit locked · Stunned breach held back.');
    return finalizeStatus({
      ...state,
      stunnedBreaches: nextStunned,
      crimsonSurge: null,
      lastEvent: anyWasStunned
        ? {
            type: 'rival_stunned_skip',
            pairId,
            tone: 'violet',
            relayAwarded,
            relaySkippedFreezeCooldown,
            relaySkippedPurgeCooldown,
            claimedSteps: [],
            surgeCells: [],
            message: stunnedMsg,
          }
        : {
            type: 'rival_contained',
            pairId,
            tone: 'amber',
            relayAwarded,
            relaySkippedFreezeCooldown,
            relaySkippedPurgeCooldown,
            claimedSteps: [],
            surgeCells: [],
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

  const claimedStepMap = new Map();
  for (const steps of stepGroups) {
    for (let stepIdx = 0; stepIdx < steps.length; stepIdx += 1) {
      const step = steps[stepIdx];
      const stepNum = Math.max(1, Number(step.order) || (stepIdx + 1));
      const sk = cellKey(step.to.r, step.to.c);
      const existingStep = claimedStepMap.get(sk);
      if (!existingStep || stepNum < existingStep.step) {
        claimedStepMap.set(sk, {
          r: step.to.r,
          c: step.to.c,
          key: sk,
          step: stepNum,
          breachKey: step.breachKey || null,
          claimedPairId: step.willClaimPairId || null,
        });
      }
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

  const claimedSteps = Array.from(claimedStepMap.values()).sort(
    (a, b) => (a.step - b.step) || a.key.localeCompare(b.key),
  );
  const surgeCells = claimedSteps.map((s) => ({ r: s.r, c: s.c, key: s.key, step: s.step }));
  const overextendedSurge = bonusSteps > 0 && claimedSteps.length > 0;
  const crimsonSurge = claimedSteps.length > 0
    ? { claimedSteps, surgeCells, overextendedSurge, extraSurgeSteps: bonusSteps }
    : null;

  const everClaimedLandmark = Boolean(
    state.everClaimedLandmark || claimedPair || Object.keys(nextClaimedByRival).length > 0,
  );

  return finalizeStatus({
    ...state,
    cells: nextCells,
    claimedByRival: nextClaimedByRival,
    everClaimedLandmark,
    stunnedBreaches: nextStunned,
    crimsonSurge,
    lastEvent: claimedPair
      ? {
          type: 'rival_claimed',
          pairId,
          claimedPairId: claimedPair.pairId,
          tone: 'danger',
          claimedSteps,
          surgeCells,
          overextendedSurge,
          extraSurgeSteps: bonusSteps,
          message: `Crimson Drift reached "${claimedPair.aLabel}" first!`,
        }
      : (state.lastEvent
        ? {
            ...state.lastEvent,
            claimedSteps,
            surgeCells,
            overextendedSurge,
            extraSurgeSteps: bonusSteps,
          }
        : {
            type: 'rival_surge',
            pairId,
            tone: 'danger',
            claimedSteps,
            surgeCells,
            overextendedSurge,
            extraSurgeSteps: bonusSteps,
            message: 'Crimson Drift spread across the district.',
          }),
  });
}

/**
 * Group recharged tool IDs into crisp human-readable labels:
 *   ['clear'] -> '+1 CLEAR'
 *   ['clear', 'clear'] -> '+2 CLEAR' (never '+1 CLEAR & CLEAR'!)
 *   ['purge', 'bridge'] -> '+1 PURGE & +1 BRIDGE'
 */
function formatRelayAwardedLabel(rechargedToolIds) {
  if (!Array.isArray(rechargedToolIds) || rechargedToolIds.length === 0) return null;
  const counts = new Map();
  for (const tid of rechargedToolIds) {
    counts.set(tid, (counts.get(tid) || 0) + 1);
  }
  const parts = Array.from(counts.entries()).map(
    ([tid, cnt]) => `+${cnt} ${TOOL_META[tid].label}`,
  );
  return parts.join(' & ');
}

const RELAY_PRIORITY_ORDER = ['purge', 'bridge', 'freeze', 'clear'];

/**
 * Return the exact tool ID that a Signal Relay will recharge next on `state`
 * (strictly the lowest-charged tool < STORY_TOOL_MAX_CAP, breaking ties by
 * `['purge', 'bridge', 'freeze', 'clear']`), or `null` if all 4 tools are maxed.
 */
export function getNextRelayToolId(state) {
  const tools = state?.tools;
  if (!tools || typeof tools !== 'object') return null;
  const eligible = RELAY_PRIORITY_ORDER.filter(
    (id) => (Number(tools[id]) || 0) < STORY_TOOL_MAX_CAP,
  );
  if (eligible.length === 0) return null;
  return eligible.reduce(
    (best, id) => ((Number(tools[id]) || 0) < (Number(tools[best]) || 0) ? id : best),
    eligible[0],
  );
}

/**
 * Lock a completed circuit, push an undo snapshot, check Relay bonuses, then execute
 * Crimson Drift's telegraphed surge via `advanceRivalSurge`!
 *
 * Signal Relays ALWAYS recharge the strictly lowest tool (including FREEZE 0 -> 1 and
 * PURGE 0 -> 1!). Anti-spam balance lives cleanly on 1-lock activation cooldowns
 * (`freezeCooldownLocks` after casting FREEZE OR consuming a Breach-Delayed start lock,
 * and `purgeStunCooldownLocks` after stunning a breach).
 */
function lockCircuitAndAdvanceRival(state, pair, completedPath) {
  const nextUndoStack = pushUndoSnapshot(state);
  const nextLocked = {
    ...state.lockedPaths,
    [pair.pairId]: completedPath,
  };
  const nextClaimedRelays = { ...state.claimedRelays };
  const nextTools = { ...state.tools };
  const rechargedToolIds = [];
  const chargesPerRelay = (
    state.storyPrep === 'relay_surge' || state.dailyModifier === 'relay_surge'
  ) ? 2 : 1;

  for (const pt of completedPath) {
    const k = cellKey(pt.r, pt.c);
    if (state.cells[pt.r][pt.c] === CELL.RELAY && !nextClaimedRelays[k]) {
      nextClaimedRelays[k] = pair.pairId;
      for (let chargeIdx = 0; chargeIdx < chargesPerRelay; chargeIdx += 1) {
        const pick = getNextRelayToolId({ tools: nextTools });
        if (!pick) break;
        nextTools[pick] = Math.min(STORY_TOOL_MAX_CAP, (nextTools[pick] || 0) + 1);
        rechargedToolIds.push(pick);
      }
    }
  }

  const relayAwarded = formatRelayAwardedLabel(rechargedToolIds);
  const lockMessage = relayAwarded
    ? `Circuit locked · Relay charged ${relayAwarded}!`
    : 'Circuit locked · Truth surfaced.';

  // 1-lock activation cooldown progression:
  //  - Suppressing Crimson Drift globally on Lock N (either via FREEZE OR Breach-Delayed start delay!)
  //    sets `freezeCooldownLocks = 1` for Lock N+1 so players cannot chain Breach Delayed -> FREEZE,
  //    then clears cleanly to 0 on Lock N+2!
  //  - Stunning a breach with PURGE on Lock N sets `purgeStunCooldownLocks = 1` for Lock N+1, then clears to 0 on Lock N+2.
  const prevFreezeCd = Math.max(0, Math.floor(Number(state.freezeCooldownLocks) || 0));
  const prevPurgeCd = Math.max(0, Math.floor(Number(state.purgeStunCooldownLocks ?? state.purgeStunCooldownLock) || 0));
  const suppressedByGlobalFreeze = Boolean(state.usedFreezeThisTurn || (state.rivalFrozenTurns || 0) > 0);
  const nextFreezeCooldownLocks = suppressedByGlobalFreeze ? 1 : Math.max(0, prevFreezeCd - 1);
  const nextPurgeStunCooldownLocks = state.usedPurgeStunThisTurn ? 1 : Math.max(0, prevPurgeCd - 1);

  const nextState = {
    ...state,
    lockedPaths: nextLocked,
    claimedRelays: nextClaimedRelays,
    tools: nextTools,
    undoStack: nextUndoStack,
    canUndo: nextUndoStack.length > 0,
    usedFreezeThisTurn: false,
    freezeCooldownLocks: nextFreezeCooldownLocks,
    usedPurgeStunThisTurn: false,
    purgeStunCooldownLocks: nextPurgeStunCooldownLocks,
    purgeStunCooldownLock: nextPurgeStunCooldownLocks,
    relaySkippedFreezeCooldown: false,
    lastLockRelaySkippedFreeze: false,
    relaySkippedPurgeCooldown: false,
    lastLockRelaySkippedPurge: false,
    draft: null,
    turnsTaken: state.turnsTaken + 1,
    lastEvent: {
      type: 'circuit_locked',
      pairId: pair.pairId,
      tone: 'success',
      relayAwarded,
      relaySkippedFreezeCooldown: false,
      relaySkippedPurgeCooldown: false,
      message: lockMessage,
    },
  };

  const extraSurgeSteps = isOverextendedPath(state.size, completedPath) ? 1 : 0;

  return advanceRivalSurge(nextState, {
    pairId: pair.pairId,
    relayAwarded,
    relaySkippedFreezeCooldown: false,
    relaySkippedPurgeCooldown: false,
    extraSurgeSteps,
  });
}

/**
 * Check whether all pairs are resolved and compute final rank:
 *  - `goldMastery`: flawless execution using your earned kit (`status === 'mastery' && undosUsed === 0 && !everClaimedLandmark`)
 *  - `parBonus`: extra efficiency callout (`goldMastery && toolsUsed <= parTools`)
 *  - `puristBonus`: hardcore optional prestige medal (`goldMastery && toolsUsed === 0`)
 *
 * When `activeUnclaimed === 0` AND `rivalCount > 0` AND `tools.purge > 0` (and not `forceFinish`),
 * keeps `status: 'playing'` with `awaitingRescueDecision: true` so the player can spend PURGE
 * on a red X landmark to rescue it, or explicitly tap Finish Scarred (`finishScarredBoard`).
 */
function finalizeStatus(state, { forceFinish = false } = {}) {
  const lockedCount = Object.keys(state.lockedPaths || {}).length;
  const rivalCount = Object.keys(state.claimedByRival || {}).length;
  const total = state.pairs.length;
  const activeUnclaimed = total - (lockedCount + rivalCount);
  const purgeLeft = Math.max(0, Number(state.tools?.purge) || 0);

  let status = 'playing';
  let awaitingRescueDecision = false;
  let lastEvent = state.lastEvent;

  if (activeUnclaimed <= 0) {
    if (rivalCount === 0) {
      status = 'mastery';
    } else if (purgeLeft > 0 && !forceFinish) {
      status = 'playing';
      awaitingRescueDecision = true;
      lastEvent = {
        type: 'rescue_window',
        tone: 'violet',
        message: 'Last chance: spend PURGE on a red ✕ landmark to rescue it, or tap Finish Scarred.',
      };
    } else if (lockedCount > 0) {
      status = 'complete';
    } else {
      status = 'scarred';
    }
  }

  const toolsUsed = Math.max(0, Math.floor(Number(state.toolsUsed) || 0));
  const undosUsed = Math.max(0, Math.floor(Number(state.undosUsed) || 0));
  const everClaimedLandmark = Boolean(state.everClaimedLandmark || rivalCount > 0);
  const parTools = Number.isFinite(state.parTools)
    ? Math.max(1, Math.floor(state.parTools))
    : getParToolsForBoard(state.size);
  const zeroToolBonus = status === 'mastery' && toolsUsed === 0;
  const goldMastery = status === 'mastery' && undosUsed === 0 && !everClaimedLandmark;
  const parBonus = goldMastery && toolsUsed <= parTools;
  const puristBonus = goldMastery && toolsUsed === 0;
  const cleanNoUndoMastery = goldMastery;
  const flawlessMastery = puristBonus;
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
    parTools,
    toolsUsed,
    undosUsed,
    everClaimedLandmark,
    zeroToolBonus,
    goldMastery,
    parBonus,
    puristBonus,
    cleanNoUndoMastery,
    flawlessMastery,
    bankedToolId,
    bankedToolLabel,
    awaitingRescueDecision,
    lastEvent,
    status,
  };
  return {
    ...next,
    telegraph: computeRivalTelegraph(next),
  };
}

/**
 * Explicitly end a board from the `awaitingRescueDecision` rescue window
 * without spending remaining PURGE charges (clears `awaitingRescueDecision`
 * and transitions cleanly to final status `'complete'` or `'scarred'`).
 */
export function finishScarredBoard(state) {
  if (!state || state.status !== 'playing') return state;
  const lockedCount = Object.keys(state.lockedPaths || {}).length;
  const rivalCount = Object.keys(state.claimedByRival || {}).length;
  if (lockedCount + rivalCount < state.pairs.length || rivalCount === 0) {
    return state;
  }
  return finalizeStatus(
    {
      ...state,
      activeTool: null,
      draft: null,
      awaitingRescueDecision: false,
    },
    { forceFinish: true },
  );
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
    // (a) Non-anchor crimson spread tiles (ALWAYS allowed, even during breach-stun cooldown!)
    // (b) Rival-claimed landmark endpoints (ALWAYS rescuable!)
    // (c) Active unstunned breach cells (stun for 1 lock — subject to 1-lock breach-stun cooldown!)
    const purgeStunCooling = Boolean(
      state.usedPurgeStunThisTurn
      || (Number(state.purgeStunCooldownLocks ?? state.purgeStunCooldownLock) || 0) > 0,
    );
    for (let r = 0; r < state.size; r += 1) {
      for (let c = 0; c < state.size; c += 1) {
        const k = cellKey(r, c);
        const t = state.cells[r][c];
        if (t === CELL.CRIMSON && !anchorKeys.has(k)) {
          targets.add(k);
        } else if (
          t === CELL.BREACH
          && !purgeStunCooling
          && !((state.stunnedBreaches?.[k] || 0) > 0)
        ) {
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

/**
 * Smart Bridge Target Classification (`{ crossingTargets: string[], openTargets: string[] }`):
 *  - `crossingTargets`: cells currently carrying a locked straight-line segment (non-endpoint,
 *    non-corner, non-bridged) with in-bounds passable perpendicular entry/exit neighbors where
 *    placing a Bridge enables an immediate overpass crossing.
 *  - `openTargets`: valid unoccupied street/relay cells with passable opposite orthogonal neighbors
 *    (`(N & S)` or `(E & W)`), strictly excluding dead-end corners where a crossing is impossible.
 */
export function getBridgeCandidateClasses(state) {
  const crossingTargets = [];
  const openTargets = [];
  if (!state || state.status !== 'playing' || (Number(state.tools?.bridge) || 0) <= 0) {
    return { crossingTargets, openTargets };
  }

  const size = Number(state.size) || 0;
  const cells = state.cells;
  if (!size || !Array.isArray(cells)) {
    return { crossingTargets, openTargets };
  }

  const isPassable = (r, c) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return false;
    const t = cells[r]?.[c];
    return t !== CELL.BLOCKED && t !== CELL.BREACH && t !== CELL.CRIMSON;
  };

  const validTargets = getValidToolTargets(state, 'bridge');
  for (const k of validTargets) {
    const [rStr, cStr] = k.split(',');
    const r = Number(rStr);
    const c = Number(cStr);
    if (!Number.isInteger(r) || !Number.isInteger(c)) continue;

    const axis = getLockedPathAxisAt(state, r, c);
    if (axis === 'horizontal') {
      if (isPassable(r - 1, c) && isPassable(r + 1, c)) {
        crossingTargets.push(k);
      }
      continue;
    }
    if (axis === 'vertical') {
      if (isPassable(r, c - 1) && isPassable(r, c + 1)) {
        crossingTargets.push(k);
      }
      continue;
    }

    // Unoccupied valid bridge street cell: require opposite orthogonal passable neighbors (N&S or E&W)
    const hasNS = isPassable(r - 1, c) && isPassable(r + 1, c);
    const hasEW = isPassable(r, c - 1) && isPassable(r, c + 1);
    if (hasNS || hasEW) {
      openTargets.push(k);
    }
  }

  crossingTargets.sort();
  openTargets.sort();
  return { crossingTargets, openTargets };
}

/** Select or immediately trigger a Clue Tool (FREEZE triggers immediately!). */
export function activateTool(state, toolId) {
  if (state.status !== 'playing') return state;
  if (!toolId || state.activeTool === toolId) {
    return { ...state, activeTool: null };
  }
  if ((state.tools[toolId] || 0) <= 0) return state;

  // FREEZE fires immediately on tap (zero target needed!), capped at max 1 frozen turn
  // and subject to a transparent 1-lock activation cooldown (`freezeCooldownLocks`) after use!
  if (toolId === 'freeze') {
    if ((state.rivalFrozenTurns || 0) >= 1) {
      return {
        ...state,
        activeTool: null,
        lastEvent: {
          type: 'tool_no_target',
          tone: 'muted',
          message: 'Crimson Drift is already frozen this turn.',
        },
      };
    }
    if ((Number(state.freezeCooldownLocks) || 0) > 0) {
      return {
        ...state,
        activeTool: null,
        lastEvent: {
          type: 'tool_cooldown',
          tone: 'cyan',
          message: 'FREEZE cools down for 1 lock after use.',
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
      usedFreezeThisTurn: true,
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
    const isPurgeStunCooldown = toolId === 'purge' && Boolean(
      state.usedPurgeStunThisTurn
      || (Number(state.purgeStunCooldownLocks ?? state.purgeStunCooldownLock) || 0) > 0,
    );
    return {
      ...state,
      activeTool: null,
      lastEvent: {
        type: isPurgeStunCooldown ? 'tool_cooldown' : 'tool_no_target',
        tone: isPurgeStunCooldown ? 'violet' : 'muted',
        message: isPurgeStunCooldown
          ? 'Breach stun cools down for 1 lock (PURGE can still cleanse ink or rescue landmarks).'
          : `No valid targets for ${TOOL_META[toolId]?.label || toolId} right now.`,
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

      // Anti-soft-trap guard (R3 S63): if EITHER rescued endpoint has 0 open passable orthogonal
      // neighbors (e.g. corner landmark (5,5) boxed in by Crimson Ink on (4,5) and (5,4)),
      // automatically cleanse 1 adjacent non-breach Crimson Ink tile closest to its partner endpoint!
      let autoClearedLane = false;
      const clearedLanes = [];
      const candidateState = {
        ...state,
        cells: nextCells,
        claimedByRival: nextClaimedByRival,
      };
      const endpointPairs = [
        [rescuedPair.a, rescuedPair.b],
        [rescuedPair.b, rescuedPair.a],
      ];
      for (const [ep, partner] of endpointPairs) {
        let passableCount = 0;
        const adjacentCrimson = [];
        for (const d of DIRS) {
          const nr = ep.r + d.dr;
          const nc = ep.c + d.dc;
          if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;
          if (canEnterCell(candidateState, rescuedPair.pairId, nr, nc, ep, null)) {
            passableCount += 1;
          } else if (nextCells[nr][nc] === CELL.CRIMSON) {
            const distToPartner = Math.abs(nr - partner.r) + Math.abs(nc - partner.c);
            adjacentCrimson.push({ r: nr, c: nc, distToPartner });
          }
        }
        if (passableCount === 0 && adjacentCrimson.length > 0) {
          adjacentCrimson.sort(
            (x, y) => (x.distToPartner - y.distToPartner) || (x.r - y.r) || (x.c - y.c),
          );
          const pick = adjacentCrimson[0];
          nextCells[pick.r][pick.c] = CELL.OPEN;
          clearedLanes.push({ r: pick.r, c: pick.c });
          autoClearedLane = true;
        }
      }

      const glyphTag = rescuedPair.glyph || rescuedPair.pairId;
      const lastActionMeta = { autoClearedLane, clearedLanes };

      return finalizeStatus({
        ...state,
        activeTool: null,
        tools: nextTools,
        toolsUsed: state.toolsUsed + 1,
        undoStack: nextUndoStack,
        canUndo: nextUndoStack.length > 0,
        cells: nextCells,
        claimedByRival: nextClaimedByRival,
        lastActionMeta,
        lastEvent: {
          type: 'rescue',
          pairId: rescuedPair.pairId,
          glyph: rescuedPair.glyph,
          tone: 'violet',
          autoClearedLane,
          clearedLanes,
          callout: autoClearedLane ? 'LANDMARK RESCUED · LANE CLEARED' : 'LANDMARK RESCUED',
          message: autoClearedLane
            ? `Pair ${glyphTag} is open again with an entry lane cleared!`
            : `Landmark rescued! Pair ${glyphTag} is open again.`,
        },
      });
    }

    // (2) Stun a single breach for 1 lock (surgical single-breach stall, balanced against global FREEZE!)
    if (state.cells[r][c] === CELL.BREACH) {
      const nextStunned = { ...(state.stunnedBreaches || {}), [k]: 1 };
      return finalizeStatus({
        ...state,
        activeTool: null,
        tools: nextTools,
        toolsUsed: state.toolsUsed + 1,
        undoStack: nextUndoStack,
        canUndo: nextUndoStack.length > 0,
        stunnedBreaches: nextStunned,
        usedPurgeStunThisTurn: true,
        purgeStunCooldownLocks: 0,
        purgeStunCooldownLock: 0,
        lastEvent: {
          type: 'tool_purge',
          breachKey: k,
          tone: 'violet',
          message: 'Breach stunned · Dormant for your next lock.',
        },
      });
    }

    // (3) Erase a crimson spread tile back to open street
    nextCells[r][c] = CELL.OPEN;
    return finalizeStatus({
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
    });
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
 * Non-mutating rescue tool simulation: for each tool in `['bridge', 'clear', 'purge']`
 * with charge > 0, simulates applying it to every valid target cell and includes the tool
 * ONLY if at least one placement mathematically restores connectivity (`isPairReachable`)
 * for at least one pair in `pairsToCheck`.
 */
function findUsableRescueToolsForPairs(state, pairsToCheck) {
  if (!state || !Array.isArray(pairsToCheck) || pairsToCheck.length === 0) return [];
  const usable = [];
  const rescueCandidates = ['bridge', 'clear', 'purge'];

  for (const toolId of rescueCandidates) {
    if ((Number(state.tools?.[toolId]) || 0) <= 0) continue;
    const validTargets = getValidToolTargets(state, toolId);
    let canRestore = false;

    for (const k of validTargets) {
      const [rStr, cStr] = k.split(',');
      const r = Number(rStr);
      const c = Number(cStr);
      if (!Number.isInteger(r) || !Number.isInteger(c)) continue;

      let simState = null;
      if (toolId === 'bridge') {
        simState = {
          ...state,
          bridges: { ...(state.bridges || {}), [k]: true },
        };
      } else if (toolId === 'clear') {
        if (state.cells?.[r]?.[c] !== CELL.BLOCKED) continue;
        const simCells = state.cells.map((row) => [...row]);
        simCells[r][c] = CELL.OPEN;
        simState = { ...state, cells: simCells };
      } else if (toolId === 'purge') {
        // Only erasing Crimson Ink tiles opens physical paths (stunning breaches does not clear tiles)
        if (state.cells?.[r]?.[c] !== CELL.CRIMSON) continue;
        const simCells = state.cells.map((row) => [...row]);
        simCells[r][c] = CELL.OPEN;
        simState = { ...state, cells: simCells };
      }

      if (simState && pairsToCheck.some((pair) => isPairReachable(simState, pair))) {
        canRestore = true;
        break;
      }
    }

    if (canRestore) {
      usable.push(toolId);
    }
  }

  return usable;
}

/**
 * Automatic deadlock detector: while `status === 'playing'`, checks whether ANY
 * unlinked, non-claimed pair has ZERO legal routes (accounting for perpendicular
 * straight-segment BRIDGE crossings if `tools.bridge > 0`, barricades if
 * `tools.clear > 0`, and crimson ink if `tools.purge > 0`).
 *
 * Returns `{ deadlocked, blockedPairIds, blockedPairGlyphs, blockedAnchorCells, usableRescueTools, hint }`.
 */
export function detectDeadlock(state) {
  if (!state || state.status !== 'playing') {
    return {
      deadlocked: false,
      blockedPairIds: [],
      blockedPairGlyphs: [],
      blockedAnchorCells: [],
      usableRescueTools: [],
      hint: null,
    };
  }
  const activePairs = state.pairs.filter(
    (p) => !state.lockedPaths?.[p.pairId] && !state.claimedByRival?.[p.pairId],
  );
  if (activePairs.length === 0) {
    return {
      deadlocked: false,
      blockedPairIds: [],
      blockedPairGlyphs: [],
      blockedAnchorCells: [],
      usableRescueTools: [],
      hint: null,
    };
  }

  const cutOffPairs = activePairs.filter((pair) => !isPairReachable(state, pair));
  const blockedPairs = cutOffPairs.filter((pair) => !isPairReachableWithTools(state, pair));
  if (blockedPairs.length === 0) {
    const usableRescueTools = findUsableRescueToolsForPairs(state, cutOffPairs);
    return {
      deadlocked: false,
      blockedPairIds: [],
      blockedPairGlyphs: [],
      blockedAnchorCells: [],
      usableRescueTools,
      hint: null,
    };
  }

  const countPassableExits = (pair, ep) => {
    let exits = 0;
    for (const d of DIRS) {
      const nr = ep.r + d.dr;
      const nc = ep.c + d.dc;
      if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;
      if (canEnterCell(state, pair.pairId, nr, nc, ep, null)) exits += 1;
    }
    return exits;
  };

  const blockedPairIds = blockedPairs.map((p) => p.pairId);
  const blockedPairGlyphs = blockedPairs.map((p) => p.glyph || p.pairId);
  const blockedAnchorCells = [];
  for (const p of blockedPairs) {
    const glyph = p.glyph || p.pairId;
    const exitsA = countPassableExits(p, p.a);
    const exitsB = countPassableExits(p, p.b);
    if (exitsA === 0 && exitsB > 0) {
      blockedAnchorCells.push({ r: p.a.r, c: p.a.c, key: cellKey(p.a.r, p.a.c), pairId: p.pairId, glyph });
    } else if (exitsB === 0 && exitsA > 0) {
      blockedAnchorCells.push({ r: p.b.r, c: p.b.c, key: cellKey(p.b.r, p.b.c), pairId: p.pairId, glyph });
    } else {
      blockedAnchorCells.push({ r: p.a.r, c: p.a.c, key: cellKey(p.a.r, p.a.c), pairId: p.pairId, glyph });
      blockedAnchorCells.push({ r: p.b.r, c: p.b.c, key: cellKey(p.b.r, p.b.c), pairId: p.pairId, glyph });
    }
  }

  const usableRescueTools = findUsableRescueToolsForPairs(state, blockedPairs);
  const pairDesc = blockedPairGlyphs.length === 1
    ? `Pair ${blockedPairGlyphs[0]}`
    : `Pairs ${blockedPairGlyphs.join(', ')}`;
  const toolHintList = usableRescueTools.map((t) => TOOL_META[t]?.label || t.toUpperCase()).join('/');
  const hint = usableRescueTools.length > 0
    ? (state.canUndo
      ? `${pairDesc} cut off · Tap UNDO, use ${toolHintList}, or RETRY.`
      : `${pairDesc} cut off · Use ${toolHintList} or tap RETRY.`)
    : (state.canUndo
      ? `${pairDesc} cut off · No tool can break through. Tap UNDO or RETRY.`
      : `${pairDesc} cut off · No tool can break through. Tap RETRY.`);

  return {
    deadlocked: true,
    blockedPairIds,
    blockedPairGlyphs,
    blockedAnchorCells,
    usableRescueTools,
    hint,
  };
}

/** Alias for `detectDeadlock` exposing `{ deadlocked, blockedPairIds, blockedPairGlyphs, blockedAnchorCells, usableRescueTools, hint }`. */
export const getDeadlockDetails = detectDeadlock;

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

function sanitizeUndoSnapshot(rawSnap, size, pairIds) {
  if (!rawSnap || typeof rawSnap !== 'object') return null;
  if (!Array.isArray(rawSnap.cells) || rawSnap.cells.length !== size) return null;
  const cells = [];
  const derivedBreaches = [];
  for (let r = 0; r < size; r += 1) {
    const row = rawSnap.cells[r];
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

  const lockedPaths = {};
  if (rawSnap.lockedPaths && typeof rawSnap.lockedPaths === 'object') {
    for (const [pairId, path] of Object.entries(rawSnap.lockedPaths)) {
      if (!pairIds.has(pairId) || !Array.isArray(path) || path.length < 2) continue;
      if (!path.every((pt) => isValidCoord(pt, size))) return null;
      lockedPaths[pairId] = path.map((pt) => ({ r: pt.r, c: pt.c }));
    }
  }

  const claimedByRival = {};
  if (rawSnap.claimedByRival && typeof rawSnap.claimedByRival === 'object') {
    for (const [pairId, claimed] of Object.entries(rawSnap.claimedByRival)) {
      if (claimed && pairIds.has(pairId) && !lockedPaths[pairId]) {
        claimedByRival[pairId] = true;
      }
    }
  }

  const bridges = {};
  if (rawSnap.bridges && typeof rawSnap.bridges === 'object') {
    for (const [k, val] of Object.entries(rawSnap.bridges)) {
      if (!val) continue;
      const pt = parseCellKey(k);
      if (isValidCoord(pt, size)) bridges[cellKey(pt.r, pt.c)] = true;
    }
  }

  const claimedRelays = {};
  if (rawSnap.claimedRelays && typeof rawSnap.claimedRelays === 'object') {
    for (const [k, pairId] of Object.entries(rawSnap.claimedRelays)) {
      if (!pairId || !pairIds.has(pairId)) continue;
      const pt = parseCellKey(k);
      if (isValidCoord(pt, size)) claimedRelays[cellKey(pt.r, pt.c)] = pairId;
    }
  }

  const stunnedBreaches = {};
  if (rawSnap.stunnedBreaches && typeof rawSnap.stunnedBreaches === 'object') {
    for (const [k, turns] of Object.entries(rawSnap.stunnedBreaches)) {
      const pt = parseCellKey(k);
      const val = Math.max(0, Math.min(1, Math.floor(Number(turns) || 0)));
      if (val > 0 && isValidCoord(pt, size) && cells[pt.r][pt.c] === CELL.BREACH) {
        stunnedBreaches[cellKey(pt.r, pt.c)] = val;
      }
    }
  }

  const breaches = Array.isArray(rawSnap.breaches) && rawSnap.breaches.every((b) => isValidCoord(b, size))
    ? rawSnap.breaches.map((b) => ({ r: b.r, c: b.c }))
    : derivedBreaches;

  const clampTool = (n) => Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(n) || 0)));
  return {
    cells,
    breaches,
    bridges,
    claimedRelays,
    lockedPaths,
    claimedByRival,
    stunnedBreaches,
    tools: {
      bridge: clampTool(rawSnap.tools?.bridge),
      clear: clampTool(rawSnap.tools?.clear),
      freeze: clampTool(rawSnap.tools?.freeze),
      purge: clampTool(rawSnap.tools?.purge),
    },
    rivalFrozenTurns: Math.max(0, Math.min(1, Math.floor(Number(rawSnap.rivalFrozenTurns) || 0))),
    usedFreezeThisTurn: Boolean(rawSnap.usedFreezeThisTurn),
    freezeCooldownLocks: Math.max(0, Math.min(2, Math.floor(Number(rawSnap.freezeCooldownLocks) || 0))),
    usedPurgeStunThisTurn: Boolean(rawSnap.usedPurgeStunThisTurn),
    purgeStunCooldownLocks: Math.max(0, Math.min(2, Math.floor(Number(rawSnap.purgeStunCooldownLocks ?? rawSnap.purgeStunCooldownLock) || 0))),
    purgeStunCooldownLock: Math.max(0, Math.min(2, Math.floor(Number(rawSnap.purgeStunCooldownLocks ?? rawSnap.purgeStunCooldownLock) || 0))),
    everClaimedLandmark: Boolean(rawSnap.everClaimedLandmark || Object.keys(claimedByRival).length > 0),
    turnsTaken: Math.max(0, Math.floor(Number(rawSnap.turnsTaken) || 0)),
    toolsUsed: Math.max(0, Math.floor(Number(rawSnap.toolsUsed) || 0)),
    lastEvent: rawSnap.lastEvent && typeof rawSnap.lastEvent === 'object' ? { ...rawSnap.lastEvent } : null,
  };
}

const LEGACY_DAILY_MODIFIER_ALIASES = {
  high_tide: 'relay_surge',
  iron_fog: 'iron_blockade',
  dual_surge: 'cold_snap',
};

function normalizeDailyModifierId(modId) {
  const rawKey = String(modId || '').trim().toLowerCase();
  const key = LEGACY_DAILY_MODIFIER_ALIASES[rawKey] || rawKey;
  const hit = DAILY_DRIFT_MODIFIERS.find((m) => m.id === key);
  return hit ? hit.id : null;
}

/**
 * Serialize an active or completed puzzle state into a clean, JSON-safe snapshot
 * suitable for persistence across screen reloads without shrinking the board.
 * Preserves up to the last `MAX_PERSISTED_UNDO` (3) undo snapshots so UNDO survives reload.
 * Strips transient drag/tool-arm state (`draft`, `activeTool`) and derived `telegraph`.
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
    const val = Math.max(0, Math.min(1, Math.floor(Number(turns) || 0)));
    if (val > 0) stunnedBreaches[bk] = val;
  }

  const undoStack = Array.isArray(puzzle.undoStack)
    ? puzzle.undoStack
      .slice(-MAX_PERSISTED_UNDO)
      .filter((snap) => snap && typeof snap === 'object' && Array.isArray(snap.cells))
      .map((snap) => captureUndoSnapshot(snap))
    : [];

  const normEdge = normalizeStoryEdge(puzzle.storyEdge);
  const normPrep = normalizeStoryPrep(puzzle.storyPrep);
  const normDeduction = normalizeToolId(puzzle.deductionBonusTool);
  const normDailyMod = normalizeDailyModifierId(puzzle.dailyModifier);
  const dailyModObj = normDailyMod ? DAILY_DRIFT_MODIFIERS.find((m) => m.id === normDailyMod) : null;

  return {
    version: PUZZLE_SERIALIZATION_VERSION,
    seed: String(puzzle.seed || ''),
    mode: puzzle.mode || 'story',
    difficulty: puzzle.difficulty === 'hard' ? 'hard' : 'standard',
    size: puzzle.size,
    gridSize: puzzle.size,
    actLabel: String(puzzle.actLabel || ''),
    progressionTier: Number.isInteger(puzzle.progressionTier) ? puzzle.progressionTier : null,
    activeTools: Array.isArray(puzzle.activeTools) ? [...puzzle.activeTools] : null,
    activeMechanics: puzzle.activeMechanics && typeof puzzle.activeMechanics === 'object'
      ? { ...puzzle.activeMechanics }
      : null,
    spreadPerLock: Number.isFinite(puzzle.spreadPerLock) ? Math.max(0, Math.floor(puzzle.spreadPerLock)) : null,
    guideHint: typeof puzzle.guideHint === 'string' ? puzzle.guideHint : null,
    surgeSteps: Number.isFinite(puzzle.surgeSteps) ? Math.max(0, Math.floor(puzzle.surgeSteps)) : 2,
    parMoves: Number.isFinite(puzzle.parMoves) ? Math.max(1, Math.floor(puzzle.parMoves)) : puzzle.pairs.length,
    parTools: Number.isFinite(puzzle.parTools) ? Math.max(1, Math.floor(puzzle.parTools)) : getParToolsForBoard(puzzle.size),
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
    relays: Array.isArray(puzzle.relays) ? puzzle.relays.map(cloneCoord) : [],
    bridges: { ...(puzzle.bridges || {}) },
    claimedRelays: { ...(puzzle.claimedRelays || {}) },
    lockedPaths,
    claimedByRival: { ...(puzzle.claimedByRival || {}) },
    stunnedBreaches,
    undoStack,
    tools: {
      bridge: Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(puzzle.tools?.bridge) || 0))),
      clear: Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(puzzle.tools?.clear) || 0))),
      freeze: Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(puzzle.tools?.freeze) || 0))),
      purge: Math.max(0, Math.min(STORY_TOOL_MAX_CAP, Math.floor(Number(puzzle.tools?.purge) || 0))),
    },
    rivalFrozenTurns: Math.max(0, Math.min(1, Math.floor(Number(puzzle.rivalFrozenTurns) || 0))),
    usedFreezeThisTurn: Boolean(puzzle.usedFreezeThisTurn),
    freezeCooldownLocks: Math.max(0, Math.min(2, Math.floor(Number(puzzle.freezeCooldownLocks) || 0))),
    usedPurgeStunThisTurn: Boolean(puzzle.usedPurgeStunThisTurn),
    purgeStunCooldownLocks: Math.max(0, Math.min(2, Math.floor(Number(puzzle.purgeStunCooldownLocks ?? puzzle.purgeStunCooldownLock) || 0))),
    purgeStunCooldownLock: Math.max(0, Math.min(2, Math.floor(Number(puzzle.purgeStunCooldownLocks ?? puzzle.purgeStunCooldownLock) || 0))),
    everClaimedLandmark: Boolean(puzzle.everClaimedLandmark || Object.keys(puzzle.claimedByRival || {}).length > 0),
    bonusRelays: Math.max(0, Math.floor(Number(puzzle.bonusRelays) || (puzzle.bonusRelayFromClues ? 1 : 0))),
    bonusRelayFromClues: Boolean(puzzle.bonusRelayFromClues || (Number(puzzle.bonusRelays) || 0) > 0),
    turnsTaken: Math.max(0, Math.floor(Number(puzzle.turnsTaken) || 0)),
    toolsUsed: Math.max(0, Math.floor(Number(puzzle.toolsUsed) || 0)),
    undosUsed: Math.max(0, Math.floor(Number(puzzle.undosUsed) || 0)),
    lastEvent: puzzle.lastEvent && typeof puzzle.lastEvent === 'object' ? { ...puzzle.lastEvent } : null,
    status: puzzle.status || 'playing',
    awaitingRescueDecision: Boolean(puzzle.awaitingRescueDecision),
    zeroToolBonus: Boolean(puzzle.zeroToolBonus),
    goldMastery: Boolean(puzzle.goldMastery),
    parBonus: Boolean(puzzle.parBonus),
    puristBonus: Boolean(puzzle.puristBonus),
    cleanNoUndoMastery: Boolean(puzzle.cleanNoUndoMastery),
    flawlessMastery: Boolean(puzzle.flawlessMastery),
    bankedToolId: puzzle.bankedToolId || null,
    bankedToolLabel: puzzle.bankedToolLabel || null,
    storyEdge: normEdge,
    storyEdgeLabel: normEdge ? (puzzle.storyEdgeLabel || STORY_EDGE_LABELS[normEdge]) : null,
    storyPrep: normPrep,
    storyPrepLabel: normPrep ? (puzzle.storyPrepLabel || STORY_PREP_LABELS[normPrep]) : null,
    deductionBonusTool: normDeduction,
    deductionBonusLabel: normDeduction
      ? (puzzle.deductionBonusLabel || `DEDUCTION · +1 ${TOOL_META[normDeduction].label}`)
      : null,
    fullDossierBonusTool: normalizeToolId(puzzle.fullDossierBonusTool),
    fullDossierBonusLabel: typeof puzzle.fullDossierBonusLabel === 'string' && puzzle.fullDossierBonusLabel.trim()
      ? puzzle.fullDossierBonusLabel.trim()
      : null,
    dailyModifier: normDailyMod,
    dailyModifierLabel: dailyModObj ? (puzzle.dailyModifierLabel || dailyModObj.label) : null,
    dailyBonusAppliedLabel: typeof puzzle.dailyBonusAppliedLabel === 'string' && puzzle.dailyBonusAppliedLabel.trim()
      ? puzzle.dailyBonusAppliedLabel.trim()
      : null,
    dailyBonusGrantedTool: normalizeToolId(puzzle.dailyBonusGrantedTool),
    hasCrossingOpportunity: Boolean(puzzle.hasCrossingOpportunity),
  };
}

/**
 * Validate and restore a serialized puzzle snapshot (plain object or JSON string)
 * back into a full live puzzle state with freshly computed `telegraph`, status metadata,
 * and hydrated `undoStack` (up to `MAX_PERSISTED_UNDO` snapshots) + `canUndo`.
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
      const val = Math.max(0, Math.min(1, Math.floor(Number(turns) || 0)));
      if (val > 0 && isValidCoord(pt, size) && cells[pt.r][pt.c] === CELL.BREACH) {
        stunnedBreaches[cellKey(pt.r, pt.c)] = val;
      }
    }
  }

  const undoStack = Array.isArray(raw.undoStack)
    ? raw.undoStack
      .slice(-MAX_PERSISTED_UNDO)
      .map((snap) => sanitizeUndoSnapshot(snap, size, pairIds))
      .filter(Boolean)
    : [];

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

  const restoredStoryEdge = normalizeStoryEdge(raw.storyEdge);
  const restoredStoryPrep = normalizeStoryPrep(raw.storyPrep);
  const restoredDeductionTool = normalizeToolId(raw.deductionBonusTool);
  const restoredDailyMod = normalizeDailyModifierId(raw.dailyModifier);
  const dailyModObj = restoredDailyMod ? DAILY_DRIFT_MODIFIERS.find((m) => m.id === restoredDailyMod) : null;

  const restoredMode = raw.mode === 'daily' || raw.mode === 'practice' ? raw.mode : 'story';
  const restoredDifficulty = raw.difficulty === 'hard' ? 'hard' : 'standard';
  const restoredRelays = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (cells[r][c] === CELL.RELAY) restoredRelays.push({ r, c });
    }
  }
  const inferredTierNum = (
    Number.isInteger(raw.progressionTier) && raw.progressionTier >= 1 && raw.progressionTier <= 4
  )
    ? raw.progressionTier
    : (restoredDifficulty === 'hard'
      ? 4
      : (breaches.length === 0
        ? 1
        : (Number(raw.surgeSteps) === 1 ? 2 : 3)));
  const fallbackTierCfg = TIER_CONFIGS[inferredTierNum] || TIER_CONFIGS[3];
  const restoredSurgeSteps = Number.isFinite(raw.surgeSteps)
    ? Math.max(0, Math.floor(raw.surgeSteps))
    : fallbackTierCfg.spreadPerLock;

  const baseRestored = {
    seed: String(raw.seed || ''),
    mode: restoredMode,
    difficulty: restoredDifficulty,
    size,
    gridSize: size,
    actLabel: String(raw.actLabel || ''),
    progressionTier: inferredTierNum,
    activeTools: Array.isArray(raw.activeTools)
      ? raw.activeTools.filter((t) => TOOL_IDS.includes(t))
      : [...fallbackTierCfg.activeTools],
    activeMechanics: raw.activeMechanics && typeof raw.activeMechanics === 'object'
      ? { ...fallbackTierCfg.activeMechanics, ...raw.activeMechanics }
      : { ...fallbackTierCfg.activeMechanics },
    spreadPerLock: Number.isFinite(raw.spreadPerLock)
      ? Math.max(0, Math.floor(raw.spreadPerLock))
      : restoredSurgeSteps,
    guideHint: typeof raw.guideHint === 'string' && raw.guideHint.trim()
      ? raw.guideHint.trim()
      : fallbackTierCfg.guideHint,
    surgeSteps: restoredSurgeSteps,
    parMoves: Number.isFinite(raw.parMoves) ? Math.max(1, Math.floor(raw.parMoves)) : pairs.length,
    parTools: Number.isFinite(raw.parTools) ? Math.max(1, Math.floor(raw.parTools)) : getParToolsForBoard(size),
    priorDailyBonus: Number.isFinite(raw.priorDailyBonus) ? Math.max(0, Math.floor(raw.priorDailyBonus)) : 0,
    storyEdge: restoredStoryEdge,
    storyEdgeLabel: restoredStoryEdge
      ? (typeof raw.storyEdgeLabel === 'string' && raw.storyEdgeLabel.trim()
        ? raw.storyEdgeLabel.trim()
        : STORY_EDGE_LABELS[restoredStoryEdge])
      : null,
    storyPrep: restoredStoryPrep,
    storyPrepLabel: restoredStoryPrep
      ? (typeof raw.storyPrepLabel === 'string' && raw.storyPrepLabel.trim()
        ? raw.storyPrepLabel.trim()
        : STORY_PREP_LABELS[restoredStoryPrep])
      : null,
    deductionBonusTool: restoredDeductionTool,
    deductionBonusLabel: restoredDeductionTool
      ? (typeof raw.deductionBonusLabel === 'string' && raw.deductionBonusLabel.trim()
        ? raw.deductionBonusLabel.trim()
        : `DEDUCTION · +1 ${TOOL_META[restoredDeductionTool].label}`)
      : null,
    fullDossierBonusTool: normalizeToolId(raw.fullDossierBonusTool),
    fullDossierBonusLabel: typeof raw.fullDossierBonusLabel === 'string' && raw.fullDossierBonusLabel.trim()
      ? raw.fullDossierBonusLabel.trim()
      : null,
    dailyModifier: restoredDailyMod,
    dailyModifierLabel: dailyModObj
      ? (typeof raw.dailyModifierLabel === 'string' && raw.dailyModifierLabel.trim()
        ? raw.dailyModifierLabel.trim()
        : dailyModObj.label)
      : null,
    dailyBonusAppliedLabel: typeof raw.dailyBonusAppliedLabel === 'string' && raw.dailyBonusAppliedLabel.trim()
      ? raw.dailyBonusAppliedLabel.trim()
      : null,
    dailyBonusGrantedTool: normalizeToolId(raw.dailyBonusGrantedTool),
    hasCrossingOpportunity: Boolean(raw.hasCrossingOpportunity),
    bonusRelays: Math.max(0, Math.floor(Number(raw.bonusRelays) || (raw.bonusRelayFromClues ? 1 : 0))),
    bonusRelayFromClues: Boolean(raw.bonusRelayFromClues || (Number(raw.bonusRelays) || 0) > 0),
    everClaimedLandmark: Boolean(raw.everClaimedLandmark || Object.keys(claimedByRival).length > 0),
    cells,
    pairs,
    breaches,
    relays: restoredRelays,
    bridges,
    claimedRelays,
    lockedPaths,
    claimedByRival,
    stunnedBreaches,
    undoStack,
    canUndo: undoStack.length > 0,
    awaitingRescueDecision: Boolean(raw.awaitingRescueDecision),
    relaySkippedFreezeCooldown: false,
    lastLockRelaySkippedFreeze: false,
    relaySkippedPurgeCooldown: false,
    lastLockRelaySkippedPurge: false,
    draft: null,
    activeTool: null,
    tools,
    rivalFrozenTurns: Math.max(0, Math.min(1, Math.floor(Number(raw.rivalFrozenTurns) || 0))),
    usedFreezeThisTurn: Boolean(raw.usedFreezeThisTurn),
    freezeCooldownLocks: Math.max(0, Math.min(2, Math.floor(Number(raw.freezeCooldownLocks) || 0))),
    usedPurgeStunThisTurn: Boolean(raw.usedPurgeStunThisTurn),
    purgeStunCooldownLocks: Math.max(0, Math.min(2, Math.floor(Number(raw.purgeStunCooldownLocks ?? raw.purgeStunCooldownLock) || 0))),
    purgeStunCooldownLock: Math.max(0, Math.min(2, Math.floor(Number(raw.purgeStunCooldownLocks ?? raw.purgeStunCooldownLock) || 0))),
    turnsTaken: Math.max(0, Math.floor(Number(raw.turnsTaken) || 0)),
    toolsUsed: Math.max(0, Math.floor(Number(raw.toolsUsed) || 0)),
    undosUsed: Math.max(0, Math.floor(Number(raw.undosUsed) || 0)),
    lastEvent: raw.lastEvent && typeof raw.lastEvent === 'object' ? { ...raw.lastEvent } : null,
    status: 'playing',
  };

  const forceFinish = raw.status === 'complete' || raw.status === 'scarred';
  return finalizeStatus(baseRestored, { forceFinish });
}

function buildBaseCleanupWalls(puzzle) {
  const { size, cells, lockedPaths = {} } = puzzle;
  const blocked = new Set();
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const t = cells[r][c];
      if (t === CELL.BLOCKED || t === CELL.BREACH || t === CELL.CRIMSON) {
        blocked.add(cellKey(r, c));
      }
    }
  }
  Object.values(lockedPaths).forEach((path) => {
    if (Array.isArray(path)) {
      path.forEach((pt) => blocked.add(cellKey(pt.r, pt.c)));
    }
  });
  return blocked;
}

function findSingleDisjointPath(puzzle, pair, baseWalls) {
  const blocked = new Set(baseWalls);
  puzzle.pairs.forEach((p) => {
    if (p.pairId === pair.pairId) return;
    blocked.add(cellKey(p.a.r, p.a.c));
    blocked.add(cellKey(p.b.r, p.b.c));
  });
  const startKey = cellKey(pair.a.r, pair.a.c);
  const endKey = cellKey(pair.b.r, pair.b.c);
  blocked.delete(startKey);
  blocked.delete(endKey);

  const steps = bfsShortestPath(puzzle.size, [pair.a], new Set([endKey]), blocked);
  if (!steps || steps.length === 0) return null;
  return [{ r: pair.a.r, c: pair.a.c }, ...steps.map((s) => ({ r: s.to.r, c: s.to.c }))];
}

function isRouteOpenAgainstWalls(route, pair, puzzle, baseWalls) {
  if (!Array.isArray(route) || route.length < 2) return false;
  const blocked = new Set(baseWalls);
  puzzle.pairs.forEach((p) => {
    if (p.pairId === pair.pairId) return;
    blocked.add(cellKey(p.a.r, p.a.c));
    blocked.add(cellKey(p.b.r, p.b.c));
  });
  const startKey = cellKey(pair.a.r, pair.a.c);
  const endKey = cellKey(pair.b.r, pair.b.c);
  blocked.delete(startKey);
  blocked.delete(endKey);
  const seen = new Set();
  for (let i = 0; i < route.length; i += 1) {
    const pt = route[i];
    if (!isValidCoord(pt, puzzle.size)) return false;
    const k = cellKey(pt.r, pt.c);
    if (seen.has(k) || blocked.has(k)) return false;
    seen.add(k);
    if (i > 0) {
      const prev = route[i - 1];
      if (Math.abs(pt.r - prev.r) + Math.abs(pt.c - prev.c) !== 1) return false;
    }
  }
  const firstKey = cellKey(route[0].r, route[0].c);
  const lastKey = cellKey(route[route.length - 1].r, route[route.length - 1].c);
  return (firstKey === startKey && lastKey === endKey) || (firstKey === endKey && lastKey === startKey);
}

/**
 * Return `[{ pairId, path: [{ r, c }, ...] }, ...]` ONLY when:
 *  - `puzzle.status === 'playing'` (and not awaiting Last-Chance rescue)
 *  - ALL Crimson Breaches are 100% sealed (`telegraph.contained === true`, NOT merely frozen/stunned)
 *  - Between `1` and `2` unresolved pairs remain
 *  - Guaranteed non-crossing, mutually disjoint open paths exist for ALL remaining pairs without tools!
 * Otherwise returns `null`. Powers `Fast-Seal Final Pair` / `Fast-Seal Remaining (2)`!
 */
export function findContainedCleanupPaths(puzzle) {
  if (!puzzle || puzzle.status !== 'playing' || !Array.isArray(puzzle.pairs)) return null;
  if (puzzle.awaitingRescueDecision) return null;

  const telegraph = puzzle.telegraph || computeRivalTelegraph(puzzle);
  if (!telegraph || !telegraph.contained) return null;

  const unresolved = puzzle.pairs.filter(
    (p) => !puzzle.lockedPaths?.[p.pairId] && !puzzle.claimedByRival?.[p.pairId],
  );
  if (unresolved.length < 1 || unresolved.length > 2) return null;

  const baseWalls = buildBaseCleanupWalls(puzzle);

  if (unresolved.length === 1) {
    const pair = unresolved[0];
    const path = findSingleDisjointPath(puzzle, pair, baseWalls);
    return path ? [{ pairId: pair.pairId, path }] : null;
  }

  // 2 unresolved pairs: try sealing [p0, p1] and [p1, p0] via shortest BFS AND carved solutionRoute fallback
  const [p0, p1] = unresolved;
  const orderings = [[p0, p1], [p1, p0]];
  for (const [first, second] of orderings) {
    const firstCandidates = [];
    const bfsFirst = findSingleDisjointPath(puzzle, first, baseWalls);
    if (bfsFirst) firstCandidates.push(bfsFirst);
    if (isRouteOpenAgainstWalls(first.solutionRoute, first, puzzle, baseWalls)) {
      firstCandidates.push(first.solutionRoute.map((pt) => ({ r: pt.r, c: pt.c })));
    }
    for (const pathFirst of firstCandidates) {
      const nextWalls = new Set(baseWalls);
      pathFirst.forEach((pt) => nextWalls.add(cellKey(pt.r, pt.c)));
      const pathSecond = findSingleDisjointPath(puzzle, second, nextWalls);
      if (pathSecond) {
        return [
          { pairId: first.pairId, path: pathFirst },
          { pairId: second.pairId, path: pathSecond },
        ];
      }
    }
  }

  return null;
}

/**
 * Return `{ pairId, path: [{ r, c }, ...] }` ONLY when:
 *  - `puzzle.status === 'playing'` (and not awaiting Last-Chance rescue)
 *  - ALL Crimson Breaches are 100% sealed (`telegraph.contained === true`, NOT merely frozen/stunned)
 *  - Exactly `1` unresolved pair remains
 *  - A valid non-crossing orthogonal path exists between that pair's two landmarks
 * Otherwise returns `null`. Powers optional `Fast-Seal Final Pair` post-containment cleanup!
 */
export function findContainedCleanupPath(puzzle) {
  const paths = findContainedCleanupPaths(puzzle);
  if (!paths || paths.length !== 1) return null;
  return paths[0];
}

/**
 * 4 rotated/mirrored 3x3 Field Intercept layouts strictly distinct from Case 001A's
 * SealMicroMap (`start=(0,1), end=(2,2), breach=(2,0), barricades=[(0,2),(1,0)]`).
 * Every layout is mathematically proven solvable by routing `start -> end` across
 * `threatCells[0]` to wall off the breach before it reaches `threatCells[1]`.
 */
const FIELD_INTERCEPT_LAYOUTS = [
  // Variant 0 (90 deg CW): Breach top-left (0,0) aiming South [1] (1,0) -> [2] (2,0)
  {
    start: { r: 1, c: 2 },
    end: { r: 2, c: 0 },
    breach: { r: 0, c: 0 },
    barricades: [{ r: 0, c: 1 }, { r: 2, c: 2 }],
    threatCells: [{ r: 1, c: 0, step: 1 }, { r: 2, c: 0, step: 2 }],
    solutionPath: [{ r: 1, c: 2 }, { r: 1, c: 1 }, { r: 1, c: 0 }, { r: 2, c: 0 }],
  },
  // Variant 1 (180 deg): Breach top-right (0,2) aiming West [1] (0,1) -> [2] (0,0)
  {
    start: { r: 2, c: 1 },
    end: { r: 0, c: 0 },
    breach: { r: 0, c: 2 },
    barricades: [{ r: 1, c: 2 }, { r: 2, c: 0 }],
    threatCells: [{ r: 0, c: 1, step: 1 }, { r: 0, c: 0, step: 2 }],
    solutionPath: [{ r: 2, c: 1 }, { r: 1, c: 1 }, { r: 0, c: 1 }, { r: 0, c: 0 }],
  },
  // Variant 2 (270 deg CW): Breach bottom-right (2,2) aiming North [1] (1,2) -> [2] (0,2)
  {
    start: { r: 1, c: 0 },
    end: { r: 0, c: 2 },
    breach: { r: 2, c: 2 },
    barricades: [{ r: 2, c: 1 }, { r: 0, c: 0 }],
    threatCells: [{ r: 1, c: 2, step: 1 }, { r: 0, c: 2, step: 2 }],
    solutionPath: [{ r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 0, c: 2 }],
  },
  // Variant 3 (Mirror): Breach top-left (0,0) aiming East [1] (0,1) -> [2] (0,2)
  {
    start: { r: 2, c: 1 },
    end: { r: 0, c: 2 },
    breach: { r: 0, c: 0 },
    barricades: [{ r: 1, c: 0 }, { r: 2, c: 2 }],
    threatCells: [{ r: 0, c: 1, step: 1 }, { r: 0, c: 2, step: 2 }],
    solutionPath: [{ r: 2, c: 1 }, { r: 1, c: 1 }, { r: 0, c: 1 }, { r: 0, c: 2 }],
  },
];

function compactInterceptAnchorLabel(raw) {
  const cleaned = String(raw || '')
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/[\u2014\u2013]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const words = cleaned.split(' ').slice(0, 3);
  const joined = words
    .map((w) => (w.length > 0 ? `${w.charAt(0).toUpperCase()}${w.slice(1)}` : w))
    .join(' ');
  return joined.length > 22 ? `${joined.slice(0, 21).trim()}…` : joined;
}

function collectChapterInterceptLabels(chapter) {
  const rawList = [];
  const pushItem = (item) => {
    if (!item) return;
    if (typeof item === 'string') {
      rawList.push(item);
      return;
    }
    if (typeof item === 'object') {
      if (item.label) rawList.push(item.label);
      else if (item.name) rawList.push(item.name);
      else if (item.phrase) rawList.push(item.phrase);
      else if (item.text) rawList.push(item.text);
    }
  };

  if (Array.isArray(chapter?.clues)) chapter.clues.forEach(pushItem);
  if (Array.isArray(chapter?.fragments)) chapter.fragments.forEach(pushItem);
  if (Array.isArray(chapter?.anomalies)) chapter.anomalies.forEach(pushItem);
  if (Array.isArray(chapter?.scenes)) {
    chapter.scenes.forEach((sc) => {
      if (Array.isArray(sc?.clues)) sc.clues.forEach(pushItem);
      if (Array.isArray(sc?.details)) sc.details.forEach(pushItem);
      if (Array.isArray(sc?.anomalies)) sc.anomalies.forEach(pushItem);
    });
  }
  const bn = chapter?.branchingNarrative;
  if (bn && typeof bn === 'object') {
    if (Array.isArray(bn.opening?.details)) bn.opening.details.forEach(pushItem);
    if (Array.isArray(bn.opening?.anomalies)) bn.opening.anomalies.forEach(pushItem);
    if (bn.firstChoices && typeof bn.firstChoices === 'object') {
      Object.values(bn.firstChoices).forEach((seg) => {
        if (Array.isArray(seg?.details)) seg.details.forEach(pushItem);
        if (Array.isArray(seg?.anomalies)) seg.anomalies.forEach(pushItem);
      });
    }
  }

  const picked = [];
  for (const raw of rawList) {
    const label = compactInterceptAnchorLabel(raw);
    if (!label || label.length < 3) continue;
    // Strictly exclude Case 001A tutorial labels ("Cold Wax" / "Silver Ink" / "Silver Ledger Ink")
    if (/cold\s+(?:\w+\s+)?wax|silver\s+(?:\w+\s+)?ink/i.test(label)) continue;
    if (picked.some((existing) => areLabelsNearDuplicate(existing, label))) continue;
    picked.push(label);
    if (picked.length >= 2) break;
  }

  return picked;
}

/**
 * Pure deterministic generator for chapter-bespoke 3x3 Scene 2 Field Intercept micro-puzzles
 * (Case 001B+). Uses the chapter's real clues (never "Cold Wax" or "Silver Ink") and a
 * distinct rotated/mirrored geometry seeded from `chapter.id`, guaranteed solvable by walling
 * off `threatCells[0]`.
 */
export function buildFieldInterceptPuzzle(chapter = {}) {
  const chapterIdRaw = String(chapter?.id || chapter?.caseNumber || 'case_001_b').trim();
  const chapterKey = chapterIdRaw.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'case_001_b';
  const cleanTitle = String(chapter?.title || chapter?.caseNumber || 'District Seam')
    .replace(/[\u2014\u2013]/g, ' · ')
    .trim();

  const layoutIdx = hashSeed(`${chapterKey}|field_intercept_v1`) % FIELD_INTERCEPT_LAYOUTS.length;
  const layout = FIELD_INTERCEPT_LAYOUTS[layoutIdx];

  const extracted = collectChapterInterceptLabels(chapter);
  const startLabel = extracted[0] || 'District Seam';
  const endLabel = extracted[1] || 'Locked Exit';

  return {
    id: `field_intercept_${chapterKey}`,
    title: `FIELD INTERCEPT · ${cleanTitle}`,
    subtitle: 'Crimson advances 1→2 on your lock. Trace A → A across 1 to wall it off and bank +1 Signal Relay.',
    gridSize: 3,
    anchors: {
      start: { r: layout.start.r, c: layout.start.c, label: startLabel, glyph: 'A' },
      end: { r: layout.end.r, c: layout.end.c, label: endLabel, glyph: 'A' },
    },
    barricades: layout.barricades.map((b) => ({ r: b.r, c: b.c })),
    breach: { r: layout.breach.r, c: layout.breach.c },
    threatCells: layout.threatCells.map((t) => ({ r: t.r, c: t.c, step: t.step })),
    solutionPath: layout.solutionPath.map((p) => ({ r: p.r, c: p.c })),
    rewardType: 'relay',
    rewardLabel: '+1 SIGNAL RELAY',
  };
}




