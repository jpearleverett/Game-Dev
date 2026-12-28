import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

const DEFAULT_PLACEMENT = {
  topOffset: 58,
  bottomOffset: null,
  horizontalInset: 16,
  leftInset: null,
  rightInset: null,
};
let sharedPlacement = { ...DEFAULT_PLACEMENT };
const placementListeners = new Set();

let sharedToastVisible = false;
const visibilityListeners = new Set();

let sharedSuppressed = false;
const suppressionListeners = new Set();

function emitSuppressed(suppressed) {
  const next = Boolean(suppressed);
  if (next === sharedSuppressed) return;
  sharedSuppressed = next;
  suppressionListeners.forEach((fn) => {
    try { fn(next); } catch (_e) { /* ignore */ }
  });
}

/**
 * Cleanly suppress floating AchievementToast overlays on distraction-free
 * screens (UnderMapScreen during active play, CaseFileScreen during reading).
 */
export function setAchievementToastSuppressed(suppressed) {
  emitSuppressed(Boolean(suppressed));
}

function emitToastVisible(visible) {
  const next = Boolean(visible);
  if (next === sharedToastVisible) return;
  sharedToastVisible = next;
  visibilityListeners.forEach((fn) => {
    try { fn(next); } catch (_e) { /* ignore */ }
  });
}

/**
 * Subscribe to whether an AchievementToast is currently visible so screens with
 * a bottom footer rail (e.g. UnderMapScreen) can cleanly fade footer links to
 * opacity 0 while the toast occupies the bottom rail (0px overlap!).
 */
export function subscribeAchievementToastVisible(listener) {
  if (typeof listener !== 'function') return () => {};
  visibilityListeners.add(listener);
  try { listener(sharedToastVisible); } catch (_e) { /* ignore */ }
  return () => {
    visibilityListeners.delete(listener);
  };
}

function emitPlacement(next) {
  if (
    next.topOffset === sharedPlacement.topOffset
    && next.bottomOffset === sharedPlacement.bottomOffset
    && next.horizontalInset === sharedPlacement.horizontalInset
    && next.leftInset === sharedPlacement.leftInset
    && next.rightInset === sharedPlacement.rightInset
  ) {
    return;
  }
  sharedPlacement = next;
  placementListeners.forEach((fn) => {
    try { fn(next); } catch (_e) { /* ignore */ }
  });
}

/**
 * Allows screens to dock the opaque floating AchievementToast cleanly inside
 * their exact 0px-overlap safe lane:
 *  - CaseFileScreen: `{ topOffset: 12, leftInset: 86, rightInset: 124 }` (exact gap between < DESK and ◆ clues + ?)
 *  - UnderMapScreen: `{ bottomOffset: 6, horizontalInset: 16 }` (replaces footer links rail cleanly)
 */
export function setAchievementToastPlacement({
  topOffset,
  bottomOffset = null,
  horizontalInset,
  leftInset = null,
  rightInset = null,
} = {}) {
  const hasBottom = bottomOffset !== null && bottomOffset !== undefined && Number.isFinite(Number(bottomOffset)) && Number(bottomOffset) >= 0;
  const nextBottom = hasBottom ? Number(bottomOffset) : null;
  const nextTop = Number.isFinite(Number(topOffset)) && Number(topOffset) >= 0
    ? Number(topOffset)
    : DEFAULT_PLACEMENT.topOffset;
  const nextInset = Number.isFinite(Number(horizontalInset)) && Number(horizontalInset) >= 0
    ? Number(horizontalInset)
    : DEFAULT_PLACEMENT.horizontalInset;
  const nextLeft = leftInset !== null && leftInset !== undefined && Number.isFinite(Number(leftInset)) && Number(leftInset) >= 0
    ? Number(leftInset)
    : null;
  const nextRight = rightInset !== null && rightInset !== undefined && Number.isFinite(Number(rightInset)) && Number(rightInset) >= 0
    ? Number(rightInset)
    : null;
  emitPlacement({
    topOffset: nextTop,
    bottomOffset: nextBottom,
    horizontalInset: nextInset,
    leftInset: nextLeft,
    rightInset: nextRight,
  });
}

