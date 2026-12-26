/**
 * Branching Outlier Sets for Decision Subchapters (001C–011C).
 *
 * Used as fallback/template word boards for the Daily Evidence Board mode and
 * static chapter metadata. In the story campaign, C-subchapters route to the
 * Theory screen and receive live competing beliefs from Gemini 4 Helium.
 */

function makeSet(optionKey, theme, words, descPrefix) {
  const descriptions = words.reduce((acc, word) => {
    acc[word] = `${descPrefix} (${optionKey}).`;
    return acc;
  }, {});
  return {
    optionKey,
    label: optionKey,
    theme,
    words,
    descriptions,
  };
}

function buildBranchingChapter(pathKeys, sets, { attempts = 5, isDynamic = true } = {}) {
  const entry = { attempts, isDynamic, ROOT: { sets } };
  pathKeys.forEach((key) => {
    entry[key] = { sets };
  });
  return entry;
}

export const BRANCHING_OUTLIER_SETS = {
  // Chapter 1C: The First Threshold
  '001C': {
    attempts: 5,
    isDynamic: true,
    ROOT: {
      sets: [
        makeSet(
          'A',
          {
            name: 'METHODICAL',
            icon: '🗺️',
            summary: 'Treat the envelope as a map and verify every mark against city records.',
          },
          ['CAREFUL', 'RECORDS', 'VERIFY', 'SURVEY'],
          'Part of the methodical Under-Map reading',
        ),
        makeSet(
          'B',
          {
            name: 'DIRECT',
            icon: '🕯️',
            summary: 'Walk straight to Fulton Exchange and test the doorway firsthand.',
          },
          ['DIRECT', 'DOORWAY', 'ACTION', 'VENTURE'],
          'Part of the direct Under-Map reading',
        ),
      ],
    },
  },

  // Chapter 2C: The Second Map
  '002C': buildBranchingChapter(
    ['A', 'B'],
    [
      makeSet(
        'A',
        {
          name: 'ARCHIVE',
          icon: '🗂️',
          summary: 'Sheet Nineteen was erased to keep an older Marden grid buried.',
        },
        ['ERASED', 'LEDGER', 'PLAT', 'BURIED'],
        'Part of the erased-archive reading',
      ),
      makeSet(
        'B',
        {
          name: 'FIELDWORK',
          icon: '🧭',
          summary: 'The waterfront blocks shifted around an unmapped seam in the city.',
        },
        ['SHIFTED', 'COMPASS', 'SEAM', 'GROUND'],
        'Part of the shifting-city reading',
      ),
    ],
  ),

  // Chapter 3C: Tully's Ledger
  '003C': buildBranchingChapter(
    ['AA', 'AB', 'BA', 'BB'],
    [
      makeSet(
        'A',
        {
          name: 'WARNING',
          icon: '⚠️',
          summary: 'The twenty-eight-day marks are boundary warnings painted to keep residents safe.',
        },
        ['BOUNDARY', 'PAINT', 'CYCLE', 'SHELTER'],
        'Part of the boundary-warning reading',
      ),
      makeSet(
        'B',
        {
          name: 'ROUTE',
          icon: '🗝️',
          summary: 'The repeating sequence is a lantern route laid down for someone meant to follow.',
        },
        ['SEQUENCE', 'ROUTE', 'BEACON', 'FOLLOW'],
        'Part of the lantern-route reading',
      ),
    ],
  ),

  // Chapter 4C: The Fulton Threshold
  '004C': buildBranchingChapter(
    ['AGGRESSIVE', 'METHODICAL'],
    [
      makeSet(
        'A',
        {
          name: 'CURRICULUM',
          icon: '🔍',
          summary: 'Margot Perrin is measuring how far Ray will walk before breaking his own rules.',
        },
        ['MEASURE', 'PERRIN', 'PRICE', 'RULES'],
        'Part of the curriculum reading',
      ),
      makeSet(
        'B',
        {
          name: 'REFUGE',
          icon: '🚪',
          summary: "The Fulton archway hides people who stepped off Marden's public ledgers by choice.",
        },
        ['ARCHWAY', 'VANISH', 'REFUGE', 'SILENT'],
        'Part of the refuge reading',
      ),
    ],
  ),

  // Chapter 5C: The Other Reader
  '005C': buildBranchingChapter(
    ['AF', 'AS', 'MA', 'ML'],
    [
      makeSet(
        'A',
        {
          name: 'MIRROR',
          icon: '🪞',
          summary: 'The Other Reader is charting the same signs from the reading Ray turned away.',
        },
        ['MIRROR', 'RIVAL', 'CHART', 'COUNTER'],
        'Part of the rival-reader reading',
      ),
      makeSet(
        'B',
        {
          name: 'WATCHED',
          icon: '📍',
          summary: "The chalk dust on Ray's doorframe means the hidden layer is mapping him back.",
        },
        ['CHALK', 'FRAME', 'TRACKED', 'WATCH'],
        'Part of the reciprocal-map reading',
      ),
    ],
  ),

  // Chapter 6C: Margins in Silver
  '006C': buildBranchingChapter(
    ['AFL', 'AFV', 'ASL', 'ASR', 'MAC', 'MAV', 'MLE', 'MLI'],
    [
      makeSet(
        'A',
        {
          name: 'GEOMETRY',
          icon: '🚇',
          summary: "Marden's distances stretch whenever a witness counts the steps aloud.",
        },
        ['TUNNEL', 'STRETCH', 'METERS', 'COUNT'],
        'Part of the geometry-shift reading',
      ),
      makeSet(
        'B',
        {
          name: 'PROVENANCE',
          icon: '✒️',
          summary: "Margot Perrin's silver margins predate the brickwork built over them.",
        },
        ['MARGIN', 'SILVER', 'OLDER', 'SIGNED'],
        'Part of the older-provenance reading',
      ),
    ],
  ),

  // Chapter 7C: Underbridge Crossing (The Quake)
  '007C': buildBranchingChapter(
    [
      'AFLG', 'AFLM', 'AFVF', 'AFVJ', 'ASLG', 'ASLM', 'ASRM', 'ASRS',
      'MACI', 'MACL', 'MAVD', 'MAVR', 'MLEJ', 'MLEM', 'MLIC', 'MLIT',
    ],
    [
      makeSet(
        'A',
        {
          name: 'STAKES',
          icon: '🌊',
          summary: 'The oldest motif was never a lantern guiding Ray home, but a survey stake.',
        },
        ['STAKES', 'VIADUCT', 'TIDE', 'UPHEAVAL'],
        'Part of the survey-stake reversal reading',
      ),
      makeSet(
        'B',
        {
          name: 'RELICS',
          icon: '📻',
          summary: 'Stall Nineteen preserves pieces of Marden that the surface city discarded.',
        },
        ['STALL', 'RELIC', 'MARKET', 'RETAINED'],
        'Part of the preserved-city reading',
      ),
    ],
  ),

  // Chapter 8C: The Fractured Glass
  '008C': buildBranchingChapter(
    [
      'AFLGC', 'AFLGV', 'AFLMC', 'AFLMV', 'AFVFD', 'AFVFL', 'AFVJD', 'AFVJL',
      'ASLGC', 'ASLGV', 'ASLMC', 'ASLMV', 'ASRMF', 'ASRMS', 'ASRSP', 'ASRST',
      'MACIL', 'MACIP', 'MACLF', 'MACLS', 'MAVDE', 'MAVDP', 'MAVRF', 'MAVRP',
      'MLEJE', 'MLEJF', 'MLEMF', 'MLEMS', 'MLICC', 'MLICL', 'MLITF', 'MLITR',
    ],
    [
      makeSet(
        'A',
        {
          name: 'REFRACTION',
          icon: '💎',
          summary: "Sealed beliefs bend Marden's reflections until the city answers what is claimed.",
        },
        ['GLASS', 'BEND', 'CLAIM', 'SKYLINE'],
        'Part of the belief-refraction reading',
      ),
      makeSet(
        'B',
        {
          name: 'RESISTANCE',
          icon: '🧱',
          summary: 'The rival worldview holds together only by hiding what gets erased.',
        },
        ['SHARD', 'STAND', 'DEBATE', 'REFUSE'],
        'Part of the counter-argument reading',
      ),
    ],
  ),

  // Chapter 9C: The Records Annex
  '009C': buildBranchingChapter(
    ['AGGRESSIVE', 'METHODICAL'],
    [
      makeSet(
        'A',
        {
          name: 'PREWRITTEN',
          icon: '📁',
          summary: 'Box Forty-Four was countersigned before the client ever climbed the stairs.',
        },
        ['SLIP', 'BOX', 'BEFORE', 'DATED'],
        'Part of the countersigned-ledger reading',
      ),
      makeSet(
        'B',
        {
          name: 'RECKONING',
          icon: '⚖️',
          summary: 'Even a rigged file leaves a man answerable for every address he hands over.',
        },
        ['GUILT', 'OWNED', 'DEED', 'ANSWER'],
        'Part of the personal-reckoning reading',
      ),
    ],
  ),

  // Chapter 10C: Perrin's Vantage
  '010C': buildBranchingChapter(
    ['AA', 'AP', 'MA', 'MP'],
    [
      makeSet(
        'A',
        {
          name: 'PROMISE',
          icon: '🏛️',
          summary: "The five anchors hold Marden's two layers steady so neither tears apart.",
        },
        ['ANCHOR', 'HOLD', 'PROMISE', 'HARBOR'],
        'Part of the five-anchors promise reading',
      ),
      makeSet(
        'B',
        {
          name: 'LOCK',
          icon: '🔒',
          summary: "Perrin's five sites are a lock built to trap the city inside her reading alone.",
        },
        ['TOWER', 'LOCK', 'VANTAGE', 'SEALED'],
        'Part of the vantage-lock reading',
      ),
    ],
  ),

  // Chapter 11C: The Thinning Rain
  '011C': buildBranchingChapter(
    ['AAC', 'AAE', 'APE', 'APL', 'MAE', 'MAF', 'MPJ', 'MPL'],
    [
      makeSet(
        'A',
        {
          name: 'SYNTHESIS',
          icon: '🌧️',
          summary: 'Let both maps resolve side by side without erasing what lives in the seam.',
        },
        ['BOTH', 'OPEN', 'STEADY', 'BRIDGE'],
        'Part of the dual-map synthesis reading',
      ),
      makeSet(
        'B',
        {
          name: 'SEVERANCE',
          icon: '⚡',
          summary: 'Close the Fulton Exchange threshold before the second city claims the street.',
        },
        ['CLOSE', 'SEVER', 'PADLOCK', 'FINAL'],
        'Part of the threshold-severance reading',
      ),
    ],
  ),
};
