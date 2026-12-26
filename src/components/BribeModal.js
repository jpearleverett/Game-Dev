import React, { useEffect, useRef } from 'react';
import { Modal, StyleSheet, Text, View, Image, Animated, Pressable } from 'react-native';
import PrimaryButton from './PrimaryButton';
import SecondaryButton from './SecondaryButton';
import { COMIC_SCREENS } from '../assets/comicAssets';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';
import { useGameStateOptional } from '../context/GameContext';

const ARCHIVE_ART = COMIC_SCREENS.sealed_dossier;

export default function BribeModal({ visible, onClose, onBribe, reducedMotion = false }) {
  const gameState = useGameStateOptional();
  const rm = reducedMotion || Boolean(gameState?.progress?.settings?.reducedMotion);
  const fadeAnim = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    if (rm) {
      fadeAnim.setValue(visible ? 1 : 0);
      return undefined;
    }
    const anim = Animated.timing(fadeAnim, {
      toValue: visible ? 1 : 0,
      duration: visible ? 260 : 180,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [visible, rm, fadeAnim]);

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onClose}>
      <Animated.View style={[styles.overlay, { opacity: fadeAnim }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close dialog"
        />
        <View style={styles.modalContainer}>
          <View style={styles.imageContainer}>
            <Image
              source={ARCHIVE_ART}
              style={styles.artworkImage}
            />
            <View style={styles.scrim} />
          </View>

          <View style={styles.content}>
            <Text style={styles.title}>ARCHIVE WINDOW CLOSING</Text>
            <Text style={styles.body}>
              "Records close at midnight. Come back at dawn, or slide a dollar across the brass rail and I will leave the next dossier out."
            </Text>

            <View style={styles.actions}>
              <PrimaryButton
                label="Slide a Dollar ($0.99)"
                onPress={onBribe}
                fullWidth
              />
              <SecondaryButton
                label="Come Back Tomorrow"
                onPress={onClose}
                fullWidth
              />
            </View>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  modalContainer: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#1a1614',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: '#5a3c26',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 20,
  },
  imageContainer: {
    height: 185,
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  artworkImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
    opacity: 0.92,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(26, 22, 20, 0.28)',
  },
  content: {
    padding: SPACING.xl,
    gap: SPACING.lg,
    alignItems: 'center',
  },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.xl,
    color: COLORS.offWhite,
    letterSpacing: 2,
    textAlign: 'center',
  },
  body: {
    fontFamily: FONTS.sansItalic,
    fontSize: FONT_SIZES.md,
    color: COLORS.textSecondary,
    lineHeight: LINE_HEIGHTS.relaxed,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: SPACING.md,
  },
});
