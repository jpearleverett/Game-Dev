/**
 * FIELD NOTES: the just-in-time teaching layer.
 *
 * The game's systems (whispers, sense tiers, latent threads, evidence echoes,
 * the Other Reader, incursions) are introduced by a one-time diegetic card at
 * the moment of FIRST CONTACT, not front-loaded in a tutorial the player can't
 * retain. Each note is written in the game's register (a note Ray might pin in
 * his field book), shown once (persisted in progress.seenLessons), and always
 * re-readable in the Codex's Field Notes glossary.
 *
 * Pure data. Keys are stable identifiers; never rename one casually (saves
 * persist them).
 */

export const FIELD_NOTES = {
  whisper: {
    key: 'whisper',
    icon: 'vector-polyline',
    title: 'Draw the Street Lines',
    body:
      'Every clue you pin becomes a matched landmark pair on Marden’s nocturnal blueprint. Drag or tap along open streets to link matching pairs without crossing paths. Each locked circuit surfaces a truth and walls off the streets behind it.',
  },
  sense: {
    key: 'sense',
    icon: 'toolbox-outline',
    title: 'Clue Tools Under the Rain',
    body:
      'The clues you collect in scenes fuel your tactical tray: Symbol clues build Bridges so lines can cross, Place clues Clear barricaded alleys, Person clues Freeze The Other Reader for a turn, and Phenomenon clues Purge crimson ink.',
  },
  latent: {
    key: 'latent',
    icon: 'lightning-bolt',
    title: 'Signal Relays & Deep Threads',
    body:
      'Detouring a ley-line through a glowing Signal Relay recharges a tactical Clue Tool on the spot. Some deeper threads still wait for a missing clue in a future scene; collect it as you read and it will join the grid.',
  },
  echoes: {
    key: 'echoes',
    icon: 'scale-balance',
    title: 'Weigh the Evidence',
    body:
      '◆ marks a claim your own surfaced truths vouch for. ◇ marks one you never mapped. The city tends to honor readings you can back. Choose against your own evidence and expect to be proven wrong.',
  },
  otherReader: {
    key: 'otherReader',
    icon: 'account-question-outline',
    title: 'The Other Reader',
    body:
      'Crimson arrows on the blueprint show exactly where The Other Reader will surge after your next locked circuit. Wall off their corridor with your own glowing conduits to contain them, or freeze and purge before they reach an unlinked landmark.',
  },
  incursion: {
    key: 'incursion',
    icon: 'fountain-pen-tip',
    title: 'Their Ink on Your Map',
    body:
      'When crimson ink reaches an unlinked landmark first, The Other Reader claims that pair. You can accept the scar and press on into the story, or hit Retry for Clean Mastery to outmaneuver them before moving forward.',
  },
  dailyThread: {
    key: 'dailyThread',
    icon: 'calendar-star',
    title: 'The Daily Marden Drift',
    body:
      'Once a day, Marden reshuffles a fresh 6×6 street grid on your Desk. Clear it to bank a bonus Clue Tool for your next story descent, or tap NEW anytime for unlimited practice grids.',
  },
};

/** Ordered list for the Codex glossary. */
export const FIELD_NOTE_LIST = [
  FIELD_NOTES.whisper,
  FIELD_NOTES.sense,
  FIELD_NOTES.latent,
  FIELD_NOTES.echoes,
  FIELD_NOTES.otherReader,
  FIELD_NOTES.incursion,
  FIELD_NOTES.dailyThread,
];
