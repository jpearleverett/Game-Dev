/**
 * Static bundled graphic-novel comic art registry.
 *
 * All `require(...)` image assets live exclusively in this UI-layer module
 * (never in `src/data/` so pure Node Jest tests never choke on binary requires).
 */

import { normalizeLocationKey } from '../data/visualBible';

export const COMIC_REFS = {
  style: require('../../assets/comic/refs/style.jpg'),
  protagonist: require('../../assets/comic/refs/protagonist.jpg'),
  antagonist: require('../../assets/comic/refs/antagonist.jpg'),
  motifs: require('../../assets/comic/refs/motifs.jpg'),
};

export const COMIC_SCREENS = {
  splash_cover: require('../../assets/comic/screens/splash_cover.jpg'),
  prologue_letter: require('../../assets/comic/screens/prologue_letter.jpg'),
  desk_window: require('../../assets/comic/screens/desk_window.jpg'),
  sealed_dossier: require('../../assets/comic/screens/sealed_dossier.jpg'),
  undermap_header: require('../../assets/comic/screens/undermap_header.jpg'),
  theory_header: require('../../assets/comic/screens/theory_header.jpg'),
  verdict_held: require('../../assets/comic/screens/verdict_held.jpg'),
  verdict_subverted: require('../../assets/comic/screens/verdict_subverted.jpg'),
};

export const COMIC_ENDINGS = {
  clear_sighted: require('../../assets/comic/endings/ending_clear.jpg'),
  half_drawn: require('../../assets/comic/endings/ending_half.jpg'),
  deceived: require('../../assets/comic/endings/ending_deceived.jpg'),
  unproven: require('../../assets/comic/endings/ending_unproven.jpg'),
};

export const COMIC_LOCATIONS = {
  office: require('../../assets/comic/locations/office.jpg'),
  tullys_bar: require('../../assets/comic/locations/tullys_bar.jpg'),
  civic_archive: require('../../assets/comic/locations/civic_archive.jpg'),
  underbridge_market: require('../../assets/comic/locations/underbridge_market.jpg'),
  fulton_exchange: require('../../assets/comic/locations/fulton_exchange.jpg'),
  perrin_penthouse: require('../../assets/comic/locations/perrin_penthouse.jpg'),
  threshold_rain: require('../../assets/comic/locations/threshold_rain.jpg'),
};

export const COMIC_CH001A = {
  opening: require('../../assets/comic/ch001a/opening.jpg'),
  '1A': require('../../assets/comic/ch001a/1A.jpg'),
  '1B': require('../../assets/comic/ch001a/1B.jpg'),
  '1C': require('../../assets/comic/ch001a/1C.jpg'),
  '1A-2A': require('../../assets/comic/ch001a/1A-2A.jpg'),
  '1A-2B': require('../../assets/comic/ch001a/1A-2B.jpg'),
  '1A-2C': require('../../assets/comic/ch001a/1A-2C.jpg'),
  '1B-2A': require('../../assets/comic/ch001a/1B-2A.jpg'),
  '1B-2B': require('../../assets/comic/ch001a/1B-2B.jpg'),
  '1B-2C': require('../../assets/comic/ch001a/1B-2C.jpg'),
  '1C-2A': require('../../assets/comic/ch001a/1C-2A.jpg'),
  '1C-2B': require('../../assets/comic/ch001a/1C-2B.jpg'),
  '1C-2C': require('../../assets/comic/ch001a/1C-2C.jpg'),
};

/**
 * Look up a screen-level graphic novel artwork by key.
 */
export function getScreenArtAsset(screenKey) {
  return COMIC_SCREENS[screenKey] || COMIC_SCREENS.desk_window;
}

/**
 * Look up an ending full-page illustration by ending ID.
 */
export function getEndingArtAsset(endingId) {
  const key = String(endingId || '').trim().toLowerCase();
  if (COMIC_ENDINGS[key]) return COMIC_ENDINGS[key];
  if (key.includes('clear')) return COMIC_ENDINGS.clear_sighted;
  if (key.includes('half')) return COMIC_ENDINGS.half_drawn;
  if (key.includes('deceiv') || key.includes('wrong')) return COMIC_ENDINGS.deceived;
  return COMIC_ENDINGS.unproven;
}

/**
 * Look up a Marden location establishing panel (instant fallback while live panels ink).
 */
export function getLocationArtAsset(locationKey) {
  const normalized = normalizeLocationKey(locationKey);
  return COMIC_LOCATIONS[normalized] || COMIC_LOCATIONS.threshold_rain;
}

/**
 * Resolve a bundled panel asset for Chapter 001A (by panelKey or nodeKey),
 * or return null for dynamic chapters (001B-012C) so ComicPanelService generates live art.
 */
export function getBundledPanelAsset(caseNumber, nodeKey, panelKey = null) {
  const normalizedCase = String(caseNumber || '').trim().toUpperCase();
  if (normalizedCase !== '001A' && normalizedCase !== '001-A') {
    return null;
  }

  const rawKey = String(panelKey || nodeKey || '').trim();
  const stripped = rawKey.replace(/^ch001a[/:_-]/i, '');

  if (COMIC_CH001A[stripped]) {
    return COMIC_CH001A[stripped];
  }
  const upper = stripped.toUpperCase();
  if (COMIC_CH001A[upper]) {
    return COMIC_CH001A[upper];
  }
  if (stripped.toLowerCase() === 'opening' || stripped.toLowerCase() === 'root') {
    return COMIC_CH001A.opening;
  }

  return null;
}

export default {
  COMIC_REFS,
  COMIC_SCREENS,
  COMIC_ENDINGS,
  COMIC_LOCATIONS,
  COMIC_CH001A,
  getScreenArtAsset,
  getEndingArtAsset,
  getLocationArtAsset,
  getBundledPanelAsset,
};
