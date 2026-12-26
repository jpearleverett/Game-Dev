import { log } from '../../utils/llmTrace';
import { formatCaseNumber } from '../../data/storyContent';
import {
  ABSOLUTE_FACTS,
  CONSISTENCY_RULES,
  GENERATION_CONFIG,
  STORY_STRUCTURE,
  TIMELINE,
} from '../../data/storyBible';
import { CHARACTER_REFERENCE } from '../../data/characterReference';
import {
  buildVoiceDNASection,
  CURATED_STYLE_EXEMPLARS,
} from './prompts';
import { TOTAL_CHAPTERS } from './constants';
import { formatSubchapterLabel } from './helpers';
import {
  latentRelations,
  motifFragments,
  foil,
  foilPresence,
  confirmedNodes,
} from '../../data/underMap';

// ============================================================================
// GEMINI 4 HELIUM UNIFIED PROMPT BUILDER
// ----------------------------------------------------------------------------
// Prefix-stable ordering for Helium's automatic durable implicit prefix cache
// (>= 4,096 tokens, 95% read discount — zero explicit cache API calls):
//   [STABLE ACROSS CHAPTER N]
//     1. <world_canon>       (Ray Coyle, Margot Perrin, Marden, rules, timeline)
//     2. <style_exemplars>   (4 curated Marden voice exemplars)
//     3. <story_so_far>      (Verbatim chapters 1..N-1 + PLAYER CHOICE HISTORY)
//     4. <chapter_plan>      (Chapter N beat type, arc, personality, voice DNA)
//   [DYNAMIC PER SUBCHAPTER]
//     5. <current_chapter>   (Subchapters already played in Chapter N)
//     6. <scene_state>       (Exact last paragraphs & sentence, time, location)
//     7. <character_knowledge>
//     8. <active_threads>    (Critical & overdue promises/appointments/threats)
//     9. <under_map_state>   (Held fragments, truths, unresolved beliefs, quake)
//    10. <the_other_reader>  (Rival creed, presence 0..3, name pin)
//    11. <continuity_anchors> (High-attention end-of-prompt hard canon)
//    12. <task>              (Subchapter / Finale / Layer-1 / visualBeat ask)
// ============================================================================

const safe = (v) => (v == null ? '' : String(v).trim());

/**
 * 1. Stable world & character canon block (~450 tokens, zero repetition).
 */
function _buildWorldCanonSection() {
  const { protagonist, antagonist, setting } = ABSOLUTE_FACTS;
  const loc = setting.keyLocations || {};
  const ch1a = STORY_STRUCTURE.chapter1AContext || {};

  const lines = [
    '<world_canon>',
    `SETTING: ${setting.city}: ${setting.atmosphere}.`,
    `CORE MYSTERY: ${setting.coreMystery}.`,
    'KEY LOCATIONS:',
    `- Ray's Office: ${loc.rayOffice}`,
    `- Tully's Bar: ${loc.tullysBar}`,
    `- Marden Civic Archive: ${loc.civicArchive}`,
    `- Fulton Exchange: ${loc.fultonExchange}`,
    `- Underbridge Market: ${loc.underbridgeMarket}`,
    `- Perrin's Penthouse: ${loc.perrinPenthouse}`,
    `- Threshold Sites: ${loc.thresholdSites}`,
    '',
    `PROTAGONIST: ${protagonist.fullName} (${protagonist.age}), ${protagonist.formerTitle}.`,
    `- Current state: ${protagonist.currentStatus}`,
    `- Burnout wound (2 years ago): ${protagonist.burnout}`,
    `- Habits: ${protagonist.vices.join(', ')}. ${CHARACTER_REFERENCE.protagonist.physicalDescription.distinctiveFeatures}.`,
    `- Story anchor date: ${TIMELINE.storyStart.anchorDate}.`,
    '',
    `ANTAGONIST / GUIDE: ${antagonist.trueName} (${antagonist.currentAge}), ${antagonist.occupation}.`,
    `- Origin: ${antagonist.origin}`,
    `- Communication: ${antagonist.communication.method}; ${antagonist.communication.ink}.`,
    `- Philosophy: ${antagonist.philosophy}`,
    '',
    `CHAPTER 1A CANONICAL OPENING (${ch1a.title}):`,
    ...((ch1a.events || []).map((e) => `- ${e}`)),
    '',
    'CONSISTENCY RULES:',
    ...CONSISTENCY_RULES.map((r) => `- ${r}`),
    '</world_canon>',
  ];

  return lines.join('\n');
}

