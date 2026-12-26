/**
 * Story Bible — Canonical Ground Truth for Dead Letters (Gemini 4 Helium)
 *
 * Immutable canon for Ray Coyle, Margot Perrin, and the coastal-industrial
 * city of Marden. All names are intentionally free of overused AI clichés.
 */

// ============================================================================
// BANNED AI-CLICHÉ NAMES — Enforced when generating supporting NPCs & places
// ============================================================================
export const BANNED_AI_NAMES = {
  firstNames: [
    'Marcus', 'Marco', 'Elias', 'Julian', 'Silas', 'Kael', 'Liam', 'Ethan',
    'Noah', 'Alexander', 'Lucian', 'Cassian', 'Victor', 'Jack', 'Arthur',
    'Leo', 'Adrian', 'Aris', 'Sebastian', 'Callum', 'Rowan', 'Elara', 'Elena',
    'Lyra', 'Sarah', 'Sara', 'Clara', 'Claire', 'Evelyn', 'Emily', 'Lily',
    'Maya', 'Aria', 'Kira', 'Anya', 'Eleanor', 'Mia', 'Luna', 'Victoria',
    'Aurora', 'Seraphina', 'Lena', 'Vera', 'Mara',
  ],
  surnames: [
    'Vance', 'Thorne', 'Voss', 'Chen', 'Blackwell', 'Blackwood', 'Holloway',
    'Halloway', 'Mercer', 'Sterling', 'Moreau', 'Vale', 'Cross', 'Ashford',
    'Rook', 'Finch', 'Corvus', 'Hawthorne', 'Vex', 'Kincaid', 'Rostova',
    'Vasquez', 'Mendez', 'Reyes', 'Caldwell', 'Beaumont', 'Sinclair', 'Kane',
    'Webb', 'Reed', 'Reeves', 'Ashworth', 'Blackthorn', 'Frost', 'Graves',
    'Wren', 'Bellamy',
  ],
  places: [
    'Ashport', 'Ashford', 'Ashwood', 'Ashfall', 'Oakhaven', 'Ravenwood',
    'Ravencrest', 'Blackwood', 'Silverwood', 'Shadowbrook', 'Willowbrook',
    'Thornhaven', 'Eldoria', 'Veridia', 'Westhaven', 'Ironwood', 'Brineglass',
    'Acheron', 'Sentinel', 'Harmon', 'Murphy',
  ],
};

// ============================================================================
// TIMELINE — Ray Coyle's Life & Career (BEFORE the story begins)
// ============================================================================
export const TIMELINE = {
  protagonistHistory: {
    childhood: 'Ray grows up in a small town outside Marden; quiet kid, preferred puzzles and maps to sports',
    18: 'Ray graduates high school with average grades; moves to Marden for community college',
    17: 'Ray works nights stocking shelves at a pharmacy while taking general education classes; no clear career path',
    16: 'Ray gets a part-time job scanning old documents at the county courthouse; discovers he likes the work more than his classes',
    15: 'Ray drops out of college to work full-time as a file clerk at the Marden City Records Office',
    14: 'Ray learns the city filing systems inside and out; becomes the go-to clerk when someone needs an old permit or property deed',
    13: 'Ray gets promoted to research assistant; spends his days pulling zoning plats, deed transfers, and building inspection reports',
    12: 'Ray starts noticing when records fail to match: addresses on one survey missing from the next, streets closed without explanation, permits filed after construction',
    11: 'A lawyer hires Ray for side work tracing property ownership; Ray unwinds a chain of shell companies in two days',
    10: 'Ray leaves the Records Office for a small private investigation firm; takes a pay cut to get away from his desk',
    9: 'Ray learns skip tracing: finding people who do not want to be found through utility ledgers, forwarding slips, and paper trails',
    8: 'Ray works his first missing-person case; learns to walk neighborhoods, listen to bartenders, and check bus-station lockers',
    7: 'Ray develops a habit of relying on paper maps and handwritten notes; he trusts what he can hold in his hands',
    6: 'The PI firm folds; Ray starts freelancing for lawyers, adjusters, and anyone who needs quiet research',
    5: 'Ray earns a reputation for spotting missing entries other investigators overlook; works odd hours for modest rates',
    4: 'Ray tries a corporate security desk job for steady pay; hates sitting still and quits after eight months',
    3: 'Ray returns to freelance work; rents a cheap third-floor office above Tully\'s Bar because the landlord asks no questions',
    2: [
      'Ray takes a missing-persons case: a mother looking for her adult son who cut off all contact',
      'Ray finds him in three weeks; the son had walked away deliberately, had finally gotten clean, and wanted no family contact',
      'Ray turns over the address anyway because the mother paid for it',
      'Two months later Ray reads that the son overdosed after a fight following his mother\'s arrival',
      'Ray cannot prove causation but cannot shake it; he stops taking missing-persons cases altogether',
      'Ray sleeps less, drinks more, lets calls go unanswered, and slips into routine background checks and process serving',
    ],
    1: 'Ray is 35 years old, scraping by on small cash jobs that never require finding anyone',
  },
  storyStart: {
    anchorDate: 'November 14, 2025',
    protagonistAge: 35,
    protagonistState: 'Burned out and guarded, scraping by on routine paperwork; still sharp at spotting patterns, afraid of what happens when he actually finds something',
  },
};

