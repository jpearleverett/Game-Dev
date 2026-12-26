import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StatusBar, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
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

// Capture uncaught errors / unhandled rejections into a persisted ring buffer
// (production failures must be diagnosable, not vanish into console.error).
installGlobalErrorReporting();

// Every route in AppNavigator maps to an audio bed. Anything missing here falls
// back to 'desk', which is why the Under-Map, the Theory climax and the Story hub
// used to play menu music; LogicPuzzle is a route that no longer exists.
const ROUTE_TO_AUDIO_KEY = {
  Splash: 'splash',
  Prologue: 'prologue',
  Desk: 'desk',
  Menu: 'menu',
  Settings: 'settings',
  Archive: 'archive',
  Stats: 'stats',
  Story: 'story',
  ChapterSelect: 'story',
  Achievements: 'stats',
  Codex: 'archive',
  EndingGallery: 'archive',
  // Reading and the beats that follow it
  CaseFile: 'caseFile',
  UnderMap: 'caseFile',
  Theory: 'caseFile',
  Sealed: 'solved',
  Solved: 'solved',
  Ending: 'solved',
  // Daily word puzzle
  Board: 'board',
  Tutorial: 'board',
};

// Wrapper component to provide contexts that need progress
function GameWrapper({ fontsReady }) {
  const persistence = usePersistence();
  const {
    progress,
    hydrationComplete,
  } = persistence;

  // Initialize Audio Controller (needs settings from persistence)
  const [currentRoute, setCurrentRoute] = useState('Splash');
  const audioKey = ROUTE_TO_AUDIO_KEY[currentRoute] || 'desk';
  const audio = useAudioController(audioKey, progress.settings || {});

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
    <AudioProvider controller={audio} settings={progress.settings}>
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
    // setAudioController, // Removed from GameContext API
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
      <LLMDebugOverlay
        visible={verboseMode}
        onClose={handleCloseVerboseOverlay}
      />
      <NavigationContainer ref={navigationRef} onStateChange={onStateChange}>
        <AppNavigator fontsReady={fontsReady} audio={audioController} />
      </NavigationContainer>
      <StoryGenerationOverlay
        visible={showGenerationOverlay}
        status={storyGeneration?.status}
        progress={storyGeneration?.progress}
        error={storyGeneration?.error}
        generationType={storyGeneration?.generationType}
        isPreloading={storyGeneration?.isPreloading}
        onCancel={handleCancelGeneration}
        onRetry={handleRetry}
        onGoToSettings={handleGoToSettings}
        onBackToHub={handleBackToHub}
      />
      <AchievementToast
        toast={achievementToast}
        onDismiss={dismissAchievementToast}
        reducedMotion={!!progress?.settings?.reducedMotion}
      />
    </View>
  );
}

export default function App() {
  const isLoadingComplete = useCachedResources();

  if (!isLoadingComplete) {
    return null;
  }

  return (
    <ErrorBoundary>
      <GameWrapper fontsReady={true} />
    </ErrorBoundary>
  );
}