/**
 * 3 & 5. Full verbatim story text for a chapter window, plus consolidated
 * PLAYER CHOICE HISTORY emitted once (on the history prefix, never duplicated
 * in the current-chapter delta).
 */
function _buildStorySummarySection(context, options = {}) {
  const { minChapter = null, maxChapter = null } = options || {};
  const chapters = Array.isArray(context?.previousChapters) ? context.previousChapters : [];
  const choices = Array.isArray(context?.playerChoices) ? context.playerChoices : [];

  const filtered = chapters
    .filter((ch) => {
      if (!ch || !ch.narrative) return false;
      if (minChapter != null && ch.chapter < minChapter) return false;
      if (maxChapter != null && ch.chapter > maxChapter) return false;
      return true;
    })
    .sort((a, b) => (a.chapter !== b.chapter ? a.chapter - b.chapter : a.subchapter - b.subchapter));

  const includeChoiceHistory = minChapter == null;
  const filteredChoices = includeChoiceHistory
    ? choices.filter((c) => c && (maxChapter == null || c.chapter <= maxChapter))
    : [];

  if (filtered.length === 0 && filteredChoices.length === 0) {
    return '';
  }

  const lines = [];
  if (filtered.length > 0) {
    // Any minChapter-scoped slice represents the current chapter delta (including Ch 1B/1C where minChapter === 1).
    const tag = minChapter != null ? 'current_chapter' : 'story_so_far';
    lines.push(`<${tag}>`);
    filtered.forEach((ch) => {
      const subLabel = formatSubchapterLabel(ch.subchapter);
      const pathNote = ch.branchingPath ? ` [path ${ch.branchingPath}]` : '';
      lines.push(`### Chapter ${ch.chapter}${subLabel}: ${ch.title || `Chapter ${ch.chapter}.${ch.subchapter}`}${pathNote}`);
      lines.push(ch.narrative.trim());
      lines.push('');
    });
    lines.push(`</${tag}>`);
  }

  if (filteredChoices.length > 0) {
    lines.push('<player_choices>');
    lines.push('PLAYER CHOICE HISTORY (canonical decisions sealed so far):');
    filteredChoices.forEach((c) => {
      const title = c.optionTitle ? `"${c.optionTitle}"` : `Option ${c.optionKey}`;
      const focus = c.optionFocus ? `: ${c.optionFocus}` : '';
      lines.push(`- Chapter ${c.chapter} [${c.optionKey}]: ${title}${focus}`);
    });
    lines.push('</player_choices>');
  }

  return lines.join('\n');
}

/**
 * 4. Chapter-level beat type, pacing, arc direction, personality, and Voice DNA.
 */
