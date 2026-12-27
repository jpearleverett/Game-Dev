import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useGame, GAME_STATUS } from '../context/GameContext';
import { useNavigationActions } from '../hooks/useNavigationActions';
import { COLORS } from '../constants/colors';
import { getPuzzleMode, getPuzzleRouteName } from '../utils/puzzleMode';

// Screens
import SplashScreen from '../screens/SplashScreen';
import PrologueScreen from '../screens/PrologueScreen';
import TutorialScreen from '../screens/TutorialScreen';
import DeskScreen from '../screens/DeskScreen';
import CodexScreen from '../screens/CodexScreen';
import EvidenceBoardScreen from '../screens/EvidenceBoardScreen';
import UnderMapScreen from '../screens/UnderMapScreen';
import TheoryScreen from '../screens/TheoryScreen';
import SealedScreen from '../screens/SealedScreen';
import EndingScreen from '../screens/EndingScreen';
import CaseSolvedScreen from '../screens/CaseSolvedScreen';
import CaseFileScreen from '../screens/CaseFileScreen';
import ArchiveScreen from '../screens/ArchiveScreen';
import StatsScreen from '../screens/StatsScreen';
import SettingsScreen from '../screens/SettingsScreen';
import MenuScreen from '../screens/MenuScreen';
import StoryCampaignScreen from '../screens/StoryCampaignScreen';
import EndingGalleryScreen from '../screens/EndingGalleryScreen';
import ChapterSelectScreen from '../screens/ChapterSelectScreen';
import AchievementsScreen from '../screens/AchievementsScreen';
import { ACHIEVEMENT_COUNT } from '../data/achievementsData';
import { selectEndingById } from '../data/endings';
import { getStoryEntry, resolveStoryPathKey } from '../data/storyContent';
import { mergeCaseWithStory } from '../utils/caseMerger';

const Stack = createNativeStackNavigator();
const NavigatorDepsContext = createContext({ fontsReady: true, audio: null });

function isChapterSelectUnlocked(progress) {
  if (!progress || typeof progress !== 'object') return false;
  if (progress.chapterCheckpoints?.unlocked) return true;
  const sc = progress.storyCampaign;
  if (!sc) return false;
  if (sc.completed) return true;
  if ((sc.chapter || 1) > 1) return true;
  if (Array.isArray(sc.completedCaseNumbers) && sc.completedCaseNumbers.length >= 1) return true;
  if (Array.isArray(sc.branchingChoices) && sc.branchingChoices.some((bc) => bc && bc.isComplete !== false)) return true;
  return false;
}

function resolvePreviousBranchingPath(caseNumber, branchingChoices) {
  if (!caseNumber || !Array.isArray(branchingChoices)) return null;
  const letter = String(caseNumber).slice(3, 4).toUpperCase();
  if (letter !== 'B' && letter !== 'C') return null;
  const prevLetter = letter === 'B' ? 'A' : 'B';
  const prevCaseNumber = `${String(caseNumber).slice(0, 3)}${prevLetter}`;
  const prevChoice = branchingChoices.find((bc) => bc?.caseNumber === prevCaseNumber);
  return prevChoice?.secondChoice || null;
}

// ============================================================================
// NAMED SCREEN WRAPPER COMPONENTS
// ----------------------------------------------------------------------------
// Every screen is a proper React component so hooks (`useNavigationActions`,
// `useRef`, `useEffect`) obey React 19's Rules of Hooks instead of executing
// inside inline `<Stack.Screen>` render callbacks.
// ============================================================================

function SplashRoute({ navigation }) {
  const game = useGame();
  const { fontsReady, audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  return (
    <SplashScreen
      onContinue={actions.handleSplashContinue}
      reducedMotion={game.progress.settings.reducedMotion}
      bootReady={fontsReady && game.hydrationComplete}
    />
  );
}

function PrologueRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  return (
    <PrologueScreen
      onBegin={actions.handlePrologueComplete}
      reducedMotion={game.progress.settings.reducedMotion}
    />
  );
}

function TutorialRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  return (
    <TutorialScreen
      onComplete={actions.handleTutorialComplete}
      onSkip={actions.handleTutorialComplete}
      reducedMotion={game.progress.settings.reducedMotion}
    />
  );
}

function DeskRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  const { activeCase, cases, progress, purchaseBribe, drawUnderMapDailyStir } = game;
  const storyCampaign = progress?.storyCampaign;
  const campaignCaseNumber = storyCampaign?.awaitingDecision && storyCampaign?.pendingDecisionCase
    ? storyCampaign.pendingDecisionCase
    : storyCampaign?.activeCaseNumber;

  const deskActiveCase = useMemo(() => {
    const targetCaseNumber = campaignCaseNumber || activeCase?.caseNumber || null;
    if (!targetCaseNumber) return activeCase;
    const baseCase = activeCase?.caseNumber === targetCaseNumber
      ? activeCase
      : (cases?.find((c) => c.caseNumber === targetCaseNumber) || activeCase);
    if (!baseCase) return activeCase;
    const prevBranch = resolvePreviousBranchingPath(targetCaseNumber, storyCampaign?.branchingChoices);
    const merged = mergeCaseWithStory(baseCase, storyCampaign, (cn, pk) => getStoryEntry(cn, pk, prevBranch));
    if (!merged) return baseCase;
    const pathKey = resolveStoryPathKey(targetCaseNumber, storyCampaign);
    const cached = getStoryEntry(targetCaseNumber, pathKey, prevBranch);
    if (cached?.title && cached.title !== 'Untitled' && merged.title !== cached.title) {
      return { ...merged, title: cached.title };
    }
    return merged;
  }, [activeCase, campaignCaseNumber, cases, storyCampaign]);

  return (
    <DeskScreen
      activeCase={deskActiveCase}
      progress={progress}
      onStartCase={actions.handleStartCase}
      onOpenArchive={() => navigation.navigate('Archive')}
      onOpenStats={() => navigation.navigate('Stats')}
      onOpenSettings={() => navigation.navigate('Settings')}
      onOpenMenu={() => navigation.navigate('Menu')}
      onOpenNarrative={() => navigation.navigate('CaseFile')}
      onOpenStoryCampaign={actions.handleOpenStoryHub}
      onOpenCaseBoard={() => navigation.navigate('UnderMap')}
      onOpenCodex={() => navigation.navigate('Codex')}
      onPickUpTrail={actions.handlePickUpTrailNow}
      onBribe={purchaseBribe}
      onDrawDailyStir={drawUnderMapDailyStir}
      onViewEnding={() => {
        const ending = selectEndingById(
          progress.storyCampaign?.underMap,
          progress.storyCampaign?.endingId || null,
        );
        navigation.navigate('Ending', { ending });
      }}
    />
  );
}

function BoardRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  const {
    activeCase,
    cases,
    progress,
    attemptsRemaining,
    selectedWords,
    confirmedOutliers,
    lockedMainWords,
    status,
    markCaseBriefingSeen,
  } = game;
  return (
    <EvidenceBoardScreen
      activeCase={activeCase}
      cases={cases}
      storyProgress={progress.storyCampaign}
      solvedCaseIds={progress.solvedCaseIds}
      attemptsRemaining={attemptsRemaining}
      selectedWords={selectedWords}
      confirmedOutliers={confirmedOutliers}
      lockedMainWords={lockedMainWords}
      status={status}
      colorBlindMode={progress.settings.colorBlindMode}
      highContrast={progress.settings.highContrast}
      hintsEnabled={progress.settings.hintsEnabled}
      premiumUnlocked={progress.premiumUnlocked}
      reducedMotion={progress.settings.reducedMotion}
      briefingSeen={Boolean(activeCase && progress.seenBriefings && progress.seenBriefings[activeCase.id])}
      onBriefingSeen={markCaseBriefingSeen}
      onToggleWord={actions.handleToggleWord}
      onSubmitGuess={actions.handleSubmit}
      onBack={actions.handleBoardBack}
      onSkipToResults={() => navigation.navigate('Solved')}
    />
  );
}

function SolvedRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  const { activeCase, status, submissionHistory, confirmedOutliers, progress, mode } = game;
  const hasStoryProgress = progress.storyCampaign?.chapter != null && progress.storyCampaign?.activeCaseNumber;
  const effectivelyStoryMode = mode === 'story' || hasStoryProgress;
  return (
    <CaseSolvedScreen
      activeCase={activeCase}
      status={status}
      submissionHistory={submissionHistory}
      confirmedOutliers={confirmedOutliers}
      onReadCaseFile={() => navigation.navigate('CaseFile')}
      onShare={actions.handleShareResults}
      onReturnHome={actions.handleReturnHome}
      isStoryMode={effectivelyStoryMode}
      storyCampaign={progress.storyCampaign}
      onAdvanceStory={actions.handleStoryContinue}
    />
  );
}