// ============================================================================
// ABSOLUTE FACTS — Immutable Canon
// ============================================================================
export const ABSOLUTE_FACTS = {
  protagonist: {
    fullName: 'Ray Coyle',
    firstName: 'Ray',
    lastName: 'Coyle',
    age: 35,
    formerTitle: 'Freelance investigator, former file clerk at Marden City Records Office',
    currentStatus: 'Burned out and scraping by on routine background checks and process serving; refuses missing-persons work',
    residence: "A cramped third-floor office sublet above Tully's Bar (cheap rent, thin floorboards, jukebox bass rising through the boards)",
    careerLength: '15 years in municipal records and investigation work',
    reputation: 'Used to find discrepancies everyone else missed; now mostly going through the motions',
    vices: ['Drinking too much', 'Insomnia', 'Compulsive note-taking'],
    physicalState: 'Worn down before his time; tired shadowed eyes, light stubble, rumpled charcoal trench coat',
    burnout: 'Two years ago, Ray located a man who did not want to be found; two months after Ray handed over the address, the man relapsed and died',
  },

  antagonist: {
    trueName: 'Margot Perrin',
    firstName: 'Margot',
    lastName: 'Perrin',
    aliasUsed: 'Margot Perrin',
    currentAge: 'Appears early 30s (yet appears unaged in a 1952 newspaper clipping)',
    occupation: 'Information broker (public-facing), true role unknown',
    origin: 'Appeared in Marden municipal records six years ago with zero prior history; claims Marden has always had two maps',
    communication: {
      method: 'Heavy black envelopes sealed with cold dark-red wax pressed with a compass crossed with a closed eye',
      ink: 'Silver ink that refuses cameras and leans toward a light not in the room',
      scent: 'Absent, blank, unsettlingly clean',
    },
    motivation: 'Force Ray to follow the Under-Map until he cannot pretend it is coincidence, then make him stake himself on what he believes',
    philosophy: '"A map is a promise. Break it, and the city breaks back."',
  },

  setting: {
    city: 'Marden',
    atmosphere: 'Rain-soaked coastal-industrial port city, perpetually overcast, sodium streetlight halos, wet brickwork, and too many reflections',
    tone: 'Modern noir mystery thriller that gradually exposes a hidden infrastructural reality beneath the city',
    coreMystery: 'Marden has a second layer, a hidden topology ("the Under-Map") woven through old plats, stairwells, rail cuts, and symbol thresholds',
    keyLocations: {
      tullysBar: "Working-class dive bar beneath Ray's third-floor office; run by Tully, jukebox vibrating through the boards",
      rayOffice: 'Tiny third-floor room above Tully\'s; scarred wooden desk, steel filing cabinet, old 1968 zoning maps thumbtacked to plaster',
      underbridgeMarket: 'A wet night market beneath the elevated freight tracks where strange secondhand objects surface without provenance',
      civicArchive: 'Marden Civic Archive where Ray pulls linen-backed zoning plats, sewer surveys, and vanished street sheets',
      fultonExchange: 'Abandoned 1952 brick-and-limestone exchange building past the canneries; soaped windows, rusted padlock, listed under Margot Perrin',
      perrinPenthouse: 'Glass-and-steel high-rise penthouse overlooking the harbor; stark, built for watching rather than living',
      thresholdSites: 'Corners, service stairwells, pedestrian tunnels, and dead ends where repeating marks alter distance and memory',
    },
  },
};

// ============================================================================
// STORY STRUCTURE
// ============================================================================
export const STORY_STRUCTURE = {
  totalChapters: 12,
  subchaptersPerChapter: 3,
  chapter1A: 'Static branching opening (the cold-wax black envelope in Ray\'s own hand)',
  chapter1BandC: 'Dynamically generated by Gemini 4 Helium based on player branching choices in 1A',
  chapters2to12: 'Dynamically generated based on player beliefs, Under-Map truths, and choices',
  decisionPoints: 'End of each chapter (subchapter 3/C)',
  branchingPaths: 'Binary belief choices create divergent campaign threads',

  // Reconciled 1:1 with src/data/storyNarrative.json (001A.ROOT)
  chapter1AContext: {
    title: 'The Letter He Never Wrote',
    setting: "Ray Coyle's third-floor office above Tully's Bar in Marden, 4:47 PM on a rain-drenched November 14th",
    events: [
      'Benny from the front desk climbs three flights to hand-deliver a heavy black envelope with no return address',
      'The envelope is sealed with dark-red wax pressed with a compass crossed with a closed eye; the wax is unnaturally cold and hard as a tooth',
      'Ray\'s own name is written across it in silver ink that leans toward an unseen light, in Ray\'s exact backward-leaning handwriting with his hooked R',
      'Depending on Ray\'s investigation choices, he uncovers a future timestamp (November 28th, fourteen days ahead), coordinates for Fulton Exchange past the canneries, Margot Perrin\'s seam-free six-year record and 1952 newspaper clipping, Sal Petrosian\'s warning about two vanished men, or Tully\'s account of a woman whose face slips out of memory',
      'Every branch leaves Ray staring at the edge where ordinary paper trails stop working',
    ],
    keyMysteries: [
      'Who is Margot Perrin, and how did she appear unaged in 1952 and seam-free six years ago?',
      'What stands behind the padlocked doors of Fulton Exchange?',
      'Why does the silver ink lean toward a light that is not in the room and refuse cameras?',
      'How was Ray\'s exact handwriting reproduced with zero human tremor?',
      'What happens on November 28th, fourteen days from today?',
    ],
    characterState: {
      protagonist: 'Skeptical, methodical, testing ordinary explanations first even as they slip off the facts',
      atmosphere: "Cold harbor rain, sodium streetlamp haze, Tully's jukebox vibrating faintly through the floorboards",
    },
    continuesTo: {
      '1B': 'Ray follows the lead from 1A into Marden, testing records, contacts, or Fulton Exchange while trying to keep his footing in the ordinary world',
      '1C': 'The anomalies tighten until an undeniable threshold moment at the close of 1C forces Ray to commit to his first reading of the Under-Map',
    },
  },

  pacing: {
    chapters2to4: {
      phase: 'RISING ACTION',
      focus: ['Charting anomalies', 'Pulling buried records', 'Meeting others who notice the seam'],
      tone: 'Deepening dread, rational footing eroding',
    },
    chapters5to7: {
      phase: 'COMPLICATIONS',
      focus: ['The map answers back', 'Rival readings clash', 'Personal cost of two years ago surfaces'],
      tone: 'Paranoia, doubt, structural reversal',
    },
    chapters8to10: {
      phase: 'CONFRONTATIONS',
      focus: ['Direct clash with Margot Perrin and The Other Reader', 'Sealed beliefs reshape Marden'],
      tone: 'Climactic, austere, high consequence',
    },
    chapters11to12: {
      phase: 'RESOLUTION',
      focus: ['Final threshold convergence', 'Irreversible reckoning', 'Earned ending based on Clarity'],
      tone: 'Cathartic, definitive, resonant closure',
    },
  },

  chapterBeatTypes: {
    1: {
      type: 'INCITING_INCIDENT',
      description: 'The impossible arrives: Ray receives a black envelope in his own hand pointing toward Fulton Exchange and Margot Perrin',
      tempoModifier: 1.0,
      requirements: [
        'Continue seamlessly from the exact 1A path the player experienced',
        'Ray investigates using records-clerk discipline before yielding to the uncanny',
        'Keep anomalies plausibly deniable until the final undeniable threshold reveal at the end of 1C',
        'End 1C with competing beliefs about what the hidden layer is doing',
      ],
    },
    2: {
      type: 'INVESTIGATION',
      description: 'Ray begins charting the anomaly on purpose using paper plats, measurements, and walking the ground',
      tempoModifier: 1.0,
      requirements: [
        'Ray tests the pattern with tools he trusts (records, tape measure, walking the blocks)',
        'A second impossible instance in a different form rhymes with the first',
        'End on a hanging thread: a place, name, or missing entry he cannot account for',
      ],
    },
    3: {
      type: 'REVELATION',
      description: 'A discovery reframes what the hidden layer IS rather than who committed a crime',
      tempoModifier: 1.0,
      requirements: [
        'Something Ray already documented turns out to mean something else entirely',
        'Ray surrenders a comfortable assumption',
        'The hidden topology displays apparent intent',
      ],
    },
    4: {
      type: 'RELATIONSHIP',
      description: 'Someone else can see Marden\'s second map too, and their aims diverge from Ray\'s',
      tempoModifier: 1.1,
      requirements: [
        'Extended dialogue with a character holding their own reading of the Under-Map',
        'Trust tested over what to believe rather than an alibi',
        'Ray lets something slip about the case two years ago',
      ],
    },
    5: {
      type: 'TENSION',
      description: 'The map looks back: Ray realizes he is being read as carefully as he is reading',
      tempoModifier: 1.0,
      requirements: [
        'Evidence that something has been following Ray\'s exact charted route',
        'A mark or entry left specifically for him',
        'One moment where the city arranges itself too neatly to be coincidence',
      ],
    },
    6: {
      type: 'CHASE',
      description: 'High physical pressure, distorted urban geometry, urgent movement through rain-slick shortcuts',
      tempoModifier: 0.85,
      requirements: ['Physical pursuit or escape through Marden infrastructure', 'Time pressure', 'Terse dialogue, kinetic action'],
    },
    7: {
      type: 'BETRAYAL',
      description: 'THE QUAKE: a recurring motif Ray trusted since Chapter 1 flips its meaning without breaking canon',
      tempoModifier: 1.0,
      requirements: [
        'Recontextualize the oldest recurring motif without contradicting revealed truths',
        'Ray holds a map he can no longer read the same way',
        'The Other Reader gains ground from the shift',
      ],
    },
    8: {
      type: 'CONFRONTATION',
      description: 'Face to face with Margot Perrin or The Other Reader holding the rival reading',
      tempoModifier: 1.1,
      requirements: [
        'Direct face-to-face clash with the rival worldview',
        'Their reading is coherent and explains things Ray could not',
        'Ray leaves with the argument unfinished and something of theirs lodged in him',
      ],
    },
    9: {
      type: 'BOTTLE_EPISODE',
      description: 'Single confined location, taut dialogue, psychological pressure',
      tempoModifier: 1.2,
      requirements: ['One primary location', 'Extended subtext-heavy dialogue', 'Minimal scene shifts'],
    },
    10: {
      type: 'RECKONING',
      description: 'The beliefs Ray sealed come due in the physical shape Marden has taken',
      tempoModifier: 1.0,
      requirements: [
        'Committed beliefs visibly shape the city and people around Ray',
        'Ray owns the cost of his mapping, including two years ago',
        'Position every remaining thread for the climax',
      ],
    },
    11: {
      type: 'CLIMAX',
      description: 'The map completes enough to act upon, and acting on it cannot be undone',
      tempoModifier: 1.1,
      requirements: [
        'Converge the active threads into one legible threshold',
        'Highest stakes: what the Under-Map wants becomes answerable',
        'Irreversible step taken',
      ],
    },
    12: {
      type: 'RESOLUTION',
      description: 'Final reckoning, aftermath, and earned ending closing all arcs',
      tempoModifier: 1.0,
      requirements: ['Resolve every major thread and Margot Perrin\'s confrontation', 'Deliver thematic closure with zero Chapter 13 cliffhangers', 'Earn the final belief Ray walks out with'],
    },
  },
};

