/**
 * Pack 1: "Alabaster & Rain" gallery watercolor & sculpted emblem assets.
 * Static require() map ensures Metro bundles every image for Android, iOS, and Web.
 */

export const ALABASTER_ASSETS = {
  prologue_desk: require('../../assets/images/alabaster/prologue_desk.jpg'),
  wax_seal: require('../../assets/images/alabaster/wax_seal.jpg'),
  clue_envelope: require('../../assets/images/alabaster/clue_envelope.jpg'),
  clue_lantern: require('../../assets/images/alabaster/clue_lantern.jpg'),
  clue_ledger: require('../../assets/images/alabaster/clue_ledger.jpg'),
  clue_harbor: require('../../assets/images/alabaster/clue_harbor.jpg'),
};

const CLUE_VIGNETTE_CYCLE = [
  ALABASTER_ASSETS.clue_envelope,
  ALABASTER_ASSETS.clue_lantern,
  ALABASTER_ASSETS.clue_ledger,
  ALABASTER_ASSETS.clue_harbor,
];

/**
 * Resolve the matching gallery watercolor clue vignette for a fragment kind.
 */
export function getClueVignette(kind, index = 0) {
  const norm = String(kind || '').trim().toLowerCase();
  if (norm === 'person') return ALABASTER_ASSETS.clue_envelope;
  if (norm === 'symbol') return ALABASTER_ASSETS.clue_lantern;
  if (norm === 'phenomenon') return ALABASTER_ASSETS.clue_ledger;
  if (norm === 'place') return ALABASTER_ASSETS.clue_harbor;
  const safeIdx = Math.abs(Number(index) || 0) % CLUE_VIGNETTE_CYCLE.length;
  return CLUE_VIGNETTE_CYCLE[safeIdx];
}

export default ALABASTER_ASSETS;
