import React from 'react';
import {
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';

/**
 * Fullscreen modal graphic-novel panel inspector.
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
  if (!visible || !source) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.safeArea}>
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
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel="Close panel inspector"
              hitSlop={10}
            >
              <Text style={styles.closeBtnText}>CLOSE</Text>
            </Pressable>
          </View>

          <Pressable style={styles.imageStage} onPress={onClose}>
            <View style={styles.imageFrame}>
              <Image
                source={source}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                transition={reducedMotion ? 0 : 180}
              />
            </View>
          </Pressable>

          {caption ? (
            <View style={styles.captionFooter}>
              <Text style={styles.captionText}>{caption}</Text>
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 5, 4, 0.96)',
  },
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 10,
  },
  metaWrap: {
    flex: 1,
  },
  issueTag: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.5,
    color: COLORS.amberLight,
    textTransform: 'uppercase',
  },
  locationLabel: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.fogGray,
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.34)',
    backgroundColor: 'rgba(24, 19, 14, 0.9)',
    borderRadius: 3,
  },
  closeBtnPressed: {
    opacity: 0.78,
  },
  closeBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11,
    letterSpacing: 1.5,
    color: COLORS.offWhite,
  },
  imageStage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageFrame: {
    width: '100%',
    height: '100%',
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.2)',
    backgroundColor: '#0A0806',
    borderRadius: 3,
    overflow: 'hidden',
  },
  captionFooter: {
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(22, 18, 14, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(241, 197, 114, 0.28)',
    borderRadius: 3,
  },
  captionText: {
    fontFamily: FONTS.secondary,
    fontSize: FONT_SIZES.md,
    lineHeight: 23,
    color: COLORS.offWhite,
    fontStyle: 'italic',
    textAlign: 'center',
  },
});
