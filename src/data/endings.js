/**
 * Endgame terminal scenes (Move 3, docs §5). The 3-variant clarity spectrum:
 * the variant is chosen by how truly the player read the Under-Map across the
 * campaign (their Clarity), and the specific terminal text is flavored by the
 * final belief they sealed. Templated + deterministic (no LLM at the finale),
 * so the ending is stable and the selection is unit-testable.
 */
import { clarity, endingVariant, foil, foilPresence, CLARITY_TRUE, CLARITY_PARTIAL } from './underMap';

export const ENDING_VARIANTS = {
  CLEAR: 'clear',
  HALF: 'half',
  DECEIVED: 'deceived',
  UNPROVEN: 'unproven',
};

const ENDINGS = {
  clear: {
    id: 'ending_clear',
    variant: 'clear',
    title: 'The Map Made Whole',
    kicker: 'CLEAR-EYED',
    body: [
      'It comes together the way a name comes back to you, all at once, and then it was never gone. Marden lies under Marden, the way it always has, and for the first time Ray sees both at once without the seam tearing him in half.',
      'Every thread he pulled held. The marks, the places that forget themselves, the people who were never quite where the city kept them: they were one shape the whole time, and he read it true.',
      'Perrin had said the Under-Map only shows itself to those who can bear the seeing. Ray bears it. He steps through with his eyes open, and the dark, for once, makes room.',
    ],
  },
  half: {
    id: 'ending_half',
    variant: 'half',
    title: 'A Map Half-Drawn',
    kicker: 'HALF-BLIND',
    body: [
      'Some of it resolves. Enough that Ray knows the Under-Map is real, that he was right to chase it, and enough, too, that he knows how much of it he still cannot see.',
      'The lines he drew true glow steady. The ones he guessed at flicker and will not settle. He walks out of Marden understanding the shape of the wound without being able to name what made it.',
      'It is not nothing. A man can live on half a truth. But he will lie awake on the other half for the rest of his life.',
    ],
  },
  deceived: {
    id: 'ending_deceived',
    variant: 'deceived',
    title: 'The Shape You Wanted',
    kicker: 'DECEIVED',
    body: [
      'The Under-Map gave Ray exactly the answers he reached for. That should have been the warning. Reality does not flatter; only a thing that wants something from you tells you what you hoped to hear.',
      'He built his map out of the readings that comforted him, and the hidden world wore each of them like a borrowed coat. By the time the seams showed, he was already standing where it wanted him.',
      'Somewhere beneath Marden, something closes a ledger in silver ink. The handwriting is his. It was always going to be his.',
    ],
  },
  unproven: {
    id: 'ending_unproven',
    variant: 'unproven',
    title: 'The Threshold',
    kicker: 'UNREAD',
    body: [
      'Ray reaches the end of the map he was given and finds it blank past here, not because there is nothing, but because he never committed to a reading long enough to test it.',
      'The Under-Map waits. It is patient. It has been patient for a very long time.',
    ],
  },
};

function buildFlavorLine(variant, { lastBelief, finalIsUnresolved = false, lastGrounded = null } = {}) {
  if (!lastBelief || variant === ENDING_VARIANTS.UNPROVEN) return null;
  if (finalIsUnresolved) {
    return lastGrounded
      ? `You walked out on one reading, "${lastBelief}", and everything you had surfaced stood behind it.`
      : `You walked out on one reading, "${lastBelief}", against everything you had surfaced.`;
  }
  if (variant === ENDING_VARIANTS.CLEAR) {
    return `You staked everything on one reading, "${lastBelief}", and the Under-Map bore it out.`;
  }
  if (variant === ENDING_VARIANTS.HALF) {
    return `Your last reading, "${lastBelief}", was part of the truth, and part of the dark talking.`;
  }
  if (variant === ENDING_VARIANTS.DECEIVED) {
    return `Your last reading, "${lastBelief}", was the shape it wanted you to settle on.`;
  }
  return null;
}

function buildFoilLine(variant, fl, presence) {
  if (!fl || !fl.belief || presence < 2 || variant === ENDING_VARIANTS.UNPROVEN) return null;
  if (variant === ENDING_VARIANTS.DECEIVED) {
    return `And the one who read it the other way, "${fl.belief}", is already standing where you are only now arriving.`;
  }
  if (variant === ENDING_VARIANTS.HALF) {
    return `The other reader, who held to "${fl.belief}", kept the half of it you let go.`;
  }
  if (variant === ENDING_VARIANTS.CLEAR) {
    return `The one who read it as "${fl.belief}" is nowhere to be found now. Where they were certain, you were right.`;
  }
  return null;
}