function _buildChapterPlanSection(context, chapter) {
  const beat = STORY_STRUCTURE.chapterBeatTypes?.[chapter] || {
    type: 'INVESTIGATION',
    description: 'Ray follows the anomalies deeper into Marden.',
    requirements: [],
  };
  const arcChapter = this.storyArc?.chapterArcs?.find((a) => a.chapter === chapter);
  const personality = context?.pathPersonality;
  const voiceDna = buildVoiceDNASection(
    ['Ray Coyle', 'Margot Perrin'],
    context,
    chapter,
  );

  const lines = [
    '<chapter_plan>',
    `CHAPTER ${chapter} OF ${TOTAL_CHAPTERS} (Day ${chapter} of ${TOTAL_CHAPTERS})`,
    `BEAT TYPE: ${beat.type}: ${beat.description}`,
  ];

  if (Array.isArray(beat.requirements) && beat.requirements.length > 0) {
    lines.push('CHAPTER REQUIREMENTS:');
    beat.requirements.forEach((r) => lines.push(`- ${r}`));
  }

  if (arcChapter) {
    lines.push(`ARC FOCUS: ${arcChapter.primaryFocus} (Tension ${arcChapter.tensionLevel}/10)`);
    if (arcChapter.personalStakes) lines.push(`PERSONAL STAKES: ${arcChapter.personalStakes}`);
    if (arcChapter.emotionalAnchor) lines.push(`EMOTIONAL ANCHOR: ${arcChapter.emotionalAnchor}`);
  }

  if (personality) {
    lines.push(`RAY'S CURRENT APPROACH (${personality.riskTolerance || 'moderate'} risk): ${personality.narrativeStyle}. Dialogue tone: ${personality.dialogueTone}.`);
  }

  const ongoingEffects = Array.isArray(context?.decisionConsequences?.ongoing)
    ? context.decisionConsequences.ongoing.filter(Boolean).slice(-12)
    : [];
  if (ongoingEffects.length > 0) {
    lines.push('ONGOING EFFECTS FROM CHOICES:');
    ongoingEffects.forEach((effect) => lines.push(`- ${effect}`));
  }

  if (chapter === TOTAL_CHAPTERS) {
    lines.push('FINALE MANDATE: This is the FINAL chapter of Dead Letters. Resolve all remaining threads, stage the decisive reckoning with Margot Perrin, and leave NO cliffhanger for a nonexistent Chapter 13.');
  }

  lines.push('</chapter_plan>');
  if (voiceDna) lines.push(voiceDna);
  return lines.join('\n');
}

/**
 * 8. Active threads block (critical & overdue threads).
 */
function _buildActiveThreadsSection(context, chapter) {
  const raw = Array.isArray(context?.narrativeThreads) ? context.narrativeThreads : [];
  const active = raw.filter((t) => t && t.status === 'active');
  if (active.length === 0) return '';

  const critical = active.filter((t) =>
    t.urgency === 'critical'
    || t.type === 'appointment'
    || t.type === 'promise'
    || t.type === 'threat'
    || (t.dueChapter && chapter >= t.dueChapter),
  );
  const other = active.filter((t) => !critical.includes(t)).slice(-8);

  const lines = ['<active_threads>'];
  if (critical.length > 0) {
    lines.push('CRITICAL THREADS (address through visible action or dialogue in this scene; mark resolved/failed when settled):');
    critical.forEach((t) => {
      const overdue = (t.dueChapter && chapter > t.dueChapter) || (chapter - (t.chapter || 0) >= 2);
      const tag = overdue ? ' [OVERDUE: ADVANCE OR RESOLVE NOW]' : '';
      lines.push(`- [${t.type}] (Ch${t.chapter}.${t.subchapter || 1}) ${t.description}${tag}`);
    });
  }
  if (other.length > 0) {
    lines.push('OTHER ACTIVE THREADS:');
    other.forEach((t) => {
      lines.push(`- [${t.type}] (Ch${t.chapter}.${t.subchapter || 1}) ${t.description}`);
    });
  }
  lines.push('</active_threads>');
  return lines.join('\n');
}

/**
 * 9. Under-Map state block: player's held fragments, revealed truths,
 * ONLY unresolved sealed beliefs, dangling threads, and Chapter 7 Quake.
 *
 * `mode: 'decisions'` emits revealed truths & fragments for pathDecisions
 * without prose-authoring instructions (beliefResolution / dangling threads).
 */
