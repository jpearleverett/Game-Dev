import React from 'react';
import { View, StyleSheet, Image as RNImage } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ALABASTER } from '../constants/colors';

const NOISE = require('../../assets/images/ui/backgrounds/noise-texture.png');

/**
 * AtmosphereLayer - Pack 1 "Alabaster & Rain" pure seamless atmospheric backdrops.
 * - `variant="paper"` (default): pure warm cotton gallery paper (#F7F3EA) with subtle organic tooth.
 * - `variant="splash"` (or `warmHorizon={true}`): coastal twilight sky with warm muted rose-taupe/cream
 *   horizon blush (#364B62 -> #546A7E -> #97A4B0 -> #D8CDC6 -> #C6D5DF -> #DBE5EC) matching ref_alabaster_splash.
 * - `variant="mist"` / `"hub"` / `"undermap"`: PURE COOL SLATE-BLUE TO PALE COASTAL MIST
 *   (#32475C -> #4D667E -> #758FA5 -> #A4BAC9 -> #CAD8E2) - ZERO warm beige mid-band, ZERO rain lines!
 * - `variant="dawn"`: sunlit morning champagne coastal mist (#DCE4E9 -> #EAECE9 -> #F6EFE3 -> #EFE8DB)
 *   matching pack1_alabaster_sealed.
 */
export default function AtmosphereLayer({
  glow = 'amber',
  variant,
  warmHorizon = false,
}) {
  const resolvedVariant = variant
    || (glow === 'violet' || glow === 'cyan' ? 'mist' : 'paper');
  const isSplash = resolvedVariant === 'splash' || (resolvedVariant === 'mist' && warmHorizon);
  const isMist = !isSplash && (resolvedVariant === 'mist' || resolvedVariant === 'hub' || resolvedVariant === 'undermap');
  const isDawn = resolvedVariant === 'dawn';

  if (!isSplash && !isMist && !isDawn) {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: ALABASTER.paper }]}>
        <RNImage
          source={NOISE}
          style={[StyleSheet.absoluteFill, styles.paperGrain]}
          resizeMode="repeat"
        />
      </View>
    );
  }

  if (isDawn) {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: '#DCE4E9' }]}>
        <LinearGradient
          colors={['#DCE4E9', '#EAECE9', '#F6EFE3', '#EFE8DB']}
          locations={[0, 0.34, 0.72, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <RNImage
          source={NOISE}
          style={[StyleSheet.absoluteFill, styles.mistGrain]}
          resizeMode="repeat"
        />
      </View>
    );
  }

  if (isSplash) {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: '#364B62' }]}>
        <LinearGradient
          colors={['#364B62', '#556C82', '#98A6B3', '#DECBC2', '#C9D7E1', '#DDE7EE']}
          locations={[0, 0.24, 0.44, 0.56, 0.78, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <RNImage
          source={NOISE}
          style={[StyleSheet.absoluteFill, styles.mistGrain]}
          resizeMode="repeat"
        />
      </View>
    );
  }

  // Pure cool slate-blue to pale coastal mist (Desk Hub & Under-Map 5x5 / 7x7 - ZERO beige mid-band!)
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: '#32475C' }]}>
      <LinearGradient
        colors={['#32475C', '#4D667E', '#758FA5', '#A4BAC9', '#CAD8E2']}
        locations={[0, 0.26, 0.52, 0.78, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <RNImage
        source={NOISE}
        style={[StyleSheet.absoluteFill, styles.mistGrain]}
        resizeMode="repeat"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    overflow: 'hidden',
  },
  paperGrain: {
    width: '100%',
    height: '100%',
    opacity: 0.022,
  },
  mistGrain: {
    width: '100%',
    height: '100%',
    opacity: 0.024,
  },
});