/**
 * Choose the ending for a finished campaign.
 * @returns {{ id, variant, title, kicker, body: string[], flavorLine: string|null,
 *            foilLine: string|null, clarity: {resolved,correct,ratio} }}
 */
export function selectEnding(map) {
  const cl = clarity(map);
  const theories = Array.isArray(map?.theories) ? map.theories : [];
  const last = theories.length ? theories[0] : null;
  const lastBelief = last ? last.interpretation : null;

  // Count untested beliefs with a grounded signal as half votes once at least
  // one belief has resolved (keeps a zero-resolution run honestly 'unproven').
  const untested = theories.filter((t) => t && t.correct == null && t.grounded != null);
  const finalIsUnresolved = !!(last && last.correct == null && last.grounded != null);
  let variant = endingVariant(map);
  if (cl.resolved > 0 && untested.length > 0) {
    const halfCorrect = untested.filter((t) => t.grounded).length * 0.5;
    const denominator = cl.resolved + untested.length * 0.5;
    if (denominator > 0) {
      const ratio = (cl.correct + halfCorrect) / denominator;
      variant = ratio >= CLARITY_TRUE ? 'clear' : ratio >= CLARITY_PARTIAL ? 'half' : 'deceived';
    }
  }
  const base = ENDINGS[variant] || ENDINGS.unproven;

  const flavorLine = buildFlavorLine(variant, {
    lastBelief,
    finalIsUnresolved,
    lastGrounded: last?.grounded ?? null,
  });

  const fl = foil(map);
  const foilLine = buildFoilLine(variant, fl, foilPresence(map));

  return { ...base, flavorLine, foilLine, clarity: cl };
}

export function selectEndingById(map, endingId) {
  const base = endingId
    ? Object.values(ENDINGS).find((e) => e.id === endingId)
    : null;
  const computed = selectEnding(map);
  if (!base || base.variant === computed.variant) return computed;

  const theories = Array.isArray(map?.theories) ? map.theories : [];
  const last = theories.length ? theories[0] : null;
  const lastBelief = last ? last.interpretation : null;
  const fl = foil(map);

  return {
    ...base,
    flavorLine: buildFlavorLine(base.variant, { lastBelief, finalIsUnresolved: false }),
    foilLine: buildFoilLine(base.variant, fl, foilPresence(map)),
    clarity: computed.clarity,
  };
}

/**
 * The CLOSING REPORT: the case file's last page, composed deterministically
 * from the player's actual run, in the register of a report Ray types up at the end.
 */
export function closingReport(map, ending = null) {
  const theories = Array.isArray(map?.theories) ? map.theories : [];
  const fragments = Array.isArray(map?.fragments) ? map.fragments : [];
  const cl = clarity(map);
  const lines = [];

  [...theories].reverse().forEach((t) => {
    if (!t?.interpretation) return;
    const verdict = t.correct === true ? 'HELD'
      : t.correct === false ? 'SUBVERTED'
      : t.grounded === true ? 'UNTESTED · THE TRUTHS BACKED IT'
      : t.grounded === false ? 'UNTESTED · THE TRUTHS DID NOT'
      : 'UNANSWERED';
    lines.push(`CH ${String(t.chapter ?? '?').padStart(2, '0')}: "${t.interpretation}" · ${verdict}`);
  });

  const motifs = fragments.filter((f) => (f.seen || 1) > 1).sort((a, b) => (b.seen || 1) - (a.seen || 1));
  if (motifs.length) {
    const top = motifs.slice(0, 3).map((f) => `"${f.label}" (×${f.seen})`).join(', ');
    lines.push(`What kept resurfacing: ${top}.`);
  }

  const fl = foil(map);
  if (fl?.belief) {
    const manifest = foilPresence(map) >= 2;
    lines.push(manifest
      ? `The Other Reader${fl.name ? `, ${fl.name},` : ''} held to "${fl.belief}" to the end.`
      : `Somewhere in Marden, someone still reads it as "${fl.belief}".`);
  }

  if (cl.resolved > 0) {
    lines.push(`Final clarity: ${cl.correct} of ${cl.resolved} readings held true.`);
  }

  return {
    title: ending?.variant === 'clear' ? 'CASE CLOSED · READ TRUE'
      : ending?.variant === 'deceived' ? 'CASE CLOSED · MISREAD'
      : 'CASE CLOSED',
    lines,
  };
}