// ============================================================================
// REVEAL TIMING — Canonical pacing for the Under-Map
// ============================================================================
const getSubchapterLabel = (subchapter) => ['A', 'B', 'C'][subchapter - 1] || String(subchapter);
const DECISION_SUBCHAPTER_LABEL = getSubchapterLabel(STORY_STRUCTURE.subchaptersPerChapter);

export const REVEAL_TIMING = {
  underMap: {
    firstUndeniable: {
      chapter: 1,
      subchapter: STORY_STRUCTURE.subchaptersPerChapter,
      label: `1${DECISION_SUBCHAPTER_LABEL}`,
    },
  },
  rules: [
    `Ray does NOT accept that the Under-Map is undeniably real until the END of Chapter 1${DECISION_SUBCHAPTER_LABEL}.`,
    `Before the end of 1${DECISION_SUBCHAPTER_LABEL}, Ray tests mundane explanations first (elaborate hoax, clock glitch, double exposure, municipal filing error, exhaustion), even when anomalies feel deeply wrong.`,
    `The first undeniable physical threshold reveal happens at the END of subchapter 1${DECISION_SUBCHAPTER_LABEL}.`,
    `From Chapter 2 onward, Ray knows Marden has a second hidden layer, while its rules and intent remain to be mapped.`,
  ],
};

// ============================================================================
// SETUP / PAYOFF REGISTRY
// ============================================================================
export const SETUP_PAYOFF_REGISTRY = [
  {
    id: 'under_map_is_real',
    payoff: 'The Under-Map is undeniably real (a threshold opens or Marden geometry refuses ordinary measurement)',
    requiredSetups: [
      'Black envelope with cold red wax seal and shifting silver ink',
      'At least one repeating mark observed in Marden architecture',
      'A missing-street, missing-sheet, or unrecorded-building anomaly',
    ],
    minSetupCount: 2,
    earliestPayoffChapter: 2,
    latestPayoffChapter: 2,
    payoffPatterns: [
      /\bunder-?map\b/i,
      /\bthreshold\b.*\b(?:opened|unlatched|yawned|gaped|split)\b/i,
      /\bthe\s+map\s+(?:moved|shifted|changed)\b/i,
      /\bstreet\s+signs?\b.*\b(?:rearranged|rewrote|changed)\b/i,
    ],
  },
  {
    id: 'perrin_guide',
    payoff: `${ABSOLUTE_FACTS.antagonist.trueName} is deliberately steering ${ABSOLUTE_FACTS.protagonist.fullName} via marks and thresholds`,
    requiredSetups: [
      'Signature motif: silver ink, map-adjacent rules, or cold wax',
      `${ABSOLUTE_FACTS.antagonist.trueName} demonstrates knowledge of ${ABSOLUTE_FACTS.protagonist.fullName}'s route`,
      'A message implies rules: "two maps," "do not name it," "never cross twice"',
    ],
    minSetupCount: 2,
    earliestPayoffChapter: 3,
    latestPayoffChapter: 8,
    payoffPatterns: [
      /\bmargot\b.*\b(?:mapped|mapping|two\s+maps|rules|architect|guide)\b/i,
      /\bperrin\b.*\b(?:map|glyph|curriculum|route)\b/i,
      /\bdead\s+letters?\b.*\b(?:margot|perrin)\b/i,
    ],
  },
  {
    id: 'official_containment',
    payoff: 'Municipal or institutional handlers are quietly erasing records around Under-Map sites',
    requiredSetups: [
      'A site is quietly sealed or witnesses refuse to speak',
      'Records or archive sheets vanish cleanly from public indices',
      'Someone disappears shortly after naming the marks',
    ],
    minSetupCount: 2,
    earliestPayoffChapter: 4,
    latestPayoffChapter: 10,
    payoffPatterns: [
      /\bcontain(?:ment|ed)\b/i,
      /\bsealed\b.*\b(?:site|block|area|archive)\b/i,
      /\b(?:erased|missing)\b.*\b(?:report|file|record|sheet)\b/i,
    ],
  },
  {
    id: 'gatekeeper_blackmailed',
    payoff: 'A gatekeeper with archive or municipal access is leveraged into suppressing a route',
    requiredSetups: [
      'Someone guarding records or permits acts evasive',
      'Hint that a witness is protecting their family or lease by painting over marks',
      'A gatekeeper deflects questions about missing plats',
    ],
    minSetupCount: 2,
    earliestPayoffChapter: 4,
    latestPayoffChapter: 8,
    payoffPatterns: [
      /\bblackmail(?:ed|ing)?\b/i,
      /\bforced\s+to\s+cooperate\b/i,
      /\bdeflect(?:ed|ing)?\b.*\b(?:archive|permit|map|records)\b/i,
    ],
  },
  {
    id: 'five_anchors',
    payoff: 'The five anchors (missing people or threshold sites) resolve into one deliberate pattern',
    requiredSetups: [
      'At least two linked disappearances are named',
      'A connecting symbol repeats across distinct sites',
      'Evidence that the sequence is deliberate rather than random',
    ],
    minSetupCount: 3,
    earliestPayoffChapter: 5,
    latestPayoffChapter: 11,
    payoffPatterns: [
      /\bfive\s+anchors?\b/i,
      /\ball\s+five\b.*\b(?:anchors?|missing|pattern)\b/i,
      /\banchor\b.*\bglyph\b/i,
    ],
  },
];

