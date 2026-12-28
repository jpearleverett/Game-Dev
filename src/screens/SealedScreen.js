import React, { useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Animated, ScrollView } from 'react-native';
import { Image } from 'expo-image';
import ScreenSurface from '../components/ScreenSurface';
import PrimaryButton from '../components/PrimaryButton';
import SecondaryButton from '../components/SecondaryButton';
import AlabasterLighthouseScene from '../components/three/AlabasterLighthouseScene';
import { ALABASTER_ASSETS } from '../assets/alabasterAssets';
import { useGame } from '../context/GameContext';
import { normalizeUnderMap } from '../data/underMap';
import { parseCaseNumber } from '../data/storyContent';
import { ALABASTER } from '../constants/colors';
import { FONTS } from '../constants/typography';
import { hasFullUnlock } from '../utils/gameLogic';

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
  const game = useGame();
  const { progress } = game;
  const reducedMotion = !!progress?.settings?.reducedMotion;
  const storyCampaign = progress?.storyCampaign || {};
  const campaignStartedAt = storyCampaign?.startedAt ?? progress?.startedAt ?? null;
  const map = useMemo(() => normalizeUnderMap(storyCampaign.underMap), [storyCampaign.underMap]);

  const sealedChapter = route?.params?.chapter ?? storyCampaign.chapter ?? 1;
  const nextCaseNumber = route?.params?.nextCaseNumber || null;
  const nextChapter = nextCaseNumber ? parseCaseNumber(nextCaseNumber).chapter : sealedChapter + 1;
  const rawBeliefTitle = route?.params?.beliefTitle
    || (map.theories[0] && map.theories[0].interpretation)
    || 'A reading of the hidden world';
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

  const sealScale = stamp.interpolate({ inputRange: [0, 1], outputRange: [1.45, 1] });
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
  const goDesk = () => navigation.reset({ index: 0, routes: [{ name: 'Desk' }] });

  return (
    <ScreenSurface variant="dawn" contentStyle={styles.surface}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.kicker}>{`CHAPTER ${String(sealedChapter).padStart(2, '0')} · DAWN AT MARDEN`}</Text>
        <Text style={styles.heading}>Case Sealed</Text>

        {/* Live Real-Time 3D Carved Alabaster Coastal Lighthouse & Sweeping Beam */}
        <View style={styles.lighthouseStage}>
          <AlabasterLighthouseScene
            sceneName="sealed_lighthouse"
            reducedMotion={reducedMotion}
            testID="sealed-lighthouse-3d"
          />
          <Animated.View
            style={[styles.sealMedallionWrap, { opacity: sealOpacity, transform: [{ scale: sealScale }] }]}
            testID="sealed-brass-bezel"
          >
            <View style={styles.sealInnerRing}>
              <Image
                source={ALABASTER_ASSETS.wax_seal}
                style={styles.waxImage}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            </View>
          </Animated.View>
        </View>

        <Text style={styles.quote}>“{beliefTitle}.”</Text>
        <Text style={styles.sub}>
          The Under-Map holds your reading. The next chapter will shape itself around what you sealed.
        </Text>

        <View style={styles.statRow} testID="sealed-stat-row">
          {[
            [totalClues, 'CLUES'],
            [surfacedTruths, 'TRUTHS'],
            ['▸', `CHAPTER ${String(nextChapter).padStart(3, '0')}`],
          ].map(([n, l]) => (
            <View key={l} style={styles.stat}>
              <Text style={styles.statNum}>{n}</Text>
              <Text style={styles.statLabel}>{l}</Text>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          {gateHolds ? (
            <Text style={styles.gateLine}>
              Marden is still working through your reading. Return to the harbor when the tide turns.
            </Text>
          ) : null}
          <PrimaryButton
            label={nextCaseNumber && !gateHolds
              ? `Begin Case ${String(nextChapter).padStart(3, '0')}`
              : 'Return to Harbor'}
            onPress={goNext}
            fullWidth
          />
          {nextCaseNumber && !gateHolds ? (
            <SecondaryButton
              label="Return to Harbor"
              onPress={goDesk}
              fullWidth
              style={styles.returnDeskBtn}
            />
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
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 18,
  },
  kicker: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 2.6,
    color: ALABASTER.inkSlate,
  },
  heading: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 34,
    lineHeight: 40,
    color: ALABASTER.ink,
    marginTop: 6,
    textAlign: 'center',
  },
  lighthouseStage: {
    width: '100%',
    maxWidth: 360,
    height: 250,
    marginTop: 8,
    marginBottom: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  sealMedallionWrap: {
    position: 'absolute',
    bottom: 6,
    right: 22,
    width: 68,
    height: 68,
    borderRadius: 34,
    padding: 3,
    backgroundColor: ALABASTER.card,
    borderWidth: 1.5,
    borderColor: 'rgba(200, 146, 40, 0.55)',
    shadowColor: '#25323E',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  sealInnerRing: {
    flex: 1,
    borderRadius: 31,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(178, 42, 42, 0.32)',
  },
  waxImage: {
    width: '100%',
    height: '100%',
  },
  quote: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 22,
    lineHeight: 29,
    color: ALABASTER.ink,
    textAlign: 'center',
    maxWidth: 310,
  },
  sub: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    lineHeight: 20,
    color: ALABASTER.inkSlate,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 300,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    marginVertical: 20,
    paddingVertical: 14,
    paddingHorizontal: 22,
    borderRadius: 18,
    backgroundColor: ALABASTER.card,
    borderWidth: 1,
    borderColor: ALABASTER.cardBorder,
    shadowColor: '#1F2224',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  stat: { alignItems: 'center' },
  statNum: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 22,
    color: ALABASTER.ink,
  },
  statLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.4,
    color: ALABASTER.inkMuted,
    marginTop: 3,
  },
  gateLine: {
    color: ALABASTER.inkSlate,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 14,
    paddingHorizontal: 8,
  },
  actions: {
    width: '100%',
    maxWidth: 320,
    alignItems: 'stretch',
  },
  returnDeskBtn: {
    marginTop: 10,
    width: '100%',
    alignSelf: 'stretch',
  },
});
