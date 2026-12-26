import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  ImageBackground,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";

import TypewriterText from "./TypewriterText";
import ComicPanelCard from "./ComicPanelCard";
import ComicPanelLightbox from "./ComicPanelLightbox";
import { FONTS, FONT_SIZES } from "../constants/typography";
import { SPACING, RADIUS } from "../constants/layout";
import { COLORS } from "../constants/colors";
import { useGame } from "../context/GameContext";
import { useAudioOptional } from "../context/AudioContext";
import { mapDepth } from "../data/underMap";
import { LOCATION_ANCHORS, normalizeVisualBeat } from "../data/visualBible";
import { comicPanelService } from "../services/ComicPanelService";
import useResponsiveLayout from "../hooks/useResponsiveLayout";
import { paginateNarrativeSegments, calculatePaginationParams } from "../utils/textPagination";
import * as haptics from "../utils/haptics";

// Noir/Detective paper texture background
const CASE_FILE_BG = require("../../assets/images/ui/backgrounds/case-file-bg.jpg");

// Tide-ledger prose: aged-paper ink in Work Sans, matching the design's
// .prose-ink (16px / 1.9 line-height, deep ink #332617). Labels stay mono.
const NOIR_TYPOGRAPHY = {
  fontFamily: FONTS.primary,
  color: '#332617',
  fontSize: 16,
  lineHeight: 30,
  textShadowColor: 'transparent',
  textShadowOffset: { width: 0, height: 0 },
  textShadowRadius: 0,
};

// Heavy internal padding for paper margins
const NOIR_PADDING = {
  horizontal: 24,
  vertical: 48,
};

// Page types for the graphic-novel + dossier narrative
const PAGE_TYPES = {
  PANEL: 'panel',
  NARRATIVE: 'narrative',
  CHOICE: 'choice',
  LOADING: 'loading',
};

// Centralized reducedMotion-aware haptics wrappers
function hapticLight() {
  (haptics.triggerLight || haptics.impactHaptic)?.();
}

function hapticMedium() {
  (haptics.triggerMedium || haptics.impactHaptic)?.();
}

function hapticHeavy() {
  (haptics.triggerHeavy || haptics.impactHaptic)?.();
}

function hapticSuccess() {
  (haptics.triggerSuccess || haptics.notificationHaptic)?.();
}

// Inline tappable phrase component
// EXAMINE: ink-tones for fragment kinds, tuned for >= 4.5:1 WCAG AA contrast on aged-paper texture.
const KIND_INK = {
  symbol: '#6e4709',
  place: '#1a5260',
  person: '#8b261a',
  phenomenon: '#523285',
};
const KIND_INK_HIGH_CONTRAST = {
  symbol: '#4d3000',
  place: '#0d3c47',
  person: '#6e150b',
  phenomenon: '#3b1c69',
};
const KIND_TINT = {
  symbol: 'rgba(110,71,9,0.16)',
  place: 'rgba(26,82,96,0.16)',
  person: 'rgba(139,38,26,0.16)',
  phenomenon: 'rgba(82,50,133,0.16)',
};
const KIND_TINT_HIGH_CONTRAST = {
  symbol: 'rgba(77,48,0,0.24)',
  place: 'rgba(13,60,71,0.24)',
  person: 'rgba(110,21,11,0.24)',
  phenomenon: 'rgba(59,28,105,0.24)',
};
const KIND_RGB = {
  symbol: '110,71,9',
  place: '26,82,96',
  person: '139,38,26',
  phenomenon: '82,50,133',
};
const KIND_BADGE = {
  symbol: '◈',
  place: '◎',
  person: '▲',
  phenomenon: '✦',
};

// Three distinct noir choice accents (A = amber/gold, B = cyan/teal, C = crimson/rose)
const CHOICE_ACCENTS = ['#8a5a0c', '#1a5a6a', '#9b2c35'];

const InlineTappablePhrase = React.memo(function InlineTappablePhrase({
  phrase,
  note,
  evidenceCard,
  kind,
  isFragment,
  onTap,
  isRevealed,
  shimmer,
  canonicalPhrase,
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

  const inkMap = highContrast ? KIND_INK_HIGH_CONTRAST : KIND_INK;
  const tintMap = highContrast ? KIND_TINT_HIGH_CONTRAST : KIND_TINT;
  const inkColor = inkMap[kind] || inkMap.phenomenon;
  const tintColor = tintMap[kind] || tintMap.phenomenon;
  const badgePrefix = isFragment && colorBlindMode ? `${KIND_BADGE[kind] || '✦'} ` : '';

  const fragmentStyle = isFragment
    ? {
        color: inkColor,
        backgroundColor: isRevealed || highContrast ? tintColor : 'transparent',
        textDecorationLine: 'underline',
        textDecorationStyle: isRevealed || highContrast ? 'solid' : 'dotted',
        textDecorationColor: inkColor,
        fontWeight: 'bold',
      }
    : null;

  const baseStyle = [
    styles.inlineTappable,
    isFragment
      ? fragmentStyle
      : isRevealed ? styles.inlineTappableRevealed : styles.inlineTappableUnrevealed,
  ];

  if (isFragment && !isRevealed && shimmer && Platform.OS !== 'web') {
    const rgb = KIND_RGB[kind] || KIND_RGB.phenomenon;
    const backgroundColor = shimmer.interpolate({
      inputRange: [0, 1],
      outputRange: [`rgba(${rgb},${highContrast ? 0.14 : 0})`, `rgba(${rgb},${highContrast ? 0.36 : 0.28})`],
    });
    return (
      <Animated.Text
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`Examine ${kind || 'anomaly'}: ${phrase}`}
        style={[...baseStyle, { backgroundColor }]}
      >
        {badgePrefix}
        {phrase}
      </Animated.Text>
    );
  }

  const webStyle = Platform.OS === 'web'
    ? {
        cursor: 'pointer',
        backgroundColor: isFragment ? tintColor : undefined,
      }
    : null;

  return (
    <Text
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`Examine ${kind || 'detail'}: ${phrase}`}
      style={[...baseStyle, webStyle]}
    >
      {badgePrefix}
      {phrase}
    </Text>
  );
});

// Parse narrative text for tappable phrases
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

