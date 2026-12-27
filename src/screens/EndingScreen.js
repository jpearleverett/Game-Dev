import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import ScreenSurface from '../components/ScreenSurface';
import PrimaryButton from '../components/PrimaryButton';
import SecondaryButton from '../components/SecondaryButton';
import ComicPanelCard from '../components/ComicPanelCard';
import ComicPanelLightbox from '../components/ComicPanelLightbox';
import { getEndingArtAsset } from '../assets/comicAssets';
import DustLayer from '../components/DustLayer';
import Celebration from '../components/Celebration';
import Stagger from '../components/motion/Stagger';
import Reveal from '../components/motion/Reveal';
import ShareCard from '../components/ShareCard';
import { useGame } from '../context/GameContext';
import { normalizeUnderMap } from '../data/underMap';
import { selectEndingById, closingReport } from '../data/endings';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';

const ENDING_ANOMALY = {
  clear: 'bleed',
  half: 'subtle',
  deceived: 'fracture',
  unproven: 'none',
};

export default function EndingScreen({ navigation, route }) {
  const game = useGame();
  const { progress } = game;
  const reducedMotion = !!progress?.settings?.reducedMotion;

  const ending = useMemo(() => {
    if (route?.params?.ending) return route.params.ending;
    return selectEndingById(
      normalizeUnderMap(progress?.storyCampaign?.underMap),
      progress?.storyCampaign?.endingId || null,
    );
  }, [route?.params?.ending, progress?.storyCampaign?.underMap, progress?.storyCampaign?.endingId]);

  const cl = ending?.clarity || { resolved: 0, correct: 0, ratio: 0 };
  const map = useMemo(() => normalizeUnderMap(progress?.storyCampaign?.underMap), [progress?.storyCampaign?.underMap]);
  const report = useMemo(() => closingReport(map, ending), [map, ending]);
  const [sharing, setSharing] = useState(false);
  const [inspectArt, setInspectArt] = useState(false);

  // Account for grounded untested beliefs (half-votes in selectEnding) when displaying clarity.
  const claritySummary = useMemo(() => {
    if (!cl.resolved) return null;
    const theories = Array.isArray(map?.theories) ? map.theories : [];
    const untested = theories.filter((t) => t && t.correct == null && t.grounded != null);
    if (untested.length > 0) {
      const halfCorrect = untested.filter((t) => t.grounded).length * 0.5;
      const denom = cl.resolved + untested.length * 0.5;
      const effectivePct = denom > 0 ? Math.round(((cl.correct + halfCorrect) / denom) * 100) : Math.round(cl.ratio * 100);
      return `You read the hidden world true ${cl.correct} of ${cl.resolved} tested times (${effectivePct}% effective clarity with ${untested.length} final ${untested.length === 1 ? 'reading' : 'readings'}).`;
    }
    return `You read the hidden world true ${cl.correct} of ${cl.resolved} times (${Math.round(cl.ratio * 100)}% clarity).`;
  }, [cl.correct, cl.resolved, cl.ratio, map?.theories]);

  const endingArt = useMemo(() => getEndingArtAsset(ending?.id || ending?.variant), [ending?.id, ending?.variant]);
  const anomalyLevel = ENDING_ANOMALY[ending?.variant] || 'subtle';

  const navState = navigation?.getState?.();
  const prevRouteName = navState?.routes && navState.index > 0
    ? navState.routes[navState.index - 1]?.name
    : null;
  const fromGallery = Boolean(route?.params?.fromGallery || prevRouteName === 'EndingGallery');

  const goHome = () => {
    if (fromGallery && navigation?.canGoBack?.()) {
      navigation.goBack();
      return;
    }
    navigation.reset({ index: 0, routes: [{ name: 'Desk' }] });
  };

  return (
    <ScreenSurface variant="default" glow="violet">
      {!reducedMotion ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}><DustLayer /></View>
      ) : null}

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Reveal reducedMotion={reducedMotion} distance={16} duration={520}>
          <View style={styles.kickerRow}>
            <MaterialCommunityIcons name="map-marker-check-outline" size={18} color={COLORS.underViolet} />
            <Text style={styles.kicker}>{ending?.kicker || 'THE THRESHOLD'} · THE UNDER-MAP</Text>
          </View>
          <Text style={styles.title}>{ending?.title || 'The Threshold'}</Text>
        </Reveal>

        <ComicPanelCard
          source={endingArt}
          issueTag={`FINALE · ${(ending?.kicker || 'THE THRESHOLD').toUpperCase()}`}
          caption={ending?.title || 'The Threshold'}
          anomalyLevel={anomalyLevel}
          aspectRatio={4 / 3}
          fullBleed
          showInspectHint
          reducedMotion={reducedMotion}
          onPress={() => setInspectArt(true)}
          style={{ marginTop: SPACING.lg }}
        />

        {claritySummary ? (
          <Reveal reducedMotion={reducedMotion} index={1} distance={12}>
            <View style={styles.clarityCard}>
              <MaterialCommunityIcons name="eye-outline" size={15} color={COLORS.accentSecondary} />
              <Text style={styles.clarityText}>{claritySummary}</Text>
            </View>
          </Reveal>
        ) : null}

        <View style={styles.prose}>
          <Stagger reducedMotion={reducedMotion} delay={420} distance={14}>
            {(ending?.body || []).map((p, i) => (
              <Text key={i} style={styles.para}>{p}</Text>
            ))}
            {ending?.flavorLine ? <Text style={styles.flavor}>{ending.flavorLine}</Text> : null}
            {ending?.foilLine ? <Text style={[styles.flavor, styles.foilFlavor]}>{ending.foilLine}</Text> : null}
          </Stagger>
        </View>

        {report.lines.length ? (
          <View style={styles.report}>
            <Text style={styles.reportTitle}>{report.title}</Text>
            {report.lines.map((l, i) => (
              <Text key={i} style={styles.reportLine}>{l}</Text>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <Celebration active={ending?.variant === 'clear'} reducedMotion={reducedMotion} count={70} />

      <View style={styles.footer}>
        <SecondaryButton
          label="Share"
          size="compact"
          style={styles.footerSecondary}
          onPress={() => setSharing(true)}
          icon={<MaterialCommunityIcons name="share-variant-outline" size={16} color={COLORS.textSecondary} />}
        />
        <PrimaryButton
          label={fromGallery ? 'Back to Gallery' : 'Close the file'}
          style={styles.footerPrimary}
          onPress={goHome}
          icon={<MaterialCommunityIcons name={fromGallery ? 'arrow-left' : 'book-check-outline'} size={18} color="#2a120c" />}
        />
      </View>

      <ShareCard
        visible={sharing}
        map={map}
        ending={ending}
        chapter={progress?.storyCampaign?.chapter || null}
        onClose={() => setSharing(false)}
      />

      <ComicPanelLightbox
        visible={inspectArt}
        source={endingArt}
        issueTag={`FINALE · ${(ending?.title || 'THE THRESHOLD').toUpperCase()}`}
        caption={ending?.flavorLine || ending?.title || ''}
        locationLabel="MARDEN · CLOSING PANEL"
        reducedMotion={reducedMotion}
        onClose={() => setInspectArt(false)}
      />
    </ScreenSurface>
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: SPACING.xl, paddingBottom: SPACING.xxl },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  kicker: { fontFamily: FONTS.primaryBold, fontSize: FONT_SIZES.xs, letterSpacing: 3, color: COLORS.underViolet },
  title: { fontFamily: FONTS.secondaryBold, fontSize: FONT_SIZES.title, color: COLORS.offWhite, marginTop: SPACING.sm },
  clarityCard: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.lg,
    backgroundColor: 'rgba(241,197,114,0.07)', borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.accentSoft, padding: SPACING.md,
  },
  clarityText: { flex: 1, fontFamily: FONTS.primary, fontSize: FONT_SIZES.sm, color: COLORS.offWhite, lineHeight: LINE_HEIGHTS.cozy },
  prose: { marginTop: SPACING.xl, gap: SPACING.md },
  para: { fontFamily: FONTS.secondary, fontSize: FONT_SIZES.md, color: COLORS.offWhite, lineHeight: LINE_HEIGHTS.relaxed },
  flavor: { fontFamily: FONTS.secondaryItalic || FONTS.secondary, fontSize: FONT_SIZES.md, color: COLORS.amberLight || COLORS.accentSecondary, lineHeight: LINE_HEIGHTS.relaxed, marginTop: SPACING.sm },
  foilFlavor: { color: COLORS.bloodRed },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: SPACING.md, paddingBottom: SPACING.sm, borderTopWidth: 1, borderTopColor: COLORS.panelOutline },
  footerSecondary: { flexShrink: 0 },
  footerPrimary: { flex: 1, minWidth: 0 },
  report: {
    marginTop: SPACING.xl, padding: SPACING.lg, gap: SPACING.xs,
    borderRadius: RADIUS.lg, borderWidth: 1, borderColor: 'rgba(241,197,114,0.3)', backgroundColor: 'rgba(26,21,14,0.5)',
  },
  reportTitle: { fontFamily: FONTS.monoBold, fontSize: FONT_SIZES.xs, letterSpacing: 2.6, color: COLORS.amberLight, marginBottom: SPACING.xs },
  reportLine: { fontFamily: FONTS.mono, fontSize: 11, lineHeight: 17, color: COLORS.textSecondary },
});
