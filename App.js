import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StatusBar, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GameProvider, useGame } from './src/context/GameContext';
import { AudioProvider } from './src/context/AudioContext';
import { StoryProvider } from './src/context/StoryContext';
import { COLORS } from './src/constants/colors';
import AppNavigator from './src/navigation/AppNavigator';
import { useAudioController } from './src/hooks/useAudioController';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import useCachedResources from './src/hooks/useCachedResources';
import StoryGenerationOverlay from './src/components/StoryGenerationOverlay';
import LLMDebugOverlay from './src/components/LLMDebugOverlay';
import AchievementToast from './src/components/AchievementToast';
import { usePersistence } from './src/hooks/usePersistence';
import { installGlobalErrorReporting } from './src/services/ErrorReporting';
import * as haptics from './src/utils/haptics';

// Every route in AppNavigator maps to a clean audio key recognized by useAudioController.
const ROUTE_TO_AUDIO_KEY = {
  Splash: 'desk',
  Prologue: 'desk',
  Desk: 'desk',
  Menu: 'desk',
  Settings: 'desk',
  Stats: 'desk',
  Story: 'desk',
  ChapterSelect: 'desk',
  Achievements: 'desk',
  Codex: 'desk',
  EndingGallery: 'desk',
  // Reading, Under-Map, and finale beats
  CaseFile: 'caseFile',
  UnderMap: 'undermap',
  Theory: 'undermap',
  Sealed: 'ending',
  Ending: 'ending',
  Solved: 'solved',
  CaseSolved: 'solved',
  // Daily word puzzle & archive
  Board: 'board',
  EvidenceBoard: 'board',
  Archive: 'board',
  Tutorial: 'board',
};

// Wrapper component to provide contexts that need progress
function GameWrapper({ fontsReady }) {
  const persistence = usePersistence();
  const {
    progress,
    hydrationComplete,
  } = persistence;

  const settings = progress?.settings;
  const reducedMotion = Boolean(settings?.reducedMotion);

  useEffect(() => {
    haptics.setHapticsReducedMotion?.(reducedMotion);
  }, [reducedMotion]);

  // Initialize Audio Controller only after persisted settings hydrate and user leaves Splash
  const [currentRoute, setCurrentRoute] = useState('Splash');
  const audioKey =
    hydrationComplete && currentRoute !== 'Splash'
      ? (ROUTE_TO_AUDIO_KEY[currentRoute] || 'desk')
      : null;
  const audio = useAudioController(audioKey, settings || {});

  // Handle Navigation State Changes to update audio
  const handleStateChange = useCallback((state) => {
    if (!state) return;
    const route = state.routes[state.index];
    setCurrentRoute(route.name);
  }, []);

  if (!hydrationComplete) {
    return <View style={{ flex: 1, backgroundColor: COLORS.background }} />;
  }

  return (
    <AudioProvider controller={audio}>
      <StoryProvider progress={progress} updateProgress={persistence.updateProgress}>
        <GameProvider {...persistence}>
          <AppContent
            fontsReady={fontsReady}
            audioController={audio}
            onStateChange={handleStateChange}
          />
        </GameProvider>
      </StoryProvider>
    </AudioProvider>
  );
}

function AppContent({ fontsReady, audioController, onStateChange }) {
  const game = useGame();
  const {
    progress,
    unlockNextCaseIfReady,
    storyGeneration,
    cancelGeneration,
    clearGenerationError,
    exitStoryCampaign,
    updateSettings,
    achievementToast,
    dismissAchievementToast,
  } = game;

  const navigationRef = useRef(null);
  const verboseMode = progress?.settings?.verboseMode || false;
  const reducedMotion = Boolean(progress?.settings?.reducedMotion);

  // Global Game Loop: Check for case unlocks
  useEffect(() => {
    unlockNextCaseIfReady();
  }, [unlockNextCaseIfReady, progress.nextUnlockAt]);

  const handleGoToSettings = useCallback(() => {
    clearGenerationError?.();
    navigationRef.current?.navigate('Settings');
  }, [clearGenerationError]);

  const handleBackToHub = useCallback(() => {
    clearGenerationError?.();
    exitStoryCampaign?.();
    navigationRef.current?.navigate('Story');
  }, [clearGenerationError, exitStoryCampaign]);

  const handleRetry = useCallback(async () => {
    const pending = storyGeneration?.getPendingGeneration?.();
    clearGenerationError?.();
    if (pending?.caseNumber && game.generateForCase) {
      await game.generateForCase(
        pending.caseNumber,
        pending.pathKey || 'ROOT',
        pending.choiceHistory || [],
        pending.branchingChoices || null,
      );
    } else if (game.continueStoryCampaign) {
      await game.continueStoryCampaign();
    }
  }, [clearGenerationError, storyGeneration, game]);

  const handleCancelGeneration = useCallback(() => {
    cancelGeneration?.();
    exitStoryCampaign?.();
    navigationRef.current?.navigate('Story');
  }, [cancelGeneration, exitStoryCampaign]);

  const handleCloseVerboseOverlay = useCallback(() => {
    updateSettings?.({ verboseMode: false });
  }, [updateSettings]);

  if (!fontsReady) {
    return <View style={{ flex: 1, backgroundColor: COLORS.background }} />;
  }

  const isImmediateGenerating = storyGeneration?.isGenerating && !storyGeneration?.isPreloading;
  const showGenerationOverlay =
    isImmediateGenerating ||
    storyGeneration?.status === 'error' ||
    storyGeneration?.status === 'not_configured';

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <StatusBar barStyle="light-content" />
      <AchievementToast
        toast={achievementToast}
        onDismiss={dismissAchievementToast}
        reducedMotion={reducedMotion}
      />
      <LLMDebugOverlay
        visible={verboseMode}
        onClose={handleCloseVerboseOverlay}
      />
      <View style={{ flex: 1 }}>
        <NavigationContainer ref={navigationRef} onStateChange={onStateChange}>
          <AppNavigator fontsReady={fontsReady} audio={audioController} />
        </NavigationContainer>
      </View>
      <StoryGenerationOverlay
        visible={showGenerationOverlay}
        status={storyGeneration?.status}
        progress={storyGeneration?.progress}
        error={storyGeneration?.error}
        generationType={storyGeneration?.generationType}
        isPreloading={storyGeneration?.isPreloading}
        reducedMotion={reducedMotion}
        onCancel={handleCancelGeneration}
        onRetry={handleRetry}
        onGoToSettings={handleGoToSettings}
        onBackToHub={handleBackToHub}
      />
    </View>
  );
}

export default function App() {
  const isLoadingComplete = useCachedResources();

  // Capture uncaught errors / unhandled rejections into a persisted ring buffer
  // inside an effect rather than at module import time.
  useEffect(() => {
    installGlobalErrorReporting();
  }, []);

  if (!isLoadingComplete) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <GameWrapper fontsReady={true} />
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
