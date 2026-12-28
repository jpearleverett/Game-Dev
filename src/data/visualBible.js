/**
 * Visual Bible — Pulp Noir Ink + Supernatural Under-Map Bleed
 *
 * Pure JS (no RN require() calls) so it is safe to import in Node Jest tests,
 * CLI art scripts, and the React Native runtime alike. Static image assets live
 * in `src/assets/comicAssets.js`.
 */

export const LOCATION_KEYS = [
  'office',
  'tullys_bar',
  'civic_archive',
  'underbridge_market',
  'fulton_exchange',
  'perrin_penthouse',
  'threshold_rain',
];

export const CAMERA_SHOTS = [
  'wide',
  'medium',
  'closeup',
  'low_angle',
  'over_shoulder',
];

export const ANOMALY_LEVELS = [
  'none',
  'subtle',
  'bleed',
  'fracture',
];

export const COMIC_STYLE_LOCK = [
  'Pulp Noir Ink graphic novel illustration in the hand-inked tradition of Will Eisner and David Mazzucchelli, set in timeless rain-soaked contemporary-noir Marden.',
  'Hand-inked India ink linework with bold expressive brushwork, rich crosshatching, deep matte charcoal shadows, aged warm newsprint highlights, and rain-slick wet asphalt reflections.',
  'Warm sodium-amber streetlamps and moody dim tungsten interiors contrasted against overcast rain-blue nocturnal shadows. Keep props, vehicles, and clothing grounded in timeless contemporary noir rather than 1940s costume drama (never add random fedoras or period-piece vintage cars unless specifically requested by the scene).',
  'CRITICAL FRAMING RULE: Pure full-bleed borderless illustration filling the entire frame edge to edge. NO comic borders, NO white margins, NO speech bubbles, NO caption boxes, NO typography, NO readable letters, NO words, NO numbers, NO watermarks anywhere in the image.',
].join(' ');

export const ANTI_LAYOUT_CLONE_RULE =
  'Match ONLY the ink brushwork, hatching, shadows, and color palette of the style reference — NEVER copy its composition, street layout, figures, or vehicles. Match character likenesses and attire strictly from the attached character reference sheets.';

export const VISUAL_CAST = {
  protagonist: {
    id: 'protagonist',
    name: 'Ray Coyle',
    description: 'Ray Coyle, a lean weathered 35-year-old private investigator with tired shadowed eyes, light stubble, and damp tousled dark hair (bareheaded, never wearing a fedora or hat), wearing a rumpled weathered olive-brown/khaki trench coat over an off-white shirt and loosened dark tie, carrying a battered pocket notebook.',
  },
  antagonist: {
    id: 'antagonist',
    name: 'Margot Perrin',
    description: 'Margot Perrin, a poised sharp-featured woman in her early 30s with sleek dark hair pinned neatly back in a low chignon/bun, high cheekbones, cool unreadable eyes, wearing a tailored long dark wool coat with a high structured collar, moving with deliberate stillness.',
  },
  other_reader: {
    id: 'other_reader',
    name: 'The Other Reader',
    description: 'The Other Reader, an uncanny mirrored figure in a dark rain-slick coat whose face stays hidden behind wet glass, deep shadow, or a turned collar, traced by thin hairline crimson and electric cyan fractures in the reflection.',
  },
  tully: {
    id: 'tully',
    name: 'Tully',
    description: 'Tully, a lean weathered 58-year-old bartender with swept silver-gray hair, rolled cream shirtsleeves, and a dark waistcoat, wiping a glass behind dark mahogany.',
  },
};

export const LOCATION_ANCHORS = {
  office: {
    key: 'office',
    label: "Ray's Office",
    setting: "A cramped third-floor private investigator's office overlooking rainy harbor cranes: rain streaming down a tall timber-framed window, a worn wooden desk with a green-shaded banker's lamp pooling warm amber light over battered steel filing cabinets, thumbtacked faded city zoning maps, and a battered typewriter.",
  },
  tullys_bar: {
    key: 'tullys_bar',
    label: "Tully's Bar",
    setting: "A dimly lit working-class harbor dive bar with scuffed mahogany counter, glowing vintage jukebox casting warm amber-red pools, wet coats hung by the door, condensation on the front window, and rain-washed street outside.",
  },
  civic_archive: {
    key: 'civic_archive',
    label: 'Marden Civic Archive',
    setting: 'A cavern of municipal records: towering steel flat-file map drawers, green-shaded brass reading lamps over long oak tables, linen-backed zoning plats unrolled beneath tall rain-streaked arched windows.',
  },
  underbridge_market: {
    key: 'underbridge_market',
    label: 'Underbridge Market',
    setting: 'A wet night market huddled beneath towering riveted steel elevated freight tracks: tarpaulins sluicing ropes of rain, strung bare tungsten bulbs swinging over stalls of strange secondhand goods, puddles glowing sodium-amber on cracked concrete.',
  },
  fulton_exchange: {
    key: 'fulton_exchange',
    label: 'Fulton Exchange',
    setting: 'An abandoned 1952 brick-and-limestone municipal exchange building at a dead end past the coastal canneries: tall soaped-over windows, rusted iron padlock on heavy recessed doors, wet cobblestones, harbor fog pressing close.',
  },
  perrin_penthouse: {
    key: 'perrin_penthouse',
    label: "Perrin's Penthouse",
    setting: 'A stark minimalist high-rise glass-and-steel penthouse high above rain-smeared harbor lights: floor-to-ceiling windows beaded with sideways rain, dark slate floors, long reflections, austere and built for watching rather than living.',
  },
  threshold_rain: {
    key: 'threshold_rain',
    label: 'Marden Street Threshold',
    setting: 'A rain-drenched coastal industrial street corner or recessed service stairwell in Marden at night: sodium streetlight halos in mist, glistening brick walls, wet concrete steps descending into shadow, impossible reflections in the puddles.',
  },
};

