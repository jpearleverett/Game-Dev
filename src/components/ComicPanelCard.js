import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { COMIC_LOCATIONS } from '../assets/comicAssets';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';

export const INKING_TIMEOUT_MS = 8000;

const NEGATED_LOCATION_RE = /\b(?:past|above|outside|without|skips?|skipped|left|leaving|away from|below)\s+[^.,;!?]{0,40}/gi;

const LOCATION_ROTATION = [
  'civic_archive',
  'threshold_rain',
  'underbridge_market',
  'tullys_bar',
  'perrin_penthouse',
  'office',
  'fulton_exchange',
];

const INDOOR_LOCATION_KEYS = [
  'civic_archive',
  'office',
  'fulton_exchange',
  'tullys_bar',
  'perrin_penthouse',
];

const INDOOR_CUE_RE = /\b(archive|archives|rubbing|jamb|door|doorway|office|desk|hall|hallway|vault|bar|booth|cellar|basement|ledger|ledgers|survey|map|plat|plats|records?|filing|blotter|drawer|interior|room|corridor|lobby)\b/i;

const LOCATION_KEYWORD_RULES = [
  {
    key: 'civic_archive',
    strong: /\b(archive|archives|ledger|ledgers|civic|records|plat|plats|survey|map|vault|municipal|filing|deed|sheet|rubbing)\b/gi,
    soft: /\b(clerk|index|drawer|microfilm|cabinet|stack|register|hall|hallway)\b/gi,
  },
  {
    key: 'tullys_bar',
    strong: /\b(tully|tully's|tully’s|whiskey|bourbon|jukebox|bar|tavern|bartender|pub|booth|back\s+booth|stamp\s+wheel|behind\s+the\s+bar|cash\s+register|cellar\s+hatch|beer\s+taps|mahogany\s+counter|keg\s+foam|taproom|barstool)\b/gi,
    soft: /\b(stool|neon|drink|club soda|pour|liquor|glasses|mahogany|counter|cellar)\b/gi,
  },
  {
    key: 'perrin_penthouse',
    strong: /\b(penthouse|perrin|margot|high-rise|highrise|tower|skyline)\b/gi,
    soft: /\b(elevator|suite|slate floor|glass wall|broker|marble|terrace)\b/gi,
  },
  {
    key: 'office',
    strong: /\b(office|desk|blotter|benny|brass lamp|third floor)\b/gi,
    soft: /\b(envelope|legal pad|typewriter|desktop|phone|windowpane|wall plat|room)\b/gi,
  },
  {
    key: 'fulton_exchange',
    strong: /\b(fulton|exchange|cannery|canneries|padlock|soaped|jamb|door|doorway)\b/gi,
    soft: /\b(1952|limestone|brick|warehouse|dead end|condemn|lobby|interior)\b/gi,
  },
  {
    key: 'underbridge_market',
    strong: /\b(underbridge|market|dock|docks|pier|wharf|harbor|bridge|tracks|viaduct|trestle)\b/gi,
    soft: /\b(alley|alleys|tarp|stall|freight|puddle|concrete|steel|waterfront|rain)\b/gi,
  },
  {
    key: 'threshold_rain',
    strong: /\b(threshold|hinge|hinges|alley|alleys|stairwell|seam|curb|street)\b/gi,
    soft: /\b(rain|raining|rain-slick|puddle|reflection|wet street|corridor|fog|storm|sidewalk)\b/gi,
  },
];

function countPatternHits(text, regex) {
  if (!text) return 0;
  const matches = text.match(regex);
  if (!matches) return 0;
  return new Set(matches.map((m) => m.toLowerCase())).size;
}

function stripNegatedLocations(text) {
  if (!text) return '';
  return String(text).replace(NEGATED_LOCATION_RE, ' ');
}

function stableTextHash(input) {
  const str = String(input || '');
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Pick the most atmospheric bundled Marden location key:
 *  Priority 1: Explicit scene header/caption location match across ALL rules (NEVER blocked by excludeLocationKeys
 *              so consecutive scenes at "TULLY'S BAR" never fall back to civic_archive).
 *  Priority 2: Strong prose keyword match after stripping negated/bypassed location phrases
 *              (evaluating unambiguous venue prose across all rules before rotation exclusion).
 *  Priority 3: Deterministic varied rotation strictly excluding already-used prior scene keys,
 *              and strictly honoring indoor plates whenever indoor/document/doorway cues appear.
 */
export function pickLocationKeyFromContext({
  caption = '',
  issueTag = '',
  sceneText = '',
  locationHint = '',
  sceneIndex = 0,
  excludeLocationKeys = [],
} = {}) {
  const excluded = new Set(
    Array.isArray(excludeLocationKeys) ? excludeLocationKeys.filter(Boolean) : [],
  );
  const rawHeading = `${issueTag || ''} ${caption || ''}`.trim();
  const isAboveTullyHeading = /\babove\s+tully/i.test(rawHeading);
  const cleanedHeading = stripNegatedLocations(rawHeading);
  const cleanedProse = stripNegatedLocations(String(sceneText || '').slice(0, 1200));
  const normalizedHint = String(locationHint || '').trim().toLowerCase();
  const preferIndoor =
    INDOOR_CUE_RE.test(cleanedHeading)
    || (INDOOR_CUE_RE.test(cleanedProse) && !/\b(curb|wet street|sidewalk|dock|pier|wharf|harbor|underbridge)\b/i.test(cleanedHeading));

  const indoorSet = new Set(INDOOR_LOCATION_KEYS);

  // Priority 1: Explicit scene location header/caption FIRST across ALL LOCATION_KEYWORD_RULES
  // (ignoring excludeLocationKeys so a second scene explicitly captioned "TULLY'S BAR" or "CELLAR HATCH" stays at tullys_bar!)
  let headingBestKey = null;
  let headingBestScore = 0;
  for (const rule of LOCATION_KEYWORD_RULES) {
    let score =
      countPatternHits(cleanedHeading, rule.strong) * 4.5 +
      countPatternHits(cleanedHeading, rule.soft) * 1.8;
    if (isAboveTullyHeading && rule.key === 'office') {
      score += 6;
    }
    if (rule.key === 'tullys_bar' && /\b(?:cellar\s+hatch|beer\s+taps|mahogany\s+counter|keg\s+foam|taproom|back\s+booth)\b/i.test(cleanedHeading)) {
      score += 5;
    }
    if (score > headingBestScore) {
      headingBestScore = score;
      headingBestKey = rule.key;
    }
  }
  if (headingBestKey && headingBestScore > 0) {
    return headingBestKey;
  }

  // Priority 2A: Unambiguous strong venue match in prose (e.g. Tully's Bar stamp wheel / behind the bar / beer taps / cellar hatch)
  // before falling back to exclusion-filtered rotation.
  let strongProseBestKey = null;
  let strongProseBestScore = 0;
  for (const rule of LOCATION_KEYWORD_RULES) {
    if (preferIndoor && !indoorSet.has(rule.key)) continue;
    const isGenericFulton = rule.key === 'fulton_exchange';
    const strongProse = countPatternHits(cleanedProse, rule.strong);
    const hasExplicitTullyCue = rule.key === 'tullys_bar'
      && strongProse >= 1
      && /\b(tully|behind\s+the\s+bar|stamp\s+wheel|cash\s+register|cellar\s+hatch|beer\s+taps|mahogany\s+counter|keg\s+foam|taproom|back\s+booth|barstool)\b/i.test(cleanedProse);
    if (strongProse < 2 && !hasExplicitTullyCue) {
      continue;
    }
    const softProse = countPatternHits(cleanedProse, rule.soft);
    const score =
      strongProse * (isGenericFulton ? 1.2 : 2.4)
      + softProse * 0.8
      + (hasExplicitTullyCue ? 3.5 : 0)
      + (normalizedHint === rule.key ? 1.5 : 0);
    if (score > strongProseBestScore) {
      strongProseBestScore = score;
      strongProseBestKey = rule.key;
    }
  }
  if (strongProseBestKey && strongProseBestScore > 0) {
    return strongProseBestKey;
  }

  // Priority 2B: Soft prose / locationHint scoring among non-excluded rules for visual variety
  const eligibleRules = LOCATION_KEYWORD_RULES.filter((rule) => !excluded.has(rule.key));
  const indoorEligibleRules = eligibleRules.filter((rule) => indoorSet.has(rule.key));
  const candidateRules =
    preferIndoor && indoorEligibleRules.length > 0
      ? indoorEligibleRules
      : (eligibleRules.length > 0 ? eligibleRules : LOCATION_KEYWORD_RULES);

  let bestKey = null;
  let bestScore = -Infinity;

  for (const rule of candidateRules) {
    const isGenericFulton = rule.key === 'fulton_exchange';
    const strongProse = countPatternHits(cleanedProse, rule.strong);
    const softProse = countPatternHits(cleanedProse, rule.soft);

    let score =
      strongProse * (isGenericFulton ? 1.2 : 2.4) +
      softProse * 0.8;

    if (normalizedHint && normalizedHint === rule.key) {
      score += isGenericFulton ? 0.8 : 1.5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestKey = rule.key;
    }
  }

  // Priority 3: Deterministic varied unused location fallback (indoor-scoped when indoor cues present)
  if (!bestKey || bestScore <= 0) {
    const seed = stableTextHash(`${rawHeading}|${cleanedProse.slice(0, 120)}|${sceneIndex}`);
    const baseRotation = preferIndoor ? INDOOR_LOCATION_KEYS : LOCATION_ROTATION;
    const available = baseRotation.filter((k) => !excluded.has(k));
    const pool = available.length > 0 ? available : LOCATION_ROTATION.filter((k) => !excluded.has(k));
    const finalPool = pool.length > 0 ? pool : LOCATION_ROTATION;
    bestKey = finalPool[(seed + Math.max(0, Number(sceneIndex) || 0)) % finalPool.length];
  }

  return bestKey;
}

export function resolveLocationFallbackArt(options = {}) {
  const locationKey = pickLocationKeyFromContext(options);
  return {
    locationKey,
    source: COMIC_LOCATIONS[locationKey] || COMIC_LOCATIONS.threshold_rain,
  };
}

const ANOMALY_THEMES = {
  none: {
    border: 'rgba(241, 197, 114, 0.34)',
    innerBorder: 'rgba(245, 230, 205, 0.16)',
    shadow: 'rgba(241, 197, 114, 0.22)',
    dotColor: 'rgba(241, 197, 114, 0.22)',
    badgeAccent: COLORS.amberLight,
  },
  subtle: {
    border: 'rgba(103, 232, 249, 0.36)',
    innerBorder: 'rgba(103, 232, 249, 0.18)',
    shadow: 'rgba(103, 232, 249, 0.28)',
    dotColor: 'rgba(103, 232, 249, 0.26)',
    badgeAccent: COLORS.underCyan,
  },
  bleed: {
    border: 'rgba(167, 139, 250, 0.52)',
    innerBorder: 'rgba(103, 232, 249, 0.26)',
    shadow: 'rgba(167, 139, 250, 0.38)',
    dotColor: 'rgba(167, 139, 250, 0.32)',
    badgeAccent: COLORS.underViolet,
  },
  fracture: {
    border: 'rgba(196, 86, 92, 0.65)',
    innerBorder: 'rgba(103, 232, 249, 0.28)',
    shadow: 'rgba(196, 86, 92, 0.45)',
    dotColor: 'rgba(196, 86, 92, 0.36)',
    badgeAccent: COLORS.bloodRed,
  },
};

function HalftoneCorner({ color, position }) {
  const posStyle = position === 'tl' ? styles.halftoneTL : styles.halftoneBR;
  return (
    <View style={[styles.halftoneWrap, posStyle]} pointerEvents="none">
      <Svg width={36} height={36} viewBox="0 0 36 36">
        <Circle cx="6" cy="6" r="2.2" fill={color} />
        <Circle cx="14" cy="6" r="1.7" fill={color} />
        <Circle cx="22" cy="6" r="1.2" fill={color} />
        <Circle cx="30" cy="6" r="0.8" fill={color} />
        <Circle cx="6" cy="14" r="1.7" fill={color} />
        <Circle cx="14" cy="14" r="1.3" fill={color} />
        <Circle cx="22" cy="14" r="0.9" fill={color} />
        <Circle cx="6" cy="22" r="1.2" fill={color} />
        <Circle cx="14" cy="22" r="0.8" fill={color} />
        <Circle cx="6" cy="30" r="0.8" fill={color} />
      </Svg>
    </View>
  );
}

/**
 * Hand-inked graphic-novel comic panel card.
 * Supports full-page panels, banner headers, and compact thumbnails with smooth
 * cross-fade when live Nano Banana 3 artwork replaces a bundled location fallback.
 */
export default function ComicPanelCard({
  source,
  fallbackSource = null,
  caption = '',
  issueTag = '',
  sceneText = '',
  locationHint = '',
  sceneIndex = 0,
  excludeLocationKeys = null,
  isFallbackArt = false,
  isLivePanel = false,
  inkingTimeoutMs = INKING_TIMEOUT_MS,
  anomalyLevel = 'none',
  aspectRatio = 3 / 4,
  isInking = false,
  reducedMotion = false,
  compact = false,
  fullBleed = false,
  showInspectHint = false,
  onPress = null,
  style = null,
  imageHeight = null,
  accessibilityLabel = null,
}) {
  const theme = ANOMALY_THEMES[anomalyLevel] || ANOMALY_THEMES.none;
  const pulse = useRef(new Animated.Value(0.55)).current;
  const [primaryError, setPrimaryError] = useState(false);
  const [fallbackError, setFallbackError] = useState(false);
  const [inkingTimedOut, setInkingTimedOut] = useState(false);

  const excludeKeySig = Array.isArray(excludeLocationKeys) ? excludeLocationKeys.join(',') : '';
  const hasContextHints = Boolean(caption || sceneText || locationHint);

  const smartLocationFallback = useMemo(() => {
    if (!isFallbackArt && (source || fallbackSource || !hasContextHints)) {
      return null;
    }
    return resolveLocationFallbackArt({
      caption,
      issueTag,
      sceneText,
      locationHint,
      sceneIndex,
      excludeLocationKeys: excludeKeySig ? excludeKeySig.split(',') : [],
    }).source;
  }, [
    isFallbackArt,
    source,
    fallbackSource,
    hasContextHints,
    caption,
    issueTag,
    sceneText,
    locationHint,
    sceneIndex,
    excludeKeySig,
  ]);

  const effectivePrimarySource = isFallbackArt && smartLocationFallback
    ? smartLocationFallback
    : (source || (!fallbackSource ? smartLocationFallback : null));
  const effectiveFallbackSource = isFallbackArt && smartLocationFallback
    ? (fallbackSource || source || null)
    : fallbackSource;

  const sourceKey = typeof effectivePrimarySource === 'object' && effectivePrimarySource !== null
    ? effectivePrimarySource.uri
    : effectivePrimarySource;
  const fallbackKey = typeof effectiveFallbackSource === 'object' && effectiveFallbackSource !== null
    ? effectiveFallbackSource.uri
    : effectiveFallbackSource;

  const hasCompletedGeneratedUri = Boolean(
    isLivePanel
    || (
      !isFallbackArt
      && typeof sourceKey === 'string'
      && /^data:image\//i.test(sourceKey)
    ),
  );

  useEffect(() => {
    setPrimaryError(false);
  }, [sourceKey]);

  useEffect(() => {
    setFallbackError(false);
  }, [fallbackKey]);

  // Cap the INKING PANEL... pill at 8s so it can never linger indefinitely if image
  // generation stalls or fails silently in offline/web environments.
  useEffect(() => {
    if (!isInking || isFallbackArt || hasCompletedGeneratedUri) {
      setInkingTimedOut(false);
      return undefined;
    }
    setInkingTimedOut(false);
    const timeoutMs = Math.max(0, Number(inkingTimeoutMs) || INKING_TIMEOUT_MS);
    const timer = setTimeout(() => {
      setInkingTimedOut(true);
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [isInking, isFallbackArt, hasCompletedGeneratedUri, sourceKey, inkingTimeoutMs]);

  // NEVER display an INKING PANEL... pill over curated location-matched fallback illustrations;
  // custom generated panels cross-fade in silently once ready.
  const effectiveInking = Boolean(isInking && !isFallbackArt && !inkingTimedOut && !hasCompletedGeneratedUri);

  useEffect(() => {
    if (!effectiveInking || reducedMotion) {
      pulse.setValue(0.85);
      return undefined;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [effectiveInking, reducedMotion, pulse]);

  const activeSource = !primaryError && effectivePrimarySource
    ? effectivePrimarySource
    : (!fallbackError && effectiveFallbackSource ? effectiveFallbackSource : null);

  const handleImageError = () => {
    if (!primaryError && effectivePrimarySource) {
      setPrimaryError(true);
    } else if (!fallbackError && effectiveFallbackSource) {
      setFallbackError(true);
    }
  };

  const frameStyle = [
    fullBleed ? styles.outerFrameBleed : styles.outerFrame,
    !fullBleed && {
      borderColor: theme.border,
      shadowColor: theme.shadow,
    },
    compact && !fullBleed && styles.outerFrameCompact,
    !onPress && style,
  ];

  const viewportStyle = imageHeight
    ? [fullBleed ? styles.viewportBleed : styles.viewport, { height: imageHeight, borderColor: theme.innerBorder }]
    : [fullBleed ? styles.viewportBleed : styles.viewport, { aspectRatio, borderColor: theme.innerBorder }];

  const hasRightBadge = Boolean(showInspectHint && onPress);
  const showTopRow = !compact && Boolean((!fullBleed && issueTag) || hasRightBadge);

  const content = (
    <View style={frameStyle}>
      <View style={viewportStyle}>
        {activeSource ? (
          <Image
            source={activeSource}
            style={[
              StyleSheet.absoluteFill,
              Platform.OS === 'web' && { objectPosition: '50% 18%' },
            ]}
            contentFit="cover"
            contentPosition={{ top: '18%', left: '50%' }}
            transition={reducedMotion ? 0 : 380}
            cachePolicy="memory-disk"
            onError={handleImageError}
          />
        ) : (
          <LinearGradient
            colors={['#1D1814', '#100D0A', '#070504']}
            style={StyleSheet.absoluteFill}
          />
        )}

        {/* Subtle pulp newsprint edge vignette */}
        <LinearGradient
          colors={[
            'rgba(8, 6, 5, 0.28)',
            'rgba(8, 6, 5, 0.0)',
            'rgba(8, 6, 5, 0.0)',
            'rgba(8, 6, 5, 0.72)',
          ]}
          locations={[0, 0.2, 0.65, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {!compact && !fullBleed && <HalftoneCorner color={theme.dotColor} position="tl" />}
        {!compact && !fullBleed && <HalftoneCorner color={theme.dotColor} position="br" />}

        {showTopRow ? (
          <View style={styles.topHeaderRow} pointerEvents="none">
            {!fullBleed && issueTag ? (
              <View style={[styles.issueTag, { borderColor: theme.border }]}>
                <Text style={styles.issueTagText} numberOfLines={1} ellipsizeMode="tail">
                  {issueTag}
                </Text>
              </View>
            ) : (
              <View style={styles.topRowSpacer} />
            )}

            {showInspectHint && onPress ? (
              <View style={fullBleed ? styles.zoomChip : styles.inspectHint}>
                <Text style={styles.inspectHintText} numberOfLines={1}>
                  {fullBleed ? '⤢ ZOOM' : 'TAP TO INSPECT'}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {effectiveInking && !compact ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.inkingCornerPill,
              caption ? styles.inkingCornerPillAboveCaption : styles.inkingCornerPillBottom,
              { opacity: pulse, borderColor: `${theme.badgeAccent}88` },
            ]}
          >
            <View style={[styles.inkingDot, { backgroundColor: theme.badgeAccent }]} />
            <Text style={[styles.inkingText, { color: theme.badgeAccent }]} numberOfLines={1}>
              INKING PANEL...
            </Text>
          </Animated.View>
        ) : null}

        {caption && !compact ? (
          <View style={fullBleed ? styles.captionBarBleed : styles.captionBar}>
            <View style={[styles.captionRule, { backgroundColor: theme.badgeAccent }]} />
            <Text style={styles.captionText} numberOfLines={2}>
              {caption}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || caption || 'Inspect comic panel'}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outerFrame: {
    backgroundColor: '#0C0A08',
    padding: 5,
    borderWidth: 1.5,
    borderRadius: 4,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 6,
  },
  outerFrameBleed: {
    backgroundColor: '#0C0A08',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.12)',
  },
  outerFrameCompact: {
    padding: 3,
    borderWidth: 1,
    borderRadius: 3,
  },
  viewport: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#120F0C',
    borderWidth: 1,
    borderRadius: 2,
    position: 'relative',
  },
  viewportBleed: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#120F0C',
    position: 'relative',
  },
  halftoneWrap: {
    position: 'absolute',
    width: 36,
    height: 36,
  },
  halftoneTL: {
    top: 2,
    left: 2,
  },
  halftoneBR: {
    bottom: 2,
    right: 2,
    transform: [{ rotate: '180deg' }],
  },
  topHeaderRow: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  topRowSpacer: {
    flex: 1,
  },
  issueTag: {
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: 'rgba(12, 10, 8, 0.86)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderRadius: 2,
  },
  issueTagText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.1,
    color: COLORS.amberLight,
    textTransform: 'uppercase',
  },
  inkingCornerPill: {
    position: 'absolute',
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(10, 12, 18, 0.90)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderRadius: 999,
  },
  inkingCornerPillBottom: {
    bottom: 10,
  },
  inkingCornerPillAboveCaption: {
    bottom: 58,
  },
  inkingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  inkingText: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 1,
  },
  inspectHint: {
    flexShrink: 0,
    backgroundColor: 'rgba(12, 10, 8, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.26)',
  },
  zoomChip: {
    flexShrink: 0,
    backgroundColor: 'rgba(12, 10, 8, 0.7)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.22)',
  },
  inspectHintText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 1,
    color: COLORS.fogGrayLight,
  },
  captionBar: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(14, 11, 8, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.24)',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 2,
  },
  captionBarBleed: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(12, 10, 8, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.18)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
  },
  captionRule: {
    width: 3,
    alignSelf: 'stretch',
    borderRadius: 1,
  },
  captionText: {
    flex: 1,
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.35,
    color: COLORS.offWhite,
  },
  pressed: {
    opacity: 0.92,
  },
});
