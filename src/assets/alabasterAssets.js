/**
 * Pack 1: "Alabaster & Rain" true-alpha transparent watercolor & sculpted emblem assets.
 * Static require() map ensures Metro bundles every PNG cleanly for Android, iOS, and Web.
 */

export const ALABASTER_ASSETS = {
  prologue_desk: require('../../assets/images/alabaster/prologue_desk.png'),
  wax_seal: require('../../assets/images/alabaster/wax_seal.png'),
  clue_envelope: require('../../assets/images/alabaster/clue_envelope.png'),
  clue_lantern: require('../../assets/images/alabaster/clue_lantern.png'),
  clue_ledger: require('../../assets/images/alabaster/clue_ledger.png'),
  clue_harbor: require('../../assets/images/alabaster/clue_harbor.png'),
  archive_ledger: require('../../assets/images/alabaster/archive_ledger.png'),
  diorama_splash: require('../../assets/images/alabaster/diorama_splash.png'),
  diorama_hub: require('../../assets/images/alabaster/diorama_hub.png'),
  diorama_sealed: require('../../assets/images/alabaster/diorama_sealed.png'),
  cloud_mist_cool: require('../../assets/images/alabaster/cloud_mist_cool.png'),
  cloud_mist_dawn: require('../../assets/images/alabaster/cloud_mist_dawn.png'),
  undermap_stage_5x5: require('../../assets/images/alabaster/undermap_stage_5x5.png'),
  undermap_stage_7x7: require('../../assets/images/alabaster/undermap_stage_7x7.png'),
  piece_totem_wax: require('../../assets/images/alabaster/piece_totem_wax.png'),
  piece_totem_obelisk: require('../../assets/images/alabaster/piece_totem_obelisk.png'),
  piece_totem_crystal: require('../../assets/images/alabaster/piece_totem_crystal.png'),
  piece_totem_lantern: require('../../assets/images/alabaster/piece_totem_lantern.png'),
  piece_top_lantern: require('../../assets/images/alabaster/piece_top_lantern.png'),
  piece_top_crystal: require('../../assets/images/alabaster/piece_top_crystal.png'),
  piece_top_wax: require('../../assets/images/alabaster/piece_top_wax.png'),
  piece_totem_pawn_moon: require('../../assets/images/alabaster/piece_totem_pawn_moon.png'),
  piece_totem_pawn_sun: require('../../assets/images/alabaster/piece_totem_pawn_sun.png'),
  piece_wall_bastion: require('../../assets/images/alabaster/piece_wall_bastion.png'),
  piece_aqueduct_bridge: require('../../assets/images/alabaster/piece_aqueduct_bridge.png'),
  piece_breach_chasm: require('../../assets/images/alabaster/piece_breach_chasm.png'),
  piece_relay_rosette: require('../../assets/images/alabaster/piece_relay_rosette.png'),
  story_opening_airy: require('../../assets/images/alabaster/story_opening_airy.png'),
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
