import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import ScreenSurface from '../components/ScreenSurface';
import UnderMapBoard from '../components/UnderMapBoard';
import PrimaryButton from '../components/PrimaryButton';
import SecondaryButton from '../components/SecondaryButton';
import DustLayer from '../components/DustLayer';
import {
  CELL,
  cancelDraft,
  computeRivalTelegraph,
  extendDraftTo,
  handleCellTap,
  startDraftAt,
} from '../utils/underMapGrid';
import { triggerSelection, triggerSuccess } from '../utils/haptics';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';

// Self-contained 4x4 Ley-Line Grid demo. Teaches drag-or-tap street routing
// without touching the player's real campaign state.
function createDemoGridPuzzle() {
  const cells = [
    [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
    [CELL.OPEN, CELL.BLOCKED, CELL.OPEN, CELL.OPEN],
    [CELL.OPEN, CELL.OPEN, CELL.OPEN, CELL.OPEN],
    [CELL.OPEN, CELL.BREACH, CELL.OPEN, CELL.OPEN],
  ];
  const pairs = [
    {
      pairId: 'demo_rain_map',
      glyph: 'A',
      color: '#F59E0B',
      glow: 'rgba(245,158,11,0.55)',
      aIcon: 'weather-pouring',
      bIcon: 'map-outline',
      a: { r: 0, c: 0 },
      b: { r: 2, c: 3 },
      aId: 'rain',
      bId: 'map',
      aLabel: 'wrong rain',
      bLabel: 'silver map',
      aDetail: 'Rain climbing upward past the streetlamps.',
      bDetail: 'Faint blueprint etched in wet silver ink.',
      revelation: 'The rain is drawing the map, not falling from the sky.',
      isStoryRelation: false,
    },
  ];
  const base = {
    size: 4,
    mode: 'tutorial',
    actLabel: 'TUTORIAL',
    cells,
    pairs,
    solutionPaths: {
      demo_rain_map: [
        { r: 0, c: 0 },
        { r: 0, c: 1 },
        { r: 0, c: 2 },
        { r: 0, c: 3 },
        { r: 1, c: 3 },
        { r: 2, c: 3 },
      ],
    },
    lockedPaths: {},
    claimedByRival: {},
    bridges: {},
    claimedRelays: {},
    tools: { bridge: 0, clear: 0, freeze: 0, purge: 0 },
    activeTool: null,
    draft: null,
    surgeSteps: 1,
    rivalFrozenTurns: 0,
    turnsTaken: 0,
    toolsUsed: 0,
    status: 'playing',
    lastEvent: null,
  };
  return {
    ...base,
    telegraph: computeRivalTelegraph(base),
  };
}

const STEPS = [
  {
    key: 'intro',
    icon: 'map-search-outline',
    title: 'Welcome to the Under-Map',
    body:
      'You are Ray Coyle, a private investigator in rain-soaked Marden. The real case is not who did it. It is what hidden reality is trying to show you.',
  },
  {
    key: 'examine',
    icon: 'gesture-tap',
    title: 'Sense Anomalies',
    body:
      'As you read, colored phrases shimmer when they do not belong. Tap them to pin clues to the Under-Map. '
      + 'Each clue type also charges a tactical tool for the streets below.',
  },
  {
    key: 'demo',
    icon: 'vector-polyline',
    title: 'Trace the Ley-Lines',
    body:
      'Drag or tap along open streets to link matching landmarks (A to A) without crossing paths. Locked lines surface hidden truths and wall off crimson breaches.',
  },
  {
    key: 'sense',
    icon: 'toolbox-outline',
    title: 'Outmaneuver The Other Reader',
    body:
      'Crimson arrows telegraph where The Other Reader will surge next. Use your Clue Tools to Bridge crossings, Clear barricades, Freeze surges, or Purge crimson ink. Clear the Daily Grid on your Desk for a bonus tool.',
  },
  {
    key: 'ready',
    icon: 'eye-circle-outline',
    title: 'Seal What You Believe',
    body:
      'Each chapter ends by committing a belief about the hidden world. Weigh which reading your own surfaced truths support. The next chapter bears it out, or proves how badly Marden can lie.',
  },
];

function ExamineDemo({ pinned, onPin }) {
  const handleTap = useCallback(() => {
    triggerSelection();
    onPin?.();
  }, [onPin]);

  return (
    <View style={styles.examineDemoWrap}>
      <View style={styles.readerDemo}>
        <Text style={styles.readerLine}>
          Ray crossed the platform. The{' '}
          <Text
            onPress={handleTap}
            accessibilityRole="button"
            accessibilityLabel="Tap anomaly phrase wrong rain"
            style={[styles.demoAnomaly, pinned && styles.demoAnomalyPinned]}
          >
            wrong rain
          </Text>{' '}
          fell upward through the lamps.
        </Text>
        <Pressable
          onPress={handleTap}
          style={({ pressed }) => [
            styles.examinePill,
            pinned && styles.examinePillPinned,
            pressed && styles.cellPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={pinned ? 'Fragment wrong rain pinned' : 'Pin anomaly phrase wrong rain'}
        >
          <MaterialCommunityIcons
            name={pinned ? 'check-circle-outline' : 'gesture-tap'}
            size={16}
            color={pinned ? COLORS.underCyan : COLORS.kindPhenomenon}
          />
          <Text style={[styles.examinePillText, pinned && styles.examinePillTextPinned]}>
            {pinned ? 'PINNED · WRONG RAIN (PURGE TOOL +1)' : 'TAP "WRONG RAIN" TO PIN IT'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function DemoUnderMap({ onSolved, solved, reducedMotion }) {
  const [puzzle, setPuzzle] = useState(() => createDemoGridPuzzle());
  const puzzleRef = useRef(puzzle);
  puzzleRef.current = puzzle;

  const applyStep = useCallback((updater) => {
    const prev = puzzleRef.current;
    const next = updater(prev);
    if (next === prev) return;
    puzzleRef.current = next;
    setPuzzle(next);
    if (Object.keys(next.lockedPaths).length > 0 && Object.keys(prev.lockedPaths).length === 0) {
      triggerSuccess();
      onSolved?.();
    } else if (next.draft?.path?.length !== prev.draft?.path?.length && next.draft) {
      triggerSelection();
    }
  }, [onSolved]);

  const handleStartDrag = useCallback((r, c) => {
    applyStep((prev) => startDraftAt(prev, r, c));
  }, [applyStep]);

  const handleDragEnter = useCallback((r, c) => {
    applyStep((prev) => extendDraftTo(prev, r, c));
  }, [applyStep]);

  const handleEndDrag = useCallback(() => {
    applyStep((prev) => (prev.draft && prev.draft.path.length > 1 ? cancelDraft(prev) : prev));
  }, [applyStep]);

  const handleTapCell = useCallback((r, c) => {
    applyStep((prev) => handleCellTap(prev, r, c));
  }, [applyStep]);

  const handleReset = useCallback(() => {
    triggerSelection();
    const fresh = createDemoGridPuzzle();
    puzzleRef.current = fresh;
    setPuzzle(fresh);
  }, []);

  return (
    <View style={styles.demoWrap}>
      <View style={styles.demoBoardHeader}>
        <Text style={styles.demoBoardKicker} numberOfLines={1}>◇ PAIR A · DEMO</Text>
        <Text style={styles.demoBoardHint} numberOfLines={1}>
          {solved ? 'CIRCUIT LOCKED' : 'DRAG OR TAP A → A'}
        </Text>
      </View>

      <UnderMapBoard
        puzzle={puzzle}
        boardSize={256}
        reducedMotion={reducedMotion}
        onStartDrag={handleStartDrag}
        onDragEnter={handleDragEnter}
        onEndDrag={handleEndDrag}
        onCellTap={handleTapCell}
      />

      {solved ? (
        <View style={styles.demoSolvedCard}>
          <View style={styles.demoSolvedSheen} />
          <Text style={styles.demoSolvedTag}>✦ CIRCUIT LOCKED · TRUTH SURFACED</Text>
          <Text style={styles.demoSolvedTitle}>
            The rain is drawing the map, not falling from the sky.
          </Text>
          <View style={styles.demoNodeFrags}>
            {['wrong rain', 'silver map'].map((label) => (
              <View key={label} style={styles.demoNodeFrag}>
                <View style={styles.demoNodeDot} />
                <Text style={styles.demoNodeFragText}>{label}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : (
        <View style={styles.demoHintRow}>
          <Text style={styles.demoHintText}>
            Start at amber landmark A (top-left) and trace along open streets to A (right) around the barricade.
          </Text>
          {puzzle.draft ? (
            <Pressable
              onPress={handleReset}
              style={styles.demoResetBtn}
              accessibilityRole="button"
              accessibilityLabel="Clear draft path"
            >
              <Text style={styles.demoResetText}>RESET</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

export default function TutorialScreen({ onComplete, onSkip, reducedMotion = false }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [examinePinned, setExaminePinned] = useState(false);
  const [demoSolved, setDemoSolved] = useState(false);

  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;
  const isExamine = step.key === 'examine';
  const isDemo = step.key === 'demo';
  const handleSkip = onSkip || onComplete;

  const canAdvance = !isDemo || demoSolved;

  const goNext = useCallback(() => {
    if (isLast) {
      onComplete?.();
      return;
    }
    setStepIndex((i) => Math.min(i + 1, STEPS.length - 1));
  }, [isLast, onComplete]);

  const goBack = useCallback(() => {
    setStepIndex((i) => Math.max(i - 1, 0));
  }, []);

  const primaryLabel = isLast ? 'Begin Investigation' : 'Next';

  const dots = useMemo(() => STEPS.map((s, i) => (
    <View
      key={s.key}
      style={[styles.dot, i === stepIndex && styles.dotActive]}
    />
  )), [stepIndex]);

  return (
    <ScreenSurface variant="default">
      {!reducedMotion ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}><DustLayer /></View>
      ) : null}
      <View style={styles.topBar}>
        <Text style={styles.kicker}>HOW TO PLAY</Text>
        <Pressable
          onPress={handleSkip}
          hitSlop={10}
          style={styles.skipBtn}
          accessibilityRole="button"
          accessibilityLabel="Skip tutorial"
        >
          <Text style={styles.skip}>Skip</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, isDemo && styles.bodyDemo]}
        showsVerticalScrollIndicator={isDemo}
      >
        {!isDemo ? (
          <View style={styles.iconBadge}>
            <MaterialCommunityIcons name={step.icon} size={30} color={COLORS.accentSecondary} />
          </View>
        ) : null}
        <Text style={[styles.title, isDemo && styles.titleDemo]}>{step.title}</Text>
        <Text style={[styles.bodyText, isDemo && styles.bodyTextDemo]}>{step.body}</Text>

        {isExamine ? (
          <ExamineDemo pinned={examinePinned} onPin={() => setExaminePinned(true)} />
        ) : null}

        {isDemo ? (
          <DemoUnderMap
            solved={demoSolved}
            onSolved={() => setDemoSolved(true)}
            reducedMotion={reducedMotion}
          />
        ) : null}
      </ScrollView>

      <View style={styles.dotsRow}>{dots}</View>

      <View style={styles.footer}>
        {stepIndex > 0 ? (
          <SecondaryButton
            label="Back"
            onPress={goBack}
            size="compact"
            style={styles.footerSecondary}
            icon={<MaterialCommunityIcons name="arrow-left" size={18} color={COLORS.textSecondary} />}
          />
        ) : null}
        <PrimaryButton
          label={primaryLabel}
          onPress={goNext}
          disabled={!canAdvance}
          style={styles.footerPrimary}
          icon={<MaterialCommunityIcons name="arrow-right" size={20} color="#2a120c" />}
        />
      </View>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  kicker: {
    fontFamily: FONTS.primaryBold,
    fontSize: FONT_SIZES.sm,
    letterSpacing: 3,
    color: COLORS.fogGray,
  },
  skipBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  skip: {
    fontFamily: FONTS.primaryMedium,
    fontSize: FONT_SIZES.sm,
    letterSpacing: 1,
    color: COLORS.textSecondary,
  },
  body: {
    flexGrow: 1,
    paddingVertical: SPACING.lg,
    alignItems: 'center',
  },
  bodyDemo: {
    paddingVertical: SPACING.xs,
  },
  iconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.panelOutline,
    marginBottom: SPACING.lg,
  },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.title,
    color: COLORS.offWhite,
    textAlign: 'center',
    marginBottom: SPACING.md,
    width: '100%',
    maxWidth: 380,
    paddingHorizontal: SPACING.sm,
  },
  titleDemo: {
    fontSize: 23,
    marginBottom: SPACING.xs,
  },
  bodyText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.md,
    lineHeight: LINE_HEIGHTS.relaxed,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingHorizontal: SPACING.sm,
    width: '100%',
    maxWidth: 420,
  },
  bodyTextDemo: {
    fontSize: FONT_SIZES.sm,
    lineHeight: 19,
  },
  examineDemoWrap: {
    marginTop: SPACING.xl,
    width: '100%',
    alignItems: 'center',
  },
  examinePill: {
    marginTop: SPACING.md,
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.42)',
    backgroundColor: 'rgba(167,139,250,0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  examinePillPinned: {
    borderColor: 'rgba(103,232,249,0.52)',
    backgroundColor: 'rgba(103,232,249,0.16)',
  },
  examinePillText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: COLORS.kindPhenomenon,
  },
  examinePillTextPinned: {
    color: COLORS.underCyan,
  },
  readerDemo: {
    width: '100%',
    maxWidth: 360,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.28)',
    backgroundColor: 'rgba(20,16,32,0.55)',
    padding: SPACING.sm + 4,
    marginBottom: SPACING.sm,
  },
  readerLine: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    lineHeight: 21,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  demoAnomaly: {
    color: COLORS.kindPhenomenon,
    backgroundColor: 'rgba(167,139,250,0.22)',
    fontFamily: FONTS.primarySemiBold,
  },
  demoAnomalyPinned: {
    color: COLORS.underCyan,
    backgroundColor: 'rgba(103,232,249,0.2)',
  },
  cellPressed: {
    opacity: 0.85,
  },
  // Ley-Line Grid Demo
  demoWrap: {
    marginTop: SPACING.sm,
    width: '100%',
    alignItems: 'center',
  },
  demoBoardHeader: {
    width: 256,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  demoBoardKicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.3,
    color: COLORS.underCyan,
  },
  demoBoardHint: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1,
    color: COLORS.amberLight,
  },
  demoHintRow: {
    marginTop: SPACING.sm,
    width: '100%',
    maxWidth: 340,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: SPACING.sm,
  },
  demoHintText: {
    flex: 1,
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    lineHeight: 17,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  demoResetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.3)',
    backgroundColor: 'rgba(18,20,34,0.85)',
  },
  demoResetText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1,
    color: COLORS.textSecondary,
  },
  demoSolvedCard: {
    width: '100%',
    maxWidth: 356,
    marginTop: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: 'rgba(103,232,249,0.38)',
    backgroundColor: 'rgba(16,18,34,0.94)',
    overflow: 'hidden',
  },
  demoSolvedSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(200,230,255,0.6)',
  },
  demoSolvedTag: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.2,
    color: COLORS.underCyan,
    textShadowColor: COLORS.underCyanGlow,
    textShadowRadius: 10,
    overflow: 'visible',
    textShadowOffset: { width: 0, height: 0 },
  },
  demoSolvedTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.md,
    lineHeight: 22,
    color: '#f3eeff',
    marginTop: SPACING.xs,
  },
  demoNodeFrags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: SPACING.sm,
  },
  demoNodeFrag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.34)',
    borderRadius: 999,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
  },
  demoNodeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
  },
  demoNodeFragText: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    color: COLORS.textSecondary,
  },
  // Footer
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.panelOutline,
  },
  dotActive: {
    backgroundColor: COLORS.accentSecondary,
    borderColor: COLORS.accentSecondary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  footerSecondary: {
    flexShrink: 0,
  },
  footerPrimary: {
    flex: 1,
    minWidth: 0,
  },
});