function _buildPlayerTheorySection(underMap, currentChapter = null, options = {}) {
  if (!underMap || typeof underMap !== 'object') return '';
  const mode = options?.mode || 'scene';

  const fragments = Array.isArray(underMap.fragments) ? underMap.fragments : [];
  const nodes = confirmedNodes(underMap);
  const theories = Array.isArray(underMap.theories) ? underMap.theories : [];
  const unresolvedTheories = theories.filter((t) => t && t.correct == null);
  const latent = latentRelations(underMap);

  if (fragments.length === 0 && nodes.length === 0 && unresolvedTheories.length === 0 && latent.length === 0) {
    return '';
  }

  const lines = ['<under_map_state>'];
  lines.push('This is not a whodunit; the player is mapping the hidden Under-Map beneath Marden.');

  // Revealed truths: newest up to 8 + all arc-spanning truths (capped at 10 bullets total).
  if (nodes.length > 0) {
    const arcNodes = nodes.filter((n) => n.scope === 'arc');
    const recentNodes = nodes.filter((n) => n.scope !== 'arc').slice(0, Math.max(0, 10 - Math.min(arcNodes.length, 4)));
    const combined = [...recentNodes, ...arcNodes.slice(0, 4)].slice(0, 10);
    lines.push('');
    lines.push('TRUTHS THE PLAYER HAS ALREADY SURFACED:');
    combined.forEach((n) => {
      const spanTag = n.scope === 'arc' ? ' (spans chapters)' : '';
      lines.push(`  • ${n.revelation || n.label}${spanTag}`);
    });
    if (mode !== 'decisions') {
      lines.push('Echo: when THIS scene pays off one of the revealed truths above, emit it in `echoes` with `nodeRef` matching the truth.');
    }
  }

  // Held fragments for cross-chapter weaving.
  // underMap.fragments is stored newest-first (addFragments prepends incoming), so
  // take the newest 18 and reserve slots for older recurring motifs (seen > 1).
  if (fragments.length > 0) {
    const recurring = motifFragments(underMap);
    const MAX_PROMPT_FRAGMENTS = 18;
    const recentFragments = fragments.slice(0, MAX_PROMPT_FRAGMENTS);
    const recentKeys = new Set(recentFragments.map((f) => f?.id || f?.label));
    const olderMotifs = recurring.filter((f) => !recentKeys.has(f?.id || f?.label));
    const motifReserve = Math.min(olderMotifs.length, 6);
    const selectedFragments = motifReserve > 0
      ? [
          ...recentFragments.slice(0, MAX_PROMPT_FRAGMENTS - motifReserve),
          ...olderMotifs.slice(0, motifReserve),
        ]
      : recentFragments;

    lines.push('');
    lines.push('Fragments the player already holds (Weaving: reuse exact labels when a recurring motif returns):');
    selectedFragments.forEach((f) => {
      const kindTag = `[${String(f.kind || 'phenomenon').toUpperCase()}]`;
      const seenTag = (f.seen || 1) > 1 ? ` (seen x${f.seen})` : '';
      lines.push(`- ${kindTag} ${f.label}${seenTag}${f.detail ? `: ${f.detail}` : ''}`);
    });

    if (mode !== 'decisions' && Number(currentChapter) === 7 && recurring.length > 0) {
      const oldestMotif = recurring[recurring.length - 1];
      lines.push('');
      lines.push(`THE QUAKE (Chapter 7 Reversal): Recontextualize the player's oldest recurring motif ("${oldestMotif.label}") so it means something darker or opposite without contradicting any surfaced truth.`);
    }
  }

  if (mode === 'decisions') {
    lines.push('</under_map_state>');
    return lines.join('\n');
  }

  // Only prompt resolution for UNRESOLVED beliefs (never re-prompt already-resolved beliefs!).
  if (unresolvedTheories.length > 0) {
    const latestUnresolved = unresolvedTheories[0];
    const fragById = new Map(fragments.map((f) => [f.id, f.label]));
    const stakedLabels = (latestUnresolved.fragmentIds || []).map((id) => fragById.get(id)).filter(Boolean);

    lines.push('');
    lines.push(`The player sealed this theory (chapter ${latestUnresolved.chapter ?? '?'}): "${latestUnresolved.interpretation}"`);
    if (stakedLabels.length > 0) {
      lines.push(`Staked fragments: ${stakedLabels.join(', ')}`);
    }

    if (latestUnresolved.grounded === true) {
      lines.push('EVIDENCE GROUNDING: This reading is SUPPORTED by the truths the player surfaced. Favor confirming it (`beliefResolution.correct: true`) unless a twist earns subversion.');
    } else if (latestUnresolved.grounded === false) {
      lines.push('EVIDENCE GROUNDING: The player chose AGAINST the truths they surfaced. Favor subverting it (`beliefResolution.correct: false`) so careful mapping buys clarity.');
    }

    const age = Number.isFinite(currentChapter) && Number.isFinite(latestUnresolved.chapter)
      ? currentChapter - latestUnresolved.chapter
      : 0;
    if (age >= 2) {
      lines.push(`OVERDUE BELIEF: This reading has gone unanswered since chapter ${latestUnresolved.chapter}. You MUST answer it in THIS chapter via \`beliefResolution\` (\`resolvesChapter: ${latestUnresolved.chapter}\`).`);
    } else {
      lines.push(`Answer this reading via \`beliefResolution\` (\`resolvesChapter: ${latestUnresolved.chapter}\`) within a chapter or two when the scene earns it.`);
    }

    const olderBacklog = unresolvedTheories.slice(1);
    if (olderBacklog.length > 0) {
      lines.push('');
      lines.push('OLDER BELIEFS STILL NOT ANSWERED (close the oldest first via `beliefResolution`):');
      olderBacklog.reverse().forEach((t) => {
        lines.push(`- Chapter ${t.chapter} (resolvesChapter: ${t.chapter}): "${t.interpretation}" (still not answered).`);
      });
    }
  }

  // Dangling threads waiting to be paid off + reminder to plant a fresh dangling thread.
  if (latent.length > 0) {
    const heldSet = new Set(fragments.map((f) => String(f?.label || '').trim().toLowerCase()));
    lines.push('');
    lines.push('Threads left hanging (pay one off by introducing the missing fragment using its EXACT label):');
    latent.slice(0, 5).forEach((r) => {
      const aLabel = String(r.aLabel || r.heldLabel || '').trim();
      const bLabel = String(r.bLabel || r.missingLabel || '').trim();
      const aHeld = heldSet.has(aLabel.toLowerCase());
      const bHeld = heldSet.has(bLabel.toLowerCase());
      if (aHeld && !bHeld) {
        lines.push(`- Held: "${aLabel}" -> missing: "${bLabel}"`);
      } else if (bHeld && !aHeld) {
        lines.push(`- Held: "${bLabel}" -> missing: "${aLabel}"`);
      } else {
        lines.push(`- Uncollected pair: missing: "${aLabel}" <-> missing: "${bLabel}"`);
      }
    });
  }

  lines.push('');
  lines.push('Authoring note: follow the schema for `relations` and `falseReadings`, including one dangling thread whose uncollected endpoint will drift into a later chapter.');
  lines.push('</under_map_state>');
  return lines.join('\n');
}