/**
 * Backwards-compatible wrapper updating only topOffset (clearing bottomOffset).
 */
export function setAchievementToastTopOffset(px) {
  const nextTop = Number.isFinite(Number(px)) && Number(px) >= 0
    ? Number(px)
    : DEFAULT_PLACEMENT.topOffset;
  emitPlacement({
    topOffset: nextTop,
    bottomOffset: null,
    horizontalInset: sharedPlacement.horizontalInset,
    leftInset: sharedPlacement.leftInset,
    rightInset: sharedPlacement.rightInset,
  });
}

/**
 * Backwards-compatible wrapper updating bottomOffset cleanly.
 */
export function setAchievementToastBottomOffset(px) {
  const nextBottom = Number.isFinite(Number(px)) && Number(px) >= 0 ? Number(px) : null;
  emitPlacement({
    topOffset: sharedPlacement.topOffset,
    bottomOffset: nextBottom,
    horizontalInset: sharedPlacement.horizontalInset,
    leftInset: sharedPlacement.leftInset,
    rightInset: sharedPlacement.rightInset,
  });
}

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}

/**
 * Dedicated opaque non-occluding floating achievement ribbon (ZERO flex layout
 * shift, ZERO overlap with < DESK / ◆ clues / ? / UNDO / RETRY / GOLD / grid / truths / footer links).
 * Supports top-docked (`topOffset`), asymmetric horizontal margins (`leftInset`/`rightInset`),
 * or tap-to-dismiss bottom footer rail (`bottomOffset`).
 */