function CaseFileRoute({ navigation, route }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  const {
    activeCase,
    cases,
    progress,
    status,
    mode,
    storyGeneration,
    selectStoryDecision,
    selectDecisionBeforePuzzle,
    saveBranchingChoice,
    ensureSecondChoiceResponses,
    ingestSceneFragments,
    resolveUnderMapBelief,
    nameUnderMapFoil,
    openStoryCase,
    clearAutoRetry,
  } = game;

  const isStoryMode = mode === 'story';
  const targetCaseNumber = route?.params?.caseNumber || null;
  const caseFromParams = targetCaseNumber
    ? cases.find((c) => c.caseNumber === targetCaseNumber)
    : null;

  // Keep param-pinned case across re-renders, but reset cleanly if params change or clear.
  const initialCaseRef = useRef(caseFromParams);
  if (!targetCaseNumber) {
    initialCaseRef.current = null;
  } else if (caseFromParams && (!initialCaseRef.current || initialCaseRef.current.caseNumber !== caseFromParams.caseNumber)) {
    initialCaseRef.current = caseFromParams;
  }

  // Prefer activeCase when its caseNumber matches the target so live merged storyMeta / title / Layer-2 updates reflect immediately!
  const stableCaseFromParams = initialCaseRef.current;
  const resolvedActiveCase = stableCaseFromParams
    ? (activeCase?.caseNumber === stableCaseFromParams.caseNumber ? activeCase : stableCaseFromParams)
    : activeCase;

  const hasStoryProgress = progress.storyCampaign?.chapter != null && progress.storyCampaign?.activeCaseNumber;
  const effectivelyStoryMode = isStoryMode || hasStoryProgress;

  const handleProceedToPuzzle = (decisionOptions, decisionIntro) => {
    const puzzleMode = getPuzzleMode(resolvedActiveCase?.caseNumber, effectivelyStoryMode);
    const routeName = getPuzzleRouteName(puzzleMode);
    if (routeName === 'Board' && resolvedActiveCase?.id) {
      game.resetBoardForCase(resolvedActiveCase.id);
    }
    if (routeName === 'UnderMap') {
      navigation.navigate('UnderMap', {
        asPuzzle: true,
        caseNumber: resolvedActiveCase?.caseNumber,
        caseId: resolvedActiveCase?.id,
      });
      return;
    }
    if (routeName === 'Theory') {
      navigation.navigate('Theory', {
        caseNumber: resolvedActiveCase?.caseNumber,
        caseId: resolvedActiveCase?.id,
        decisionOptions: Array.isArray(decisionOptions) ? decisionOptions : undefined,
        decisionIntro: decisionIntro || undefined,
      });
      return;
    }
    navigation.navigate(routeName);
  };

  const lastSyncedCaseRef = useRef(null);
  const openStoryCaseRef = useRef(openStoryCase);
  openStoryCaseRef.current = openStoryCase;

  useEffect(() => {
    if (!stableCaseFromParams?.id) return;
    if (activeCase?.caseNumber === stableCaseFromParams.caseNumber) return;
    if (lastSyncedCaseRef.current === stableCaseFromParams.caseNumber) return;
    lastSyncedCaseRef.current = stableCaseFromParams.caseNumber;
    openStoryCaseRef.current?.(stableCaseFromParams.id);
  }, [stableCaseFromParams?.id, stableCaseFromParams?.caseNumber, activeCase?.caseNumber]);

  return (
    <CaseFileScreen
      activeCase={resolvedActiveCase}
      nextUnlockAt={progress.nextUnlockAt}
      storyCampaign={progress.storyCampaign}
      solvedCaseIds={progress.solvedCaseIds}
      onSelectDecision={selectStoryDecision}
      onSelectDecisionBeforePuzzle={selectDecisionBeforePuzzle}
      onSaveBranchingChoice={saveBranchingChoice}
      onEnsureSecondChoiceResponses={ensureSecondChoiceResponses}
      onProceedToPuzzle={handleProceedToPuzzle}
      onIngestFragments={ingestSceneFragments}
      onResolveBelief={resolveUnderMapBelief}
      onNameFoil={nameUnderMapFoil}
      isStoryMode={effectivelyStoryMode}
      onContinueStory={actions.handleStoryContinue}
      onReturnHome={actions.handleReturnHome}
      isGenerating={storyGeneration?.isGenerating || false}
      generationStatus={storyGeneration?.status}
      generationError={storyGeneration?.error}
      shouldAutoRetry={storyGeneration?.shouldAutoRetry || false}
      getPendingGeneration={storyGeneration?.getPendingGeneration}
      onAutoRetry={() => {
        console.log('[AppNavigator] Auto-retry triggered');
        clearAutoRetry?.();
        actions.handleStoryContinue();
      }}
      onBack={() => {
        if (!effectivelyStoryMode && (status === GAME_STATUS.SOLVED || status === GAME_STATUS.FAILED)) {
          navigation.navigate('Solved');
        } else {
          navigation.navigate('Desk');
        }
      }}
    />
  );
}

function ArchiveRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  return (
    <ArchiveScreen
      cases={game.cases}
      progress={game.progress}
      onSelectCase={actions.handleSelectArchiveCase}
      onBack={() => navigation.navigate('Desk')}
      onUnlockPremium={() => navigation.navigate('Settings')}
    />
  );
}

function StatsRoute({ navigation }) {
  const game = useGame();
  return (
    <StatsScreen
      progress={game.progress}
      onBack={() => (navigation.canGoBack?.() ? navigation.goBack() : navigation.navigate('Desk'))}
    />
  );
}

function MenuRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  const { progress } = game;
  const endingsCount = progress.endings?.unlockedEndingIds?.length || 0;
  const achievementsCount = progress.achievements?.unlockedAchievementIds?.length || 0;
  const hasCompletedStory = isChapterSelectUnlocked(progress);
  return (
    <MenuScreen
      onBack={() => navigation.navigate('Desk')}
      onReplayTutorial={actions.handleReplayTutorial}
      onShare={actions.handleShareResults}
      onOpenArchive={() => navigation.navigate('Archive')}
      onOpenStats={() => navigation.navigate('Stats')}
      onOpenEndingGallery={() => navigation.navigate('EndingGallery')}
      onOpenAchievements={() => navigation.navigate('Achievements')}
      onOpenChapterSelect={() => navigation.navigate('ChapterSelect')}
      hasCompletedStory={hasCompletedStory}
      endingsCount={endingsCount}
      achievementsCount={achievementsCount}
      totalAchievements={ACHIEVEMENT_COUNT}
    />
  );
}

function SettingsRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  return (
    <SettingsScreen
      settings={game.progress.settings}
      premiumUnlocked={game.progress.premiumUnlocked}
      onUpdateSettings={actions.handleSettingsUpdate}
      onResetProgress={actions.handleResetProgress}
      onReplayTutorial={actions.handleReplayTutorial}
      onPurchasePremium={actions.handlePurchasePremium}
      onRestorePremium={actions.handleRestorePremium}
      onBack={() => navigation.navigate('Desk')}
      llmConfigured={game.storyGeneration?.isConfigured}
      onConfigureLLM={game.configureLLM}
    />
  );
}

function StoryRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  return (
    <StoryCampaignScreen
      storyCampaign={game.progress.storyCampaign}
      onContinueStory={actions.handleStoryContinue}
      onStartStory={actions.handleStoryStart}
      onRestartStory={actions.handleStoryRestart}
      onBack={actions.handleExitStory}
      onExitToDesk={actions.handleExitStory}
      onBribe={game.purchaseBribe}
      onPurchaseFullUnlock={game.purchaseFullUnlock}
      premiumUnlocked={game.progress.premiumUnlocked}
    />
  );
}

function EndingGalleryRoute({ navigation }) {
  const game = useGame();
  const { progress } = game;
  return (
    <EndingGalleryScreen
      unlockedEndingIds={progress.endings?.unlockedEndingIds || []}
      endingDetails={progress.endings?.endingDetails || {}}
      onBack={() => navigation.goBack()}
      onSelectEnding={(ending) => {
        if (!ending) return;
        const resolved = selectEndingById(progress.storyCampaign?.underMap, ending.id || null) || ending;
        navigation.navigate('Ending', { ending: resolved });
      }}
    />
  );
}