/**
 * 10. The Other Reader (foil) section: road not taken.
 */
function _buildOtherReaderSection(underMap) {
  const fl = foil(underMap);
  if (!fl || !fl.belief) return '';

  const presence = foilPresence(underMap);
  const lines = [
    '<the_other_reader>',
    `Someone else in Marden is reading the same signs the opposite way, acting as the player's mirror.`,
    `Their creed (the reading the player turned away from): "${fl.belief}"`,
    `Current presence: ${presence} (scale -3..+3).`,
  ];

  if (fl.fromChapter == null) {
    lines.push('NEW GAME+ CONTINUITY: This rival carried over from a previous season; they already know how Ray Coyle reads.');
  }

  if (fl.name) {
    lines.push(`They are already known as ${fl.name}. Keep this exact name across every chapter; do not rename them.`);
  }

  if (presence <= 0) {
    lines.push('STAGE (OFFSTAGE): Keep them unseen; at most a faint chalk mark or second footprint where Ray arrives a minute late.');
  } else if (presence === 1) {
    lines.push('STAGE (EDGES): Signs of their work appear at the margins of scenes (a freshly painted-over glyph, a clerk mentioning someone who asked the same question an hour ago).');
  } else if (presence === 2) {
    lines.push('STAGE (MANIFEST): Bring them INTO the scene with a face and voice. Their reading actively bends Marden.');
    if (!fl.name) {
      lines.push('Give them a name (grounded, outside the AI-cliché ban list) and report it once in `foilName`.');
    }
  } else {
    lines.push('STAGE (ASCENDANT): They are ahead of Ray, claiming thresholds first and forcing Ray onto the defensive.');
    if (!fl.name) {
      lines.push('Give them a name (grounded, outside the AI-cliché ban list) and report it once in `foilName`.');
    }
  }

  lines.push('</the_other_reader>');
  return lines.join('\n');
}