// ============================================================================
// WRITING STYLE GUIDELINES
// ============================================================================
export const WRITING_STYLE = {
  voice: {
    perspective: 'Third person limited (close on Ray Coyle)',
    tense: 'Past tense',
    tone: 'Literary noir mystery thriller with surreal infrastructural pressure at the edges of the real',
  },

  influences: [
    'Tana French (atmospheric dread, psychological interiority, past guilt)',
    'China Miéville (urban uncanny, city as hidden architecture)',
    'Jeff VanderMeer (concrete strangeness rendered flatly)',
    'Ross Macdonald (clean hardboiled economy, sharp dialogue)',
  ],

  mustInclude: [
    'Concrete sensory grounding in Marden: harbor rain, sodium halos, wet brick, paper and ink',
    'Symbols presented as physical objects (cold wax, carved mortar, chalk paste, shifting ink), never vague magic',
    'Ray testing ordinary explanations first and documenting anomalies like a records clerk',
    'Subtext in dialogue broken by physical action beats',
    'Original uncanny texture with zero medieval or Tolkien tropes',
  ],

  absolutelyForbidden: [
    'The em dash character \u2014. Use commas, periods, colons, or semicolons instead.',
    '"It\'s not just X; it\'s Y" / "It wasn\'t just X; it was Y" / "X didn\'t just Y; it Z" constructions.',
    '"In a world where...", "Little did he know...", "couldn\'t help but", "found himself".',
    'AI-ism filler words: delve, unravel, tapestry, myriad, realm, testament, intricate, nuanced, undeniably, profoundly, unmistakably.',
    'Summarizing crucial dialogue instead of writing it directly.',
    'Naming emotions abstractly instead of showing physical behavior.',
    'Tolkien/medieval fantasy tropes or exposition-dump magic systems.',
    'Overused AI character or place names (see BANNED_AI_NAMES).',
  ],
};

