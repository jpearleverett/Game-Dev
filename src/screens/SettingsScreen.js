import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import Svg, { Path as SvgPath, Circle as SvgCircle } from 'react-native-svg';

import ScreenSurface from '../components/ScreenSurface';
import { useAudioOptional } from '../context/AudioContext';
import { showConfirm } from '../utils/crossPlatformAlert';
import {
  notificationsAvailable,
  scheduleDailyStirReminder,
  cancelDailyStirReminder,
} from '../services/dailyStirNotifications';
import { FONTS } from '../constants/typography';

function HairlineBackArrow() {
  return (
    <Svg width={22} height={18} viewBox="0 0 22 18">
      <SvgPath
        d="M19 9H3M9.5 3L3 9L9.5 15"
        stroke="#4A4E52"
        strokeWidth={1.35}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

function VintageSkeletonKeySvg() {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <SvgCircle
        cx={16.5}
        cy={7.5}
        r={4.3}
        stroke="#C59B3B"
        strokeWidth={1.85}
        fill="none"
      />
      <SvgPath
        d="M13.3 10.7L4.2 19.8M7.0 17.0L9.6 19.6M4.9 19.1L7.1 21.3"
        stroke="#C59B3B"
        strokeWidth={1.85}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

export default function SettingsScreen({
  settings,
  premiumUnlocked,
  onUpdateSettings,
  onResetProgress,
  onReplayTutorial,
  onPurchasePremium,
  onRestorePremium,
  onBack,
  llmConfigured = false,
}) {
  const audio = useAudioOptional();
  const [notifFeedback, setNotifFeedback] = useState(null);
  const [notifBusy, setNotifBusy] = useState(false);
  const [iapBusy, setIapBusy] = useState(false);
  const [iapFeedback, setIapFeedback] = useState(null);

  const handleVolumeChange = (key) => (rawValue) => {
    const normalized = formatVolumeValue(rawValue);
    const currentValue = typeof settings?.[key] === 'number' ? settings[key] : 0;
    if (Math.abs(normalized - currentValue) < 0.001) {
      return;
    }
    onUpdateSettings?.({ [key]: normalized });
    if (key === 'sfxVolume' && normalized > 0) {
      audio?.playSelect?.();
    }
  };

  const handleToggle = (key) => () => {
    onUpdateSettings?.({ [key]: !settings[key] });
  };

  const handleNotificationToggle = async () => {
    if (notifBusy) return;
    const nextValue = !settings?.notificationsEnabled;
    if (!nextValue) {
      setNotifFeedback(null);
      onUpdateSettings?.({ notificationsEnabled: false });
      try {
        await cancelDailyStirReminder();
      } catch (_e) {
        // Best-effort cancellation.
      }
      return;
    }

    if (!notificationsAvailable()) {
      setNotifFeedback({
        tone: 'warn',
        text: 'Daily reminders are unavailable on web or Expo Go for Android. Use a native build to receive local reminders.',
      });
      onUpdateSettings?.({ notificationsEnabled: false });
      return;
    }

    setNotifBusy(true);
    setNotifFeedback(null);
    try {
      const scheduled = await scheduleDailyStirReminder({ force: true });
      if (scheduled) {
        onUpdateSettings?.({ notificationsEnabled: true });
        setNotifFeedback({ tone: 'ok', text: 'Daily reminders are active.' });
      } else {
        onUpdateSettings?.({ notificationsEnabled: false });
        setNotifFeedback({
          tone: 'warn',
          text: 'Notification permission was not granted. Enable notifications for Dead Letters in your device settings to receive reminders.',
        });
      }
    } catch (_e) {
      onUpdateSettings?.({ notificationsEnabled: false });
      setNotifFeedback({
        tone: 'warn',
        text: 'Could not enable daily reminders right now. Check your device notification settings and try again.',
      });
    } finally {
      setNotifBusy(false);
    }
  };

  const handlePurchasePress = async () => {
    if (iapBusy || premiumUnlocked) return;
    if (typeof onPurchasePremium !== 'function') {
      setIapFeedback({ tone: 'warn', text: 'Store purchases are unavailable right now.' });
      return;
    }
    setIapBusy(true);
    setIapFeedback(null);
    try {
      const ok = await onPurchasePremium();
      if (ok) {
        setIapFeedback({ tone: 'ok', text: 'Full Season Key unlocked. Full Case Archive access and instant pacing bypass are now active.' });
      } else {
        setIapFeedback({ tone: 'warn', text: 'Purchase could not be completed. Check your store account or try again later.' });
      }
    } catch (_e) {
      setIapFeedback({ tone: 'warn', text: 'Store purchase failed. Check your connection and try again.' });
    } finally {
      setIapBusy(false);
    }
  };

  const handleRestorePress = async () => {
    if (iapBusy) return;
    if (typeof onRestorePremium !== 'function') {
      setIapFeedback({ tone: 'warn', text: 'Purchase restoration is unavailable right now.' });
      return;
    }
    setIapBusy(true);
    setIapFeedback(null);
    try {
      const ok = await onRestorePremium();
      if (ok) {
        setIapFeedback({ tone: 'ok', text: 'Full Season Key restored on this device.' });
      } else {
        setIapFeedback({ tone: 'warn', text: 'No previous Full Season purchase was found for this account.' });
      }
    } catch (_e) {
      setIapFeedback({ tone: 'warn', text: 'Could not reach the store to restore purchases. Try again shortly.' });
    } finally {
      setIapBusy(false);
    }
  };

  const handleConfirmReset = () => {
    showConfirm(
      'Reset All Progress',
      'This erases your saved chapters, Under-Map threads, generated story cache, and comic panel cache. This cannot be undone.',
      () => onResetProgress?.(),
      {
        confirmText: 'Reset Everything',
        cancelText: 'Cancel',
        destructive: true,
      },
    );
  };

  return (
    <ScreenSurface variant="paper" contentStyle={styles.surface}>
      {/* Exact ref_alabaster_settings masthead: seamless #F7F3EA paper, gossamer 1.3px ←, edge-to-edge 1px hairline divider */}
      <View style={styles.stickyHeader} testID="settings-sticky-header">
        <Pressable
          onPress={onBack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 16 }}
          style={({ pressed }) => [styles.headerBackBtn, pressed && { opacity: 0.55 }]}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <HairlineBackArrow />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.headerKicker}>DEAD LETTERS</Text>
          <Text style={styles.headerTitle}>Settings</Text>
        </View>
        <View style={styles.stickyHeaderSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>
          {/* SOUND & AMBIENCE */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeading}>SOUND &amp; AMBIENCE</Text>
            <View style={styles.card}>
              <GoldenTrackSlider
                label="Effects"
                a11yName="Sound Effects"
                value={settings.sfxVolume}
                onValueChange={handleVolumeChange('sfxVolume')}
              />
              <View style={styles.rowDivider} />
              <GoldenTrackSlider
                label="Music"
                a11yName="Music"
                value={settings.musicVolume}
                onValueChange={handleVolumeChange('musicVolume')}
              />
              <View style={styles.rowDivider} />
              <GoldenTrackSlider
                label="Coastal Rain"
                a11yName="Rain Ambience"
                value={settings.ambienceVolume}
                onValueChange={handleVolumeChange('ambienceVolume')}
              />
            </View>
          </View>

          {/* READING & COMFORT */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeading}>READING &amp; COMFORT</Text>
            <View style={styles.card}>
              <View style={styles.textSizeRow} testID="settings-prose-size-group">
                <Text style={styles.rowLabel}>Text Size</Text>
                <View style={styles.segmentedTray}>
                  {[
                    { key: 'compact', label: 'Compact' },
                    { key: 'standard', label: 'Standard' },
                    { key: 'large', label: 'Large' },
                  ].map((opt) => {
                    const activeSize = settings?.proseTextSize || 'standard';
                    const selected = activeSize === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => {
                          onUpdateSettings?.({ proseTextSize: opt.key });
                          audio?.playSelect?.();
                        }}
                        style={[styles.segmentedTab, selected && styles.segmentedTabActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`Prose text size ${opt.label.toLowerCase()}`}
                        testID={`settings-prose-size-${opt.key}`}
                      >
                        <Text style={[styles.segmentedTabText, selected && styles.segmentedTabTextActive]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <View style={styles.rowDivider} />
              <SettingToggle
                label="Hints"
                a11yLabel="Hints Enabled"
                value={Boolean(settings.hintsEnabled)}
                onToggle={handleToggle('hintsEnabled')}
                accent="crimson"
              />
              <View style={styles.rowDivider} />
              <SettingToggle
                label="Reduced Motion"
                value={Boolean(settings.reducedMotion)}
                onToggle={handleToggle('reducedMotion')}
                accent="gold"
              />
              <View style={styles.rowDivider} />
              <SettingToggle
                label="High Contrast"
                value={Boolean(settings.highContrast)}
                onToggle={handleToggle('highContrast')}
                accent="gold"
              />
            </View>
          </View>

          {/* FULL SEASON KEY — completes cleanly above the fold matching ref_alabaster_settings */}
          <View style={styles.seasonCard}>
            <View style={styles.seasonLeft}>
              <View style={styles.seasonTitleRow}>
                <Text style={styles.seasonTitle}>Full Season Key</Text>
                <VintageSkeletonKeySvg />
              </View>
              <Text style={styles.seasonBody}>
                {premiumUnlocked
                  ? 'All chapters, letters, and instant pacing bypass are active.'
                  : 'Unlock all chapters, letters, and future episodes'}
              </Text>
              {iapFeedback ? (
                <Text style={[styles.feedbackText, iapFeedback.tone === 'ok' ? styles.feedbackOk : styles.feedbackWarn]}>
                  {iapFeedback.text}
                </Text>
              ) : null}
            </View>
            {premiumUnlocked ? (
              <Text style={styles.seasonActiveText}>Active</Text>
            ) : (
              <Pressable
                onPress={handlePurchasePress}
                disabled={iapBusy}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Unlock Full Season ($6.99)"
                style={({ pressed }) => [styles.activateBtn, pressed && { opacity: 0.65 }]}
              >
                <Text style={styles.activateText}>{iapBusy ? 'Wait…' : 'Activate'}</Text>
              </Pressable>
            )}
          </View>

          {/* SECONDARY PREFERENCES (cleanly below 915px fold so initial viewport ends serenely on Full Season Key) */}
          <View style={[styles.sectionBlock, styles.belowFoldBlock]}>
            <Text style={styles.sectionHeading}>PACING &amp; ACCESSIBILITY</Text>
            <View style={styles.card}>
              <SettingToggle
                label="Colorblind Mode"
                value={Boolean(settings.colorBlindMode)}
                onToggle={handleToggle('colorBlindMode')}
                accent="gold"
              />
              <View style={styles.rowDivider} />
              <SettingToggle
                label="Daily Noir Pacing (6h/12h)"
                value={Boolean(settings.dailyPacingEnabled)}
                onToggle={handleToggle('dailyPacingEnabled')}
                accent="gold"
              />
              <View style={styles.rowDivider} />
              <SettingToggle
                label="Daily Reminders"
                value={Boolean(settings.notificationsEnabled)}
                onToggle={handleNotificationToggle}
                disabled={notifBusy}
                accent="gold"
              />
              {notifFeedback ? (
                <Text style={[styles.feedbackText, notifFeedback.tone === 'ok' ? styles.feedbackOk : styles.feedbackWarn]}>
                  {notifFeedback.text}
                </Text>
              ) : null}
            </View>
          </View>

          {__DEV__ ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>STORY ENGINE</Text>
              <View style={styles.card}>
                <View style={styles.engineStatusRow}>
                  <Text style={styles.rowLabel}>Live Server</Text>
                  <Text style={[styles.engineStatusVal, !llmConfigured && { color: '#B22A2A' }]}>
                    {llmConfigured ? 'Engine Ready' : 'Offline Mode'}
                  </Text>
                </View>
                <View style={styles.rowDivider} />
                <SettingToggle
                  label="Verbose Mode"
                  value={Boolean(settings.verboseMode)}
                  onToggle={handleToggle('verboseMode')}
                />
                <View style={styles.rowDivider} />
                <SettingToggle
                  label="Prose Quality Checks"
                  value={Boolean(settings.enableProseQualityValidation ?? true)}
                  onToggle={handleToggle('enableProseQualityValidation')}
                />
              </View>
            </View>
          ) : null}

          {/* Quiet understated utility actions */}
          <View style={styles.utilityRow}>
            <Pressable
              onPress={handleRestorePress}
              disabled={iapBusy}
              accessibilityRole="button"
              accessibilityLabel="Restore Purchase"
              style={({ pressed }) => [styles.utilityBtn, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.utilityText}>Restore Purchase</Text>
            </Pressable>
            <Text style={styles.utilitySep}>·</Text>
            <Pressable
              onPress={onReplayTutorial}
              accessibilityRole="button"
              accessibilityLabel="Replay Tutorial"
              style={({ pressed }) => [styles.utilityBtn, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.utilityText}>Replay Tutorial</Text>
            </Pressable>
            <Text style={styles.utilitySep}>·</Text>
            <Pressable
              onPress={handleConfirmReset}
              accessibilityRole="button"
              accessibilityLabel="Reset Progress"
              style={({ pressed }) => [styles.utilityBtn, pressed && { opacity: 0.6 }]}
            >
              <Text style={[styles.utilityText, styles.utilityTextDanger]}>Reset Progress</Text>
            </Pressable>
          </View>

          <Text style={styles.aboutLine}>Dead Letters v1.1.0 · support@deadletters.app</Text>
        </View>
      </ScrollView>
    </ScreenSurface>
  );
}

function clampToUnitInterval(raw) {
  const candidate =
    raw && typeof raw === 'object' && 'nativeEvent' in raw && typeof raw.nativeEvent?.value === 'number'
      ? raw.nativeEvent.value
      : raw;
  const numeric = typeof candidate === 'number' ? candidate : Number(candidate);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  if (numeric <= 0) {
    return 0;
  }
  if (numeric >= 1) {
    return 1;
  }
  return numeric;
}

function formatVolumeValue(raw) {
  const clamped = clampToUnitInterval(raw);
  return Number(clamped.toFixed(2));
}

const VOLUME_STEP = 0.05;

function GoldenTrackSlider({ label, a11yName, value, onValueChange }) {
  const [internalValue, setInternalValue] = useState(() => clampToUnitInterval(value));
  const [trackWidth, setTrackWidth] = useState(180);

  useEffect(() => {
    const clamped = clampToUnitInterval(value);
    setInternalValue((previous) => (Math.abs(previous - clamped) < 0.0005 ? previous : clamped));
  }, [value]);

  const commitValue = (rawNext) => {
    const snapped = formatVolumeValue(Math.round(clampToUnitInterval(rawNext) / VOLUME_STEP) * VOLUME_STEP);
    if (Math.abs(snapped - internalValue) < 0.0005) return;
    setInternalValue(snapped);
    onValueChange?.(snapped);
  };

  const applyDelta = (delta) => {
    commitValue(internalValue + delta);
  };

  const pct = Math.round(internalValue * 100);
  const resolvedName = a11yName || label;

  return (
    <View style={styles.sliderRow}>
      <Text style={styles.sliderLabel}>{label}</Text>
      <View
        style={styles.sliderTrackHost}
        onLayout={(e) => {
          const w = e?.nativeEvent?.layout?.width;
          if (typeof w === 'number' && w > 24) setTrackWidth(w);
        }}
      >
        <Pressable
          onPress={(e) => {
            const lx = e?.nativeEvent?.locationX;
            if (typeof lx === 'number' && trackWidth > 0) {
              commitValue(lx / trackWidth);
            }
          }}
          style={styles.sliderTapArea}
          accessible={false}
        >
          <View style={styles.sliderRailBg}>
            <View style={[styles.sliderRailFill, { width: `${pct}%` }]} />
          </View>
          <View
            style={[
              styles.sliderThumb,
              { left: `${pct}%` },
            ]}
          />
        </Pressable>
        <Pressable
          onPress={() => applyDelta(-VOLUME_STEP)}
          disabled={internalValue <= 0.001}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${resolvedName}`}
          style={styles.sliderA11yLeft}
        />
        <Pressable
          onPress={() => applyDelta(VOLUME_STEP)}
          disabled={internalValue >= 0.999}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${resolvedName}`}
          style={styles.sliderA11yRight}
        />
      </View>
    </View>
  );
}

function SettingToggle({ label, a11yLabel, value, onToggle, disabled, accent = 'gold' }) {
  const checked = Boolean(value);
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.rowLabel}>{label}</Text>
      {disabled ? (
        <Text style={styles.toggleDisabled}>Unavailable</Text>
      ) : (
        <Pressable
          onPress={onToggle}
          accessibilityRole="switch"
          accessibilityLabel={a11yLabel || label}
          accessibilityState={{ checked, disabled: Boolean(disabled) }}
          aria-checked={checked}
          style={({ pressed }) => [
            styles.ovalTrack,
            checked && styles.ovalTrackOn,
            pressed && { opacity: 0.85 },
          ]}
        >
          {accent === 'crimson' && !checked ? (
            <>
              <View style={styles.ovalThumbWhite} />
              <View style={styles.ovalCrimsonDot} />
            </>
          ) : checked ? (
            <View style={[styles.ovalThumbGold, accent === 'crimson' && styles.ovalThumbCrimson]} />
          ) : (
            <View style={styles.ovalThumbWhite} />
          )}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    paddingHorizontal: 0,
    paddingTop: 0,
  },
  stickyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 6,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(31, 34, 36, 0.10)',
    backgroundColor: 'transparent',
    zIndex: 10,
  },
  headerBackBtn: {
    width: 40,
    height: 40,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerKicker: {
    fontFamily: FONTS.primary,
    fontSize: 10.5,
    letterSpacing: 3.0,
    color: '#696F75',
  },
  headerTitle: {
    fontFamily: FONTS.secondary,
    fontSize: 31,
    lineHeight: 36,
    color: '#1F2224',
    marginTop: 1,
  },
  stickyHeaderSpacer: {
    width: 40,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 44,
  },
  container: {
    flexGrow: 1,
    gap: 22,
  },
  sectionBlock: {
    gap: 10,
  },
  belowFoldBlock: {
    marginTop: 210,
  },
  sectionHeading: {
    fontFamily: FONTS.secondary,
    fontSize: 14.5,
    letterSpacing: 1.5,
    color: '#3A332C',
    paddingLeft: 2,
  },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.06)',
    backgroundColor: '#FDFBF7',
    paddingHorizontal: 18,
    shadowColor: '#1F2224',
    shadowOpacity: 0.09,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  rowDivider: {
    height: 1,
    backgroundColor: 'rgba(31, 34, 36, 0.07)',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 58,
    paddingVertical: 14,
    gap: 14,
  },
  sliderLabel: {
    width: 112,
    fontFamily: FONTS.primary,
    fontSize: 17.5,
    color: '#1F1D1A',
  },
  sliderTrackHost: {
    flex: 1,
    height: 40,
    justifyContent: 'center',
    position: 'relative',
  },
  sliderTapArea: {
    flex: 1,
    justifyContent: 'center',
    position: 'relative',
  },
  sliderRailBg: {
    width: '100%',
    height: 3,
    borderRadius: 2,
    backgroundColor: '#E1D9C8',
    overflow: 'hidden',
  },
  sliderRailFill: {
    height: '100%',
    backgroundColor: '#C9A44C',
  },
  sliderThumb: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    marginLeft: -8,
    backgroundColor: '#C9A44C',
    shadowColor: '#8A6719',
    shadowOpacity: 0.30,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sliderA11yLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 32,
  },
  sliderA11yRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 32,
  },
  textSizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 60,
    paddingVertical: 14,
    gap: 10,
  },
  rowLabel: {
    fontFamily: FONTS.primary,
    fontSize: 17.5,
    color: '#1F1D1A',
    flexShrink: 1,
  },
  segmentedTray: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFEBE0',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  segmentedTab: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  segmentedTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#1F2224',
    shadowOpacity: 0.12,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segmentedTabText: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    color: '#696F75',
  },
  segmentedTabTextActive: {
    fontFamily: FONTS.primary,
    color: '#1F1D1A',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 58,
    paddingVertical: 14,
    gap: 14,
  },
  toggleDisabled: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    color: '#8E959C',
  },
  ovalTrack: {
    width: 54,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#EAE4D6',
    borderWidth: 1,
    borderColor: 'rgba(130, 118, 98, 0.28)',
    paddingHorizontal: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ovalTrackOn: {
    justifyContent: 'flex-end',
    backgroundColor: '#EBE3D0',
    borderColor: 'rgba(197, 155, 59, 0.50)',
  },
  ovalThumbWhite: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 0.5,
    borderColor: 'rgba(31, 34, 36, 0.08)',
    shadowColor: '#1F2224',
    shadowOpacity: 0.20,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1.5 },
    elevation: 2,
  },
  ovalCrimsonDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#9E2424',
    marginRight: 6,
  },
  ovalThumbGold: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#C9A44C',
    shadowColor: '#8A6719',
    shadowOpacity: 0.28,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1.5 },
    elevation: 2,
  },
  ovalThumbCrimson: {
    backgroundColor: '#9E2424',
  },
  seasonCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(31, 34, 36, 0.06)',
    backgroundColor: '#FDFBF7',
    paddingHorizontal: 18,
    paddingVertical: 19,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    shadowColor: '#1F2224',
    shadowOpacity: 0.09,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  seasonLeft: {
    flex: 1,
    gap: 4,
  },
  seasonTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  seasonTitle: {
    fontFamily: FONTS.secondary,
    fontSize: 21,
    color: '#1F2224',
  },
  seasonBody: {
    fontFamily: FONTS.primary,
    fontSize: 14,
    lineHeight: 20,
    color: '#5A5249',
  },
  activateBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingLeft: 6,
  },
  activateText: {
    fontFamily: FONTS.primary,
    fontSize: 16.5,
    color: '#B88B36',
  },
  seasonActiveText: {
    fontFamily: FONTS.primary,
    fontSize: 14.5,
    color: '#176F6B',
  },
  engineStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
  },
  engineStatusVal: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: 13.5,
    color: '#176F6B',
  },
  feedbackText: {
    fontFamily: FONTS.primary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
    paddingBottom: 6,
  },
  feedbackOk: {
    color: '#176F6B',
  },
  feedbackWarn: {
    color: '#B22A2A',
  },
  utilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  utilityBtn: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  utilityText: {
    fontFamily: FONTS.primary,
    fontSize: 13.5,
    color: '#5A6066',
  },
  utilityTextDanger: {
    color: '#B22A2A',
  },
  utilitySep: {
    color: '#B2AAA0',
    fontSize: 13,
  },
  aboutLine: {
    fontFamily: FONTS.primary,
    fontSize: 12.5,
    color: '#8E959C',
    textAlign: 'center',
    marginTop: -6,
  },
});
