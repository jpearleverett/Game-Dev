/**
 * Story Generation Service - Advanced Version
 *
 * Handles dynamic story generation using LLM for chapters 2-12.
 * Implements advanced prompting techniques:
 * - RAG (Retrieval Augmented Generation) with story bible grounding
 * - Few-shot learning with example passages
 * - Smart context windowing for token efficiency
 * - Consistency verification and self-checking
 * - Structured output parsing with validation
 */

import { lifecycleMethods } from './storyGeneration/lifecycle';
import { tokenUsageMethods } from './storyGeneration/tokenUsage';
import { personalityMethods } from './storyGeneration/personality';
import { storyArcMethods } from './storyGeneration/storyArc';
import { decisionConsequenceMethods } from './storyGeneration/decisionConsequences';
import { contextMethods } from './storyGeneration/context';
import { promptAssemblyMethods } from './storyGeneration/promptAssembly';
import { threadMethods } from './storyGeneration/threads';
import { generationMethods } from './storyGeneration/generation';
import { validationMethods } from './storyGeneration/validation';
import {
  getStoryEntry,
  updateGeneratedCache,
  normalizeStoryPathKey,
  isDynamicChapter,
} from '../data/storyContent';
import {
  getGeneratedEntry,
  saveGeneratedChapter,
  flushPendingWrites,
} from '../storage/generatedStoryStorage';
import { confirmedNodes } from '../data/underMap';