// ============================================================================
// EXAMPLE PASSAGES — Grounded in Marden, Ray Coyle, Margot Perrin, Tully's
// ============================================================================
export const EXAMPLE_PASSAGES = {
  atmosphericOpening: `The rain had been coming down since Tuesday, and the Underbridge Market wore it like a second roof. Water ran off the elevated tracks in ropes, struck the tarpaulins, traveled the length of them and fell again into the aisles, so that crossing the market meant crossing under three separate rains. Ray turned his collar up and got soaked anyway. Sodium light off the support pillars turned every puddle the color of weak tea. Down at the far end a generator coughed, caught, and settled into a hum.

He had come for a name and a shoebox of somebody's undelivered mail. Two hundred dollars, cash, no finding anyone who did not want to be found. He counted stall numbers while he walked, because that was what his hands did when the rest of him had quit. The numbers were stenciled on the pillars in white paint gone gray with exhaust. Sixteen. Seventeen. Eighteen. Twenty.

He stopped and went back.

Eighteen sold secondhand phone parts under a bare bulb. Twenty sold umbrellas, all of them black, all of them open and hanging upside down from a rail like a roost of bats. Between them the aisle simply continued. No gap in the paving. No seam where a stall had stood. The pillar between eighteen and twenty carried no stencil at all, only the ghost of one, a rectangle of concrete a shade cleaner than the concrete around it.

"You're standing in the wet," the umbrella woman said. She had not looked up from her ledger.

"There's no nineteen."

"There's no nineteen," she agreed, and turned a page. "Never has been. You want a stall, the office is on Callow Street."

Ray put his hand flat against the clean rectangle. It was warmer than the rest of the pillar, the way stone holds afternoon after dark, and there had been no sun over Marden in eleven days.

He thought of the 1974 plan he had pulled at the Civic Archive in March, the market laid out in a clerk's fine hand, thirty-one stalls, all of them numbered in sequence. He had filed it back himself. He remembered the order.

Under his palm, cut shallow into the concrete and filled with something that felt like wax, was a shape. Three strokes and a closed loop. He had seen it that morning, on the back of a black envelope, pressed into a seal that would not soften.`,

  dialogueExample: `The elevator opened directly into the room, which told Ray something about who else was allowed up here. Nobody. The glass ran floor to ceiling on three sides. Marden lay below in wet orange smears, the river a black seam stitching the districts together.

Margot Perrin was standing at the window with her back to him, holding a glass she had not drunk from.

"You went to Kellerman Street," she said.

"I went past it."

"Past." She turned the glass a quarter turn. "That's a careful word."

Ray stayed near the elevator. There was a chair he did not sit in. "There's an etching on the third stair of the service stairwell. Cut, not drawn. Somebody took time over it."

"Somebody usually has."

"It matches a mark on a 1961 sewer survey. The survey is in the Civic Archive. The stairwell was poured in 1988."

She said nothing. Below them a train crossed the elevated line and the whole grid of reflections in the glass slid two inches to the left and settled.

"That's a filing problem," Ray said. "Not a mystery. A drawing gets copied. Somebody carries a motif forward. It happens."

"Then you have your answer and you can go home." She finally faced him. Her eyes did the thing they did, which was to arrive somewhere a half second before the rest of her. "You didn't come here for an answer. You came for permission."

He looked at his hands. He had been rolling the corner of his notebook between thumb and forefinger until the paper had gone soft. He stopped.

"Tell me what's down there."

"I'll tell you three things and none of them are that." She set the glass on the sill without a sound. "One. Count before you cross. Whatever the number is, the number is the promise. Two. Never mark a threshold you have not already walked. Three. If the same sign meets you twice in one night, go home by a different street and do not look back at the second one."

"Those are rules."

"Yes."

"I asked a question."

"You asked me to make it smaller." She smiled without warmth. "A map is a promise, Ray. Break it, and the city breaks back."

Rain crawled sideways on the glass. Twelve floors down, the streetlights held their halos steady, and Ray counted them without deciding to, and got a number he did not like.`,

  internalMonologue: `Tully's closed at two, and the floorboards told him so, one board at a time, somebody walking the room killing lights. Then the building settled and the rain took over the sound.

Ray sat with the lamp pulled down low and the notebook open at a fresh page. He wrote the date. He wrote the weather, because weather was a fact and facts were free. He wrote: 18, 20, no 19, stencil ghost, pillar warm. He wrote: umbrella seller, ledger, did not look up. He did not write her face and he did not write where she parked the van she loaded at closing, though he had seen it and could have drawn the plate from memory.

That was the rule. Things went in the book. People stayed out of it.

The whiskey was in the drawer, and the drawer was open, and he had poured two fingers an hour ago and gotten through half of it, which counted as restraint. He turned the glass a quarter turn on the desk without lifting it. There was a ring under it going brown at the edges, a series, one ring a night, and he could have counted back through them the way a man counts rings in a stump, and would have arrived at a Tuesday in March two years ago, so he stopped.

He wrote instead. Chalk or wax. Cut, not drawn. Cut means tools, means time, means somebody knelt there in the wet with a chisel and nobody in that market saw it or nobody said.

Under that he wrote: WHO ISSUES STALL NUMBERS.

That was a records question. Records questions had answers with dates on them, and file numbers, and a clerk's initials in the corner, and a person could spend three days inside a records question and never once give a stranger the address of a person who had gone to some trouble not to be found.

The rain went sideways past the window and the neon from the bar sign came up through it, red, then off, then red.

The Civic Archive opened at nine. Zoning would have the market plats going back to the thirties. He capped the pen and looked at the coat on the door and started counting the hours until nine.`,

  tenseMoment: `The service door on the fourth floor of the Wexler Building had been unlocked for eleven minutes, and Ray had spent nine of them standing still.

He counted the corridor again. Six doors, three to a side, a window at the far end with the rain crossing it sideways. Wet concrete. A radiator ticking behind the plaster.

The trouble was the coat.

It hung beside 4C, a man's oilskin, dark at the hem. When he came up the stairs it had been on the second hook. He was certain of that the way he was certain of a filing date: completely, with no way to prove it.

Now it was on the third hook.

He did the sensible things in order. He looked for a draft along the floor and found none. He tested the hooks and they were screwed tight into the plaster. He put two fingers on the oilskin. Cold. Damp on the outside only. Marden rain went through a coat like that in a minute and left it heavy to the lining. This water sat on the surface the way water sits on something carried, not worn.

He wrote the time in the notebook. 11:48. Then he listened to the building.

The radiator ticked. Under it, a floor down or two, a door closed, and the sound came up late, as though the stairwell were longer than the four flights he had climbed.

He turned back to the landing. His footprints lay there, drying at the edges. He had climbed on the left, by the rail, where the treads were quietest. The prints ran along the left. Then they crossed. Then they ran along the right, out to the corridor, in a clean unhurried line.

He stood over them a while.

There were explanations. Wet shoes. A shift of weight. A janitor with the same size feet and the same route on the same wet night.

He put the notebook away without writing it down.

At the end of the corridor the window held the hallway back at him: the doors, the coat, a man standing very straight in the frame. Nothing moved in it that was not him.

He watched it anyway for a count of ten, to see which of them got tired of waiting first.`,

  decisionSetup: `The chalk was fresh. Ray crouched and touched it and it came away on his fingertip, still damp, chalk and rain making a paste that smelled of the river.

Three marks on the shutter of a stall that sold nothing but doorknobs. A hooked line, a break, a closed loop. He had photographed the same sequence on Tuesday, on a stanchion under the tracks a half mile east, and again on Thursday, cut into the mortar behind the laundromat on Pell. Same order. Same spacing, near enough that the difference sat inside his own hand's error.

He took out the folded photocopy. Bramwell Street, zoning survey, 1961. The street had been closed and built over in 1968 and appeared on no map printed since. The surveyor's notation ran along its western edge in a neat draftsman's hand: a hooked line, a break, a closed loop.

Behind him the market was packing up. Tarps came down, water sluiced off them, someone dragged a cage of pigeons across wet asphalt.

Ray stood with the paper in one hand, the stall lamps swimming in the puddles, and made himself read it the way he read any series. A series has an order. The order tells you something.

The marks had been ahead of him every time. Tuesday, Thursday, tonight, each one on a road he was already walking, set down before he arrived. Somebody was putting out lamps for a man coming home in the dark. Perrin had told him to follow them. Perrin had never once said where they went.

But he had gone back to Pell on Friday and found a fourth mark on the wall opposite, facing the first, and outside the sequence. It was a tally. Four strokes, one crossed through. And that morning there had been chalk dust on the frame of his own door, at the height of his shoulder, as though something had been measured there and the number written down somewhere else.

Lamps for a man walking home. Or stakes driven at the corners of a lot before the survey crew arrives.

He stood with his hand still white to the knuckle and looked down the row of shutters at the doors he had already been shown.

Which one was he standing inside?`,

  characterConfrontation: `The laundromat was empty except for one dryer turning nothing but its own heat. Mona Prine had her back to him, feeding coins into a machine that was already running.

"I want to ask about the wall again," Ray said.

"I told you. Kids."

"You did." He set the notebook on the folding table and opened it flat so she could see the columns. "This is your paint. Marden Hardware, Cutler Avenue. Eleven receipts in fourteen months, all the same grey, all quart tins. Nobody buys quarts eleven times. You buy quarts when you're covering the same square yard over and over."

The dryer stopped. The room got large around the silence.

"March ninth," he said. "April sixth. May fourth. Then it slides. June first, June twenty-ninth. Twenty-eight days, every time, except the two you missed."

Her hands went still on the coin slot. She did not turn around.

"Kids don't keep a calendar," Ray said. "You do."

"I'm closing."

"It's four in the afternoon."

She turned then. He had been half expecting this and did not enjoy being right about it. There was no heat in her face at all. She had the flat, tidy look of a person who had been carrying the same weight every day for a long time and had built a routine around it the way you build a splint.

"The wall is a wall," she said.

"Then let me photograph it."

"No."

"Mona."

"You want me to say a word." Her voice stayed low and level. "I'm not going to say it in my own shop. I have a lease. I have a girl in school on Linden."

Ray looked at the notebook, at his own handwriting, at fourteen months of somebody else's discipline reduced to a column of dates. He closed it.

"What happens if you don't paint it?"

She picked up a lint tray and emptied it into the bin, and did it slowly, and put it back.

"Come on a Tuesday," she said. "Any Tuesday. Not after dark, not on the twenty-eighth day, and not with a camera. Look at it and go."

"That's not an answer."

"That's the whole thing I have."

He stood in the doorway a moment. Through the back window the alley wall showed grey on grey, a fresh rectangle inside an older one.`,

  emotionalRevelation: `The request slip was in the wrong pocket of the folder, behind the tab, the way a page slides when a file has been opened and closed too many times.

Ray pulled it out with two fingers. Civic Archive stock, pale green, the perforated stub still attached. Box 44, Series 9, Bramwell Street closures, 1961. His own printing in the requester line, dated the eleventh of March, two years ago. He remembered the day. Rain coming in sideways off the harbor, bad coffee, a client who paid cash and would not sit down.

Under his name there was a second line he had never read.

Countersigned. The ink was silver and it did not sit flat on the paper. He turned the slip toward the desk lamp and the letters slid a quarter inch to the left, the way a coin moves under water. The date beside them was the ninth. Two days before the man ever walked into his office.

Ray set the slip down. He put both hands on the desk, one on either side of it, and did not move them.

He had carried the shape of that case for two years and he had it wrong in one place, and one place was enough. He had believed he took the job, pulled the file, found the address, gave it up. The order mattered. The order was the whole of it. A man had asked him to find someone. He had found him. The finding had been his.

The file was pulled before the job existed.

His thumb went to the edge of the slip and pressed until the paper bowed. Downstairs Tully's was doing its Thursday business, the low hum of a room full of people talking about nothing. Somebody laughed. The laugh came up through the floorboards and went out again.

He had not sold anyone. He had been handed a shovel and pointed at a patch of ground, and he had dug where he was pointed, and the thing he found had been put there for him to find.

He read the slip again. The silver had moved. It always moved. It would not hold still for a camera. Below his own printed name, in a hand he would come to know, it said WITH THANKS.`,

  chaseSequence: `Ray took the stairwell at Corliss and Ninth two treads at a time.

He counted going down. Habit, fifteen years old. Eleven to the half landing. Eleven to the door.

Above him a door opened and did not close.

He hit the street. Rain came at him level off the harbor. Neon bled up out of the wet asphalt, red then green, his own shape going along beside him in pieces.

Left on Corliss. He did not look back. Looking back costs a stride and buys nothing.

The pedestrian tunnel under the freight cut was a hundred and eighty yards. He knew the number. He had traced it off a 1988 sheet with his thumb, the summer he was twenty-four and still filing for a living.

He went in at a run.

Tiles. Sodium light every twelve feet, so fifteen lamps, and he counted those too because his mouth was dry.

Fifteen. Then sixteen. Then seventeen.

He slowed. He put a hand on the tile and kept moving, and the tile was cold and gritty and ordinary, and the lamps kept coming.

Twenty-one.

That was two hundred and fifty yards of tunnel under a cut a hundred and eighty yards wide. A surveyor's chain does not stretch. Land does not swell. Somebody built this in 1988. Somebody measured it. The measurement was on file.

He came out the far end breathing hard.

Wrong side.

The freight cut was still on his left. It had been on his left going in. Go under a thing and it changes sides. That is not opinion, that is the first page of anything.

The elevated tracks ran above him, and the Underbridge stalls were folded shut beneath them, tarps roped down and going grey with rain.

Footsteps came out of the tunnel behind him. Unhurried. Not running, and not slowing either.

He went up the maintenance ladder to the track deck, coat snagging on every rung.

The city opened out. Rooftops, water towers, the harbor a flat black plate at the edge of it.

He looked down at the tunnel mouth.

Nobody came out.

He stood in the rain with the rail humming under his boots and did the arithmetic again. It came out the same. It kept coming out the same.`,

  investigationScene: `The Civic Archive gave him a reading table under a window that had not been washed since the building went municipal, and a cart with four flat boxes, and forty minutes before the desk closed.

Marden Sanitary and Drainage Survey, 1953. Linen-backed sheets, one to a block group, forty of them.

He worked through the box the way he had been taught: left thumb on the stack, sheets over one at a time, eyes on the top right corner where the draughtsman inked the number.

Seventeen. Eighteen. Twenty.

He went back and did it again slower, and got the same thing. Then he stopped looking at the numbers and started looking at the margins.

Every sheet carried a neighbor key, a little cross of boxes: adjoins 12, adjoins 20, adjoins 26. Eighteen said it adjoined nineteen. Twenty said it adjoined nineteen. Nineteen was not in the box, and the index card taped inside the lid said the series ran one to thirty-nine.

Thirty-nine. Not forty.

Misfiled, then. Oversize sheets traveled; he had misfiled a hundred of them himself. He pulled the drawers on either side and the storm-sewer series above it and found nothing but storm sewers.

Conservation, then. Linen backing failed at the folds and sheets went out for repair for years at a time. The repair log lived behind the desk and he asked for it and read it twice. No 1953 sanitary sheets, ever.

A call slip, then. Somebody had it out. The request book went back to 1971 and the clerk let him take it to the table, and in fifty-four years nobody had asked for sheet nineteen. Nobody had asked for it because there was nothing to ask for.

He sat with that.

Then he looked at the index card again, at the typeface, at the ink. The other lids in the cart were typed on a machine with a chipped lower-case e. This one was clean. This one was newer.

Somebody had not taken a sheet out of a series. Somebody had taken the number out of the count, and retyped the card so the count came out even, and left the neighbor keys alone because they were inked by hand in 1953 and could not be retyped without redrawing the city.

Sheet nineteen covered eleven acres between Corliss, Ninth and the freight cut.

Ray put his pencil down and did not pick it up again.`,

  quietMoment: `The rain stopped a little after six, the way it did maybe twice a month, and the quiet it left behind had a sound of its own, gutters emptying, a pigeon walking the sill.

Ray noticed the map because the light changed. Sheet four of nine, Marden zoning, 1968, thumbtacked to the plaster since the week he moved in, and the bottom left corner had curled and cracked along the fold.

He took it down with both hands, one at each top corner, and laid it face down on the desk after he had cleared the desk, which took longer than the repair would.

The tin lived in the bottom drawer. Linen tape, a bone folder worn shiny at the tip, a soft brush he had walked out of the Records Office fifteen years ago and never once thought to return. He brushed the back of the sheet from the center outward, always outward, because that was how Doreen had taught him and Doreen had been right about everything to do with paper.

He cut the tape with a blade instead of scissors. Scissors stretch it. He laid the piece across the split, thumbed it down, then went over it with the folder in slow passes until the crack stopped being a shadow.

He waited the two minutes. He always waited the two minutes.

Downstairs, the delivery came for Tully's. Bottles in crates, the clatter going up through the floor, a man out on the wet sidewalk whistling something with no tune in it. A bus went by on Grafton with all its lights on and nobody riding. The whistling stopped, started again, moved off toward the corner.

He made coffee in the pot with the cracked handle, poured one cup, put in the sugar and did not stir it, which was a thing he had started doing at some point and had never examined.

Then he hung the map back up. Sheet four covered the old riverfront, streets that had been paved over before he was born, names nobody used. He had four, five, seven, and two others. He had never found three.

He stepped back to the middle of the room and looked at it. The bottom edge sat a quarter inch low on the left. He drank his coffee and left it that way.`,
};

