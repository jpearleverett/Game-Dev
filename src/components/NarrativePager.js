import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  ImageBackground,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";

// Noir/Detective paper texture background
const CASE_FILE_BG = require("../../assets/images/ui/backgrounds/case-file-bg.jpg");

import TypewriterText from "./TypewriterText";
import { FONTS } from "../constants/typography";
import { SPACING, RADIUS } from "../constants/layout";
import useResponsiveLayout from "../hooks/useResponsiveLayout";
import { useAudioOptional } from "../context/AudioContext";

// Noir aesthetic constants
const NOIR_TYPOGRAPHY = {
  fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  color: '#1a1a1a', // Off-black for ink
  fontSize: 14,
  lineHeight: 22,
  // Ink bleed effect via text shadow
  textShadowColor: 'rgba(0, 0, 0, 0.25)',
  textShadowOffset: { width: 0.5, height: 0.5 },
  textShadowRadius: 1,
};

// Heavy internal padding for paper margins
const NOIR_PADDING = {
  horizontal: 24,
  vertical: 48,
};

// Memoized to prevent recreating animation instances on parent re-renders
const PulsingArrow = React.memo(function PulsingArrow({ reducedMotion = false }) {
  const opacity = useRef(new Animated.Value(reducedMotion ? 0.75 : 0.2)).current;
  const loopRef = useRef(null);

  useEffect(() => {
    if (reducedMotion) {
      if (loopRef.current) {
        loopRef.current.stop();
        loopRef.current = null;
      }
      opacity.setValue(0.75);
      return undefined;
    }

    // Store animation reference for cleanup
    loopRef.current = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.2, duration: 800, useNativeDriver: true }),
      ]),
    );
    loopRef.current.start();

    // CRITICAL: Stop animation on unmount to prevent memory leak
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