/**
 * 11. High-attention end-of-prompt continuity anchors carrying the whole
 * campaign's canon (static + all sealed beliefs + confirmed revealed truths).
 */
function _buildContinuityAnchorSection(context, chapter) {
  const { protagonist, antagonist, setting } = ABSOLUTE_FACTS;
  const um = context?.underMap || this.currentUnderMap || null;
  const lines = [
    '<continuity_anchors>',
    'Immutable canon for this scene. Do not contradict these:',
    `- Protagonist: ${protagonist.fullName} (${protagonist.age}), former records clerk, office above Tully's Bar.`,
    `- Antagonist/Guide: ${antagonist.trueName}, information broker; silver ink, cold wax seal, rules-bound diction.`,
    `- Setting: ${setting.city}, damp coastal-industrial city hiding the Under-Map.`,
  ];

  if (Number.isFinite(chapter)) {
    lines.push(`- Timeline: Day ${chapter} of ${TOTAL_CHAPTERS}.`);
  }

  if (context?.lastDecision?.chosenTitle) {
    lines.push(`- Last sealed belief (Ch ${context.lastDecision.chapter}): "${context.lastDecision.chosenTitle}".`);
  }

  if (um) {
    // Confirmed truths (excludes blurred/unresolvedReading and foilClaimed nodes),
    // oldest-first so newest canon sits closest to <task>. Cap at 30 while preserving all arc truths.
    const confirmed = confirmedNodes(um);
    if (confirmed.length > 0) {
      const chronological = [...confirmed].reverse();
      const MAX_TRUTHS = 30;
      let selected = chronological;
      if (chronological.length > MAX_TRUTHS) {
        const arcTruths = chronological.filter((n) => n.scope === 'arc');
        const chapterTruths = chronological.filter((n) => n.scope !== 'arc');
        const keptChapter = chapterTruths.slice(-(Math.max(0, MAX_TRUTHS - arcTruths.length)));
        const keepSet = new Set([...arcTruths, ...keptChapter]);
        selected = chronological.filter((n) => keepSet.has(n));
      }
      selected.forEach((n) => {
        const span = n.scope === 'arc' ? ' (a truth that spans chapters)' : '';
        lines.push(`- Established truth the player has surfaced${span}: ${n.revelation || n.label}`);
      });
    }

    // All sealed beliefs across the entire campaign, oldest first (newest closest to <task>).
    const theories = Array.isArray(um.theories) ? [...um.theories].reverse() : [];
    theories.forEach((t) => {
      if (!t?.interpretation) return;
      const ch = Number.isFinite(t.chapter) ? `Ch${t.chapter}` : 'prior';
      if (t.correct === true) {
        lines.push(`- ${ch} belief "${t.interpretation}" has held true; remain consistent with it.`);
      } else if (t.correct === false) {
        lines.push(`- ${ch} belief "${t.interpretation}" was SUBVERTED: reality is NOT as they believed.`);
      } else {
        const isOverdue = Number.isFinite(chapter) && Number.isFinite(t.chapter) && (chapter - t.chapter) >= 2;
        if (isOverdue) {
          lines.push(`- ${ch} belief "${t.interpretation}" is overdue for a verdict; answer it now.`);
        } else {
          lines.push(`- ${ch} player staked a belief, as yet unproven: "${t.interpretation}"; let the world test it.`);
        }
      }
    });
  }

  lines.push('</continuity_anchors>');
  return lines.join('\n');
}