// ============================================================================
// CONSISTENCY RULES
// ============================================================================
export const CONSISTENCY_RULES = [
  'Ray always calls Margot "Margot" or "Perrin."',
  ...REVEAL_TIMING.rules,
  'Marden is damp, overcast, or rain-slick; sodium streetlight halos and wet reflections define the city.',
  "Tully's Bar is directly below Ray's third-floor office; he hears the jukebox through the floorboards.",
  'Modern surface world with a hidden infrastructural uncanny layer; zero medieval or Tolkien fantasy.',
  'Glyphs are physical keys or boundary marks (wax, chalk, etched brick, silver ink), never abstract spells.',
  'Silver ink refuses clean photographs and leans toward an unseen light.',
  'Ray tests rational explanations and documents details before yielding to the impossible.',
  'Margot Perrin is still, exact, and speaks in constraints rather than theatrics.',
  'Invent supporting characters and side streets freely, using grounded human names outside BANNED_AI_NAMES.',
];

// ============================================================================
// GENERATION PARAMETERS — Gemini 4 Helium
// ============================================================================
export const GENERATION_CONFIG = {
  temperature: {
    narrative: 1.0,
    dialogue: 1.0,
    decisions: 1.0,
    expansion: 1.0,
  },

  maxTokens: {
    subchapter: 65536,
    expansion: 32000,
    validation: 8000,
    pathDecisions: 65536,
    classification: 8000,
    arcPlanning: 32000,
    outline: 32000,
    consequences: 16000,
    llmValidation: 16000,
  },

  wordCount: {
    minimum: 900,
    target: 1200,
    promptTargetMultiplier: 1,
    maximum: 1500,
  },

  qualitySettings: {
    maxRetries: 1,
    minSentencesPerParagraph: 3,
    maxConsecutiveDialogue: 6,
    requireAtmosphericOpening: true,
    enableLLMDecisionConsequences: false,
    enableProseQualityValidation: true,
    enableSentenceVarietyValidation: true,
    // Off by default for mobile latency; can be toggled for QA audits.
    enableLLMValidation: false,
    lazyBranchGeneration: true,
  },
};

