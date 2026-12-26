import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';
import PrimaryButton from './PrimaryButton';
import * as Updates from 'expo-updates';
import { recordError } from '../services/ErrorReporting';
import { clearStoredProgress } from '../storage/progressStorage';
import { clearGeneratedStory } from '../storage/generatedStoryStorage';
import { showConfirm } from '../utils/crossPlatformAlert';

function useSafeInsetsOptional() {
  try {
    return useSafeAreaInsets();
  } catch (_e) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
}

function ErrorFallback({ error, onRestart, onResetCaseFiles }) {
  const insets = useSafeInsetsOptional();
  const isDev = typeof __DEV__ !== 'undefined' && Boolean(__DEV__);

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(24, (insets?.top || 0) + 16),
          paddingBottom: Math.max(24, (insets?.bottom || 0) + 16),
          paddingLeft: Math.max(24, (insets?.left || 0) + 16),
          paddingRight: Math.max(24, (insets?.right || 0) + 16),
        },
      ]}
    >
      <View style={styles.content}>
        <Text style={styles.title}>CASE FILE CORRUPTED</Text>
        <Text style={styles.message}>
          The investigation hit a dead end. Reload the desk to pick up the trail.
        </Text>
        {isDev && error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>
              {error?.toString?.() || String(error)}
            </Text>
          </View>
        ) : null}
        <PrimaryButton
          label="RELOAD SYSTEM"
          onPress={onRestart}
        />
        <Pressable
          onPress={onResetCaseFiles}
          style={styles.resetLink}
          accessibilityRole="button"
          accessibilityLabel="Reset case files"
        >
          <Text style={styles.resetLinkText}>Still landing here? Reset case files</Text>
        </Pressable>
      </View>
    </View>
  );
}

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Uncaught error:', error, errorInfo);
    // Persist for post-hoc diagnosis (see src/services/ErrorReporting.js).
    recordError(error, {
      fatal: true,
      source: 'error-boundary',
      componentStack: errorInfo?.componentStack || null,
    });
  }

  handleRestart = async () => {
    try {
      await Updates.reloadAsync();
    } catch (_e) {
      // Fallback if Updates is not available (e.g. in dev client or web)
      this.setState({ hasError: false, error: null });
    }
  };

  // A reload was the ONLY recovery, so any crash originating in the persisted
  // save became an unbreakable loop: reload, rehydrate the same bad state,
  // crash, with no way out but deleting the app. This is the escape hatch.
  handleResetCaseFiles = () => {
    showConfirm(
      'Reset Case Files',
      'This erases your saved progress and every generated chapter, then restarts. '
        + 'Use it only if reloading keeps landing here.',
      async () => {
        try {
          await clearStoredProgress();
        } catch (e) {
          console.warn('[ErrorBoundary] Failed to clear progress:', e?.message || e);
        }
        try {
          const storyMod = require('../services/StoryGenerationService');
          const storySvc = storyMod?.storyGenerationService || storyMod?.default;
          await storySvc?.resetGeneratedContent?.();
        } catch (e) {
          console.warn('[ErrorBoundary] Failed to reset story generation service:', e?.message || e);
        }
        try {
          await clearGeneratedStory();
        } catch (e) {
          console.warn('[ErrorBoundary] Failed to clear generated story:', e?.message || e);
        }
        try {
          const { clearComicPanelCache } = require('../services/ComicPanelService');
          await clearComicPanelCache?.();
        } catch (_e) { /* optional */ }
        this.handleRestart();
      },
      {
        confirmText: 'Erase and restart',
        cancelText: 'Cancel',
        destructive: true,
      },
    );
  };

  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          error={this.state.error}
          onRestart={this.handleRestart}
          onResetCaseFiles={this.handleResetCaseFiles}
        />
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  resetLink: {
    marginTop: 18,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  resetLinkText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textDecorationLine: 'underline',
    textAlign: 'center',
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    width: '100%',
    alignItems: 'center',
    maxWidth: 400,
  },
  title: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.xl,
    color: COLORS.accentPrimary,
    marginBottom: 16,
    letterSpacing: 2,
    textAlign: 'center',
  },
  message: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.md,
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 24,
  },
  errorBox: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    padding: 16,
    borderRadius: 8,
    marginBottom: 32,
    width: '100%',
  },
  errorText: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
  },
});
