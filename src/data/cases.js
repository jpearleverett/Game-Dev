import { BRANCHING_OUTLIER_SETS } from './branchingOutliers';

const RAW_SEASON_ONE_CASES = [
    {
      id: 1,
      caseNumber: '001A',

      day: 1,
      title: 'The Letter He Never Wrote',
    mainTheme: { name: 'IMPOSSIBILITY', icon: '✉️' },
    outlierTheme: { name: 'THE IMPOSSIBLE', icon: '🔮' },
    attempts: 4,
      dailyIntro:
        `A heavy black envelope arrives at 4:47 PM, sealed in cold red wax and addressed in Ray's own hand.`,
      briefing: {
        summary:
          'Investigate the black envelope, the cold compass-and-eye seal, and the silver ink that refuses cameras.',
        objectives: [
          'Examine the cold wax seal and shifting silver ink.',
          'Trace the coordinates past the canneries to Fulton Exchange.',
          'Find out who Margot Perrin is.'
        ]
      },

      evidenceBoard: {
        polaroids: [
          {
            id: '001A-dead-letter',
            imageKey: 'silence',
            title: 'BLACK ENVELOPE',
            subtitle: 'COLD RED WAX',
            detail: 'Heavy black paper hand-delivered by Benny from the front desk. Addressed in Ray\'s exact backward-leaning handwriting, though he never wrote it.'
          },
          {
            id: '001A-silver-glyph',
            imageKey: 'sparkle',
            title: 'SHIFTING INK',
            subtitle: 'UNSEEN LIGHT',
            detail: 'Silver ink that leans away from the desk lamp toward a light that is not in the room, and refuses to resolve on a phone camera.'
          },
          {
            id: '001A-fulton-exchange',
            imageKey: 'default',
            title: 'FULTON EXCHANGE',
            subtitle: 'PAST THE CANNERIES',
            detail: 'Soaped-over windows, a rusted padlock, and a 1952 newspaper clipping showing Margot Perrin standing unaged in the front row.'
          }
        ]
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
        'INK'
      ],
      outlierWords: ['THRESHOLD', 'FULTON', 'SILVER', 'GLYPH']
    },
    clueSummaries: {
      main:
        'You found the IMPOSSIBLE elements. Now read the case file to see how Ray investigates them.',
      outliers: {
        THRESHOLD: 'The raised pressure along the envelope names "The Threshold", a seam between Marden and what stands under it.',
        FULTON: 'Fulton Exchange has stood dead past the canneries for twenty years, yet its doors hum with another city.',
        SILVER: 'The silver ink leans toward a light not in the room and declines to appear in photographs.',
        GLYPH: 'A compass crossed with a closed eye, pressed into wax that never warmed to melt.'
      }
    }

  },
  {
      id: 2,
      caseNumber: '001B',
      // NOTE: 001B is now DYNAMICALLY GENERATED. This entry provides fallback/template data.
      // The actual content (narrative, board, etc.) comes from generated storage.
      isDynamic: true,
      day: 1,
      title: 'The Investigation Deepens',
      mainTheme: { name: 'MYSTERY', icon: '🔍' },
      outlierTheme: { name: 'EVIDENCE', icon: '🔮' },
      attempts: 4,
      dailyIntro: `PREVIOUSLY: A letter Ray wrote but didn't write. A photo of a glyph that doesn't exist. The silver ink moved.`,
      briefing: {
        summary:
          'Continue investigating the impossible letter and the silver glyph.',
        objectives: [
          'Follow up on the discoveries from 1A.',
          'Investigate Margot and The Threshold.',
          'Understand the nature of the silver ink.'
        ]
      },
      evidenceBoard: {
        polaroids: [
          {
            id: '001B-investigation',
            imageKey: 'sparkle',
            title: 'THE INVESTIGATION',
            subtitle: 'CONTINUING',
            detail: 'Ray follows the trail from the impossible letter. The questions multiply faster than answers.'
          },
          {
            id: '001B-threshold',
            imageKey: 'silence',
            title: 'THE THRESHOLD',
            subtitle: 'UNKNOWN LOCATION',
            detail: 'The address on the letter mentioned "The Threshold." What is it? Where is it?'
          },
          {
            id: '001B-victoria',
            imageKey: 'default',
            title: 'MARGOT',
            subtitle: 'UNKNOWN RECIPIENT',
            detail: 'Who is Margot? Why was Ray\'s handwriting used to address a letter to her?'
          }
        ]
      },
      board: {
        // Placeholder - actual board data comes from generated content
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
          'EVIDENCE'
        ],
        outlierWords: ['CLUE', 'TRACE', 'PROOF', 'SIGN']
      },
      clueSummaries: {
        main:
          'The investigation continues. Content is dynamically generated.',
        outliers: {
          CLUE: 'A piece of evidence discovered during the investigation.',
          TRACE: 'A trace of something that shouldn\'t exist.',
          PROOF: 'Proof that the impossible is real.',
          SIGN: 'A sign pointing toward the truth.'
        }
      }

  },
  {
      id: 3,
      caseNumber: '001C',
      // NOTE: 001C is now DYNAMICALLY GENERATED. This entry provides fallback/template data.
      // The actual content (narrative, board, decision) comes from generated storage.
      isDynamic: true,
      isDecisionPoint: true,
      day: 1,
      title: 'The Decision',
      mainTheme: { name: 'CHOICE', icon: '⚖️' },
      outlierTheme: { name: 'PATHS', icon: '🔀' },
      attempts: 4,
      dailyIntro: `PREVIOUSLY: The letter. The glyph. The impossible ink that moves like it's alive.
The investigation has led to a crossroads. Two paths forward, each with its own risks.`,
      briefing: {
        summary:
          'The investigation reaches a critical decision point. Choose how Ray will proceed.',
        objectives: [
          'Review what has been discovered about Margot and The Threshold.',
          'Weigh the evidence and the risks.',
          'Make a choice that will shape the rest of the investigation.'
        ]
      },

      evidenceBoard: {
        polaroids: [
          {
            id: '001C-crossroads',
            imageKey: 'default',
            title: 'CROSSROADS',
            subtitle: 'DECISION TIME',
            detail: 'The investigation has led Ray to a fork in the road. Each path leads to different truths, different dangers.'
          },
          {
            id: '001C-path-a',
            imageKey: 'sparkle',
            title: 'PATH A',
            subtitle: 'METHODICAL',
            detail: 'The careful approach. Gather more evidence. Build the case piece by piece. Slower but thorough.'
          },
          {
            id: '001C-path-b',
            imageKey: 'silence',
            title: 'PATH B',
            subtitle: 'DIRECT',
            detail: 'The confrontational approach. Act now on what is known. Faster but riskier.'
          }
        ]
      },
      board: {
        // Placeholder - actual board data comes from generated content
        // NOTE: mainWords must NOT overlap with branchingOutlierSets words (CAREFUL, EVIDENCE,
        // THOROUGH, INVESTIGATE, DIRECT, CONFRONT, ACTION, RISK) to ensure 12 unique main words.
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
          'PUZZLE'
        ],
        outlierWords: ['FORK', 'BRANCH', 'ROUTE', 'WAY']
      },
      clueSummaries: {
        main:
          'The decision point. Content is dynamically generated.',
        outliers: {
          FORK: 'A fork in the investigation. Two paths, one choice.',
          BRANCH: 'The story branches based on Ray\'s decision.',
          ROUTE: 'The route Ray takes will determine what he discovers.',
          WAY: 'There\'s always another way, but not always a better one.'
        }
      }

  },
  {
      id: 4,
      caseNumber: '002A',

      day: 2,
      title: 'Corporate Sins',
      mainTheme: { name: 'CRIME SCENE', icon: '🩸' },
      outlierTheme: { name: 'COVER-UP', icon: '🧤' },
      attempts: 4,
      dailyIntro:
        `PREVIOUSLY: The widow spoke of the woman in red. Tessa vanished. The sapphire was planted.
Margot Perrin is Nadine Stroud—the ghost Ray declared dead. Evidence can be manufactured.`,
      briefing: {
        summary:
          'The suicide scene feels staged. Find the four cleaning supplies that shouldn\'t be in a dirty holding cell.',
        objectives: [
          'Examine the crime scene photos for inconsistencies.',
          'Locate the cleaning agents used to wipe the evidence.',
          'Prove the scene was sanitized before the police arrived.'
        ]
      },
      
      evidenceBoard: {
        polaroids: [
          {
            id: '002A-claire-dossier',
            imageKey: 'voice',
            title: 'RUTH HALVORSEN',
            subtitle: 'DAUGHTER\'S GRIEF',
            detail: 'Waitress at the Blueline. Eyes full of rage. She\'s been documenting my failures for four years, ever since her father died in my custody.'
          },
          {
            id: '002A-silas-surveillance',
            imageKey: 'keeper',
            title: 'FRANK DOLAN',
            subtitle: 'PARTNER SIGNATURE',
            detail: 'Ruth\'s evidence points to Frank. He signed the witness statements. He handled the transfer records. He smoothed the edges.'
          },
          {
            id: '002A-blueline-backroom',
            imageKey: 'default',
            title: 'BLUELINE DINER',
            subtitle: 'MIDNIGHT COFFEE',
            detail: 'A booth patched with duct tape. Ruth served coffee and truth. "Trust is just another word for blindness," she said.'
          }
        ]
      },
      board: {
        mainWords: [
          'TAPE',
          'GLASS',
          'PRINTS',
          'BLOOD',
          'SHELL',
          'FIBER',
          'CHALK',
          'CAMERA',
          'EVIDENCE',
          'SWAB',
          'DUST',
          'MARK'
        ],
        outlierWords: ['BLEACH', 'WIPE', 'SCRUB', 'SOLVENT']
      },
      clueSummaries: {
        main:
          'You found the COVER-UP. Now read the journal to see how Ray uses it.',
        outliers: { BLEACH: 'Used to clean the cell.', WIPE: 'Removes fingerprints.', SCRUB: 'Erases biological evidence.', SOLVENT: 'Dissolves residue.' }
      }
            
  },
    {
      id: 5,
      caseNumber: '002B',

      day: 2,
      title: "Partner's Guilt",
      mainTheme: { name: 'CRIME SCENE', icon: '🩸' },
      outlierTheme: { name: 'BLACKMAIL', icon: '🗝️' },
      attempts: 4,
      dailyIntro: `PREVIOUSLY: Walter Halvorsen's photos, annotated in red. Egyptian cotton where there should be polyester.
Ruth served coffee at midnight, delivered rage with cream and sugar. Her father hung in lockup.
Margot's warning: Day Two coming. Ray's phone, locked in his drawer, buzzing with ghosts.`,
      briefing: {
        summary:
          'Frank didn\'t do this for money. Find the words describing the leverage used against him.',
        objectives: [
          'Investigate Frank\'s personal records for coercion.',
          'Identify the threats used to force his compliance.',
          'Uncover the blackmail material holding him hostage.'
        ]
      },
      
      evidenceBoard: {
        polaroids: [
          {
            id: '002B-silas-confession',
            imageKey: 'keeper',
            title: 'FRANK CONFESSES',
            subtitle: 'MARINA BALCONY',
            detail: 'Twenty-third floor. A glass of bourbon and a ruined career. He was blackmailed. "I sacrificed a stranger to save my family."'
          },
          {
            id: '002B-encrypted-orders',
            imageKey: 'buyer',
            title: 'SHADOW LEDGER',
            subtitle: 'BLACKMAIL ORDERS',
            detail: 'Encrypted files sent to Frank. Directives to frame Halvorsen. "Sign here. Backdate this." The price of his secret.'
          },
          {
            id: '002B-marina-balcony',
            imageKey: 'default',
            title: 'MARINA TOWER',
            subtitle: 'THE FALL',
            detail: 'The view from the balcony costs six figures. Frank paid for it with Walter Halvorsen\'s life. Now he pays with his own.'
          }
        ]
      },
      board: {
        mainWords: [
          'PARTNER',
          'LOYALTY',
          'BADGE',
          'OATH',
          'CASE',
          'REPORT',
          'PATROL',
          'BACKUP',
          'TRUST',
          'STATUTE',
          'EVIDENCE',
          'CONFESSION'
        ],
        outlierWords: ['THREAT', 'PHOTO', 'SECRET', 'EXPOSURE']
      },
        clueSummaries: {
          main:
            'You found the BLACKMAIL. Now read the journal to see how Ray uses it.',
          outliers: { THREAT: 'The leverage used against him.', PHOTO: 'The evidence of his affair.', SECRET: 'What he wanted to hide.', EXPOSURE: 'The fear that drove him.' }
        }
            
  },
    {
      id: 6,
      caseNumber: '002C',

      day: 2,
      title: "The Daughter's Gambit",
      mainTheme: { name: 'CRIME SCENE', icon: '🩸' },
      outlierTheme: { name: 'REVENGE', icon: '🗡️' },
      attempts: 4,
      dailyIntro: `PREVIOUSLY: Frank Dolan confessed through tears. Blackmailed seven years ago, signed documents that framed Walter. Thirty years as partners. Ray never saw it. Never asked. Certainty made him blind.
The system protects itself. Margot taught Frank that lesson first.`,
      briefing: {
        summary:
          'Margot staged the penthouse to manipulate you. Identify the theatrical props she used to set the scene.',
        objectives: [
          'Survey the penthouse environment for staged elements.',
          'Isolate the objects placed to curate a specific narrative.',
          'Deconstruct the scene to reveal the manipulation.'
        ]
      },
      
      evidenceBoard: {
        polaroids: [
          {
            id: '002C-maya-hostage',
            imageKey: 'sparkle',
            title: 'TESSA BRENNER',
            subtitle: 'PENTHOUSE GUEST',
            detail: 'Drinking tea on a white leather sofa. Confused, terrified, but unharmed. A pawn used to demonstrate reach.'
          },
          {
            id: '002C-victoria-reveal',
            imageKey: 'silence',
            title: 'MARGOT PERRIN',
            subtitle: 'THE REVEAL',
            detail: 'Nadine Stroud, alive. In a deep red dress. "Certainty is just another word for blindness." She built an empire to teach this lesson.'
          },
          {
            id: '002C-blackwell-skyline',
            imageKey: 'default',
            title: 'PERRIN VIEW',
            subtitle: 'CITY OVERLOOK',
            detail: 'The entire city looks like a toy set from up here. Margot watches Marden burn from the highest tower.'
          }
        ]
      },
      board: {
        mainWords: [
          'PENTHOUSE',
          'WINDOW',
          'TEA',
          'CAR',
          'DRIVER',
          'CAMERA',
          'PHOTO',
          'INVITE',
          'SECRET',
          'FLOOR',
          'ESCAPE',
          'POWER'
        ],
        outlierWords: ['PAYBACK', 'VENDETTA', 'SCORE', 'GRUDGE']
      },
      clueSummaries: {
        main:
          'You found the REVENGE. Now read the journal to see how Ray uses it.',
        outliers: {
          PAYBACK: 'Signals that every choice is designed to settle the score.',
          VENDETTA: 'Names the personal crusade driving the entire spectacle.',
          SCORE: 'Reminds Ray that Margot is keeping tally for every injustice.',
          GRUDGE: 'Underscores that revenge is the currency Margot deals in.'
        }
      }
            
  },
    {
      id: 7,
      caseNumber: '003A',

      day: 3,
      title: "Helen's Investigation",
      mainTheme: { name: 'IDENTITY', icon: '🪪' },
      outlierTheme: { name: 'BURIED', icon: '🕳️' },
      attempts: 4,
      dailyIntro:
        `PREVIOUSLY: Ruth Halvorsen served rage. Frank confessed to blackmail, framed Walter.
Margot held Tessa like a chess piece. Offered Ray her empire. Trust is blindness.`,
      briefing: {
        summary:
          'Helen claims the evidence was never lost. Find the words that prove it was deliberately buried in the archives.',
        objectives: [
          'Search the archive logs.',
          'Identify terms of concealment.',
          'Locate the buried files.'
        ]
      },
            evidenceBoard: {
        polaroids: [
          {
            id: '003A-archive-raid',
            imageKey: 'voice',
            title: 'HELEN NOVAK',
            subtitle: 'ARCHIVE BREACH',
            detail: 'She didn\'t wait for permission. Broke into the condemned precinct. Pulled every file I ever touched.'
          },
          {
            id: '003A-waterlogged-files',
            imageKey: 'default',
            title: 'BURIED FILES',
            subtitle: 'CONDEMNED PRECINCT',
            detail: 'Water-damaged boxes. "Dismissed Witness." "Unreliable." The pattern was there in the damp paper. I just refused to see it.'
          },
          {
            id: '003A-flash-drive',
            imageKey: 'default',
            title: 'BLACK DRIVE',
            subtitle: 'THE EVIDENCE',
            detail: 'Helen handed it to me at dawn. Twenty-one cases. Every single one had a witness I ignored or a clue I buried.'
          }
        ]
      },

    board: {
      mainWords: [
          'NAME',
          'ALIAS',
          'PAST',
          'FAMILY',
          'JOB',
          'HABIT',
          'SECRET',
          'FILE',
          'REPORT',
          'PROFILE',
          'WITNESS',
          'TRUTH'
      ],
        outlierWords: ['DUST', 'BASEMENT', 'ARCHIVE', 'BURIED']
    },
      clueSummaries: {
        main:
            'You found the BURIED. Now read the journal to see how Ray uses it.',
        outliers: { DUST: 'Covering the forgotten files.', BASEMENT: 'Where the truth was hidden.', ARCHIVE: 'The deep storage unit.', BURIED: 'Evidence Ray tried to ignore.' }
      }
              
  },
    {
      id: 8,
      caseNumber: '003B',

      day: 3,
      title: "The Dealer's Information",
      mainTheme: { name: 'IDENTITY', icon: '🪪' },
      outlierTheme: { name: 'SECRETS', icon: '🔐' },
      attempts: 4,
      dailyIntro: `PREVIOUSLY: Helen broke into Ray's condemned precinct. Found every dismissed witness, every buried report.
Every case had the same pattern—evidence appearing perfectly, witnesses marked unreliable.
Helen Price prosecuted all five innocents. The Queen built her crown on Ray's fraud.`,
      briefing: {
        summary:
          'Walter claims he was just Richard\'s friend. Filter the board for terms that suggest a deeper, romantic connection.',
        objectives: [
          'Analyze the relationship.',
          'Identify romantic terms.',
          'Expose the secret affair.'
        ]
      },
      
      evidenceBoard: {
        polaroids: [
          {
            id: '003B-marcus-backroom',
            imageKey: 'buyer',
            title: 'WALTER GORMAN',
            subtitle: 'ANTIQUE DEALER',
            detail: 'He deals in secrets and old money. Loved Richard Brenner for fifteen years. Stayed silent while Beatrice went to prison.'
          },
          {
            id: '003B-emily-portrait',
            imageKey: 'sparkle',
            title: 'NADINE STROUD',
            subtitle: 'GALLERY PORTRAIT',
            detail: 'Young. Talented. Richard\'s hand on her shoulder, too possessive. The photo proves the affair—and the motive.'
          },
          {
            id: '003B-ledger',
            imageKey: 'default',
            title: 'SECRET LEDGER',
            subtitle: 'EMBEZZLEMENT',
            detail: 'Richard was stealing from his clients to pay blackmail. Walter had the proofs. Cowardice kept them hidden in a drawer.'
          }
        ]
      },
      board: {
        mainWords: [
          'DOSSIER',
          'LEDGER',
          'CLIPPING',
          'PHOTO',
          'ARCHIVE',
          'ANTIQUE',
          'LETTER',
          'SECRET',
          'AGREEMENT',
          'GHOST',
          'MENTOR',
          'LOVER'
        ],
        outlierWords: ['LOVER', 'SECRET', 'AFFAIR', 'TRYST']
      },
      clueSummaries: {
        main:
          'You found the SECRETS. Now read the journal to see how Ray uses it.',
        outliers: { LOVER: 'The role Walter really played.', SECRET: 'What Richard was hiding.', AFFAIR: 'The reason for the secrecy.', TRYST: 'Meetings in the dark.' }
      }
            
  },
  {
      id: 9,
      caseNumber: '003C',

      day: 3,
      title: 'The First Move',
      mainTheme: { name: 'IDENTITY', icon: '🪪' },
      outlierTheme: { name: 'CORRUPTION', icon: '💵' },
      attempts: 4,
      dailyIntro: `PREVIOUSLY: Walter Gorman dealt in secrets at his antique shop. Loved Richard for fifteen years, stayed silent.
Nadine Stroud was Richard's victim—affair that wasn't consensual. Walter inherited money, knew Beatrice was innocent.
Margot blackmailed him into testifying. Tomorrow at ten AM. Cowardice dressed as redemption.`,
      briefing: {
        summary:
          'Helen\'s conviction rate is perfect. Find the financial terms that bought those verdicts.',
        objectives: [
          'Follow the money trail.',
          'Identify terms of bribery.',
          'Link payment to justice.'
        ]
      },
      
      evidenceBoard: {
        polaroids: [
          {
            id: '003C-helen-breakdown',
            imageKey: 'lex',
            title: 'HELEN PRICE',
            subtitle: 'THE QUEEN',
            detail: 'Fifty-three wins. Zero losses. The Queen of Convictions. Now just a terrified woman in a stained suit, realizing her kingdom is ash.'
          },
          {
            id: '003C-annotated-dossier',
            imageKey: 'default',
            title: 'RED DOSSIER',
            subtitle: 'ANNOTATED FILES',
            detail: 'Margot delivered it herself. Every manufactured conviction circled in red ink. A roadmap of our corruption.'
          },
          {
            id: '003C-interview-room',
            imageKey: 'default',
            title: 'INTERVIEW THREE',
            subtitle: 'CONFESSION ROOM',
            detail: 'Where we used to break suspects. Now Helen sits there, breaking herself. The glass is one-way, but the truth goes both directions.'
          }
        ]
      },
    board: {
      mainWords: [
          'COURT',
          'DOCKET',
          'EVIDENCE',
          'BRIEF',
          'OATH',
          'WITNESS',
          'GAVEL',
          'RECORD',
          'STATUTE',
          'APPEAL',
          'VERDICT',
          'TRUTH'
      ],
        outlierWords: ['PAYOFF', 'KICKBACK', 'BRIBE', 'GRAFT']
    },
      clueSummaries: {
        main:
            'You found the CORRUPTION. Now read the journal to see how Ray uses it.',
        outliers: { PAYOFF: 'Money for silence.', KICKBACK: 'The price of a conviction.', BRIBE: 'Buying the verdict.', GRAFT: 'The rot in the system.' }
      }
              
  },
  {
    id: 10,
    caseNumber: '004A',

    day: 4,
    title: "The Queen's Confession",
    mainTheme: { name: 'ROYALTY', icon: '👑' },
    outlierTheme: { name: 'INHERITANCE', icon: '📜' },
    attempts: 4,
      dailyIntro:
        `PREVIOUSLY: Helen found dismissed witnesses, walked away to build clean.
Walter Gorman loved Richard, stayed silent. Helen Price crumbled—fifty-three wins, Ray's fraud.
Twenty-one innocents. Tom Wade's name on every case. The system buries truth.`,
    briefing: {
        summary:
          'Helen is sticking to the PR script. Isolate the four \'Private\' emotions she is hiding behind her public apology.',
        objectives: [
          'Decode the public statement.',
          'Identify hidden emotions.',
          'Find the private truth.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '004A-price-podium',
                imageKey: 'lex',
                title: 'CITY HALL',
                subtitle: 'PUBLIC FALL',
                detail: 'Helen at the podium. The flashbulbs are blinding. She\'s reading the statement we wrote, dismantling her own legend line by line.'
              },
              {
                id: '004A-press-row',
                imageKey: 'default',
                title: 'PRESS ROW',
                subtitle: 'THE VULTURES',
                detail: 'They smell blood. A hundred cameras capturing the exact moment the "Queen of Convictions" abdicates.'
              },
              {
                id: '004A-surveillance-clip',
                imageKey: 'default',
                title: 'TORTURE TAPE',
                subtitle: 'THE PROOF',
                detail: 'The footage Margot supplied. It shows Grange\'s methods. It shows what we allowed to happen in the name of "results."'
              }
            ]
          },    board: {
      mainWords: [
        'CROWN',
        'THRONE',
        'KINGDOM',
        'PALACE',
        'EMPIRE',
        'COURT',
        'SCEPTER',
        'CORONATION',
        'MONARCH',
        'REGENT',
        'JEWEL',
        'LEGACY'
      ],
      outlierWords: ['GUILT', 'SHAME', 'SUICIDE', 'NOTE']
    },
    clueSummaries: {
      main:
        'You found the INHERITANCE. Now read the journal to see how Ray uses it.',
      outliers: { GUILT: 'The emotion behind the apology.', SHAME: 'What she felt in private.', SUICIDE: 'The tragic end she chose.', NOTE: 'Her final confession.' }
    }
          
  },

  {
    id: 11,
    caseNumber: '004B',

    day: 4,
    title: "Helen's Move",
    mainTheme: { name: 'GOVERNMENT', icon: '🏛️' },
    outlierTheme: { name: 'CORRUPTION', icon: '💵' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Helen's press conference—Queen of Convictions crumbled. Ray confessed at the podium.
Margot sent video: Nadine alive, screaming, while Ray declared her dead. Grange visible, badge clear.
Margot played checkmate. Confessions became prologue. The real monster exposed at noon.`,
    briefing: {
        summary:
          'Grange claims he\'s a decorated officer. Find the \'Criminal\' acts hidden in his record.',
        objectives: [
          'Review the service record.',
          'Identify illegal acts.',
          'Expose the real monster.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '004B-sarah-briefing',
                imageKey: 'voice',
                title: 'FBI BRIEFING',
                subtitle: 'HELEN\'S MOVE',
                detail: 'Helen found twenty-three victims in seventy-two hours. Handed the binder to Agent Martinez. She didn\'t wait for my permission.'
              },
              {
                id: '004B-witness-binder',
                imageKey: 'default',
                title: 'WITNESS BINDER',
                subtitle: 'DISMISSED VOICES',
                detail: 'Twelve witnesses I marked "unreliable." Sex workers. Addicts. Homeless. Helen listened. They led her straight to Grange\'s operation.'
              },
              {
                id: '004B-grange-arrest',
                imageKey: 'keeper',
                title: 'GRANGE ARRESTED',
                subtitle: 'NOON RAID',
                detail: 'Deputy Chief William Grange. Badge visible. Knife in hand on the tape. Arrested at noon. The system finally eating its own.'
              }
            ]
          },    board: {
      mainWords: [
        'AFFIDAVIT',
        'TESTIMONY',
        'BINDER',
        'EVIDENCE',
        'CASEFILE',
        'WITNESS',
        'STATEMENT',
        'SUBPOENA',
        'ARREST',
        'FBI',
        'LEVERAGE',
        'TRUTH'
      ],
      outlierWords: ['TORTURE', 'KIDNAP', 'ABUSE', 'FORCE']
    },
    clueSummaries: {
      main:
        'You found the CORRUPTION. Now read the journal to see how Ray uses it.',
      outliers: { TORTURE: 'What Grange did in that room.', KIDNAP: 'Taking Nadine Stroud.', ABUSE: 'Power weaponised.', FORCE: 'The only language he spoke.' }
    }
          
  },

  {
    id: 12,
    caseNumber: '004C',

    day: 4,
    title: 'The Portrait',
    mainTheme: { name: 'IDENTITY', icon: '💡' },
    outlierTheme: { name: 'BETRAYAL', icon: '🗡️' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Grange arrested. Helen brought down twenty-three kidnapping victims in seventy-two hours—witnesses Ray dismissed.
She found his operation by following leads Ray marked insufficient. Twelve witnesses who didn't matter.
Helen walked away. Starting her own firm. Ray had made her better by being worse.`,
    briefing: {
        summary:
          'Margot painted a portrait. Find the \'Empty\' words describing what she sees in Ray\'s eyes.',
        objectives: [
          'Analyze the portrait.',
          'Identify terms of hollowness.',
          'Face your reflection.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '004C-victoria-lesson',
                imageKey: 'silence',
                title: 'MARGOT PERRIN',
                subtitle: 'PENTHOUSE LESSON',
                detail: 'She poured bourbon with a shaking hand. Admitted I surprised her. "For six hours, I thought you\'d beaten me."'
              },
              {
                id: '004C-portrait-reveal',
                imageKey: 'sparkle',
                title: 'LUCIA MARTINEZ',
                subtitle: 'VICTIM NINETEEN',
                detail: 'Nursing student. Engaged. Taken three months after I closed the Stroud case. Died because I stopped looking.'
              },
              {
                id: '004C-lisa-envelope',
                imageKey: 'default',
                title: 'DAY FIVE',
                subtitle: 'NEXT ENVELOPE',
                detail: 'Black paper. Red seal. Inside: Dr. Lisa Kovach. The woman my best friend destroyed to protect himself.'
              }
            ]
          },    board: {
      mainWords: [
        'PENTHOUSE',
        'WINDOW',
        'BOURBON',
        'PORTRAIT',
        'LETTER',
        'ENVELOPE',
        'TEXT',
        'PHOTO',
        'PROMISE',
        'RECKONING',
        'CURRICULUM',
        'POWER'
      ],
      outlierWords: ['HOLLOW', 'VOID', 'DEAD', 'EMPTY']
    },
    clueSummaries: {
      main:
        'You found the BETRAYAL. Now read the journal to see how Ray uses it.',
      outliers: { HOLLOW: 'Ray\'s eyes in the portrait.', VOID: 'Where his soul should be.', DEAD: 'How he looked at victims.', EMPTY: 'The cost of certainty.' }
    }
          
  },

  {
    id: 13,
    caseNumber: '005A',

    day: 5,
    title: 'Evidence Rooms and Lies',
    mainTheme: { name: 'FORENSICS', icon: '🔬' },
    outlierTheme: { name: 'TAMPERING', icon: '🧪' },
    attempts: 4,
    dailyIntro:
      `PREVIOUSLY: Helen fell. Grange video showed Nadine screaming while Ray closed her case.
Helen brought down Grange—twenty-three victims, eight dead. Margot's scars visible.
Monsters wear badges. Being right about being wrong changes nothing.`,
    briefing: {
        summary:
          'Review Tom\'s lab logs. Identify the four administrative terms that prove he forged Lisa\'s signature.',
        objectives: [
          'Audit the lab reports.',
          'Identify administrative forgery.',
          'Prove the falsification.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '005A-lisa-release',
                imageKey: 'lex',
                title: 'LISA KOVACH',
                subtitle: 'GREYSTONE RELEASE',
                detail: 'Released at 9:15 AM. Four years older. Thinner. Harder. "Statistically speaking, I calculated a 73% probability you\'d appear."'
              },
              {
                id: '005A-victoria-orders',
                imageKey: 'default',
                title: 'BLACK ENVELOPE',
                subtitle: 'DAY FIVE ORDERS',
                detail: '"The real fraud was her supervisor—your friend." Margot\'s handwriting. Elegant. Mocking. Truthful.'
              },
              {
                id: '005A-evidence-drive',
                imageKey: 'default',
                title: 'FLASH DRIVE',
                subtitle: 'THE EVIDENCE',
                detail: 'Two hundred seventeen cases. At least sixty provably false. Tom Wade wasn\'t just efficient. He was a mass murderer using the state as his weapon.'
              }
            ]
          },    board: {
      mainWords: [
        'EVIDENCE',
        'DNA',
        'FIBERS',
        'TOXICOLOGY',
        'SAMPLE',
        'ANALYSIS',
        'AUTOPSY',
        'CHAIN',
        'MICROSCOPE',
        'SEQUENCER',
        'REPORT',
        'LABCOAT'
      ],
      outlierWords: ['LOGIN', 'PASSWORD', 'ACCESS', 'STAMP']
    },
    clueSummaries: {
      main:
        'You found the TAMPERING. Now read the journal to see how Ray uses it.',
      outliers: { LOGIN: 'Digital footprint of the forgery.', PASSWORD: 'Stolen credentials.', ACCESS: 'Unauthorized entry.', STAMP: 'The fake approval.' }
    }
        
  },

  {
    id: 14,
    caseNumber: '005B',

    day: 5,
    title: 'Helen Finds the Lab',
    mainTheme: { name: 'INVESTIGATION', icon: '🕵️' },
    outlierTheme: { name: 'FABRICATION', icon: '🧵' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Lisa Kovach released from Greystone. Four years for Tom's crimes. She calculated probabilities, spoke in data.
Tom framed her when she caught him altering DNA. She handed Ray a flash drive—two hundred seventeen cases.
At least sixty provably false. Best friend, mass murderer. Prison as weapon.`,
    briefing: {
        summary:
          'Tom didn\'t hang himself. Find the \'Murder\' evidence disguised as suicide.',
        objectives: [
          'Examine the crime scene.',
          'Identify signs of struggle.',
          'Prove it was murder.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '005B-helios-warehouse',
                imageKey: 'default',
                title: 'HELIOS LAB',
                subtitle: 'PHANTOM WAREHOUSE',
                detail: 'Registered to a shell company. Inside: a full forensic lab. DNA sequencers. Samples labeled with my case numbers. The factory floor of my career.'
              },
              {
                id: '005B-sarah-command',
                imageKey: 'voice',
                title: 'HELEN NOVAK',
                subtitle: 'THE REAL DETECTIVE',
                detail: 'She found it in three days. Stroud-referenced property records. Did the work I was too arrogant to do. "You\'re contaminated evidence, Ray."'
              },
              {
                id: '005B-tom-wade-call',
                imageKey: 'keeper',
                title: 'TOM WADE',
                subtitle: '2 AM CALL',
                detail: '"I\'m not a monster, Ray. I\'m a soldier." He confessed. Justified it. Said he saved society by ensuring convictions. Then the line went dead.'
              }
            ]
          },    board: {
      mainWords: [
        'WAREHOUSE',
        'SHELL',
        'SEQUENCER',
        'FREEZER',
        'SAMPLES',
        'EVIDENCE',
        'CHAIN',
        'WARRANT',
        'CASEFILE',
        'BLUEPRINT',
        'LEDGER',
        'FLASHDRIVE'
      ],
      outlierWords: ['STRANGLE', 'FORCE', 'BRUISE', 'STAGE']
    },
    clueSummaries: {
      main:
        'You found the FABRICATION. Now read the journal to see how Ray uses it.',
      outliers: { STRANGLE: 'Cause of death hidden by the rope.', FORCE: 'Signs of struggle.', BRUISE: 'Marks on the neck.', STAGE: 'Making it look like suicide.' }
    }
        
  },

  {
    id: 15,
    caseNumber: '005C',

    day: 5,
    title: 'The Counter-Move',
    mainTheme: { name: 'LEVERAGE', icon: '♟️' },
    outlierTheme: { name: 'BETRAYAL', icon: '🗡️' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Helen found Tom's secret lab. Forty-eight phantom locations. Evidence labeled with Ray's case numbers.
Tom called at 2 AM. Confessed his philosophy—ensuring justice by manufacturing it. Then hung himself.
Or Margot staged it. Marine-grade rope. Foreign DNA. Perfect evidence is usually manufactured.`,
    briefing: {
        summary:
          'Ray is fighting back. Find the \'Action\' verbs to start the offensive.',
        objectives: [
          'Plan the counter-attack.',
          'Identify active measures.',
          'Start the hunt.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '005C-marine-rope',
                imageKey: 'default',
                title: 'MARINE ROPE',
                subtitle: 'STAGED SUICIDE',
                detail: 'Tom never owned a boat. The rope was marine-grade. Traced back to a marina owned by one of Margot\'s shell companies.'
              },
              {
                id: '005C-dna-scrapings',
                imageKey: 'default',
                title: 'DEFENSIVE DNA',
                subtitle: 'UNDER NAILS',
                detail: 'Foreign DNA under Tom\'s fingernails. Female. Margot didn\'t just order it. She was there. She made sure he didn\'t choose his own ending.'
              },
              {
                id: '005C-marina-map',
                imageKey: 'silence',
                title: 'MARGOT PERRIN',
                subtitle: 'THE EXECUTIONER',
                detail: '"He didn\'t get to choose his ending. Just like I didn\'t get to choose mine." She admitted it. And she knew I wouldn\'t arrest her yet.'
              }
            ]
          },    board: {
      mainWords: [
        'EVIDENCE',
        'LEVERAGE',
        'COUNTERMOVE',
        'TRACE',
        'MARINA',
        'YACHT',
        'KNOT',
        'ROPE',
        'DNA',
        'SCRAPINGS',
        'CONFRONT',
        'CHOICE'
      ],
      outlierWords: ['HUNT', 'TRAP', 'CHASE', 'STRIKE']
    },
    clueSummaries: {
      main:
        'You found the BETRAYAL. Now read the journal to see how Ray uses it.',
      outliers: { HUNT: 'Ray goes on the offensive.', TRAP: 'Setting the snare.', CHASE: 'Running her down.', STRIKE: 'The counter-move.' }
    }
        
    },
    {
      id: 16,
      caseNumber: '006A',

      day: 6,
      title: "The Ex-Wife's Price",
      mainTheme: { name: 'WEALTH', icon: '💰' },
      outlierTheme: { name: 'REVENGE', icon: '🩸' },
      attempts: 4,
    dailyIntro:
      `PREVIOUSLY: Lisa walked free with Tom's flash drive. Helen found his secret lab—two hundred seventeen cases.
Tom confessed at 2 AM, then hung himself. Or Margot staged it. Ray chose learning over certainty.
Best friends make you weapons you don't know you've become.`,
    briefing: {
        summary:
          'Margaret claims the carjacking was random violence. Find the words that prove it was a targeted act of revenge.',
        objectives: [
          'Analyze the attack pattern.',
          'Identify terms of retaliation.',
          'Prove it was payback.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '006A-margaret-porch',
                imageKey: 'sparkle',
                title: 'MARGARET PRICE',
                subtitle: 'THE EX-WIFE',
                detail: 'New husband. New life. She looked at me like a bill she thought she\'d paid. "You look like garbage," she said.'
              },
              {
                id: '006A-carjacked-sedan',
                imageKey: 'default',
                title: 'CARJACKING REPORT',
                subtitle: 'FIVE YEARS AGO',
                detail: 'She was held at gunpoint. Terrorized. It wasn\'t random. It was Walter Halvorsen\'s revenge against me, taken out on her.'
              },
              {
                id: '006A-kitchen-wall',
                imageKey: 'default',
                title: 'EMMA COYLE',
                subtitle: 'MY DAUGHTER',
                detail: 'Six years old. Blonde pigtails. "Who\'s that?" she asked. "Just someone who used to know mommy." I\'m a stranger to my own child.'
              }
            ]
          },    board: {
      mainWords: [
        'ALIMONY',
        'SETTLEMENT',
        'MORTGAGE',
        'SAVINGS',
        'COLLEGE',
        'SECURITY',
        'FENCE',
        'INSURANCE',
        'PAYMENT',
        'LEDGER',
        'HOME',
        'STABILITY'
      ],
      outlierWords: ['TARGET', 'PAYBACK', 'RETALIATE', 'THREAT']
    },
    clueSummaries: {
      main:
        'You found the REVENGE. Now read the journal to see how Ray uses it.',
      outliers: {
        TARGET: 'Marks the moment Halvorsen aimed at Margaret instead of Ray.',
        PAYBACK: 'Connects the carjacking to revenge for a framed conviction.',
        RETALIATE: 'Shows how justice twisted back on the innocents in Ray’s orbit.',
        THREAT: 'Keeps the lingering danger in view every time the player clears a row.'
      }
    }
        
  },

  {
    id: 17,
    caseNumber: '006B',

    day: 6,
    title: "Ray's Choice",
    mainTheme: { name: 'LOYALTY', icon: '🤝' },
    outlierTheme: { name: 'ISOLATION', icon: '🌒' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Margaret's house. White picket fence, vanilla candles. She was carjacked five years ago—Walter Halvorsen's revenge.
She told Ray she was terrified to leave the house. Divorced him because staying married was dangerous.
Emma ran in. Six years old. Doesn't know Ray exists. Margaret's built a life without him.`,
    briefing: {
        summary:
          'Helen is considering the promotion. Find the words that describe the isolation she will face if she accepts.',
        objectives: [
          'Assess the social cost.',
          'Identify terms of solitude.',
          'Predict the loneliness.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '006B-murphys-booth',
                imageKey: 'voice',
                title: 'HELEN NOVAK',
                subtitle: 'TULLY\'S BAR',
                detail: 'She looked exhausted. Margot offered her Deputy Director. "I\'m considering it. She\'s actually effective."'
              },
              {
                id: '006B-job-offer',
                imageKey: 'silence',
                title: 'JOB OFFER',
                subtitle: 'DEPUTY DIRECTOR',
                detail: 'Three times her salary. Real resources. Margot was recruiting the only person who could actually stop her.'
              },
              {
                id: '006B-wade-case-box',
                imageKey: 'default',
                title: 'WADE EVIDENCE',
                subtitle: 'THE LEVERAGE',
                detail: 'I gave Helen the proof Margot killed Tom. "Use it. Burn her if she touches you." I chose Helen over the game.'
              }
            ]
          },    board: {
      mainWords: [
        'BARSTOOL',
        'ULTIMATUM',
        'EVIDENCE',
        'PHONE',
        'OFFER',
        'SALARY',
        'BADGE',
        'ALLIES',
        'TRUST',
        'THREAT',
        'BARGAIN',
        'LINE'
      ],
      outlierWords: ['ALONE', 'EXILE', 'DISTANCE', 'SILENCE']
    },
    clueSummaries: {
      main:
        'You found the ISOLATION. Now read the journal to see how Ray uses it.',
      outliers: {
        ALONE: 'Warns that whichever path Helen chooses leaves someone isolated.',
        EXILE: 'Foreshadows careers and friendships lost once Margot reacts.',
        DISTANCE: 'Echoes the gap growing between partner and mentor.',
        SILENCE: 'Reminds players the only reply Margot fears is the evidence Ray surrendered.'
      }
    }
        
  },

  {
    id: 18,
    caseNumber: '006C',

    day: 6,
    title: 'The Confirmation',
    mainTheme: { name: 'TRUTH', icon: '🕯️' },
    outlierTheme: { name: 'REVELATION', icon: '✨' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Tully's Bar at noon. Helen exhausted, considering Margot's job offer—Deputy Director, real resources.
Ray showed her Tom's murder evidence. Made a choice: threatened Margot to protect Helen.
Helen forwarded it. Margot backed down. Ray made an active move and won.`,
    briefing: {
        summary:
          'The official report calls it a \'cold case\'. Find the words that prove it was a calculated cover-up.',
        objectives: [
          'Expose the calculated cover-up.',
          'Identify terms of active concealment.',
          'Rewrite the official history.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '006C-silas-arraignment',
                imageKey: 'keeper',
                title: 'FRANK DOLAN',
                subtitle: 'GUILTY PLEA',
                detail: 'He wept in open court. His family wouldn\'t look at him. I did that. I created the world where he broke.'
              },
              {
                id: '006C-emily-scar-study',
                imageKey: 'silence',
                title: 'MARGOT / NADINE',
                subtitle: 'THE SCAR',
                detail: 'Above the left eyebrow. Same bone structure. Same eyes. Margot Perrin is Nadine Stroud. The woman I declared dead.'
              },
              {
                id: '006C-cross-files',
                imageKey: 'default',
                title: 'STROUD FILE',
                subtitle: 'CLOSED TOO SOON',
                detail: 'I closed her case while she was being tortured. She survived. Rebuilt herself. And came back to teach me.'
              }
            ]
          },    board: {
      mainWords: [
        'COURTHOUSE',
        'ARRAIGNMENT',
        'PLEA',
        'FILE',
        'PHOTO',
        'SCAR',
        'BEAUTYMARK',
        'TIMELINE',
        'EVIDENCE',
        'PATTERN',
        'REALIZATION',
        'TRUTH'
      ],
      outlierWords: ['REVEAL', 'EPIPHANY', 'AWAKENING', 'VISION']
    },
    clueSummaries: {
      main:
        'You found the REVELATION. Now read the journal to see how Ray uses it.',
      outliers: {
        REVEAL: 'Signals the mask dropping when Ray says her name aloud.',
        EPIPHANY: 'Marks the shock that he closed the case while she was still alive.',
        AWAKENING: 'Shows Ray finally seeing what Nadine wanted him to learn.',
        VISION: 'Captures the act of staring at photos until truth becomes undeniable.'
      }
    }
        
    },
    {
      id: 19,
      caseNumber: '007A',

      day: 7,
      title: 'The Gambit',
    mainTheme: { name: 'TRUTH', icon: '⚖️' },
    outlierTheme: { name: 'DECEPTION', icon: '🎭' },
    attempts: 4,
      dailyIntro:
        `PREVIOUSLY: Margaret's terror—Halvorsen's revenge five years ago. Helen leveraged Tom's evidence.
Ray laid photos side by side. Margot Perrin is Nadine Stroud—the ghost he declared dead.
Everyone you love pays for crimes they didn't commit.`,
    briefing: {
        summary:
          'Margot\'s evidence seems perfect. Find the words that show how she manufactured the timeline.',
        objectives: [
          'Deconstruct the timeline.',
          'Identify fabricated events.',
          'Expose the architect\'s hand.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '007A-appeals-chamber',
                imageKey: 'sparkle',
                title: 'APPEALS COURT',
                subtitle: 'THE GAMBIT',
                detail: 'I took the stand. Told them my word was worthless. Presented Margot\'s evidence instead. "Believe the documents, not me."'
              },
              {
                id: '007A-exhibit-folder',
                imageKey: 'default',
                title: 'EXHIBIT A',
                subtitle: 'THE PROOF',
                detail: 'Receipts. Security footage. Everything Margot gathered. Authentic. Irrefutable. The truth I was too lazy to find.'
              },
              {
                id: '007A-eleanor-freed',
                imageKey: 'sparkle',
                title: 'BEATRICE FREED',
                subtitle: 'CONVICTION OVERTURNED',
                detail: 'She walked out. Didn\'t thank me. Just acknowledged that I\'d finally done my job. Eight years too late.'
              }
            ]
          },    board: {
      mainWords: [
        'TESTIMONY',
        'EVIDENCE',
        'EXHIBIT',
        'AFFIDAVIT',
        'APPEAL',
        'RECESS',
        'RECORD',
        'TRANSCRIPT',
        'VERDICT',
        'WITNESS',
        'CREDIBILITY',
        'OBJECTION'
      ],
      outlierWords: ['FORGED', 'CONCEALED', 'SHELL', 'STAGED']
    },
    clueSummaries: {
      main:
        'You found the DECEPTION. Now read the journal to see how Ray uses it.',
      outliers: {
        FORGED: 'Calls out the fabricated records Ray once trusted.',
        CONCEALED: 'Highlights the evidence the prosecution buried eight years ago.',
        SHELL: 'Points to the corporations Margot traced to expose the frame.',
        STAGED: 'Reminds the player that Richard’s murder scene was orchestrated.'
      }
    }
        
  },

  {
    id: 20,
    caseNumber: '007B',

    day: 7,
    title: "Helen's Decision",
    mainTheme: { name: 'LOYALTY', icon: '🤝' },
    outlierTheme: { name: 'BETRAYAL', icon: '🗡️' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Beatrice's appeal. Ten AM. Ray used Margot's evidence—shell companies, security footage, credit cards.
Three-hour recess. Documents verified authentic. Motion granted. Beatrice freed after eight years.
Evidence beats testimony. Margot's manipulation worked. Results matter more than Ray's pride.`,
    briefing: {
        summary:
          'Helen left the force. Find the words that prove she didn\'t quit, but was recruiting.',
        objectives: [
          'Trace Helen\'s movements.',
          'Identify recruitment terms.',
          'Reveal the new alliance.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '007B-sarah-packing',
                imageKey: 'voice',
                title: 'HELEN LEAVES',
                subtitle: 'PACKING BOXES',
                detail: 'She declined Margot\'s offer. Declined me too. "I\'m a better detective than both of you."'
              },
              {
                id: '007B-integrity-roadmap',
                imageKey: 'lex',
                title: 'INTEGRITY PROJECT',
                subtitle: 'NEW TEAM',
                detail: 'Ruth Halvorsen. Lisa Kovach. Beatrice Brenner. Helen\'s building an army from the people I destroyed.'
              },
              {
                id: '007B-shell-architect',
                imageKey: 'default',
                title: 'PRICE FIRM',
                subtitle: 'THE ARCHITECTS',
                detail: 'Helen found the link. Geoffrey Price\'s law firm built Margot\'s shell companies. Helen\'s father. The rot goes deep.'
              }
            ]
          },    board: {
      mainWords: [
        'PARTNER',
        'BADGE',
        'ALLY',
        'TRUST',
        'PROJECT',
        'FUNDING',
        'EVIDENCE',
        'NETWORK',
        'OFFICE',
        'BOXES',
        'RESIGN',
        'FUTURE'
      ],
      outlierWords: ['DEFECTION', 'SEVER', 'RECRUIT', 'LEVERAGE']
    },
    clueSummaries: {
      main:
        'You found the BETRAYAL. Now read the journal to see how Ray uses it.',
      outliers: {
        DEFECTION: 'Signals how Margot tried to flip her with promises of power.',
        SEVER: 'Marks the break from Ray and the department.',
        RECRUIT: 'Points to the allies she brings into the Integrity Project.',
        LEVERAGE: 'Shows Helen holds evidence against both Margot and Ray if needed.'
      }
    }
        
  },

  {
    id: 21,
    caseNumber: '007C',

    day: 7,
    title: 'Alone',
    mainTheme: { name: 'ISOLATION', icon: '🌑' },
    outlierTheme: { name: 'ABSENCE', icon: '🚪' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Helen's office. Empty boxes. Shield on desk like evidence. She's been gone three days—just paperwork.
Marden Conviction Integrity Project. Ruth, Lisa, Beatrice. Building something real with people Ray destroyed.
Margot offered Deputy Director. Helen said no. She's a better detective than both of them.`,
    briefing: {
        summary:
          'The office feels empty. Find the words that define what is missing from your life.',
        objectives: [
          'Inventory the void.',
          'Identify terms of loss.',
          'Confront the silence.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '007C-empty-desk',
                imageKey: 'default',
                title: 'EMPTY DESK',
                subtitle: 'PARTNER GONE',
                detail: 'For the first time in eight years, her chair is empty. No backup. No conscience. Just me and the work.'
              },
              {
                id: '007C-stacked-files',
                imageKey: 'default',
                title: 'FIVE FILES',
                subtitle: 'INNOCENT VICTIMS',
                detail: 'Five people I framed. Five lives I need to fix. And now I have to do it alone.'
              },
              {
                id: '007C-day-seven-text',
                imageKey: 'silence',
                title: 'E.C. TEXT',
                subtitle: 'DAY SEVEN ENDS',
                detail: '"Truth without power is just noise." She signed it E.C. Nadine Stroud. She knows I know.'
              }
            ]
          },    board: {
      mainWords: [
        'OFFICE',
        'SILENCE',
        'FILE',
        'RAIN',
        'WHISKEY',
        'DESK',
        'CLOCK',
        'SHADOW',
        'WINDOW',
        'CASELOAD',
        'NIGHT',
        'WEIGHT'
      ],
      outlierWords: ['ABSENCE', 'VOID', 'VACANCY', 'ECHO']
    },
    clueSummaries: {
      main:
        'You found the ABSENCE. Now read the journal to see how Ray uses it.',
      outliers: {
        ABSENCE: 'Marks Helen’s departure and the missing partnership.',
        VOID: 'Highlights the emotional crater left after the appeal.',
        VACANCY: 'Signals the empty chair opposite Ray’s desk.',
        ECHO: 'Leaves only the Confessor’s messages resonating in the silence.'
      }
    }
        
    },
    {
      id: 22,
      caseNumber: '008A',

      day: 8,
      title: 'Arrested',
    mainTheme: { name: 'TRUST NETWORK', icon: '🔗' },
    outlierTheme: { name: 'PAYOFF', icon: '💵' },
    attempts: 4,
    dailyIntro:
        `PREVIOUSLY: Beatrice freed with Margot's evidence. Helen packed boxes, building her project.
The people Ray destroyed, rebuilding without him. Helen ahead now. Ray alone, partnerless.
Truth without power is just noise. Confessing doesn't equal redemption.`,
    briefing: {
        summary:
          'They say money talks. Find the paper trail that bought the silence of an entire department.',
        objectives: [
          'Follow the money.',
          'Identify bribes and payoffs.',
          'Link the funding to the silence.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '008A-fbi-at-dawn',
                imageKey: 'default',
                title: 'FBI RAID',
                subtitle: '6 AM ARREST',
                detail: 'They came for Tom Wade\'s murder. I knew they would. I went peacefully.'
              },
              {
                id: '008A-federal-holding',
                imageKey: 'keeper',
                title: 'NATHAN HALVORSEN',
                subtitle: 'CELLMATE',
                detail: 'Walter Halvorsen\'s nephew. Nineteen. Serving twenty years. "You\'re that cop. You framed my uncle."'
              },
              {
                id: '008A-victoria-note',
                imageKey: 'default',
                title: 'HANDWRITTEN NOTE',
                subtitle: 'FROM MARGOT',
                detail: '"Fight for it. They couldn\'t. You can." She gave me the resources to fight my own arrest. A lesson in privilege.'
              }
            ]
          },    board: {
      mainWords: [
        'ARREST',
        'WARRANT',
        'CELL',
        'LAWYER',
        'MOTION',
        'FILING',
        'AFFIDAVIT',
        'EVIDENCE',
        'NOTE',
        'NEPHEW',
        'SENTENCE',
        'HEARING'
      ],
      outlierWords: ['PAYOFF', 'BRIBED', 'LEVERAGE', 'INFLUENCE']
    },
    clueSummaries: {
      main:
        'You found the PAYOFF. Now read the journal to see how Ray uses it.',
      outliers: {
        PAYOFF: 'Points to how Margot bankrolls the fight the innocent never could afford.',
        BRIBED: 'Hints at the corrupted system that kept Walter Halvorsen caged.',
        LEVERAGE: 'Shows Margot weaponising resources to reshape outcomes.',
        INFLUENCE: 'Underscores the power imbalance between Ray and those he once framed.'
      }
    }
        
  },

  {
    id: 23,
    caseNumber: '008B',

    day: 8,
    title: 'Released',
    mainTheme: { name: 'POWER', icon: '🔌' },
    outlierTheme: { name: 'CONTROL', icon: '🎛️' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: FBI at Ray's door at 6 AM. Arrested for Tom's murder. Federal holding. Cellmate: Nathan Halvorsen.
Margot left a note—tools the innocent never had. Ray filed motions for thirty-six hours.
The system makes fighting so expensive most people can't. But Ray could. Because Margot gave him resources.`,
    briefing: {
        summary:
          'You were released early. Find the words that prove this wasn\'t luck, but a calculated move.',
        objectives: [
          'Analyze the release order.',
          'Identify terms of manipulation.',
          'See the strings attached.'
        ]
      },
    
      evidenceBoard: {
        polaroids: [
          {
            id: '008B-release-order',
            imageKey: 'default',
            title: 'RELEASE ORDER',
            subtitle: '36 HOURS LATER',
            detail: 'I walked out. Charges dropped. Evidence "misplaced." Not because I was innocent. Because Margot decided the lesson was over.'
          },
          {
            id: '008B-emily-message',
            imageKey: 'silence',
            title: 'NADINE STROUD',
            subtitle: 'THE LESSON',
            detail: 'She showed me the difference between victims who can\'t fight and victims who aren\'t allowed to fight.'
          },
          {
            id: '008B-missing-time',
            imageKey: 'default',
            title: 'LOST TIME',
            subtitle: 'THE COST',
            detail: 'Thirty-six hours. Nathan Halvorsen has twenty years. I got a glimpse. He gets the life.'
          }
        ]
      },
    board: {
      mainWords: [
        'FOOTAGE',
        'TIMESTAMP',
        'ALIBI',
        'RELEASE',
        'GATE',
        'AIR',
        'PHONE',
        'MESSAGE',
        'CHOICE',
        'OFFER',
        'CONTROL',
        'POWER'
      ],
      outlierWords: ['PUPPET', 'STRINGS', 'MASTER', 'PERMISSION']
    },
    clueSummaries: {
      main:
        'You found the CONTROL. Now read the journal to see how Ray uses it.',
      outliers: {
        PUPPET: 'Shows Ray walking free only because Margot allows it.',
        STRINGS: 'Calls out the invisible pull she maintains.',
        MASTER: 'Names the person really commanding the board.',
        PERMISSION: 'Reminds players the justice system moved only when she said so.'
      }
    }
        
  },

  {
    id: 24,
    caseNumber: '008C',

    day: 8,
    title: 'The Choice Ahead',
    mainTheme: { name: 'CHOICE', icon: '⚔️' },
    outlierTheme: { name: 'TEMPTATION', icon: '🍷' },
    attempts: 4,
    dailyIntro: ``,
    briefing: {
        summary:
          'Two paths lie ahead. Find the words that define the cost of the easy way out.',
        objectives: [
          'Weigh the options.',
          'Identify the price of submission.',
          'Calculate the cost of your soul.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '008C-forked-road',
                imageKey: 'default',
                title: 'FORKED ROAD',
                subtitle: 'TWO PATHS',
                detail: 'Join Margot and watch corrupt justice work. Or refuse and watch the innocent suffer in procedural purgatory.'
              },
              {
                id: '008C-pending-cases',
                imageKey: 'default',
                title: 'FIVE FILES',
                subtitle: 'STILL WAITING',
                detail: 'Beatrice. Walter. Lisa. James. Teresa. Their lives hang in the balance of my indecision. Four days left.'
              },
              {
                id: '008C-victoria-gallery',
                imageKey: 'silence',
                title: 'GALLERY INVITE',
                subtitle: 'PERFECT EVIDENCE',
                detail: 'Museum-quality paper. "A Retrospective Exhibition." Margot wants me to see my career framed on a wall.'
              }
            ]
          },    board: {
      mainWords: [
        'OPTION',
        'ALLIANCE',
        'RESIST',
        'JOIN',
        'MORAL',
        'LEDGER',
        'BALANCE',
        'COST',
        'BENEFIT',
        'CLOCK',
        'PRESSURE',
        'DECISION'
      ],
      outlierWords: ['TEMPT', 'BARGAIN', 'SACRIFICE', 'SUBMISSION']
    },
    clueSummaries: {
      main:
        'You found the TEMPTATION. Now read the journal to see how Ray uses it.',
      outliers: {
        TEMPT: 'Signals the allure of joining the Confessor’s empire.',
        BARGAIN: 'Marks the price attached to every potential partnership.',
        SACRIFICE: 'Reminds Ray someone will pay no matter what he chooses.',
        SUBMISSION: 'Warns that accepting power may mean surrendering himself.'
      }
    }
        
    },
    {
      id: 25,
      caseNumber: '009A',

      day: 9,
      title: 'The Exhibition',
    mainTheme: { name: 'IDENTITY', icon: '💡' },
    outlierTheme: { name: 'UNKNOWN', icon: '❓' },
    attempts: 4,
    dailyIntro:
        `PREVIOUSLY: FBI took Ray for Tom's murder. Nathan Halvorsen delivered Margot's message—fight.
Thirty-six hours filing motions, learning powerlessness. Margot released him. Beatrice's appeal processed.
Margot could destroy Ray anytime. Making him live is worse.`,
    briefing: {
        summary:
          'The artist is hiding in plain sight. Find the words that describe the anonymity of the creator.',
        objectives: [
          'Profile the artist.',
          'Identify terms of mystery.',
          'Unmask the ghost.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '009A-gallery-entry',
                imageKey: 'default',
                title: 'THE GALLERY',
                subtitle: 'EXHIBIT A',
                detail: 'Beatrice\'s sapphire necklace. Displayed like a trophy. "How $200,000 bought eight years of innocence."'
              },
              {
                id: '009A-forged-reports',
                imageKey: 'sparkle',
                title: 'MRS. MARTINEZ',
                subtitle: 'THE MOTHER',
                detail: '"She looks like me." Lucia\'s mother stood by the photo. Eleven months her daughter screamed. I stopped looking.'
              },
              {
                id: '009A-empty-eyes',
                imageKey: 'silence',
                title: 'THE PORTRAIT',
                subtitle: 'EMPTY EYES',
                detail: 'Ten feet tall. Charcoal. My face. But the eyes were dead. "I painted this while I was held," she said.'
              }
            ]
          },    board: {
      mainWords: [
        'GALLERY',
        'EXHIBIT',
        'NECKLACE',
        'TIMELINE',
        'DOCUMENT',
        'PORTRAIT',
        'CONTRACT',
        'INVITATION',
        'SPOTLIGHT',
        'CURATOR',
        'PATRON',
        'ULTIMATUM'
      ],
      outlierWords: ['UNKNOWN', 'MYSTERY', 'QUESTION', 'MASK']
    },
    clueSummaries: {
      main:
        'You found the UNKNOWN. Now read the journal to see how Ray uses it.',
      outliers: {
        UNKNOWN: 'Points to the unanswered questions the exhibits force Ray to confront.',
        MYSTERY: 'Signals the secrets still hidden in Margot’s narrative.',
        QUESTION: 'Challenges the certainty Ray once carried through each case.',
        MASK: 'Shows how the portrait reveals and conceals identity at once.'
      }
    }
        
  },

  {
    id: 26,
    caseNumber: '009B',

    day: 9,
    title: "Helen's Bombshell",
    mainTheme: { name: 'GOVERNMENT', icon: '🏛️' },
    outlierTheme: { name: 'CORRUPTION', icon: '💵' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: The Lamplight Gallery. Five exhibits—five cases. Lucia Martinez's badge. Mrs. Martinez standing there.
Ray's portrait: ten feet tall, eyes empty. Margot offered him Deputy Director. Join her empire.
Helen in the corner. Making her choice. City Hall on fire. The city burns.`,
    briefing: {
        summary:
          'Helen exposed the network. Find the financial terms that greased the wheels of the city\'s corruption.',
        objectives: [
          'Follow the bribes.',
          'Identify payment methods.',
          'Expose the graft.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '009B-city-hall',
                imageKey: 'default',
                title: 'CITY HALL',
                subtitle: 'FBI RAID',
                detail: 'Swarming with agents. Warrants executed. Records seized. The Price firm at the center of the web.'
              },
              {
                id: '009B-sarah-podium',
                imageKey: 'voice',
                title: 'HELEN NOVAK',
                subtitle: 'THE PRESSER',
                detail: 'She stood at the podium. "Systematic corruption spanning two decades." She stole Margot\'s narrative and made it justice.'
              },
              {
                id: '009B-helen-note',
                imageKey: 'lex',
                title: 'HELEN PRICE',
                subtitle: 'THE END',
                detail: 'Suicide note released by her lawyer. Fifteen pages of confession. She couldn\'t live with what her family built.'
              }
            ]
          },    board: {
      mainWords: [
        'PRESS',
        'WARRANT',
        'ARREST',
        'NETWORK',
        'LAW FIRM',
        'SHELL',
        'LEDGER',
        'FBI',
        'BURNING',
        'EVIDENCE',
        'PARTNER',
        'LEGITIMACY'
      ],
      outlierWords: ['BRIBE', 'KICKBACK', 'PAYOFF', 'BLACKMAIL']
    },
    clueSummaries: {
      main:
        'You found the CORRUPTION. Now read the journal to see how Ray uses it.',
      outliers: {
        BRIBE: 'Highlights the financial grease that kept the system running.',
        KICKBACK: 'Shows the favors traded through Price & Associates.',
        PAYOFF: 'Connects the corruption to quietly silenced cases.',
        BLACKMAIL: 'Reminds players how Margot once leveraged the same secrets.'
      }
    }
        
  },

  {
    id: 27,
    caseNumber: '009C',

    day: 9,
    title: 'The Package',
    mainTheme: { name: 'TRAUMA', icon: '🩸' },
    outlierTheme: { name: 'REVELATION', icon: '✨' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Helen struck. FBI raids, twenty-three arrests. Helen Price dead—suicide. Walter Gorman testified finally.
Helen stole Margot's narrative. Made it legitimate prosecution. Became the hero of her own story.
Margot called—furious, vulnerable. Helen proved you don't need to become a monster to fight monsters.`,
    briefing: {
        summary:
          'The package contains a recording. Find the sequence of sounds that proves Nadine was alive when you closed the case.',
        objectives: [
          'Listen to the timeline.',
          'Sequence the scream and the click.',
          'Reconstruct the betrayal.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '009C-blood-recorder',
                imageKey: 'default',
                title: 'THE RECORDER',
                subtitle: 'BLOODSTAINED',
                detail: 'Old. Scratched. Red ribbon. "Listen to what you couldn\'t find seven years ago."'
              },
              {
                id: '009C-ec-scrawl',
                imageKey: 'silence',
                title: 'NADINE STROUD',
                subtitle: 'THE TAPE',
                detail: 'Forty-seven days in. She begged for help. Then Grange played my voice closing her case. Then she screamed.'
              },
              {
                id: '009C-midnight-rain',
                imageKey: 'voice',
                title: 'HELEN NOVAK',
                subtitle: 'THE WITNESS',
                detail: 'We sat in the dark. Listened to Nadine scream. "She\'s not trying to destroy you," Helen said. "She\'s trying to save you."'
              }
            ]
          },    board: {
      mainWords: [
        'PACKAGE',
        'RECORDER',
        'SCREAM',
        'VOICE',
        'CAPTIVITY',
        'TORTURE',
        'PHONECALL',
        'APOLOGY',
        'PROMISE',
        'RESPONSIBILITY',
        'PRISON',
        'REBUILD'
      ],
      outlierWords: ['CAPTURE', 'SCREAM', 'PHONECALL', 'SILENCE']
    },
    clueSummaries: {
      main:
        'You found the REVELATION. Now read the journal to see how Ray uses it.',
      outliers: { CAPTURE: 'The abduction event.', SCREAM: 'The sound on the tape.', PHONECALL: 'Ray\'s voice closing the case.', SILENCE: 'The end of the recording.' }
    }
        
    },
    {
      id: 28,
      caseNumber: '010A',

      day: 10,
      title: 'The Impossible Choice',
    mainTheme: { name: 'IDENTITY', icon: '🪞' },
    outlierTheme: { name: 'UNKNOWN', icon: '❓' },
    attempts: 4,
    dailyIntro:
        `PREVIOUSLY: Margot's gallery. Mrs. Martinez at her daughter's photo. Margot offered Deputy Director.
Helen struck—FBI raids, Helen dead. The recording: Nadine screaming, Ray's voice closing her case.
Understanding doesn't resurrect the dead. Helen stole Margot's endgame clean.`,
    briefing: {
        summary:
          'The law says one thing, your conscience another. Find the words that define the gap between them.',
        objectives: [
          'Define the moral conflict.',
          'Identify terms of duty vs humanity.',
          'Measure the cost of the law.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '010A-agent-martinez',
                imageKey: 'buyer',
                title: 'AGENT MARTINEZ',
                subtitle: 'THE CALL',
                detail: '"We\'re moving on Margot Perrin at dawn." The FBI was ready. The evidence was piled high.'
              },
              {
                id: '010A-wade-evidence',
                imageKey: 'default',
                title: 'TOM\'S MURDER',
                subtitle: 'THE LEVERAGE',
                detail: 'I had the DNA. The rope fibers. The proof Margot killed Tom. I could end it right now.'
              },
              {
                id: '010A-appeal-dockets',
                imageKey: 'default',
                title: 'FIVE DOCKETS',
                subtitle: 'THE INNOCENTS',
                detail: 'Beatrice. James. Lisa. Walter. Teresa. Their freedom depended on Margot\'s files remaining clean for 24 hours.'
              }
            ]
          },    board: {
      mainWords: [
        'PHONECALL',
        'WARRANT',
        'DEADLINE',
        'APPEAL',
        'DOSSIER',
        'CONFESSION',
        'ROPE',
        'DNA',
        'EVIDENCE',
        'MERCY',
        'JUSTICE',
        'MIDNIGHT'
      ],
      outlierWords: ['UNKNOWN', 'AMBIGUITY', 'GREY', 'PARADOX']
    },
    clueSummaries: {
      main:
        'You found the UNKNOWN. Now read the journal to see how Ray uses it.',
      outliers: {
        UNKNOWN: 'Highlights how neither option guarantees a righteous outcome.',
        AMBIGUITY: 'Keeps the moral fog front and centre for players.',
        GREY: 'Reminds that legal black-and-white fails here.',
        PARADOX: 'Names the conflicting truths Ray must hold at once.'
      }
    }
        
  },

  {
    id: 29,
    caseNumber: '010B',

    day: 10,
    title: 'The Decision',
    mainTheme: { name: 'MERCY', icon: '🕊️' },
    outlierTheme: { name: 'CHOICE', icon: '⚖️' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Martinez called. FBI moving on Margot at dawn. Beatrice's appeal tomorrow afternoon.
Ray had the choice: arrest Margot now, five innocents stay convicted. Or wait twenty-four hours.
Justice or mercy. Punishment or salvation. No good answer. Four hours to decide.`,
    briefing: {
        summary:
          'Ray is torn between two duties. Isolate the four reasons to choose Mercy over Law.',
        objectives: [
          'Weigh the moral options.',
          'Identify concepts of forgiveness.',
          'Choose the path of mercy.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '010B-recorded-confession',
                imageKey: 'default',
                title: 'THE CHOICE',
                subtitle: 'OBSTRUCTION',
                detail: '"I\'m asking you to wait twenty-four hours." I told Martinez. I chose the five innocents over the one guilty.'
              },
              {
                id: '010B-twentyfour-deal',
                imageKey: 'silence',
                title: 'THE CALL',
                subtitle: 'TO MARGOT',
                detail: '"Give me twenty-four hours of Nadine, not Margot." I warned her. Trusted her not to run.'
              },
              {
                id: '010B-five-case-files',
                imageKey: 'default',
                title: 'FIVE LIVES',
                subtitle: 'THE WAGER',
                detail: 'I bet my career, my freedom, and my soul on the hope that mercy was worth the risk.'
              }
            ]
          },    board: {
      mainWords: [
        'MERCY',
        'JUSTICE',
        'DELAY',
        'PROMISE',
        'TWENTYFOUR',
        'CONFIDENCE',
        'TRUST',
        'WARNING',
        'OUTCOME',
        'ARITHMETIC',
        'FREEDOM',
        'OBSTRUCTION'
      ],
      outlierWords: ['INNOCENT', 'SAVE', 'PROMISE', 'TRUST']
    },
    clueSummaries: {
      main:
        'You found the CHOICE. Now read the journal to see how Ray uses it.',
      outliers: { INNOCENT: 'The five lives at stake.', SAVE: 'The goal of the delay.', PROMISE: 'The vow to free them.', TRUST: 'The gamble on Margot.' }
    }
        
  },

  {
    id: 30,
    caseNumber: '010C',

    day: 10,
    title: 'The Consequences',
    mainTheme: { name: 'CONSEQUENCE', icon: '📜' },
    outlierTheme: { name: 'SACRIFICE', icon: '🩸' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Ten PM. Ray chose mercy. Called Martinez: wait twenty-four hours. Let appeals process first.
Called Margot: warned her FBI was coming. Twenty-four hours of Nadine, not Margot. Don't make me regret this.
Margot kept her promise. Didn't run. Ray chose five innocents over doing his job.`,
    briefing: {
        summary:
          'Every action has a reaction. Find the words that describe the price you must pay for doing the right thing.',
        objectives: [
          'Calculate the personal cost.',
          'Identify terms of sacrifice.',
          'Accept the burden.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '010C-exoneration-orders',
                imageKey: 'sparkle',
                title: 'BEATRICE FREED',
                subtitle: '2 PM APPEAL',
                detail: 'It worked. The evidence held. Beatrice walked out. James walked out. Lisa walked out.'
              },
              {
                id: '010C-fbi-testimony',
                imageKey: 'buyer',
                title: 'AGENT MARTINEZ',
                subtitle: 'THE CALL',
                detail: '"She didn\'t run." Martinez sounded shocked. Margot stayed put. My gamble paid off.'
              },
              {
                id: '010C-emily-promise',
                imageKey: 'silence',
                title: 'NADINE STROUD',
                subtitle: 'PROMISE KEPT',
                detail: '"I\'m ready for arrest. Thank you for the impossible choice." She kept her word. She was Nadine at the end.'
              }
            ]
          },    board: {
      mainWords: [
        'EXONERATION',
        'VACATED',
        'FREEDOM',
        'APOLOGY',
        'REUNION',
        'POSTHUMOUS',
        'OBSTRUCTION',
        'TESTIMONY',
        'ARRAIGNMENT',
        'DEFENSE',
        'PROMISE',
        'ACCOUNTABILITY'
      ],
      outlierWords: ['SACRIFICE', 'PENANCE', 'RECKONING', 'REDEMPTION']
    },
    clueSummaries: {
      main:
        'You found the SACRIFICE. Now read the journal to see how Ray uses it.',
      outliers: {
        SACRIFICE: 'Marks Ray giving up his freedom to free others.',
        PENANCE: 'Signals the personal cost he accepts.',
        RECKONING: 'Shows the justice system turning back on him.',
        REDEMPTION: 'Hints that consequence might finally heal what certainty broke.'
      }
    }
        
    },
    {
      id: 31,
      caseNumber: '011A',

      day: 11,
      title: 'FBI Headquarters',
    mainTheme: { name: 'RESOLUTION', icon: '🪧' },
    outlierTheme: { name: 'MYSTERY', icon: '🕵️' },
    attempts: 4,
    dailyIntro:
      `PREVIOUSLY: The impossible choice. Ray told Martinez: wait twenty-four hours. Five innocents or one guilty.
By 5 PM: all five freed. Ray gave FBI everything, accepted obstruction charges. Margot kept her promise.
Some choices are between legal and right. Sometimes those are mutually exclusive.`,
    briefing: {
        summary:
          'The case is closing, but the story isn\'t over. Find the words that admit what remains unfinished.',
        objectives: [
          'Identify unresolved threads.',
          'Acknowledge the unknown.',
          'Face the mystery.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '011A-fbi-interview',
                imageKey: 'buyer',
                title: 'FBI ROOM',
                subtitle: 'THE CONFESSION',
                detail: 'I gave them everything. The gun. The badge. The truth. "I prioritized outcome over procedure."'
              },
              {
                id: '011A-wade-evidence',
                imageKey: 'default',
                title: 'WADE FILE',
                subtitle: 'EVIDENCE LOG',
                detail: 'DNA. Rope fibers. Margot\'s confession tape. The case against her was airtight. I handed it over.'
              },
              {
                id: '011A-ec-exchange',
                imageKey: 'silence',
                title: 'NADINE TEXT',
                subtitle: 'ONE LAST REQUEST',
                detail: '"Come say goodbye." She wanted one last meeting. Before prison. Before the end.'
              }
            ]
          },    board: {
      mainWords: [
        'TESTIMONY',
        'TRANSCRIPT',
        'RECORDER',
        'WARRANT',
        'EVIDENCE',
        'DNA',
        'ROPE',
        'COUNTS',
        'MARTINEZ',
        'CONFESSION',
        'OBSTRUCTION',
        'CHOICE'
      ],
      outlierWords: ['MYSTERY', 'UNKNOWN', 'UNWRITTEN', 'UNFINISHED']
    },
    clueSummaries: {
      main:
        'You found the MYSTERY. Now read the journal to see how Ray uses it.',
      outliers: {
        MYSTERY: 'Reminds players Margot still holds secrets even as charges fall.',
        UNKNOWN: 'Signals the uncertain verdict awaiting Ray.',
        UNWRITTEN: 'Points to the story Day Twelve will finish.',
        UNFINISHED: 'Shows justice is still in progress despite resolutions.'
      }
    }
        
  },

  {
    id: 32,
    caseNumber: '011B',

    day: 11,
    title: 'Waiting',
    mainTheme: { name: 'TRUST', icon: '🤝' },
    outlierTheme: { name: 'REDEMPTION', icon: '🕯️' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Ray at FBI headquarters. Gave them everything. Tom's murder evidence. Margot's operation. The twenty-four hour delay.
Martinez charged him with obstruction. But all five innocents freed by 5 PM. Beatrice, James, Lisa, Walter, Teresa.
Ray chose five innocents over one guilty. Even if it destroyed him. Especially if it destroyed him.`,
    briefing: {
        summary:
          'The night is long. Find the words that offer a path to forgiveness in the dark.',
        objectives: [
          'Search for redemption.',
          'Identify terms of grace.',
          'Find the light.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '011B-margaret-call',
                imageKey: 'sparkle',
                title: 'MARGARET CALL',
                subtitle: 'PRIDE AND FEAR',
                detail: '"You chose them over yourself." She understood. For the first time in years, she was proud.'
              },
              {
                id: '011B-integrity-plan',
                imageKey: 'voice',
                title: 'HELEN TEXT',
                subtitle: 'LEGAL DEFENSE',
                detail: 'Rebecca Moss will represent me. Necessity defense. "What you did was heroic." Helen never gave up on me.'
              },
              {
                id: '011B-emily-rain',
                imageKey: 'silence',
                title: 'NADINE STROUD',
                subtitle: 'THE RAIN',
                detail: '2 AM. Jeans and sweatshirt. No mask. "I needed you to see something." She was finally just herself.'
              }
            ]
          },    board: {
      mainWords: [
        'MIDNIGHT',
        'RAIN',
        'PROMISE',
        'TRUST',
        'COFFEE',
        'LAWYER',
        'DEFENSE',
        'TEXT',
        'VISIT',
        'DOORBELL',
        'NADINE',
        'GOODBYE'
      ],
      outlierWords: ['REDEMPTION', 'GRACE', 'HUMANITY', 'FORGIVENESS']
    },
    clueSummaries: {
      main:
        'You found the REDEMPTION. Now read the journal to see how Ray uses it.',
      outliers: {
        REDEMPTION: 'Marks how the night lets both Ray and Nadine reach for better selves.',
        GRACE: 'Signals the compassion extended by Margaret and Helen.',
        HUMANITY: 'Shows Margot shedding the mask long enough to be Nadine.',
        FORGIVENESS: 'Hints that healing may follow consequence.'
      }
    }
        
  },

  {
    id: 33,
    caseNumber: '011C',

    day: 11,
    title: 'Dawn',
    mainTheme: { name: 'ACCOUNTABILITY', icon: '⚖️' },
    outlierTheme: { name: 'SACRIFICE', icon: '🩸' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: That night Ray waited. Margaret called—proud and terrified. Helen texted about Rebecca Moss.
At 2 AM Margot appeared—not the penthouse predator. Hair down, jeans, Nadine for the first time.
She needed him to see Nadine once last time. At dawn FBI arrested her. She went peacefully.`,
    briefing: {
        summary:
          'The sun rises on a new world. Find the words that demand a reckoning for the old one.',
        objectives: [
          'Assess the debt.',
          'Identify terms of accountability.',
          'Demand payment.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '011C-necessity-notes',
                imageKey: 'default',
                title: 'LEGAL STRATEGY',
                subtitle: 'NECESSITY DEFENSE',
                detail: 'Rebecca Moss: "You chose the lesser harm." Beatrice, James, and Lisa prepared to testify for me.'
              },
              {
                id: '011C-sarah-support',
                imageKey: 'voice',
                title: 'HELEN NOVAK',
                subtitle: 'THE RIDE',
                detail: 'She drove me to the courthouse. 8:30 AM. "When you get out, you work with us." A future, waiting.'
              },
              {
                id: '011C-emily-dawn-message',
                imageKey: 'silence',
                title: 'NADINE TEXT',
                subtitle: 'THE FAREWELL',
                detail: '"See you in twelve years." She was ready. Arrested at dawn. Peaceful. Human.'
              }
            ]
          },    board: {
      mainWords: [
        'ARRAIGNMENT',
        'DEFENSE',
        'NECESSITY',
        'TESTIMONY',
        'WITNESS',
        'PLEA',
        'PROMISE',
        'ARREST',
        'COURTHOUSE',
        'SENTENCE',
        'ACCOUNTABILITY',
        'COURAGE'
      ],
      outlierWords: ['SACRIFICE', 'PENANCE', 'RECKONING', 'FUTURE']
    },
    clueSummaries: {
      main:
        'You found the SACRIFICE. Now read the journal to see how Ray uses it.',
      outliers: {
        SACRIFICE: 'Marks Ray and Nadine accepting the cost of their choices.',
        PENANCE: 'Signals the years they expect to serve.',
        RECKONING: 'Shows the justice system finally turning on its architects.',
        FUTURE: 'Hints that change is still possible after consequences.'
      }
    }
        
    },
    {
      id: 34,
      caseNumber: '012A',

      day: 12,
      title: 'Day Twelve',
    mainTheme: { name: 'RESOLUTION', icon: '🪧' },
    outlierTheme: { name: 'UNANSWERED', icon: '❓' },
    attempts: 4,
    dailyIntro:
      `PREVIOUSLY: Ray confessed obstruction at FBI. Helen offered defense. At 2 AM, Margot appeared—Nadine now, not the predator.
They stood inches apart. Two damaged people in wreckage. Nadine left to face arrest. Kept her promise.
Some endings are just acknowledgments that being seen matters.`,
    briefing: {
        summary:
          'The warehouse is full of ghosts. Find the four objects that will determine if Margot lives or dies.',
        objectives: [
          'Survey the scene.',
          'Locate the weapon.',
          'Determine the ending.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '012A-warehouse-floor',
                imageKey: 'default',
                title: 'THE WAREHOUSE',
                subtitle: 'FINAL SCENE',
                detail: 'Rain on the roof. Concrete floor. The place where Tom died. Where Margot was born. Where Nadine returned.'
              },
              {
                id: '012A-unloaded-revolver',
                imageKey: 'default',
                title: 'THE GUN',
                subtitle: 'EMPTY CHAMBER',
                detail: 'I gave her the choice. But I removed the bullets. Protecting her from becoming a killer one last time.'
              },
              {
                id: '012A-burned-contract',
                imageKey: 'silence',
                title: 'NADINE STROUD',
                subtitle: 'THE TEARS',
                detail: 'She pulled the trigger. Click. Then she cried. Laughed. And finally let Margot go.'
              }
            ]
          },    board: {
      mainWords: [
        'WAREHOUSE',
        'TRIGGER',
        'REVENGE',
        'HEALING',
        'RAIN',
        'GUN',
        'CONFESSION',
        'TRUST',
        'EMPIRE',
        'MONSTER',
        'NADINE',
        'MOVE'
      ],
      outlierWords: ['GUN', 'BULLET', 'TRIGGER', 'EMPTY']
    },
    clueSummaries: {
      main:
        'You found the UNANSWERED. Now read the journal to see how Ray uses it.',
      outliers: { GUN: 'The weapon of choice.', BULLET: 'What was missing.', TRIGGER: 'The final decision.', EMPTY: 'The truth revealed.' }
    }
        
  },

  {
    id: 35,
    caseNumber: '012B',

    day: 12,
    title: 'Aftermath',
    mainTheme: { name: 'LEGACY', icon: '🏛️' },
    outlierTheme: { name: 'FREEDOM', icon: '🕊️' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: The warehouse. Ray placed a gun between them. Gave Margot the choice—monster or person.
She picked it up. Aimed. Pulled the trigger. Empty. He'd stacked the deck to protect her.
Margot laughed and cried. Ray called Helen. Ready to confess, turn himself in, face consequences.`,
    briefing: {
        summary:
          'The end of the road. Find the words that describe life after the case.',
        objectives: [
          'Look beyond the immediate crisis.',
          'Identify terms of legacy.',
          'Decide what comes next.'
        ]
      },
    
          evidenceBoard: {
            polaroids: [
              {
                id: '012B-lucia-countdown',
                imageKey: 'sparkle',
                title: 'LUCIA CARD',
                subtitle: 'YEAR SEVEN',
                detail: 'Mrs. Martinez sent it. 5,113 days. A reminder that understanding doesn\'t resurrect the dead.'
              },
              {
                id: '012B-dismissed-ledger',
                imageKey: 'lex',
                title: 'LISA KOVACH',
                subtitle: 'THE PAPER',
                detail: '"The Coyle Effect." She published a paper on my corruption. It\'s brilliant. And accurate.'
              },
              {
                id: '012B-prison-letters',
                imageKey: 'voice',
                title: 'HELEN LETTER',
                subtitle: 'YEAR THREE',
                detail: '"You taught me how to be a bad detective. I\'m using that to be a good one." She fixed everything I broke.'
              }
            ]
          },    board: {
      mainWords: [
        'PRISON',
        'LETTER',
        'FOUNDATION',
        'PROGRAM',
        'LAW',
        'SUICIDE',
        'VISIT',
        'CARD',
        'ARTICLE',
        'STATISTIC',
        'LEGACY',
        'REFORM'
      ],
      outlierWords: ['FREEDOM', 'SPITE', 'GRIEF', 'ABSENCE']
    },
    clueSummaries: {
      main:
        'You found the FREEDOM. Now read the journal to see how Ray uses it.',
      outliers: {
        FREEDOM: 'Marks the lives reclaimed even as the pain lingers.',
        SPITE: 'Captures James Sullivan channeling anger into change.',
        GRIEF: 'Keeps Lucia and Teresa’s losses front and centre.',
        ABSENCE: 'Echoes the silence from people who never wrote back.'
      }
    }
        
  },

  {
    id: 36,
    caseNumber: '012C',

    day: 12,
    title: 'Release',
    mainTheme: { name: 'SECOND CHANCE', icon: '♻️' },
    outlierTheme: { name: 'UNCERTAINTY', icon: '❔' },
    attempts: 4,
    dailyIntro: `PREVIOUSLY: Seven years inside. Forty-eight to fifty-five. Beatrice remarried, never forgave. Walter Gorman in Paris.
Mrs. Martinez sent cards—days Lucia would still be alive. Lisa wrote papers. James started Second Look.
Helen freed forty-three innocents. Margot vanished—warehouse burned, crossed to Canada. Gone or rebuilt.`,
    briefing: {
        summary:
          'The future is unwritten. Find the words that express doubt and possibility.',
        objectives: [
          'Contemplate the unknown.',
          'Identify terms of chance.',
          'Step into the future.'
        ]
      },
    
    evidenceBoard: {
      polaroids: [
        {
          id: '012C-integrity-vote',
          imageKey: 'harborPrecinct',
          title: 'Integrity Commission Vote',
          subtitle: 'Four to three in Ray\'s favor',
          detail: ''
        },
        {
          id: '012C-fallen-king',
          imageKey: 'blackEnvelope',
          title: 'Fallen White King',
          subtitle: 'Chess piece waiting on Ray\'s desk',
          detail: ''
        },
        {
          id: '012C-coffee-napkin',
          imageKey: 'blackEnvelope',
          title: 'Coffee Shop Napkin',
          subtitle: 'Emma Novak? scribbled invitation',
          detail: ''
        }
      ]
    },
    board: {
      mainWords: [
        'RELEASE',
        'PROBATION',
        'DESK',
        'OVERSIGHT',
        'INTEGRITY',
        'VOTE',
        'NAPKIN',
        'KING',
        'CASELOAD',
        'FOLDER',
        'PROJECT',
        'MOVE'
      ],
      outlierWords: ['UNCERTAINTY', 'SECONDCHANCE', 'TRUCE', 'ECHO']
    },
    clueSummaries: {
      main:
        'You found the UNCERTAINTY. Now read the journal to see how Ray uses it.',
      outliers: {
        UNCERTAINTY: 'Says tomorrow is unwritten even after redemption efforts.',
        SECONDCHANCE: 'Marks the fragile opportunity Helen and the others grant him.',
        TRUCE: 'Hints at the uneasy alliances inside the project.',
        ECHO: 'Leaves room for Emma’s quiet presence in the world.'
      }
    }
        
  }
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
          summary: set.theme.summary || null
        }
      : null;
    return {
      key: set.optionKey || set.key || String.fromCharCode(65 + index),
      optionKey: set.optionKey || set.key || String.fromCharCode(65 + index),
      label: set.label || null,
      words: normalizedWords,
      theme,
      descriptions: set.descriptions || {}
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
          branchingOutlierSets: branchingSetsForBoard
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
      outliers: filteredOutliers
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
        summary: set.theme.summary
      };
    })
    .filter(Boolean);
  return {
    ...caseData,
    attempts: meta.attempts ?? caseData.attempts,
    board: updatedBoard,
    clueSummaries: clueSummaries || caseData.clueSummaries,
    branchingOutlierThemes: branchingThemeMeta.length ? branchingThemeMeta : caseData.branchingOutlierThemes || null
  };
};

export const SEASON_ONE_CASES = RAW_SEASON_ONE_CASES.map(mergeBranchingMeta);

export const SEASON_ONE_CASE_COUNT = SEASON_ONE_CASES.length;
