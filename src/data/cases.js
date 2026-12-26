import { BRANCHING_OUTLIER_SETS } from './branchingOutliers';

const RAW_SEASON_ONE_CASES = [
  // ==========================================================================
  // CHAPTER 1: INCITING INCIDENT: The Letter He Never Wrote
  // ==========================================================================
  {
    id: 1,
    caseNumber: '001A',
    day: 1,
    title: 'The Letter He Never Wrote',
    mainTheme: { name: 'IMPOSSIBILITY', icon: '✉️' },
    outlierTheme: { name: 'THE IMPOSSIBLE', icon: '🔮' },
    attempts: 4,
    dailyIntro:
      "A heavy black envelope arrives at 4:47 PM, sealed in cold red wax and addressed in Ray's own hand.",
    briefing: {
      summary:
        'Investigate the black envelope, the cold compass-and-eye seal, and the silver ink that refuses cameras.',
      objectives: [
        'Examine the cold wax seal and shifting silver ink.',
        'Trace the coordinates past the canneries to Fulton Exchange.',
        'Find out who Margot Perrin is.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '001A-dead-letter',
          imageKey: 'silence',
          title: 'BLACK ENVELOPE',
          subtitle: 'COLD RED WAX',
          detail:
            "Heavy black paper hand-delivered by Benny from the front desk. Addressed in Ray's exact backward-leaning handwriting, though he never wrote it.",
        },
        {
          id: '001A-silver-glyph',
          imageKey: 'sparkle',
          title: 'SHIFTING INK',
          subtitle: 'UNSEEN LIGHT',
          detail:
            'Silver ink that leans away from the desk lamp toward a light that is not in the room, and refuses to resolve on a phone camera.',
        },
        {
          id: '001A-fulton-exchange',
          imageKey: 'default',
          title: 'FULTON EXCHANGE',
          subtitle: 'PAST THE CANNERIES',
          detail:
            'Soaped-over windows, a rusted padlock, and a 1952 newspaper clipping showing Margot Perrin standing unaged in the front row.',
        },
      ],
    },
    board: {
      mainWords: [
        'LETTER',
        'ENVELOPE',
        'PHOTO',
        'DOOR',
        'TULLY',
        'MARGOT',
        'COYLE',
        'EXCHANGE',
        'HANDWRITING',
        'OFFICE',
        'SEAL',
        'INK',
      ],
      outlierWords: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH'],
    },
    clueSummaries: {
      main:
        'You found the IMPOSSIBLE elements. Now read the case file to see how Ray investigates them.',
      outliers: {
        THRESHOLD:
          'The raised pressure along the envelope names "The Threshold", a seam between Marden and what stands under it.',
        FULTON:
          'Fulton Exchange has stood dead past the canneries for twenty years, yet its doors hum with another city.',
        SILVER:
          'The silver ink leans toward a light not in the room and declines to appear in photographs.',
        GLYPH:
          'A compass crossed with a closed eye, pressed into wax that never warmed to melt.',
      },
    },
  },
  {
    id: 2,
    caseNumber: '001B',
    isDynamic: true,
    day: 1,
    title: 'The Paper Trail Breaks',
    mainTheme: { name: 'INVESTIGATION', icon: '🔍' },
    outlierTheme: { name: 'ANOMALIES', icon: '🔮' },
    attempts: 4,
    dailyIntro:
      'PREVIOUSLY: A black envelope in Ray Coyle\'s own hand, cold dark-red wax, and silver ink leaning toward an unseen light.',
    briefing: {
      summary:
        'Follow the leads from the black envelope through Marden records, contacts, and the waterfront past the canneries.',
      objectives: [
        'Test ordinary records-clerk explanations against the envelope.',
        'Trace the trail toward Fulton Exchange and Margot Perrin.',
        'Map the first connections on the Under-Map.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '001B-paper-trail',
          imageKey: 'sparkle',
          title: 'PAPER TRAIL',
          subtitle: 'MARDEN RECORDS',
          detail:
            'Ray tests the envelope the way he learned at the Records Office, looking for a filing seam that refuses to appear.',
        },
        {
          id: '001B-threshold',
          imageKey: 'silence',
          title: 'THE THRESHOLD',
          subtitle: 'CANNERY ROAD',
          detail:
            'Every lead bends back toward the dead end past the coastal canneries where ordinary measurements slip.',
        },
        {
          id: '001B-margot-perrin',
          imageKey: 'default',
          title: 'MARGOT PERRIN',
          subtitle: 'INFORMATION BROKER',
          detail:
            'Six years in Marden municipal filings with no prior history, and a signature that mirrors Ray Coyle\'s backward lean.',
        },
      ],
    },
    board: {
      mainWords: [
        'THRESHOLD',
        'MARGOT',
        'GLYPH',
        'SILVER',
        'INK',
        'LETTER',
        'PHOTO',
        'DOOR',
        'TULLY',
        'ALLEY',
        'FULTON',
        'RECORDS',
      ],
      outlierWords: ['CLUE', 'TRACE', 'PROOF', 'SIGN'],
    },
    clueSummaries: {
      main:
        'The paper trail breaks into something beneath Marden. Read the dossier to follow the scent.',
      outliers: {
        CLUE: 'A physical anomaly logged in Ray\'s battered pocket notebook.',
        TRACE: 'A trace of silver ink or cold wax where no hand could have left it.',
        PROOF: 'Hard physical evidence that refuses a mundane filing error.',
        SIGN: 'A boundary sign repeated across Marden\'s wet brickwork.',
      },
    },
  },
  {
    id: 3,
    caseNumber: '001C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 1,
    title: 'The First Threshold',
    mainTheme: { name: 'BELIEF', icon: '⚖️' },
    outlierTheme: { name: 'READINGS', icon: '🔀' },
    attempts: 5,
    dailyIntro:
      'PREVIOUSLY: The envelope, the cold compass seal, and a city that refuses to match its own plats. Tonight Ray stakes his first reading.',
    briefing: {
      summary:
        'The anomalies tighten into an undeniable threshold moment. Review what you mapped and seal your first belief.',
      objectives: [
        'Review every fragment pinned to the Under-Map.',
        'Weigh the competing readings of Marden\'s hidden layer.',
        'Seal a belief that will steer Chapter 2.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '001C-threshold-gate',
          imageKey: 'default',
          title: 'FIRST THRESHOLD',
          subtitle: 'UNDENIABLE SEAM',
          detail:
            'Ordinary explanations run out at the close of Chapter 1, leaving Ray facing a choice of how to read the dark.',
        },
        {
          id: '001C-reading-a',
          imageKey: 'sparkle',
          title: 'METHODICAL READING',
          subtitle: 'CHART THE GRID',
          detail:
            'Treat the marks as a system with rules and test every line against municipal records.',
        },
        {
          id: '001C-reading-b',
          imageKey: 'silence',
          title: 'DIRECT READING',
          subtitle: 'STEP TO THE DOOR',
          detail:
            'Walk directly into the seam and confront whatever waits behind the padlocked archway.',
        },
      ],
    },
    board: {
      mainWords: [
        'CHOICE',
        'PATH',
        'DECISION',
        'TRUTH',
        'WAIT',
        'THRESHOLD',
        'GLYPH',
        'CLUE',
        'MYSTERY',
        'WITNESS',
        'LETTER',
        'PUZZLE',
      ],
      outlierWords: ['FORK', 'BRANCH', 'ROUTE', 'WAY'],
    },
    clueSummaries: {
      main:
        'Two readings stand before the threshold. Seal the belief that will reshape the next chapter.',
      outliers: {
        FORK: 'A fork in how Ray reads the Under-Map.',
        BRANCH: 'The chronicle diverges around the belief you seal tonight.',
        ROUTE: 'Every reading chooses a different route through Marden.',
        WAY: 'The way you name the anomaly changes what answers back.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 2: INVESTIGATION: The Second Map
  // ==========================================================================
  {
    id: 4,
    caseNumber: '002A',
    isDynamic: true,
    day: 2,
    title: 'The Second Map',
    mainTheme: { name: 'ARCHIVES', icon: '🗂️' },
    outlierTheme: { name: 'OMISSIONS', icon: '🗺️' },
    attempts: 4,
    dailyIntro:
      'Streets on old municipal plats refuse to stay buried. Ray pulls the 1953 linen-backed surveys at Marden Civic Archive.',
    briefing: {
      summary:
        'Chart the first anomaly deliberately using municipal plats, index cards, and a steel tape measure.',
      objectives: [
        'Inspect the 1953 Sanitary and Drainage Survey boxes.',
        'Check why Sheet Nineteen vanished from the archive index.',
        'Compare handwritten neighbor keys against the retyped lid.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '002A-civic-archive',
          imageKey: 'default',
          title: 'CIVIC ARCHIVE',
          subtitle: 'READING TABLE',
          detail:
            'Tall unwashed windows, green-shaded brass lamps, and flat boxes holding forty linen-backed sheets of Marden.',
        },
        {
          id: '002A-sheet-nineteen',
          imageKey: 'silence',
          title: 'SHEET NINETEEN',
          subtitle: 'ELEVEN ACRES',
          detail:
            'Sheets eighteen and twenty both adjoin nineteen in 1953 ink, yet the index card was cleanly retyped to stop at thirty-nine.',
        },
        {
          id: '002A-typeface-tell',
          imageKey: 'sparkle',
          title: 'CLEAN TYPEFACE',
          subtitle: 'RETYPED INDEX',
          detail:
            'Every other lid carries a chipped lower-case e. Only Box Nineteen\'s index card was typed on a newer machine.',
        },
      ],
    },
    board: {
      mainWords: [
        'ARCHIVE',
        'LINEN',
        'DRAWER',
        'INDEX',
        'CLERK',
        'SURVEY',
        'DRAINAGE',
        'PENCIL',
        'MARGIN',
        'BOX',
        'FOLIO',
        'STAMP',
      ],
      outlierWords: ['NINETEEN', 'MISSING', 'RETYPED', 'OMITTED'],
    },
    clueSummaries: {
      main:
        'Someone removed an entire number from Marden\'s civic count. Follow the missing eleven acres.',
      outliers: {
        NINETEEN: 'The missing sheet covering eleven acres between Corliss, Ninth, and the freight cut.',
        MISSING: 'Never checked out since 1971, never sent for linen repair, simply absent.',
        RETYPED: 'A newer card typed without the archive\'s chipped e so the total reads thirty-nine.',
        OMITTED: 'Hand-inked neighbor keys still point to ground the city pretends is not there.',
      },
    },
  },
  {
    id: 5,
    caseNumber: '002B',
    isDynamic: true,
    day: 2,
    title: 'Streets That Stay Buried',
    mainTheme: { name: 'FIELDWORK', icon: '🧭' },
    outlierTheme: { name: 'GHOST GRID', icon: '📐' },
    attempts: 4,
    dailyIntro:
      'Armed with a pocket tape and a folded 1961 photocopy, Ray walks the wet blocks around Corliss and Bramwell.',
    briefing: {
      summary:
        'Test the missing survey sheet on foot and record every place where brick and concrete disagree with the map.',
      objectives: [
        'Walk the eleven-acre boundary past Corliss and Ninth.',
        'Measure distances that refuse to add up in the rain.',
        'Pin a second impossible instance that rhymes with the first.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '002B-bramwell-street',
          imageKey: 'default',
          title: 'BRAMWELL STREET',
          subtitle: 'CLOSED 1968',
          detail:
            'Built over before Ray was born, yet a draftsman\'s notation along its western edge matches the marks in wet mortar.',
        },
        {
          id: '002B-measuring-tape',
          imageKey: 'sparkle',
          title: 'STEEL TAPE',
          subtitle: 'MEASUREMENTS',
          detail:
            'A surveyor\'s chain does not stretch, and land does not swell. Yet the curb runs forty feet longer than the plat allows.',
        },
        {
          id: '002B-sodium-puddle',
          imageKey: 'silence',
          title: 'WET REFLECTION',
          subtitle: 'CORLISS CORNER',
          detail:
            'In the rain sheen beside the storm grate, the reflection shows a doorway where solid brick stands above.',
        },
      ],
    },
    board: {
      mainWords: [
        'SIDEWALK',
        'CURB',
        'CORLISS',
        'BRICK',
        'RAIN',
        'LAMP',
        'TAPE',
        'BLOCK',
        'MORTAR',
        'CORNER',
        'ASPHALT',
        'NOTEBOOK',
      ],
      outlierWords: ['BRAMWELL', 'BURIED', 'EXTRA', 'PHANTOM'],
    },
    clueSummaries: {
      main:
        'Walking the ground proves the archive omission is physical. Pin the anomalies to your map.',
      outliers: {
        BRAMWELL: 'A street paved over in 1968 that still casts edges onto the surrounding blocks.',
        BURIED: 'Older stonework surfacing quietly where Marden\'s rain wears the modern coat thin.',
        EXTRA: 'Forty unaccounted feet between two alleys measured with a steel tape.',
        PHANTOM: 'A recessed doorway visible only in sodium-lit puddles after dark.',
      },
    },
  },
  {
    id: 6,
    caseNumber: '002C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 2,
    title: 'The Boundary Reading',
    mainTheme: { name: 'MAPPING', icon: '🗺️' },
    outlierTheme: { name: 'THEORY', icon: '⚖️' },
    attempts: 5,
    dailyIntro:
      'A second impossible rhyme closes around the eleven missing acres. Ray must decide whether Marden was erased or shifted.',
    briefing: {
      summary:
        'Connect the archive omission to your street measurements and commit your Chapter 2 reading.',
      objectives: [
        'Review every surfaced truth from the Civic Archive and Corliss.',
        'Compare the erased-grid and shifting-city interpretations.',
        'Seal your Chapter 2 belief at the threshold.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '002C-boundary-mark',
          imageKey: 'sparkle',
          title: 'DRAFTSMAN MARK',
          subtitle: 'THREE STROKES',
          detail:
            'A hooked line, a break, and a closed loop repeated across 1961 vellum and last night\'s wet masonry.',
        },
        {
          id: '002C-index-gap',
          imageKey: 'silence',
          title: 'ERASED COUNT',
          subtitle: 'ONE TO THIRTY-NINE',
          detail:
            'Someone cared enough to retype the box lid so clerks would stop noticing the missing eleven acres.',
        },
        {
          id: '002C-harbor-fog',
          imageKey: 'default',
          title: 'HARBOR FOG',
          subtitle: 'TWO MAPS',
          detail:
            'Marden\'s surface streets sit uneasily atop a second layout that refuses to stay filed away.',
        },
      ],
    },
    board: {
      mainWords: [
        'DRAFTSMAN',
        'SURVEYOR',
        'INKED',
        'BORDER',
        'ACRES',
        'STREET',
        'DRAIN',
        'SHEET',
        'ALLEY',
        'GRID',
        'VOUCH',
        'PUDDLE',
      ],
      outlierWords: ['ERASED', 'LEDGER', 'SHIFTED', 'SEAM'],
    },
    clueSummaries: {
      main:
        'The measurements will not reconcile. Commit the reading that explains Marden\'s second map.',
      outliers: {
        ERASED: 'Deliberate municipal removal from public survey counts.',
        LEDGER: 'A hidden register keeping track of what vanished off paper.',
        SHIFTED: 'Physical streets bending quietly around an unseen seam.',
        SEAM: 'The hairline boundary where two versions of Marden rub together.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 3: REVELATION: Tully's Ledger
  // ==========================================================================
  {
    id: 7,
    caseNumber: '003A',
    isDynamic: true,
    day: 3,
    title: "Tully's Ledger",
    mainTheme: { name: 'NEIGHBORHOOD', icon: '🥃' },
    outlierTheme: { name: 'MEMORY SLIP', icon: '🕯️' },
    attempts: 4,
    dailyIntro:
      'Neighbors around Tully\'s Bar remember corners, alleys, and stairwells that no longer stand on any city map.',
    briefing: {
      summary:
        'Listen to the regulars downstairs and cross-check their neighborhood memories against modern Marden.',
      objectives: [
        'Collect firsthand accounts from long-time block residents.',
        'Trace the alley behind the Pell Street laundromat.',
        'Question what you thought the repeating marks meant.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '003A-tullys-counter',
          imageKey: 'voice',
          title: "TULLY'S BAR",
          subtitle: 'AFTER CLOSING',
          detail:
            'Thirty years of harbor regulars who know which shortcuts vanish when the fog rolls off the piers.',
        },
        {
          id: '003A-pell-alley',
          imageKey: 'default',
          title: 'PELL STREET ALLEY',
          subtitle: 'GREY ON GREY',
          detail:
            'Fresh paint layered over the exact same square yard of brick, eleven quart tins in fourteen months.',
        },
        {
          id: '003A-receipt-column',
          imageKey: 'silence',
          title: 'PAINT RECEIPTS',
          subtitle: 'TWENTY-EIGHT DAYS',
          detail:
            'Hardware receipts dated on an exact twenty-eight-day cycle, kept with the quiet discipline of a splint.',
        },
      ],
    },
    board: {
      mainWords: [
        'JUKEBOX',
        'MAHOGANY',
        'REGULAR',
        'GLASS',
        'STOOL',
        'FLOORBOARD',
        'LAUNDROMAT',
        'ALLEY',
        'NEIGHBOR',
        'RECEIPT',
        'DRYER',
        'LEASE',
      ],
      outlierWords: ['GREY', 'CALENDAR', 'REMEMBERED', 'SPLINT'],
    },
    clueSummaries: {
      main:
        'Ordinary Marden residents have built quiet routines around the seams. Listen closely.',
      outliers: {
        GREY: 'Eleven quart tins of flat grey paint covering one stubborn patch of alley brick.',
        CALENDAR: 'Marks returning every twenty-eight days on an unspoken municipal rhythm.',
        REMEMBERED: 'Corners and stairwells recalled clearly by people who no longer walk past them.',
        SPLINT: 'Daily discipline built to keep a neighborhood lease intact without naming what bleeds through.',
      },
    },
  },
  {
    id: 8,
    caseNumber: '003B',
    isDynamic: true,
    day: 3,
    title: 'Twenty-Eight Days',
    mainTheme: { name: 'ROUTINE', icon: '🗓️' },
    outlierTheme: { name: 'RECURRENCE', icon: '🖌️' },
    attempts: 4,
    dailyIntro:
      'Something Ray already documented turns out to mean the opposite of what he assumed. The wall keeps answering on schedule.',
    briefing: {
      summary:
        'Investigate the twenty-eight-day recurrence behind Pell Street and uncover why shopkeepers paint over the mortar.',
      objectives: [
        'Track the exact dates the wall marks resurface.',
        'Speak with a gatekeeper protecting their family lease.',
        'Surrender a comfortable assumption about the hidden layer.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '003B-fresh-paint',
          imageKey: 'sparkle',
          title: 'FRESH COAT',
          subtitle: 'CUTLER HARDWARE',
          detail:
            'A fresh grey rectangle painted neatly inside an older grey rectangle on the alley brickwork.',
        },
        {
          id: '003B-tuesday-rule',
          imageKey: 'voice',
          title: 'TUESDAY RULE',
          subtitle: 'NO CAMERA',
          detail:
            'Come in daylight, never on the twenty-eighth day, and never bring a lens. Look at the wall and walk away.',
        },
        {
          id: '003B-chalk-paste',
          imageKey: 'silence',
          title: 'DAMP CHALK',
          subtitle: 'RIVER SMELL',
          detail:
            'Rain and chalk turning to paste on Ray\'s fingertip, carrying the cold silt smell of the harbor floor.',
        },
      ],
    },
    board: {
      mainWords: [
        'HARDWARE',
        'QUART',
        'BRUSH',
        'MORTAR',
        'TUESDAY',
        'SHOP',
        'LINT',
        'WINDOW',
        'COINS',
        'SILENCE',
        'LEASE',
        'WALL',
      ],
      outlierWords: ['CYCLE', 'REPAINT', 'CHALK', 'PASTE'],
    },
    clueSummaries: {
      main:
        'The marks are not vandalism. Someone is keeping a quiet calendar to hold the seam back.',
      outliers: {
        CYCLE: 'Every twenty-eight days, the mortar glyph returns through fresh latex paint.',
        REPAINT: 'Covering the same square yard again and again so the street stays ordinary.',
        CHALK: 'Damp white powder left along shutters and doorways after rain.',
        PASTE: 'Chalk mixed with harbor rain, smelling faintly of deep river silt.',
      },
    },
  },
  {
    id: 9,
    caseNumber: '003C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 3,
    title: 'What the Marks Mean',
    mainTheme: { name: 'REVELATION', icon: '👁️' },
    outlierTheme: { name: 'INTENT', icon: '🗝️' },
    attempts: 5,
    dailyIntro:
      'A fourth mark faces the first from across the alley, outside the sequence. The hidden topology is no accident.',
    briefing: {
      summary:
        'The marks display deliberate purpose. Commit to whether they are warnings laid for protection or a route laid for Ray.',
      objectives: [
        'Connect the repeating three-stroke sequence with the facing tally.',
        'Decide what intent drives the marks across Marden.',
        'Seal your Chapter 3 reading on the Theory board.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '003C-fourth-mark',
          imageKey: 'sparkle',
          title: 'FOURTH MARK',
          subtitle: 'OUTSIDE SEQUENCE',
          detail:
            'Four strokes and one crossed through, cut on the wall opposite the laundromat shutter.',
        },
        {
          id: '003C-doorframe-dust',
          imageKey: 'silence',
          title: 'CHALK DUST',
          subtitle: 'SHOULDER HEIGHT',
          detail:
            'White dust left along Ray\'s own office doorframe, as if someone measured him and filed the number elsewhere.',
        },
        {
          id: '003C-lamps-or-stakes',
          imageKey: 'default',
          title: 'LAMPS OR STAKES',
          subtitle: 'THE QUESTION',
          detail:
            'Lamps set out for a man walking home in the dark, or survey stakes driven at the corners of a lot.',
        },
      ],
    },
    board: {
      mainWords: [
        'TALLY',
        'SHUTTER',
        'OPPOSITE',
        'STROKES',
        'LANTERN',
        'CORNER',
        'SURVEY',
        'DOOR',
        'RAIN',
        'DUST',
        'PELL',
        'LEDGER',
      ],
      outlierWords: ['BOUNDARY', 'CYCLE', 'SEQUENCE', 'BEACON'],
    },
    clueSummaries: {
      main:
        'The pattern is deliberate. Choose whether Marden\'s marks are warnings or an invitation.',
      outliers: {
        BOUNDARY: 'Boundary lines maintained to keep two overlapping neighborhoods separate.',
        CYCLE: 'A twenty-eight-day schedule observed quietly by those who know the seam.',
        SEQUENCE: 'Three strokes laid down ahead of Ray\'s route like deliberate milestones.',
        BEACON: 'Lamps hung in the dark to draw one reader toward the next threshold.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 4: RELATIONSHIP: The Fulton Threshold
  // ==========================================================================
  {
    id: 10,
    caseNumber: '004A',
    isDynamic: true,
    day: 4,
    title: 'The Fulton Threshold',
    mainTheme: { name: 'EXCHANGE', icon: '🏛️' },
    outlierTheme: { name: 'ANOMALY', icon: '🌧️' },
    attempts: 4,
    dailyIntro:
      'Rain runs backward across the limestone archway past the canneries, and Ray discovers he is not the only one watching it.',
    briefing: {
      summary:
        'Return to Fulton Exchange and encounter another witness who can read Marden\'s second map.',
      objectives: [
        'Study the archway where harbor rain breaks gravity.',
        'Listen to someone holding a competing interpretation of the exchange.',
        'Guard what you know without letting the past slip too fast.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '004A-fulton-arch',
          imageKey: 'sparkle',
          title: 'FULTON ARCHWAY',
          subtitle: 'BACKWARD RAIN',
          detail:
            'Drops climb the carved keystone instead of falling, pooling cold around the rusted iron chain.',
        },
        {
          id: '004A-other-witness',
          imageKey: 'voice',
          title: 'SECOND WITNESS',
          subtitle: 'DIVERGENT AIMS',
          detail:
            'Someone else stands in the wet mist counting the archway stones, reading the exact same marks toward another conclusion.',
        },
        {
          id: '004A-cannery-fog',
          imageKey: 'default',
          title: 'CANNERY ROAD',
          subtitle: 'DEAD END',
          detail:
            'Empty salt-stained brick warehouses leaning over Dock Road where municipal patrol cars never turn.',
        },
      ],
    },
    board: {
      mainWords: [
        'CANNERY',
        'LIMESTONE',
        'PADLOCK',
        'CHAIN',
        'FOG',
        'DOCK',
        'MIST',
        'KEYSTONE',
        'PIER',
        'TIMBER',
        'HARBOR',
        'COAT',
      ],
      outlierWords: ['UPWARD', 'HUMMING', 'ARCHWAY', 'SEAM'],
    },
    clueSummaries: {
      main:
        'Fulton Exchange refuses ordinary weather, and you are no longer alone at its doors.',
      outliers: {
        UPWARD: 'Harbor rain beading and climbing the carved limestone jamb.',
        HUMMING: 'Low nocturnal traffic vibrating behind padlocked doors dead for twenty years.',
        ARCHWAY: 'The 1952 threshold frame where Margot Perrin stood unaged in the clipping.',
        SEAM: 'A physical hinge between surface Marden and the city beneath it.',
      },
    },
  },
  {
    id: 11,
    caseNumber: '004B',
    isDynamic: true,
    day: 4,
    title: 'A Second Pair of Eyes',
    mainTheme: { name: 'WITNESS', icon: '👀' },
    outlierTheme: { name: 'TRUST', icon: '🤝' },
    attempts: 4,
    dailyIntro:
      'Trust is tested over what to believe rather than who to blame, and Ray lets a shard of two years ago slip out.',
    briefing: {
      summary:
        'Press the conversation with Marden\'s other observer and trace why the missing-person case from two years ago keeps surfacing.',
      objectives: [
        'Compare notes with someone who sees the Under-Map differently.',
        'Measure how much of their story aligns with your revealed truths.',
        'Confront the quiet cost of finding people who wanted to vanish.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '004B-coffee-steam',
          imageKey: 'voice',
          title: 'SUBTEXT',
          subtitle: 'LATE DIALOGUE',
          detail:
            'Two notebooks closed on a damp table, neither reader willing to turn the first page without a promise.',
        },
        {
          id: '004B-two-years-ago',
          imageKey: 'silence',
          title: 'MARCH TWO YEARS BACK',
          subtitle: 'CLOSED LEDGER',
          detail:
            'A man who had walked away to stay clean, an address Ray turned over anyway, and the reason Ray quit missing-persons work.',
        },
        {
          id: '004B-vanished-list',
          imageKey: 'keeper',
          title: 'VANISHED NAMES',
          subtitle: 'NO FORWARDING',
          detail:
            'People who left Marden\'s public ledgers cleanly, leaving rent paid and coats hung neatly on the hook.',
        },
      ],
    },
    board: {
      mainWords: [
        'COFFEE',
        'BOOTH',
        'NOTEBOOK',
        'PROMISE',
        'DIALOGUE',
        'TRUST',
        'ADDRESS',
        'CLIENT',
        'MEMORY',
        'VOICE',
        'STEAM',
        'QUIET',
      ],
      outlierWords: ['VANISHED', 'OBSERVER', 'GUILT', 'REFUSAL'],
    },
    clueSummaries: {
      main:
        'Seeing the second city does not make two readers allies. Weigh what they withhold.',
      outliers: {
        VANISHED: 'Names erased cleanly from city directories without a forwarding slip.',
        OBSERVER: 'Another citizen charting Marden anomalies with a sharp, competing agenda.',
        GUILT: 'The two-year-old file Ray swore never to reopen.',
        REFUSAL: 'The quiet choice to walk off the public map and stay unfound.',
      },
    },
  },
  {
    id: 12,
    caseNumber: '004C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 4,
    title: 'The Cost of Finding',
    mainTheme: { name: 'BELIEF', icon: '🕯️' },
    outlierTheme: { name: 'RECKONING', icon: '🚪' },
    attempts: 5,
    dailyIntro:
      'Fulton Exchange stands between Margot Perrin\'s rules and the people who stepped out of sight. Seal what the threshold truly is.',
    briefing: {
      summary:
        'Weigh whether Fulton Exchange is a curriculum engineered by Perrin or a refuge for those who walked off the public ledger.',
      objectives: [
        'Review the evidence echoes surfaced in Chapters 1 through 4.',
        'Choose between the curriculum and refuge interpretations.',
        'Seal your belief before the map answers back.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '004C-perrin-rule',
          imageKey: 'silence',
          title: 'THREE RULES',
          subtitle: 'COUNT BEFORE CROSSING',
          detail:
            'Count before you cross. Never mark a threshold you have not walked. Never look back at the second sign.',
        },
        {
          id: '004C-fulton-key',
          imageKey: 'sparkle',
          title: 'IRON CHAIN',
          subtitle: 'THRESHOLD LOCK',
          detail:
            'A lock that holds only from the surface side, while traffic hums quietly behind the dark glass.',
        },
        {
          id: '004C-divergent-road',
          imageKey: 'default',
          title: 'DIVERGENT ROAD',
          subtitle: 'SEALED READING',
          detail:
            'Every reading Ray turns away from tonight will find someone else willing to carry it.',
        },
      ],
    },
    board: {
      mainWords: [
        'DOORWAY',
        'COAST',
        'EXCHANGE',
        'LEDGER',
        'WITNESS',
        'MARDEN',
        'PROMISE',
        'WALK',
        'HARBOR',
        'KEYSTONE',
        'FOG',
        'NOTE',
      ],
      outlierWords: ['MEASURE', 'PERRIN', 'ARCHWAY', 'REFUGE'],
    },
    clueSummaries: {
      main:
        'Decide what Fulton Exchange was built to hold, and bear the weight of your reading.',
      outliers: {
        MEASURE: 'A disciplined test designed to gauge how Ray reads impossible patterns.',
        PERRIN: 'Margot Perrin\'s steady hand guiding every turn of the curriculum.',
        ARCHWAY: 'A 1952 doorway standing open on the underside of the waterfront.',
        REFUGE: 'A quiet shelter for those who chose not to remain on surface records.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 5: TENSION: The Other Reader
  // ==========================================================================
  {
    id: 13,
    caseNumber: '005A',
    isDynamic: true,
    day: 5,
    title: 'The Other Reader',
    mainTheme: { name: 'PARANOIA', icon: '🪞' },
    outlierTheme: { name: 'MIRROR', icon: '👁️' },
    attempts: 4,
    dailyIntro:
      'Someone else is drawing Marden from the opposite side. Every time Ray maps a corner, a counter-mark answers.',
    briefing: {
      summary:
        'Realize you are being read as carefully as you are reading, and trace who walked your exact route ahead of you.',
      objectives: [
        'Inspect the corridor coat and reversed footprints at the Wexler Building.',
        'Trace evidence that someone followed your charted steps.',
        'Pin the first clear signature of The Other Reader.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '005A-oilskin-coat',
          imageKey: 'silence',
          title: 'THIRD HOOK',
          subtitle: 'WEXLER CORRIDOR',
          detail:
            'A man\'s oilskin coat hung on hook two when Ray climbed the stairs, and hook three eleven minutes later, damp on the outside only.',
        },
        {
          id: '005A-footprints',
          imageKey: 'sparkle',
          title: 'CROSSED PRINTS',
          subtitle: 'FOURTH LANDING',
          detail:
            'Ray\'s wet bootprints climbed along the left rail, crossed cleanly in the dark, and walked back out along the right.',
        },
        {
          id: '005A-window-frame',
          imageKey: 'default',
          title: 'CORRIDOR GLASS',
          subtitle: 'COUNT OF TEN',
          detail:
            'At the far end of the hall the rain-streaked glass held his reflection back, waiting to see which of them tired first.',
        },
      ],
    },
    board: {
      mainWords: [
        'CORRIDOR',
        'RADIATOR',
        'STAIRWELL',
        'LANDING',
        'PLASTER',
        'OILSKIN',
        'BOOTS',
        'HOOK',
        'WINDOW',
        'WEXLER',
        'TREADS',
        'WATER',
      ],
      outlierWords: ['MOVED', 'CROSSED', 'MIRROR', 'CARRIED'],
    },
    clueSummaries: {
      main:
        'The building arranged itself while Ray stood still. Someone is reading his footsteps.',
      outliers: {
        MOVED: 'An oilskin coat shifting silently from the second hook to the third.',
        CROSSED: 'Footprints crossing from left rail to right without a second pair of shoes.',
        MIRROR: 'A reflection at the end of the corridor keeping pace a breath too cleanly.',
        CARRIED: 'Rain resting only on the outer hem, the way water sits on something carried, not worn.',
      },
    },
  },
  {
    id: 14,
    caseNumber: '005B',
    isDynamic: true,
    day: 5,
    title: 'Marks Left Ahead',
    mainTheme: { name: 'ANTICIPATION', icon: '📍' },
    outlierTheme: { name: 'COUNTER-MAP', icon: '🖍️' },
    attempts: 4,
    dailyIntro:
      'Every turn Ray picks at random already carries fresh chalk waiting at shoulder height. The city is arranging itself too neatly.',
    briefing: {
      summary:
        'Test whether you are trailing an antagonist or walking inside a route already drafted for you.',
      objectives: [
        'Break your routine and walk an unplanned street grid.',
        'Document the mark left specifically for Ray Coyle.',
        'Connect the counter-marks to the beliefs you previously rejected.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '005B-shoulder-chalk',
          imageKey: 'sparkle',
          title: 'OFFICE FRAME',
          subtitle: 'SHOULDER HEIGHT',
          detail:
            'Fresh white chalk dust brushed onto the painted jamb outside Ray\'s third-floor door while Tully\'s was closed.',
        },
        {
          id: '005B-crimson-ink',
          imageKey: 'keeper',
          title: 'BLOOD-RED THREAD',
          subtitle: 'RIVAL CLAIM',
          detail:
            'A note pinned in dark crimson ink answering the exact hypothesis Ray turned away from earlier.',
        },
        {
          id: '005B-empty-bus',
          imageKey: 'default',
          title: 'GRAFTON BUS',
          subtitle: 'ALL LIGHTS ON',
          detail:
            'A late municipal bus rolling past empty with every interior fluorescent burning bright in the rain.',
        },
      ],
    },
    board: {
      mainWords: [
        'JAMB',
        'ROUTE',
        'TURN',
        'GRAFTON',
        'NEON',
        'STAIR',
        'KEY',
        'POCKET',
        'SHADOW',
        'ALLEY',
        'CURB',
        'RAIN',
      ],
      outlierWords: ['AHEAD', 'CRIMSON', 'MEASURED', 'NEATLY'],
    },
    clueSummaries: {
      main:
        'Coincidence runs out when the chalk arrives before your shoes do.',
      outliers: {
        AHEAD: 'Marks laid down in wet chalk minutes before Ray chooses the corner.',
        CRIMSON: 'The rival reader\'s ink marking threads Ray declined to claim.',
        MEASURED: 'Doorframe marks set precisely at shoulder height.',
        NEATLY: 'Traffic, lights, and empty streets lining up too cleanly to be chance.',
      },
    },
  },
  {
    id: 15,
    caseNumber: '005C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 5,
    title: 'Reading the Counter-Map',
    mainTheme: { name: 'DIVERGENCE', icon: '🧭' },
    outlierTheme: { name: 'CREED', icon: '🩸' },
    attempts: 5,
    dailyIntro:
      'The interpretation you turned away now has a believer walking Marden\'s wet streets. Commit to how you answer them.',
    briefing: {
      summary:
        'Decide whether The Other Reader is a human rival charting the rejected reading or the Under-Map itself mirroring Ray back.',
      objectives: [
        'Weigh every surfaced truth against the rival counter-marks.',
        'Commit your Chapter 5 belief on the Theory screen.',
        'Brace for the city to answer your sealed reading.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '005C-rival-creed',
          imageKey: 'voice',
          title: 'THE REJECTED LINE',
          subtitle: 'GAINING GROUND',
          detail:
            'From the same cold seals and missing sheets, another reader drew the opposite conclusion and staked themselves on it.',
        },
        {
          id: '005C-chalk-tally',
          imageKey: 'sparkle',
          title: 'COUNTER TALLY',
          subtitle: 'MARDEN WALLS',
          detail:
            'Every time Ray misreads a thread, the rival lines grow sharper across the city brickwork.',
        },
        {
          id: '005C-wet-glass',
          imageKey: 'silence',
          title: 'TWO SILHOUETTES',
          subtitle: 'HARBOR RAIN',
          detail:
            'One standing on the surface curb, one leaning in the darkened window reflection across the street.',
        },
      ],
    },
    board: {
      mainWords: [
        'CREED',
        'THREAD',
        'SIGNS',
        'GROUND',
        'SHADOW',
        'GLASS',
        'RAIN',
        'INK',
        'MAP',
        'SILHOUETTE',
        'BRICK',
        'LIGHT',
      ],
      outlierWords: ['MIRROR', 'RIVAL', 'CHALK', 'TRACKED'],
    },
    clueSummaries: {
      main:
        'You are no longer the only cartographer in Marden. Name what stalks your lines.',
      outliers: {
        MIRROR: 'A rival believer interpreting every same clue in exact inversion.',
        RIVAL: 'The Other Reader stepping out of rumor toward a name and face.',
        CHALK: 'Fresh survey dust left on Ray\'s own threshold.',
        TRACKED: 'The quiet certainty that the map is charting its mapmaker.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 6: CHASE: Margins in Silver
  // ==========================================================================
  {
    id: 16,
    caseNumber: '006A',
    isDynamic: true,
    day: 6,
    title: 'Margins in Silver',
    mainTheme: { name: 'PROVENANCE', icon: '✒️' },
    outlierTheme: { name: 'TIMELINE', icon: '⏳' },
    attempts: 4,
    dailyIntro:
      'Margot Perrin\'s name and silver marginalia surface in Marden plats decades before she supposedly arrived in the city.',
    briefing: {
      summary:
        'Follow the silver marginalia from old sewer surveys into the freight-cut infrastructure before your trail closes.',
      objectives: [
        'Cross-reference Perrin\'s 1952 clipping against 1961 sewer margins.',
        'Trace the pedestrian cut running under the elevated freight line.',
        'Stay moving when doors start opening above you in the stairwell.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '006A-silver-margin',
          imageKey: 'sparkle',
          title: '1961 MARGINALIA',
          subtitle: 'SILVER INK',
          detail:
            'Delicate silver notes in the margin of a 1961 drainage plat that shift a quarter inch left under a desk lamp.',
        },
        {
          id: '006A-corliss-stair',
          imageKey: 'default',
          title: 'CORLISS & NINTH',
          subtitle: 'ELEVEN TREADS',
          detail:
            'Eleven steps to the half-landing, eleven to the street door, and a latch opening quietly two floors above.',
        },
        {
          id: '006A-freight-cut',
          imageKey: 'silence',
          title: 'FREIGHT CUT',
          subtitle: '180 YARDS',
          detail:
            'A tiled pedestrian tunnel poured in 1988, measured on file at exactly one hundred eighty yards from mouth to mouth.',
        },
      ],
    },
    board: {
      mainWords: [
        'STAIRWELL',
        'TREADS',
        'LANDING',
        'LATCH',
        'FREIGHT',
        'TILE',
        'SODIUM',
        'SEWER',
        'PLAT',
        'BOOTS',
        'CORLISS',
        'NINTH',
      ],
      outlierWords: ['SILVER', 'DECADES', 'SLIDING', 'UNAGED'],
    },
    clueSummaries: {
      main:
        'Margot Perrin\'s ink belongs to an older Marden than public records allow. Keep moving.',
      outliers: {
        SILVER: 'Ink that glides across vellum like a coin submerged under moving water.',
        DECADES: 'Signatures appearing cleanly across seventy-three years of civic files.',
        SLIDING: 'Marginal notes refusing to stay anchored to a fixed spot on the page.',
        UNAGED: 'The same poised silhouette photographed in 1952 and standing in Marden today.',
      },
    },
  },
  {
    id: 17,
    caseNumber: '006B',
    isDynamic: true,
    day: 6,
    title: 'Two Hundred Fifty Yards',
    mainTheme: { name: 'PURSUIT', icon: '🏃' },
    outlierTheme: { name: 'DISTORTION', icon: '🚇' },
    attempts: 4,
    dailyIntro:
      'Footsteps follow unhurried into the tiled pedestrian tunnel under the freight cut. Sodium lamps every twelve feet, and the count passes fifteen.',
    briefing: {
      summary:
        'Outrun pursuit through distorted urban geometry where a hundred-eighty-yard tunnel keeps growing underfoot.',
      objectives: [
        'Count the sodium lamps inside the 1988 pedestrian tunnel.',
        'Reach the far mouth without losing your footing in the rain.',
        'Check which side of the freight cut you actually emerged on.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '006B-twenty-one-lamps',
          imageKey: 'sparkle',
          title: 'TWENTY-ONE LAMPS',
          subtitle: '250 YARDS',
          detail:
            'Fifteen lamps at twelve-foot spacing equals one hundred eighty yards. Tonight Ray counted twenty-one cold tiles of sodium glare.',
        },
        {
          id: '006B-wrong-side',
          imageKey: 'silence',
          title: 'WRONG SIDE',
          subtitle: 'FREIGHT TRACKS',
          detail:
            'The freight cut sat on his left going in and stayed on his left coming out. Go under a thing and it changes sides.',
        },
        {
          id: '006B-ladder-deck',
          imageKey: 'default',
          title: 'TRACK DECK',
          subtitle: 'HARBOR VIEW',
          detail:
            'Ray climbed the wet maintenance ladder above the tunnel mouth and watched nobody emerge from the footsteps behind him.',
        },
      ],
    },
    board: {
      mainWords: [
        'TUNNEL',
        'SODIUM',
        'TILES',
        'RUNG',
        'LADDER',
        'DECK',
        'RAIL',
        'STEPS',
        'RAIN',
        'STRIDE',
        'MOUTH',
        'ROOFTOP',
      ],
      outlierWords: ['TWENTYONE', 'STRETCHED', 'LEFT', 'NOBODY'],
    },
    clueSummaries: {
      main:
        'The arithmetic comes out the same every time, and the city still refuses to obey it.',
      outliers: {
        TWENTYONE: 'Six extra sodium lamps stretching a 1988 concrete bore seventy yards past its plat.',
        STRETCHED: 'Poured concrete expanding under pursuit without cracking a single tile.',
        LEFT: 'Emerging from beneath the cut with the tracks still sitting on the wrong shoulder.',
        NOBODY: 'Unhurried footsteps echoing clear to the mouth, followed by an empty wet exit.',
      },
    },
  },
  {
    id: 18,
    caseNumber: '006C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 6,
    title: 'Wrong Side of the Cut',
    mainTheme: { name: 'ESCAPE', icon: '🌧️' },
    outlierTheme: { name: 'SHIFT', icon: '📐' },
    attempts: 5,
    dailyIntro:
      'Standing on the humming track deck with wet boots and broken arithmetic, Ray seals what the city just proved.',
    briefing: {
      summary:
        'Decide whether Marden stretches in response to attention or whether Perrin\'s older silver architecture sits permanently beneath the tracks.',
      objectives: [
        'Weigh the tunnel lamp count against the 1961 silver marginalia.',
        'Choose between the geometry-shift and older-provenance readings.',
        'Seal your Chapter 6 belief before descending beneath the viaduct.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '006C-track-hum',
          imageKey: 'default',
          title: 'HUMMING RAIL',
          subtitle: 'ABOVE THE MARKET',
          detail:
            'Below the elevated steel line, Underbridge stalls fold down their wet tarpaulins in the dark.',
        },
        {
          id: '006C-arithmetic',
          imageKey: 'sparkle',
          title: 'THE ARITHMETIC',
          subtitle: '180 VS 250',
          detail:
            'A surveyor\'s chain does not stretch. Either the city bends to the count or the tunnel passes through somewhere else.',
        },
        {
          id: '006C-silver-signature',
          imageKey: 'silence',
          title: 'OLDER HAND',
          subtitle: 'MARGIN NOTES',
          detail:
            'Silver lines written along civic borders long before Ray ever pulled a plat.',
        },
      ],
    },
    board: {
      mainWords: [
        'VIADUCT',
        'TARPAULIN',
        'ARITHMETIC',
        'CHAIN',
        'TRACKS',
        'STEEL',
        'CONCRETE',
        'HARBOR',
        'RAIN',
        'BOOTS',
        'HUM',
        'DARK',
      ],
      outlierWords: ['TUNNEL', 'STRETCH', 'MARGIN', 'SILVER'],
    },
    clueSummaries: {
      main:
        'You survived the cut and landed on the wrong side of the rails. Name what bent the map.',
      outliers: {
        TUNNEL: 'The tiled passage that added seventy impossible yards under pursuit.',
        STRETCH: 'Urban space elongating whenever Ray counts the fixtures aloud.',
        MARGIN: 'Old silver notations mapping spaces the surface engineers paved over.',
        SILVER: 'The cold metallic medium linking Perrin to Marden\'s earliest foundations.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 7: BETRAYAL / THE QUAKE: Underbridge Crossing
  // ==========================================================================
  {
    id: 19,
    caseNumber: '007A',
    isDynamic: true,
    day: 7,
    title: 'Underbridge Crossing',
    mainTheme: { name: 'MARKET', icon: '☂️' },
    outlierTheme: { name: 'STALL 19', icon: '🌊' },
    attempts: 4,
    dailyIntro:
      'The wet night market beneath the elevated freight viaduct opens at low tide. Between pillar eighteen and twenty sits warm concrete.',
    briefing: {
      summary:
        'Cross under three separate rains into Underbridge Market and investigate the clean rectangle where Stall Nineteen belongs.',
      objectives: [
        'Walk the numbered concrete pillars under the freight viaduct.',
        'Question the umbrella seller keeping her ledger beside the gap.',
        'Touch the warm carved symbol hidden inside the pillar concrete.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '007A-three-rains',
          imageKey: 'default',
          title: 'UNDERBRIDGE MARKET',
          subtitle: 'THREE RAINS',
          detail:
            'Water spilling off the elevated tracks onto tarps and into aisles lit like weak tea by sodium pillars.',
        },
        {
          id: '007A-pillar-gap',
          imageKey: 'sparkle',
          title: 'NO NINETEEN',
          subtitle: 'WARM CONCRETE',
          detail:
            'Stencils jump straight from eighteen to twenty, leaving a clean rectangle warm to the palm after eleven sunless days.',
        },
        {
          id: '007A-black-umbrellas',
          imageKey: 'voice',
          title: 'STALL TWENTY',
          subtitle: 'BLACK UMBRELLAS',
          detail:
            'Dozens of open black umbrellas hanging upside down like bats while their keeper insists nineteen never existed.',
        },
      ],
    },
    board: {
      mainWords: [
        'PILLAR',
        'STENCIL',
        'TARP',
        'UMBRELLA',
        'AISLE',
        'GENERATOR',
        'BULB',
        'PUDDLE',
        'LEDGER',
        'SHOEBOX',
        'CONCRETE',
        'VIADUCT',
      ],
      outlierWords: ['NINETEEN', 'WARM', 'CHISELED', 'LOWTIDE'],
    },
    clueSummaries: {
      main:
        'Even the market below the tracks dropped nineteen from its sequence. Feel the warm stone.',
      outliers: {
        NINETEEN: 'The missing stall matching the 1974 archive plat and Sheet Nineteen.',
        WARM: 'Concrete holding summer heat through eleven consecutive days of cold harbor rain.',
        CHISELED: 'Three strokes and a closed loop cut shallow into the pillar and packed with cold wax.',
        LOWTIDE: 'The narrow harbor hour when Underbridge stalls display goods without provenance.',
      },
    },
  },
  {
    id: 20,
    caseNumber: '007B',
    isDynamic: true,
    day: 7,
    title: 'The Quake',
    mainTheme: { name: 'REVERSAL', icon: '⚡' },
    outlierTheme: { name: 'MOTIF', icon: '🔮' },
    attempts: 4,
    dailyIntro:
      'THE QUAKE: The oldest motif Ray trusted since November 14th turns over in his palm and reveals a darker meaning without breaking a single truth.',
    briefing: {
      summary:
        'Confront the structural reversal at the heart of the season while The Other Reader gains ground from the shock.',
      objectives: [
        'Re-read your oldest recurring motif under Stall Nineteen\'s light.',
        'Hold every revealed truth steady even as their frame inverts.',
        'Track what The Other Reader just claimed while you hesitated.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '007B-inverted-motif',
          imageKey: 'sparkle',
          title: 'OLDEST MOTIF',
          subtitle: 'NEW MEANING',
          detail:
            'Nothing Ray mapped was false, yet everything he thought was guiding him home may have been pinning him in place.',
        },
        {
          id: '007B-unsent-mail',
          imageKey: 'silence',
          title: 'UNCLAIMED MAIL',
          subtitle: 'NO PROVENANCE',
          detail:
            'Secondhand envelopes and brass keys resting on wet oilcloth beneath the swinging tungsten bulb.',
        },
        {
          id: '007B-foil-gain',
          imageKey: 'keeper',
          title: 'GAINING GROUND',
          subtitle: 'RIVAL READING',
          detail:
            'Across the aisle, a familiar dark coat moves away through the rain, already one step ahead of the reversal.',
        },
      ],
    },
    board: {
      mainWords: [
        'OILCLOTH',
        'TUNGSTEN',
        'PROVENANCE',
        'SHUTTER',
        'DOORKNOB',
        'PIGEON',
        'ASPHALT',
        'KEY',
        'ENVELOPE',
        'PALM',
        'COAT',
        'RAIN',
      ],
      outlierWords: ['QUAKE', 'INVERTED', 'STAKED', 'DARKER'],
    },
    clueSummaries: {
      main:
        'Every truth still stands, yet the whole map just tilted beneath Ray\'s boots.',
      outliers: {
        QUAKE: 'The mid-season turn that reframes every mark Ray has carried since Chapter 1.',
        INVERTED: 'A familiar sign suddenly reading from the opposite side of the lock.',
        STAKED: 'Realizing lamps along the road can also be stakes marking a lot.',
        DARKER: 'A heavier truth hidden inside the exact evidence already surfaced.',
      },
    },
  },
  {
    id: 21,
    caseNumber: '007C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 7,
    title: 'A Map Rewritten',
    mainTheme: { name: 'UPHEAVAL', icon: '🌊' },
    outlierTheme: { name: 'READINGS', icon: '⚖️' },
    attempts: 5,
    dailyIntro:
      'Holding a map he can no longer read the old way, Ray decides what Stall Nineteen and the inverted motif truly demand.',
    briefing: {
      summary:
        'Commit to your post-Quake reading of the Under-Map while low tide recedes beneath the viaduct.',
      objectives: [
        'Reconcile your oldest motif with tonight\'s reversal.',
        'Choose between the survey-stake and preserved-relic readings.',
        'Seal your Chapter 7 belief as the third act begins.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '007C-survey-stakes',
          imageKey: 'silence',
          title: 'SURVEY STAKES',
          subtitle: 'FOUR CORNERS',
          detail:
            'Marks driven around a lot before the crew arrives to claim what stands inside.',
        },
        {
          id: '007C-kept-relics',
          imageKey: 'sparkle',
          title: 'KEPT RELICS',
          subtitle: 'STALL NINETEEN',
          detail:
            'Objects, numbers, and rooms preserved in the gap after surface Marden threw them away.',
        },
        {
          id: '007C-rising-tide',
          imageKey: 'default',
          title: 'TURNING TIDE',
          subtitle: 'VIADUCT PILLARS',
          detail:
            'Harbor water climbing the pilings while the market packs away its swinging bulbs.',
        },
      ],
    },
    board: {
      mainWords: [
        'PILINGS',
        'HARBOR',
        'SHUTTER',
        'TARPS',
        'CONCRETE',
        'MOTIF',
        'PALM',
        'WAX',
        'AISLE',
        'UMBRELLA',
        'LANTERN',
        'FOG',
      ],
      outlierWords: ['STAKES', 'VIADUCT', 'STALL', 'RELIC'],
    },
    clueSummaries: {
      main:
        'The ground shifted under the Underbridge tracks. Seal the reading you will carry forward.',
      outliers: {
        STAKES: 'Corner markers driven to enclose Ray inside a deliberate survey.',
        VIADUCT: 'The riveted steel boundary where the hidden market surfaces at low tide.',
        STALL: 'Stall Nineteen, missing from the stencil count yet warm beneath the paint.',
        RELIC: 'Cast-off pieces of an older Marden preserved in the Under-Map.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 8: CONFRONTATION: The Fractured Glass
  // ==========================================================================
  {
    id: 22,
    caseNumber: '008A',
    isDynamic: true,
    day: 8,
    title: 'The Fractured Glass',
    mainTheme: { name: 'SKYLINE', icon: '🏙️' },
    outlierTheme: { name: 'FRACTURE', icon: '💎' },
    attempts: 4,
    dailyIntro:
      'Sealed beliefs begin to bend Marden\'s skyline. Across wet storefront glass, the harbor towers no longer match the street outside.',
    briefing: {
      summary:
        'Follow the hairline fractures spreading across Marden windows toward a direct confrontation with the rival worldview.',
      objectives: [
        'Document how your earlier sealed beliefs are reshaping reflections.',
        'Trace the hairline cracks appearing along harbor glass.',
        'Prepare to face the voice carrying the opposite reading.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '008A-bent-skyline',
          imageKey: 'sparkle',
          title: 'BENT SKYLINE',
          subtitle: 'WET STOREFRONT',
          detail:
            'When a freight train crosses the elevated line, the whole reflected grid slides two inches left and stays there.',
        },
        {
          id: '008A-hairline-crack',
          imageKey: 'silence',
          title: 'CRIMSON FRACTURE',
          subtitle: 'REFLECTION SEAM',
          detail:
            'Thin red fault lines crossing reflections wherever Ray\'s sealed reading clashes with The Other Reader\'s creed.',
        },
        {
          id: '008A-harbor-towers',
          imageKey: 'default',
          title: 'HARBOR GLASS',
          subtitle: 'ORANGE SMEARS',
          detail:
            'Rain crawling sideways across floor-to-ceiling panes high above the river seam.',
        },
      ],
    },
    board: {
      mainWords: [
        'STOREFRONT',
        'TOWER',
        'RIVER',
        'PANE',
        'TRAIN',
        'ELEVATED',
        'HALO',
        'REFLECTION',
        'HARBOR',
        'MIST',
        'GRID',
        'STREET',
      ],
      outlierWords: ['FRACTURE', 'SLIDING', 'BENT', 'TWO'],
    },
    clueSummaries: {
      main:
        'Your sealed readings are no longer private notes. They are leaning into Marden\'s glass.',
      outliers: {
        FRACTURE: 'Hairline cracks splitting wet reflections along contested Under-Map threads.',
        SLIDING: 'The reflected city shifting two inches off true whenever a train passes.',
        BENT: 'Towers and streetlamps warping subtly to fit the beliefs sealed at thresholds.',
        TWO: 'Two competing versions of the harbor grid fighting over the same glass.',
      },
    },
  },
  {
    id: 23,
    caseNumber: '008B',
    isDynamic: true,
    day: 8,
    title: 'The Rival Reading',
    mainTheme: { name: 'CONFRONTATION', icon: '🗣️' },
    outlierTheme: { name: 'CONVICTION', icon: '🔥' },
    attempts: 4,
    dailyIntro:
      'Face to face with Margot Perrin or The Other Reader holding the rival worldview. Worse than threats: their reading makes sense.',
    briefing: {
      summary:
        'Stand your ground in a direct clash of interpretations where the opposing case explains seams Ray could not.',
      objectives: [
        'Hear the rival reading out without blinking first.',
        'Spot the one cost their clean explanation refuses to name.',
        'Walk away with your own map intact.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '008B-unturned-glass',
          imageKey: 'voice',
          title: 'UNTURNED GLASS',
          subtitle: 'STEADY HANDS',
          detail:
            'A glass turned a quarter turn without drinking, and eyes that arrive at the answer half a second ahead of the room.',
        },
        {
          id: '008B-coherent-case',
          imageKey: 'keeper',
          title: 'COHERENT READING',
          subtitle: 'RIVAL LOGIC',
          detail:
            'An argument sharp enough to account for every missing sheet, every vanished name, and every cold wax seal.',
        },
        {
          id: '008B-rolled-corner',
          imageKey: 'silence',
          title: 'SOFT NOTEBOOK CORNER',
          subtitle: 'RAY\'S TELL',
          detail:
            'Ray catching himself rolling the paper corner between thumb and finger, then setting his hand flat on the table.',
        },
      ],
    },
    board: {
      mainWords: [
        'CHAIR',
        'ELEVATOR',
        'SILL',
        'WINDOW',
        'VOICE',
        'ARGUMENT',
        'QUESTION',
        'RULE',
        'ANSWER',
        'SILENCE',
        'COAT',
        'TABLE',
      ],
      outlierWords: ['COHERENT', 'PERMISSION', 'LODGED', 'RIVAL'],
    },
    clueSummaries: {
      main:
        'The hardest rival is one whose map almost fits better than yours.',
      outliers: {
        COHERENT: 'A worldview tight enough to explain anomalies Ray left hanging.',
        PERMISSION: 'The stinging accusation that Ray came looking for permission, not truth.',
        LODGED: 'A shard of the rival argument that stays under Ray\'s ribs after the door closes.',
        RIVAL: 'The voice on the far side of the Under-Map refusing to yield an inch.',
      },
    },
  },
  {
    id: 24,
    caseNumber: '008C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 8,
    title: 'An Unfinished Argument',
    mainTheme: { name: 'CLASH', icon: '⚖️' },
    outlierTheme: { name: 'STAND', icon: '💎' },
    attempts: 5,
    dailyIntro:
      'Ray leaves the glass room with the argument unfinished and something of the rival reading lodged beside his notebook.',
    briefing: {
      summary:
        'Commit to how beliefs bend Marden and draw the line you refuse to cross in the final chapters.',
      objectives: [
        'Weigh the fractured reflections against the rival argument.',
        'Choose between belief-refraction and active resistance.',
        'Seal your Chapter 8 reading before entering the Records Annex.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '008C-rain-glass',
          imageKey: 'sparkle',
          title: 'COUNTED LAMPS',
          subtitle: 'TWELVE FLOORS DOWN',
          detail:
            'Streetlights holding their orange halos steady in the mist, counted without deciding to, yielding a number Ray dislikes.',
        },
        {
          id: '008C-unfinished-line',
          imageKey: 'silence',
          title: 'UNFINISHED LINE',
          subtitle: 'STUBBORN INK',
          detail:
            'Neither side yielded the map; both walked out knowing the next meeting will settle the count.',
        },
        {
          id: '008C-annex-key',
          imageKey: 'default',
          title: 'RECORDS ANNEX',
          subtitle: 'NEXT LEAD',
          detail:
            'A single reference dropped mid-argument pointing straight back to Box Forty-Four in the restricted stacks.',
        },
      ],
    },
    board: {
      mainWords: [
        'HALO',
        'LAMPS',
        'FLOOR',
        'RAIN',
        'MARDEN',
        'NOTEBOOK',
        'ELEVATOR',
        'COUNT',
        'PROMISE',
        'RIVER',
        'LIGHT',
        'SEAM',
      ],
      outlierWords: ['GLASS', 'BEND', 'SHARD', 'STAND'],
    },
    clueSummaries: {
      main:
        'The skyline is bending under the weight of sealed beliefs. Choose where you stand.',
      outliers: {
        GLASS: 'Wet harbor panes showing the second city bleeding past the surface grid.',
        BEND: 'Reality leaning subtly toward whichever reading holds the strongest claim.',
        SHARD: 'The uncomfortable piece of rival truth Ray cannot shake loose.',
        STAND: 'Refusing to let a neat explanation erase the people caught inside the map.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 9: BOTTLE EPISODE: The Records Annex
  // ==========================================================================
  {
    id: 25,
    caseNumber: '009A',
    isDynamic: true,
    day: 9,
    title: 'The Records Annex',
    mainTheme: { name: 'VAULT', icon: '🗃️' },
    outlierTheme: { name: 'ERASURE', icon: '📄' },
    attempts: 4,
    dailyIntro:
      'Erased civic deeds point to the heart of the Under-Map. After hours inside the locked Records Annex, one lamp burns over an oak table.',
    briefing: {
      summary:
        'Stay inside the restricted annex stacks and unpack the buried files that link Marden\'s missing plats to Ray\'s own career.',
      objectives: [
        'Unlock the restricted flat-file vaults Ray remembers from his clerk years.',
        'Spread the erased deeds for Bramwell and Fulton across one table.',
        'Trace who has been accessing Box Forty-Four after hours.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '009A-annex-stacks',
          imageKey: 'default',
          title: 'RECORDS ANNEX',
          subtitle: 'RESTRICTED STACKS',
          detail:
            'Rows of green steel cabinets smelling of damp rag paper, old paste, and fifty years of forgotten municipal signatures.',
        },
        {
          id: '009A-erased-deed',
          imageKey: 'silence',
          title: 'ERASED DEEDS',
          subtitle: 'SERIES NINE',
          detail:
            'Property transfers struck cleanly from the public registry while their linen originals stayed sealed in the basement vault.',
        },
        {
          id: '009A-brass-lamp',
          imageKey: 'sparkle',
          title: 'GREEN SHADE',
          subtitle: 'BOTTLE ROOM',
          detail:
            'One table, rain drumming on the high clerestory glass, and nowhere left to step away from the paperwork.',
        },
      ],
    },
    board: {
      mainWords: [
        'VAULT',
        'CABINET',
        'STACKS',
        'RAG',
        'DEED',
        'FOLDER',
        'TAB',
        'PASTE',
        'TABLE',
        'BRASS',
        'CLERESTORY',
        'KEY',
      ],
      outlierWords: ['ANNEX', 'RESTRICTED', 'STRUCK', 'LOCKED'],
    },
    clueSummaries: {
      main:
        'Everything Ray ever filed leads back to this quiet basement room.',
      outliers: {
        ANNEX: 'The damp municipal annex where erased plats sit off the public index.',
        RESTRICTED: 'Series Nine drawers barred to ordinary searchers since 1971.',
        STRUCK: 'Deeds removed cleanly from the open computer rolls while surviving on linen.',
        LOCKED: 'One confined room after dark where every buried fact has to be faced.',
      },
    },
  },
  {
    id: 26,
    caseNumber: '009B',
    isDynamic: true,
    day: 9,
    title: 'Box Forty-Four',
    mainTheme: { name: 'SUBTEXT', icon: '📁' },
    outlierTheme: { name: 'COUNTERSIGN', icon: '✒️' },
    attempts: 4,
    dailyIntro:
      'Behind the folder tab lies a pale-green Civic Archive request slip dated March eleventh, two years ago. Below Ray\'s printed name sits a second line in silver.',
    briefing: {
      summary:
        'Examine the countersigned slip from Box Forty-Four and confront what it reorders about the case two years ago.',
      objectives: [
        'Inspect the pale-green archive call slip dated two days too early.',
        'Read the silver countersignature beneath Ray\'s own printed name.',
        'Hold steady in the silence as two years of guilt rearrange themselves.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '009B-green-slip',
          imageKey: 'sparkle',
          title: 'CALL SLIP',
          subtitle: 'MARCH NINTH',
          detail:
            'Box 44, Series 9, Bramwell Street closures. Countersigned in shifting silver ink two days before the client ever walked into Ray\'s office.',
        },
        {
          id: '009B-with-thanks',
          imageKey: 'silence',
          title: 'WITH THANKS',
          subtitle: 'SHIFTING SILVER',
          detail:
            'Tilted toward the green lamp, the letters slide a quarter inch left like a coin under water: WITH THANKS.',
        },
        {
          id: '009B-bowed-paper',
          imageKey: 'voice',
          title: 'THE ORDER',
          subtitle: 'TWO YEARS AGO',
          detail:
            'The file was pulled before the job existed. Ray had been handed a shovel and pointed at ground already prepared.',
        },
      ],
    },
    board: {
      mainWords: [
        'POCKET',
        'FOLDER',
        'STUB',
        'GREEN',
        'MARCH',
        'LINE',
        'LAMP',
        'COIN',
        'WATER',
        'SHOVEL',
        'GROUND',
        'THUMB',
      ],
      outlierWords: ['FORTYFOUR', 'COUNTERSIGNED', 'NINTH', 'THANKS'],
    },
    clueSummaries: {
      main:
        'One misplaced call slip rewrites the order of the worst case of Ray\'s life.',
      outliers: {
        FORTYFOUR: 'Box 44, Series 9, tying the Bramwell closures directly to Ray\'s past.',
        COUNTERSIGNED: 'A second line inked in silver beneath Ray\'s own neat clerk printing.',
        NINTH: 'Dated March ninth, forty-eight hours before anyone hired Ray to look.',
        THANKS: 'Two cold silver words beneath his name: WITH THANKS.',
      },
    },
  },
  {
    id: 27,
    caseNumber: '009C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 9,
    title: 'The Promise in the Plats',
    mainTheme: { name: 'VERDICT', icon: '📜' },
    outlierTheme: { name: 'DOSSIER', icon: '⚖️' },
    attempts: 5,
    dailyIntro:
      'Before dawn unlocks the Records Annex, Ray decides whether being steered absolves a man or makes the next choice sharper.',
    briefing: {
      summary:
        'Weigh the countersigned Box Forty-Four slip and commit your Chapter 9 reading before climbing toward Perrin\'s vantage.',
      objectives: [
        'Examine the full evidence chain inside the annex.',
        'Choose between the prewritten-ledger and personal-reckoning readings.',
        'Seal your Chapter 9 belief as harbor daylight begins.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '009C-dawn-annex',
          imageKey: 'default',
          title: 'DAWN GLASS',
          subtitle: 'ANNEX EXIT',
          detail:
            'Grey harbor light thinning through the high clerestory windows as Ray closes Box Forty-Four.',
        },
        {
          id: '009C-rigged-order',
          imageKey: 'sparkle',
          title: 'THE ORDER',
          subtitle: 'CAUSE AND EFFECT',
          detail:
            'Knowing the ground was salted changes the map, yet it does not un-send the address Ray handed over.',
        },
        {
          id: '009C-perrin-summons',
          imageKey: 'silence',
          title: 'HIGH-RISE ADDRESS',
          subtitle: 'TWELFTH FLOOR',
          detail:
            'Tucked cleanly behind the last linen plat: a glass tower overlooking the wet harbor.',
        },
      ],
    },
    board: {
      mainWords: [
        'DAWN',
        'ANNEX',
        'LINEN',
        'PLAT',
        'FOLDER',
        'CLERK',
        'SILVER',
        'ARCHIVE',
        'SERIES',
        'BRAMWELL',
        'TABLE',
        'STACKS',
      ],
      outlierWords: ['SLIP', 'BOX', 'GUILT', 'OWNED'],
    },
    clueSummaries: {
      main:
        'You found the countersigned slip at the bottom of the stacks. Seal what it means.',
      outliers: {
        SLIP: 'The pale-green call slip pulled two days before the missing-persons job began.',
        BOX: 'Box Forty-Four, holding the erased hinge between Ray\'s past and Marden\'s Under-Map.',
        GUILT: 'Two years of carrying a ledger that had a second hand on the pen.',
        OWNED: 'Choosing to answer for your own steps even inside someone else\'s design.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 10: RECKONING: Perrin's Vantage
  // ==========================================================================
  {
    id: 28,
    caseNumber: '010A',
    isDynamic: true,
    day: 10,
    title: "Perrin's Vantage",
    mainTheme: { name: 'PENTHOUSE', icon: '🌆' },
    outlierTheme: { name: 'HARBOR', icon: '👁️' },
    attempts: 4,
    dailyIntro:
      'High above the harbor in a stark glass-and-steel penthouse, Margot Perrin watches Marden\'s wet orange grid shift beneath her.',
    briefing: {
      summary:
        'Step out of the private elevator into Perrin\'s penthouse and see how your committed beliefs have reshaped the city below.',
      objectives: [
        'Look out over Marden\'s altered shoreline from twelve floors up.',
        'Press Margot Perrin on the countersigned slip from Box Forty-Four.',
        'Map how the city below reflects the readings you sealed.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '010A-penthouse-glass',
          imageKey: 'default',
          title: "PERRIN'S PENTHOUSE",
          subtitle: 'THREE SIDES GLASS',
          detail:
            'Built for watching rather than living: dark slate floors, zero clutter, and Marden stretched below in wet orange smears.',
        },
        {
          id: '010A-harbor-grid',
          imageKey: 'sparkle',
          title: 'SHIFTED GRID',
          subtitle: 'SEALED BELIEFS',
          detail:
            'Districts glowing subtly where Ray connected truths, and dark seams widening where misreadings gave the foil room.',
        },
        {
          id: '010A-perrin-stillness',
          imageKey: 'voice',
          title: 'MARGOT PERRIN',
          subtitle: 'AT THE WINDOW',
          detail:
            'Standing with her back to the elevator, waiting for Ray to name the shape he sees from above.',
        },
      ],
    },
    board: {
      mainWords: [
        'ELEVATOR',
        'SLATE',
        'WINDOW',
        'HARBOR',
        'ORANGE',
        'RIVER',
        'TWELFTH',
        'RAIN',
        'CHAIR',
        'GLASS',
        'SKYLINE',
        'LIGHTS',
      ],
      outlierWords: ['VANTAGE', 'WATCHING', 'PROMISE', 'RESPECTED'],
    },
    clueSummaries: {
      main:
        'From twelve floors up, the Under-Map is no longer a notebook diagram. It is the city.',
      outliers: {
        VANTAGE: 'A stark high-rise perch built to observe how Marden answers sealed readings.',
        WATCHING: 'Floor-to-ceiling panes built for surveillance rather than shelter.',
        PROMISE: 'Perrin\'s creed: a map is a promise, and breaking it makes the city break back.',
        RESPECTED: 'Every surfaced truth glowing steady across the rain-washed grid below.',
      },
    },
  },
  {
    id: 29,
    caseNumber: '010B',
    isDynamic: true,
    day: 10,
    title: 'The Five Anchors',
    mainTheme: { name: 'TOPOGRAPHY', icon: '🧭' },
    outlierTheme: { name: 'ANCHORS', icon: '⚓' },
    attempts: 4,
    dailyIntro:
      'Five threshold sites and five vanished names lock into one deliberate geometry spanning Marden\'s waterfront and rail cuts.',
    briefing: {
      summary:
        'Trace the five anchors across Marden and position every remaining active thread for the convergence.',
      objectives: [
        'Link Fulton Exchange, Underbridge, Pell Street, the Annex, and the Freight Cut.',
        'Account for the five names that left Marden\'s public ledgers.',
        'See what happens when all five anchors align at once.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '010B-five-points',
          imageKey: 'sparkle',
          title: 'FIVE ANCHORS',
          subtitle: 'ONE GEOMETRY',
          detail:
            'Five sites across Marden forming a closed figure around the harbor, each marked by the same cold compass-and-eye.',
        },
        {
          id: '010B-five-names',
          imageKey: 'silence',
          title: 'FIVE NAMES',
          subtitle: 'VANISHED LIST',
          detail:
            'Sal\'s two vanished men, the man from two years ago, and two older entries from 1952 bound into one ledger.',
        },
        {
          id: '010B-alignment',
          imageKey: 'keeper',
          title: 'NOVEMBER 28TH',
          subtitle: 'CONVERGENCE',
          detail:
            'Fourteen days since the black envelope arrived, and every line on the Under-Map now points to tonight.',
        },
      ],
    },
    board: {
      mainWords: [
        'FULTON',
        'VIADUCT',
        'ANNEX',
        'CUT',
        'PELL',
        'HARBOR',
        'GEOMETRY',
        'COMPASS',
        'NAMES',
        'FIGURE',
        'SITE',
        'LEDGER',
      ],
      outlierWords: ['FIVE', 'ANCHORS', 'ALIGNED', 'CLOSED'],
    },
    clueSummaries: {
      main:
        'The scattered sites were never separate anomalies. They are five pins holding two cities together.',
      outliers: {
        FIVE: 'Five linked places and five vanished witnesses forming one complete lock.',
        ANCHORS: 'Load-bearing thresholds keeping Marden\'s surface and under-side aligned.',
        ALIGNED: 'Every active thread converging on the exact date stamped on Ray\'s first photo.',
        CLOSED: 'A figure completing itself as November 28th arrives.',
      },
    },
  },
  {
    id: 30,
    caseNumber: '010C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 10,
    title: 'Breaking the Promise',
    mainTheme: { name: 'RECKONING', icon: '⚡' },
    outlierTheme: { name: 'STAKES', icon: '🏛️' },
    attempts: 5,
    dailyIntro:
      'Competing readings collide high above the harbor. Ray owns the cost of his mapping and chooses what the five anchors truly hold.',
    briefing: {
      summary:
        'Decide whether the five anchors keep Marden whole or trap the city inside Margot Perrin\'s private lock.',
      objectives: [
        'Review every connection across your constellation Under-Map.',
        'Choose between the five-anchors promise and the vantage-lock readings.',
        'Seal your Chapter 10 belief before the rain begins to thin.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '010C-harbor-seam',
          imageKey: 'sparkle',
          title: 'RIVER SEAM',
          subtitle: 'SHIMMERING LINE',
          detail:
            'The black river stitching Marden\'s districts together now carries a pale cyan edge along every bridge piling.',
        },
        {
          id: '010C-perrin-offer',
          imageKey: 'voice',
          title: 'THE CHOICE',
          subtitle: 'PROMISE OR LOCK',
          detail:
            'Perrin does not reach for a weapon; she leaves the window open and asks what Ray intends to keep.',
        },
        {
          id: '010C-final-approach',
          imageKey: 'silence',
          title: 'DOCK ROAD',
          subtitle: 'TONIGHT',
          detail:
            'Far below past the darkened canneries, the windows of Fulton Exchange begin to glow through the soap.',
        },
      ],
    },
    board: {
      mainWords: [
        'PENTHOUSE',
        'RIVER',
        'BRIDGE',
        'CANNERY',
        'SOAP',
        'GLOW',
        'BELIEF',
        'COST',
        'WINDOW',
        'MAP',
        'CITY',
        'NIGHT',
      ],
      outlierWords: ['ANCHOR', 'PROMISE', 'TOWER', 'LOCK'],
    },
    clueSummaries: {
      main:
        'Fulton Exchange is lit from inside. Seal your reading before descending to Dock Road.',
      outliers: {
        ANCHOR: 'One of five points keeping two overlapping layers from tearing apart.',
        PROMISE: 'The unspoken contract binding Marden\'s citizens to the ground they walk.',
        TOWER: 'Perrin\'s glass vantage surveying every move across the harbor.',
        LOCK: 'A closed mechanism holding the city hostage to a single reader.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 11: CLIMAX: The Thinning Rain
  // ==========================================================================
  {
    id: 31,
    caseNumber: '011A',
    isDynamic: true,
    day: 11,
    title: 'The Thinning Rain',
    mainTheme: { name: 'CONVERGENCE', icon: '🌧️' },
    outlierTheme: { name: 'SEAM', icon: '⚡' },
    attempts: 4,
    dailyIntro:
      'Two versions of Marden fight to occupy the same wet street. Rain hangs silver between the streetlights as Ray walks toward Dock Road.',
    briefing: {
      summary:
        'Cross Marden while both cities press into the same brickwork and every active thread pulls toward Fulton Exchange.',
      objectives: [
        'Navigate streets where older 1952 stone overlaps modern asphalt.',
        'Hold onto the truths you surfaced as the air thins.',
        'Reach the lit doorway past the coastal canneries.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '011A-suspended-rain',
          imageKey: 'sparkle',
          title: 'THINNING RAIN',
          subtitle: 'NOVEMBER 28TH',
          detail:
            'Harbor rain slowing mid-fall under sodium halos, revealing double-exposed brickwork behind every wet cornice.',
        },
        {
          id: '011A-double-street',
          imageKey: 'silence',
          title: 'TWO STREETS',
          subtitle: 'ONE BLOCK',
          detail:
            'The exact watermark Ray saw on the first night now standing solid in rain-slick stone beside Tully\'s corner.',
        },
        {
          id: '011A-dock-beacon',
          imageKey: 'default',
          title: 'LIT WINDOWS',
          subtitle: 'FULTON EXCHANGE',
          detail:
            'Cold pale light shining cleanly through the soaped glass at the dead end of Dock Road.',
        },
      ],
    },
    board: {
      mainWords: [
        'CORNICE',
        'ASPHALT',
        'COBBLESTONE',
        'HALO',
        'CORNER',
        'HARBOR',
        'FOG',
        'STREET',
        'STEP',
        'COAT',
        'RAIN',
        'DOCK',
      ],
      outlierWords: ['THINNING', 'OVERLAP', 'SUSPENDED', 'DOUBLE'],
    },
    clueSummaries: {
      main:
        'November 28th has arrived, and the seam between both cities is wide open.',
      outliers: {
        THINNING: 'Harbor rain hanging half-suspended as the boundary wears translucent.',
        OVERLAP: '1952 masonry and modern brick sharing the exact same street corners.',
        SUSPENDED: 'Time and weather pausing at the edge of the threshold.',
        DOUBLE: 'Both versions of Marden standing audible and solid on the same block.',
      },
    },
  },
  {
    id: 32,
    caseNumber: '011B',
    isDynamic: true,
    day: 11,
    title: 'The Open Exchange',
    mainTheme: { name: 'THRESHOLD', icon: '🚪' },
    outlierTheme: { name: 'CROSSING', icon: '🕯️' },
    attempts: 4,
    dailyIntro:
      'The rusted padlock at Fulton Exchange lies open on the cobblestones. Every thread Ray mapped converges inside the lit hall.',
    briefing: {
      summary:
        'Step across the Fulton Exchange threshold where Margot Perrin, The Other Reader, and the complete Under-Map meet.',
      objectives: [
        'Examine the unchained doorway and the glowing compass-and-eye floor.',
        'Face the full consequence of every belief that held or broke.',
        'Prepare for an irreversible step inside the exchange.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '011B-open-padlock',
          imageKey: 'silence',
          title: 'BROKEN RUST',
          subtitle: 'UNCHAINED DOOR',
          detail:
            'The orange iron padlock rests cleanly unlatched on wet stone beside the compass-and-eye jamb.',
        },
        {
          id: '011B-exchange-hall',
          imageKey: 'sparkle',
          title: 'EXCHANGE HALL',
          subtitle: '1952 LIGHT',
          detail:
            'Inside the soaped facade stands the exact lit hall from the 1952 newspaper clipping, dry, quiet, and waiting.',
        },
        {
          id: '011B-waiting-figures',
          imageKey: 'voice',
          title: 'CONVERGENCE',
          subtitle: 'FINAL FLOOR',
          detail:
            'Every thread Ray connected glows faintly in the stone mortar underfoot, ready to be answered.',
        },
      ],
    },
    board: {
      mainWords: [
        'HALL',
        'COBBLESTONE',
        'TIMBER',
        'MORTAR',
        'FLOOR',
        'LIGHT',
        'SILENCE',
        'ARCH',
        'CLIPPING',
        'DOOR',
        'AIR',
        'STONE',
      ],
      outlierWords: ['UNCHAINED', 'CONVERGED', 'DRY', 'WAITING'],
    },
    clueSummaries: {
      main:
        'The door from the letter is open. Every fragment you pinned leads inside.',
      outliers: {
        UNCHAINED: 'Twenty years of rust parted cleanly for November 28th.',
        CONVERGED: 'All five anchors and every active thread meeting under one roof.',
        DRY: 'Warm, still air inside the 1952 hall while harbor storms lash the dock.',
        WAITING: 'The Under-Map poised for one irreversible reading.',
      },
    },
  },
  {
    id: 33,
    caseNumber: '011C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 11,
    title: 'No Turning Back',
    mainTheme: { name: 'CLIMAX', icon: '🌟' },
    outlierTheme: { name: 'COMMITMENT', icon: '⚡' },
    attempts: 5,
    dailyIntro:
      'The Under-Map completes enough to act upon, and acting on it cannot be undone. Stake yourself on what survives the night.',
    briefing: {
      summary:
        'Commit to the irreversible act at Fulton Exchange: hold both maps open side by side or sever the threshold shut.',
      objectives: [
        'Review every truth and motif carried across eleven chapters.',
        'Choose between dual-map synthesis and threshold severance.',
        'Seal the penultimate belief that carries Ray into Chapter 12.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '011C-complete-map',
          imageKey: 'sparkle',
          title: 'COMPLETE FIGURE',
          subtitle: 'UNDER-MAP',
          detail:
            'Every star, connection, and keystone glowing steady across the dark hall floor.',
        },
        {
          id: '011C-synthesis-path',
          imageKey: 'default',
          title: 'BOTH CITIES',
          subtitle: 'SYNTHESIS',
          detail:
            'Letting Marden see both of its maps at once without tearing the seam.',
        },
        {
          id: '011C-severance-path',
          imageKey: 'silence',
          title: 'SHUT THE DOOR',
          subtitle: 'SEVERANCE',
          detail:
            'Drawing the final lock across Fulton Exchange so ordinary streets stay ordinary.',
        },
      ],
    },
    board: {
      mainWords: [
        'HALL',
        'KEYSTONE',
        'SEAM',
        'MARDEN',
        'FULTON',
        'BELIEF',
        'NIGHT',
        'HARBOR',
        'LIGHT',
        'STONE',
        'HAND',
        'PROMISE',
      ],
      outlierWords: ['BOTH', 'BRIDGE', 'SEVER', 'FINAL'],
    },
    clueSummaries: {
      main:
        'What you act upon tonight cannot be unmapped. Seal the penultimate choice.',
      outliers: {
        BOTH: 'Allowing surface Marden and the Under-Map to resolve together.',
        BRIDGE: 'Holding the seam steady so neither city erases the other.',
        SEVER: 'Cutting the five-anchor geometry before the second city takes over.',
        FINAL: 'An irreversible move that leaves Chapter 12 to settle the ledger.',
      },
    },
  },

  // ==========================================================================
  // CHAPTER 12: RESOLUTION: The Closing File
  // ==========================================================================
  {
    id: 34,
    caseNumber: '012A',
    isDynamic: true,
    day: 12,
    title: 'The Closing File',
    mainTheme: { name: 'AFTERMATH', icon: '🌅' },
    outlierTheme: { name: 'SETTLING', icon: '🗺️' },
    attempts: 4,
    dailyIntro:
      'Morning light breaks thin over Marden\'s harbor as both cities settle around the weight of every reading Ray sealed.',
    briefing: {
      summary:
        'Walk back through dawn-lit Marden and witness the aftermath of Fulton Exchange.',
      objectives: [
        'Observe how the streets, signs, and harbor reflections settled.',
        'Trace the final state of your recurring motifs.',
        'Prepare for the last conversation with Margot Perrin.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '012A-harbor-dawn',
          imageKey: 'default',
          title: 'HARBOR DAWN',
          subtitle: 'AFTER THE RAIN',
          detail:
            'Rain easing over the pilings for only the second time this month, gutters emptying onto quiet brick.',
        },
        {
          id: '012A-settled-map',
          imageKey: 'sparkle',
          title: 'SETTLED LINES',
          subtitle: 'THE UNDER-MAP',
          detail:
            'Lines read true hold steady in the morning glass; lines misread flicker faintly at the edges.',
        },
        {
          id: '012A-quiet-tullys',
          imageKey: 'silence',
          title: "ABOVE TULLY'S",
          subtitle: 'THIRD FLOOR',
          detail:
            'The old 1968 zoning sheet hanging slightly low on the left, waiting for one last entry.',
        },
      ],
    },
    board: {
      mainWords: [
        'DAWN',
        'GUTTER',
        'PIGEON',
        'SILL',
        'COFFEE',
        'ZONING',
        'PLASTER',
        'HARBOR',
        'BRICK',
        'QUIET',
        'MORNING',
        'DESK',
      ],
      outlierWords: ['SETTLED', 'AFTER', 'CLEAR', 'STILL'],
    },
    clueSummaries: {
      main:
        'The rain finally stops over Marden. Walk through what remains.',
      outliers: {
        SETTLED: 'Two overlapping cities coming to rest along the lines Ray drew.',
        AFTER: 'The quiet hour after November 28th when every open thread demands an answer.',
        CLEAR: 'Harbor air turning sharp enough to see both maps at once.',
        STILL: 'Reflections holding steady in the gutters for the first time in weeks.',
      },
    },
  },
  {
    id: 35,
    caseNumber: '012B',
    isDynamic: true,
    day: 12,
    title: 'What the Ink Remembers',
    mainTheme: { name: 'CLARITY', icon: '👁️' },
    outlierTheme: { name: 'LEDGER', icon: '✒️' },
    attempts: 4,
    dailyIntro:
      'Every thread, every resolved belief, and the shadow of The Other Reader come due in one final accounting with Margot Perrin.',
    briefing: {
      summary:
        'Close every remaining arc thread with Margot Perrin and face the verdict of your cumulative Clarity.',
      objectives: [
        'Resolve the final standing between Ray Coyle and Margot Perrin.',
        'Account for The Other Reader and the road not taken.',
        'Carry your final truth to the last page of the file.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '012B-silver-ledger',
          imageKey: 'sparkle',
          title: 'SILVER LEDGER',
          subtitle: 'FINAL ENTRY',
          detail:
            'An open ledger catching cool morning light, every sealed reading logged in Ray\'s own backward-leaning hand.',
        },
        {
          id: '012B-perrin-farewell',
          imageKey: 'voice',
          title: 'MARGOT PERRIN',
          subtitle: 'LAST MEETING',
          detail:
            'No further riddles, no more locked doors, only the clean arithmetic of what Ray saw true.',
        },
        {
          id: '012B-other-reader',
          imageKey: 'keeper',
          title: 'THE OTHER READER',
          subtitle: 'FINAL ACCOUNTING',
          detail:
            'Either fading back into rumor where you stood firm, or stepping forward where you let the dark flatter you.',
        },
      ],
    },
    board: {
      mainWords: [
        'ACCOUNTING',
        'PERRIN',
        'HAND',
        'SILVER',
        'PAGE',
        'WINDOW',
        'HARBOR',
        'LIGHT',
        'TRUTH',
        'MOTIF',
        'NOTEBOOK',
        'COYLE',
      ],
      outlierWords: ['CLARITY', 'EARNED', 'VERDICT', 'HELD'],
    },
    clueSummaries: {
      main:
        'The Under-Map keeps honest books. Face what your readings earned.',
      outliers: {
        CLARITY: 'The exact measure of how truly Ray read the hidden world.',
        EARNED: 'Every connection drawn and every belief tested across twelve chapters.',
        VERDICT: 'The city\'s final answer on whether Ray saw clear or reached for comfort.',
        HELD: 'The truths that refused to bend even when the dark pushed back.',
      },
    },
  },
  {
    id: 36,
    caseNumber: '012C',
    isDynamic: true,
    isDecisionPoint: true,
    day: 12,
    title: 'The Final Reading',
    mainTheme: { name: 'RESOLUTION', icon: '📖' },
    outlierTheme: { name: 'CLOSURE', icon: '🕯️' },
    attempts: 4,
    dailyIntro:
      'One final reading decides what Ray Coyle walks out of Marden with. Seal the closing line and shut the dossier.',
    briefing: {
      summary:
        'Commit your final belief on the Theory board and close Season 1 of Dead Letters.',
      objectives: [
        'Review the complete constellation of fragments and revealed truths.',
        'Seal the closing reading Ray Coyle will carry forward.',
        'Cross the final threshold to your earned ending.',
      ],
    },
    evidenceBoard: {
      polaroids: [
        {
          id: '012C-closing-file',
          imageKey: 'default',
          title: 'CASE CLOSED',
          subtitle: 'MARDEN CHRONICLE',
          detail:
            'Twelve chapters folded neatly inside one battered manila dossier on the scarred wooden desk above Tully\'s Bar.',
        },
        {
          id: '012C-cold-seal',
          imageKey: 'silence',
          title: 'THE COMPASS EYE',
          subtitle: 'FIRST AND LAST',
          detail:
            'The dark-red wax seal that started everything on November 14th, resting beside Ray\'s capped fountain pen.',
        },
        {
          id: '012C-open-horizon',
          imageKey: 'sparkle',
          title: 'THE THRESHOLD',
          subtitle: 'WALKING OUT',
          detail:
            'Clear-Eyed, Half-Blind, or Deceived: the harbor waits outside the glass, and the file closes in your hand.',
        },
      ],
    },
    board: {
      mainWords: [
        'DOSSIER',
        'PEN',
        'DESK',
        'HARBOR',
        'MARDEN',
        'CHAPTER',
        'SEAL',
        'TRUTH',
        'CONSTELLATION',
        'GLASS',
        'RAIN',
        'WINDOW',
      ],
      outlierWords: ['CLOSURE', 'WHOLE', 'THRESHOLD', 'ECHO'],
    },
    clueSummaries: {
      main:
        'Twelve chapters mapped. Seal the final reading to close the file.',
      outliers: {
        CLOSURE: 'Every major thread resolved with no artificial cliffhanger left open.',
        WHOLE: 'Both maps of Marden held cleanly in sight at the closing page.',
        THRESHOLD: 'The final doorway deciding what Ray Coyle walks out with.',
        ECHO: 'The quiet resonance of the beliefs that held true to the end.',
      },
    },
  },
];