export default function NarrativePager({
  pages,
  palette,
  onComplete,
  onRevealDecision,
  showDecisionPrompt,
  style,
  reducedMotion = false,
}) {
  const { sizeClass, moderateScale, scaleSpacing, scaleRadius } = useResponsiveLayout();
  const compact = sizeClass === "xsmall" || sizeClass === "small";
  const audio = useAudioOptional?.();

  const [narrativeWidth, setNarrativeWidth] = useState(0);
  const [activePage, setActivePage] = useState(0);
  const [completedPages, setCompletedPages] = useState(new Set());

  const listRef = useRef(null);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const flipLockRef = useRef(false);
  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 60 });

  // Layout Constants
  const blockRadius = scaleRadius(RADIUS.lg);
  const sectionPaddingH = scaleSpacing(compact ? SPACING.xs : SPACING.sm);
  const sectionPaddingV = scaleSpacing(compact ? SPACING.sm : SPACING.md);
  const pageGap = scaleSpacing(compact ? SPACING.sm : SPACING.md);
  const arrowSize = Math.max(44, Math.round(scaleSpacing(compact ? SPACING.xl : SPACING.xxl)));
  const arrowFontSize = Math.round(arrowSize * 0.44);
  const pageHeight = Math.round(moderateScale(compact ? 450 : 540));

  const handleLayout = useCallback((event) => {
    const { width } = event.nativeEvent.layout;
    if (width && Math.abs(width - narrativeWidth) > 2) {
      setNarrativeWidth(width);
    }
  }, [narrativeWidth]);

  const pageWidth = useMemo(() => {
    if (!narrativeWidth) return 0;
    const w = narrativeWidth - sectionPaddingH * 2;
    return w > 0 ? w : 0;
  }, [narrativeWidth, sectionPaddingH]);

  // Track if onComplete has been called to avoid duplicate calls
  const onCompleteCalledRef = useRef(false);

  const handleViewableItemsChanged = useRef(({ viewableItems }) => {
    if (viewableItems?.length) {
      const nextIndex = viewableItems[0]?.index ?? 0;
      if (typeof nextIndex === "number") {
        setActivePage(nextIndex);
      }
    }
  });

  const triggerPageFlip = useCallback(
    (direction) => {
      if (!direction || flipLockRef.current) return;
      const targetIndex = activePage + direction;
      if (targetIndex < 0 || targetIndex > pages.length - 1) return;

      audio?.playPageFlip?.();

      if (reducedMotion) {
        flipAnim.setValue(0);
        if (listRef.current) {
          try {
            listRef.current.scrollToIndex({ index: targetIndex, animated: false });
          } catch (_e) {
            if (pageWidth) {
              listRef.current.scrollToOffset({ offset: targetIndex * (pageWidth + pageGap), animated: false });
            }
          }
        }
        setActivePage(targetIndex);
        return;
      }

      flipLockRef.current = true;
      flipAnim.setValue(0);

      Animated.sequence([
        Animated.timing(flipAnim, {
          toValue: direction > 0 ? -1 : 1,
          duration: 160,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(flipAnim, {
          toValue: 0,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        flipLockRef.current = false;
      });

      if (listRef.current) {
        try {
          listRef.current.scrollToIndex({ index: targetIndex, animated: true });
        } catch (_e) {
          if (pageWidth) {
            listRef.current.scrollToOffset({ offset: targetIndex * (pageWidth + pageGap), animated: true });
          }
        }
      }
      setActivePage(targetIndex);
    },
    [activePage, pages.length, flipAnim, pageWidth, pageGap, reducedMotion, audio],
  );

  const flipRotation = flipAnim.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ["6deg", "0deg", "-6deg"],
  });

  const perspective = Math.max(620, Math.round((pageWidth || scaleSpacing(SPACING.xl)) * 1.6));

  // Reset when pages change
  useEffect(() => {
    setActivePage(0);
    onCompleteCalledRef.current = false;
    if (listRef.current) {
      try {
        listRef.current.scrollToOffset({ offset: 0, animated: false });
      } catch (_e) { /* noop */ }
    }
  }, [pages]);

  // NARRATIVE-FIRST FLOW: Call onComplete when user has read through the narrative
  // Triggered when user reaches and views the last page
  useEffect(() => {
    if (
      onComplete &&
      !onCompleteCalledRef.current &&
      pages.length > 0 &&
      activePage === pages.length - 1
    ) {
      onCompleteCalledRef.current = true;
      onComplete();
    }
  }, [activePage, pages.length, onComplete]);

  const renderItem = useCallback(({ item, index }) => {
    const isLastPage = index === pages.length - 1;
    const entryNumber = String(item.segmentIndex + 1).padStart(2, "0");
    const entryLabel =
      item.totalPagesForSegment > 1
        ? `Journal Entry ${entryNumber} - Page ${String(item.pageIndex + 1).padStart(2, "0")}/${String(item.totalPagesForSegment).padStart(2, "0")}`
        : `Journal Entry ${entryNumber}`;

    const showReveal = showDecisionPrompt && isLastPage;

    // Only render typewriter if this page is active or very close to active
    // This prevents off-screen typewriters from consuming resources
    const isActive = index === activePage;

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
        <View style={[styles.pageBackground, { borderRadius: blockRadius }]}>
          {/* Content with airy gallery paper margins */}
          <ScrollView
            style={{ flex: 1, zIndex: 11 }}
            nestedScrollEnabled
            contentContainerStyle={{
              paddingHorizontal: NOIR_PADDING.horizontal,
              paddingVertical: NOIR_PADDING.vertical,
              gap: scaleSpacing(SPACING.xs),
              paddingBottom: scaleSpacing(SPACING.xxl),
            }}
            showsVerticalScrollIndicator={false}
          >
            <Text
              style={[
                styles.noirLabel,
                {
                  letterSpacing: compact ? 1.8 : 2.4,
                },
              ]}
            >
              {entryLabel.toUpperCase()}
            </Text>

            <TypewriterText
              text={item.text}
              speed={8}
              delay={100}
              isActive={isActive}
              isFinished={completedPages.has(index)}
              reducedMotion={reducedMotion}
              onComplete={() => setCompletedPages((prev) => new Set(prev).add(index))}
              style={styles.noirText}
            />
            {completedPages.has(index) && !isLastPage && (
              <View style={styles.nextPageCueContainer}>
                <PulsingArrow reducedMotion={reducedMotion} />
              </View>
            )}

            {/* Decision Button */}
            {showReveal && (
              <Pressable
                style={({ pressed }) => [
                  styles.choiceButton,
                  { borderRadius: 999, marginTop: scaleSpacing(SPACING.md) },
                  pressed && styles.choiceButtonPressed,
                ]}
                onPress={onRevealDecision}
                accessibilityRole="button"
                accessibilityLabel="Seal your path"
              >
                <Text style={styles.choiceButtonText}>
                  Seal Your Path
                </Text>
              </Pressable>
            )}
          </ScrollView>

          {/* Margin Tap Zones sit cleanly above ScrollView in outer margins only */}
          <Pressable
            style={[styles.tapZone, styles.tapZoneLeft]}
            disabled={index === 0}
            onPress={() => triggerPageFlip(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous page"
          />
          <Pressable
            style={[styles.tapZone, styles.tapZoneRight]}
            disabled={isLastPage}
            onPress={() => triggerPageFlip(1)}
            accessibilityRole="button"
            accessibilityLabel="Next page"
          />

          {/* Page Number */}
          <View style={styles.pageStamp} pointerEvents="none">
            <Text style={styles.noirPageStampText}>
              {`PAGE ${String(index + 1).padStart(2, "0")}`}
            </Text>
          </View>
        </View>
      </View>
    );
  }, [
    activePage,
    completedPages,
    showDecisionPrompt,
    pageWidth,
    blockRadius,
    pageGap,
    scaleSpacing,
    compact,
    pages.length,
    triggerPageFlip,
    onRevealDecision,
    pageHeight,
    reducedMotion,
  ]);

  // Guarded AFTER the hooks: an early return above useCallback made this
  // component's hook count depend on a prop, which is a crash the moment a
  // mounted instance ever sees an empty pages array.
  if (!pages.length) return null;

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.container,
        style,
        {
          borderRadius: blockRadius,
          borderColor: palette.border,
          paddingHorizontal: sectionPaddingH,
          paddingVertical: sectionPaddingV,
          gap: pageGap,
        },
      ]}
    >
      <Animated.View
        style={{
          transform: [{ perspective }, { rotateY: flipRotation }],
          width: '100%',
        }}
      >
        <FlatList
          ref={listRef}
          data={pages}
          keyExtractor={(item) => item.key}
          horizontal
          pagingEnabled
          scrollEnabled={false}
          showsHorizontalScrollIndicator={false}
          snapToAlignment="center"
          decelerationRate="fast"
          renderItem={renderItem}
          viewabilityConfig={viewabilityConfig.current}
          onViewableItemsChanged={handleViewableItemsChanged.current}
          // OPTIMIZATIONS
          initialNumToRender={1}
          maxToRenderPerBatch={1}
          windowSize={3}
          removeClippedSubviews={true}
        />
      </Animated.View>

      {/* Navigation Arrows */}
      <Pressable
        style={[
          styles.arrow,
          styles.arrowLeft,
          {
            width: arrowSize,
            height: arrowSize,
            borderRadius: arrowSize / 2,
            transform: [{ translateY: -arrowSize / 2 }],
          },
          activePage === 0 && styles.arrowDisabled,
        ]}
        onPress={() => triggerPageFlip(-1)}
        disabled={activePage === 0}
        accessibilityRole="button"
        accessibilityLabel="Previous page"
      >
        <Text style={[styles.arrowLabel, { fontSize: arrowFontSize }]}>{"<"}</Text>
      </Pressable>

      <Pressable
        style={[
          styles.arrow,
          styles.arrowRight,
          {
            width: arrowSize,
            height: arrowSize,
            borderRadius: arrowSize / 2,
            transform: [{ translateY: -arrowSize / 2 }],
          },
          activePage === pages.length - 1 && styles.arrowDisabled,
        ]}
        onPress={() => triggerPageFlip(1)}
        disabled={activePage === pages.length - 1}
        accessibilityRole="button"
        accessibilityLabel="Next page"
      >
        <Text style={[styles.arrowLabel, { fontSize: arrowFontSize }]}>{">"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    position: "relative",
  },
  page: {
    overflow: "hidden",
    backgroundColor: "#FDFBF7",
    borderWidth: 1,
    borderColor: "rgba(31, 34, 36, 0.08)",
    shadowColor: "#1F2224",
    shadowOpacity: 0.10,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  pageBackground: {
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: "#FDFBF7",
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
    fontFamily: FONTS.primary,
    fontSize: 11,
    color: "#7A8085",
    letterSpacing: 2.2,
  },
  noirText: {
    fontFamily: FONTS.secondary,
    fontSize: 18,
    lineHeight: 29,
    color: "#1F2224",
  },
  pageStamp: {
    position: "absolute",
    bottom: 16,
    alignSelf: "center",
    opacity: 0.6,
  },
  noirPageStampText: {
    fontFamily: FONTS.primary,
    fontSize: 11,
    color: "#7A8085",
    letterSpacing: 1.8,
  },
  arrow: {
    position: "absolute",
    top: "50%",
    backgroundColor: "#FDFBF7",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 20,
    shadowColor: "#1F2224",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
    borderWidth: 1,
    borderColor: "rgba(31, 34, 36, 0.10)",
  },
  arrowLeft: { left: 4 },
  arrowRight: { right: 4 },
  arrowDisabled: { opacity: 0 },
  arrowLabel: {
    color: "#1F2224",
    fontFamily: FONTS.secondary,
    marginBottom: 2,
  },
  choiceButton: {
    backgroundColor: "#FDFBF7",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(31, 34, 36, 0.12)",
    shadowColor: "#1F2224",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
    alignSelf: 'center',
  },
  choiceButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  choiceButtonText: {
    fontFamily: FONTS.secondary,
    color: "#1F2224",
    fontSize: 16.5,
  },
  nextPageCueContainer: {
    alignItems: 'flex-end',
    marginTop: 8,
    marginRight: 12,
  },
  nextPageCue: {
    fontFamily: FONTS.secondary,
    fontSize: 18,
    color: "#B88B36",
  },
});