// Render narrative text with inline tappable phrases
const NarrativeTextWithDetails = React.memo(function NarrativeTextWithDetails({
  isActive = true,
  text,
  details,
  onDetailTap,
  revealedDetails,
  textStyle,
  reducedMotion,
  dropCap,
  colorBlindMode = false,
  highContrast = false,
}) {
  const segments = useMemo(() => parseTextWithDetails(text, details), [text, details]);
  const shimmer = useRef(new Animated.Value(0)).current;

  const hasUncollected = useMemo(
    () => segments.some((s) => s.type === 'tappable' && s.detail.__fragment && !revealedDetails.has(s.detail.phrase)),
    [segments, revealedDetails],
  );
  useEffect(() => {
    if (reducedMotion || !hasUncollected || !isActive) {
      shimmer.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(shimmer, { toValue: 1, duration: 850, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      Animated.timing(shimmer, { toValue: 0, duration: 850, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, hasUncollected, shimmer, isActive]);

  const renderSegment = (segment, index) => {
    if (segment.type === 'text') {
      if (index === 0 && dropCap) {
        const ci = segment.content.search(/\S/);
        if (ci !== -1) {
          const pre = segment.content.slice(0, ci);
          const cap = segment.content[ci];
          const rest = segment.content.slice(ci + 1);
          return (
            <Text key={index}>
              {pre ? <Text>{pre}</Text> : null}
              <Text style={styles.dropCap}>{cap}</Text>
              {rest}
            </Text>
          );
        }
      }
      return <Text key={index}>{segment.content}</Text>;
    }
    return (
      <InlineTappablePhrase
        key={index}
        phrase={segment.content}
        canonicalPhrase={segment.detail.phrase}
        note={segment.detail.note}
        evidenceCard={segment.detail.evidenceCard}
        kind={segment.detail.kind}
        isFragment={!!segment.detail.__fragment}
        onTap={onDetailTap}
        isRevealed={revealedDetails.has(segment.detail.phrase)}
        shimmer={shimmer}
        colorBlindMode={colorBlindMode}
        highContrast={highContrast}
      />
    );
  };

  return <Text style={textStyle}>{segments.map(renderSegment)}</Text>;
});

// Per-page anomaly meter
const AnomalyMeter = React.memo(function AnomalyMeter({ total, found, reducedMotion }) {
  const prev = useRef(found);
  const pulse = useRef(new Animated.Value(0)).current;
  const moteY = useRef(new Animated.Value(0)).current;
  const moteO = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (found > prev.current) {
      if (found >= total && total > 0) {
        hapticSuccess();
      }
      if (!reducedMotion) {
        pulse.setValue(0); moteY.setValue(0); moteO.setValue(1);
        Animated.parallel([
          Animated.sequence([
            Animated.timing(pulse, { toValue: 1, duration: 150, useNativeDriver: true }),
            Animated.timing(pulse, { toValue: 0, duration: 240, useNativeDriver: true }),
          ]),
          Animated.timing(moteY, { toValue: -26, duration: 720, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(moteO, { toValue: 0, duration: 720, useNativeDriver: true }),
        ]).start();
      }
    }
    prev.current = found;
  }, [found, total, reducedMotion, pulse, moteY, moteO]);

  if (!total) return null;
  const complete = found >= total;
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.16] });
  return (
    <View style={styles.anomalyMeter} pointerEvents="none">
      <Animated.Text style={[styles.anomalyMote, { opacity: moteO, transform: [{ translateY: moteY }] }]}>◆</Animated.Text>
      <Animated.Text style={[styles.anomalyMeterText, complete && styles.anomalyMeterDone, { transform: [{ scale }] }]}>
        {complete ? '✦ PAGE FULLY SENSED' : `◆ ANOMALIES SENSED ${found}/${total}`}
      </Animated.Text>
      {!complete && found === 0 ? (
        <Text style={styles.anomalyHint}>Tap marked phrases to pin fragments.</Text>
      ) : null}
    </View>
  );
});

// Observation popup
const ObservationPopup = React.memo(function ObservationPopup({
  detail,
  onDismiss,
  reducedMotion,
}) {
  const slideAnim = useRef(new Animated.Value(50)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const { moderateScale, scaleSpacing, scaleRadius } = useResponsiveLayout();

  useEffect(() => {
    if (reducedMotion) {
      slideAnim.setValue(0);
      opacityAnim.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.spring(slideAnim, { toValue: 0, friction: 8, tension: 100, useNativeDriver: true }),
      Animated.timing(opacityAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [reducedMotion, slideAnim, opacityAnim]);

  const handleDismiss = useCallback(() => {
    if (reducedMotion) {
      onDismiss();
      return;
    }
    Animated.parallel([
      Animated.timing(slideAnim, { toValue: 50, duration: 150, useNativeDriver: true }),
      Animated.timing(opacityAnim, { toValue: 0, duration: 150, useNativeDriver: true }),
    ]).start(onDismiss);
  }, [onDismiss, slideAnim, opacityAnim, reducedMotion]);

  const darkAccent = {
    symbol: COLORS.kindSymbol,
    place: COLORS.kindPlace,
    person: COLORS.kindPerson,
    phenomenon: COLORS.kindPhenomenon,
  }[detail.kind] || COLORS.kindPhenomenon;
  const kindBadge = KIND_BADGE[detail.kind] || '◆';

  return (
    <Modal visible={true} transparent={true} animationType="none" statusBarTranslucent={true} onRequestClose={handleDismiss}>
      <Pressable style={styles.popupOverlay} onPress={handleDismiss} accessibilityRole="button" accessibilityLabel="Dismiss observation">
        <Animated.View
          style={[
            styles.observationPopup,
            {
              transform: [{ translateY: slideAnim }],
              opacity: opacityAnim,
              borderRadius: scaleRadius(RADIUS.lg),
              padding: scaleSpacing(SPACING.md),
            },
          ]}
        >
          <Text style={[styles.observationNote, { fontSize: moderateScale(FONT_SIZES.sm) }]}>
            {detail.note}
          </Text>
          {detail.isFragment ? (
            <View style={[styles.fragmentBadge, { borderColor: darkAccent }]}>
              <Text style={[styles.fragmentBadgeKind, { color: darkAccent }]}>
                {kindBadge} {(detail.kind || 'anomaly').toUpperCase()}
              </Text>
              <Text style={styles.fragmentBadgeText}>Pinned to the Under-Map</Text>
            </View>
          ) : detail.evidenceCard ? (
            <View style={styles.evidenceCardBadge}>
              <Text style={styles.evidenceCardText}>📄 {detail.evidenceCard}</Text>
            </View>
          ) : null}
          <Text style={styles.tapToDismiss}>Tap to continue</Text>
        </Animated.View>
      </Pressable>
    </Modal>
  );
});

// Choice button component
const ChoiceButton = React.memo(function ChoiceButton({
  option,
  onSelect,
  isSelected,
  isDisabled,
  index,
  reducedMotion,
}) {
  const scaleAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const { moderateScale, sizeClass } = useResponsiveLayout();
  const compact = sizeClass === 'xsmall' || sizeClass === 'small';

  useEffect(() => {
    if (reducedMotion) {
      scaleAnim.setValue(1);
      return;
    }
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 8,
      tension: 100,
      delay: index * 100,
      useNativeDriver: true,
    }).start();
  }, [index, reducedMotion, scaleAnim]);

  const handlePress = useCallback(() => {
    hapticHeavy();
    onSelect(option);
  }, [option, onSelect]);

  const pc = CHOICE_ACCENTS[(index || 0) % CHOICE_ACCENTS.length];
  const tag = String.fromCharCode(65 + (index || 0));

  return (
    <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
      <Pressable
        style={({ pressed }) => [
          styles.choiceCard,
          { borderLeftColor: pc, opacity: isDisabled ? 0.5 : 1 },
          pressed && styles.choiceCardPressed,
          isSelected && { borderColor: pc, backgroundColor: 'rgba(255,250,235,0.92)' },
        ]}
        onPress={handlePress}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={`Option ${tag}: ${option.label}`}
        accessibilityState={{ disabled: !!isDisabled, selected: !!isSelected }}
      >
        <View style={[styles.choiceTag, { borderColor: pc }]}>
          <Text style={[styles.choiceTagText, { color: pc }]}>{tag}</Text>
        </View>
        <Text
          style={[styles.choiceCardLabel, { fontSize: moderateScale(compact ? FONT_SIZES.sm : FONT_SIZES.md) }]}
          numberOfLines={3}
        >
          {option.label}
        </Text>
        <Text style={[styles.choiceArrow, { color: pc }]}>→</Text>
      </Pressable>
    </Animated.View>
  );
});

// Pulsing arrow for page navigation cue
const PulsingArrow = React.memo(function PulsingArrow({ reducedMotion }) {
  const opacity = useRef(new Animated.Value(reducedMotion ? 0.7 : 0.2)).current;
  const loopRef = useRef(null);

  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(0.7);
      return undefined;
    }
    loopRef.current = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.2, duration: 800, useNativeDriver: true }),
      ]),
    );
    loopRef.current.start();

    return () => {
      if (loopRef.current) loopRef.current.stop();
      opacity.stopAnimation();
    };
  }, [opacity, reducedMotion]);

  return (
    <Animated.Text style={[styles.nextPageCue, { opacity }]}>
      &gt;&gt;
    </Animated.Text>
  );
});