/**
 * 12. Dynamic task block at the very end of the prompt.
 */
function _buildTaskSection(chapter, subchapter, isDecisionPoint, { lazyLayer1 = false } = {}) {
  const caseNumber = formatCaseNumber(chapter, subchapter);
  const subLabel = formatSubchapterLabel(subchapter);
  const isFinale = chapter === TOTAL_CHAPTERS;

  const beatPurpose = subchapter === 1
    ? 'Opening beat (A): establish the immediate fallout of the previous chapter, deepen the sensory ground, and open a new concrete lead.'
    : subchapter === 2
      ? 'Development beat (B): escalate complications, test Ray\'s assumptions against physical evidence or another witness, and sharpen the stakes.'
      : isFinale
        ? 'SEASON FINALE CLIMAX (12C): bring every surviving thread and Margot Perrin\'s confrontation to a resonant close. Frame the final decision as the enduring belief Ray Coyle walks out of Marden carrying, with NO Chapter 13 cliffhanger.'
        : 'Chapter Climax (C): drive the chapter\'s discoveries to a breaking point that forces Ray to commit to one of two competing declarative BELIEFS about the Under-Map.';

  const branchRule = lazyLayer1
    ? 'LAZY LAYER-1 OUTPUT: Write full 380-420 word prose + `visualBeat` for `opening` and all 3 `firstChoice.options` (1A, 1B, 1C). For `secondChoices`, provide ONLY `afterChoice`, `prompt`, and each option\'s `key`, `label`, and 15-25 word `summary` (response bodies are generated on demand).'
    : 'FULL BRANCHING OUTPUT: Write full 380-420 word prose + `visualBeat` for `opening`, all 3 `firstChoice.options` (1A-1C), and all 9 `secondChoices` endings (1A-2A through 1C-2C).';

  const decisionRule = isDecisionPoint
    ? isFinale
      ? 'DECISION FIELD: Author two opposed, earned final beliefs (`optionA` and `optionB`) summarizing what Ray concludes about Marden and the Under-Map after all 12 chapters.'
      : 'DECISION FIELD: Author `decision` with two opposed DECLARATIVE BELIEFS (`optionA` and `optionB`) about what the hidden layer is doing, never imperative errands.'
    : '';

  return [
    '<task>',
    `Write Case ${caseNumber} (Chapter ${chapter}${subLabel} of ${TOTAL_CHAPTERS}).`,
    beatPurpose,
    branchRule,
    decisionRule,
    'Every written narrative segment MUST include a grounded `visualBeat` directing its Pulp Noir detective comic panel (zero text in art; crisp 3-8 word UI `caption`).',
    'Emit valid JSON matching the response schema exactly.',
    '</task>',
  ].filter(Boolean).join('\n');
}

/**
 * Unified dynamic prompt builder (also callable with cachedHistoryMaxChapter
 * by tests/callers separating stable prefix from dynamic delta).
 */
