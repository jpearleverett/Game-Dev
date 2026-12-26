import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';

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

  const sourceKey = typeof source === 'object' && source !== null ? source.uri : source;
  const fallbackKey = typeof fallbackSource === 'object' && fallbackSource !== null
    ? fallbackSource.uri
    : fallbackSource;

  useEffect(() => {
    setPrimaryError(false);
  }, [sourceKey]);

  useEffect(() => {
    setFallbackError(false);
  }, [fallbackKey]);

  useEffect(() => {
    if (!isInking || reducedMotion) {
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
  }, [isInking, reducedMotion, pulse]);

  const activeSource = !primaryError && source
    ? source
    : (!fallbackError && fallbackSource ? fallbackSource : null);

  const handleImageError = () => {
    if (!primaryError && source) {
      setPrimaryError(true);
    } else if (!fallbackError && fallbackSource) {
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

  const hasRightBadge = Boolean(isInking || (showInspectHint && onPress));
  const showTopRow = !compact && Boolean((!fullBleed && issueTag) || hasRightBadge);

  const content = (
    <View style={frameStyle}>
      <View style={viewportStyle}>
        {activeSource ? (
          <Image
            source={activeSource}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={reducedMotion ? 0 : 320}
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

            {isInking ? (
              <Animated.View style={[styles.inkingBadge, { opacity: pulse, borderColor: theme.badgeAccent }]}>
                <View style={[styles.inkingDot, { backgroundColor: theme.badgeAccent }]} />
                <Text style={[styles.inkingText, { color: theme.badgeAccent }]} numberOfLines={1}>
                  INKING PANEL...
                </Text>
              </Animated.View>
            ) : showInspectHint && onPress ? (
              <View style={fullBleed ? styles.zoomChip : styles.inspectHint}>
                <Text style={styles.inspectHintText} numberOfLines={1}>
                  {fullBleed ? '⤢ ZOOM' : 'TAP TO INSPECT'}
                </Text>
              </View>
            ) : null}
          </View>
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
  inkingBadge: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(12, 10, 8, 0.88)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 1,
    borderRadius: 2,
  },
  inkingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  inkingText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.1,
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
    gap: 8,
    backgroundColor: 'rgba(12, 10, 8, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.16)',
    paddingHorizontal: 12,
    paddingVertical: 7,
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
    fontSize: FONT_SIZES.sm,
    lineHeight: 19,
    color: COLORS.offWhite,
  },
  pressed: {
    opacity: 0.92,
  },
});