export default function AchievementToast({
  toast,
  onDismiss,
  reducedMotion = false,
  topOffset = null,
  bottomOffset = null,
  horizontalInset = null,
  leftInset = null,
  rightInset = null,
}) {
  const insets = useSafeInsetsOptional();
  const topInset = Math.max(0, Math.min(insets?.top || 0, 48));
  const bottomInset = Math.max(0, Math.min(insets?.bottom || 0, 40));
  const [dynamicPlacement, setDynamicPlacement] = useState(sharedPlacement);
  const [suppressed, setSuppressed] = useState(sharedSuppressed);

  useEffect(() => {
    placementListeners.add(setDynamicPlacement);
    setDynamicPlacement(sharedPlacement);
    suppressionListeners.add(setSuppressed);
    setSuppressed(sharedSuppressed);
    return () => {
      placementListeners.delete(setDynamicPlacement);
      suppressionListeners.delete(setSuppressed);
    };
  }, []);

  const hasToast = Boolean(toast?.achievement) && !suppressed;
  useEffect(() => {
    emitToastVisible(hasToast);
    return () => {
      if (hasToast) emitToastVisible(false);
    };
  }, [hasToast]);

  const effectiveBottomOffset = Number.isFinite(Number(bottomOffset)) && bottomOffset !== null
    ? Number(bottomOffset)
    : dynamicPlacement.bottomOffset;
  const useBottomAnchor = effectiveBottomOffset !== null && effectiveBottomOffset !== undefined;
  const effectiveTopOffset = Number.isFinite(Number(topOffset)) && topOffset !== null
    ? Number(topOffset)
    : dynamicPlacement.topOffset;
  const effectiveHorizontalInset = Number.isFinite(Number(horizontalInset)) && horizontalInset !== null
    ? Number(horizontalInset)
    : dynamicPlacement.horizontalInset;
  const resolvedLeft = leftInset !== null && leftInset !== undefined && Number.isFinite(Number(leftInset))
    ? Number(leftInset)
    : dynamicPlacement.leftInset !== null && dynamicPlacement.leftInset !== undefined
      ? dynamicPlacement.leftInset
      : effectiveHorizontalInset;
  const resolvedRight = rightInset !== null && rightInset !== undefined && Number.isFinite(Number(rightInset))
    ? Number(rightInset)
    : dynamicPlacement.rightInset !== null && dynamicPlacement.rightInset !== undefined
      ? dynamicPlacement.rightInset
      : effectiveHorizontalInset;
  const resolvedTop = topInset + effectiveTopOffset;
  const resolvedBottom = Math.max(bottomInset + 4, Number(effectiveBottomOffset || 0));
  const compactMode = (resolvedLeft + resolvedRight) >= 180;
  const enterOffset = useBottomAnchor ? 14 : -16;
  const exitOffset = useBottomAnchor ? 10 : -12;

  const translateY = useRef(new Animated.Value(reducedMotion ? 0 : enterOffset)).current;
  const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    if (!toast) return undefined;
    let cancelled = false;
    let enterAnim = null;
    let exitAnim = null;

    if (reducedMotion) {
      translateY.setValue(0);
      opacity.setValue(1);
    } else {
      translateY.setValue(enterOffset);
      opacity.setValue(0);
      enterAnim = Animated.parallel([
        Animated.timing(translateY, {
          toValue: 0,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]);
      enterAnim.start();
    }

    const timer = setTimeout(() => {
      if (cancelled) return;
      if (reducedMotion) {
        onDismiss?.();
        return;
      }
      exitAnim = Animated.parallel([
        Animated.timing(translateY, {
          toValue: exitOffset,
          duration: 170,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
      ]);
      exitAnim.start(({ finished }) => {
        if (!cancelled && finished) {
          onDismiss?.();
        }
      });
    }, 1800);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      enterAnim?.stop();
      exitAnim?.stop();
      translateY.stopAnimation();
      opacity.stopAnimation();
    };
  }, [toast, onDismiss, opacity, translateY, reducedMotion, enterOffset, exitOffset]);

  if (!hasToast) return null;
  const { achievement, count } = toast;
  const suffix = count > 1 ? ` (+${count - 1})` : '';

  const content = (
    <View
      style={[
        styles.inner,
        compactMode && styles.innerCompact,
        useBottomAnchor && styles.innerBottomRail,
      ]}
      accessibilityLabel={`Achievement unlocked: ${achievement.title}`}
    >
      <Text style={styles.ribbonText} numberOfLines={1}>
        <Text style={styles.ribbonPrefix}>{compactMode ? '✦ ' : '✦ ACHIEVEMENT · '}</Text>
        {achievement.title}
        {suffix}
      </Text>
    </View>
  );

  return (
    <Animated.View
      testID="achievement-toast-banner"
      pointerEvents={useBottomAnchor ? 'box-none' : 'none'}
      accessibilityLiveRegion="polite"
      style={[
        styles.wrap,
        {
          ...(useBottomAnchor ? { bottom: resolvedBottom } : { top: resolvedTop }),
          left: resolvedLeft,
          right: resolvedRight,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      {useBottomAnchor && typeof onDismiss === 'function' ? (
        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel={`Dismiss achievement notification: ${achievement.title}`}
        >
          {content}
        </Pressable>
      ) : content}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    zIndex: 1000,
    elevation: 50,
    borderRadius: 10,
    backgroundColor: '#0F131E',
    borderWidth: 1.2,
    borderColor: 'rgba(241,197,114,0.68)',
    shadowColor: '#000',
    shadowOpacity: 0.72,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    overflow: 'hidden',
  },
  inner: {
    minHeight: 30,
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerCompact: {
    minHeight: 28,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  innerBottomRail: {
    height: 38,
    minHeight: 38,
    paddingVertical: 4,
  },
  ribbonText: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 11.5,
    lineHeight: 15,
    color: COLORS.textPrimary,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  ribbonPrefix: {
    fontFamily: FONTS.monoBold,
    fontSize: 9.5,
    letterSpacing: 0.85,
    color: '#F1C572',
  },
});