const mergeBranchingMeta = (caseData) => {
  const meta = BRANCHING_OUTLIER_SETS[caseData.caseNumber];
  if (!meta) {
    return caseData;
  }
  const sets = Array.isArray(meta.sets) ? meta.sets : [];
  if (!sets.length && meta.attempts == null) {
    return caseData;
  }
  const branchingSets = sets.map((set, index) => {
    const normalizedWords = Array.from(
      new Set((set.words || []).map((word) => String(word).toUpperCase())),
    );
    const theme = set.theme
      ? {
          name: set.theme.name || null,
          icon: set.theme.icon || null,
          summary: set.theme.summary || null,
        }
      : null;
    return {
      key: set.optionKey || set.key || String.fromCharCode(65 + index),
      optionKey: set.optionKey || set.key || String.fromCharCode(65 + index),
      label: set.label || null,
      words: normalizedWords,
      theme,
      descriptions: set.descriptions || {},
    };
  });
  const dedupedWords = Array.from(
    new Set(
      branchingSets.flatMap((set) => set.words),
    ),
  );
  const board = caseData.board || {};
  const branchingSetsForBoard = branchingSets.length
    ? branchingSets.map(({ descriptions, ...rest }) => rest)
    : [];
  const updatedBoard =
    branchingSets.length > 0
      ? {
          ...board,
          outlierWords: dedupedWords.length ? dedupedWords : board.outlierWords,
          branchingOutlierSets: branchingSetsForBoard,
        }
      : board;
  let clueSummaries = caseData.clueSummaries || null;
  if (branchingSets.length > 0) {
    const outlierWordSet = new Set(dedupedWords.map((word) => String(word).toUpperCase()));
    const filteredOutliers = {};
    const baseOutliers = caseData.clueSummaries?.outliers || {};
    Object.entries(baseOutliers).forEach(([word, detail]) => {
      if (!word || !detail) return;
      if (outlierWordSet.has(String(word).toUpperCase())) {
        filteredOutliers[word] = detail;
      }
    });
    branchingSets.forEach((set) => {
      Object.entries(set.descriptions || {}).forEach(([word, detail]) => {
        if (!word || !detail) return;
        if (outlierWordSet.has(String(word).toUpperCase())) {
          filteredOutliers[word] = detail;
        }
      });
    });
    clueSummaries = {
      ...(caseData.clueSummaries || {}),
      outliers: filteredOutliers,
    };
  }
  const branchingThemeMeta = branchingSets
    .map((set) => {
      if (!set.theme) return null;
      return {
        key: set.optionKey || set.key,
        optionKey: set.optionKey || set.key,
        name: set.theme.name,
        icon: set.theme.icon,
        summary: set.theme.summary,
      };
    })
    .filter(Boolean);
  return {
    ...caseData,
    attempts: meta.attempts ?? caseData.attempts,
    board: updatedBoard,
    clueSummaries: clueSummaries || caseData.clueSummaries,
    branchingOutlierThemes: branchingThemeMeta.length ? branchingThemeMeta : caseData.branchingOutlierThemes || null,
  };
};

export const SEASON_ONE_CASES = RAW_SEASON_ONE_CASES.map(mergeBranchingMeta);

export const SEASON_ONE_CASE_COUNT = SEASON_ONE_CASES.length;
