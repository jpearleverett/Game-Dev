/**
 * One-time, just-in-time teaching card (see src/data/fieldNotes.js). Shown the
 * first time a system touches the player — a held moment, not a toast. Diegetic:
 * a note pinned into Ray's field book.
 *
 * <FieldNoteCard note={FIELD_NOTES.x} visible onDismiss />
 */
import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Animated } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as haptics from '../utils/haptics';
import { COLORS } from '../constants/colors';
import { FONTS } from '../constants/typography';

export default function FieldNoteCard({ note, visible, onDismiss, reducedMotion = false }) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) { anim.setValue(1); return; }
    anim.setValue(0);
    Animated.spring(anim, { toValue: 1, friction: 7, tension: 50, useNativeDriver: true }).start();
  }, [visible, anim, reducedMotion]);

  if (!visible || !note) return null;

  const handleDismiss = () => {
    (haptics.triggerSelection || haptics.selectionHaptic)?.();
    onDismiss?.();
  };

  return (
    <View style={styles.overlay}>
      <Animated.View
        style={[
          styles.card,
          { opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] },
        ]}
      >
        <View style={styles.pin} />
        <View style={styles.head}>
          <MaterialCommunityIcons name={note.icon || 'notebook-outline'} size={19} color="#B22A2A" />
          <Text style={styles.kicker}>FIELD NOTE</Text>
        </View>
        <Text style={styles.title}>{note.title}</Text>
        <Text style={styles.body}>{note.body}</Text>
        <Pressable
          style={({ pressed }) => [styles.btn, pressed && styles.btnPressed]}
          onPress={handleDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss field note"
        >
          <View style={styles.btnDot} />
          <Text style={styles.btnText}>Noted</Text>
        </Pressable>
        <Text style={styles.hint}>Re-read any field note in the Codex.</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 80,
    backgroundColor: 'rgba(31, 34, 36, 0.44)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 26,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    padding: 24,
    gap: 10,
    overflow: 'hidden',
    backgroundColor: '#FDFBF7',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    shadowColor: '#1F2224',
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  pin: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: '#B22A2A',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  kicker: { fontFamily: FONTS.monoBold, fontSize: 10.5, letterSpacing: 2.8, color: '#B22A2A' },
  title: { fontFamily: FONTS.secondaryBold, fontSize: 22, lineHeight: 27, color: '#1F2224', marginTop: 2 },
  body: { fontFamily: FONTS.primary, fontSize: 15, lineHeight: 24, color: '#525B63' },
  btn: {
    marginTop: 10,
    minHeight: 46,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: 'center',
    backgroundColor: '#F7F3EA',
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.12)',
  },
  btnPressed: {
    backgroundColor: '#EFE9DC',
  },
  btnDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#B22A2A',
  },
  btnText: { fontFamily: FONTS.primaryBold, fontSize: 14, letterSpacing: 0.8, color: '#1F2224' },
  hint: { fontFamily: FONTS.mono, fontSize: 10, letterSpacing: 0.8, color: '#7A828A', textAlign: 'center', marginTop: 2 },
});
