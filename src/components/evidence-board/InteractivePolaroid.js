import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, Modal, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { FONTS } from '../../constants/typography';
import * as haptics from '../../utils/haptics';
import { useGameStateOptional } from '../../context/GameContext';

export default function InteractivePolaroid({
  entry,
  size,
  onLayoutEntry,
  onOpen,
  onClose,
  reducedMotion = false,
}) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const gameState = useGameStateOptional();
  const rm = reducedMotion || Boolean(gameState?.progress?.settings?.reducedMotion);
  const [expanded, setExpanded] = useState(false);
  const [flipped, setFlipped] = useState(false);

  // Animation values - lazy initialization to prevent object creation on every render
  const expandAnim = useState(() => new Animated.Value(0))[0];
  const flipAnim = useState(() => new Animated.Value(0))[0];

  const polaroidWidth = size;
  const polaroidHeight = size * 1.18;

  // Styles for animations
  const frontInterpolate = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ['0deg', '180deg'],
  });
  const backInterpolate = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ['180deg', '360deg'],
  });

  const frontOpacity = flipAnim.interpolate({
    inputRange: [89, 90],
    outputRange: [1, 0],
  });
  const backOpacity = flipAnim.interpolate({
    inputRange: [89, 90],
    outputRange: [0, 1],
  });

  const handlePress = () => {
    if (expanded) return;
    setExpanded(true);
    onOpen?.();
    (haptics.triggerSelection || haptics.selectionHaptic)?.();

    if (rm) {
      expandAnim.setValue(1);
      return;
    }

    Animated.spring(expandAnim, {
      toValue: 1,
      useNativeDriver: true,
      friction: 7,
      tension: 40,
    }).start();
  };

  const handleClose = () => {
    if (rm) {
      flipAnim.setValue(0);
      expandAnim.setValue(0);
      setFlipped(false);
      setExpanded(false);
      onClose?.();
      return;
    }

    // Flip back first if flipped
    if (flipped) {
      Animated.timing(flipAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => setFlipped(false));
    }

    Animated.timing(expandAnim, {
      toValue: 0,
      duration: 250,
      useNativeDriver: true,
    }).start(() => {
      setExpanded(false);
      onClose?.();
    });
  };

  const handleFlip = () => {
    if (!expanded) return;
    (haptics.triggerLight || haptics.impactHaptic)?.();
    const toValue = flipped ? 0 : 180;

    if (rm) {
      flipAnim.setValue(toValue);
      setFlipped(!flipped);
      return;
    }

    Animated.spring(flipAnim, {
      toValue,
      friction: 8,
      tension: 10,
      useNativeDriver: true,
    }).start(() => setFlipped(!flipped));
  };

  return (
    <>
      <View
        onLayout={onLayoutEntry ? ({ nativeEvent: { layout } }) => onLayoutEntry(entry.id)(layout) : undefined}
        style={[styles.wrapper, entry.style, { width: polaroidWidth, height: polaroidHeight }]}
      >
        <Pressable onPress={handlePress} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={entry.label}>
          <View style={[styles.polaroid, { transform: [{ rotate: `${entry.rotation}deg` }] }]}>
            <View style={styles.tapeTop} />
            <View style={styles.imageWrapper}>
              <Image
                source={entry.image}
                style={styles.image}
                contentFit="cover"
                transition={rm ? 0 : 200}
              />
            </View>
            <Text style={[styles.label, { fontSize: size * 0.075 }]} numberOfLines={2}>
              {entry.label}
            </Text>
          </View>
        </Pressable>
      </View>

      <Modal transparent visible={expanded} onRequestClose={handleClose}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.backdrop} onPress={handleClose} />

          <Animated.View
            style={[
              styles.modalContent,
              {
                width: Math.min(screenWidth * 0.85, 420),
                height: Math.min(screenHeight * 0.6, 560),
                transform: [{ scale: expandAnim }],
              },
            ]}
          >
            <Pressable onPress={handleFlip} style={styles.modalCardContainer}>
              {/* Front Face */}
              <Animated.View style={[styles.modalCard, styles.modalCardFront, {
                transform: [{ rotateY: frontInterpolate }],
                opacity: frontOpacity,
              }]}>
                <View style={styles.tapeTopModal} />
                <View style={styles.imageWrapperModal}>
                  <Image
                    source={entry.image}
                    style={styles.imageModal}
                    contentFit="cover"
                    transition={rm ? 0 : 200}
                  />
                </View>
                <Text style={styles.labelModal}>{entry.label}</Text>
                <Text style={styles.hintText}>Tap to Flip</Text>
              </Animated.View>

              {/* Back Face */}
              <Animated.View style={[styles.modalCard, styles.modalCardBack, {
                transform: [{ rotateY: backInterpolate }],
                opacity: backOpacity,
              }]}>
                <Text style={styles.backTitle}>ARCHIVE NOTES</Text>
                <View style={styles.divider} />
                <Text style={styles.backText}>{entry.detail || "No additional intel available."}</Text>
                <Text style={styles.hintText}>Tap to Return</Text>
              </Animated.View>
            </Pressable>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    zIndex: 30,
    elevation: 30,
  },
  polaroid: {
    flex: 1,
    backgroundColor: '#fef9f0',
    borderRadius: 4,
    padding: 6,
    justifyContent: 'flex-start',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  tapeTop: {
    position: 'absolute',
    top: -12,
    left: '25%',
    right: '25%',
    height: 16,
    backgroundColor: 'rgba(250, 236, 180, 0.85)',
    borderRadius: 2,
    transform: [{ rotate: '-2deg' }],
  },
  imageWrapper: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#1a1a1a',
    marginBottom: 6,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  label: {
    fontFamily: FONTS.mono,
    color: '#3c2414',
    textAlign: 'center',
    lineHeight: 12,
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  modalContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCardContainer: {
    width: '100%',
    height: '100%',
  },
  modalCard: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    backgroundColor: '#fef9f0',
    borderRadius: 8,
    padding: 20,
    alignItems: 'center',
    backfaceVisibility: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
  },
  modalCardFront: {
    justifyContent: 'flex-start',
  },
  modalCardBack: {
    justifyContent: 'center',
    backgroundColor: '#f0e6d2',
    borderWidth: 10,
    borderColor: '#fef9f0',
  },
  tapeTopModal: {
    position: 'absolute',
    top: -25,
    width: 120,
    height: 40,
    backgroundColor: 'rgba(250, 236, 180, 0.9)',
    transform: [{ rotate: '-3deg' }],
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  imageWrapperModal: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#000',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  imageModal: {
    width: '100%',
    height: '100%',
  },
  labelModal: {
    fontFamily: FONTS.monoBold,
    fontSize: 28,
    color: '#2a1a0a',
    textAlign: 'center',
    marginBottom: 10,
  },
  hintText: {
    position: 'absolute',
    bottom: 15,
    fontFamily: FONTS.primary,
    fontSize: 12,
    color: '#888',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  backTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: 24,
    color: '#3c2414',
    marginBottom: 10,
  },
  divider: {
    width: 40,
    height: 2,
    backgroundColor: '#3c2414',
    marginBottom: 20,
    opacity: 0.3,
  },
  backText: {
    fontFamily: FONTS.mono,
    fontSize: 16,
    color: '#4a3b2a',
    textAlign: 'center',
    lineHeight: 24,
    maxWidth: '90%',
  },
});