function _buildDynamicPrompt(context, chapter, subchapter, isDecisionPoint, options = {}) {
  const { cachedHistoryMaxChapter = null, lazyLayer1 = false } = options || {};
  const um = context?.underMap || this.currentUnderMap || null;

  const sections = [];

  // Place chapter-constant <chapter_plan> + <voice_dna> AHEAD of mutable <current_chapter>
  // when splitting prefix vs delta so Helium's implicit prefix cache hits across A -> B -> C.
  if (cachedHistoryMaxChapter != null) {
    const chapterPlan = this._buildChapterPlanSection(context, chapter);
    if (chapterPlan) sections.push(chapterPlan);

    const currentChSection = this._buildStorySummarySection(context, {
      minChapter: cachedHistoryMaxChapter + 1,
      maxChapter: chapter,
    });
    if (currentChSection) sections.push(currentChSection);
  } else {
    const allHistory = this._buildStorySummarySection(context, { maxChapter: chapter });
    if (allHistory) sections.push(allHistory);

    const chapterPlan = this._buildChapterPlanSection(context, chapter);
    if (chapterPlan) sections.push(chapterPlan);
  }

  const sceneState = this._buildSceneStateSection(context, chapter, subchapter);
  if (sceneState) sections.push(`<scene_state>\n${sceneState}\n</scene_state>`);

  const knowledge = this._buildKnowledgeSection(context, chapter);
  if (knowledge) sections.push(`<character_knowledge>\n${knowledge}\n</character_knowledge>`);

  const activeThreads = this._buildActiveThreadsSection(context, chapter);
  if (activeThreads) sections.push(activeThreads);

  const theorySection = this._buildPlayerTheorySection(um, chapter);
  if (theorySection) sections.push(theorySection);

  const foilSection = this._buildOtherReaderSection(um);
  if (foilSection) sections.push(foilSection);

  const anchors = this._buildContinuityAnchorSection({ ...context, underMap: um }, chapter);
  if (anchors) sections.push(anchors);

  sections.push(this._buildTaskSection(chapter, subchapter, isDecisionPoint, { lazyLayer1 }));

  return sections.filter(Boolean).join('\n\n');
}

/**
 * Primary Gemini 4 Helium prompt builder.
 * Places static world canon + 4 exemplars + prior completed chapters (1..N-1)
 * at the front so Gemini 4 Helium's automatic durable implicit prefix cache
 * hits cleanly across A -> B -> C -> Layer-2 calls within Chapter N.
 */
function buildHeliumPrompt(context, chapter, subchapter, isDecisionPoint, options = {}) {
  const lazyLayer1 = options?.lazyLayer1 ?? (GENERATION_CONFIG.qualitySettings?.lazyBranchGeneration && !isDecisionPoint);
  const stableHistoryMax = Math.max(0, chapter - 1);

  const stablePrefixParts = [
    this._buildWorldCanonSection(),
    CURATED_STYLE_EXEMPLARS,
  ];
  if (stableHistoryMax >= 1) {
    const priorStory = this._buildStorySummarySection(context, { maxChapter: stableHistoryMax });
    if (priorStory) stablePrefixParts.push(priorStory);
  }

  const dynamicTail = this._buildDynamicPrompt(
    context,
    chapter,
    subchapter,
    isDecisionPoint,
    { cachedHistoryMaxChapter: stableHistoryMax, lazyLayer1 },
  );

  const fullPrompt = [...stablePrefixParts, dynamicTail].filter(Boolean).join('\n\n');
  log.debug('StoryGen', `Built Helium prompt for Ch${chapter}.${subchapter}: ${fullPrompt.length} chars (prefix-stable through Ch${stableHistoryMax})`);
  return fullPrompt;
}

// Backwards-compatible aliases
function _buildGenerationPrompt(context, chapter, subchapter, isDecisionPoint, options = {}) {
  return this.buildHeliumPrompt(context, chapter, subchapter, isDecisionPoint, options);
}

function _buildPathPersonalitySection(personality) {
  if (!personality) return '';
  return `Ray's approach (${personality.riskTolerance || 'moderate'} risk): ${safe(personality.narrativeStyle)}. Dialogue tone: ${safe(personality.dialogueTone)}.`;
}

export const promptAssemblyMethods = {
  buildHeliumPrompt,
  _buildGenerationPrompt,
  _buildDynamicPrompt,
  _buildWorldCanonSection,
  _buildStorySummarySection,
  _buildChapterPlanSection,
  _buildActiveThreadsSection,
  _buildPlayerTheorySection,
  _buildOtherReaderSection,
  _buildContinuityAnchorSection,
  _buildTaskSection,
  _buildPathPersonalitySection,
};