function ChapterSelectRoute({ navigation }) {
  const game = useGame();
  const { audio } = useContext(NavigatorDepsContext);
  const actions = useNavigationActions(navigation, game, audio);
  const { progress } = game;
  return (
    <ChapterSelectScreen
      storyCampaign={progress.storyCampaign}
      checkpoints={progress.chapterCheckpoints?.checkpoints || []}
      isUnlocked={isChapterSelectUnlocked(progress)}
      onSelectChapter={(chapter) => {
        actions.handleChapterSelect?.(chapter);
      }}
      onBack={() => navigation.goBack()}
    />
  );
}

function AchievementsRoute({ navigation }) {
  const game = useGame();
  const { progress } = game;
  return (
    <AchievementsScreen
      unlockedAchievementIds={progress.achievements?.unlockedAchievementIds || []}
      achievementDetails={progress.achievements?.achievementDetails || {}}
      totalPoints={progress.achievements?.totalPoints || 0}
      onBack={() => navigation.goBack()}
    />
  );
}

export default function AppNavigator({ fontsReady, audio }) {
  const { hydrationComplete, progress } = useGame();
  const reducedMotion = Boolean(progress?.settings?.reducedMotion);
  const navigatorDeps = useMemo(() => ({ fontsReady, audio }), [fontsReady, audio]);
  const fadeAnimation = reducedMotion ? 'none' : 'fade';
  const modalAnimation = reducedMotion ? 'none' : 'slide_from_bottom';

  if (!fontsReady) {
    return (
      <View style={styles.loadingSurface}>
        <Text style={styles.loadingTextFallback}>Loading Noir...</Text>
      </View>
    );
  }

  if (!hydrationComplete) {
    return (
      <View style={styles.loadingSurface}>
        <Text style={styles.loadingText}>Preparing Case Files...</Text>
      </View>
    );
  }

  return (
    <NavigatorDepsContext.Provider value={navigatorDeps}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          animation: fadeAnimation,
          contentStyle: { backgroundColor: COLORS.background },
        }}
        initialRouteName="Splash"
      >
        <Stack.Screen name="Splash" component={SplashRoute} />
        <Stack.Screen name="Prologue" component={PrologueRoute} />
        <Stack.Screen name="Tutorial" component={TutorialRoute} />
        <Stack.Screen name="Desk" component={DeskRoute} />
        <Stack.Screen name="Board" component={BoardRoute} options={{ animation: modalAnimation }} />
        <Stack.Screen name="UnderMap" component={UnderMapScreen} options={{ animation: modalAnimation }} />
        <Stack.Screen name="Codex" component={CodexScreen} options={{ animation: modalAnimation }} />
        <Stack.Screen name="Theory" component={TheoryScreen} options={{ animation: modalAnimation }} />
        <Stack.Screen name="Ending" component={EndingScreen} options={{ animation: modalAnimation }} />
        <Stack.Screen name="Sealed" component={SealedScreen} options={{ animation: fadeAnimation }} />
        <Stack.Screen name="Solved" component={SolvedRoute} />
        <Stack.Screen name="CaseFile" component={CaseFileRoute} />
        <Stack.Screen name="Archive" component={ArchiveRoute} />
        <Stack.Screen name="Stats" component={StatsRoute} />
        <Stack.Screen name="Menu" component={MenuRoute} />
        <Stack.Screen name="Settings" component={SettingsRoute} />
        <Stack.Screen name="Story" component={StoryRoute} />
        <Stack.Screen name="EndingGallery" component={EndingGalleryRoute} />
        <Stack.Screen name="ChapterSelect" component={ChapterSelectRoute} />
        <Stack.Screen name="Achievements" component={AchievementsRoute} />
      </Stack.Navigator>
    </NavigatorDepsContext.Provider>
  );
}

const styles = StyleSheet.create({
  loadingSurface: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingTextFallback: {
    color: COLORS.textSecondary,
    letterSpacing: 2.4,
  },
  loadingText: {
    color: COLORS.textSecondary,
    fontFamily: 'WorkSans_500Medium',
    letterSpacing: 2.4,
  },
});
