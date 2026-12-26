/**
 * StoryGenerationOverlay
 *
 * Displays a loading overlay while story content is being generated.
 * Shows progress and provides cancel option.
 */

import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import { GENERATION_STATUS, GENERATION_TYPE } from '../hooks/useStoryGeneration';
import { useGameStateOptional } from '../context/GameContext';

const QUOTES = [
  'The map is not found. It answers.',
  'A wrong reading still leaves a line.',
  'Marden keeps two versions of every street.',
  'What returns as a motif is asking to be named.',
  'The Other Reader walks the road you refused.',
  'Every belief is a lantern and a blindfold.',
  'The hidden world hates a clean outline.',
  'Some doors open only after you misread them.',
];

// Diegetic loading messages for unexpected path choices
const CACHE_MISS_MESSAGES = {
  titles: [
    'Reading a New Line',
    'The Map Is Redrawing',
    'Following the Road Not Taken',
    'Letting Marden Answer',
    'Tracing an Unexpected Thread',
  ],
  progress: [
    'Listening for the next anomaly...',
    'Threading your fragments through the dark...',
    'Following the belief you sealed...',
    'Finding what this path reveals...',
    'Letting the Under-Map settle...',
  ],
  hints: [
    'The hidden world rarely travels in straight lines...',
    'A fragment can return sharper than it arrived...',
    'Every belief opens one door and darkens another...',
    'The map remembers what you connected...',
    'You surprised Marden. Now it has to answer...',
  ],
};

// Noir-themed error messages (zero em dashes per house style)
const ERROR_MESSAGES = {
  network: [
    "The line went dead. The city's wires do not reach this far tonight.",
    "Static on the line. Someone does not want this dossier read.",
    "Connection lost, like a witness who saw too much.",
  ],
  timeout: [
    "Time ran out, like sand through a dead man's fingers.",
    "The clock stopped ticking. Some chapters take longer to surface.",
    "Patience. Even the longest night turns eventually.",
  ],
  api: [
    "The informant backed out. Check your desk settings and try again.",
    "Access denied. The key does not fit this lock tonight.",
    "Your contact went cold. Review your connection in Settings.",
  ],
  blocked: [
    "The dossier hit a wall. Some truths refuse to stay on paper.",
    "Redacted. The city is holding this page back.",
    "The line went quiet. Pull the thread again from another angle.",
  ],
  generic: [
    "The line went dim. The map still has another angle.",
    "The descent stalled. Even hidden worlds hit locked doors.",
    "Something shifted in the dark. Try the reading again.",
  ],
};

function getNoirError(errorMessage) {
  const lower = String(errorMessage || '').toLowerCase();
  let category = 'generic';
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('connection')) {
    category = 'network';
  } else if (lower.includes('timeout') || lower.includes('timed out')) {
    category = 'timeout';
  } else if (lower.includes('api') || lower.includes('key') || lower.includes('401') || lower.includes('403')) {
    category = 'api';
  } else if (lower.includes('blocked') || lower.includes('safety') || lower.includes('content')) {
    category = 'blocked';
  }

  const messages = ERROR_MESSAGES[category];
  // Deterministic index derived from error string so memoized copy stays pure
  let hash = 0;
  for (let i = 0; i < lower.length; i += 1) {
    hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  }
  return messages[hash % messages.length];
}