/**
 * Main BranchingNarrativeReader component — Graphic-Novel + Noir Dossier Reader.
 *
 * Structure:
 * - Opening comic panel page -> Opening dossier pages
 * - First choice page
 * - Middle comic panel page (for chosen 1A/1B/1C) -> Middle dossier pages
 * - Second choice page
 * - Ending comic panel page (for chosen 1X-2Y) -> Ending dossier pages
 *   (or dedicated loading/retry page while lazy Layer-2 generates)
 */
export default function BranchingNarrativeReader({
  branchingNarrative,
  caseNumber = '001A',
  pathKey = 'ROOT',
  chapter = 1,
  foilPresence = 0,
  palette,
  onComplete,
  onFirstChoice,
  onSecondChoice,
  onEvidenceCollected,
  onExamineFragment,
  initialChoice,
  style,
  secondChoiceLoading = false,
  secondChoiceError = null,
  onRetrySecondChoice = null,
  history = [],
}) {
  const { sizeClass, moderateScale, scaleSpacing, scaleRadius } = useResponsiveLayout();
  const compact = sizeClass === 'xsmall' || sizeClass === 'small';
  const { progress } = useGame();
  const reducedMotion = !!progress?.settings?.reducedMotion;
  const colorBlindMode = Boolean(
    progress?.settings?.colorBlindMode || progress?.settings?.colorblindMode,
  );
  const highContrast = Boolean(progress?.settings?.highContrast);
  const audio = useAudioOptional?.();

  // Atmospheric escalation: Under-Map bleed deepens as player maps the hidden city
  const bleed = useMemo(() => {
    const r = progress?.storyCampaign?.underMap ? (mapDepth(progress.storyCampaign.underMap).ratio || 0) : 0;
    return Math.min(0.32, 0.07 + r * 0.25);
  }, [progress?.storyCampaign?.underMap]);

  // Refs
  const listRef = useRef(null);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const flipLockRef = useRef(false);
  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 60 });
  const pendingScrollKeyRef = useRef(null);
  const rafIdsRef = useRef(new Set());
  const activePageRef = useRef(0);

  // State
  const [containerWidth, setContainerWidth] = useState(0);
  const [activePage, setActivePage] = useState(0);
  activePageRef.current = activePage;
  const [completedPages, setCompletedPages] = useState(new Set());
  const [firstChoiceMade, setFirstChoiceMade] = useState(null);
  const [secondChoiceMade, setSecondChoiceMade] = useState(null);
  const [revealedDetails, setRevealedDetails] = useState(new Set());
  const [collectedEvidence, setCollectedEvidence] = useState([]);
  const [activePopup, setActivePopup] = useState(null);
  const [lightboxPanel, setLightboxPanel] = useState(null);

  // Live comic panels keyed by segment ('opening' | 'middle' | 'ending')
  const [segmentPanels, setSegmentPanels] = useState({});
  // Hydrated disk-cached panels for read-back history entries
  const [historyPanels, setHistoryPanels] = useState({});

  const scheduleRaf = useCallback((fn) => {
    const id = requestAnimationFrame(() => {
      rafIdsRef.current.delete(id);
      fn();
    });
    rafIdsRef.current.add(id);
    return id;
  }, []);

  useEffect(() => () => {
    rafIdsRef.current.forEach((id) => cancelAnimationFrame(id));
    rafIdsRef.current.clear();
  }, []);

  // Layout constants
  const blockRadius = scaleRadius(RADIUS.lg);
  const sectionPaddingH = scaleSpacing(compact ? SPACING.xs : SPACING.sm);
  const sectionPaddingV = scaleSpacing(compact ? SPACING.sm : SPACING.md);
  const pageGap = scaleSpacing(compact ? SPACING.sm : SPACING.md);
  const pageHeight = Math.round(moderateScale(compact ? 470 : 560));

  const handleLayout = useCallback((event) => {
    const { width } = event.nativeEvent.layout;
    if (width && Math.abs(width - containerWidth) > 2) {
      setContainerWidth(width);
    }
  }, [containerWidth]);

  const pageWidth = useMemo(() => {
    if (!containerWidth) return 0;
    const w = containerWidth - sectionPaddingH * 2;
    return w > 0 ? w : 0;
  }, [containerWidth, sectionPaddingH]);

  // Pagination parameters — subtract horizontal paper margins and top paperclip/stamp clearance
  const paginationParams = useMemo(() => calculatePaginationParams({
    pageHeight,
    pageWidth: Math.max(200, (pageWidth || 300) - NOIR_PADDING.horizontal * 2),
    fontSize: NOIR_TYPOGRAPHY.fontSize,
    lineHeight: NOIR_TYPOGRAPHY.lineHeight,
    verticalPadding: 72 + NOIR_PADDING.vertical,
    labelHeight: 30,
    bottomReserved: 52,
  }), [pageHeight, pageWidth]);

  // Normalize path key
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

  // Active chosen segments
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

  // Helper to resolve a segment's panel just-in-time (instant bundled/fallback -> live Nano Banana 3)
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

  // Just-in-time panel 1: Opening beat (fires on scene open)
  useEffect(() => {
    if (!branchingNarrative?.opening) return undefined;
    return resolveSegmentPanel('opening', 'opening', branchingNarrative.opening);
  }, [branchingNarrative?.opening, resolveSegmentPanel]);

  // Just-in-time panel 2: Chosen firstChoice beat (fires ONLY when player picks 1A/1B/1C)
  useEffect(() => {
    if (!firstChoiceMade || !currentMiddleSegment) return undefined;
    return resolveSegmentPanel('middle', firstChoiceMade, currentMiddleSegment);
  }, [firstChoiceMade, currentMiddleSegment, resolveSegmentPanel]);

  // Just-in-time panel 3: Chosen secondChoice ending beat (fires ONLY when player picks 1X-2Y & prose exists)
  useEffect(() => {
    if (!secondChoiceMade || !currentEndingSegment || !hasRealEnding) return undefined;
    return resolveSegmentPanel('ending', secondChoiceMade, currentEndingSegment);
  }, [secondChoiceMade, currentEndingSegment, hasRealEnding, resolveSegmentPanel]);

  // Hydrate disk-cached panels for read-back history entries without triggering live generation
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

  const chapterIssueTag = useMemo(() => {
    const ch = String(chapter || 1).padStart(2, '0');
    const letter = String(caseNumber || '001A').slice(3, 4) || 'A';
    return `ISSUE ${ch} · CASE ${ch}${letter}`;
  }, [chapter, caseNumber]);

  // Build paginated pages array
  const pages = useMemo(() => {
    if (!branchingNarrative) return [];

    const result = [];
    let pageIndex = 0;

    // 1. Opening Panel + Opening Prose
    result.push({
      key: 'opening-panel',
      type: PAGE_TYPES.PANEL,
      segment: 'opening',
      issueTag: `${chapterIssueTag} · SCENE I`,
      globalIndex: pageIndex++,
    });

    const openingText = branchingNarrative.opening?.text || '';
    const openingDetails = branchingNarrative.opening?.details || [];
    const openingPages = paginateNarrativeSegments([openingText], {
      ...paginationParams,
      protectedPhrases: openingDetails,
    });

    openingPages.forEach((page, idx) => {
      result.push({
        key: `opening-${idx}`,
        type: PAGE_TYPES.NARRATIVE,
        segment: 'opening',
        text: page.text,
        details: openingDetails,
        isLastOfSegment: idx === openingPages.length - 1,
        globalIndex: pageIndex++,
      });
    });

    // 2. First Choice OR Middle Panel + Middle Prose
    if (!firstChoiceMade) {
      result.push({
        key: 'first-choice',
        type: PAGE_TYPES.CHOICE,
        segment: 'firstChoice',
        prompt: branchingNarrative.firstChoice?.prompt || 'What does Ray do?',
        options: branchingNarrative.firstChoice?.options || [],
        globalIndex: pageIndex++,
      });
    } else {
      if (currentMiddleSegment) {
        result.push({
          key: 'middle-panel',
          type: PAGE_TYPES.PANEL,
          segment: 'middle',
          issueTag: `${chapterIssueTag} · SCENE II`,
          globalIndex: pageIndex++,
        });

        const middleText = currentMiddleSegment.response || '';
        const middleDetails = currentMiddleSegment.details || [];
        const middlePages = paginateNarrativeSegments([middleText], {
          ...paginationParams,
          protectedPhrases: middleDetails,
        });

        middlePages.forEach((page, idx) => {
          result.push({
            key: `middle-${idx}`,
            type: PAGE_TYPES.NARRATIVE,
            segment: 'middle',
            text: page.text,
            details: middleDetails,
            isLastOfSegment: idx === middlePages.length - 1,
            globalIndex: pageIndex++,
          });
        });
      }

      // 3. Second Choice OR Ending Loading/Error OR Ending Panel + Ending Prose
      if (!secondChoiceMade && currentSecondChoice) {
        result.push({
          key: 'second-choice',
          type: PAGE_TYPES.CHOICE,
          segment: 'secondChoice',
          prompt: currentSecondChoice.prompt || 'What does Ray focus on?',
          options: currentSecondChoice.options || [],
          globalIndex: pageIndex++,
        });
      } else if (secondChoiceMade && currentEndingSegment) {
        if (!hasRealEnding) {
          // Dedicated loading / retry page with its own unique key and negative globalIndex
          // so it NEVER collides with `ending-0` or triggers premature narrative completion.
          result.push({
            key: 'ending-loading',
            type: PAGE_TYPES.LOADING,
            segment: 'ending',
            isLoading: Boolean(secondChoiceLoading),
            errorMessage: secondChoiceError || null,
            globalIndex: -9999,
          });
        } else {
          result.push({
            key: 'ending-panel',
            type: PAGE_TYPES.PANEL,
            segment: 'ending',
            issueTag: `${chapterIssueTag} · SCENE III`,
            globalIndex: pageIndex++,
          });

          const endingText = currentEndingSegment.response;
          const endingDetails = currentEndingSegment.details || [];
          const endingPages = paginateNarrativeSegments([endingText], {
            ...paginationParams,
            protectedPhrases: endingDetails,
          });

          endingPages.forEach((page, idx) => {
            result.push({
              key: `ending-${idx}`,
              type: PAGE_TYPES.NARRATIVE,
              segment: 'ending',
              text: page.text,
              details: endingDetails,
              isLastOfSegment: idx === endingPages.length - 1,
              isLastPage: idx === endingPages.length - 1,
              globalIndex: pageIndex++,
            });
          });
        }
      }
    }

    return result;
  }, [
    branchingNarrative,
    chapterIssueTag,
    firstChoiceMade,
    secondChoiceMade,
    currentMiddleSegment,
    currentSecondChoice,
    currentEndingSegment,
    hasRealEnding,
    paginationParams,
    secondChoiceLoading,
    secondChoiceError,
  ]);

  // READ-BACK: prepend prior subchapters' realized prose (plus cached/bundled panel thumbnail when available)
  const historyPages = useMemo(() => {
    if (!Array.isArray(history) || history.length === 0) return [];
    const out = [];
    let h = 0;
    history.forEach((entry) => {
      const text = String(entry?.text || entry?.narrative || '').trim();
      if (!text) return;
      const instantPanel = comicPanelService.getInstantPanel({
        caseNumber: entry.caseNumber,
        pathKey: entry.pathKey || 'ROOT',
        nodeKey: entry.nodeKey || 'opening',
        panelKey: entry.panelKey || null,
        visualBeat: entry.visualBeat || null,
      });
      const hydrated = historyPanels[entry.caseNumber];
      const resolvedSource = hydrated?.source || instantPanel?.source || null;
      const resolvedCaption = hydrated?.caption || instantPanel?.visualBeat?.caption || entry.title || '';
      const paged = paginateNarrativeSegments([text], paginationParams);
      const letter = entry.letter || String(entry.caseNumber || '').slice(3, 4) || '';
      const label = `CHAPTER ${String(entry.chapter || 1).padStart(2, '0')} · ${letter}${entry.title ? ` · ${String(entry.title).toUpperCase()}` : ''}`;
      paged.forEach((pg, idx) => {
        h += 1;
        out.push({
          key: `hist-${entry.caseNumber}-${idx}`,
          type: PAGE_TYPES.NARRATIVE,
          readonly: true,
          text: pg.text,
          details: [],
          histLabel: idx === 0 ? label : null,
          histPanelSource: idx === 0 ? resolvedSource : null,
          histPanelCaption: idx === 0 ? resolvedCaption : '',
          histStamp: `${String(entry.chapter || 1).padStart(2, '0')}${letter} · EARLIER`,
          isLastOfSegment: idx === paged.length - 1,
          globalIndex: -h,
        });
      });
    });
    return out;
  }, [history, historyPanels, paginationParams]);

  const allPages = useMemo(() => [...historyPages, ...pages], [historyPages, pages]);
  const liveStartIndex = historyPages.length;
  const liveStartIndexRef = useRef(liveStartIndex);
  liveStartIndexRef.current = liveStartIndex;

  // Position on the first live page on mount, and preserve position if async history shifts indices
  const prevLiveStartRef = useRef(0);
  const didInitPosRef = useRef(false);
  useEffect(() => {
    if (!pageWidth || allPages.length === 0) return;
    const scrollTo = (idx) => scheduleRaf(() => {
      try { listRef.current?.scrollToIndex({ index: idx, animated: false }); } catch (_e) { /* noop */ }
    });
    if (!didInitPosRef.current) {
      didInitPosRef.current = true;
      prevLiveStartRef.current = liveStartIndex;
      setActivePage(liveStartIndex);
      scrollTo(liveStartIndex);
      return;
    }
    const delta = liveStartIndex - prevLiveStartRef.current;
    if (delta !== 0) {
      prevLiveStartRef.current = liveStartIndex;
      const nextIndex = Math.min(allPages.length - 1, Math.max(0, activePageRef.current + delta));
      setActivePage(nextIndex);
      scrollTo(nextIndex);
    }
  }, [pageWidth, liveStartIndex, allPages.length, scheduleRaf]);

  // Smoothly scroll to a newly revealed panel/page after a choice (avoids stale closure lengths!)
  useEffect(() => {
    const targetKey = pendingScrollKeyRef.current;
    if (!targetKey || !allPages.length) return undefined;
    const targetIdx = allPages.findIndex((p) => p.key === targetKey);
    if (targetIdx === -1) return undefined;
    pendingScrollKeyRef.current = null;
    const shouldAnimate = !reducedMotion;
    const timer = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({ index: targetIdx, animated: shouldAnimate });
      } catch (_e) {
        if (pageWidth) {
          listRef.current?.scrollToOffset({ offset: targetIdx * (pageWidth + pageGap), animated: shouldAnimate });
        }
      }
      setActivePage(targetIdx);
    }, reducedMotion ? 0 : 180);
    return () => clearTimeout(timer);
  }, [allPages, pageWidth, pageGap, reducedMotion]);

  const itemStride = (pageWidth || 1) + pageGap;
  const getItemLayout = useCallback(
    (_data, index) => ({ length: itemStride, offset: itemStride * index, index }),
    [itemStride],
  );
  const inHistory = activePage < liveStartIndex;

  const lastLiveIndexRef = useRef(0);
  const snapToLatest = useCallback(() => {
    const target = Math.max(
      liveStartIndex,
      Math.min(allPages.length - 1, lastLiveIndexRef.current || liveStartIndex),
    );
    try { listRef.current?.scrollToIndex({ index: target, animated: !reducedMotion }); } catch (_e) { /* noop */ }
    setActivePage(target);
  }, [liveStartIndex, allPages.length, reducedMotion]);

  const handleFirstChoice = useCallback((option) => {
    pendingScrollKeyRef.current = 'middle-panel';
    setFirstChoiceMade(option.key);
    onFirstChoice?.(option.key);
  }, [onFirstChoice]);

  const handleSecondChoice = useCallback((option) => {
    const normalized = normalizePathKey(firstChoiceMade, option.key);
    pendingScrollKeyRef.current = 'ending-panel';
    setSecondChoiceMade(normalized);
    onSecondChoice?.({
      path: normalized,
      firstChoice: firstChoiceMade,
      secondChoice: normalized,
      rawSecondChoice: option?.key || null,
    });
  }, [firstChoiceMade, normalizePathKey, onSecondChoice]);

  // If Layer-2 was loading when second choice was picked, scroll to ending-loading immediately,
  // and once ending-panel arrives, keep active view aligned cleanly.
  useEffect(() => {
    if (!secondChoiceMade) return;
    if (!hasRealEnding) {
      const loadingIdx = allPages.findIndex((p) => p.key === 'ending-loading');
      if (loadingIdx !== -1 && activePage < loadingIdx) {
        try { listRef.current?.scrollToIndex({ index: loadingIdx, animated: !reducedMotion }); } catch (_e) { /* noop */ }
        setActivePage(loadingIdx);
      }
    }
  }, [secondChoiceMade, hasRealEnding, allPages, activePage, reducedMotion]);

  // Handle narrative complete (only fires when last real ending page finishes typing)
  const onCompleteCalledRef = useRef(false);
  useEffect(() => {
    if (
      onComplete &&
      !onCompleteCalledRef.current &&
      pages.length > 0 &&
      secondChoiceMade &&
      hasRealEnding
    ) {
      const lastPage = pages[pages.length - 1];
      if (lastPage?.isLastPage && completedPages.has(lastPage.globalIndex)) {
        onCompleteCalledRef.current = true;
        onComplete({
          path: secondChoiceMade,
          firstChoice: firstChoiceMade,
          secondChoice: secondChoiceMade,
          evidence: collectedEvidence,
        });
      }
    }
  }, [pages, completedPages, secondChoiceMade, firstChoiceMade, hasRealEnding, collectedEvidence, onComplete]);

  // Handle detail tap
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
        const newEvidence = { label: detail.evidenceCard, phrase: detail.phrase, note: detail.note };
        setCollectedEvidence((prev) => [...prev, newEvidence]);
        onEvidenceCollected?.(newEvidence);
      }
    }
  }, [onEvidenceCollected, onExamineFragment, audio]);

  const handlePopupDismiss = useCallback(() => {
    setActivePopup(null);
  }, []);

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

  // Page flip animation
  const triggerPageFlip = useCallback((direction) => {
    if (!direction || flipLockRef.current) return;
    const targetIndex = activePage + direction;
    if (targetIndex < 0 || targetIndex > allPages.length - 1) return;

    audio?.playPageFlip?.();
    flipLockRef.current = true;
    flipAnim.setValue(0);

    if (reducedMotion) {
      flipLockRef.current = false;
    } else {
      Animated.sequence([
        Animated.timing(flipAnim, {
          toValue: direction > 0 ? -1 : 1,
          duration: 170,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(flipAnim, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        flipLockRef.current = false;
      });
    }

    const shouldAnimate = !reducedMotion;
    if (listRef.current) {
      try {
        listRef.current.scrollToIndex({ index: targetIndex, animated: shouldAnimate });
      } catch (_e) {
        if (pageWidth) {
          listRef.current.scrollToOffset({ offset: targetIndex * (pageWidth + pageGap), animated: shouldAnimate });
        }
      }
    }
    setActivePage(targetIndex);
  }, [activePage, allPages.length, flipAnim, pageWidth, pageGap, reducedMotion, audio]);

  const flipRotation = flipAnim.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ["6deg", "0deg", "-6deg"],
  });

  const perspective = Math.max(620, Math.round((pageWidth || scaleSpacing(SPACING.xl)) * 1.6));

  const handleViewableItemsChanged = useRef(({ viewableItems }) => {
    if (viewableItems?.length) {
      const nextIndex = viewableItems[0]?.index ?? 0;
      if (typeof nextIndex === "number") {
        setActivePage(nextIndex);
        if (nextIndex >= liveStartIndexRef.current) lastLiveIndexRef.current = nextIndex;
      }
    }
  });

  const renderItem = useCallback(({ item, index }) => {
    const isLastPage = index === allPages.length - 1;
    const isActive = index === activePage;
    const isPageCompleted = item.readonly || item.type === PAGE_TYPES.PANEL
      ? true
      : completedPages.has(item.globalIndex);

    const prevItem = index > 0 ? allPages[index - 1] : null;
    const canShowChoice = item.type === PAGE_TYPES.CHOICE && (
      index === 0
      || prevItem?.type === PAGE_TYPES.PANEL
      || completedPages.has(prevItem?.globalIndex)
    );

    // 1. GRAPHIC-NOVEL PANEL PAGE
    if (item.type === PAGE_TYPES.PANEL) {
      const panelState = segmentPanels[item.segment] || {};
      const beat = panelState.visualBeat || normalizeVisualBeat(null);
      const panelImgHeight = Math.max(280, pageHeight - 104);

      return (
        <View
          style={[
            styles.page,
            styles.panelPageOuter,
            {
              width: pageWidth || "100%",
              height: pageHeight,
              borderRadius: blockRadius,
              marginRight: isLastPage ? 0 : pageGap,
            },
          ]}
        >
          <View style={styles.panelPageInner}>
            <ComicPanelCard
              source={panelState.source}
              caption={beat.caption}
              issueTag={item.issueTag}
              anomalyLevel={beat.anomalyLevel}
              isInking={Boolean(panelState.isInking)}
              reducedMotion={reducedMotion}
              showInspectHint
              imageHeight={panelImgHeight}
              onPress={() => openPanelLightbox(panelState, item.issueTag)}
              accessibilityLabel={`Inspect ${item.issueTag} illustration`}
            />

            <View style={styles.panelFooterRow}>
              <Text style={styles.panelLocationTag} numberOfLines={1}>
                {(LOCATION_ANCHORS[beat.locationKey]?.label || 'MARDEN').toUpperCase()}
              </Text>
              {!isLastPage ? (
                <Pressable
                  style={({ pressed }) => [styles.turnPageBtn, pressed && styles.turnPageBtnPressed]}
                  onPress={() => triggerPageFlip(1)}
                  accessibilityRole="button"
                  accessibilityLabel="Turn to narrative page"
                >
                  <Text style={styles.turnPageBtnText}>TURN PAGE →</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      );
    }

    // 2. LAZY LAYER-2 LOADING / RETRY PAGE
    if (item.type === PAGE_TYPES.LOADING) {
      const isLoading = Boolean(item.isLoading);
      const showRetry = !isLoading && typeof onRetrySecondChoice === 'function';
      const hasError = Boolean(item.errorMessage) && !isLoading;
      return (
        <View
          style={[
            styles.page,
            {
              width: pageWidth || "100%",
              height: pageHeight,
              borderRadius: blockRadius,
              marginRight: isLastPage ? 0 : pageGap,
            },
          ]}
        >
          <ImageBackground
            source={CASE_FILE_BG}
            resizeMode="cover"
            style={styles.pageBackground}
            imageStyle={{ borderRadius: blockRadius }}
          >
            <View style={[styles.lightenOverlay, { borderRadius: blockRadius }]} pointerEvents="none" />
            <View style={styles.loadingPageInner}>
              {isLoading ? (
                <ActivityIndicator size="large" color="#3a2614" />
              ) : null}
              <Text style={styles.loadingKicker}>
                {isLoading ? 'FOLLOWING THE THREAD…' : 'THE THREAD SLIPPED'}
              </Text>
              <Text style={styles.loadingBody}>
                {isLoading
                  ? 'Marden is answering your choice. The closing pages are being written.'
                  : (hasError ? item.errorMessage : 'The closing pages did not arrive. Try pulling the thread again.')}
              </Text>
              {showRetry ? (
                <Pressable
                  style={({ pressed }) => [styles.retryEndingBtn, pressed && styles.turnPageBtnPressed]}
                  onPress={() => onRetrySecondChoice(firstChoiceMade)}
                  accessibilityRole="button"
                  accessibilityLabel="Retry closing pages"
                >
                  <Text style={styles.retryEndingBtnText}>RETRY ENDING</Text>
                </Pressable>
              ) : null}
            </View>
          </ImageBackground>
        </View>
      );
    }

    // 3. NARRATIVE & CHOICE DOSSIER PAGES
    const pageAnoms = item.type === PAGE_TYPES.NARRATIVE && !item.readonly
      ? parseTextWithDetails(item.text, item.details).filter((s) => s.type === 'tappable' && s.detail.__fragment)
      : [];
    const anomTotal = pageAnoms.length;
    const anomFound = pageAnoms.reduce((n, s) => n + (revealedDetails.has(s.detail.phrase) ? 1 : 0), 0);
    const activeSegPanel = item.type === PAGE_TYPES.NARRATIVE && !item.readonly
      ? segmentPanels[item.segment]
      : null;
    const isDropCapPage = item.key === 'opening-0' || index === 0;

    return (
      <View
        style={[
          styles.page,
          {
            width: pageWidth || "100%",
            height: pageHeight,
            borderRadius: blockRadius,
            marginRight: isLastPage ? 0 : pageGap,
          },
        ]}
      >
        <ImageBackground
          source={CASE_FILE_BG}
          resizeMode="cover"
          style={styles.pageBackground}
          imageStyle={{ borderRadius: blockRadius }}
        >
          <View style={[styles.lightenOverlay, { borderRadius: blockRadius }]} pointerEvents="none" />
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.2)']}
            style={[styles.gradientOverlay, { borderRadius: blockRadius }]}
            pointerEvents="none"
          />
          <LinearGradient
            colors={[`rgba(167,139,250,${bleed})`, 'transparent']}
            style={[styles.bleedTop, { borderTopLeftRadius: blockRadius, borderTopRightRadius: blockRadius }]}
            pointerEvents="none"
          />
          <LinearGradient
            colors={['transparent', `rgba(103,232,249,${bleed})`]}
            style={[styles.bleedBottom, { borderBottomLeftRadius: blockRadius, borderBottomRightRadius: blockRadius }]}
            pointerEvents="none"
          />

          <ScrollView
            style={{ flex: 1, zIndex: 11 }}
            nestedScrollEnabled
            contentContainerStyle={{
              paddingHorizontal: NOIR_PADDING.horizontal,
              paddingTop: 72,
              paddingBottom: NOIR_PADDING.vertical + 20,
              flexGrow: 1,
            }}
            showsVerticalScrollIndicator={false}
          >
            {item.type === PAGE_TYPES.NARRATIVE ? (
              <>
                {item.readonly && item.histLabel ? (
                  <View style={styles.histHeaderRow}>
                    {item.histPanelSource ? (
                      <Pressable
                        onPress={() =>
                          setLightboxPanel({
                            source: item.histPanelSource,
                            caption: item.histPanelCaption || '',
                            issueTag: item.histStamp || '',
                            locationLabel: 'ARCHIVE PANEL',
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel="Inspect earlier scene panel"
                      >
                        <Image source={item.histPanelSource} style={styles.histThumb} contentFit="cover" />
                      </Pressable>
                    ) : null}
                    <Text style={[styles.histLabel, { flex: 1 }]}>{item.histLabel}</Text>
                  </View>
                ) : null}
                {isActive && !isPageCompleted ? (
                  <TypewriterText
                    text={item.text}
                    speed={8}
                    delay={100}
                    isActive={true}
                    isFinished={false}
                    reducedMotion={reducedMotion}
                    dropCap={isDropCapPage}
                    dropCapStyle={styles.dropCap}
                    onComplete={() => setCompletedPages((prev) => new Set(prev).add(item.globalIndex))}
                    style={styles.noirText}
                  />
                ) : (
                  <NarrativeTextWithDetails
                    text={item.text}
                    details={item.readonly ? [] : item.details}
                    onDetailTap={item.readonly ? undefined : handleDetailTap}
                    revealedDetails={revealedDetails}
                    textStyle={styles.noirText}
                    reducedMotion={reducedMotion}
                    isActive={isActive}
                    dropCap={isDropCapPage}
                    colorBlindMode={colorBlindMode}
                    highContrast={highContrast}
                  />
                )}

                {isPageCompleted && !isLastPage && item.isLastOfSegment && (
                  <View style={styles.nextPageCueContainer}>
                    <PulsingArrow reducedMotion={reducedMotion} />
                  </View>
                )}
              </>
            ) : (
              <View style={styles.choicePageContainer}>
                <Text style={[styles.noirLabel, { letterSpacing: compact ? 1.8 : 2.4, marginBottom: 16 }]}>
                  {item.segment === 'firstChoice' ? 'DECISION POINT' : 'FINAL DECISION'}
                </Text>
                <Text style={[styles.choicePromptText, { fontSize: moderateScale(FONT_SIZES.sm) }]}>
                  {item.prompt}
                </Text>
                {canShowChoice ? (
                  <View style={[styles.choiceButtonsRow, { gap: scaleSpacing(SPACING.sm) }]}>
                    {item.options.map((option, optIndex) => (
                      <ChoiceButton
                        key={option.key}
                        option={option}
                        onSelect={item.segment === 'firstChoice' ? handleFirstChoice : handleSecondChoice}
                        isSelected={item.segment === 'firstChoice' ? firstChoiceMade === option.key : secondChoiceMade === normalizePathKey(firstChoiceMade, option.key)}
                        isDisabled={
                          (item.segment === 'firstChoice' && firstChoiceMade && firstChoiceMade !== option.key) ||
                          (item.segment === 'secondChoice' && secondChoiceMade && secondChoiceMade !== normalizePathKey(firstChoiceMade, option.key))
                        }
                        index={optIndex}
                        reducedMotion={reducedMotion}
                      />
                    ))}
                  </View>
                ) : (
                  <View style={styles.choiceLockedBox}>
                    <Text style={[styles.noirLabel, { textAlign: 'center', marginTop: 12 }]}>
                      FINISH THE PREVIOUS PAGE BEFORE YOU CHOOSE
                    </Text>
                    <Pressable
                      style={({ pressed }) => [styles.retryEndingBtn, pressed && styles.turnPageBtnPressed]}
                      onPress={() => triggerPageFlip(-1)}
                      accessibilityRole="button"
                      accessibilityLabel="Return to previous page"
                    >
                      <Text style={styles.retryEndingBtnText}>← BACK TO PAGE</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}
          </ScrollView>

          {/* Margin Tap Zones sit above ScrollView in outer margins only so center prose remains tappable */}
          <Pressable
            style={[styles.tapZone, styles.tapZoneLeft]}
            disabled={index === 0}
            onPress={() => triggerPageFlip(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous page"
          />
          <Pressable
            style={[styles.tapZone, styles.tapZoneRight]}
            disabled={isLastPage || item.type === PAGE_TYPES.CHOICE}
            onPress={() => triggerPageFlip(1)}
            accessibilityRole="button"
            accessibilityLabel="Next page"
          />

          {/* Compact corner comic panel preview button on live prose pages */}
          {activeSegPanel?.source ? (
            <Pressable
              style={({ pressed }) => [styles.cornerPanelChip, pressed && { opacity: 0.8 }]}
              onPress={() => openPanelLightbox(activeSegPanel, chapterIssueTag)}
              accessibilityRole="button"
              accessibilityLabel="View scene comic panel"
            >
              <Image source={activeSegPanel.source} style={styles.cornerPanelThumb} contentFit="cover" />
              <Text style={styles.cornerPanelChipText}>PANEL</Text>
            </Pressable>
          ) : null}

          {item.type === PAGE_TYPES.NARRATIVE && isPageCompleted && anomTotal > 0 ? (
            <AnomalyMeter total={anomTotal} found={anomFound} reducedMotion={reducedMotion} />
          ) : null}

          <View style={styles.pageStamp} pointerEvents="none">
            <Text style={styles.noirPageStampText}>
              {item.readonly ? item.histStamp : `PAGE ${String(Math.max(1, index - liveStartIndex + 1)).padStart(2, "0")}`}
            </Text>
          </View>
        </ImageBackground>
      </View>
    );
  }, [
    allPages,
    liveStartIndex,
    activePage,
    completedPages,
    segmentPanels,
    pageWidth,
    pageHeight,
    blockRadius,
    pageGap,
    bleed,
    compact,
    moderateScale,
    scaleSpacing,
    triggerPageFlip,
    handleDetailTap,
    revealedDetails,
    handleFirstChoice,
    handleSecondChoice,
    firstChoiceMade,
    secondChoiceMade,
    normalizePathKey,
    reducedMotion,
    colorBlindMode,
    highContrast,
    openPanelLightbox,
    chapterIssueTag,
    onRetrySecondChoice,
  ]);

  if (!branchingNarrative) {
    return (
      <View style={[styles.container, style]}>
        <Text style={styles.errorText}>No narrative content available</Text>
      </View>
    );
  }

  const resolvedInitialScrollIndex =
    pageWidth > 0 && allPages.length > 0
      ? Math.min(liveStartIndex, Math.max(0, allPages.length - 1))
      : undefined;

  return (
    <View onLayout={handleLayout} style={[styles.container, style, { borderRadius: blockRadius, borderColor: palette?.border }]}>
      <Animated.View
        style={{
          transform: [{ perspective }, { rotateY: flipRotation }],
          width: '100%',
        }}
      >
        <FlatList
          ref={listRef}
          data={allPages}
          keyExtractor={(item) => item.key}
          horizontal
          pagingEnabled
          scrollEnabled={false}
          showsHorizontalScrollIndicator={false}
          snapToAlignment="center"
          decelerationRate="fast"
          renderItem={renderItem}
          getItemLayout={getItemLayout}
          initialScrollIndex={resolvedInitialScrollIndex}
          onScrollToIndexFailed={(info) => {
            scheduleRaf(() => {
              try { listRef.current?.scrollToOffset({ offset: info.index * itemStride, animated: false }); } catch (_e) { /* noop */ }
            });
          }}
          viewabilityConfig={viewabilityConfig.current}
          onViewableItemsChanged={handleViewableItemsChanged.current}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={3}
          removeClippedSubviews={false}
          contentContainerStyle={{
            paddingHorizontal: sectionPaddingH,
            paddingVertical: sectionPaddingV,
          }}
        />
      </Animated.View>

      {/* Dedicated bottom navigation bar — keeps prev/next controls completely clear of prose & Choice cards */}
      <View style={styles.pagerNavBar}>
        <Pressable
          style={({ pressed }) => [
            styles.pagerNavBtn,
            activePage === 0 && styles.pagerNavBtnDisabled,
            pressed && activePage > 0 && styles.pagerNavBtnPressed,
          ]}
          onPress={() => triggerPageFlip(-1)}
          disabled={activePage === 0}
          accessibilityRole="button"
          accessibilityLabel="Previous page"
        >
          <Text style={styles.pagerNavBtnText}>‹ PREV</Text>
        </Pressable>

        <Text style={styles.pagerNavCounter} numberOfLines={1}>
          {inHistory
            ? (allPages[activePage]?.histStamp || 'EARLIER')
            : `PAGE ${String(Math.max(1, activePage - liveStartIndex + 1)).padStart(2, '0')} / ${String(Math.max(1, pages.length)).padStart(2, '0')}`}
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.pagerNavBtn,
            (activePage === allPages.length - 1 || allPages[activePage]?.type === PAGE_TYPES.CHOICE) && styles.pagerNavBtnDisabled,
            pressed &&
              activePage < allPages.length - 1 &&
              allPages[activePage]?.type !== PAGE_TYPES.CHOICE &&
              styles.pagerNavBtnPressed,
          ]}
          onPress={() => triggerPageFlip(1)}
          disabled={activePage === allPages.length - 1 || allPages[activePage]?.type === PAGE_TYPES.CHOICE}
          accessibilityRole="button"
          accessibilityLabel="Next page"
        >
          <Text style={styles.pagerNavBtnText}>NEXT ›</Text>
        </Pressable>
      </View>

      {/* Return to Now pill when paging back through earlier subchapters — clear of bottom AnomalyMeter & pageStamp */}
      {inHistory ? (
        <Pressable
          style={styles.returnToNow}
          onPress={snapToLatest}
          accessibilityRole="button"
          accessibilityLabel="Return to the latest page"
        >
          <Text style={styles.returnToNowText}>RETURN TO NOW</Text>
          <Text style={styles.returnToNowArrow}>››</Text>
        </Pressable>
      ) : null}

      {/* Observation Popup */}
      {activePopup && (
        <ObservationPopup detail={activePopup} onDismiss={handlePopupDismiss} reducedMotion={reducedMotion} />
      )}

      {/* Fullscreen Comic Panel Lightbox */}
      <ComicPanelLightbox
        visible={Boolean(lightboxPanel)}
        source={lightboxPanel?.source || null}
        caption={lightboxPanel?.caption || ''}
        issueTag={lightboxPanel?.issueTag || ''}
        locationLabel={lightboxPanel?.locationLabel || ''}
        reducedMotion={reducedMotion}
        onClose={() => setLightboxPanel(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    position: "relative",
  },
  panelPageOuter: {
    backgroundColor: '#120E0B',
    borderColor: 'rgba(241, 197, 114, 0.25)',
  },
  panelPageInner: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
    backgroundColor: '#120E0B',
  },
  panelFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
    paddingHorizontal: 4,
  },
  panelLocationTag: {
    flex: 1,
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    letterSpacing: 1.4,
    color: COLORS.fogGray,
  },
  turnPageBtn: {
    backgroundColor: 'rgba(241, 197, 114, 0.16)',
    borderWidth: 1,
    borderColor: COLORS.amberLight,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 4,
  },
  turnPageBtnPressed: {
    opacity: 0.78,
  },
  turnPageBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: COLORS.amberLight,
  },
  cornerPanelChip: {
    position: 'absolute',
    top: 8,
    right: 10,
    zIndex: 16,
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(18, 14, 11, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.45)',
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  cornerPanelThumb: {
    width: 22,
    height: 28,
    borderRadius: 2,
    backgroundColor: '#0C0A08',
  },
  cornerPanelChipText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.2,
    color: COLORS.amberLight,
  },
  loadingPageInner: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    gap: 14,
  },
  loadingKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 13,
    letterSpacing: 2,
    color: '#3a2614',
    textAlign: 'center',
  },
  loadingBody: {
    fontFamily: FONTS.sansItalic,
    fontSize: 15,
    lineHeight: 24,
    color: '#4c3824',
    textAlign: 'center',
  },
  retryEndingBtn: {
    marginTop: 8,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: '#1a120b',
    borderWidth: 1.5,
    borderColor: COLORS.amberLight,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 4,
  },
  retryEndingBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    letterSpacing: 1.5,
    color: COLORS.amberLight,
  },
  choiceLockedBox: {
    alignItems: 'center',
    gap: 12,
  },
  histHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  histThumb: {
    width: 34,
    height: 44,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(51, 38, 23, 0.4)',
    backgroundColor: '#120E0B',
  },
  histLabel: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 10.5,
    letterSpacing: 1.4,
    fontWeight: 'bold',
    color: 'rgba(51,38,23,0.78)',
  },
  returnToNow: {
    position: 'absolute',
    top: 12,
    right: 16,
    zIndex: 25,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: 'rgba(34,28,52,0.95)',
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.6)',
  },
  returnToNowText: { fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 11, letterSpacing: 1.6, color: '#e9e3ff', fontWeight: 'bold' },
  returnToNowArrow: { fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 12, color: '#a78bfa' },
  page: {
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(40, 30, 20, 0.6)",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 4, height: 6 },
    elevation: 6,
  },
  pageBackground: {
    flex: 1,
    width: "100%",
    height: "100%",
  },
  lightenOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  gradientOverlay: {
    ...StyleSheet.absoluteFill,
  },
  tapZone: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: NOIR_PADDING.horizontal,
    zIndex: 12,
  },
  tapZoneLeft: { left: 0 },
  tapZoneRight: { right: 0 },
  noirLabel: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 12,
    color: NOIR_TYPOGRAPHY.color,
    textShadowColor: NOIR_TYPOGRAPHY.textShadowColor,
    textShadowOffset: NOIR_TYPOGRAPHY.textShadowOffset,
    textShadowRadius: NOIR_TYPOGRAPHY.textShadowRadius,
    opacity: 0.78,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  noirText: {
    fontFamily: NOIR_TYPOGRAPHY.fontFamily,
    fontSize: NOIR_TYPOGRAPHY.fontSize,
    lineHeight: NOIR_TYPOGRAPHY.lineHeight,
    color: NOIR_TYPOGRAPHY.color,
    textShadowColor: NOIR_TYPOGRAPHY.textShadowColor,
    textShadowOffset: NOIR_TYPOGRAPHY.textShadowOffset,
    textShadowRadius: NOIR_TYPOGRAPHY.textShadowRadius,
  },
  pageStamp: {
    position: "absolute",
    bottom: 14,
    right: 16,
    backgroundColor: 'rgba(236, 226, 206, 0.92)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
  },
  noirPageStampText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 11,
    color: '#23170b',
    fontWeight: 'bold',
    letterSpacing: 1.5,
  },
  bleedTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '22%',
  },
  bleedBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '22%',
  },
  anomalyMeter: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    maxWidth: '68%',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(236, 226, 206, 0.92)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  anomalyMote: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    fontSize: 13,
    color: COLORS.underViolet,
  },
  anomalyMeterText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 10.5,
    letterSpacing: 1.1,
    fontWeight: 'bold',
    color: '#23170b',
  },
  anomalyMeterDone: {
    color: '#3f1666',
  },
  anomalyHint: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 10.5,
    letterSpacing: 0.4,
    color: '#341354',
    marginTop: 2,
  },
  dropCap: {
    fontFamily: FONTS.secondaryBold,
    fontSize: Math.round(NOIR_TYPOGRAPHY.fontSize * 1.85),
    fontWeight: 'bold',
    color: '#3a2614',
  },
  pagerNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 2,
    gap: 10,
  },
  pagerNavBtn: {
    minHeight: 44,
    minWidth: 88,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#1a120b',
    borderWidth: 1,
    borderColor: '#4c321c',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  pagerNavBtnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  pagerNavBtnDisabled: {
    opacity: 0.32,
  },
  pagerNavBtnText: {
    color: '#f8d8a8',
    fontFamily: FONTS.monoBold,
    fontSize: 12,
    letterSpacing: 1.4,
  },
  pagerNavCounter: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 1.4,
    color: COLORS.textSubtle,
  },
  nextPageCueContainer: {
    alignItems: 'flex-end',
    marginTop: 8,
    marginRight: 12,
  },
  nextPageCue: {
    fontFamily: FONTS.monoItalic,
    fontSize: 18,
    color: NOIR_TYPOGRAPHY.color,
    textShadowColor: NOIR_TYPOGRAPHY.textShadowColor,
    textShadowOffset: NOIR_TYPOGRAPHY.textShadowOffset,
    textShadowRadius: NOIR_TYPOGRAPHY.textShadowRadius,
  },
  choicePageContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  choicePromptText: {
    fontFamily: FONTS.monoItalic,
    color: NOIR_TYPOGRAPHY.color,
    marginBottom: 24,
    textAlign: 'center',
    textShadowColor: NOIR_TYPOGRAPHY.textShadowColor,
    textShadowOffset: NOIR_TYPOGRAPHY.textShadowOffset,
    textShadowRadius: NOIR_TYPOGRAPHY.textShadowRadius,
  },
  choiceButtonsRow: {
    flexDirection: 'column',
    width: '100%',
    gap: 10,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    width: '100%',
    minHeight: 52,
    backgroundColor: 'rgba(247, 240, 224, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(120,95,60,0.3)',
    borderLeftWidth: 3,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  choiceCardPressed: { transform: [{ scale: 0.985 }], opacity: 0.92 },
  choiceTag: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  choiceTagText: { fontFamily: FONTS.secondaryBold, fontSize: 15 },
  choiceCardLabel: {
    flex: 1,
    fontFamily: FONTS.primarySemiBold,
    color: '#2a2017',
    letterSpacing: 0.2,
  },
  choiceArrow: { fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 16, fontWeight: 'bold' },
  inlineTappable: {},
  inlineTappableUnrevealed: {
    backgroundColor: 'rgba(139, 90, 43, 0.15)',
    textDecorationLine: 'underline',
    textDecorationStyle: 'dotted',
    textDecorationColor: '#6e4709',
  },
  inlineTappableRevealed: {
    backgroundColor: 'rgba(139, 90, 43, 0.3)',
    textDecorationLine: 'none',
  },
  popupOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  observationPopup: {
    backgroundColor: '#1a120b',
    borderWidth: 2,
    borderColor: '#3a2515',
    maxWidth: 320,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 12,
  },
  observationNote: {
    fontFamily: FONTS.sansItalic,
    color: '#f8d8a8',
    lineHeight: 24,
    marginBottom: 12,
  },
  evidenceCardBadge: {
    backgroundColor: '#8a2a22',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginBottom: 12,
  },
  evidenceCardText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontWeight: 'bold',
    color: '#fff',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  fragmentBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 12,
    gap: 2,
  },
  fragmentBadgeKind: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontWeight: 'bold',
    fontSize: 11,
    letterSpacing: 2,
  },
  fragmentBadgeText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#f8d8a8',
    fontSize: 11,
    letterSpacing: 0.5,
  },
  tapToDismiss: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: '#b59676',
    fontSize: 11,
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  errorText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    color: NOIR_TYPOGRAPHY.color,
    textAlign: 'center',
    padding: 24,
    textShadowColor: NOIR_TYPOGRAPHY.textShadowColor,
    textShadowOffset: NOIR_TYPOGRAPHY.textShadowOffset,
    textShadowRadius: NOIR_TYPOGRAPHY.textShadowRadius,
  },
});
