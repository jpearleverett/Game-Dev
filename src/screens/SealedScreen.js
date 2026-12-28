import React, { useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Image as RNImage, ScrollView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import ScreenSurface from '../components/ScreenSurface';
import PrimaryButton from '../components/PrimaryButton';
import SecondaryButton from '../components/SecondaryButton';
import ComicPanelCard from '../components/ComicPanelCard';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { useGame } from '../context/GameContext';
import { normalizeUnderMap } from '../data/underMap';
import { parseCaseNumber } from '../data/storyContent';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';
import { hasFullUnlock } from '../utils/gameLogic';

const NOISE = require('../../assets/images/ui/backgrounds/noise-texture.png');

/** A rising ember mote. */
function Ember({ left, delay, dur, drift, reducedMotion }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(Math.max(0, delay)),
        Animated.timing(t, { toValue: 1, duration: dur, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t, dur, delay, reducedMotion]);
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -150] });
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, drift] });
  const opacity = t.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] });
  return (
    <Animated.View pointerEvents="none" style={[styles.ember, { left, opacity, transform: [{ translateY }, { translateX }] }]} />
  );
}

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
    const a = Animated.spring(stamp, { toValue: 1, friction: 5, tension: 70, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [stamp, reducedMotion]);
  const aura = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reducedMotion) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(aura, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(aura, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [aura, reducedMotion]);

  const embers = useMemo(() => Array.from({ length: 12 }).map((_, i) => {
    const r = ((i * 2654435761) % 1000) / 1000;
    return { key: i, left: `${(22 + r * 56).toFixed(0)}%`, dur: 3000 + r * 3000, delay: Math.round(r * 1600), drift: r * 30 - 15 };
  }), []);

  const sealScale = stamp.interpolate({ inputRange: [0, 1], outputRange: [2.0, 1] });
  const sealOpacity = stamp.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1] });
  const auraScale = aura.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
  const auraOpacity = aura.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] });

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
    <ScreenSurface variant="desk" glow="amber" contentStyle={styles.surface}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <ComicPanelCard
          source={COMIC_SCREENS.sealed_dossier}
          issueTag={`CHAPTER ${String(sealedChapter).padStart(2, '0')} · SEALED`}
          anomalyLevel="subtle"
          aspectRatio={4 / 3}
          fullBleed
          compact
          reducedMotion={reducedMotion}
          style={styles.panelBanner}
        />

        <View style={styles.sealStage}>
          {embers.map(({ key, ...rest }) => <Ember key={key} {...rest} reducedMotion={reducedMotion} />)}
          <Animated.View pointerEvents="none" style={[styles.sealAura, { opacity: auraOpacity, transform: [{ scale: auraScale }] }]} />
          <Animated.View
            style={[styles.sealBrassBezelOuter, { opacity: sealOpacity, transform: [{ scale: sealScale }] }]}
            testID="sealed-brass-bezel"
          >
            <View style={styles.sealBrassBezelInner}>
              <View style={styles.sealWax}>
                <LinearGradient
                  colors={['#e8744f', '#c44a32', '#8f2c1c', '#6f1f12']}
                  locations={[0, 0.42, 0.78, 1]}
                  start={{ x: 0.32, y: 0.22 }}
                  end={{ x: 0.82, y: 0.9 }}
                  style={StyleSheet.absoluteFill}
                />
                <RNImage source={NOISE} style={styles.waxTex} resizeMode="repeat" pointerEvents="none" />
                <View style={styles.waxHighlight} pointerEvents="none" />
                <View style={styles.waxInnerGroove} pointerEvents="none" />
                <View style={styles.emboss}>
                  <Text style={styles.sealCh}>CH</Text>
                  <Text style={styles.sealNum}>{String(sealedChapter).padStart(3, '0')}</Text>
                </View>
              </View>
            </View>
          </Animated.View>
          <Animated.View style={[styles.sealStamp, { opacity: sealOpacity }]}>
            <Text style={styles.sealStampText}>SEALED</Text>
          </Animated.View>
        </View>

        <Text style={styles.kicker}>BELIEF COMMITTED</Text>
        <Text style={styles.quote}>“{beliefTitle}.”</Text>
        <Text style={styles.sub}>The Under-Map holds your reading. It will bend the next chapter toward what you believe.</Text>

        <View style={styles.statRow} testID="sealed-stat-row">
          {[[totalClues, 'CLUES'], [surfacedTruths, 'TRUTHS'], ['▸', `CHAPTER ${String(nextChapter).padStart(3, '0')}`]].map(([n, l]) => (
            <View key={l} style={styles.stat}>
              <Text style={styles.statNum}>{n}</Text>
              <Text style={styles.statLabel}>{l}</Text>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          {gateHolds ? (
            <Text style={styles.gateLine}>
              Marden is still working through your reading. Come back to the desk when it answers.
            </Text>
          ) : null}
          <PrimaryButton
            label={nextCaseNumber && !gateHolds
              ? `Cross into Chapter ${String(nextChapter).padStart(3, '0')}`
              : 'Return to the desk'}
            onPress={goNext}
          />
          {nextCaseNumber && !gateHolds ? (
            <SecondaryButton
              label="Return to the desk"
              onPress={goDesk}
              style={styles.returnDeskBtn}
            />
          ) : null}
        </View>
      </ScrollView>
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  gateLine: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 14, paddingHorizontal: 8 },
  surface: { paddingHorizontal: 0 },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 24 },
  panelBanner: { width: '100%', maxWidth: 320, marginBottom: 18 },

  sealStage: { width: 172, height: 172, alignItems: 'center', justifyContent: 'center' },
  sealAura: { position: 'absolute', width: 182, height: 182, borderRadius: 91, backgroundColor: 'rgba(224,90,60,0.28)' },
  sealBrassBezelOuter: {
    width: 148,
    height: 148,
    borderRadius: 74,
    padding: 4,
    backgroundColor: 'rgba(212, 168, 87, 0.24)',
    borderWidth: 2,
    borderColor: '#D4A857',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#D4A857',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 14,
  },
  sealBrassBezelInner: {
    width: 138,
    height: 138,
    borderRadius: 69,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(247, 217, 152, 0.65)',
    backgroundColor: '#24140D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sealWax: {
    width: 130, height: 130, overflow: 'hidden',
    borderTopLeftRadius: 64, borderTopRightRadius: 67, borderBottomRightRadius: 63, borderBottomLeftRadius: 66,
    alignItems: 'center', justifyContent: 'center',
  },
  waxTex: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', opacity: 0.18 },
  waxHighlight: { position: 'absolute', top: 12, left: 18, width: 48, height: 34, borderRadius: 26, backgroundColor: 'rgba(255,190,160,0.35)' },
  waxInnerGroove: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    bottom: 8,
    borderRadius: 58,
    borderWidth: 1,
    borderColor: 'rgba(255, 210, 185, 0.32)',
  },
  emboss: { alignItems: 'center', justifyContent: 'center' },
  sealCh: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 3.4, color: '#f7cab8', opacity: 0.9 },
  sealNum: { fontFamily: FONTS.secondaryBold, fontSize: 40, lineHeight: 42, color: '#fbdccf' },
  sealStamp: {
    position: 'absolute', bottom: 4, right: -4, transform: [{ rotate: '-9deg' }],
    backgroundColor: 'rgba(120,30,20,0.72)', borderWidth: 1, borderColor: 'rgba(241, 197, 114, 0.72)', borderRadius: 4,
    paddingHorizontal: 9, paddingVertical: 3,
  },
  sealStampText: { fontFamily: FONTS.mono, fontSize: 11, letterSpacing: 3.4, color: '#ffe7df' },

  ember: { position: 'absolute', bottom: 40, width: 3, height: 3, borderRadius: 2, backgroundColor: '#ffb27a', shadowColor: '#ff9a55', shadowOpacity: 0.8, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },

  kicker: { fontFamily: FONTS.mono, fontSize: 11, letterSpacing: 3, color: COLORS.coral, marginTop: 22 },
  quote: { fontFamily: FONTS.secondaryBold, fontSize: 23, lineHeight: 28, color: COLORS.textPrimary, textAlign: 'center', marginTop: 10, maxWidth: 300 },
  sub: { fontFamily: FONTS.mono, fontSize: 11, letterSpacing: 0.4, color: COLORS.textMuted, textAlign: 'center', marginTop: 14, lineHeight: 18, maxWidth: 280 },

  statRow: { flexDirection: 'row', gap: 22, marginVertical: 24 },
  stat: { alignItems: 'center' },
  statNum: { fontFamily: FONTS.secondaryBold, fontSize: 22, color: COLORS.amberLight },
  statLabel: { fontFamily: FONTS.mono, fontSize: 10.5, letterSpacing: 1.2, color: COLORS.textMuted, marginTop: 3 },

  actions: { width: '100%', maxWidth: 320, alignItems: 'stretch' },
  returnDeskBtn: { marginTop: 10, width: '100%', alignSelf: 'stretch' },
});