export default function StoryGenerationOverlay({
  visible,
  status,
  progress,
  error,
  generationType,
  isPreloading,
  isCacheMiss = false,
  retryAttempt = 0,
  maxRetries = 3,
  isFallback = false,
  shouldAutoRetry = false,
  reducedMotion = false,
  onCancel,
  onRetry,
  onAutoRetry,
  onGoToSettings,
  onBackToHub,
}) {
  const gameState = useGameStateOptional();
  const rm = reducedMotion || Boolean(gameState?.progress?.settings?.reducedMotion);
  const autoRetryTriggeredRef = useRef(false);

  useEffect(() => {
    if (shouldAutoRetry && !autoRetryTriggeredRef.current && onAutoRetry) {
      autoRetryTriggeredRef.current = true;
      const timer = setTimeout(() => {
        onAutoRetry();
      }, 1500);
      return () => clearTimeout(timer);
    }
    if (!shouldAutoRetry) {
      autoRetryTriggeredRef.current = false;
    }
    return undefined;
  }, [shouldAutoRetry, onAutoRetry]);

  const spinAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const quoteIndex = useRef(Math.floor(Math.random() * QUOTES.length)).current;
  const cacheMissIndex = useRef(Math.floor(Math.random() * CACHE_MISS_MESSAGES.titles.length)).current;

  const noirError = useMemo(() => (error ? getNoirError(error) : null), [error]);

  const spinLoopRef = useRef(null);
  const pulseLoopRef = useRef(null);

  useEffect(() => {
    if (visible && status === GENERATION_STATUS.GENERATING && !rm) {
      spinAnim.setValue(0);
      pulseAnim.setValue(1);

      spinLoopRef.current = Animated.loop(
        Animated.timing(spinAnim, {
          toValue: 1,
          duration: 2000,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      );
      spinLoopRef.current.start();

      pulseLoopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.1,
            duration: 1000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      );
      pulseLoopRef.current.start();
    } else {
      if (spinLoopRef.current) {
        spinLoopRef.current.stop();
        spinLoopRef.current = null;
      }
      if (pulseLoopRef.current) {
        pulseLoopRef.current.stop();
        pulseLoopRef.current = null;
      }
      spinAnim.stopAnimation();
      pulseAnim.stopAnimation();
      spinAnim.setValue(0);
      pulseAnim.setValue(1);
    }

    return () => {
      if (spinLoopRef.current) spinLoopRef.current.stop();
      if (pulseLoopRef.current) pulseLoopRef.current.stop();
      spinAnim.stopAnimation();
      pulseAnim.stopAnimation();
    };
  }, [visible, status, rm, spinAnim, pulseAnim]);

  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const isGenerating = status === GENERATION_STATUS.GENERATING;
  const hasError = status === GENERATION_STATUS.ERROR;
  const notConfigured = status === GENERATION_STATUS.NOT_CONFIGURED;
  const isDev = typeof __DEV__ !== 'undefined' && Boolean(__DEV__);

  const isPreloadingContent = isPreloading || generationType === GENERATION_TYPE.PRELOAD;

  const retryStatusText = retryAttempt > 0
    ? `Attempt ${retryAttempt + 1}/${maxRetries}`
    : null;

  let progressText;
  if (isFallback) {
    progressText = 'Drawing from the sealed archive...';
  } else if (progress?.total > 0) {
    if (isPreloadingContent) {
      progressText = `Unsealing dossier ${progress.current}/${progress.total}...`;
    } else if (isCacheMiss) {
      progressText = CACHE_MISS_MESSAGES.progress[cacheMissIndex];
    } else {
      progressText = `Assembling dossier ${progress.current}/${progress.total}...`;
    }
  } else if (isCacheMiss) {
    progressText = CACHE_MISS_MESSAGES.progress[cacheMissIndex];
  } else {
    progressText = 'Listening for Marden to answer...';
  }

  if (retryStatusText && !isFallback) {
    progressText = `${progressText} (${retryStatusText})`;
  }

  const titleText = hasError
    ? 'The Line Went Dead'
    : notConfigured
      ? 'No Signal on the Wire'
      : isFallback
        ? 'Sealed Archive Copy'
        : isPreloadingContent
          ? 'Unsealing Next Dossier'
          : isCacheMiss
            ? CACHE_MISS_MESSAGES.titles[cacheMissIndex]
            : 'Marden Is Answering';

  const hintText = isFallback
    ? 'The wire fell quiet. Pulling the nearest sealed ledger from the archive.'
    : isPreloadingContent
      ? 'Preparing the next pages while the rain holds...'
      : isCacheMiss
        ? CACHE_MISS_MESSAGES.hints[cacheMissIndex]
        : retryAttempt > 0
          ? `The wire slipped. Trying the line again (${maxRetries - retryAttempt} left)...`
          : 'Ink is settling onto the next dossier in your hand...';

  const handleRequestClose = () => {
    if (isGenerating && onCancel) {
      onCancel();
      return;
    }
    if ((hasError || notConfigured) && onBackToHub) {
      onBackToHub();
      return;
    }
    onCancel?.();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={rm ? 'none' : 'fade'}
      statusBarTranslucent
      onRequestClose={handleRequestClose}
    >
      <View style={styles.overlay}>
        <LinearGradient
          colors={['rgba(10, 10, 15, 0.95)', 'rgba(20, 20, 30, 0.98)']}
          style={styles.gradient}
        >
          <View style={styles.content}>
            <Text style={styles.title}>
              {titleText}
            </Text>

            {isGenerating && (
              <Animated.View
                style={[
                  styles.spinnerContainer,
                  { transform: [{ rotate: spin }, { scale: pulseAnim }] },
                ]}
              >
                <View style={styles.spinner}>
                  <View style={styles.spinnerInner} />
                </View>
              </Animated.View>
            )}

            {hasError && (
              <View style={styles.errorIcon}>
                <Text style={styles.errorIconText}>!</Text>
              </View>
            )}

            {notConfigured && (
              <View style={styles.configIcon}>
                <Text style={styles.configIconText}>?</Text>
              </View>
            )}

            {isGenerating && (
              <>
                <Text style={styles.statusText}>{progressText}</Text>
                <Text style={styles.hintText}>{hintText}</Text>
                <Text style={styles.quoteText}>{QUOTES[quoteIndex]}</Text>
              </>
            )}

            {hasError && (
              <>
                {shouldAutoRetry ? (
                  <>
                    <Text style={styles.statusText}>Reconnecting the wire...</Text>
                    <Text style={styles.hintText}>
                      The line broke in the storm. Picking up where you left off...
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.errorText}>
                      {noirError || 'The trail went cold.'}
                    </Text>
                    {isDev && error ? (
                      <Text style={styles.technicalError}>
                        {error}
                      </Text>
                    ) : null}
                    <Text style={styles.blockingText}>
                      Check your connection and pull the thread again.
                    </Text>
                    <View style={styles.buttonRow}>
                      {onRetry && (
                        <Pressable
                          style={styles.button}
                          onPress={onRetry}
                          accessibilityRole="button"
                          accessibilityLabel="Try again"
                        >
                          <Text style={styles.buttonText}>Try Again</Text>
                        </Pressable>
                      )}
                      {onGoToSettings && (
                        <Pressable
                          style={[styles.button, styles.secondaryButton]}
                          onPress={onGoToSettings}
                          accessibilityRole="button"
                          accessibilityLabel="Open Settings"
                        >
                          <Text style={styles.buttonText}>Settings</Text>
                        </Pressable>
                      )}
                    </View>
                    {onBackToHub && (
                      <Pressable
                        style={styles.backButton}
                        onPress={onBackToHub}
                        accessibilityRole="button"
                        accessibilityLabel="Return to Case Files"
                      >
                        <Text style={styles.backText}>Return to Case Files</Text>
                      </Pressable>
                    )}
                  </>
                )}
              </>
            )}

            {notConfigured && (
              <>
                <Text style={styles.configText}>
                  Marden's deeper dossiers cannot arrive while the city wire is offline.
                </Text>
                <Text style={styles.hintText}>
                  Open Settings to check your archive connection before continuing past Chapter 1A.
                </Text>
                <Text style={styles.blockingText}>
                  No line, no letter. That is how it works in this town.
                </Text>
                {onGoToSettings && (
                  <Pressable
                    style={styles.button}
                    onPress={onGoToSettings}
                    accessibilityRole="button"
                    accessibilityLabel="Open Settings"
                  >
                    <Text style={styles.buttonText}>Open Settings</Text>
                  </Pressable>
                )}
                {onBackToHub && (
                  <Pressable
                    style={styles.backButton}
                    onPress={onBackToHub}
                    accessibilityRole="button"
                    accessibilityLabel="Return to Case Files"
                  >
                    <Text style={styles.backText}>Return to Case Files</Text>
                  </Pressable>
                )}
              </>
            )}

            {isGenerating && onCancel && (
              <Pressable
                style={styles.cancelButton}
                onPress={onCancel}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            )}
          </View>
        </LinearGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gradient: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
    maxWidth: 400,
  },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.xl,
    color: '#E8D5B5',
    textAlign: 'center',
    marginBottom: SPACING.xl,
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  spinnerContainer: {
    marginBottom: SPACING.lg,
  },
  spinner: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    borderColor: 'rgba(232, 213, 181, 0.3)',
    borderTopColor: '#E8D5B5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  spinnerInner: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: 'rgba(232, 213, 181, 0.2)',
    borderBottomColor: '#E8D5B5',
  },
  statusText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.md,
    color: '#E8D5B5',
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  hintText: {
    fontFamily: FONTS.sansItalic,
    fontSize: FONT_SIZES.sm,
    color: 'rgba(232, 213, 181, 0.85)',
    textAlign: 'center',
    marginBottom: SPACING.lg,
  },
  quoteText: {
    fontFamily: FONTS.sansItalic,
    fontSize: FONT_SIZES.sm,
    color: 'rgba(232, 213, 181, 0.78)',
    textAlign: 'center',
    marginTop: SPACING.md,
    paddingHorizontal: SPACING.md,
  },
  errorIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(220, 98, 89, 0.25)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.lg,
    borderWidth: 2,
    borderColor: COLORS.bloodRed,
  },
  errorIconText: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 40,
    color: COLORS.bloodRed,
  },
  errorText: {
    fontFamily: FONTS.sansItalic,
    fontSize: FONT_SIZES.md,
    color: '#E8D5B5',
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  technicalError: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.xs,
    color: COLORS.bloodRed,
    textAlign: 'center',
    marginBottom: SPACING.md,
  },
  blockingText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: 'rgba(232, 213, 181, 0.82)',
    textAlign: 'center',
    marginBottom: SPACING.lg,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  configIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(232, 213, 181, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.lg,
    borderWidth: 2,
    borderColor: '#E8D5B5',
  },
  configIconText: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 40,
    color: '#E8D5B5',
  },
  configText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.md,
    color: '#E8D5B5',
    textAlign: 'center',
    marginBottom: SPACING.md,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  button: {
    backgroundColor: 'rgba(232, 213, 181, 0.2)',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#E8D5B5',
  },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(232, 213, 181, 0.6)',
  },
  buttonText: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.sm,
    color: '#E8D5B5',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  cancelButton: {
    marginTop: SPACING.xl,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
  },
  cancelText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: 'rgba(232, 213, 181, 0.82)',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  backButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderTopWidth: 1,
    borderTopColor: 'rgba(232, 213, 181, 0.2)',
    width: '100%',
    alignItems: 'center',
    marginTop: SPACING.xl,
    paddingTop: SPACING.lg,
  },
  backText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: 'rgba(232, 213, 181, 0.8)',
    letterSpacing: 1,
  },
});
