import React, { useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Animated, ScrollView, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenSurface from '../components/ScreenSurface';
import PrimaryButton from '../components/PrimaryButton';
import AlabasterLighthouseScene from '../components/three/AlabasterLighthouseScene';
import { ALABASTER_ASSETS } from '../assets/alabasterAssets';
import { useGame } from '../context/GameContext';
import { normalizeUnderMap } from '../data/underMap';
import { parseCaseNumber } from '../data/storyContent';
import { getCaseByNumber, hasFullUnlock } from '../utils/gameLogic';
import { ALABASTER } from '../constants/colors';
import { FONTS } from '../constants/typography';
import { triggerSelection } from '../utils/haptics';

const STORY_TRUTHS_STORAGE_KEY = 'dead_letters_story_truths_v1';
const PINNED_CLUES_STORAGE_KEY = 'dead_letters_pinned_clues_v1';
const CASE_PERKS_STORAGE_KEY = 'dead_letters_case_perks_v1';

function readSyncSealedTruthCount(nodes, campaignStartedAt) {
  const norm = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const normCase = (cn) => String(cn || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
  const seenCasePair = new Set();
  const seenLabelPair = new Set();
  const seenRev = new Set();
  let count = 0;

  const tryAdd = ({ caseNumber, pairId, aLabel, bLabel, revelation }) => {
    const rev = norm(revelation);
    if (!rev) return;
    const cn = normCase(caseNumber);
    const cpKey = cn && pairId ? `${cn}::${norm(pairId)}` : '';
    const lpKey = cn && aLabel && bLabel ? `${cn}::${[norm(aLabel), norm(bLabel)].sort().join('::')}` : '';
    if ((cpKey && seenCasePair.has(cpKey)) || (lpKey && seenLabelPair.has(lpKey)) || seenRev.has(rev)) return;
    if (cpKey) seenCasePair.add(cpKey);
    if (lpKey) seenLabelPair.add(lpKey);
    seenRev.add(rev);
    count += 1;
  };

  const extractEntries = (record) => {
    if (!record || typeof record !== 'object' || !Array.isArray(record.entries)) return [];
    const recStart = record.startedAt ?? null;
    const campStart = campaignStartedAt ?? null;
    if (campStart != null && recStart != null && String(recStart) !== String(campStart)) return [];
    return record.entries;
  };

  let persisted = [];
  try {
    persisted = extractEntries(globalThis?.__DEAD_LETTERS_STORY_TRUTHS__);
  } catch (_e) { /* ignore */ }
  if (persisted.length === 0) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(STORY_TRUTHS_STORAGE_KEY);
        if (raw) persisted = extractEntries(JSON.parse(raw));
      }
    } catch (_e) { /* ignore */ }
  }

  persisted.forEach((e) => { if (e) tryAdd(e); });
  (Array.isArray(nodes) ? nodes : []).forEach((n) => {
    if (!n || n.unresolvedReading || n.foilClaimed) return;
    tryAdd({
      caseNumber: n.caseNumber,
      pairId: n.pairId,
      aLabel: n.aLabel,
      bLabel: n.bLabel,
      revelation: n.revelation || n.label,
    });
  });
  return count;
}

function readSyncSealedClueCount(fallbackCount, campaignStartedAt) {
  const unique = new Set();
  const matchesStart = (recStart) => {
    if (campaignStartedAt == null || recStart == null) return true;
    const a = String(recStart).trim();
    const b = String(campaignStartedAt).trim();
    if (!a || !b || a === 'default' || b === 'default') return true;
    return a === b;
  };
  const ingestRecord = (pinnedRecord, perksStore) => {
    if (pinnedRecord && Array.isArray(pinnedRecord.labels) && matchesStart(pinnedRecord.startedAt)) {
      pinnedRecord.labels.forEach((l) => {
        const clean = String(l || '').trim().toLowerCase();
        if (clean) unique.add(clean);
      });
    }
    if (perksStore && typeof perksStore === 'object') {
      Object.values(perksStore).forEach((entry) => {
        if (!entry || !Array.isArray(entry.pinnedClueLabels)) return;
        if (!matchesStart(entry.campaignStartedAt ?? entry.startedAt)) return;
        entry.pinnedClueLabels.forEach((l) => {
          const clean = String(l || '').trim().toLowerCase();
          if (clean) unique.add(clean);
        });
      });
    }
  };
  try {
    ingestRecord(globalThis?.__DEAD_LETTERS_PINNED_CLUES__, globalThis?.__DEAD_LETTERS_CASE_PERKS__);
  } catch (_e) { /* ignore */ }
  if (unique.size === 0) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const rawP = window.localStorage.getItem(PINNED_CLUES_STORAGE_KEY);
        const rawK = window.localStorage.getItem(CASE_PERKS_STORAGE_KEY);
        ingestRecord(rawP ? JSON.parse(rawP) : null, rawK ? JSON.parse(rawK) : null);
      }
    } catch (_e) { /* ignore */ }
  }
  return Math.max(unique.size, Number(fallbackCount) || 0);
}