// ============================================================================
// EXTENDED STYLE GROUNDING
// ============================================================================
export const EXTENDED_STYLE_GROUNDING = {
  tensionScene: `The man worked the bottom landing of the Underbridge stairs like a tradesman on a schedule. Ray watched him from behind the fruit stalls, forty feet back, rain coming off the track bed above in long gray ropes.

First the sweeping. A stiff brush, short strokes, corner outward, until the concrete showed its own color again. He bagged the sweepings. He did not shake the bag out into the gutter with the rest of the market's leavings. He knotted it twice and set it inside his coat.

Then the scraping. A four inch blade held at a low angle, worked across the riser where somebody had chalked something before him. He took his time. He went back over the same six inches until the ghost of it was gone, then went over it again.

Ray counted. Eleven passes on a mark that had come off in three.

The man wet the concrete from a plastic bottle and dried it with a rag folded in quarters, refolding to a clean face each time, four faces, no repeats. He knelt. From a tin he took a length of blue chalk, squared at both ends, and a folding rule the color of old butter.

He measured from the wall. He measured from the stair nose. He wrote the two numbers on the back of his hand in pencil, checked them against a card from his pocket, and rubbed the card between his fingers until the ink was gray mud.

The first stroke went down in one motion, no hesitation in it, a man signing his own name for the ten thousandth time.

Then he stopped and looked up the stairwell.

Nothing was there. Ray had been watching the top of the stairs for twenty minutes. The man looked anyway, the way you check a pot you know is not boiling, and went back to the chalk.

Second stroke. Third. He left a gap where a fourth belonged.

He packed the tin. He stood, knees cracking, and walked backward up four steps before he turned around, and Ray wrote that down, backward, four, because it was the only part he could put a number on.

The rain went on above them. Somebody two stalls over was selling brass hinges with no doors.

The man passed within six feet of Ray on his way out, smelling of wet chalk and clean laundry, and did not look at him.

The gap stayed empty on the riser. Ray did not go down and fill it in.`,

  revelationScene: `The dead end behind Cantwell Street had eleven steps down to a service door and nothing else in it worth a name.

Ray counted them on the way down. Eleven. He wrote it in the notebook with the time, 2:14, and the weather, still raining, and he put his back to the door and counted them going up.

Fourteen.

He did it again. Down, eleven. Up, fourteen. He stopped halfway and looked at his own boots on the tread and could not find the place where the extra three had gone in.

So he stopped counting and started measuring.

The tape hooked on the bottom nosing and ran up to the landing lip. Nine feet four. He walked it up, let the tape wind back, hooked it at the top and ran it down. Nine feet four. The steps agreed with each other. They only disagreed with him.

He photographed the wall. The flash came back off the wet brick in a white smear, and in the smear, low down where the mortar had been repointed, a shape sat in the joint. Three strokes and a gap. He had drawn that same figure eleven times in his notebook in the last four days and had never once seen it cut into anything.

He put his thumb on it. Cold, and deeper than a scratch, the edges soft the way old cut stone goes. The brick around it was newer than the mark.

He took the chalk out of his coat.

Ray was not a superstitious man. He was a man who checked a series for the missing entry. He drew the fourth stroke into the gap, the way the mark itself was asking for, and he stepped back with the chalk still in his hand and his pen already uncapped to write down nothing happened.

The service door unlatched.

No hand on it, no wind. The bolt withdrew into the door with the flat clean sound of a filing drawer coming open, and the door stood off its frame by two inches, and behind the two inches was not the utility corridor he had walked through in 1997 on a records survey and remembered as green paint over cinderblock.

Behind it was a stair going down.

Ray held the door at arm's length and leaned in as far as his shoulder and no further. Cold air came up it, dry, moving, smelling of chalk dust and cut brick.

He counted the steps he could see. Eleven, and the light gave out.`,

  chapterEnding: `It took the market forty minutes to decide nothing had happened.

The tarps went back up. The generator caught on the third pull and the bulbs came on yellow, then white, and the woman who sold radio parts began laying them out again in rows on a square of grey felt. Nobody looked at the stairwell. That was the part Ray kept coming back to. Not one of them looked at it, and the not-looking was practiced, the way you do not look at a man asleep on a train.

He stayed until his knees ached. Ondrej's stall stood open the whole time with the cash tin on the counter in plain view, and nobody touched it, and nobody closed the shutter, and at ten past one somebody laid a tarp over the goods without a word and walked off.

Ray wrote it down. Time, weather, the order the lights came back in. He wrote that Ondrej had gone down eleven steps and that he had counted them aloud from the top, and that on the twelfth there had been no sound of a foot, and no sound after that. He wrote that the stairwell was fourteen steps. He wrote that he had walked down it himself and come out into a service passage that smelled of hot iron and ended in a locked door with rust grown through the hinges.

He did not write what he thought. He had a rule about that.

The rain had thinned to a mist by the time he came up Pell. Tully's was closing, chairs going up onto tables, the neon buzzing on its bad transformer. Upstairs he hung his coat on the back of the door and stood dripping in the dark before he went looking for the lamp.

He had touched the chalk at half past eleven. After that he had stood two hours in the rain with his hand bare, put it in his pocket, put it on the wet rail going down, washed it under a tap in the passage.

The lamp came on.

Across his palm the three marks lay where they had printed themselves, hooked line, break, closed loop, white and powder dry, while the water ran off his sleeve and pooled around his boots and would not go near them.`,

  dialogueUnderTension: `The market ran the length of four blocks under the elevated line, tarp roofs sweating, everything lit in the brown-gold of bulbs strung on extension cord. Ray found Renata Novak at the stall that sold nothing but keys.

"You're out late for a filing clerk," she said.

"So are you."

"I'm shopping." She lifted a key off the felt, a long brass one with a square bit, and held it up to the bulb. "Look at the wear. Somebody used this every day for thirty years."

"For what."

"That's the part they don't sell you."

Above them a train came through, and the whole market went into its two seconds of noise, tarps shivering, the strung bulbs swinging their shadows across the tables. At the next stall a radio dropped into static and came back on a different station.

Ray waited for the quiet. "I pulled the plat books for Tanner Row."

"Mm."

"Fourteen buildings. The numbering runs one to fifteen."

Renata set the key down. She lined it up with the others, parallel, the way you square a stack of paper.

"Old surveys are full of that," she said.

"They are."

"Transcription. Two clerks, one ledger."

"Sure."

She picked up a second key. Her thumb moved on it. Three stalls down, a man in a wet coat had been sorting the same box of doorknobs for eleven minutes, and had not once picked one up.

"Renata."

"Don't." She said it pleasantly, smiling at the keys. "Not here. There are about forty people under this bridge and I know eleven of them."

"I'm not asking you to say anything."

"You're asking me to stand still while you say it, which is worse."

The vendor came back with a paper cup of tea and put it down between them, and they both looked at it, and neither took it.

"Buy something," Renata said. "You've been standing at a stall for ten minutes with your hands in your pockets."

Ray bought the long brass key for four dollars. It was warm from the bulb.

"When you're back at the Archive," he said, "the plat books are on the second tier."

"I know where they are." She was already walking. "So does everyone else who ever wanted them."

Behind him the radios came back into agreement.`,
};

