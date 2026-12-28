import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';

const DOUBLE_TAP_DELAY_MS = 300;
const ZOOM_SCALE = 2;
const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

function useSafeInsets() {
  try {
    return useSafeAreaInsets() || ZERO_INSETS;
  } catch (_e) {
    return ZERO_INSETS;
  }
}

/**
 * Fullscreen modal graphic-novel panel inspector with safe-area padding,
 * double-tap / button 1x <-> 2x zoom, backdrop dismiss, and reducedMotion support.
 */
export default function ComicPanelLightbox({
  visible = false,
  source = null,
  caption = '',
  issueTag = '',
  locationLabel = '',
  reducedMotion = false,
  onClose,
}) {
  const insets = useSafeInsets();
  const [zoomed, setZoomed] = useState(false);
  const [imageError, setImageError] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const activeAnimRef = useRef(null);
  const lastTapRef = useRef(0);

  const sourceKey = typeof source === 'object' && source !== null ? source.uri : source;

  useEffect(() => {
    setImageError(false);
  }, [sourceKey]);

  useEffect(() => {
    if (!visible) {
      setZoomed(false);
      lastTapRef.current = 0;
      if (activeAnimRef.current) {
        activeAnimRef.current.stop();
        activeAnimRef.current = null;
      }
      scaleAnim.setValue(1);
    }
    return () => {
      if (activeAnimRef.current) {
        activeAnimRef.current.stop();
        activeAnimRef.current = null;
      }
    };
  }, [visible, scaleAnim]);

  const applyZoom = useCallback((nextZoomed) => {
    setZoomed(nextZoomed);
    const targetScale = nextZoomed ? ZOOM_SCALE : 1;
    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
      activeAnimRef.current = null;
    }
    if (reducedMotion) {
      scaleAnim.setValue(targetScale);
      return;
    }
    const anim = Animated.spring(scaleAnim, {
      toValue: targetScale,
      friction: 8,
      tension: 70,
      useNativeDriver: true,
    });
    activeAnimRef.current = anim;
    anim.start(() => {
      if (activeAnimRef.current === anim) {
        activeAnimRef.current = null;
      }
    });
  }, [reducedMotion, scaleAnim]);

  const handleToggleZoom = useCallback(() => {
    applyZoom(!zoomed);
  }, [applyZoom, zoomed]);

  const handleImagePress = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < DOUBLE_TAP_DELAY_MS) {
      lastTapRef.current = 0;
      applyZoom(!zoomed);
    } else {
      lastTapRef.current = now;
    }
  }, [applyZoom, zoomed]);

  if (!visible || !source) return null;

  const fallbackTop = Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0;
  const topInset = Math.max((insets.top || fallbackTop) + 10, 16);
  const bottomInset = Math.max((insets.bottom || 0) + 12, 16);
  const leftInset = Math.max(insets.left || 0, 16);
  const rightInset = Math.max(insets.right || 0, 16);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.safeContainer,
            {
              paddingTop: topInset,
              paddingBottom: bottomInset,
              paddingLeft: leftInset,
              paddingRight: rightInset,
            },
          ]}
        >
          <View style={styles.topBar}>
            <View style={styles.metaWrap}>
              {issueTag ? (
                <Text style={styles.issueTag} numberOfLines={1}>
                  {issueTag}
                </Text>
              ) : null}
              {locationLabel ? (
                <Text style={styles.locationLabel} numberOfLines={1}>
                  {locationLabel}
                </Text>
              ) : null}
            </View>
            <View style={styles.topActions}>
              <Pressable
                onPress={handleToggleZoom}
                style={({ pressed }) => [
                  styles.zoomBtn,
                  zoomed && styles.zoomBtnActive,
                  pressed && styles.btnPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={zoomed ? 'Reset panel zoom to 1x' : 'Zoom panel to 2x'}
                testID="lightbox-zoom-btn"
                hitSlop={8}
              >
                <Text style={[styles.zoomBtnText, zoomed && styles.zoomBtnTextActive]}>
                  {zoomed ? '1X' : '2X'}
                </Text>
              </Pressable>
              <Pressable
                onPress={onClose}
                style={({ pressed }) => [styles.closeBtn, pressed && styles.btnPressed]}
                accessibilityRole="button"
                accessibilityLabel="Close panel inspector"
                testID="lightbox-close-btn"
                hitSlop={10}
              >
                <Text style={styles.closeBtnText}>CLOSE</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.imageStage}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Dismiss panel inspector"
              testID="lightbox-backdrop"
            />
            <Pressable
              style={styles.imageFrame}
              onPress={handleImagePress}
              accessibilityRole="button"
              accessibilityLabel={zoomed ? 'Double-tap to reset zoom' : 'Double-tap to zoom in'}
              testID="lightbox-image-frame"
            >
              <Animated.View
                style={[
                  StyleSheet.absoluteFill,
                  { transform: [{ scale: scaleAnim }] },
                ]}
              >
                {!imageError ? (
                  <Image
                    source={source}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                    transition={reducedMotion ? 0 : 180}
                    onError={() => setImageError(true)}
                  />
                ) : (
                  <LinearGradient
                    colors={['#1D1814', '#100D0A', '#070504']}
                    style={StyleSheet.absoluteFill}
                  />
                )}
              </Animated.View>
              <View style={styles.zoomHintPill} pointerEvents="none">
                <Text style={styles.zoomHintText}>
                  {zoomed ? '2X · DOUBLE-TAP TO RESET' : 'DOUBLE-TAP TO ZOOM'}
                </Text>
              </View>
            </Pressable>
          </View>

          {caption ? (
            <View style={styles.captionFooter}>
              <Text style={styles.captionText}>{caption}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#2B3844',
    overflow: 'hidden',
  },
  safeContainer: {
    flex: 1,
    backgroundColor: '#2B3844',
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 12,
    backgroundColor: '#2B3844',
    zIndex: 5,
  },
  metaWrap: {
    flex: 1,
    minWidth: 0,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  issueTag: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 1.2,
    color: '#F2C249',
    textTransform: 'uppercase',
  },
  locationLabel: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.8,
    color: '#DCE4EA',
    marginTop: 2,
  },
  zoomBtn: {
    minHeight: 44,
    minWidth: 52,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(253, 251, 247, 0.30)',
    backgroundColor: 'rgba(253, 251, 247, 0.14)',
    borderRadius: 999,
  },
  zoomBtnActive: {
    borderColor: '#FDFBF7',
    backgroundColor: '#FDFBF7',
  },
  zoomBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: '#FDFBF7',
  },
  zoomBtnTextActive: {
    color: '#1F2224',
  },
  closeBtn: {
    minHeight: 44,
    minWidth: 76,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.10)',
    backgroundColor: '#FDFBF7',
    borderRadius: 999,
  },
  btnPressed: {
    opacity: 0.78,
  },
  closeBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: '#1F2224',
  },
  imageStage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 8,
    position: 'relative',
  },
  imageFrame: {
    width: '100%',
    height: '100%',
    borderWidth: 1,
    borderColor: 'rgba(253, 251, 247, 0.22)',
    backgroundColor: '#1E2730',
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  zoomHintPill: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(253, 251, 247, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.10)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  zoomHintText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10,
    letterSpacing: 0.9,
    color: '#1F2224',
  },
  captionFooter: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    borderRadius: 14,
  },
  captionText: {
    fontFamily: FONTS.secondaryItalic || FONTS.secondary,
    fontSize: FONT_SIZES.md,
    lineHeight: 23,
    color: '#1F2224',
    textAlign: 'center',
  },
});