export const ANOMALY_BLEED_MODIFIERS = {
  none: 'Pure grounded pulp noir palette: warm amber streetlamps, dim tungsten glow, cool wet slate shadows, deep India ink blacks. No supernatural glow.',
  subtle: 'Grounded pulp noir palette with a single restrained uncanny detail: an understated cold luminous silver-cyan (#67E8F9) shimmer catching one focal object (silver ink, cold wax seal, wet etched stone, or a mismatched reflection).',
  bleed: 'Pulp noir ink palette penetrated by an eerie supernatural Under-Map bleed: delicate luminous cyan (#67E8F9) and twilight violet (#A78BFA) architectural ghost-lines and double-exposed phantom streets bleeding quietly along wet reflections, mortar seams, and puddles.',
  fracture: 'Dramatic pulp noir ink shattered by a stark supernatural Under-Map fracture: sharp electric cyan (#67E8F9) spectral geometry crossed by thin crimson (#C4565C) cracks across wet glass, doorways, or reflections as the hidden city presses through.',
};

const CAMERA_DIRECTIVES = {
  wide: 'Wide cinematic establishing composition showing full architecture, rain atmosphere, and scale.',
  medium: 'Medium cinematic comic panel framing characters from the waist up with rich environmental storytelling behind them.',
  closeup: 'Intimate tight close-up focusing sharply on hands, eyes, or a single eerie physical clue in dramatic chiaroscuro.',
  low_angle: 'Dramatic low-angle Dutch-tilt noir shot looking upward to heighten dread, architecture, and towering wet shadows.',
  over_shoulder: 'Over-the-shoulder perspective pulling the reader directly into the investigator’s line of sight toward the focal discovery.',
};

const LOCATION_ALIAS_MAP = {
  jacks_office: 'office',
  rays_office: 'office',
  murphys_bar: 'tullys_bar',
  harmon_exchange: 'fulton_exchange',
  blackwell_penthouse: 'perrin_penthouse',
};