const BRANCH_CAST_SPECS = [
  { name: 'Benny', pattern: /\bBenny\b/i },
  { name: 'Tully', pattern: /\bTully(?:'s|\u2019s)?\b/i },
  { name: 'Sal Petrosian', pattern: /\b(?:Sal\s+Petrosian|Petrosian|Sal)\b/i },
  { name: 'Margot Perrin', pattern: /\b(?:Margot\s+Perrin|Margot|Perrin)\b/i },
];

/**
 * Derive which characters actually appeared in the player's realized prior prose
 * versus canonical/optional contacts NOT yet encountered on this player's branch.
 */
export function extractIntroducedCharacters(previousChapters = []) {
  const chapters = Array.isArray(previousChapters) ? previousChapters : [];
  const realizedText = chapters
    .map((ch) => (ch && typeof ch.narrative === 'string' ? ch.narrative : ''))
    .filter(Boolean)
    .join('\n\n');

  const introduced = ['Ray Coyle'];
  const unintroduced = [];

  for (const spec of BRANCH_CAST_SPECS) {
    if (realizedText && spec.pattern.test(realizedText)) {
      introduced.push(spec.name);
    } else {
      unintroduced.push(spec.name);
    }
  }

  return { introduced, unintroduced };
}

function caseOrderScore(caseNumber) {
  if (!caseNumber) return 0;
  const raw = String(caseNumber).trim().toUpperCase();
  const ch = parseInt(raw.slice(0, 3), 10) || 0;
  const sub = ({ A: 1, B: 2, C: 3 }[raw.slice(3, 4)]) || 0;
  return ch * 10 + sub;
}

/**
 * Select the most recently mapped confirmed truths (prioritizing newest case/subchapter
 * such as 001B over 001A, and newest connection/node timestamps) for Part C callbacks.
 */
export function selectNewestMappedTruths(underMap, limit = 3) {
  const nodes = confirmedNodes(underMap);
  if (!nodes.length) return [];

  const fragments = Array.isArray(underMap?.fragments) ? underMap.fragments : [];
  const connections = Array.isArray(underMap?.connections) ? underMap.connections : [];
  const fragById = new Map(fragments.map((f) => [f.id, f]));
  const connByNodeId = new Map();
  connections.forEach((c, idx) => {
    if (!c?.relationId) return;
    const nodeId = `node_${c.relationId}`;
    if (!connByNodeId.has(nodeId)) {
      connByNodeId.set(nodeId, { conn: c, idx });
    }
  });

  const scored = nodes.map((node, idx) => {
    const connEntry = connByNodeId.get(node.id);
    const conn = connEntry?.conn || null;
    const fragA = conn?.a ? fragById.get(conn.a) : null;
    const fragB = conn?.b ? fragById.get(conn.b) : null;
    const maxCaseScore = Math.max(
      caseOrderScore(node.caseNumber),
      caseOrderScore(fragA?.lastCaseNumber || fragA?.caseNumber),
      caseOrderScore(fragB?.lastCaseNumber || fragB?.caseNumber),
    );
    const ts = Date.parse(node.at || conn?.at || '') || 0;
    return { node, idx, maxCaseScore, ts };
  });

  scored.sort((a, b) => {
    if (b.maxCaseScore !== a.maxCaseScore) return b.maxCaseScore - a.maxCaseScore;
    if (b.ts !== a.ts) return b.ts - a.ts;
    return a.idx - b.idx;
  });

  return scored.slice(0, Math.max(1, limit)).map((item) => item.node);
}

function attachPanelImageToEntry(entry, nodeKey, imageUri) {
  if (!entry || typeof entry !== 'object' || !imageUri) return entry;
  const nk = String(nodeKey || 'opening').trim() || 'opening';
  const sceneImages = {
    ...(entry.sceneImages && typeof entry.sceneImages === 'object' ? entry.sceneImages : {}),
    [nk]: imageUri,
  };

  let branchingNarrative = entry.branchingNarrative;
  if (branchingNarrative && typeof branchingNarrative === 'object') {
    if (nk === 'opening' && branchingNarrative.opening) {
      branchingNarrative = {
        ...branchingNarrative,
        opening: {
          ...branchingNarrative.opening,
          panelImage: imageUri,
          panelImageUrl: imageUri,
        },
      };
    } else if (/^1[ABC]$/i.test(nk) && Array.isArray(branchingNarrative.firstChoice?.options)) {
      const targetKey = nk.toUpperCase();
      branchingNarrative = {
        ...branchingNarrative,
        firstChoice: {
          ...branchingNarrative.firstChoice,
          options: branchingNarrative.firstChoice.options.map((opt) => (
            String(opt?.key || '').toUpperCase() === targetKey
              ? { ...opt, panelImage: imageUri, panelImageUrl: imageUri }
              : opt
          )),
        },
      };
    } else if (Array.isArray(branchingNarrative.secondChoices)) {
      const targetKey = nk.toUpperCase();
      branchingNarrative = {
        ...branchingNarrative,
        secondChoices: branchingNarrative.secondChoices.map((sc) => ({
          ...sc,
          options: (sc?.options || []).map((opt) => (
            String(opt?.key || '').toUpperCase() === targetKey
              ? { ...opt, panelImage: imageUri, panelImageUrl: imageUri }
              : opt
          )),
        })),
      };
    }
  }

  const prevMs = entry.generatedAt ? Date.parse(entry.generatedAt) : 0;
  const nextGeneratedAt = new Date(Math.max(Date.now(), (Number.isFinite(prevMs) ? prevMs : 0) + 1)).toISOString();

  return {
    ...entry,
    ...(nk === 'opening' ? { panelImage: imageUri, panelImageUrl: imageUri } : {}),
    sceneImages,
    branchingNarrative,
    generatedAt: nextGeneratedAt,
  };
}

function readPanelImageFromEntry(entry, nodeKey = 'opening') {
  if (!entry || typeof entry !== 'object') return null;
  const nk = String(nodeKey || 'opening').trim() || 'opening';
  const fromMap = entry.sceneImages?.[nk];
  if (typeof fromMap === 'string' && fromMap.trim()) return fromMap;

  const bn = entry.branchingNarrative;
  if (nk === 'opening') {
    const uri = bn?.opening?.panelImage || bn?.opening?.panelImageUrl || entry.panelImage || entry.panelImageUrl;
    return typeof uri === 'string' && uri.trim() ? uri : null;
  }
  const upper = nk.toUpperCase();
  if (/^1[ABC]$/.test(upper) && Array.isArray(bn?.firstChoice?.options)) {
    const opt = bn.firstChoice.options.find((o) => String(o?.key || '').toUpperCase() === upper);
    const uri = opt?.panelImage || opt?.panelImageUrl;
    if (typeof uri === 'string' && uri.trim()) return uri;
  }
  if (Array.isArray(bn?.secondChoices)) {
    for (const sc of bn.secondChoices) {
      const opt = (sc?.options || []).find((o) => String(o?.key || '').toUpperCase() === upper);
      const uri = opt?.panelImage || opt?.panelImageUrl;
      if (typeof uri === 'string' && uri.trim()) return uri;
    }
  }
  return null;
}

const EXTERIOR_KEYS = new Set(['threshold_rain', 'underbridge_market']);
const EXPLICIT_EXTERIOR_CAPTION_RE = /\b(?:street|alley|curb|dock|pier|wharf|harbor|rainstorm|sidewalk|viaduct|bridge|crosswalk|loading\s+dock|empty\s+lot|stoop)\b/i;
const FULTON_THRESHOLD_PROSE_RE = /\b(?:fulton\s+exchange|cellar\s+stairs|iron\s+gate|back\s+alley|empty\s+lot|front\s+stoop|padlocked\s+doors|limestone\s+steps)\b/i;
const TULLY_OR_CELLAR_PROSE_RE = /\b(?:tully(?:'s|\u2019s)?(?:\s+bar|\s+cellar)?|cellar\s+hatch|beer\s+taps|mahogany\s+counter|keg\s+foam|barstool|behind\s+the\s+bar|taproom|back\s+booth)\b/i;
const ARCHIVE_CAPTION_RE = /\b(?:marden\s+)?(?:civic\s+archive|records\s+annex|records\s+office)\b/i;
const DEPARTURE_CLAUSE_RE = /\b(?:(?:the\s+)?stairs\s+down\s+from|(?:coming|came|stepped|walked)\s+down\s+from|leaving|left|departed|exited|drove\s+from|walked\s+(?:out\s+of|away\s+from)|recalled\s+from|remembered\s+from|pulled\s+from|past|above|below|outside\s+of)\s+(?:the\s+)?(?:ray(?:'s|\u2019s)?\s+|his\s+)?(?:third-floor\s+)?(?:office|marden\s+civic\s+archive|civic\s+archive|records\s+annex|records\s+office|archive|tully(?:'s|\u2019s)?(?:\s+bar)?|fulton\s+exchange)\b/gi;
const INDOOR_RULES = [
  { key: 'tullys_bar', re: /\b(?:tully(?:'s|\u2019s)?|cellar\s+hatch|beer\s+taps|mahogany\s+counter|keg\s+foam|taproom|back\s+booth|cellar|basement|booth|tavern|barstool|barroom|whiskey|backroom)\b/i },
  { key: 'fulton_exchange', re: /\b(?:fulton\s+exchange|fulton\b|graphite\s+rubbing|front\s+jamb|door\s+jamb|jamb|lintel|doorway|brass\s+hinge|interior\s+door|hallway|stairwell|corridor|back\s+hall|lobby)\b/i },
  { key: 'office', re: /\b(?:ray(?:'s|\u2019s)?\s+office|his\s+office|office|desk|blotter|typewriter|third-floor|cabinet|venetian\s+blind)\b/i },
  { key: 'perrin_penthouse', re: /\b(?:penthouse|high-rise|twelfth-floor|glass\s+suite|slate\s+floor)\b/i },
  { key: 'civic_archive', re: /\b(?:civic\s+archive|records\s+annex|records\s+office|archive|microfilm|plat\s+room|reading\s+room|survey\s+drawer|vault|filing)\b/i },
];

const OFF_SCREEN_PROP_RE = /(?:,\s*)?\b(?:(?:a\s+|the\s+|muffled\s+|faint\s+|distant\s+|hum(?:ming)?\s+of\s+(?:a\s+|the\s+)?)?(?:jukebox|music|bass|voices?|chatter|neon|traffic|rain|footsteps|barroom|tavern|bar)\s+(?:from\s+)?(?:below\s+the\s+floorboards|beneath\s+the\s+floorboards|through\s+the\s+floor(?:boards)?|downstairs|upstairs|next\s+door|from\s+the\s+street\s+below|from\s+the\s+bar\s+below|from\s+below|below)|(?:below\s+the\s+floorboards|beneath\s+the\s+floorboards|from\s+the\s+street\s+below|from\s+the\s+bar\s+below|jukebox\s+below|jukebox\s+downstairs|muffled\s+jukebox|downstairs\s+jukebox|next\s+door|upstairs|downstairs)\b[^.,;]*)/gi;

/**
 * Strip downstairs / upstairs / off-screen sensory references ("below the floorboards",
 * "downstairs", "next door", "from the street below", "jukebox below") from visualBeat
 * subject/action/lighting so image generation never draws off-screen props inside the room.
 */
export function stripOffScreenPropsFromVisualBeat(visualBeat) {
  if (!visualBeat || typeof visualBeat !== 'object') return visualBeat;
  const cleanField = (val) => {
    if (typeof val !== 'string' || !val.trim()) return val;
    const stripped = val
      .replace(OFF_SCREEN_PROP_RE, ' ')
      .replace(/\s*,\s*,+/g, ',')
      .replace(/\s+([.,;:])/g, '$1')
      .replace(/^[\s,;]+|[\s,;]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return stripped || val;
  };
  const nextSubject = cleanField(visualBeat.subject);
  const nextAction = cleanField(visualBeat.action);
  const nextLighting = String(visualBeat.lighting || '').includes('SINGLE COHERENT LOCATION ONLY')
    ? visualBeat.lighting
    : cleanField(visualBeat.lighting);
  if (
    nextSubject === visualBeat.subject
    && nextAction === visualBeat.action
    && nextLighting === visualBeat.lighting
  ) {
    return visualBeat;
  }
  return {
    ...visualBeat,
    ...(visualBeat.subject !== undefined ? { subject: nextSubject } : {}),
    ...(visualBeat.action !== undefined ? { action: nextAction } : {}),
    ...(visualBeat.lighting !== undefined ? { lighting: nextLighting } : {}),
  };
}

const OFFICE_CONTEXT_RE = /\b(?:above\s+tully(?:'s|\u2019s)?(?:\s+bar)?|ray(?:'s|\u2019s)?\s+office|coyle(?:'s|\u2019s)?\s+office|third-floor\s+office)\b/i;
const ABOVE_TULLY_MENTION_RE = /\b(?:(?:his\s+|ray(?:'s|\u2019s)?\s+)?(?:third-floor\s+)?office\s+)?above\s+tully(?:'s|\u2019s)?(?:\s+bar)?\b|\btully(?:'s|\u2019s)?\s+bar\b/gi;
const NAMED_STREET_RE = /\b((?:Callow|Tanner|Acheron|Grafton|Cutler|Pell|Corliss|Mercer|Harbor|Canal|Foundry|Station|Fulton)\s+(?:Street|Avenue|Row|Lane|Road|Way|Wharf))\b/;
const OFFICE_ART_REPLACEMENT =
  "Ray Coyle's cramped third-floor detective office overlooking rainy harbor cranes, wooden desk with green banker's lamp";
const OFFICE_NEGATIVE_DIRECTIVE =
  "Ray Coyle's cramped third-floor detective office overlooking rainy harbor cranes, wooden desk with green banker's lamp. STRICTLY NO barroom, NO bar counter, NO tavern stools, NO jukebox, NO extra floating hands or cropped limbs near bottom edges.";

/**
 * Whenever a visualBeat is set in Ray's office (including "ABOVE TULLY'S BAR"),
 * strip/replace any "Tully's Bar" mention from subject/action/lighting and enforce
 * strict office-only framing so Nano Banana 3 never renders a barroom or floating edge hands.
 */
export function sanitizeOfficeArtBeat(visualBeat) {
  if (!visualBeat || typeof visualBeat !== 'object') return visualBeat;
  const loc = String(visualBeat.locationKey || '').trim().toLowerCase();
  const combined = `${visualBeat.caption || ''} ${visualBeat.subject || ''} ${visualBeat.action || ''}`;
  const isOfficeScene = loc === 'office' || OFFICE_CONTEXT_RE.test(combined);
  if (!isOfficeScene) return visualBeat;

  const replaceBarRef = (val) => {
    if (typeof val !== 'string' || !val.trim()) return val;
    return val
      .replace(ABOVE_TULLY_MENTION_RE, OFFICE_ART_REPLACEMENT)
      .replace(/\s{2,}/g, ' ')
      .trim();
  };

  const nextSubject = replaceBarRef(visualBeat.subject);
  const nextAction = replaceBarRef(visualBeat.action);
  const baseLighting = String(visualBeat.lighting || '').includes('STRICTLY NO barroom')
    ? String(visualBeat.lighting || '').trim()
    : replaceBarRef(visualBeat.lighting);
  const nextLighting = baseLighting && baseLighting.includes('STRICTLY NO barroom')
    ? baseLighting
    : baseLighting
      ? `${baseLighting}. ${OFFICE_NEGATIVE_DIRECTIVE}`
      : OFFICE_NEGATIVE_DIRECTIVE;

  return {
    ...visualBeat,
    locationKey: 'office',
    ...(visualBeat.subject !== undefined ? { subject: nextSubject } : {}),
    ...(visualBeat.action !== undefined ? { action: nextAction } : {}),
    lighting: nextLighting,
  };
}

const WAX_SEAL_MENTION_RE = /\b(?:wax(?:\s+seal)?|sealed?\s+envelope|black\s+envelope|eye-compass|envelope)\b/i;
const WAX_SEAL_COLOR_DIRECTIVE =
  'Prop color canon: dark crimson-red eye-compass wax seal (NEVER blue, gray, or purple wax).';

/**
 * Whenever a visualBeat depicts an envelope or wax seal, enforce canonical dark crimson-red
 * eye-compass wax seal color so Nano Banana 3 never renders blue/gray/purple wax.
 */
export function enforceWaxSealColorDirective(visualBeat) {
  if (!visualBeat || typeof visualBeat !== 'object') return visualBeat;
  const combined = `${visualBeat.caption || ''} ${visualBeat.subject || ''} ${visualBeat.action || ''} ${visualBeat.lighting || ''}`;
  if (!WAX_SEAL_MENTION_RE.test(combined)) return visualBeat;
  const lighting = String(visualBeat.lighting || '').trim();
  if (lighting.includes('dark crimson-red eye-compass wax seal')) return visualBeat;
  return {
    ...visualBeat,
    lighting: lighting ? `${lighting}. ${WAX_SEAL_COLOR_DIRECTIVE}` : WAX_SEAL_COLOR_DIRECTIVE,
  };
}

const COHERENT_LOCATION_DIRECTIVE =
  "SINGLE COHERENT LOCATION ONLY matching the exact caption venue and time of day. Draw ONLY physical props inside the current room; NEVER draw off-screen or downstairs items mentioned in passing (never put an office desk inside a bar, never put a downstairs jukebox inside Ray's upstairs office, never put archive filing cabinets inside a cellar or street, NO extra floating hands or cropped limbs near bottom edges, and never spoil later rooms or unseen characters). Upper framing: keep all character heads and faces cleanly below the top 18% of the frame, never cropped at the top edge.";

/**
 * Extract the latest explicit clock timestamp ("H:MM AM/PM") from a chapter object or prose block.
 */
export function extractLastTimestamp(previousChapters = []) {
  const list = Array.isArray(previousChapters) ? previousChapters : [previousChapters];
  const TIME_RE = /\b(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)\b/gi;
  let lastMatch = null;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const ch = list[i];
    if (!ch) continue;
    const sources = typeof ch === 'string'
      ? [ch]
      : [
        ch?.branchingNarrative?.secondChoices?.map((sc) => (sc?.options || []).map((o) => o?.visualBeat?.caption || '').join(' ')).join(' '),
        ch?.branchingNarrative?.firstChoice?.options?.map((o) => o?.visualBeat?.caption || '').join(' '),
        ch?.branchingNarrative?.opening?.visualBeat?.caption,
        ch?.narrative,
        ch?.previously,
      ];
    for (const src of sources) {
      if (typeof src !== 'string' || !src) continue;
      let m;
      TIME_RE.lastIndex = 0;
      while ((m = TIME_RE.exec(src)) !== null) {
        lastMatch = `${parseInt(m[1], 10)}:${m[2]} ${m[3].toUpperCase()}`;
      }
      if (lastMatch) return lastMatch;
    }
  }
  return null;
}

/**
 * Extract explicit architectural/directional cues (stairs sloping DOWN into cellar,
 * stairs going UP, floorboard hatch) from preceding prose for MANDATORY COMPOSITION.
 */
export function extractSpatialDirectionCue(text) {
  const src = String(text || '');
  if (!src.trim()) return null;
  if (/\b(?:stairs?|steps?|stairwell)\s+(?:sloping|leading|descending|dropping|going|running)\s+down\b|\bdown\s+(?:the\s+)?(?:cellar|basement)\s+(?:stairs?|steps?)\b|\bdown\s+into\s+(?:a|the)\s+(?:dark\s+)?(?:cellar|basement|vault)\b/i.test(src)) {
    return 'stairs sloping DOWN into a dark cellar/basement';
  }
  if (/\b(?:stairs?|steps?|stairwell)\s+(?:leading|climbing|going|running)\s+up\b|\bup\s+(?:the\s+)?(?:narrow\s+)?(?:stairs?|steps?)\b/i.test(src)) {
    return 'narrow stairs climbing UP toward an upper landing';
  }
  if (/\b(?:floorboard\s+hatch|cellar\s+hatch|trapdoor|hatch\s+in\s+the\s+floor)\b/i.test(src)) {
    return 'wooden floorboard cellar hatch set flush into the floor';
  }
  return null;
}

/**
 * Append the single-coherent-location, in-room-only, anti-barroom-office, wax-seal-color,
 * top-18% headroom, optional MANDATORY COMPOSITION spatial cue & non-spoiler directive cleanly
 * to a visualBeat before sending it to Nano Banana 3 image generation.
 */
export function withCoherentLocationDirective(visualBeat, { spatialCue = null } = {}) {
  if (!visualBeat || typeof visualBeat !== 'object') return visualBeat;
  const applySpatial = (beat) => {
    const cue = String(spatialCue || '').trim();
    if (!cue) return beat;
    const lighting = String(beat.lighting || '').trim();
    if (lighting.includes('MANDATORY COMPOSITION:')) return beat;
    return {
      ...beat,
      lighting: lighting ? `${lighting}. MANDATORY COMPOSITION: ${cue}.` : `MANDATORY COMPOSITION: ${cue}.`,
    };
  };
  const rawLighting = String(visualBeat.lighting || '').trim();
  if (rawLighting.includes('SINGLE COHERENT LOCATION ONLY')) {
    return applySpatial(enforceWaxSealColorDirective(visualBeat));
  }
  const officeSafe = enforceWaxSealColorDirective(
    sanitizeOfficeArtBeat(stripOffScreenPropsFromVisualBeat(visualBeat)),
  );
  const lighting = String(officeSafe.lighting || '').trim();
  return applySpatial({
    ...officeSafe,
    lighting: lighting ? `${lighting}. ${COHERENT_LOCATION_DIRECTIVE}` : COHERENT_LOCATION_DIRECTIVE,
  });
}

/**
 * Resolve a visualBeat's locationKey, caption, and visible characters faithfully to the scene's active setting:
 * - Strips off-screen / downstairs sensory props and prevents ABOVE TULLY'S BAR barroom bleed.
 * - Trusts explicit caption venues FIRST (TULLY'S, CELLAR, HATCH, FULTON EXCHANGE, STOOP,
 *   STREET, GATE, ALLEY, ARCHIVE, OFFICE) so departure phrases ("stairs down from Ray's office")
 *   NEVER hijack exterior Fulton streets, Tully's Bar, or cellar hatches.
 * - Prevents Callow Street / named street scenes, Fulton Exchange cellar stairs / stoop / alley,
 *   or Tully's cellar hatch from ever being mislabeled "MARDEN CIVIC ARCHIVE" or "RAY'S OFFICE".
 * - Prevents opening panel art from spoiling an unintroduced character (e.g. Margot Perrin)
 *   who has not appeared in the opening paragraph yet.
 */
export function ensureIndoorVisualBeat(visualBeat, openingProse = '') {
  if (!visualBeat || typeof visualBeat !== 'object') return visualBeat;
  visualBeat = stripOffScreenPropsFromVisualBeat(visualBeat);
  const caption = String(visualBeat.caption || '').trim();
  const paragraphs = typeof openingProse === 'string'
    ? openingProse.trim().split(/\n\s*\n/).filter(Boolean)
    : [];
  const para1 = paragraphs[0] || '';
  const rawProseHead = paragraphs.slice(0, 2).join(' ').slice(0, 420);
  // Strip departure/origin phrases ("stairs down from Ray's third-floor office", "left his office", "drove from the archive")
  const proseHead = rawProseHead.replace(DEPARTURE_CLAUSE_RE, ' ').replace(/\s{2,}/g, ' ').trim();

  // Strip unintroduced antagonist from visualBeat.characters if paragraph 1 never mentions her
  let baseBeat = visualBeat;
  if (
    para1
    && Array.isArray(visualBeat.characters)
    && visualBeat.characters.includes('antagonist')
    && !/\b(?:margot|perrin)\b/i.test(para1)
  ) {
    baseBeat = {
      ...visualBeat,
      characters: visualBeat.characters.filter((c) => c !== 'antagonist'),
    };
  }
  visualBeat = baseBeat;

  // Step 1: If opening prose places Ray on a named exterior street (e.g. Callow Street),
  // at Tully's Bar / cellar hatch, or at Fulton Exchange's cellar stairs / stoop / alley / gate
  // (without entering Civic Archive), NEVER let it stay mislabeled as "MARDEN CIVIC ARCHIVE".
  const inCivicArchiveExplicit = /\b(?:entered|stepped\s+into|inside|basement\s+of|reading\s+room\s+of)\s+(?:the\s+)?(?:marden\s+)?(?:civic\s+archive|records\s+annex|records\s+office)\b/i.test(proseHead);
  if (
    proseHead
    && !inCivicArchiveExplicit
    && (String(visualBeat.locationKey || '').toLowerCase() === 'civic_archive' || ARCHIVE_CAPTION_RE.test(caption))
  ) {
    const streetMatch = para1.replace(DEPARTURE_CLAUSE_RE, ' ').match(NAMED_STREET_RE);
    if (streetMatch && !/\b(?:civic\s+archive|records\s+annex|records\s+office)\b/i.test(para1.replace(DEPARTURE_CLAUSE_RE, ' '))) {
      const streetUpper = streetMatch[1].toUpperCase();
      let nextCaption = caption;
      if (ARCHIVE_CAPTION_RE.test(caption)) {
        const tsPrefix = caption.match(/^(\d{1,2}:\d{2}\s*(?:AM|PM)\s*,\s*)/i);
        nextCaption = tsPrefix ? `${tsPrefix[1]}${streetUpper}` : caption.replace(ARCHIVE_CAPTION_RE, streetUpper);
      }
      return { ...visualBeat, locationKey: 'threshold_rain', caption: nextCaption };
    }
    if (TULLY_OR_CELLAR_PROSE_RE.test(proseHead) && !/\bfulton\s+exchange\b/i.test(proseHead)) {
      const targetDisplay = /\bcellar|hatch|basement\b/i.test(proseHead) ? "TULLY'S CELLAR" : "TULLY'S BAR";
      let nextCaption = caption;
      if (ARCHIVE_CAPTION_RE.test(caption)) {
        const tsPrefix = caption.match(/^(\d{1,2}:\d{2}\s*(?:AM|PM)\s*,\s*)/i);
        nextCaption = tsPrefix ? `${tsPrefix[1]}${targetDisplay}` : caption.replace(ARCHIVE_CAPTION_RE, targetDisplay);
      }
      return { ...visualBeat, locationKey: 'tullys_bar', caption: nextCaption };
    }
    if (FULTON_THRESHOLD_PROSE_RE.test(proseHead)) {
      const isFulton = /\bfulton\s+exchange\b/i.test(proseHead);
      const targetKey = isFulton ? 'fulton_exchange' : (/\b(?:cellar|basement|tully)\b/i.test(proseHead) ? 'tullys_bar' : 'fulton_exchange');
      const targetDisplay = isFulton ? 'FULTON EXCHANGE' : 'FULTON CELLAR STAIRS';
      let nextCaption = caption;
      if (ARCHIVE_CAPTION_RE.test(caption)) {
        const tsPrefix = caption.match(/^(\d{1,2}:\d{2}\s*(?:AM|PM)\s*,\s*)/i);
        nextCaption = tsPrefix ? `${tsPrefix[1]}${targetDisplay}` : caption.replace(ARCHIVE_CAPTION_RE, targetDisplay);
      }
      return { ...visualBeat, locationKey: targetKey, caption: nextCaption };
    }
  }

  // Step 2: Trust an explicit caption venue FIRST (checking "ABOVE TULLY'S BAR" as Ray's office
  // BEFORE generic "TULLY'S" so Ray's upstairs office never pulls Tully's Bar artwork).
  if (caption) {
    if (OFFICE_CONTEXT_RE.test(caption)) {
      return sanitizeOfficeArtBeat({ ...visualBeat, locationKey: 'office' });
    }
    if (/\btully(?:'s|\u2019s)?\b|\bcellar\s+hatch\b|\bbeer\s+taps\b|\bmahogany\s+counter\b|\bkeg\s+foam\b|\btaproom\b|\bback\s+booth\b|\bbarroom\b/i.test(caption)) {
      return visualBeat.locationKey === 'tullys_bar' ? visualBeat : { ...visualBeat, locationKey: 'tullys_bar' };
    }
    if (/\bfulton(?:\s+exchange)?\b|\bgraphite\s+rubbing\b|\bfront\s+jamb\b/i.test(caption)) {
      return visualBeat.locationKey === 'fulton_exchange' ? visualBeat : { ...visualBeat, locationKey: 'fulton_exchange' };
    }
    if (/\bunderbridge(?:\s+market)?\b/i.test(caption)) {
      return visualBeat.locationKey === 'underbridge_market' ? visualBeat : { ...visualBeat, locationKey: 'underbridge_market' };
    }
    if (/\bpenthouse\b/i.test(caption)) {
      return visualBeat.locationKey === 'perrin_penthouse' ? visualBeat : { ...visualBeat, locationKey: 'perrin_penthouse' };
    }
    if (EXPLICIT_EXTERIOR_CAPTION_RE.test(caption)) {
      return visualBeat.locationKey === 'threshold_rain' ? visualBeat : { ...visualBeat, locationKey: 'threshold_rain' };
    }
  }

  // Step 3: For generic exterior plates whose caption/subject describes an indoor spot
  // (without an exterior street caption), route cleanly to the matching indoor plate.
  const loc = String(visualBeat.locationKey || '').trim().toLowerCase();
  if (loc && !EXTERIOR_KEYS.has(loc)) {
    return loc === 'office' ? sanitizeOfficeArtBeat(visualBeat) : visualBeat;
  }

  const probe = `${caption} ${visualBeat.subject || ''} ${visualBeat.action || ''}`
    .replace(DEPARTURE_CLAUSE_RE, ' ')
    .trim();
  if (!probe) return visualBeat;

  for (const rule of INDOOR_RULES) {
    if (rule.re.test(probe)) {
      return {
        ...visualBeat,
        locationKey: rule.key,
      };
    }
  }
  return visualBeat;
}

/**
 * Strip Scene 1 spoilers from a generated chapter's `previously` field so it summarizes
 * ONLY completed prior parts (never previewing unread clues or discoveries from this scene).
 */
export function sanitizePreviouslyRecap(entry, { underMap = null } = {}) {
  if (!entry || typeof entry !== 'object') return '';
  const rawPrev = typeof entry.previously === 'string' ? entry.previously.trim() : '';
  if (!rawPrev) return '';

  const prevLower = rawPrev.toLowerCase();
  const heldLabels = new Set(
    (Array.isArray(underMap?.fragments) ? underMap.fragments : [])
      .map((f) => String(f?.label || '').trim().toLowerCase())
      .filter(Boolean),
  );

  // Gather brand-new unread clues introduced for the first time in this scene.
  const newClues = [];
  (Array.isArray(entry.fragments) ? entry.fragments : []).forEach((f) => {
    const label = String(f?.label || '').trim();
    const phrase = String(f?.phrase || '').trim();
    if (label.length >= 6 && !heldLabels.has(label.toLowerCase())) newClues.push(label.toLowerCase());
    if (phrase.length >= 8 && !heldLabels.has(phrase.toLowerCase())) newClues.push(phrase.toLowerCase());
  });
  (Array.isArray(entry.branchingNarrative?.opening?.details) ? entry.branchingNarrative.opening.details : []).forEach((d) => {
    const card = String(d?.evidenceCard || '').trim();
    const phrase = String(d?.phrase || '').trim();
    if (card.length >= 6 && !heldLabels.has(card.toLowerCase())) newClues.push(card.toLowerCase());
    if (phrase.length >= 8 && !heldLabels.has(phrase.toLowerCase())) newClues.push(phrase.toLowerCase());
  });

  const titleLower = String(entry.title || '').trim().toLowerCase();
  const mentionsNewClue = newClues.some((c) => prevLower.includes(c));
  const mentionsOwnTitle = titleLower.length >= 6 && prevLower.includes(titleLower);
  const forwardSpoiler = /\b(?:tonight\s+ray\s+(?:will|discovers|uncovers|finds)|in\s+this\s+(?:chapter|scene)|next\s+ray\s+will)\b/i.test(rawPrev);

  // Also reject factual contradictions against confirmed mapped truths (e.g. claiming
  // a sheet was "never torn out" / "still intact" when a mapped truth states it was cut/missing).
  const priorTruthText = confirmedNodes(underMap)
    .map((n) => String(n?.revelation || n?.label || '').toLowerCase())
    .join(' ');
  const contradictsCutOrMissing = Boolean(
    priorTruthText
    && /\b(?:razor|cut\s+out|torn\s+out|sliced|excised|missing\s+sheet|missing\s+1953)\b/i.test(priorTruthText)
    && /\b(?:never\s+(?:torn|cut|removed|missing)|still\s+intact|remained\s+intact|untouched\s+in\s+the\s+binder)\b/i.test(rawPrev),
  );

  if (!mentionsNewClue && !mentionsOwnTitle && !forwardSpoiler && !contradictsCutOrMissing) {
    return rawPrev;
  }

  // Replace spoiled or contradictory recap cleanly with the player's latest confirmed prior mapped truth (or omit).
  const newest = selectNewestMappedTruths(underMap, 1)[0];
  if (newest?.revelation) {
    const cleanRev = String(newest.revelation).trim().replace(/[.!?]+$/, '');
    return `From your last descent: ${cleanRev}.`;
  }
  return '';
}

/**
 * Sanitize a freshly generated dynamic entry: enforce indoor/threshold visualBeat alignment
 * across all branching nodes and strip Scene 1 spoilers from `previously`.
 */
export function sanitizeGeneratedEntry(entry, { underMap = null } = {}) {
  if (!entry || typeof entry !== 'object') return entry;
  let changed = false;

  const cleanPreviously = sanitizePreviouslyRecap(entry, { underMap });
  if (cleanPreviously !== (entry.previously || '')) {
    changed = true;
  }

  let bn = entry.branchingNarrative;
  if (bn && typeof bn === 'object') {
    let bnChanged = false;
    let nextOpening = bn.opening;
    if (bn.opening?.visualBeat) {
      const fixed = ensureIndoorVisualBeat(bn.opening.visualBeat, bn.opening.text || '');
      if (fixed !== bn.opening.visualBeat) {
        nextOpening = { ...bn.opening, visualBeat: fixed };
        bnChanged = true;
      }
    }

    let nextFirst = bn.firstChoice;
    if (Array.isArray(bn.firstChoice?.options)) {
      let optChanged = false;
      const mapped = bn.firstChoice.options.map((opt) => {
        if (!opt?.visualBeat) return opt;
        const fixed = ensureIndoorVisualBeat(opt.visualBeat, opt.response || '');
        if (fixed !== opt.visualBeat) {
          optChanged = true;
          return { ...opt, visualBeat: fixed };
        }
        return opt;
      });
      if (optChanged) {
        nextFirst = { ...bn.firstChoice, options: mapped };
        bnChanged = true;
      }
    }

    let nextSecond = bn.secondChoices;
    if (Array.isArray(bn.secondChoices)) {
      let scChanged = false;
      const mappedSc = bn.secondChoices.map((sc) => {
        if (!Array.isArray(sc?.options)) return sc;
        let innerChanged = false;
        const inner = sc.options.map((opt) => {
          if (!opt?.visualBeat) return opt;
          const fixed = ensureIndoorVisualBeat(opt.visualBeat, opt.response || '');
          if (fixed !== opt.visualBeat) {
            innerChanged = true;
            return { ...opt, visualBeat: fixed };
          }
          return opt;
        });
        if (innerChanged) {
          scChanged = true;
          return { ...sc, options: inner };
        }
        return sc;
      });
      if (scChanged) {
        nextSecond = mappedSc;
        bnChanged = true;
      }
    }

    if (bnChanged) {
      bn = { ...bn, opening: nextOpening, firstChoice: nextFirst, secondChoices: nextSecond };
      changed = true;
    }
  }

  if (!changed) return entry;
  return {
    ...entry,
    previously: cleanPreviously,
    branchingNarrative: bn,
  };
}

class StoryGenerationService {
  constructor() {
    this.generatedStory = null;
    this.storyContext = null;
    this.isGenerating = false;
    this.consistencyLog = []; // Track facts for consistency checking
    this.pendingGenerations = new Map(); // Cache for in-flight generation promises
    this.pathPersonality = null; // Tracks cumulative player behavior pattern
    this.decisionConsequences = new Map(); // Tracks ongoing effects of player choices
    this.characterStates = new Map(); // Tracks character relationship/trust states
    this.narrativeThreads = []; // Active story threads that must be maintained

    // ========== Token Usage Tracking ==========
    // Track cumulative token usage across session for cost visibility
    this.tokenUsage = {
      totalPromptTokens: 0,
      totalCachedTokens: 0,
      totalCompletionTokens: 0,
      totalTokens: 0,
      callCount: 0,
      sessionStart: Date.now(),
    };

    // ========== Dynamic Personality Classification ==========
    // LLM-based player personality analysis (cached by choice history hash)
    // hash -> personality. Bounded; two speculative branches classify different
    // histories concurrently, and a single-entry cache had them evict each other.
    this.dynamicPersonalityCache = new Map();

    // ========== NEW: Story Arc Planning System ==========
    this.storyArc = null; // Global story arc generated at start for consistency
    this.chapterOutlines = new Map(); // Pre-generated chapter outlines for seamless flow
    this.indexedFacts = null; // Smart fact index by relevance
    this.consistencyCheckpoints = new Map(); // Periodic state validation snapshots
    this.generatedConsequences = new Map(); // Dynamically generated decision consequences

    // ========== Thread Escalation System ==========
    // Tracks how many times a thread has been acknowledged without progress
    // After 2+ acknowledgments, threads become OVERDUE and must be resolved/failed
    this.threadAcknowledgmentCounts = new Map(); // threadId -> acknowledgment count

    // ========== Thread Archive System ==========
    // Stores resolved/failed threads compactly to reduce memory while preserving callback potential
    // Threads are archived when resolved and pruned after 3 chapters of distance
    this.archivedThreads = []; // Compressed archive of resolved threads
    this.maxArchivedThreads = 50; // Cap on archived thread storage
    this.archiveChapterRetention = 3; // Keep archived threads for N chapters after resolution

    // ========== Generation Retry Tracking ==========
    this.generationAttempts = new Map(); // Track retry attempts per content
    this.maxGenerationAttempts = 3; // Max attempts before failing

    // ========== Generation Concurrency Limiter ==========
    // Two concurrent generations. This lets the two speculative belief branches at a
    // C-beat prewarm in PARALLEL during deliberation (instead of one-after-another,
    // which never finished in time), and — critically — guarantees the urgent scene
    // the player is waiting for always has a free slot rather than queuing behind a
    // speculative prefetch. The original SSE-on-mobile reliability worry is mitigated:
    // the app streams via react-native-sse with heartbeats (the old expo/fetch
    // no-streaming caveat doesn't apply). Do NOT raise above 2 on mobile networks.
    this.maxConcurrentGenerations = 2;
    this.activeGenerationCount = 0; // Current in-flight generations
    this.generationWaitQueue = []; // Queue of { resolve, reject, key } for waiting generations

    // ========== A+ QUALITY: Setup/Payoff Registry ==========
    this._initializeSetupPayoffRegistry();

    // ========== CONTEXT CACHING OPTIMIZATION ==========
    // Cache for static prompt content (Story Bible, Character Reference, etc.)
    this.staticCacheKey = null; // Key for the static content cache
    this.staticCacheVersion = 7; // Increment when static content changes
    this.staticCacheKeysBySignature = new Map(); // manyShotSignature -> cacheKey

    // Cache for "chapter start" prefixes (static + story up to previous chapter).
    // This lets subchapters within a chapter send only the delta (current chapter so far).
    this.chapterStartCacheVersion = 3; // Increment when chapter cache format changes
    this.chapterStartCacheKeys = new Map(); // logicalKey -> cacheKey

    // ========== PROMPT LOGGING FOR DEBUGGING ==========
    // Stores cache content locally so we can log the complete prompt sent to LLM
    this.chapterStartCacheContent = new Map(); // cacheKey -> { systemInstruction, content }
    this.fullPromptLoggingEnabled = false; // Toggle full prompt logging
  }
}

const enhancedServiceMethods = {
  /**
   * Persist a finished generated scene panel URI back into generated story storage
   * (`detective_portrait_generated_story_v1`) and in-memory story cache so mid-case
   * reloads immediately render the inked panel without re-triggering INKING PANEL.
   */
  async persistScenePanelImage(caseNumber, pathKey = 'ROOT', nodeKey = 'opening', imageUri = null) {
    if (!caseNumber || !isDynamicChapter(caseNumber) || typeof imageUri !== 'string' || !imageUri.trim()) {
      return false;
    }
    // Guard storage quota: skip unusually huge non-compressed blobs (> 600 KB)
    if (imageUri.length > 600 * 1024) {
      return false;
    }
    const normalizedPath = normalizeStoryPathKey(pathKey);
    try {
      const existing = (await getGeneratedEntry(caseNumber, normalizedPath))
        || getStoryEntry(caseNumber, normalizedPath);
      if (!existing) return false;
      if (readPanelImageFromEntry(existing, nodeKey) === imageUri) {
        return true;
      }
      const updated = attachPanelImageToEntry(existing, nodeKey, imageUri);
      updateGeneratedCache(caseNumber, normalizedPath, updated);
      if (this.generatedStory?.chapters) {
        this.generatedStory.chapters[`${caseNumber}_${normalizedPath}`] = updated;
      }
      await saveGeneratedChapter(caseNumber, normalizedPath, updated);
      await flushPendingWrites();
      return true;
    } catch (_err) {
      return false;
    }
  },

  /**
   * Synchronously read a persisted inked panel image URI from in-memory generated story cache.
   */
  getPersistedScenePanelImage(caseNumber, pathKey = 'ROOT', nodeKey = 'opening') {
    if (!caseNumber || !isDynamicChapter(caseNumber)) return null;
    const normalizedPath = normalizeStoryPathKey(pathKey);
    const cached = getStoryEntry(caseNumber, normalizedPath)
      || this.generatedStory?.chapters?.[`${caseNumber}_${normalizedPath}`]
      || null;
    return readPanelImageFromEntry(cached, nodeKey);
  },

  /**
   * Install an idempotent persistence bridge on ComicPanelService so generated panels
   * automatically persist into detective_portrait_generated_story_v1 and hydrate on reload.
   */
  installPanelPersistenceBridge(panelServiceOverride = null) {
    let target = panelServiceOverride;
    if (!target) {
      try {
        // Lazy require keeps pure-Node logic tests free of react-native imports.
        // eslint-disable-next-line global-require
        const mod = require('./ComicPanelService');
        target = mod?.comicPanelService || mod?.default || null;
      } catch (_e) {
        return false;
      }
    }
    if (!target || target._storyPanelBridgeInstalled) return false;
    if (typeof target.getInstantPanel !== 'function' || typeof target.getOrGeneratePanel !== 'function') {
      return false;
    }

    const service = this;
    const origGetInstant = target.getInstantPanel.bind(target);
    const origGetOrGenerate = target.getOrGeneratePanel.bind(target);

    target.getInstantPanel = function bridgedGetInstantPanel(params = {}) {
      const res = origGetInstant(params);
      if (res && !res.isLive && !res.isBundled && params?.caseNumber && isDynamicChapter(params.caseNumber)) {
        const persistedUri = service.getPersistedScenePanelImage(
          params.caseNumber,
          params.pathKey || 'ROOT',
          params.nodeKey || 'opening',
        );
        if (persistedUri) {
          return {
            ...res,
            source: { uri: persistedUri },
            isLive: true,
            isFallback: false,
          };
        }
      }
      return res;
    };

    target.getOrGeneratePanel = async function bridgedGetOrGeneratePanel(params = {}) {
      if (params?.caseNumber && isDynamicChapter(params.caseNumber)) {
        const normalizedPath = normalizeStoryPathKey(params.pathKey || 'ROOT');
        const nodeKey = params.nodeKey || 'opening';
        let persistedUri = service.getPersistedScenePanelImage(params.caseNumber, normalizedPath, nodeKey);
        if (!persistedUri) {
          try {
            const stored = await getGeneratedEntry(params.caseNumber, normalizedPath);
            persistedUri = readPanelImageFromEntry(stored, nodeKey);
            if (persistedUri && stored) {
              updateGeneratedCache(params.caseNumber, normalizedPath, stored);
            }
          } catch (_e) { /* continue to live generation */ }
        }
        if (persistedUri) {
          const base = origGetInstant(params);
          return {
            ...base,
            source: { uri: persistedUri },
            isBundled: false,
            isLive: true,
            isFallback: false,
          };
        }
      }

      const nextParams = params?.visualBeat
        ? {
          ...params,
          visualBeat: withCoherentLocationDirective(ensureIndoorVisualBeat(params.visualBeat)),
        }
        : params;
      const result = await origGetOrGenerate(nextParams);
      if (
        result?.isLive
        && !result?.isBundled
        && result?.source?.uri
        && params?.caseNumber
        && isDynamicChapter(params.caseNumber)
      ) {
        service.persistScenePanelImage(
          params.caseNumber,
          params.pathKey || 'ROOT',
          params.nodeKey || 'opening',
          result.source.uri,
        ).catch(() => {});
      }
      return result;
    };

    target._storyPanelBridgeInstalled = true;
    return true;
  },

  /**
   * Fire-and-forget prewarm of a generated subchapter's opening comic panel art
   * immediately upon generation completion, persisting the live URI back into
   * detective_portrait_generated_story_v1 so opening Case 001B/001C shows finished
   * bespoke Ray Coyle comic art on Frame 1.
   */
  async prewarmOpeningPanel(entry, { foilPresence = 0, panelServiceOverride = null } = {}) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.isFallback || entry.isEmergencyFallback) return false;
    const caseNumber = entry.caseNumber;
    if (!caseNumber || !isDynamicChapter(caseNumber)) return false;

    const visualBeat = entry.branchingNarrative?.opening?.visualBeat;
    if (!visualBeat || typeof visualBeat !== 'object') return false;

    const pathKey = normalizeStoryPathKey(entry.pathKey || 'ROOT');
    if (readPanelImageFromEntry(entry, 'opening') || this.getPersistedScenePanelImage(caseNumber, pathKey, 'opening')) {
      return true;
    }

    if (!this._panelPrewarmInFlight) {
      this._panelPrewarmInFlight = new Set();
    }
    const prewarmKey = `${caseNumber}_${pathKey}_opening`;
    if (this._panelPrewarmInFlight.has(prewarmKey)) return false;

    let panelService = panelServiceOverride;
    if (!panelService) {
      try {
        // Lazy require keeps pure-Node logic tests free of react-native imports.
        // eslint-disable-next-line global-require
        const mod = require('./ComicPanelService');
        panelService = mod?.comicPanelService || mod?.default || null;
      } catch (_e) {
        return false;
      }
    }
    if (!panelService || typeof panelService.getOrGeneratePanel !== 'function') {
      return false;
    }

    this._panelPrewarmInFlight.add(prewarmKey);
    try {
      const openingSpatialCue = extractSpatialDirectionCue(
        `${entry.previously || ''} ${entry.branchingNarrative?.opening?.text || ''}`,
      );
      const normalizedBeat = withCoherentLocationDirective(
        ensureIndoorVisualBeat(visualBeat, entry.branchingNarrative?.opening?.text || ''),
        { spatialCue: openingSpatialCue },
      );
      const res = await panelService.getOrGeneratePanel({
        caseNumber,
        pathKey,
        nodeKey: 'opening',
        visualBeat: normalizedBeat,
        chapter: entry.chapter || (parseInt(String(caseNumber).slice(0, 3), 10) || 1),
        foilPresence: Number(foilPresence) || 0,
        aspectRatio: '3:4',
        allowGeneration: true,
      });
      if (res?.isLive && !res?.isBundled && res?.source?.uri) {
        await this.persistScenePanelImage(caseNumber, pathKey, 'opening', res.source.uri);
        return true;
      }
      return false;
    } catch (_err) {
      return false;
    } finally {
      this._panelPrewarmInFlight.delete(prewarmKey);
    }
  },

  /**
   * Look up a cached generated chapter title synchronously (used by Desk & Archive screens).
   */
  getCachedSubchapterTitle(caseNumber, pathKey = 'ROOT') {
    if (!caseNumber) return null;
    const normalizedPath = normalizeStoryPathKey(pathKey || 'ROOT');
    const cached = getStoryEntry(caseNumber, normalizedPath);
    if (cached?.title && cached.title !== 'Untitled') return String(cached.title).trim();
    const fromMem = this.generatedStory?.chapters?.[`${caseNumber}_${normalizedPath}`];
    if (fromMem?.title && fromMem.title !== 'Untitled') return String(fromMem.title).trim();
    return null;
  },

  /**
   * Wrap generateSubchapter so every freshly generated dynamic subchapter (001B/001C/...)
   * enforces indoor caption->plate alignment, strips Scene 1 spoilers from `previously`,
   * enforces monotonic timestamps anchored after previous chapter's last scene time,
   * and immediately kicks off a non-blocking opening comic panel prewarm in the background.
   */
  async generateSubchapter(chapter, subchapter, pathKey, choiceHistory = [], options = {}) {
    const rawEntry = await generationMethods.generateSubchapter.call(
      this,
      chapter,
      subchapter,
      pathKey,
      choiceHistory,
      options,
    );
    if (!rawEntry || rawEntry.isFallback || rawEntry.isEmergencyFallback) {
      return rawEntry;
    }

    const prevTs = extractLastTimestamp(options?.previousChapters || this.generatedStory?.chapters || []);
    const priorTitles = [
      ...(Array.isArray(options?.previousChapters) ? options.previousChapters.map((c) => c?.title) : []),
      ...Object.values(this.generatedStory?.chapters || {}).map((c) => c?.title),
    ].filter((t) => typeof t === 'string' && t.trim() && t.trim() !== 'Untitled');

    const entry = sanitizeGeneratedEntry(rawEntry, {
      underMap: options?.underMap || this.currentUnderMap || null,
    });
    if (entry?.title && typeof this._dedupeNearDuplicateTitle === 'function') {
      entry.title = this._dedupeNearDuplicateTitle(entry.title, priorTitles, entry.caseNumber);
    }
    if (entry?.branchingNarrative && typeof this._enforceMonotonicTimestamps === 'function') {
      entry.branchingNarrative = this._enforceMonotonicTimestamps(entry.branchingNarrative, prevTs);
    }
    if (entry !== rawEntry && entry.caseNumber) {
      const normalizedPath = normalizeStoryPathKey(entry.pathKey || pathKey || 'ROOT');
      updateGeneratedCache(entry.caseNumber, normalizedPath, entry);
      if (this.generatedStory?.chapters) {
        this.generatedStory.chapters[`${entry.caseNumber}_${normalizedPath}`] = entry;
      }
      saveGeneratedChapter(entry.caseNumber, normalizedPath, entry).catch(() => {});
    }

    if (entry.branchingNarrative?.opening?.visualBeat) {
      this.prewarmOpeningPanel(entry, {
        foilPresence: options?.underMap?.foil?.presence || 0,
      }).catch(() => {});
    }
    return entry;
  },

  /**
   * Enrich character knowledge with an explicit branch-scoped introduced/unintroduced cast list
   * derived strictly from the player's actual realized prior prose.
   */
  _buildKnowledgeSection(context, currentChapter = null) {
    const base = contextMethods._buildKnowledgeSection.call(this, context, currentChapter);
    const { introduced, unintroduced } = extractIntroducedCharacters(context?.previousChapters);
    const lines = [base ? base.trimEnd() : ''];
    lines.push('');
    lines.push(`CHARACTERS INTRODUCED ON THIS PLAYER'S PATH: ${introduced.join(', ')}`);
    if (unintroduced.length > 0) {
      lines.push(`CHARACTERS NOT YET INTRODUCED ON THIS PATH: ${unintroduced.join(', ')}`);
      lines.push(
        `STRICT BRANCH CONTINUITY: NEVER reference ${unintroduced.join(', ')} in prose, choice labels, or Ray's thoughts as if he already knows or spoke to them. Only refer to an unintroduced character after THIS scene introduces them on-screen first.`,
      );
    }
    return lines.filter((l, i) => i > 0 || l).join('\n');
  },

  /**
   * Reinforce branch-character boundaries, Branch 1C unbroken-seal continuity,
   * FORBIDDEN_TITLES, Previous scene timestamp, and spatial/directional composition cues inside <continuity_anchors>.
   */
  _buildContinuityAnchorSection(context, chapter) {
    const base = promptAssemblyMethods._buildContinuityAnchorSection.call(this, context, chapter);
    if (!base) return base;
    const { unintroduced } = extractIntroducedCharacters(context?.previousChapters);
    const extraAnchors = [];
    if (unintroduced.length > 0) {
      extraAnchors.push(
        `- Branch cast boundary: Ray has NOT yet met or heard of ${unintroduced.join(', ')} on this realized path; never reference them in prose, Under-Map pairs, or choice buttons unless this scene introduces them on-screen first.`,
      );
    }

    // Forbidden prior subchapter titles (prevent near-duplicates like "Beneath the Boards" vs "Below the Boards")
    const priorTitles = Array.from(new Set(
      (Array.isArray(context?.previousChapters) ? context.previousChapters : [])
        .map((c) => String(c?.title || '').trim())
        .filter((t) => t && t !== 'Untitled'),
    ));
    if (priorTitles.length > 0) {
      extraAnchors.push(
        `- FORBIDDEN_TITLES (do NOT reuse or paraphrase >= 50% content words): ${priorTitles.join(' | ')}`,
      );
    }

    // Monotonic clock anchor from preceding scene
    const prevTimestamp = context?.previousSceneTimestamp || extractLastTimestamp(context?.previousChapters);
    if (prevTimestamp) {
      extraAnchors.push(
        `- Previous scene timestamp: ${prevTimestamp}. Every visualBeat.caption clock time in this chapter MUST advance strictly forward after ${prevTimestamp} (+6 to +12 minutes per scene; never move backward!).`,
      );
    }

    // Architectural / directional spatial continuity cue from preceding scene
    const lastPrevChapter = Array.isArray(context?.previousChapters) && context.previousChapters.length > 0
      ? context.previousChapters[context.previousChapters.length - 1]
      : null;
    const spatialCue = extractSpatialDirectionCue(
      lastPrevChapter?.narrative || lastPrevChapter?.endingText || context?.previousDecisionText || '',
    );
    if (spatialCue) {
      extraAnchors.push(
        `- MANDATORY COMPOSITION (spatial continuity): Preserve ${spatialCue} in Scene 1's visualBeat and prose opening.`,
      );
    }

    // Option 1C Unbroken-Seal Continuity Mandate: when generating 001B after Branch 1C
    // (where Ray left the dark-red cold wax seal unbroken in Part A), Scene 1 MUST open
    // with Ray finally cracking that dark-red wax seal open before reading the typed sheet.
    const isCase001B = String(context?.caseNumber || '').toUpperCase() === '001B'
      || (Number(chapter) === 1 && Number(context?.subchapter) === 2)
      || (Number(chapter) === 1 && Array.isArray(context?.previousChapters) && context.previousChapters.length === 1 && String(context.previousChapters[0]?.caseNumber || '').toUpperCase() === '001A');
    const prev001A = Array.isArray(context?.previousChapters)
      ? context.previousChapters.find((c) => String(c?.caseNumber || '').toUpperCase() === '001A')
      : null;
    const branchCandidates = [
      context?.previousBranchingPath,
      context?.prevPath,
      context?.pathKey,
      prev001A?.branchingChoice?.firstChoice,
      prev001A?.branchingChoice?.secondChoice,
      prev001A?.selectedPath,
      prev001A?.pathKey,
      ...(Array.isArray(context?.branchingChoices) ? context.branchingChoices.filter((b) => String(b?.caseNumber || '').toUpperCase() === '001A').flatMap((b) => [b?.firstChoice, b?.secondChoice]) : []),
    ]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    const cameFromBranch1C = branchCandidates.some((v) => v === '1C' || v.startsWith('1C-'));
    if (isCase001B && cameFromBranch1C) {
      extraAnchors.push(
        '- CRITICAL CONTINUITY: On Branch 1C, Ray NEVER broke the dark-red cold wax seal in Part A. Scene 1 MUST open with Ray finally cracking that dark-red wax seal open before reading the typed sheet inside!',
      );
    }

    if (extraAnchors.length === 0) return base;
    const block = extraAnchors.join('\n');
    if (base.includes('</continuity_anchors>')) {
      return base.replace('</continuity_anchors>', `${block}\n</continuity_anchors>`);
    }
    return `${base}\n${block}`;
  },

  /**
   * Prioritize the most recently mapped truths (e.g. 001B truths when generating 001C)
   * inside <under_map_state> so "FOLLOWS FROM WHAT YOU MAPPED" echoes stay fresh.
   */
  _buildPlayerTheorySection(underMap, currentChapter = null, options = {}) {
    const base = promptAssemblyMethods._buildPlayerTheorySection.call(this, underMap, currentChapter, options);
    if (!base || options?.mode === 'decisions') return base;
    const newest = selectNewestMappedTruths(underMap, 3);
    if (!newest.length) return base;
    const freshBlock = [
      '',
      'MOST RECENTLY MAPPED TRUTHS (PRIORITIZE THESE FOR `echoes` IN THIS SCENE):',
      ...newest.map((n) => `  • ${n.revelation || n.label}`),
      'Echo rule: anchor `echoes.nodeRef` to one of the MOST RECENTLY MAPPED TRUTHS above (from the immediately preceding Under-Map descent) instead of repeating older truths from earlier parts.',
    ].join('\n');

    if (base.includes('</under_map_state>')) {
      return base.replace('</under_map_state>', `${freshBlock}\n</under_map_state>`);
    }
    return `${base}${freshBlock}`;
  },
};

Object.assign(
  StoryGenerationService.prototype,
  lifecycleMethods,
  tokenUsageMethods,
  personalityMethods,
  storyArcMethods,
  decisionConsequenceMethods,
  contextMethods,
  promptAssemblyMethods,
  threadMethods,
  generationMethods,
  validationMethods,
  enhancedServiceMethods
);

// Singleton instance
export const storyGenerationService = new StoryGenerationService();
export default storyGenerationService;