export default function SealedScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const game = useGame();
  const { progress } = game;
  const reducedMotion = !!progress?.settings?.reducedMotion;
  const storyCampaign = progress?.storyCampaign || {};
  const campaignStartedAt = storyCampaign?.startedAt ?? progress?.startedAt ?? null;
  const map = useMemo(() => normalizeUnderMap(storyCampaign.underMap), [storyCampaign.underMap]);

  const sealedChapter = route?.params?.chapter ?? storyCampaign.chapter ?? 1;
  const nextCaseNumber = route?.params?.nextCaseNumber || null;
  const nextChapter = nextCaseNumber ? parseCaseNumber(nextCaseNumber).chapter : sealedChapter + 1;
  const caseCodeStr = String(sealedChapter).padStart(3, '0');
  const caseRecord = getCaseByNumber(`${caseCodeStr}A`);
  const rawBeliefTitle = route?.params?.beliefTitle
    || (map.theories[0] && map.theories[0].interpretation)
    || caseRecord?.title
    || 'The Letter He Never Wrote';
  const beliefTitle = String(rawBeliefTitle).trim().replace(/[.?!]+$/, '');

  const surfacedTruths = useMemo(
    () => readSyncSealedTruthCount(map.nodes, campaignStartedAt),
    [map.nodes, campaignStartedAt],
  );
  const totalClues = useMemo(
    () => readSyncSealedClueCount(map.fragments.length, campaignStartedAt),
    [map.fragments.length, campaignStartedAt],
  );

  const stamp = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reducedMotion) { stamp.setValue(1); return undefined; }
    const a = Animated.spring(stamp, { toValue: 1, friction: 6, tension: 72, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [stamp, reducedMotion]);

  const sealScale = stamp.interpolate({ inputRange: [0, 1], outputRange: [1.35, 1] });
  const sealOpacity = stamp.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1] });

  const dailyPacingEnabled = Boolean(progress?.settings?.dailyPacingEnabled);
  const fullUnlockOwned = hasFullUnlock(progress);
  const unlockAt = progress?.storyCampaign?.nextStoryUnlockAt;
  const unlockMs = unlockAt ? new Date(unlockAt).getTime() : 0;
  const gateHolds = Boolean(dailyPacingEnabled && !fullUnlockOwned && Number.isFinite(unlockMs) && unlockMs > Date.now());

  const goNext = () => {
    if (nextCaseNumber && !gateHolds) navigation.replace('CaseFile', { caseNumber: nextCaseNumber });
    else navigation.reset({ index: 0, routes: [{ name: 'Desk' }] });
  };
  const goDesk = () => {
    triggerSelection();
    navigation.reset({ index: 0, routes: [{ name: 'Desk' }] });
  };

  return (
    <ScreenSurface variant="dawn" frameless contentStyle={styles.surface}>
      <ScrollView
        contentContainerStyle={[
          styles.body,
          {
            paddingTop: Math.max((insets?.top || 0) + 26, 48),
            paddingBottom: Math.max((insets?.bottom || 0) + 24, 34),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Airy top editorial title block matching pack1_alabaster_sealed */}
        <View style={styles.titleBlock}>
          <Text style={styles.kicker}>{`DEAD LETTERS · CASE ${caseCodeStr}`}</Text>
          <Text style={styles.heading}>Case Sealed</Text>
          <Text style={styles.subtitle}>
            {route?.params?.beliefTitle && beliefTitle.length <= 34
              ? `“${beliefTitle}.”`
              : (route?.params?.caseTitle || caseRecord?.title || 'The Letter He Never Wrote')}
          </Text>
        </View>

        {/* Center live Blender-sculpted Cycles-AO Coastal Alabaster Lighthouse */}
        <View style={styles.lighthouseStage}>
          <AlabasterLighthouseScene
            sceneName="sealed_lighthouse"
            reducedMotion={reducedMotion}
            targetWidthFill={0.72}
            testID="sealed-lighthouse-3d"
          />
        </View>

        {/* Sculpted true-alpha scalloped crimson wax medallion flanked by tapered hairline rules */}
        <View style={styles.sealRuleRow}>
          <LinearGradient
            colors={['rgba(196, 184, 166, 0)', 'rgba(196, 184, 166, 0.75)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.hairline}
          />
          <Animated.View
            style={[styles.sealMedallionWrap, { opacity: sealOpacity, transform: [{ scale: sealScale }] }]}
            testID="sealed-brass-bezel"
          >
            <Image
              source={ALABASTER_ASSETS.wax_seal}
              style={styles.waxImage}
              contentFit="contain"
              cachePolicy="memory-disk"
            />
          </Animated.View>
          <LinearGradient
            colors={['rgba(196, 184, 166, 0.75)', 'rgba(196, 184, 166, 0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.hairline}
          />
        </View>

        {/* Airy celebratory editorial metrics line matching pack1_alabaster_sealed (never 0 Truths Mapped!) */}
        <View style={styles.metricsRow} testID="sealed-stat-row">
          <Text style={styles.metricLine}>
            <Text style={styles.metricNum}>{String(totalClues)}</Text>
            <Text style={styles.metricWord}>{totalClues === 1 ? ' Clue Linked' : ' Clues Linked'}</Text>
            <Text style={styles.metricDot}>{'  ·  '}</Text>
            {surfacedTruths > 0 ? (
              <>
                <Text style={styles.metricNum}>{String(surfacedTruths)}</Text>
                <Text style={styles.metricWord}>{surfacedTruths === 1 ? ' Truth Mapped' : ' Truths Mapped'}</Text>
              </>
            ) : (
              <Text style={styles.metricWord}>Under-Map Cleared</Text>
            )}
          </Text>
        </View>

        <View style={styles.actions}>
          {gateHolds ? (
            <Text style={styles.gateLine}>
              Marden is still working through your reading. Return to the harbor when the tide turns.
            </Text>
          ) : null}
          <Pressable
            onPress={goNext}
            style={({ pressed }) => [styles.tactileCta, pressed && styles.tactileCtaPressed]}
            accessibilityRole="button"
            accessibilityLabel={nextCaseNumber && !gateHolds
              ? `Begin Case ${String(nextChapter).padStart(3, '0')}`
              : 'Return to Harbor'}
          >
            <Text style={styles.tactileCtaText}>
              {nextCaseNumber && !gateHolds
                ? `Begin Case ${String(nextChapter).padStart(3, '0')}`
                : 'Return to Harbor'}
            </Text>
          </Pressable>
          {nextCaseNumber && !gateHolds ? (
            <Pressable
              onPress={goDesk}
              style={styles.harborLink}
              accessibilityRole="button"
              accessibilityLabel="Return to Harbor"
            >
              <Text style={styles.harborLinkText}>Return to Harbor</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  surface: { paddingHorizontal: 0 },
  body: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  titleBlock: {
    alignItems: 'center',
    width: '100%',
  },
  kicker: {
    fontFamily: FONTS.primary,
    fontSize: 11,
    letterSpacing: 3.1,
    color: '#6A7178',
    textAlign: 'center',
  },
  heading: {
    fontFamily: FONTS.secondary,
    fontWeight: '500',
    fontSize: 42,
    lineHeight: 46,
    color: '#2A2622',
    marginTop: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: 19,
    lineHeight: 24,
    color: '#3B3632',
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 320,
  },
  lighthouseStage: {
    width: '100%',
    height: 368,
    marginVertical: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  sealRuleRow: {
    width: '100%',
    maxWidth: 316,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    marginTop: 0,
  },
  hairline: {
    flex: 1,
    height: 1,
  },
  sealMedallionWrap: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waxImage: {
    width: '100%',
    height: '100%',
  },
  metricsRow: {
    marginTop: 10,
    marginBottom: 14,
    alignItems: 'center',
  },
  metricLine: {
    textAlign: 'center',
  },
  metricNum: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    color: '#5C544B',
  },
  metricWord: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    letterSpacing: 0.2,
    color: '#5C544B',
  },
  metricDot: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    color: '#93897C',
  },
  gateLine: {
    color: ALABASTER.inkSlate,
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 14,
    paddingHorizontal: 8,
  },
  actions: {
    width: '100%',
    alignItems: 'center',
  },
  tactileCta: {
    width: '100%',
    maxWidth: 228,
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: '#F5F0E6',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    paddingVertical: 13,
    shadowColor: '#8B7D6B',
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  tactileCtaPressed: {
    transform: [{ scale: 0.985 }],
    backgroundColor: '#EDE6D9',
  },
  tactileCtaText: {
    fontFamily: FONTS.primary,
    fontSize: 16.5,
    letterSpacing: 0.15,
    color: '#2A2622',
    textAlign: 'center',
  },
  harborLink: {
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  harborLinkText: {
    fontFamily: FONTS.primary,
    fontSize: 15,
    letterSpacing: 0.2,
    color: '#6A635A',
  },
});