// ============================================================================
// NEGATIVE EXAMPLES & CRAFT CONSTANTS (retained for tests and reference)
// ============================================================================
export const NEGATIVE_EXAMPLES = {
  tellDontShow: {
    badVersion: 'Ray suddenly realized the symbols were magical, and he felt terrified and shocked.',
    problems: ['States emotion and premise abstractly instead of showing concrete detail'],
    goodVersion: "The symbol on the paper did not sit still.\n\nRay blinked. Looked away. Looked back.\n\nDownstairs, Tully's jukebox changed songs without anyone touching it.",
    whyItWorks: ['Flat concrete observation carries dread without announcing it'],
  },
  overwrittenDialogue: {
    badVersion: '"So the Under-Map is real," Ray said, terrified. "Yes," Margot replied mysteriously.',
    problems: ['Adverb tags and exposition summary instead of subtext'],
    goodVersion: '"It\'s paint," Ray said.\n\n"Ray."\n\nShe slid the second photo across the table, taken three blocks away, identical line weight.',
    whyItWorks: ['Objects and restraint carry subtext'],
  },
  flatPacing: {
    badVersion: 'Ray went to the place. He saw a symbol. It was spooky.',
    problems: ['Monotonous cadence and empty adjectives'],
    goodVersion: 'The underpass smelled like wet pennies and old engines.\n\nRay stopped under the third pillar. Fresh. Too fresh.',
    whyItWorks: ['Sensory grounding and varied sentence rhythm'],
  },
  heavyForeshadowing: {
    badVersion: 'Little did he know the Under-Map was about to change his life forever.',
    problems: ['Breaks close third-person POV'],
    goodVersion: 'Ray folded the letter back into its envelope and called it a prank.\n\nThen the wax seal clicked once against the wood, as if nudged by a finger.\n\nThere was no finger.',
    whyItWorks: ['Denial followed by a quiet physical impossibility'],
  },
};

export const ENGAGEMENT_REQUIREMENTS = {
  questionEconomy: {
    description: 'Every subchapter plants new concrete questions while answering or reframing prior ones',
    balanceRule: 'Answer one burning question while deepening the wider pattern.',
  },
  finalLineHook: {
    description: 'The final 1-2 sentences land a quiet shock, turn, or unanswered pressure that pulls into the next beat',
  },
  personalStakes: {
    description: 'What Ray personally stands to lose escalates across the 12 chapters',
    requirement: 'Keep Ray\'s personal stake concrete in every chapter.',
  },
  revelationGradient: {
    description: 'Revelations unfold in escalating layers',
    levels: {
      micro: 'Every subchapter adds a concrete clue, missing number, or sharpened rule',
      chapter: 'Each chapter exposes one deeper property of the Under-Map',
      arc: 'Chapters 4, 7, and 10 reframe what Ray thought he understood',
    },
  },
  emotionalAnchor: {
    description: 'Every chapter carries one quiet moment that hits in the gut',
    rule: 'Carry feeling through a concrete object, gesture, or memory rather than abstract narration.',
  },
};

export const MICRO_TENSION_TECHNIQUES = {
  description: 'Every paragraph carries concrete pressure, contradiction, or withheld meaning',
  elements: ['An inconsistency noticed', 'Sensory discomfort', 'Information withheld', 'Time pressure'],
};

export const SENTENCE_RHYTHM = {
  description: 'Vary sentence length deliberately for hardboiled cadence',
  rules: [
    'Vary sentence length: mix short punchy beats with longer investigative thoughts',
    'Use one-line paragraphs selectively for turns',
  ],
};

export const ICEBERG_TECHNIQUE = {
  description: 'Show concrete surface detail and leave the larger history implied beneath',
  principle: 'Mystery lives in what is deliberately left unsaid.',
};

export const SUBTEXT_REQUIREMENTS = {
  description: 'Dialogue carries surface meaning and unspoken leverage',
  rule: 'Let characters withhold, deflect, and answer with actions instead of speeches.',
};

export default {
  BANNED_AI_NAMES,
  TIMELINE,
  ABSOLUTE_FACTS,
  STORY_STRUCTURE,
  REVEAL_TIMING,
  SETUP_PAYOFF_REGISTRY,
  WRITING_STYLE,
  EXAMPLE_PASSAGES,
  CONSISTENCY_RULES,
  GENERATION_CONFIG,
  EXTENDED_STYLE_GROUNDING,
  NEGATIVE_EXAMPLES,
  ENGAGEMENT_REQUIREMENTS,
  MICRO_TENSION_TECHNIQUES,
  SENTENCE_RHYTHM,
  ICEBERG_TECHNIQUE,
  SUBTEXT_REQUIREMENTS,
};
