import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ComicPanelCard from './ComicPanelCard';
import ComicPanelLightbox from './ComicPanelLightbox';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import { COLORS } from '../constants/colors';
import { useGame } from '../context/GameContext';
import { useAudioOptional } from '../context/AudioContext';
import { LOCATION_ANCHORS, normalizeVisualBeat } from '../data/visualBible';
import { comicPanelService } from '../services/ComicPanelService';
import * as haptics from '../utils/haptics';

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
  symbol: 'rgba(244, 201, 122, 0.16)',
  place: 'rgba(122, 217, 232, 0.16)',
  person: 'rgba(240, 138, 124, 0.16)',
  phenomenon: 'rgba(194, 166, 255, 0.16)',
};
const KIND_TINT_PINNED = {
  symbol: 'rgba(244, 201, 122, 0.24)',
  place: 'rgba(122, 217, 232, 0.24)',
  person: 'rgba(240, 138, 124, 0.24)',
  phenomenon: 'rgba(194, 166, 255, 0.24)',
};
const KIND_BADGE = {
  symbol: '◈',
  place: '◎',
  person: '▲',
  phenomenon: '✦',
};

const CHOICE_ACCENTS = [COLORS.amberLight, COLORS.underCyan, COLORS.coralBright];

// Parse narrative text for tappable phrases (longest match first, no overlaps)
function parseTextWithDetails(text, details) {
  if (!details || details.length === 0 || !text) {
    return [{ type: 'text', content: text || '' }];
  }

  const phrasePositions = [];
  const lowerText = text.toLowerCase();
  for (const detail of details) {
    if (!detail?.phrase) continue;
    const lowerPhrase = detail.phrase.toLowerCase();
    let startIndex = 0;

    while (true) {
      const pos = lowerText.indexOf(lowerPhrase, startIndex);
      if (pos === -1) break;
      phrasePositions.push({
        start: pos,
        end: pos + detail.phrase.length,
        detail,
        actualPhrase: text.substring(pos, pos + detail.phrase.length),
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

  const segments = [];
  let currentPos = 0;

  for (const pos of filtered) {
    if (pos.start > currentPos) {
      segments.push({ type: 'text', content: text.substring(currentPos, pos.start) });
    }
    segments.push({ type: 'tappable', content: pos.actualPhrase, detail: pos.detail });
    currentPos = pos.end;
  }

  if (currentPos < text.length) {
    segments.push({ type: 'text', content: text.substring(currentPos) });
  }

  return segments;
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

  const ink = KIND_COLOR[kind] || (isFragment ? COLORS.underViolet : COLORS.amberLight);
  const bg = isRevealed
    ? (KIND_TINT_PINNED[kind] || 'rgba(244, 201, 122, 0.2)')
    : (KIND_TINT[kind] || 'rgba(244, 201, 122, 0.12)');
  const prefix = isRevealed
    ? '✓ '
    : (isFragment && colorBlindMode ? `${KIND_BADGE[kind] || '✦'} ` : '');

  return (
    <Text
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`Examine ${kind || 'clue'}: ${phrase}`}
      style={[
        styles.inlinePhrase,
        {
          color: ink,
          backgroundColor: highContrast ? 'rgba(255,255,255,0.14)' : bg,
          textDecorationColor: ink,
          textDecorationStyle: isRevealed ? 'solid' : 'dotted',
        },
        Platform.OS === 'web' && { cursor: 'pointer' },
      ]}
    >
      {prefix}
      {phrase}
    </Text>
  );
});

const ProseBeat = React.memo(function ProseBeat({
  text,
  details,
  revealedDetails,
  onDetailTap,
  dropCap = false,
  colorBlindMode = false,
  highContrast = false,
}) {
  const paragraphs = useMemo(() => {
    if (!text) return [];
    return String(text)
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [text]);

  return (
    <View style={styles.proseWrap}>
      {paragraphs.map((para, pIdx) => {
        const segments = parseTextWithDetails(para, details);
        const showDropCap = dropCap && pIdx === 0;
        return (
          <Text
            key={pIdx}
            style={[
              styles.proseParagraph,
              highContrast && styles.proseParagraphHighContrast,
            ]}
          >
            {segments.map((seg, sIdx) => {
              if (seg.type === 'text') {
                if (showDropCap && sIdx === 0 && seg.content.length > 0) {
                  const ci = seg.content.search(/\S/);
                  if (ci !== -1) {
                    const pre = seg.content.slice(0, ci);
                    const cap = seg.content[ci];
                    const rest = seg.content.slice(ci + 1);
                    return (
                      <Text key={sIdx}>
                        {pre}
                        <Text style={styles.dropCap}>{cap}</Text>
                        {rest}
                      </Text>
                    );
                  }
                }
                return <Text key={sIdx}>{seg.content}</Text>;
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
        );
      })}
    </View>
  );
});

const BeatFadeIn = React.memo(function BeatFadeIn({ children, reducedMotion }) {
  const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(reducedMotion ? 0 : 12)).current;

  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return undefined;
    }
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [opacity, translateY, reducedMotion]);

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      {children}
    </Animated.View>
  );
});

const DecisionBlock = React.memo(function DecisionBlock({
  kicker,
  prompt,
  options,
  selectedKey,
  onSelect,
  normalizeOptionKey,
}) {
  const letters = ['A', 'B', 'C'];
  const chosen = useMemo(() => {
    if (!selectedKey || !Array.isArray(options)) return null;
    return options.find((o) => normalizeOptionKey(o) === selectedKey) || null;
  }, [selectedKey, options, normalizeOptionKey]);

  if (chosen) {
    const idx = Math.max(0, options.indexOf(chosen));
    const accent = CHOICE_ACCENTS[idx % CHOICE_ACCENTS.length];
    return (
      <View style={styles.chosenWrap}>
        <View style={[styles.chosenPill, { borderColor: `${accent}55` }]}>
          <View style={[styles.chosenBadge, { backgroundColor: accent }]}>
            <Text style={styles.chosenBadgeText}>{letters[idx] || '•'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.chosenKicker}>YOU CHOSE</Text>
            <Text style={styles.chosenLabel}>{chosen.label || chosen.title}</Text>
          </View>
          <MaterialCommunityIcons name="check-circle" size={18} color={accent} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.decisionWrap}>
      <View style={styles.decisionRuleRow}>
        <View style={styles.decisionRule} />
        <Text style={styles.decisionKicker}>{kicker}</Text>
        <View style={styles.decisionRule} />
      </View>
      {prompt ? <Text style={styles.decisionPrompt}>{prompt}</Text> : null}
      <View style={styles.decisionList}>
        {(options || []).map((option, idx) => {
          const accent = CHOICE_ACCENTS[idx % CHOICE_ACCENTS.length];
          const labelText = option.label || option.title || `Option ${letters[idx] || idx + 1}`;
          return (
            <Pressable
              key={option.key || idx}
              onPress={() => {
                hapticMedium();
                onSelect(option);
              }}
              style={({ pressed }) => [
                styles.choiceCard,
                { borderLeftColor: accent },
                pressed && styles.choiceCardPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Choice ${letters[idx] || idx + 1}: ${labelText}`}
            >
              <View style={[styles.choiceLetterBadge, { borderColor: `${accent}66`, backgroundColor: `${accent}18` }]}>
                <Text style={[styles.choiceLetterText, { color: accent }]}>{letters[idx] || idx + 1}</Text>
              </View>
              <Text style={styles.choiceCardText}>{labelText}</Text>
              <MaterialCommunityIcons name="chevron-right" size={20} color={COLORS.textMuted} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

const ObservationModal = React.memo(function ObservationModal({ detail, onDismiss, reducedMotion }) {
  const accent = KIND_COLOR[detail?.kind] || COLORS.amberLight;
  return (
    <Modal
      visible={Boolean(detail)}
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onDismiss}
    >
      <Pressable style={styles.obsBackdrop} onPress={onDismiss}>
        {detail ? (
          <View
            style={[styles.obsSheet, { borderColor: `${accent}55` }]}
            onStartShouldSetResponder={() => true}
            accessibilityViewIsModal
            accessibilityRole="alert"
          >
            <View style={[styles.obsTopRule, { backgroundColor: accent }]} />
            <View style={styles.obsHeader}>
              <Text style={[styles.obsKicker, { color: accent }]}>
                {detail.isFragment
                  ? `◆ ${String(detail.kind || 'anomaly').toUpperCase()} · PINNED TO UNDER-MAP`
                  : '◆ DETECTIVE NOTE'}
              </Text>
              {detail.evidenceCard ? (
                <Text style={styles.obsTitle}>{detail.evidenceCard}</Text>
              ) : null}
            </View>
            <Text style={styles.obsPhrase}>“{detail.phrase}”</Text>
            {detail.note ? <Text style={styles.obsNote}>{detail.note}</Text> : null}
            <Pressable
              onPress={onDismiss}
              style={styles.obsCloseBtn}
              accessibilityRole="button"
              accessibilityLabel="Close clue note"
            >
              <Text style={styles.obsCloseText}>Continue reading</Text>
            </Pressable>
          </View>
        ) : null}
      </Pressable>
    </Modal>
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
  onBeatRevealed,
  initialChoice,
  style,
  secondChoiceLoading = false,
  secondChoiceError = null,
  onRetrySecondChoice = null,
  history = [],
}) {
  const { progress } = useGame();
  const reducedMotion = !!progress?.settings?.reducedMotion;
  const colorBlindMode = Boolean(
    progress?.settings?.colorBlindMode || progress?.settings?.colorblindMode,
  );
  const highContrast = Boolean(progress?.settings?.highContrast);
  const audio = useAudioOptional?.();

  const [firstChoiceMade, setFirstChoiceMade] = useState(null);
  const [secondChoiceMade, setSecondChoiceMade] = useState(null);
  const [revealedDetails, setRevealedDetails] = useState(() => new Set());
  const [collectedEvidence, setCollectedEvidence] = useState([]);
  const [activePopup, setActivePopup] = useState(null);
  const [lightboxPanel, setLightboxPanel] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Live comic panels keyed by segment ('opening' | 'middle' | 'ending')
  const [segmentPanels, setSegmentPanels] = useState({});
  // Hydrated disk-cached panels for read-back history entries
  const [historyPanels, setHistoryPanels] = useState({});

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
    const initialSecondRaw = initialChoice.secondChoice || initialChoice.path || '';
    const normalizedSecond = normalizePathKey(initialFirst, initialSecondRaw);
    const inferredFirst = initialFirst || (normalizedSecond ? normalizedSecond.split('-')[0] : '');

    if (!inferredFirst || !normalizedSecond) return;
    if (!firstChoiceMade) setFirstChoiceMade(inferredFirst);
    if (!secondChoiceMade) setSecondChoiceMade(normalizedSecond);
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

  // Just-in-time panel resolver (instant bundled/fallback -> live Nano Banana 3)
  const resolveSegmentPanel = useCallback((segmentId, nodeKey, segmentObj) => {
    const visualBeat = normalizeVisualBeat(segmentObj?.visualBeat);
    const panelKey = segmentObj?.panelKey || null;
    const instant = comicPanelService.getInstantPanel({
      caseNumber,
      pathKey,
      nodeKey,
      panelKey,
      visualBeat,
    });

    const needsLive = !instant.isBundled && !instant.isLive;
    setSegmentPanels((prev) => ({
      ...prev,
      [segmentId]: {
        source: instant.source,
        visualBeat,
        isInking: needsLive,
        isLive: instant.isLive,
        nodeKey,
      },
    }));

    if (!needsLive) return () => {};

    let cancelled = false;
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
        if (cancelled) return;
        setSegmentPanels((prev) => ({
          ...prev,
          [segmentId]: {
            source: res?.source || instant.source,
            visualBeat: res?.visualBeat || visualBeat,
            isInking: false,
            isLive: Boolean(res?.isLive),
            nodeKey,
          },
        }));
      })
      .catch(() => {
        if (cancelled) return;
        setSegmentPanels((prev) => ({
          ...prev,
          [segmentId]: {
            source: instant.source,
            visualBeat,
            isInking: false,
            isLive: false,
            nodeKey,
          },
        }));
      });

    return () => { cancelled = true; };
  }, [caseNumber, pathKey, chapter, foilPresence]);

  useEffect(() => {
    if (!branchingNarrative?.opening) return undefined;
    return resolveSegmentPanel('opening', 'opening', branchingNarrative.opening);
  }, [branchingNarrative?.opening, resolveSegmentPanel]);

  useEffect(() => {
    if (!firstChoiceMade || !currentMiddleSegment) return undefined;
    return resolveSegmentPanel('middle', firstChoiceMade, currentMiddleSegment);
  }, [firstChoiceMade, currentMiddleSegment, resolveSegmentPanel]);

  useEffect(() => {
    if (!secondChoiceMade || !currentEndingSegment || !hasRealEnding) return undefined;
    return resolveSegmentPanel('ending', secondChoiceMade, currentEndingSegment);
  }, [secondChoiceMade, currentEndingSegment, hasRealEnding, resolveSegmentPanel]);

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

  // Count visible anomalous phrases across currently revealed beats for the live top-bar clue badge
  const anomalyProgress = useMemo(() => {
    const activeBeats = [
      { text: branchingNarrative?.opening?.text, details: branchingNarrative?.opening?.details },
      currentMiddleSegment
        ? { text: currentMiddleSegment.response, details: currentMiddleSegment.details }
        : null,
      hasRealEnding && currentEndingSegment
        ? { text: currentEndingSegment.response, details: currentEndingSegment.details }
        : null,
    ].filter(Boolean);

    const uniquePhrases = new Set();
    for (const beat of activeBeats) {
      const segs = parseTextWithDetails(beat.text, beat.details);
      for (const s of segs) {
        if (s.type === 'tappable' && s.detail?.__fragment && s.detail?.phrase) {
          uniquePhrases.add(s.detail.phrase);
        }
      }
    }
    let found = 0;
    uniquePhrases.forEach((p) => {
      if (revealedDetails.has(p)) found += 1;
    });
    return { found, total: uniquePhrases.size };
  }, [branchingNarrative?.opening, currentMiddleSegment, currentEndingSegment, hasRealEnding, revealedDetails]);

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

  const handleDetailTap = useCallback((detail) => {
    setActivePopup(detail);
    if (!detail.isRevealed) {
      setRevealedDetails((prev) => new Set(prev).add(detail.phrase));
      if (detail.isFragment) {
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
  }, [onEvidenceCollected, onExamineFragment, audio]);

  const handleFirstChoice = useCallback((option) => {
    audio?.playPageFlip?.();
    setFirstChoiceMade(option.key);
    onFirstChoice?.(option.key);
    onBeatRevealed?.('middle');
  }, [audio, onFirstChoice, onBeatRevealed]);

  const handleSecondChoice = useCallback((option) => {
    audio?.playPageFlip?.();
    const normalized = normalizePathKey(firstChoiceMade, option.key);
    setSecondChoiceMade(normalized);
    onSecondChoice?.({
      path: normalized,
      firstChoice: firstChoiceMade,
      secondChoice: normalized,
      rawSecondChoice: option?.key || null,
    });
    onBeatRevealed?.('ending');
  }, [audio, firstChoiceMade, normalizePathKey, onSecondChoice, onBeatRevealed]);

  const openPanelLightbox = useCallback((panelState, issueTag) => {
    if (!panelState?.source) return;
    const locKey = panelState.visualBeat?.locationKey;
    const locLabel = locKey ? LOCATION_ANCHORS[locKey]?.label || '' : '';
    setLightboxPanel({
      source: panelState.source,
      caption: panelState.visualBeat?.caption || '',
      issueTag: issueTag || chapterIssueTag,
      locationLabel: locLabel,
    });
  }, [chapterIssueTag]);

  const normalizeFirstKey = useCallback((o) => o?.key || '', []);
  const normalizeSecondKey = useCallback((o) => normalizePathKey(firstChoiceMade, o?.key), [firstChoiceMade, normalizePathKey]);

  if (!branchingNarrative) {
    return (
      <View style={[styles.container, style]}>
        <Text style={styles.errorText}>No narrative content available</Text>
      </View>
    );
  }

  const openingPanel = segmentPanels.opening || {};
  const openingBeat = openingPanel.visualBeat || normalizeVisualBeat(branchingNarrative.opening?.visualBeat);
  const middlePanel = segmentPanels.middle || {};
  const middleBeat = middlePanel.visualBeat || normalizeVisualBeat(currentMiddleSegment?.visualBeat);
  const endingPanel = segmentPanels.ending || {};
  const endingBeat = endingPanel.visualBeat || normalizeVisualBeat(currentEndingSegment?.visualBeat);

  return (
    <View style={[styles.container, style]}>
      {/* Optional collapsible read-back history for multi-subchapter continuity */}
      {Array.isArray(history) && history.length > 0 ? (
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
              {history.map((entry) => {
                const instant = comicPanelService.getInstantPanel({
                  caseNumber: entry.caseNumber,
                  pathKey: entry.pathKey || 'ROOT',
                  nodeKey: entry.nodeKey || 'opening',
                  panelKey: entry.panelKey || null,
                  visualBeat: entry.visualBeat || null,
                  chapter: entry.chapter || 1,
                });
                const hp = historyPanels[entry.caseNumber];
                const thumbSource = hp?.source || instant?.source || null;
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
                    <Text style={styles.historyBody}>{entry.text}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* BEAT 1: OPENING PANEL + PROSE */}
      <ComicPanelCard
        source={openingPanel.source}
        caption={openingBeat.caption}
        issueTag={`${chapterIssueTag} · SCENE I`}
        anomalyLevel={openingBeat.anomalyLevel}
        isInking={Boolean(openingPanel.isInking)}
        reducedMotion={reducedMotion}
        fullBleed
        showInspectHint
        aspectRatio={4 / 3}
        onPress={() => openPanelLightbox(openingPanel, `${chapterIssueTag} · SCENE I`)}
        accessibilityLabel={`Inspect ${chapterIssueTag} opening illustration`}
      />

      {/* Diegetic one-line discovery cue (auto-quietens once player pins a clue) */}
      {anomalyProgress.total > 0 ? (
        <View style={styles.cueStrip}>
          <Text style={[styles.cueText, anomalyProgress.found >= anomalyProgress.total && styles.cueTextDone]}>
            {anomalyProgress.found === 0
              ? '◆ Tap glowing phrases below to pin clues to your Under-Map'
              : anomalyProgress.found >= anomalyProgress.total
                ? `✦ All ${anomalyProgress.total} clues pinned in this scene`
                : `◆ ${anomalyProgress.found} of ${anomalyProgress.total} clues pinned`}
          </Text>
        </View>
      ) : null}

      <ProseBeat
        text={branchingNarrative.opening?.text}
        details={branchingNarrative.opening?.details}
        revealedDetails={revealedDetails}
        onDetailTap={handleDetailTap}
        dropCap
        colorBlindMode={colorBlindMode}
        highContrast={highContrast}
      />

      {/* CHOICE 1 */}
      {branchingNarrative.firstChoice?.options?.length ? (
        <DecisionBlock
          kicker="YOUR MOVE"
          prompt={branchingNarrative.firstChoice.prompt}
          options={branchingNarrative.firstChoice.options}
          selectedKey={firstChoiceMade}
          onSelect={handleFirstChoice}
          normalizeOptionKey={normalizeFirstKey}
        />
      ) : null}

      {/* BEAT 2: MIDDLE PANEL + PROSE */}
      {currentMiddleSegment ? (
        <BeatFadeIn reducedMotion={reducedMotion}>
          <ComicPanelCard
            source={middlePanel.source}
            caption={middleBeat.caption}
            issueTag={`${chapterIssueTag} · SCENE II`}
            anomalyLevel={middleBeat.anomalyLevel}
            isInking={Boolean(middlePanel.isInking)}
            reducedMotion={reducedMotion}
            fullBleed
            showInspectHint
            aspectRatio={4 / 3}
            onPress={() => openPanelLightbox(middlePanel, `${chapterIssueTag} · SCENE II`)}
            accessibilityLabel={`Inspect ${chapterIssueTag} scene two illustration`}
          />
          <ProseBeat
            text={currentMiddleSegment.response}
            details={currentMiddleSegment.details}
            revealedDetails={revealedDetails}
            onDetailTap={handleDetailTap}
            colorBlindMode={colorBlindMode}
            highContrast={highContrast}
          />
        </BeatFadeIn>
      ) : null}

      {/* CHOICE 2 */}
      {currentMiddleSegment && currentSecondChoice?.options?.length ? (
        <DecisionBlock
          kicker="THE TURN"
          prompt={currentSecondChoice.prompt}
          options={currentSecondChoice.options}
          selectedKey={secondChoiceMade}
          onSelect={handleSecondChoice}
          normalizeOptionKey={normalizeSecondKey}
        />
      ) : null}

      {/* BEAT 3: ENDING PANEL + PROSE (or Lazy Layer-2 Loading/Retry) */}
      {secondChoiceMade ? (
        hasRealEnding ? (
          <BeatFadeIn reducedMotion={reducedMotion}>
            <ComicPanelCard
              source={endingPanel.source}
              caption={endingBeat.caption}
              issueTag={`${chapterIssueTag} · SCENE III`}
              anomalyLevel={endingBeat.anomalyLevel}
              isInking={Boolean(endingPanel.isInking)}
              reducedMotion={reducedMotion}
              fullBleed
              showInspectHint
              aspectRatio={4 / 3}
              onPress={() => openPanelLightbox(endingPanel, `${chapterIssueTag} · SCENE III`)}
              accessibilityLabel={`Inspect ${chapterIssueTag} closing illustration`}
            />
            <ProseBeat
              text={currentEndingSegment.response}
              details={currentEndingSegment.details}
              revealedDetails={revealedDetails}
              onDetailTap={handleDetailTap}
              colorBlindMode={colorBlindMode}
              highContrast={highContrast}
            />
          </BeatFadeIn>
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

      {/* Clue observation bottom sheet */}
      <ObservationModal
        detail={activePopup}
        onDismiss={() => setActivePopup(null)}
        reducedMotion={reducedMotion}
      />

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
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 2,
  },
  cueText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.6,
    color: COLORS.underCyan,
  },
  cueTextDone: {
    color: COLORS.amberLight,
  },
  proseWrap: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 24,
    gap: 16,
  },
  proseParagraph: {
    fontFamily: FONTS.primary,
    fontSize: 17,
    lineHeight: 28,
    color: '#EFE6D8',
  },
  proseParagraphHighContrast: {
    color: '#FFFFFF',
    fontSize: 18,
    lineHeight: 30,
  },
  dropCap: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 32,
    lineHeight: 34,
    color: COLORS.amberLight,
  },
  inlinePhrase: {
    fontWeight: '600',
    textDecorationLine: 'underline',
    borderRadius: 4,
  },
  decisionWrap: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 28,
  },
  decisionRuleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  decisionRule: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(245, 230, 205, 0.14)',
  },
  decisionKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.4,
    color: COLORS.amberLight,
  },
  decisionPrompt: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 21,
    lineHeight: 27,
    color: COLORS.offWhite,
    textAlign: 'center',
    marginBottom: 16,
  },
  decisionList: {
    gap: 10,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#181411',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.12)',
    borderLeftWidth: 4,
  },
  choiceCardPressed: {
    backgroundColor: '#221C17',
    transform: [{ scale: 0.99 }],
  },
  choiceLetterBadge: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  choiceLetterText: {
    fontFamily: FONTS.monoBold,
    fontSize: 13,
  },
  choiceCardText: {
    flex: 1,
    fontFamily: FONTS.primarySemiBold,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.offWhite,
  },
  chosenWrap: {
    paddingHorizontal: 20,
    paddingBottom: 18,
  },
  chosenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
  },
  chosenBadge: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chosenBadgeText: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    color: '#120D0A',
  },
  chosenKicker: {
    fontFamily: FONTS.mono,
    fontSize: 9.5,
    letterSpacing: 1.8,
    color: COLORS.textMuted,
  },
  chosenLabel: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 14,
    color: COLORS.offWhite,
    marginTop: 1,
  },
  loadingCard: {
    marginHorizontal: 20,
    marginVertical: 18,
    padding: 24,
    borderRadius: 14,
    backgroundColor: '#161210',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.24)',
    alignItems: 'center',
    gap: 10,
  },
  loadingKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 2.2,
    color: COLORS.amberLight,
    marginTop: 4,
  },
  loadingBody: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 6,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 10,
    backgroundColor: COLORS.amberLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    letterSpacing: 1.6,
    color: '#180D08',
  },
  obsBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 5, 8, 0.72)',
    justifyContent: 'flex-end',
  },
  obsSheet: {
    margin: 14,
    marginBottom: 24,
    padding: 22,
    borderRadius: 20,
    backgroundColor: '#16121A',
    borderWidth: 1,
    overflow: 'hidden',
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
  },
  obsTopRule: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  obsHeader: {
    gap: 4,
    marginTop: 4,
  },
  obsKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.8,
  },
  obsTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 22,
    lineHeight: 27,
    color: COLORS.offWhite,
  },
  obsPhrase: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.amberLight,
  },
  obsNote: {
    fontFamily: FONTS.primary,
    fontSize: 15,
    lineHeight: 23,
    color: COLORS.textSecondary,
  },
  obsCloseBtn: {
    marginTop: 8,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 230, 205, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  obsCloseText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 14,
    color: COLORS.offWhite,
  },
});