export function normalizeLocationKey(raw) {
  const clean = String(raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (LOCATION_KEYS.includes(clean)) return clean;
  if (LOCATION_ALIAS_MAP[clean]) return LOCATION_ALIAS_MAP[clean];
  if (clean.includes('office') || clean.includes('desk')) return 'office';
  if (clean.includes('bar') || clean.includes('tully') || clean.includes('pub')) return 'tullys_bar';
  if (clean.includes('archive') || clean.includes('record') || clean.includes('library')) return 'civic_archive';
  if (clean.includes('market') || clean.includes('bridge') || clean.includes('track')) return 'underbridge_market';
  if (clean.includes('exchange') || clean.includes('fulton') || clean.includes('cannery')) return 'fulton_exchange';
  if (clean.includes('penthouse') || clean.includes('perrin') || clean.includes('tower')) return 'perrin_penthouse';
  return 'threshold_rain';
}

export function normalizeVisualBeat(raw, fallbackLocationKey = 'threshold_rain') {
  if (!raw || typeof raw !== 'object') {
    return {
      locationKey: normalizeLocationKey(fallbackLocationKey),
      camera: 'medium',
      subject: 'Rain-soaked Marden street under sodium lamps',
      action: 'Standing at the edge of an ordinary place that feels slightly wrong',
      lighting: 'Wet sodium amber reflections against deep charcoal ink shadows',
      anomalyLevel: 'subtle',
      characters: ['protagonist'],
      caption: '',
    };
  }

  const locationKey = normalizeLocationKey(raw.locationKey || fallbackLocationKey);
  const camera = CAMERA_SHOTS.includes(raw.camera) ? raw.camera : 'medium';
  const anomalyLevel = ANOMALY_LEVELS.includes(raw.anomalyLevel) ? raw.anomalyLevel : 'subtle';
  const characters = Array.isArray(raw.characters)
    ? raw.characters
        .map((c) => String(c || '').trim().toLowerCase())
        .map((c) => {
          if (c === 'jack' || c === 'ray' || c === 'coyle' || c === 'protagonist') return 'protagonist';
          if (c === 'victoria' || c === 'margot' || c === 'perrin' || c === 'antagonist') return 'antagonist';
          if (c === 'tully' || c === 'bartender') return 'tully';
          if (c.includes('other') || c.includes('foil')) return 'other_reader';
          return c;
        })
        .filter(Boolean)
        .slice(0, 3)
    : ['protagonist'];

  return {
    locationKey,
    camera,
    subject: String(raw.subject || '').trim().slice(0, 200) || LOCATION_ANCHORS[locationKey].label,
    action: String(raw.action || '').trim().slice(0, 220) || 'Quietly examining an uncanny detail in the rain',
    lighting: String(raw.lighting || '').trim().slice(0, 480) || 'Warm amber lamp glow cutting through damp charcoal shadows',
    anomalyLevel,
    characters,
    caption: String(raw.caption || '').trim().slice(0, 90),
  };
}

/**
 * Infer which bundled master reference sheet keys should anchor a Nano Banana 3 call.
 * Keeps references tight (2-4 images) for fast generation and maximum likeness fidelity.
 */
export function selectReferenceSheetKeys(visualBeat) {
  const beat = normalizeVisualBeat(visualBeat);
  const refs = ['style'];
  const chars = new Set(beat.characters || []);

  if (chars.has('protagonist')) refs.push('protagonist');
  if (chars.has('antagonist')) refs.push('antagonist');

  const motifText = `${beat.subject} ${beat.action} ${beat.lighting}`.toLowerCase();
  const needsMotifs = chars.has('other_reader')
    || beat.anomalyLevel === 'bleed'
    || beat.anomalyLevel === 'fracture'
    || /\b(seal|wax|glyph|symbol|ink|envelope|map|threshold|mirror|reflection|silver|door)\b/.test(motifText);
  if (needsMotifs && !refs.includes('motifs')) refs.push('motifs');

  return refs;
}

/**
 * Assemble the complete Nano Banana 3 illustration prompt from a structured visualBeat.
 */
export function buildComicPanelPrompt(visualBeat, { chapter = 1, foilPresence = 0 } = {}) {
  const beat = normalizeVisualBeat(visualBeat);
  const location = LOCATION_ANCHORS[beat.locationKey] || LOCATION_ANCHORS.threshold_rain;
  const effectiveAnomaly = foilPresence >= 2 && beat.anomalyLevel === 'bleed'
    ? 'fracture'
    : beat.anomalyLevel;

  const chars = new Set(beat.characters || []);
  const beatNarrativeText = `${beat.subject} ${beat.action} ${beat.caption}`;
  if (!chars.has('tully') && beat.locationKey === 'tullys_bar' && /\b(?:tully|bartender)\b/i.test(beatNarrativeText)) {
    chars.add('tully');
  }
  const castLines = Array.from(chars)
    .map((c) => VISUAL_CAST[c]?.description)
    .filter(Boolean);

  const sections = [
    COMIC_STYLE_LOCK,
    ANTI_LAYOUT_CLONE_RULE,
    `SHOT & FRAMING: ${CAMERA_DIRECTIVES[beat.camera] || CAMERA_DIRECTIVES.medium}`,
    `SETTING (${location.label}): ${location.setting}`,
    castLines.length > 0 ? `CHARACTERS IN FRAME: ${castLines.join(' ')}` : 'CHARACTERS IN FRAME: Environmental still-life or atmospheric empty scene with no close-up faces.',
    chars.has('other_reader')
      ? 'THE OTHER READER RULE: Keep The Other Reader obscured behind rain-streaked glass, turned coat collar, or split reflection with hairline crimson-cyan fractures — never depict a clear unobstructed face.'
      : null,
    `SUBJECT: ${beat.subject}.`,
    `ACTION / MOMENT: ${beat.action}.`,
    `LIGHTING: ${beat.lighting}.`,
    `COLOR & SUPERNATURAL BLEED: ${ANOMALY_BLEED_MODIFIERS[effectiveAnomaly] || ANOMALY_BLEED_MODIFIERS.subtle}`,
    chapter >= 8
      ? 'LATE-STORY ATMOSPHERE: Heightened chiaroscuro contrast, heavier rain, deeper ink shadows.'
      : null,
    'STRICT NEGATIVE CONSTRAINTS: Zero text, zero words, zero readable letters, zero street-sign lettering, zero caption boxes, zero speech balloons, zero comic panel borders, zero signatures, zero watermarks.',
  ].filter(Boolean);

  return sections.join('\n');
}

export default {
  LOCATION_KEYS,
  CAMERA_SHOTS,
  ANOMALY_LEVELS,
  COMIC_STYLE_LOCK,
  ANTI_LAYOUT_CLONE_RULE,
  VISUAL_CAST,
  LOCATION_ANCHORS,
  ANOMALY_BLEED_MODIFIERS,
  normalizeLocationKey,
  normalizeVisualBeat,
  selectReferenceSheetKeys,
  buildComicPanelPrompt,
};
