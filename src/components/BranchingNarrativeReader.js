import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ComicPanelCard, {
  INKING_TIMEOUT_MS,
  resolveLocationFallbackArt,
} from './ComicPanelCard';
import ComicPanelLightbox from './ComicPanelLightbox';
import SealMicroMap from './SealMicroMap';
import { ALABASTER_ASSETS } from '../assets/alabasterAssets';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import { COLORS } from '../constants/colors';
import { useGame } from '../context/GameContext';
import { useAudioOptional } from '../context/AudioContext';
import { LOCATION_ANCHORS, normalizeVisualBeat } from '../data/visualBible';
import { comicPanelService } from '../services/ComicPanelService';
import * as haptics from '../utils/haptics';
import * as underMapGrid from '../utils/underMapGrid';

const FIRST_PIN_EFFECT_SUBTITLE = {
  bridge: '+1 BRIDGE TOOL · Crosses one locked line',
  clear: '+1 CLEAR TOOL · Shatters one stone barricade',
  freeze: '+1 FREEZE TOOL · Stalls rival ink 1 lock',
  purge: '+1 PURGE TOOL · Rescues landmark or wipes ink',
};

const CHOICE_TOOL_KEY_MAP = {
  bridge: 'bridge',
  clear: 'clear',
  freeze: 'freeze',
  purge: 'purge',
  bold: 'clear',
  double_freeze: 'freeze',
  purge_ready: 'purge',
};

// Module-level panel inking cache keyed by `${caseNumber}:${pathKey}:${nodeKey}`
// so clue taps, scrolls, re-renders, or remounts NEVER reset INKING PANEL... once resolved or timed out.
export const INKING_HARD_CAP_MS = INKING_TIMEOUT_MS; // 8000ms
const resolvedInkingKeys = new Set();
const inkingStartedAt = new Map();

export function resetPanelInkingCacheForTests() {
  resolvedInkingKeys.clear();
  inkingStartedAt.clear();
}

function hapticLight() {
  (haptics.triggerLight || haptics.impactHaptic)?.();
}

function hapticMedium() {
  (haptics.triggerMedium || haptics.impactHaptic)?.();
}

function hapticSuccess() {
  (haptics.triggerSuccess || haptics.notificationHaptic)?.();
}

// High-contrast luminous clue ink on deep noir dark-editorial surface (#0D0B0A)
const KIND_COLOR = {
  symbol: '#F4C97A',
  place: '#7AD9E8',
  person: '#F08A7C',
  phenomenon: '#C2A6FF',
};
const KIND_TINT = {
  symbol: 'rgba(244, 201, 122, 0.14)',
  place: 'rgba(122, 217, 232, 0.14)',
  person: 'rgba(240, 138, 124, 0.14)',
  phenomenon: 'rgba(194, 166, 255, 0.14)',
};
const KIND_TINT_PINNED = {
  symbol: 'rgba(244, 201, 122, 0.22)',
  place: 'rgba(122, 217, 232, 0.22)',
  person: 'rgba(240, 138, 124, 0.22)',
  phenomenon: 'rgba(194, 166, 255, 0.22)',
};
const KIND_BADGE = {
  symbol: '◈',
  place: '◎',
  person: '▲',
  phenomenon: '✦',
};

// Direct mapping from Under-Map fragment kind to the tactical Clue Tool it charges
export const KIND_TOOL_BADGE = {
  symbol: {
    toolId: 'bridge',
    tool: 'BRIDGE',
    badgeText: 'SYMBOL · +1 BRIDGE TOOL',
    maxedBadgeText: 'SYMBOL · BRIDGE MAXED',
    icon: 'bridge',
    color: '#F4C97A',
  },
  place: {
    toolId: 'clear',
    tool: 'CLEAR',
    badgeText: 'PLACE · +1 CLEAR TOOL',
    maxedBadgeText: 'PLACE · CLEAR MAXED',
    icon: 'pickaxe',
    color: '#7AD9E8',
  },
  person: {
    toolId: 'freeze',
    tool: 'FREEZE',
    badgeText: 'PERSON · +1 FREEZE TOOL',
    maxedBadgeText: 'PERSON · FREEZE MAXED',
    icon: 'snowflake',
    color: '#F08A7C',
  },
  phenomenon: {
    toolId: 'purge',
    tool: 'PURGE',
    badgeText: 'PHENOMENON · +1 PURGE TOOL',
    maxedBadgeText: 'PHENOMENON · PURGE MAXED',
    icon: 'fire',
    color: '#C2A6FF',
  },
};

const TOOL_ID_BADGE = {
  bridge: KIND_TOOL_BADGE.symbol,
  clear: KIND_TOOL_BADGE.place,
  freeze: KIND_TOOL_BADGE.person,
  purge: KIND_TOOL_BADGE.phenomenon,
};

function normalizeUriSource(val) {
  if (!val) return null;
  if (typeof val === 'string' && val.trim().length > 0) {
    return { uri: val.trim() };
  }
  if (typeof val === 'object' && typeof val.uri === 'string' && val.uri.trim().length > 0) {
    return { uri: val.uri.trim() };
  }
  return null;
}

function extractPersistedPanelSource(segmentObj, narrativeObj, segmentId, nodeKey) {
  const sceneImages = narrativeObj?.sceneImages || null;
  const candidates = [
    segmentObj?.panelImageUrl,
    segmentObj?.panelImage,
    segmentObj?.imageUri,
    segmentObj?.visualBeat?.panelImageUrl,
    segmentObj?.visualBeat?.panelImage,
    segmentObj?.visualBeat?.imageUri,
    sceneImages?.[nodeKey],
    sceneImages?.[segmentId],
  ];
  for (const c of candidates) {
    const normalized = normalizeUriSource(c);
    if (normalized) return normalized;
  }
  return null;
}

const CHOICE_ACCENTS = [COLORS.amberLight, COLORS.underCyan, COLORS.coralBright];

const ABBREV_END_RE = /\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|No|Lt|Sgt|Det|Capt|Inc|Co|vs|a\.m|p\.m|[A-Z])\.$/i;

/**
 * Auto-format dense generated walls of text (> 300 chars without blank lines)
 * into crisp 2-3 sentence paragraphs at sentence boundaries.
 */
export function formatReadableParagraphs(text) {
  if (!text) return [];
  const rawBlocks = String(text)
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const paragraphs = [];
  for (const block of rawBlocks) {
    if (block.length <= 300) {
      paragraphs.push(block);
      continue;
    }

    const sentences = [];
    let start = 0;
    const boundaryRe = /([.!?]["”'’)]?)(\s+)(?=[A-Z“"‘'])/g;
    let match;
    while ((match = boundaryRe.exec(block)) !== null) {
      const endIdx = match.index + match[1].length;
      const candidate = block.slice(start, endIdx).trim();
      if (ABBREV_END_RE.test(candidate)) {
        continue;
      }
      if (candidate) {
        sentences.push(candidate);
      }
      start = match.index + match[0].length;
    }
    const tail = block.slice(start).trim();
    if (tail) {
      sentences.push(tail);
    }

    if (sentences.length <= 2) {
      paragraphs.push(block);
      continue;
    }

    let idx = 0;
    while (idx < sentences.length) {
      const bucket = [sentences[idx]];
      let chars = sentences[idx].length;
      idx += 1;

      while (idx < sentences.length && bucket.length < 3) {
        const nextLen = sentences[idx].length;
        const remainingAfterNext = sentences.length - (idx + 1);
        if (bucket.length === 1 && chars + nextLen <= 320) {
          bucket.push(sentences[idx]);
          chars += nextLen + 1;
          idx += 1;
          continue;
        }
        if (bucket.length === 2) {
          // Avoid stranding a single orphan sentence when 2 remain.
          if (remainingAfterNext === 1) {
            break;
          }
          if (
            chars + nextLen <= 285
            || (remainingAfterNext === 0 && chars + nextLen <= 350)
          ) {
            bucket.push(sentences[idx]);
            chars += nextLen + 1;
            idx += 1;
            continue;
          }
        }
        break;
      }

      paragraphs.push(bucket.join(' '));
    }
  }

  return paragraphs;
}

const POST_PILL_SENTENCE_STARTER_RE =
  /^\s+(?=(?:He|She|They|It|There|Here|Lying|Standing|Walking|Turning|Holding|Nobody|Nothing|Someone|Something|Somewhere|Somehow|Still|Yet|Then|Now|Instead|Before|After|When|While|Where|Behind|Inside|Outside|Across|Beneath|Above|Downstairs|Upstairs|Along|Around|Through|Past|Near|Over|Under|Down|Up|Back|Pale|Rain|Water|Dark|Cold|One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Even|Only|Once|Every|Both|Neither|Either|Further|Later|Soon|Again|Already|Always|Never|Ray|Margot|Tully|Benny|Sal)\b)/;

// Parse narrative text for tappable phrases (longest match first, no overlaps).
// Guarantees sentence-ending punctuation immediately following ANY inline clue/note pill
// renders cleanly right outside the pill and is never swallowed or dropped.
export function parseTextWithDetails(text, details) {
  if (!details || details.length === 0 || !text) {
    return [{ type: 'text', content: text || '' }];
  }

  const phrasePositions = [];
  const lowerText = text.toLowerCase();
  for (const detail of details) {
    if (!detail?.phrase) continue;
    const rawPhrase = String(detail.phrase);
    const trimmedPhrase = rawPhrase.replace(/[.,!?;:]+$/, '').trim();
    if (!trimmedPhrase) continue;
    const lowerPhrase = trimmedPhrase.toLowerCase();
    let startIndex = 0;

    while (true) {
      const pos = lowerText.indexOf(lowerPhrase, startIndex);
      if (pos === -1) break;
      phrasePositions.push({
        start: pos,
        end: pos + trimmedPhrase.length,
        detail,
        actualPhrase: text.substring(pos, pos + trimmedPhrase.length),
      });
      startIndex = pos + 1;
    }
  }

  phrasePositions.sort((a, b) => (
    (a.start - b.start)
    || ((b.end - b.start) - (a.end - a.start))
    || ((b.detail?.__fragment ? 1 : 0) - (a.detail?.__fragment ? 1 : 0))
  ));

  const filtered = [];
  let lastEnd = 0;
  for (const pos of phrasePositions) {
    if (pos.start >= lastEnd) {
      filtered.push(pos);
      lastEnd = pos.end;
    }
  }

  // Editorial restraint: cap inline gold highlights to at most 2 curated phrases per paragraph
  // (always prioritizing Under-Map fragments over optional detective notes).
  const capped = filtered.length <= 2
    ? filtered
    : [...filtered]
        .sort((a, b) => ((b.detail?.__fragment ? 1 : 0) - (a.detail?.__fragment ? 1 : 0)) || (a.start - b.start))
        .slice(0, 2)
        .sort((a, b) => a.start - b.start);

  const segments = [];
  let currentPos = 0;

  for (let i = 0; i < capped.length; i += 1) {
    const pos = capped[i];
    const cleanActual = pos.actualPhrase.replace(/[\s.,!?;:]+$/, '').replace(/^\s+/, '');
    const leadDiff = pos.actualPhrase.indexOf(cleanActual);
    const cleanStart = leadDiff > 0 ? pos.start + leadDiff : pos.start;
    const cleanEnd = cleanStart + cleanActual.length;
    if (cleanStart > currentPos) {
      let between = text.substring(currentPos, cleanStart);
      // If previous segment was a tappable pill and a sentence-ending period was dropped
      // right before an unambiguous capitalized sentence starter, restore "." cleanly.
      if (
        segments.length > 0
        && segments[segments.length - 1].type === 'tappable'
        && !/^[.,!?;:)"”'’]/.test(between)
        && POST_PILL_SENTENCE_STARTER_RE.test(between)
      ) {
        between = `.${between}`;
      }
      segments.push({ type: 'text', content: between });
    }
    segments.push({ type: 'tappable', content: cleanActual || pos.actualPhrase, detail: pos.detail });
    currentPos = cleanEnd;
  }

  if (currentPos < text.length) {
    let tail = text.substring(currentPos);
    if (
      segments.length > 0
      && segments[segments.length - 1].type === 'tappable'
      && !/^[.,!?;:)"”'’]/.test(tail)
      && POST_PILL_SENTENCE_STARTER_RE.test(tail)
    ) {
      tail = `.${tail}`;
    }
    segments.push({ type: 'text', content: tail });
  }

  return segments;
}

function toSmartQuotes(str) {
  if (typeof str !== 'string' || (!str.includes("'") && !str.includes('"'))) return str;
  return str
    .replace(/(^|[\s(\[{])"/g, '$1\u201C')
    .replace(/"/g, '\u201D')
    .replace(/(^|[\s(\[{])'/g, '$1\u2018')
    .replace(/'/g, '\u2019');
}

const InlineTappablePhrase = React.memo(function InlineTappablePhrase({
  phrase,
  canonicalPhrase,
  note,
  evidenceCard,
  kind,
  isFragment,
  onTap,
  isRevealed,
  colorBlindMode = false,
  highContrast = false,
}) {
  const handlePress = useCallback(() => {
    if (isRevealed) {
      hapticLight();
    } else {
      hapticMedium();
    }
    onTap({ phrase: canonicalPhrase || phrase, note, evidenceCard, kind, isFragment, isRevealed });
  }, [isRevealed, phrase, canonicalPhrase, note, evidenceCard, kind, isFragment, onTap]);

  const isUnderMapClue = Boolean(isFragment);
  const ink = isUnderMapClue
    ? (isRevealed ? '#7E2424' : '#1F2224')
    : '#1F2224';
  const prefix = isRevealed && isUnderMapClue
    ? '•\u00A0'
    : (colorBlindMode && isUnderMapClue ? `${KIND_BADGE[kind] || '•'}\u00A0` : '');
  const displayPhrase = toSmartQuotes(phrase);
  const leadMatch = displayPhrase.match(/^\s+/);
  const trailMatch = displayPhrase.match(/[\s.,!?;:]+$/);
  const leadWs = leadMatch ? leadMatch[0] : '';
  const trailWs = trailMatch ? trailMatch[0] : '';
  const corePhrase = displayPhrase.slice(leadWs.length, displayPhrase.length - trailWs.length) || displayPhrase;

  const a11yLabel = isUnderMapClue
    ? `Examine ${kind || 'clue'}: ${phrase}`
    : `Read detective note: ${phrase}`;
  const testId = isUnderMapClue ? `inline-clue-${kind || 'clue'}` : 'inline-note';
  const resolvedBg = highContrast
    ? (isUnderMapClue ? 'rgba(184, 139, 54, 0.14)' : 'rgba(184, 139, 54, 0.10)')
    : 'transparent';
  const decorationColor = isUnderMapClue && isRevealed ? '#9E2424' : '#B58934';

  // Exact pack1_alabaster_story inline ink on Web: crisp CSS linear-gradient underline strictly over rendered
  // inline content — ONE unbroken continuous silky golden underline with ZERO trailing-space overhang on wraps!
  if (Platform.OS === 'web') {
    const underlinedEl = React.createElement(
      'span',
      {
        role: 'button',
        tabIndex: 0,
        'data-testid': testId,
        'aria-label': a11yLabel,
        onClick: (e) => {
          e?.stopPropagation?.();
          handlePress();
        },
        onKeyDown: (e) => {
          if (e?.key === 'Enter' || e?.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            handlePress();
          }
        },
        style: {
          display: 'inline',
          cursor: 'pointer',
          color: ink,
          backgroundColor: resolvedBg,
          fontWeight: '400',
          fontStyle: 'normal',
          textDecoration: 'none',
          backgroundImage: `linear-gradient(${decorationColor}, ${decorationColor})`,
          backgroundPosition: '0 calc(100% - 3px)',
          backgroundSize: '100% 1.5px',
          backgroundRepeat: 'no-repeat',
          WebkitBoxDecorationBreak: 'clone',
          boxDecorationBreak: 'clone',
          paddingTop: '4px',
          paddingBottom: '5px',
          paddingLeft: '0px',
          paddingRight: '0px',
          borderRadius: 0,
          textShadow: 'none',
        },
      },
      prefix,
      corePhrase,
    );
    if (!leadWs && !trailWs) return underlinedEl;
    return React.createElement(React.Fragment, null, leadWs, underlinedEl, trailWs);
  }

  const nativeUnderlined = (
    <Text
      onPress={handlePress}
      testID={testId}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      style={[
        isUnderMapClue ? styles.inlinePhrase : styles.inlineNotePhrase,
        {
          color: ink,
          backgroundColor: resolvedBg,
          textDecorationColor: decorationColor,
        },
      ]}
    >
      {prefix}
      {corePhrase}
    </Text>
  );
  if (!leadWs && !trailWs) return nativeUnderlined;
  return (
    <Text>
      {leadWs}
      {nativeUnderlined}
      {trailWs}
    </Text>
  );
});

const PROSE_SIZE_SCALE = {
  compact: { fontSize: 16.5, lineHeight: 27 },
  standard: { fontSize: 18.5, lineHeight: 30 },
  large: { fontSize: 20.5, lineHeight: 33 },
};

const ProseBeat = React.memo(function ProseBeat({
  text,
  details,
  revealedDetails,
  onDetailTap,
  colorBlindMode = false,
  highContrast = false,
  proseTextSize = 'standard',
  afterParagraphIndex = -1,
  afterParagraphElement = null,
  onParagraphLayout = null,
}) {
  const paragraphs = useMemo(() => formatReadableParagraphs(text), [text]);
  const sizeOverride = PROSE_SIZE_SCALE[proseTextSize] || PROSE_SIZE_SCALE.standard;
  const insertSlotIdx =
    afterParagraphElement && paragraphs.length > 0
      ? Math.min(Math.max(0, afterParagraphIndex), paragraphs.length - 1)
      : -1;

  return (
    <View style={styles.proseWrap}>
      {paragraphs.map((para, pIdx) => {
        const segments = parseTextWithDetails(para, details);
        return (
          <React.Fragment key={pIdx}>
            <Text
              onLayout={onParagraphLayout ? (e) => {
                const py = e?.nativeEvent?.layout?.y;
                if (typeof py === 'number' && Number.isFinite(py)) {
                  onParagraphLayout(pIdx, py);
                }
              } : undefined}
              style={[
                styles.proseParagraph,
                sizeOverride,
                highContrast && styles.proseParagraphHighContrast,
              ]}
            >
              {segments.map((seg, sIdx) => {
                if (seg.type === 'text') {
                  return <Text key={sIdx}>{toSmartQuotes(seg.content)}</Text>;
                }
                return (
                  <InlineTappablePhrase
                    key={sIdx}
                    phrase={seg.content}
                    canonicalPhrase={seg.detail.phrase}
                    note={seg.detail.note}
                    evidenceCard={seg.detail.evidenceCard}
                    kind={seg.detail.kind}
                    isFragment={!!seg.detail.__fragment}
                    onTap={onDetailTap}
                    isRevealed={revealedDetails.has(seg.detail.phrase)}
                    colorBlindMode={colorBlindMode}
                    highContrast={highContrast}
                  />
                );
              })}
            </Text>
            {pIdx === insertSlotIdx ? (
              <View style={styles.inlineSlotWrap}>{afterParagraphElement}</View>
            ) : null}
          </React.Fragment>
        );
      })}
    </View>
  );
});

const BeatFadeIn = React.memo(function BeatFadeIn({ children, reducedMotion }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return undefined;
    }
    opacity.setValue(0);
    translateY.setValue(18);
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => {
      anim.stop();
      opacity.setValue(1);
      translateY.setValue(0);
    };
  }, [opacity, translateY, reducedMotion]);

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      {children}
    </Animated.View>
  );
});

const TITLE_MINOR_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

export function formatClueTitle(rawTitle) {
  const str = String(rawTitle || '').trim();
  if (!str) return '';
  // Normalize all-lowercase generated labels ("dead gray smear" -> "Dead Gray Smear")
  // while leaving intentional mixed-case titles untouched.
  if (str === str.toLowerCase()) {
    return str
      .split(/\s+/)
      .map((word, idx) => {
        if (!word) return word;
        if (idx > 0 && TITLE_MINOR_WORDS.has(word)) return word;
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }
  return str;
}

const FIRST_CHOICE_EDGES = {
  methodical: {
    key: 'methodical',
    tag: 'METHODICAL · +1 SIGNAL RELAY',
    insight: '✦ CLUE INSIGHT · Relays recharge spent tools on The Under\u2011Map.',
  },
  bold: {
    key: 'bold',
    tag: 'BOLD · +1 CLEAR',
    insight: '✦ CLUE INSIGHT · Clear shatters barricades blocking direct routes.',
  },
  observant: {
    key: 'observant',
    tag: 'OBSERVANT · BREACH DELAYED 1 LOCK',
    insight: '✦ CLUE INSIGHT · Freezes Crimson Drift on Lock 1.',
  },
};
const FIRST_CHOICE_ORDER = ['methodical', 'bold', 'observant'];

const PART_B_FIRST_CHOICE_EDGES = {
  barricade_breach: {
    key: 'barricade_breach',
    tag: 'BREACH CUT · -2 BARRICADES · +1 CLEAR',
    insight: '✦ CLUE INSIGHT · Clears alleys so direct routes open early.',
  },
  fortified: {
    key: 'fortified',
    tag: 'FORTIFIED · +1 BRIDGE · +1 PURGE',
    insight: '✦ CLUE INSIGHT · Overpasses and Purge handle dual breaches.',
  },
  stalled: {
    key: 'stalled',
    tag: 'STALLED · 1 BREACH DELAYED',
    insight: '✦ CLUE INSIGHT · Stuns the closest Crimson Drift breach on Lock 1.',
  },
};
const PART_B_FIRST_CHOICE_ORDER = ['barricade_breach', 'fortified', 'stalled'];

const PART_C_THEORY_APPROACHES = {
  analytical: {
    key: 'analytical',
    tag: 'ANALYTICAL · SHARPENS THEORY',
    insight: '✦ CLUE INSIGHT · Cross-checks physical records before you seal your theory.',
  },
  direct: {
    key: 'direct',
    tag: 'DIRECT · PRESSES THE WITNESS',
    insight: '✦ CLUE INSIGHT · Pushes for an unguarded slip on the final reading.',
  },
  observant: {
    key: 'observant',
    tag: 'OBSERVANT · TESTS THE EVIDENCE',
    insight: '✦ CLUE INSIGHT · Matches small inconsistencies against mapped truths.',
  },
};
const PART_C_THEORY_ORDER = ['analytical', 'direct', 'observant'];

const SECOND_CHOICE_PREPS = {
  bridge: {
    key: 'bridge',
    tag: 'PREP · +1 BRIDGE',
    insight: '✦ CLUE INSIGHT · Overpasses let two threads cross cleanly.',
  },
  clear: {
    key: 'clear',
    tag: 'PREP · +1 CLEAR',
    insight: '✦ CLUE INSIGHT · Opens a sealed street barricade on demand.',
  },
  freeze: {
    key: 'freeze',
    tag: 'PREP · +1 FREEZE',
    insight: '✦ CLUE INSIGHT · Halts Crimson Drift for 1 full lock.',
  },
  purge: {
    key: 'purge',
    tag: 'PREP · +1 PURGE',
    insight: '✦ CLUE INSIGHT · Cleanses Crimson Drift or rescues a lost pair.',
  },
};
const SECOND_CHOICE_ORDER = ['bridge', 'clear', 'purge'];

const PART_B_SECOND_CHOICE_PREPS = {
  relay_surge: {
    key: 'relay_surge',
    tag: 'PREP · RELAY SURGE (+2)',
    insight: '✦ CLUE INSIGHT · Signal Relays recharge 2 spent tools instead of 1.',
  },
  double_freeze: {
    key: 'double_freeze',
    tag: 'PREP · +1 FREEZE',
    insight: '✦ CLUE INSIGHT · Holds dual breaches still for 1 full lock.',
  },
  purge_ready: {
    key: 'purge_ready',
    tag: 'PREP · +1 PURGE',
    insight: '✦ CLUE INSIGHT · Erases encroaching ink or rescues a claimed pair.',
  },
};
const PART_B_SECOND_CHOICE_ORDER = ['relay_surge', 'double_freeze', 'purge_ready'];

export function resolveChoiceBadge(option, idx, decisionStage = 'first', caseNumber = '001A') {
  const normCn = String(caseNumber || '001A').replace(/[-\s]/g, '').toUpperCase();
  const isPartC = normCn.endsWith('C');
  const isPartB = normCn.endsWith('B');

  // Part C culminates in the Theory Board (not an Under-Map) — show pure narrative/theory badges
  if (isPartC) {
    const rawTheory = String(option?.approach || '').trim().toLowerCase();
    const mappedC =
      PART_C_THEORY_APPROACHES[rawTheory]
        ? rawTheory
        : ({ methodical: 'analytical', bold: 'direct', observant: 'observant' }[rawTheory]
          || PART_C_THEORY_ORDER[idx % PART_C_THEORY_ORDER.length]);
    return PART_C_THEORY_APPROACHES[mappedC];
  }

  if (decisionStage === 'second') {
    const rawPrep = String(option?.prep || '').trim().toLowerCase();
    if (isPartB) {
      const mappedBPrep =
        PART_B_SECOND_CHOICE_PREPS[rawPrep]
          ? rawPrep
          : ({ bridge: 'relay_surge', clear: 'double_freeze', freeze: 'double_freeze', purge: 'purge_ready' }[rawPrep]
            || PART_B_SECOND_CHOICE_ORDER[idx % PART_B_SECOND_CHOICE_ORDER.length]);
      return PART_B_SECOND_CHOICE_PREPS[mappedBPrep];
    }
    const prepKey = SECOND_CHOICE_PREPS[rawPrep]
      ? rawPrep
      : SECOND_CHOICE_ORDER[idx % SECOND_CHOICE_ORDER.length];
    return SECOND_CHOICE_PREPS[prepKey];
  }

  if (isPartB) {
    const rawApproach = String(option?.approach || '').trim().toLowerCase();
    const mappedB =
      PART_B_FIRST_CHOICE_EDGES[rawApproach]
        ? rawApproach
        : ({ methodical: 'barricade_breach', bold: 'fortified', observant: 'stalled' }[rawApproach]
          || PART_B_FIRST_CHOICE_ORDER[idx % PART_B_FIRST_CHOICE_ORDER.length]);
    return PART_B_FIRST_CHOICE_EDGES[mappedB];
  }

  const rawApproach = String(option?.approach || '').trim().toLowerCase();
  const approachKey = FIRST_CHOICE_EDGES[rawApproach]
    ? rawApproach
    : FIRST_CHOICE_ORDER[idx % FIRST_CHOICE_ORDER.length];
  return FIRST_CHOICE_EDGES[approachKey];
}

const DecisionBlock = React.memo(function DecisionBlock({
  kicker,
  prompt,
  options,
  selectedKey,
  onSelect,
  normalizeOptionKey,
  decisionStage = 'first',
  caseNumber = '001A',
  reducedMotion = false,
}) {
  const letters = ['A', 'B', 'C'];
  const [lockingKey, setLockingKey] = useState(null);
  const lockTimerRef = useRef(null);

  useEffect(() => () => {
    if (lockTimerRef.current) {
      clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
  }, []);

  const chosen = useMemo(() => {
    if (!selectedKey || !Array.isArray(options)) return null;
    return options.find((o) => normalizeOptionKey(o) === selectedKey) || null;
  }, [selectedKey, options, normalizeOptionKey]);

  if (chosen) {
    return (
      <BeatFadeIn key={`chosen-${selectedKey}`} reducedMotion={reducedMotion}>
        <View style={styles.chosenWrap}>
          <View style={styles.chosenPill}>
            <View style={styles.choiceWaxDot} />
            <View style={{ flex: 1 }}>
              <Text style={styles.chosenKicker}>YOU CHOSE</Text>
              <Text style={styles.chosenLabel}>{chosen.label || chosen.title}</Text>
            </View>
            <MaterialCommunityIcons name="check-circle" size={18} color="#B22A2A" />
          </View>
        </View>
      </BeatFadeIn>
    );
  }

  const showVisiblePrompt = Boolean(prompt) && decisionStage !== 'first';

  return (
    <View style={styles.decisionWrap} accessibilityLabel={prompt || undefined}>
      {showVisiblePrompt ? <Text style={styles.decisionPrompt}>{toSmartQuotes(prompt)}</Text> : null}
      <View style={styles.decisionList}>
        {(options || []).map((option, idx) => {
          const badge = resolveChoiceBadge(option, idx, decisionStage, caseNumber);
          const labelText = option.label || option.title || `Option ${letters[idx] || idx + 1}`;
          const optKey = option.key || String(idx);
          const isLocking = lockingKey === optKey;
          return (
            <Pressable
              key={optKey}
              disabled={Boolean(lockingKey)}
              onPress={() => {
                if (lockingKey) return;
                hapticMedium();
                if (reducedMotion) {
                  onSelect(option, idx, badge.key);
                  return;
                }
                setLockingKey(optKey);
                lockTimerRef.current = setTimeout(() => {
                  lockTimerRef.current = null;
                  setLockingKey(null);
                  onSelect(option, idx, badge.key);
                }, 260);
              }}
              style={({ pressed }) => [
                styles.choiceCard,
                pressed && styles.choiceCardPressed,
                isLocking && styles.choiceCardLocking,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Choice ${letters[idx] || idx + 1}: ${labelText}`}
            >
              <View style={styles.choiceWaxDot} />
              <View style={styles.choiceTextCol}>
                <Text style={styles.choiceCardText}>{toSmartQuotes(labelText)}</Text>
              </View>
              <View style={[styles.choiceWaxDot, styles.choiceWaxDotEnd]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

/**
 * Flush solid non-blocking bottom observation drawer.
 * Sits cleanly flush at bottom: 0 with safe-area padding so zero sliver of prose peeks beneath,
 * leaves the prose above interactive for scrolling and tapping more clues,
 * and swaps immediately when another clue is tapped.
 */
export const ObservationToast = React.memo(function ObservationToast({
  detail,
  onDismiss,
  reducedMotion = false,
  bottomOffset = 14,
  fixedOnWeb = false,
}) {
  const animOpacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const animTranslateY = useRef(new Animated.Value(reducedMotion ? 0 : 12)).current;
  const detailKey = detail ? `${detail.isFragment ? 'f' : 'n'}:${detail.phrase}` : '';

  useEffect(() => {
    if (!detail) return undefined;
    if (reducedMotion) {
      animOpacity.setValue(1);
      animTranslateY.setValue(0);
      return undefined;
    }
    animOpacity.setValue(0.35);
    animTranslateY.setValue(10);
    const anim = Animated.parallel([
      Animated.timing(animOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(animTranslateY, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [detail, detailKey, reducedMotion, animOpacity, animTranslateY]);

  if (!detail) return null;

  const isUnderMapClue = Boolean(detail.isFragment);
  const isTheoryClue = Boolean(detail.isTheoryPart && isUnderMapClue);
  const kindKey = String(detail.kind || 'phenomenon').toLowerCase();
  const kickerLabel = !isUnderMapClue
    ? 'DETECTIVE NOTE'
    : isTheoryClue
      ? 'THEORY CLUE NOTED'
      : 'CLUE NOTED';
  const displayTitle = detail.evidenceCard ? formatClueTitle(detail.evidenceCard) : '';

  // Tactile warm vellum marginalia card — zero game-mechanic jargon or tool badge clutter!
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.obsDock,
        fixedOnWeb && Platform.OS === 'web' && styles.obsDockFixed,
        {
          bottom: 0,
          opacity: animOpacity,
          transform: [{ translateY: animTranslateY }],
        },
      ]}
    >
      <View
        testID="clue-observation-toast"
        accessibilityRole="alert"
        style={[
          styles.obsVellumCard,
          { paddingBottom: Math.max(bottomOffset, 14) },
        ]}
      >
        <View style={styles.obsVellumTopRule} />

        <View style={styles.obsWhisperTopRow}>
          <View style={styles.obsVellumKickerRow}>
            <View
              style={[
                styles.obsWaxPinDot,
                !isUnderMapClue && styles.obsWaxPinDotMuted,
              ]}
            />
            <Text style={styles.obsVellumKicker} numberOfLines={1}>
              {kickerLabel}
            </Text>
          </View>

          <Pressable
            onPress={onDismiss}
            style={({ pressed }) => [styles.obsVellumCloseBtn, pressed && { opacity: 0.65 }]}
            accessibilityRole="button"
            accessibilityLabel="Close clue note"
          >
            <MaterialCommunityIcons name="close" size={18} color="#2E1E12" />
          </Pressable>
        </View>

        {displayTitle ? (
          <Text style={styles.obsVellumTitle} numberOfLines={2}>{displayTitle}</Text>
        ) : null}

        {detail.note ? (
          <Text style={styles.obsVellumNote}>
            {detail.note}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
});

/**
 * Full-bleed vertical Graphic-Novel Branching Narrative Reader.
 *
 * Interleaves bespoke comic panels directly with crisp dark-editorial prose,
 * glowing tappable clues, and inline branching choices — zero corkboard,
 * zero pagination friction, zero slow typewriter crawl.
 */
export default function BranchingNarrativeReader({
  branchingNarrative,
  caseNumber = '001A',
  pathKey = 'ROOT',
  chapter = 1,
  foilPresence = 0,
  onComplete,
  onFirstChoice,
  onSecondChoice,
  onEvidenceCollected,
  onExamineFragment,
  onAnomalyProgress,
  onObservationChange,
  onBeatRevealed,
  initialChoice,
  initialPinnedLabels = [],
  clueKindCounts = null,
  toolClueCap = 1,
  resolveClueToolFeedback = null,
  hideInitialCueStrip = false,
  hideHistoryStrip = false,
  onSealMicroMapComplete = null,
  onJumpToUncollectedClue = null,
  style,
  secondChoiceLoading = false,
  secondChoiceError = null,
  onRetrySecondChoice = null,
  history = [],
  currentTools = null,
  chapterTitle = '',
  fieldInterceptSolved = false,
  onFieldInterceptComplete = null,
  onSegmentLayout = null,
}) {
  const { progress } = useGame();
  const reducedMotion = !!progress?.settings?.reducedMotion;
  const colorBlindMode = Boolean(
    progress?.settings?.colorBlindMode || progress?.settings?.colorblindMode,
  );
  const highContrast = Boolean(progress?.settings?.highContrast);
  const proseTextSize = progress?.settings?.proseTextSize || 'standard';
  const audio = useAudioOptional?.();

  const [firstChoiceMade, setFirstChoiceMade] = useState(null);
  const [secondChoiceMade, setSecondChoiceMade] = useState(null);
  const [revealedDetails, setRevealedDetails] = useState(() => new Set());
  const [collectedEvidence, setCollectedEvidence] = useState([]);
  const [activePopup, setActivePopup] = useState(null);
  const [lightboxPanel, setLightboxPanel] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const localPinnedKindCountsRef = useRef({ symbol: 0, place: 0, person: 0, phenomenon: 0 });
  const pendingRevealBeatRef = useRef(null);
  const narrativeRef = useRef(branchingNarrative);
  narrativeRef.current = branchingNarrative;

  // Live comic panels keyed by segment ('opening' | 'middle' | 'ending')
  const [segmentPanels, setSegmentPanels] = useState({});
  // Hydrated disk-cached panels for read-back history entries
  const [historyPanels, setHistoryPanels] = useState({});

  const emitObservation = useCallback((detail) => {
    setActivePopup(detail);
    onObservationChange?.(detail);
  }, [onObservationChange]);

  // Hydrate previously pinned Under-Map clues from persisted campaign fragments so
  // reloading mid-case preserves checkmarks and X/Y clue progress immediately.
  const initialPinnedSig = Array.isArray(initialPinnedLabels)
    ? initialPinnedLabels.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean).sort().join('|')
    : '';

  const hydratedPinnedPhrases = useMemo(() => {
    const out = new Set();
    if (!initialPinnedSig || !branchingNarrative) return out;
    const pinnedLookup = new Set(initialPinnedSig.split('|'));
    const allDetails = [
      ...(Array.isArray(branchingNarrative.opening?.details) ? branchingNarrative.opening.details : []),
      ...(Array.isArray(branchingNarrative.firstChoice?.options)
        ? branchingNarrative.firstChoice.options.flatMap((o) => (Array.isArray(o?.details) ? o.details : []))
        : []),
      ...(Array.isArray(branchingNarrative.secondChoices)
        ? branchingNarrative.secondChoices.flatMap((sc) =>
          (Array.isArray(sc?.options)
            ? sc.options.flatMap((o) => (Array.isArray(o?.details) ? o.details : []))
            : []),
        )
        : []),
    ];
    for (const d of allDetails) {
      if (!d?.__fragment || !d?.phrase) continue;
      const cardKey = String(d.evidenceCard || '').trim().toLowerCase();
      const phraseKey = String(d.phrase || '').trim().toLowerCase();
      if ((cardKey && pinnedLookup.has(cardKey)) || (phraseKey && pinnedLookup.has(phraseKey))) {
        out.add(d.phrase);
      }
    }
    return out;
  }, [initialPinnedSig, branchingNarrative]);

  const effectiveRevealedDetails = useMemo(() => {
    if (hydratedPinnedPhrases.size === 0) return revealedDetails;
    const merged = new Set(revealedDetails);
    hydratedPinnedPhrases.forEach((p) => merged.add(p));
    return merged;
  }, [revealedDetails, hydratedPinnedPhrases]);

  const normalizePathKey = useCallback((firstKey, secondKey) => {
    const fk = String(firstKey || '').trim();
    const sk = String(secondKey || '').trim();
    if (!fk || !sk) return sk || fk || null;
    if (/^1[ABC]-2[ABC]$/i.test(sk)) return sk.toUpperCase();
    if (/^2[ABC]$/i.test(sk) && /^1[ABC]$/i.test(fk)) return `${fk.toUpperCase()}-${sk.toUpperCase()}`;
    return sk.toUpperCase();
  }, []);

  useEffect(() => {
    if (!initialChoice) return;
    const initialFirst = String(initialChoice.firstChoice || '').trim().toUpperCase();
    const initialSecondRaw = String(initialChoice.secondChoice || '').trim().toUpperCase();
    const rawPath = String(initialChoice.path || '').trim().toUpperCase();
    const hasSecond =
      /^1[ABC]-2[ABC]$/i.test(initialSecondRaw)
      || /^2[ABC]$/i.test(initialSecondRaw)
      || /^1[ABC]-2[ABC]$/i.test(rawPath);
    const normalizedSecond = hasSecond
      ? normalizePathKey(initialFirst, initialSecondRaw || rawPath)
      : null;
    const inferredFirst =
      initialFirst
      || (normalizedSecond ? normalizedSecond.split('-')[0] : (/^1[ABC]$/i.test(rawPath) ? rawPath : ''));

    if (inferredFirst && !firstChoiceMade) setFirstChoiceMade(inferredFirst);
    if (normalizedSecond && !secondChoiceMade) setSecondChoiceMade(normalizedSecond);
  }, [initialChoice, normalizePathKey, firstChoiceMade, secondChoiceMade]);

  const currentMiddleSegment = useMemo(() => {
    if (!firstChoiceMade || !branchingNarrative?.firstChoice?.options) return null;
    return branchingNarrative.firstChoice.options.find((o) => o.key === firstChoiceMade) || null;
  }, [firstChoiceMade, branchingNarrative]);

  const currentSecondChoice = useMemo(() => {
    if (!firstChoiceMade || !branchingNarrative?.secondChoices) return null;
    return branchingNarrative.secondChoices.find((sc) => sc.afterChoice === firstChoiceMade) || null;
  }, [firstChoiceMade, branchingNarrative]);

  const currentEndingSegment = useMemo(() => {
    if (!secondChoiceMade || !currentSecondChoice?.options) return null;
    return currentSecondChoice.options.find((o) => {
      const normalized = normalizePathKey(firstChoiceMade, o?.key);
      return normalized === secondChoiceMade;
    }) || null;
  }, [secondChoiceMade, currentSecondChoice, firstChoiceMade, normalizePathKey]);

  const hasRealEnding = Boolean(
    typeof currentEndingSegment?.response === 'string' && currentEndingSegment.response.trim().length > 0,
  );

  // Above-the-fold editorial opening pagination: renders one concise 4-5 line passage at a time
  // while firstChoiceMade is unset so hero watercolor + passage + all choice pills fit cleanly on 412x915.
  const openingRawText = branchingNarrative?.opening?.text || '';
  const openingParagraphs = useMemo(
    () => formatReadableParagraphs(openingRawText),
    [openingRawText],
  );
  const [openingPageIdx, setOpeningPageIdx] = useState(0);
  useEffect(() => {
    setOpeningPageIdx(0);
  }, [caseNumber, openingRawText]);
  const useOpeningPaging = openingParagraphs.length >= 2 && !firstChoiceMade;
  const safeOpeningIdx = Math.min(Math.max(0, openingPageIdx), Math.max(0, openingParagraphs.length - 1));
  const displayedOpeningText = useOpeningPaging
    ? (openingParagraphs[safeOpeningIdx] || openingRawText)
    : openingRawText;

  // Just-in-time panel resolver (persisted cached art -> bundled/memory -> live Nano Banana 3)
  // Module-level resolvedInkingKeys + inkingStartedAt ensure clue taps, scrolls, re-renders,
  // or remounts NEVER reset INKING PANEL... once resolved or past the 8s hard cap.
  const resolveSegmentPanel = useCallback((segmentId, nodeKey, segmentObj) => {
    const visualBeat = normalizeVisualBeat(segmentObj?.visualBeat);
    const panelKey = segmentObj?.panelKey || null;
    const panelTrackKey = `${caseNumber}:${pathKey}:${nodeKey}`;

    // 1. Check persisted completed chapter artwork first so reloads never re-trigger INKING PANEL...
    const persistedSource = extractPersistedPanelSource(segmentObj, narrativeRef.current, segmentId, nodeKey);
    if (persistedSource) {
      resolvedInkingKeys.add(panelTrackKey);
      setSegmentPanels((prev) => ({
        ...prev,
        [segmentId]: {
          source: persistedSource,
          visualBeat,
          isInking: false,
          isBundled: false,
          isLive: true,
          nodeKey,
        },
      }));
      return () => {};
    }

    const instant = comicPanelService.getInstantPanel({
      caseNumber,
      pathKey,
      nodeKey,
      panelKey,
      visualBeat,
    });

    const isBundled = Boolean(instant.isBundled);
    const isLive = Boolean(instant.isLive);
    if (isBundled || isLive) {
      resolvedInkingKeys.add(panelTrackKey);
      setSegmentPanels((prev) => ({
        ...prev,
        [segmentId]: {
          source: instant.source,
          visualBeat,
          isInking: false,
          isBundled,
          isLive,
          nodeKey,
        },
      }));
      return () => {};
    }

    const now = Date.now();
    if (!inkingStartedAt.has(panelTrackKey)) {
      inkingStartedAt.set(panelTrackKey, now);
    }
    const elapsed = Math.max(0, now - inkingStartedAt.get(panelTrackKey));
    const remainingMs = Math.max(0, INKING_HARD_CAP_MS - elapsed);
    const alreadyResolved = resolvedInkingKeys.has(panelTrackKey) || remainingMs === 0;
    if (alreadyResolved) {
      resolvedInkingKeys.add(panelTrackKey);
    }

    setSegmentPanels((prev) => {
      const existing = prev[segmentId];
      if (existing && existing.nodeKey === nodeKey && (existing.isLive || existing.isBundled)) {
        return prev;
      }
      return {
        ...prev,
        [segmentId]: {
          source: instant.source,
          visualBeat,
          isInking: !alreadyResolved,
          isBundled: false,
          isLive: false,
          nodeKey,
        },
      };
    });

    if (alreadyResolved) return () => {};

    let cancelled = false;
    const inkingGuardTimer = setTimeout(() => {
      resolvedInkingKeys.add(panelTrackKey);
      if (cancelled) return;
      setSegmentPanels((prev) => {
        const cur = prev[segmentId];
        if (!cur || !cur.isInking) return prev;
        return {
          ...prev,
          [segmentId]: {
            ...cur,
            isInking: false,
          },
        };
      });
    }, remainingMs);

    comicPanelService
      .getOrGeneratePanel({
        caseNumber,
        pathKey,
        nodeKey,
        panelKey,
        visualBeat,
        chapter,
        foilPresence,
        aspectRatio: '3:4',
        allowGeneration: true,
      })
      .then((res) => {
        clearTimeout(inkingGuardTimer);
        resolvedInkingKeys.add(panelTrackKey);
        if (cancelled) return;
        setSegmentPanels((prev) => ({
          ...prev,
          [segmentId]: {
            source: res?.source || instant.source,
            visualBeat: res?.visualBeat || visualBeat,
            isInking: false,
            isBundled: Boolean(res?.isBundled),
            isLive: Boolean(res?.isLive),
            nodeKey,
          },
        }));
      })
      .catch(() => {
        clearTimeout(inkingGuardTimer);
        resolvedInkingKeys.add(panelTrackKey);
        if (cancelled) return;
        setSegmentPanels((prev) => ({
          ...prev,
          [segmentId]: {
            source: instant.source,
            visualBeat,
            isInking: false,
            isBundled: false,
            isLive: false,
            nodeKey,
          },
        }));
      });

    return () => {
      cancelled = true;
      clearTimeout(inkingGuardTimer);
    };
  }, [caseNumber, pathKey, chapter, foilPresence]);

  const openingRef = useRef(branchingNarrative?.opening);
  openingRef.current = branchingNarrative?.opening;
  const middleSegRef = useRef(currentMiddleSegment);
  middleSegRef.current = currentMiddleSegment;
  const endingSegRef = useRef(currentEndingSegment);
  endingSegRef.current = currentEndingSegment;

  const hasOpening = Boolean(branchingNarrative?.opening);
  const openingPersistedUri = extractPersistedPanelSource(
    branchingNarrative?.opening,
    branchingNarrative,
    'opening',
    'opening',
  )?.uri || '';
  const middlePersistedUri = extractPersistedPanelSource(
    currentMiddleSegment,
    branchingNarrative,
    'middle',
    firstChoiceMade || '',
  )?.uri || '';
  const endingPersistedUri = extractPersistedPanelSource(
    currentEndingSegment,
    branchingNarrative,
    'ending',
    secondChoiceMade || '',
  )?.uri || '';

  useEffect(() => {
    if (!hasOpening || !openingRef.current) return undefined;
    return resolveSegmentPanel('opening', 'opening', openingRef.current);
  }, [hasOpening, openingPersistedUri, resolveSegmentPanel]);

  useEffect(() => {
    if (!firstChoiceMade || !middleSegRef.current) return undefined;
    return resolveSegmentPanel('middle', firstChoiceMade, middleSegRef.current);
  }, [firstChoiceMade, middlePersistedUri, resolveSegmentPanel]);

  useEffect(() => {
    if (!secondChoiceMade || !hasRealEnding || !endingSegRef.current) return undefined;
    return resolveSegmentPanel('ending', secondChoiceMade, endingSegRef.current);
  }, [secondChoiceMade, hasRealEnding, endingPersistedUri, resolveSegmentPanel]);

  // Hydrate disk-cached panels for read-back history entries without live generation
  useEffect(() => {
    if (!Array.isArray(history) || history.length === 0) return undefined;
    let cancelled = false;

    const hydrateEntry = async (entry) => {
      if (!entry?.caseNumber) return;
      const entryFoilPresence =
        typeof entry.foilPresence === 'number' ? entry.foilPresence : foilPresence;
      const instant = comicPanelService.getInstantPanel({
        caseNumber: entry.caseNumber,
        pathKey: entry.pathKey || 'ROOT',
        nodeKey: entry.nodeKey || 'opening',
        panelKey: entry.panelKey || null,
        visualBeat: entry.visualBeat || null,
        chapter: entry.chapter || 1,
        foilPresence: entryFoilPresence,
        aspectRatio: '3:4',
      });
      if (instant?.isBundled || instant?.isLive) return;
      if (typeof comicPanelService.getOrGeneratePanel !== 'function') return;

      try {
        const hydrated = await comicPanelService.getOrGeneratePanel({
          caseNumber: entry.caseNumber,
          pathKey: entry.pathKey || 'ROOT',
          nodeKey: entry.nodeKey || 'opening',
          panelKey: entry.panelKey || null,
          visualBeat: entry.visualBeat || null,
          chapter: entry.chapter || 1,
          foilPresence: entryFoilPresence,
          aspectRatio: '3:4',
          allowGeneration: false,
        });
        if (!cancelled && hydrated?.isLive && hydrated?.source) {
          setHistoryPanels((prev) => ({
            ...prev,
            [entry.caseNumber]: {
              source: hydrated.source,
              caption: hydrated.visualBeat?.caption || entry.title || '',
            },
          }));
        }
      } catch (_e) { /* keep instant fallback */ }
    };

    history.forEach((entry) => { hydrateEntry(entry); });
    return () => { cancelled = true; };
  }, [history, foilPresence]);

  // Count visible anomalous phrases strictly across currently rendered beats using the exact
  // same per-paragraph loop as ProseBeat so anomalyProgress.total NEVER includes phantom clues!
  const anomalyProgress = useMemo(() => {
    const collectBeatPhrases = (beatText, beatDetails, targetSet) => {
      const paras = formatReadableParagraphs(beatText);
      for (const para of paras) {
        const segs = parseTextWithDetails(para, beatDetails);
        for (const s of segs) {
          if (s.type === 'tappable' && s.detail?.__fragment && s.detail?.phrase) {
            targetSet.add(s.detail.phrase);
          }
        }
      }
    };

    const openingPhrases = new Set();
    collectBeatPhrases(branchingNarrative?.opening?.text, branchingNarrative?.opening?.details, openingPhrases);
    let openingFound = 0;
    openingPhrases.forEach((p) => {
      if (effectiveRevealedDetails.has(p)) openingFound += 1;
    });

    const uniquePhrases = new Set(openingPhrases);
    if (firstChoiceMade && currentMiddleSegment) {
      collectBeatPhrases(currentMiddleSegment.response, currentMiddleSegment.details, uniquePhrases);
    }
    if (secondChoiceMade && hasRealEnding && currentEndingSegment) {
      collectBeatPhrases(currentEndingSegment.response, currentEndingSegment.details, uniquePhrases);
    }

    let found = 0;
    uniquePhrases.forEach((p) => {
      if (effectiveRevealedDetails.has(p)) found += 1;
    });
    return {
      found,
      total: uniquePhrases.size,
      openingFound,
      openingTotal: openingPhrases.size,
      firstChoiceMade: Boolean(firstChoiceMade),
    };
  }, [
    branchingNarrative?.opening,
    currentMiddleSegment,
    currentEndingSegment,
    hasRealEnding,
    effectiveRevealedDetails,
    firstChoiceMade,
    secondChoiceMade,
  ]);

  useEffect(() => {
    onAnomalyProgress?.(anomalyProgress);
  }, [anomalyProgress, onAnomalyProgress]);

  // Fire onComplete once the player reaches a real closing beat
  const onCompleteCalledRef = useRef(false);
  useEffect(() => {
    if (
      onComplete &&
      !onCompleteCalledRef.current &&
      secondChoiceMade &&
      hasRealEnding
    ) {
      onCompleteCalledRef.current = true;
      onComplete({
        path: secondChoiceMade,
        firstChoice: firstChoiceMade,
        secondChoice: secondChoiceMade,
        evidence: collectedEvidence,
      });
    }
  }, [onComplete, secondChoiceMade, firstChoiceMade, hasRealEnding, collectedEvidence]);

  const chapterIssueTag = useMemo(() => {
    const ch = String(chapter || 1).padStart(2, '0');
    const letter = String(caseNumber || '001A').slice(3, 4) || 'A';
    return `ISSUE ${ch} · CASE ${ch}${letter}`;
  }, [chapter, caseNumber]);

  const openingPanel = segmentPanels.opening || {};
  const openingBeat = openingPanel.visualBeat || normalizeVisualBeat(branchingNarrative?.opening?.visualBeat);
  const middlePanel = segmentPanels.middle || {};
  const middleBeat = middlePanel.visualBeat || normalizeVisualBeat(currentMiddleSegment?.visualBeat);
  const endingPanel = segmentPanels.ending || {};
  const endingBeat = endingPanel.visualBeat || normalizeVisualBeat(currentEndingSegment?.visualBeat);

  // Location-aware smart fallback art for dynamic chapters (001B, 001C, ...) so
  // consecutive scenes always display strictly distinct, keyword-matched noir illustrations.
  const openingIsFallback = Boolean(!openingPanel.isBundled && !openingPanel.isLive);
  const openingSmartArt = useMemo(() => {
    if (!openingIsFallback) return null;
    return resolveLocationFallbackArt({
      caption: openingBeat.caption,
      issueTag: `${chapterIssueTag} · SCENE I`,
      sceneText: branchingNarrative?.opening?.text || '',
      locationHint: openingBeat.locationKey,
      sceneIndex: 0,
      excludeLocationKeys: [],
    });
  }, [
    openingIsFallback,
    openingBeat.caption,
    openingBeat.locationKey,
    chapterIssueTag,
    branchingNarrative?.opening?.text,
  ]);

  const middleExcludeKeys = useMemo(() => {
    const used = openingSmartArt?.locationKey || (!openingPanel.isBundled ? openingBeat.locationKey : null);
    return used ? [used] : [];
  }, [openingSmartArt?.locationKey, openingPanel.isBundled, openingBeat.locationKey]);
  const middleIsFallback = Boolean(!middlePanel.isBundled && !middlePanel.isLive);
  const middleSmartArt = useMemo(() => {
    if (!currentMiddleSegment || !middleIsFallback) return null;
    return resolveLocationFallbackArt({
      caption: middleBeat.caption,
      issueTag: `${chapterIssueTag} · SCENE II`,
      sceneText: currentMiddleSegment?.response || '',
      locationHint: middleBeat.locationKey,
      sceneIndex: 1,
      excludeLocationKeys: middleExcludeKeys,
    });
  }, [
    currentMiddleSegment,
    middleIsFallback,
    middleBeat.caption,
    middleBeat.locationKey,
    chapterIssueTag,
    middleExcludeKeys,
  ]);

  const endingExcludeKeys = useMemo(() => {
    const keys = [...middleExcludeKeys];
    const midKey = middleSmartArt?.locationKey || (!middlePanel.isBundled ? middleBeat.locationKey : null);
    if (midKey && !keys.includes(midKey)) keys.push(midKey);
    return keys;
  }, [middleExcludeKeys, middleSmartArt?.locationKey, middlePanel.isBundled, middleBeat.locationKey]);
  const endingIsFallback = Boolean(!endingPanel.isBundled && !endingPanel.isLive);
  const endingSmartArt = useMemo(() => {
    if (!currentEndingSegment || !hasRealEnding || !endingIsFallback) return null;
    return resolveLocationFallbackArt({
      caption: endingBeat.caption,
      issueTag: `${chapterIssueTag} · SCENE III`,
      sceneText: currentEndingSegment?.response || '',
      locationHint: endingBeat.locationKey,
      sceneIndex: 2,
      excludeLocationKeys: endingExcludeKeys,
    });
  }, [
    currentEndingSegment,
    hasRealEnding,
    endingIsFallback,
    endingBeat.caption,
    endingBeat.locationKey,
    chapterIssueTag,
    endingExcludeKeys,
  ]);

  const segmentOffsetsRef = useRef({ opening: null, middle: null, ending: null });
  const paragraphOffsetsRef = useRef({ opening: {}, middle: {}, ending: {} });

  const handleOpeningParaLayout = useCallback((pIdx, y) => {
    paragraphOffsetsRef.current.opening[pIdx] = y;
  }, []);
  const handleMiddleParaLayout = useCallback((pIdx, y) => {
    paragraphOffsetsRef.current.middle[pIdx] = y;
  }, []);
  const handleEndingParaLayout = useCallback((pIdx, y) => {
    paragraphOffsetsRef.current.ending[pIdx] = y;
  }, []);

  const handleJumpToUncollected = useCallback((stage) => {
    if (typeof onJumpToUncollectedClue !== 'function') return;
    const findFirstUnpinnedParaIdx = (beatText, beatDetails) => {
      const paras = formatReadableParagraphs(beatText);
      for (let i = 0; i < paras.length; i += 1) {
        const segs = parseTextWithDetails(paras[i], beatDetails);
        for (const s of segs) {
          if (
            s.type === 'tappable'
            && s.detail?.__fragment
            && s.detail?.phrase
            && !effectiveRevealedDetails.has(s.detail.phrase)
          ) {
            return i;
          }
        }
      }
      return -1;
    };

    const openingParaIdx = findFirstUnpinnedParaIdx(
      branchingNarrative?.opening?.text,
      branchingNarrative?.opening?.details,
    );
    const middleParaIdx = firstChoiceMade && currentMiddleSegment
      ? findFirstUnpinnedParaIdx(currentMiddleSegment.response, currentMiddleSegment.details)
      : -1;
    const endingParaIdx = secondChoiceMade && hasRealEnding && currentEndingSegment
      ? findFirstUnpinnedParaIdx(currentEndingSegment.response, currentEndingSegment.details)
      : -1;

    let targetSegment = 'opening';
    let targetParaIdx = openingParaIdx;
    if (stage === 'ending') {
      if (endingParaIdx >= 0) {
        targetSegment = 'ending';
        targetParaIdx = endingParaIdx;
      } else if (middleParaIdx >= 0) {
        targetSegment = 'middle';
        targetParaIdx = middleParaIdx;
      } else if (openingParaIdx >= 0) {
        targetSegment = 'opening';
        targetParaIdx = openingParaIdx;
      }
    } else if (stage === 'second') {
      if (middleParaIdx >= 0) {
        targetSegment = 'middle';
        targetParaIdx = middleParaIdx;
      } else if (openingParaIdx >= 0) {
        targetSegment = 'opening';
        targetParaIdx = openingParaIdx;
      } else {
        targetSegment = 'middle';
        targetParaIdx = 0;
      }
    }

    const segY = segmentOffsetsRef.current[targetSegment];
    const paraMap = paragraphOffsetsRef.current[targetSegment] || {};
    const paraY = targetParaIdx >= 0 && typeof paraMap[targetParaIdx] === 'number'
      ? paraMap[targetParaIdx]
      : 0;
    if (typeof segY === 'number' && Number.isFinite(segY)) {
      onJumpToUncollectedClue({
        stage,
        targetSegment,
        paragraphIndex: Math.max(0, targetParaIdx),
        segmentY: segY + paraY,
      });
    } else {
      onJumpToUncollectedClue(stage);
    }
  }, [
    onJumpToUncollectedClue,
    branchingNarrative?.opening?.text,
    branchingNarrative?.opening?.details,
    firstChoiceMade,
    secondChoiceMade,
    hasRealEnding,
    currentMiddleSegment,
    currentEndingSegment,
    effectiveRevealedDetails,
  ]);

  const handleDetailTap = useCallback((detail) => {
    const kindKey = String(detail.kind || 'phenomenon').toLowerCase();
    let overflowTool = null;
    let toolMaxed = false;
    let allClueToolsFull = false;
    let bonusRelayFromClues = false;
    let isFirstBonusRelayClue = false;
    let isFullDossierBonus = false;
    let isFinalSceneOpen = Boolean(secondChoiceMade);
    let remainingForDossier = 0;
    let fullDossierBonusTool = null;
    let capForTool = toolClueCap;

    if (detail.isFragment) {
      if (typeof resolveClueToolFeedback === 'function') {
        const fb = resolveClueToolFeedback(detail) || {};
        overflowTool = fb.overflowTool || null;
        toolMaxed = Boolean(fb.toolMaxed);
        allClueToolsFull = Boolean(fb.allClueToolsFull);
        bonusRelayFromClues = Boolean(fb.bonusRelayFromClues);
        isFirstBonusRelayClue = Boolean(fb.isFirstBonusRelayClue);
        isFullDossierBonus = Boolean(fb.isFullDossierBonus);
        if (typeof fb.isFinalSceneOpen === 'boolean') {
          isFinalSceneOpen = fb.isFinalSceneOpen;
        }
        remainingForDossier = Number.isFinite(Number(fb.remainingForDossier))
          ? Math.max(0, Number(fb.remainingForDossier))
          : 0;
        fullDossierBonusTool = fb.fullDossierBonusTool || null;
        if (Number.isFinite(Number(fb.capForTool)) && Number(fb.capForTool) > 0) {
          capForTool = Number(fb.capForTool);
        }
      } else {
        const priorKindCount = clueKindCounts && typeof clueKindCounts[kindKey] === 'number'
          ? clueKindCounts[kindKey]
          : (localPinnedKindCountsRef.current[kindKey] || 0);
        toolMaxed = priorKindCount >= toolClueCap;
      }
    }

    const isTheoryPart = String(caseNumber || '').replace(/[-\s]/g, '').toUpperCase().endsWith('C');
    const isFirstPinnedClue = Boolean(
      detail.isFragment
      && !detail.isRevealed
      && anomalyProgress.found === 0,
    );
    emitObservation({
      ...detail,
      isTheoryPart,
      isFirstPinnedClue,
      overflowTool,
      toolMaxed,
      allClueToolsFull,
      bonusRelayFromClues,
      isFirstBonusRelayClue,
      isFullDossierBonus,
      isFinalSceneOpen,
      remainingForDossier,
      fullDossierBonusTool,
      capForTool,
    });
    if (!detail.isRevealed) {
      setRevealedDetails((prev) => new Set(prev).add(detail.phrase));
      if (detail.isFragment) {
        if (Object.prototype.hasOwnProperty.call(localPinnedKindCountsRef.current, kindKey)) {
          localPinnedKindCountsRef.current[kindKey] += 1;
        }
        hapticSuccess();
        audio?.playSelect?.();
        onExamineFragment?.({
          label: detail.evidenceCard || detail.phrase,
          kind: detail.kind,
          detail: detail.note,
          phrase: detail.phrase,
        });
      } else if (detail.evidenceCard) {
        audio?.playSelect?.();
        const newEvidence = { label: detail.evidenceCard, phrase: detail.phrase, note: detail.note };
        setCollectedEvidence((prev) => [...prev, newEvidence]);
        onEvidenceCollected?.(newEvidence);
      }
    }
  }, [caseNumber, anomalyProgress.found, resolveClueToolFeedback, clueKindCounts, toolClueCap, emitObservation, onEvidenceCollected, onExamineFragment, audio]);

  const handleFirstChoice = useCallback((option, idx = 0, approachKey = null) => {
    audio?.playPageFlip?.();
    emitObservation(null);
    const resolvedApproach = approachKey || resolveChoiceBadge(option, idx, 'first', caseNumber).key;
    pendingRevealBeatRef.current = 'middle';
    setFirstChoiceMade(option.key);
    onFirstChoice?.(option.key, resolvedApproach);
    onBeatRevealed?.({ beatType: 'middle', segmentY: segmentOffsetsRef.current.middle });
  }, [audio, emitObservation, caseNumber, onFirstChoice, onBeatRevealed]);

  const handleSecondChoice = useCallback((option, idx = 0, prepKey = null) => {
    audio?.playPageFlip?.();
    emitObservation(null);
    const normalized = normalizePathKey(firstChoiceMade, option.key);
    const resolvedPrep = prepKey || resolveChoiceBadge(option, idx, 'second', caseNumber).key;
    pendingRevealBeatRef.current = 'ending';
    setSecondChoiceMade(normalized);
    onSecondChoice?.({
      path: normalized,
      firstChoice: firstChoiceMade,
      secondChoice: normalized,
      secondPrep: resolvedPrep,
      rawSecondChoice: option?.key || null,
    });
    onBeatRevealed?.({ beatType: 'ending', segmentY: segmentOffsetsRef.current.ending });
  }, [audio, emitObservation, firstChoiceMade, normalizePathKey, caseNumber, onSecondChoice, onBeatRevealed]);

  const openPanelLightbox = useCallback((panelState, issueTag, smartArt = null) => {
    const resolvedSource = smartArt?.source || panelState?.source;
    if (!resolvedSource) return;
    const locKey = smartArt?.locationKey || panelState?.visualBeat?.locationKey;
    const locLabel = locKey ? LOCATION_ANCHORS[locKey]?.label || '' : '';
    setLightboxPanel({
      source: resolvedSource,
      caption: panelState?.visualBeat?.caption || '',
      issueTag: issueTag || chapterIssueTag,
      locationLabel: locLabel,
    });
  }, [chapterIssueTag]);

  const normalizeFirstKey = useCallback((o) => o?.key || '', []);
  const normalizeSecondKey = useCallback((o) => normalizePathKey(firstChoiceMade, o?.key), [firstChoiceMade, normalizePathKey]);

  const normCaseUpper = String(caseNumber || '').replace(/[-\s]/g, '').toUpperCase();
  const isTheoryPart = normCaseUpper.endsWith('C');
  const isCase001A = normCaseUpper === '001A';

  // Chapter-bespoke Scene 2 Field Intercept puzzle for Case 001B+ (NEVER Case 001A's Cold Wax/Silver Ink!)
  const fieldInterceptPuzzle = useMemo(() => {
    if (isCase001A || isTheoryPart || !currentMiddleSegment) return null;
    const rawClues = [
      ...(Array.isArray(currentMiddleSegment.details) ? currentMiddleSegment.details : []),
      ...(Array.isArray(branchingNarrative?.opening?.details) ? branchingNarrative.opening.details : []),
    ]
      .filter((d) => d && (d.evidenceCard || d.phrase))
      .map((d) => ({
        label: String(d.evidenceCard || d.phrase || '').trim(),
        phrase: String(d.phrase || '').trim(),
        kind: d.kind || 'symbol',
      }));
    const chapterInput = {
      id: `case_${normCaseUpper.toLowerCase()}`,
      caseNumber: normCaseUpper,
      title: chapterTitle || chapterIssueTag,
      clues: rawClues,
      scenes: [
        { text: branchingNarrative?.opening?.text || '' },
        { text: currentMiddleSegment.response || '' },
      ],
    };
    if (typeof underMapGrid?.buildFieldInterceptPuzzle === 'function') {
      return underMapGrid.buildFieldInterceptPuzzle(chapterInput);
    }
    // Deterministic rotated fallback matching exact Field Intercept schema (breach NE aiming West into (0,1))
    const labelA = rawClues[0]?.label?.slice(0, 14) || 'Field Trace';
    const labelB = rawClues[1]?.label?.slice(0, 14) || 'Seam Mark';
    return {
      id: `intercept_${normCaseUpper.toLowerCase()}`,
      title: 'FIELD INTERCEPT · 3×3',
      subtitle: 'Block Crimson Drift across 1 to bank +1 SIGNAL RELAY for this board.',
      gridSize: 3,
      anchors: {
        start: { r: 2, c: 1, label: labelA, glyph: 'A' },
        end: { r: 0, c: 0, label: labelB, glyph: 'A' },
      },
      barricades: [{ r: 2, c: 0 }, { r: 1, c: 2 }],
      breach: { r: 0, c: 2 },
      threatCells: [{ r: 0, c: 1, step: 1 }, { r: 0, c: 0, step: 2 }],
      rewardType: 'relay',
      rewardLabel: '+1 SIGNAL RELAY',
    };
  }, [isCase001A, isTheoryPart, currentMiddleSegment, branchingNarrative?.opening, normCaseUpper, chapterTitle, chapterIssueTag]);

  if (!branchingNarrative) {
    return (
      <View style={[styles.container, style]}>
        <Text style={styles.errorText}>No narrative content available</Text>
      </View>
    );
  }

  const showCueStrip = anomalyProgress.total > 0 && !(hideInitialCueStrip && anomalyProgress.found === 0);
  // Permanently mounted from t=0 at afterParagraphIndex={0} on Case 001A so scrollHeight NEVER jumps
  // mid-read and 100% of players see & drag the glowing 3x3 micro-grid within 45 seconds!
  const showScene1MicroMap = isCase001A && !initialChoice?.secondChoice;

  return (
    <View style={[styles.container, style]}>
      {/* Optional collapsible read-back history for multi-subchapter continuity */}
      {!hideHistoryStrip && Array.isArray(history) && history.length > 0 ? (
        <View style={styles.historyWrap}>
          <Pressable
            onPress={() => setHistoryOpen((v) => !v)}
            style={styles.historyToggle}
            accessibilityRole="button"
            accessibilityLabel={historyOpen ? 'Hide earlier scenes' : 'Show earlier scenes'}
          >
            <MaterialCommunityIcons
              name={historyOpen ? 'chevron-up' : 'history'}
              size={16}
              color={COLORS.textSecondary}
            />
            <Text style={styles.historyToggleText}>
              EARLIER IN THIS CASE · {history.length} SCENE{history.length === 1 ? '' : 'S'}
            </Text>
          </Pressable>
          {historyOpen ? (
            <View style={styles.historyList}>
              {history.map((entry, entryIdx) => {
                const instant = comicPanelService.getInstantPanel({
                  caseNumber: entry.caseNumber,
                  pathKey: entry.pathKey || 'ROOT',
                  nodeKey: entry.nodeKey || 'opening',
                  panelKey: entry.panelKey || null,
                  visualBeat: entry.visualBeat || null,
                  chapter: entry.chapter || 1,
                });
                const hp = historyPanels[entry.caseNumber];
                const smartHistoryArt = !hp?.source && !instant?.isBundled && !instant?.isLive
                  ? resolveLocationFallbackArt({
                    caption: entry.title || '',
                    issueTag: `CASE ${entry.caseNumber}`,
                    sceneText: entry.text || '',
                    locationHint: entry.visualBeat?.locationKey || '',
                    sceneIndex: entryIdx,
                  })
                  : null;
                const thumbSource = hp?.source || smartHistoryArt?.source || instant?.source || null;
                return (
                  <View key={entry.caseNumber} style={styles.historyCard}>
                    <View style={styles.historyCardHead}>
                      {thumbSource ? (
                        <Pressable
                          onPress={() =>
                            setLightboxPanel({
                              source: thumbSource,
                              caption: hp?.caption || entry.title || '',
                              issueTag: `CASE ${entry.caseNumber}`,
                              locationLabel: 'ARCHIVE PANEL',
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={`Inspect earlier panel for ${entry.caseNumber}`}
                        >
                          <Image source={thumbSource} style={styles.historyThumb} contentFit="cover" />
                        </Pressable>
                      ) : null}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.historyStamp}>CASE {entry.caseNumber}</Text>
                        {entry.title ? <Text style={styles.historyTitle}>{entry.title}</Text> : null}
                      </View>
                    </View>
                    <Text style={styles.historyBody}>
                      {formatReadableParagraphs(entry.text).join('\n\n')}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* BEAT 1: OPENING PANEL + PROSE */}
      {(() => {
        const isCase001A = String(caseNumber || '').replace(/[-\s]/g, '').toUpperCase() === '001A';
        const resolvedOpeningSource = isCase001A ? ALABASTER_ASSETS.story_opening_airy : openingPanel.source;
        return (
          <ComicPanelCard
            source={resolvedOpeningSource}
            transparentFeather={isCase001A}
            caption={null}
            issueTag={`${chapterIssueTag} · SCENE I`}
            sceneText={branchingNarrative.opening?.text || ''}
            locationHint={openingBeat.locationKey}
            sceneIndex={0}
            isFallbackArt={isCase001A ? false : openingIsFallback}
            isLivePanel={Boolean(isCase001A || openingPanel.isLive || openingPanel.isBundled)}
            anomalyLevel={openingBeat.anomalyLevel}
            isInking={false}
            reducedMotion={reducedMotion}
            fullBleed
            showInspectHint={false}
            aspectRatio={1.24}
            onPress={() => openPanelLightbox(
              isCase001A ? { ...openingPanel, source: ALABASTER_ASSETS.story_opening_airy } : openingPanel,
              `${chapterIssueTag} · SCENE I`,
              openingSmartArt,
            )}
            accessibilityLabel={`Inspect ${chapterIssueTag} opening illustration`}
          />
        );
      })()}

      <View
        onLayout={(e) => {
          const y = e?.nativeEvent?.layout?.y;
          if (typeof y === 'number' && Number.isFinite(y)) {
            segmentOffsetsRef.current.opening = y;
          }
        }}
      >
        <ProseBeat
          text={displayedOpeningText}
          details={branchingNarrative.opening?.details}
          revealedDetails={effectiveRevealedDetails}
          onDetailTap={handleDetailTap}
          dropCap
          colorBlindMode={colorBlindMode}
          highContrast={highContrast}
          proseTextSize={proseTextSize}
          onParagraphLayout={handleOpeningParaLayout}
        />
      </View>

      {/* CHOICE 1 */}
      {branchingNarrative.firstChoice?.options?.length ? (
        <View
          onLayout={(e) => {
            const y = e?.nativeEvent?.layout?.y;
            if (typeof y === 'number' && Number.isFinite(y)) {
              segmentOffsetsRef.current.choice1 = y;
              onSegmentLayout?.('choice1', y);
            }
          }}
        >
          <DecisionBlock
            kicker="YOUR MOVE"
            prompt={branchingNarrative.firstChoice.prompt}
            options={branchingNarrative.firstChoice.options}
            selectedKey={firstChoiceMade}
            onSelect={handleFirstChoice}
            normalizeOptionKey={normalizeFirstKey}
            decisionStage="first"
            caseNumber={caseNumber}
            reducedMotion={reducedMotion}
          />
        </View>
      ) : null}

      {/* BEAT 2: MIDDLE PANEL + PROSE */}
      {currentMiddleSegment ? (
        <View
          onLayout={(e) => {
            const y = e?.nativeEvent?.layout?.y;
            if (typeof y === 'number' && Number.isFinite(y)) {
              segmentOffsetsRef.current.middle = y;
              onSegmentLayout?.('middle', y);
              if (pendingRevealBeatRef.current === 'middle') {
                pendingRevealBeatRef.current = null;
                const targetY = typeof segmentOffsetsRef.current.choice1 === 'number'
                  ? segmentOffsetsRef.current.choice1
                  : y;
                onBeatRevealed?.({ beatType: 'middle', segmentY: targetY });
              }
            }
          }}
        >
          <BeatFadeIn key={`mid-${firstChoiceMade}`} reducedMotion={reducedMotion}>
            <ComicPanelCard
              source={middlePanel.source}
              caption={null}
              issueTag={`${chapterIssueTag} · SCENE II`}
              sceneText={currentMiddleSegment.response || ''}
              locationHint={middleBeat.locationKey}
              sceneIndex={1}
              excludeLocationKeys={middleExcludeKeys}
              isFallbackArt={middleIsFallback}
              isLivePanel={Boolean(middlePanel.isLive || middlePanel.isBundled)}
              anomalyLevel={middleBeat.anomalyLevel}
              isInking={false}
              reducedMotion={reducedMotion}
              fullBleed
              showInspectHint={false}
              aspectRatio={1.08}
              onPress={() => openPanelLightbox(middlePanel, `${chapterIssueTag} · SCENE II`, middleSmartArt)}
              accessibilityLabel={`Inspect ${chapterIssueTag} scene two illustration`}
            />
            <ProseBeat
              text={currentMiddleSegment.response}
              details={currentMiddleSegment.details}
              revealedDetails={effectiveRevealedDetails}
              onDetailTap={handleDetailTap}
              colorBlindMode={colorBlindMode}
              highContrast={highContrast}
          proseTextSize={proseTextSize}
              onParagraphLayout={handleMiddleParaLayout}
            />
          </BeatFadeIn>
        </View>
      ) : null}

      {/* CHOICE 2 */}
      {currentMiddleSegment && currentSecondChoice?.options?.length ? (
        <View
          onLayout={(e) => {
            const y = e?.nativeEvent?.layout?.y;
            if (typeof y === 'number' && Number.isFinite(y)) {
              segmentOffsetsRef.current.choice2 = y;
              onSegmentLayout?.('choice2', y);
            }
          }}
        >
          <DecisionBlock
            kicker="THE TURN"
            prompt={currentSecondChoice.prompt}
            options={currentSecondChoice.options}
            selectedKey={secondChoiceMade}
            onSelect={handleSecondChoice}
            normalizeOptionKey={normalizeSecondKey}
            decisionStage="second"
            caseNumber={caseNumber}
            reducedMotion={reducedMotion}
          />
        </View>
      ) : null}

      {/* BEAT 3: ENDING PANEL + PROSE (or Lazy Layer-2 Loading/Retry) */}
      {secondChoiceMade ? (
        hasRealEnding ? (
          <View
            onLayout={(e) => {
              const y = e?.nativeEvent?.layout?.y;
              if (typeof y === 'number' && Number.isFinite(y)) {
                segmentOffsetsRef.current.ending = y;
                onSegmentLayout?.('ending', y);
                if (pendingRevealBeatRef.current === 'ending') {
                  pendingRevealBeatRef.current = null;
                  const targetY = typeof segmentOffsetsRef.current.choice2 === 'number'
                    ? segmentOffsetsRef.current.choice2
                    : y;
                  onBeatRevealed?.({ beatType: 'ending', segmentY: targetY });
                }
              }
            }}
          >
            <BeatFadeIn key={`end-${secondChoiceMade}`} reducedMotion={reducedMotion}>
              <ComicPanelCard
                source={endingPanel.source}
                caption={null}
                issueTag={`${chapterIssueTag} · SCENE III`}
                sceneText={currentEndingSegment.response || ''}
                locationHint={endingBeat.locationKey}
                sceneIndex={2}
                excludeLocationKeys={endingExcludeKeys}
                isFallbackArt={endingIsFallback}
                isLivePanel={Boolean(endingPanel.isLive || endingPanel.isBundled)}
                anomalyLevel={endingBeat.anomalyLevel}
                isInking={false}
                reducedMotion={reducedMotion}
                fullBleed
                showInspectHint={false}
                aspectRatio={1.08}
                onPress={() => openPanelLightbox(endingPanel, `${chapterIssueTag} · SCENE III`, endingSmartArt)}
                accessibilityLabel={`Inspect ${chapterIssueTag} closing illustration`}
              />
              <ProseBeat
                text={currentEndingSegment.response}
                details={currentEndingSegment.details}
                revealedDetails={effectiveRevealedDetails}
                onDetailTap={handleDetailTap}
                colorBlindMode={colorBlindMode}
                highContrast={highContrast}
          proseTextSize={proseTextSize}
                onParagraphLayout={handleEndingParaLayout}
              />
            </BeatFadeIn>
          </View>
        ) : (
          <View style={styles.loadingCard}>
            {secondChoiceLoading ? (
              <ActivityIndicator size="large" color={COLORS.amberLight} />
            ) : null}
            <Text style={styles.loadingKicker}>
              {secondChoiceLoading ? 'FOLLOWING THE THREAD…' : 'THE THREAD SLIPPED'}
            </Text>
            <Text style={styles.loadingBody}>
              {secondChoiceLoading
                ? 'Marden is answering your choice. The closing scene is being inked.'
                : (secondChoiceError || 'The closing pages did not arrive. Try pulling the thread again.')}
            </Text>
            {!secondChoiceLoading && typeof onRetrySecondChoice === 'function' ? (
              <Pressable
                style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.85 }]}
                onPress={() => onRetrySecondChoice(firstChoiceMade)}
                accessibilityRole="button"
                accessibilityLabel="Retry closing pages"
              >
                <Text style={styles.retryBtnText}>RETRY ENDING</Text>
              </Pressable>
            ) : null}
          </View>
        )
      ) : null}

      {/* Non-blocking clue observation toast (rendered inline when parent does not dock it externally) */}
      {typeof onObservationChange !== 'function' ? (
        <ObservationToast
          detail={activePopup}
          onDismiss={() => emitObservation(null)}
          reducedMotion={reducedMotion}
          fixedOnWeb
        />
      ) : null}

      {/* Fullscreen comic panel zoom lightbox */}
      <ComicPanelLightbox
        visible={Boolean(lightboxPanel?.source)}
        source={lightboxPanel?.source || null}
        caption={lightboxPanel?.caption || ''}
        issueTag={lightboxPanel?.issueTag || chapterIssueTag}
        locationLabel={lightboxPanel?.locationLabel || ''}
        reducedMotion={reducedMotion}
        onClose={() => setLightboxPanel(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  errorText: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    padding: 24,
  },
  historyWrap: {
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  historyToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.12)',
    paddingHorizontal: 14,
  },
  historyToggleText: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 1.6,
    color: COLORS.textSecondary,
  },
  historyList: {
    marginTop: 12,
    gap: 12,
  },
  historyCard: {
    backgroundColor: '#151210',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.1)',
    padding: 16,
    gap: 10,
  },
  historyCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  historyThumb: {
    width: 48,
    height: 48,
    borderRadius: 6,
  },
  historyStamp: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.6,
    color: COLORS.amberLight,
  },
  historyTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 16,
    color: COLORS.offWhite,
    marginTop: 2,
  },
  historyBody: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  cueStrip: {
    minHeight: 26,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 2,
  },
  cueText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.6,
    color: COLORS.underCyan,
  },
  cueTextSubtle: {
    opacity: 0.68,
  },
  cueTextDone: {
    color: COLORS.amberLight,
  },
  scene3UncollectedWrap: {
    paddingHorizontal: 20,
    paddingBottom: 6,
    alignItems: 'center',
  },
  proseWrap: {
    paddingHorizontal: 26,
    paddingTop: 14,
    paddingBottom: 24,
    gap: 14,
  },
  proseParagraph: {
    fontFamily: FONTS.secondary,
    fontSize: 18,
    lineHeight: 28,
    color: '#1C1916',
  },
  proseParagraphHighContrast: {
    color: '#0D0E10',
    fontSize: 19,
    lineHeight: 30,
  },
  dropCap: {
    fontFamily: FONTS.secondary,
    fontSize: 18,
    lineHeight: 28,
    color: '#1F2224',
  },
  inlinePhrase: {
    fontWeight: '400',
    textDecorationLine: 'underline',
    paddingVertical: 4,
    overflow: 'visible',
  },
  inlineNotePhrase: {
    fontWeight: '400',
    textDecorationLine: 'underline',
    paddingVertical: 4,
    overflow: 'visible',
  },
  inlinePhrasePinned: {
    fontStyle: 'normal',
  },
  inlineSlotWrap: {
    marginHorizontal: -20,
    marginVertical: 6,
  },
  decisionWrap: {
    paddingHorizontal: 24,
    paddingTop: 2,
    paddingBottom: 26,
  },
  decisionRuleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  decisionRule: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(31, 34, 36, 0.08)',
  },
  decisionKicker: {
    fontFamily: FONTS.primary,
    fontSize: 10.5,
    letterSpacing: 2.4,
    color: '#7A8085',
  },
  decisionPrompt: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 15,
    lineHeight: 20,
    color: '#7A7167',
    textAlign: 'center',
    marginBottom: 10,
  },
  decisionList: {
    gap: 13,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 54,
    paddingVertical: 15,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.06)',
    shadowColor: '#1F2224',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  choiceCardPressed: {
    backgroundColor: '#F3EDE1',
    transform: [{ translateY: 1 }],
  },
  choiceCardLocking: {
    backgroundColor: '#F7EFE0',
    borderColor: '#C89228',
    transform: [{ scale: 0.99 }],
  },
  choiceWaxDot: {
    width: 7.5,
    height: 7.5,
    borderRadius: 4,
    backgroundColor: '#B22A2A',
    flexShrink: 0,
  },
  choiceWaxDotEnd: {
    opacity: 1,
  },
  choiceTextCol: {
    flex: 1,
    gap: 2,
  },
  choiceCardText: {
    fontFamily: FONTS.secondary,
    fontSize: 17.5,
    lineHeight: 24,
    color: '#1F2224',
  },
  chosenWrap: {
    paddingHorizontal: 24,
    paddingBottom: 18,
  },
  chosenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: 16,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    shadowColor: '#1F2224',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  chosenKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1.8,
    color: '#B22A2A',
  },
  chosenLabel: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 15,
    color: '#1F2224',
    marginTop: 1,
  },
  loadingCard: {
    marginHorizontal: 24,
    marginVertical: 18,
    padding: 24,
    borderRadius: 16,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#1F2224',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  loadingKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.2,
    color: '#B5811F',
    marginTop: 4,
  },
  loadingBody: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    lineHeight: 22,
    color: '#525B63',
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 6,
    minHeight: 46,
    paddingHorizontal: 24,
    borderRadius: 999,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    letterSpacing: 1.4,
    color: '#1F2224',
  },
  obsDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 40,
    elevation: 18,
  },
  obsDockFixed: {
    position: 'fixed',
  },
  obsVellumCard: {
    width: '100%',
    maxWidth: 540,
    paddingHorizontal: 22,
    paddingTop: 15,
    paddingBottom: 18,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(31, 34, 36, 0.10)',
    shadowColor: '#1F2224',
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: -8 },
    elevation: 18,
    gap: 6,
    overflow: 'hidden',
  },
  obsVellumTopRule: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: '#B22A2A',
  },
  obsVellumKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  obsWaxPinDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#B22A2A',
  },
  obsWaxPinDotMuted: {
    backgroundColor: '#B5811F',
  },
  obsVellumKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.8,
    color: '#B22A2A',
  },
  obsVellumCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(31, 34, 36, 0.06)',
  },
  obsVellumTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 18,
    lineHeight: 24,
    color: '#1F2224',
  },
  obsVellumNote: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    lineHeight: 22,
    color: '#525B63',
  },
  obsCard: {
    width: '100%',
    maxWidth: 540,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 18,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    backgroundColor: '#141118',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.72,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 18,
  },
  obsCardNote: {
    backgroundColor: '#13161E',
    borderColor: 'rgba(203, 213, 225, 0.34)',
  },
  obsWhisperCard: {
    paddingTop: 10,
    paddingHorizontal: 14,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    gap: 4,
  },
  obsWhisperTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  obsWhisperMeta: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  obsWhisperKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1,
    color: '#CBD5E1',
    flexShrink: 0,
  },
  obsWhisperTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 12.5,
    color: COLORS.offWhite,
    flexShrink: 1,
  },
  obsWhisperCloseBtn: {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    flexShrink: 0,
  },
  obsFirstPinEffect: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 0.55,
    marginBottom: 2,
  },
  obsWhisperNote: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#E2E8F0',
  },
  obsScrollHint: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 0.4,
    color: COLORS.textMuted,
    marginTop: 2,
    opacity: 0.8,
  },
  obsTopRule: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  obsTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  obsToolPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  obsNotePill: {
    backgroundColor: 'rgba(226, 232, 240, 0.12)',
    borderColor: 'rgba(203, 213, 225, 0.36)',
  },
  obsKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.1,
    flexShrink: 1,
  },
  obsHeadingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 8,
  },
  obsTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 17,
    lineHeight: 22,
    color: COLORS.offWhite,
  },
  obsPhrase: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 13.5,
    lineHeight: 19,
  },
  obsNote: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  obsCloseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    flexShrink: 0,
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 230, 205, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.22)',
  },
  obsCloseText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 0.6,
    color: COLORS.offWhite,
  },
});
