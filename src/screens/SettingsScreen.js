import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import ScreenSurface from '../components/ScreenSurface';
import SecondaryButton from '../components/SecondaryButton';
import PrimaryButton from '../components/PrimaryButton';
import { useAudioOptional } from '../context/AudioContext';
import { showConfirm } from '../utils/crossPlatformAlert';
import {
  notificationsAvailable,
  scheduleDailyStirReminder,
  cancelDailyStirReminder,
} from '../services/dailyStirNotifications';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES, LINE_HEIGHTS } from '../constants/typography';
import { SPACING, RADIUS } from '../constants/layout';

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
    <ScreenSurface variant="default" accentColor={COLORS.accentPrimary} contentStyle={styles.surface}>
      <View style={styles.stickyHeader} testID="settings-sticky-header">
        <SecondaryButton label="Back" arrow size="compact" onPress={onBack} />
        <Text style={styles.stickyHeaderTitle} numberOfLines={1}>SETTINGS</Text>
        <View style={styles.stickyHeaderSpacer} />
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>
          <View style={styles.titleBlock}>
            <Text style={styles.eyebrow}>CASE DESK</Text>
            <Text style={styles.title}>Settings</Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Audio</Text>
            <SettingStepper
              label="Sound Effects"
              value={settings.sfxVolume}
              onValueChange={handleVolumeChange('sfxVolume')}
            />
            <SettingStepper
              label="Music"
              value={settings.musicVolume}
              onValueChange={handleVolumeChange('musicVolume')}
            />
            <SettingStepper
              label="Rain Ambience"
              value={settings.ambienceVolume}
              onValueChange={handleVolumeChange('ambienceVolume')}
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Gameplay</Text>
            <SettingToggle
              label="Daily Noir Pacing (6h/12h)"
              value={Boolean(settings.dailyPacingEnabled)}
              onToggle={handleToggle('dailyPacingEnabled')}
            />
            <Text style={styles.metaText}>
              {settings.dailyPacingEnabled
                ? 'Chapters unlock on a suspenseful 6–12 hour cadence after each threshold.'
                : 'Off by default: all 12 chapters play straight through without wait timers.'}
            </Text>
            <SettingToggle
              label="Hints Enabled"
              subtitle="Free accessibility aid: show subtle clue guidance during investigations."
              value={Boolean(settings.hintsEnabled)}
              onToggle={handleToggle('hintsEnabled')}
            />
            <SecondaryButton label="Replay Tutorial" onPress={onReplayTutorial} />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Accessibility</Text>
            <View style={styles.proseSizeBlock} testID="settings-prose-size-group">
              <Text style={styles.proseSizeLabel}>PROSE TEXT SIZE</Text>
              <View style={styles.proseSizeRow}>
                {[
                  { key: 'compact', label: 'COMPACT' },
                  { key: 'standard', label: 'STANDARD' },
                  { key: 'large', label: 'LARGE' },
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
                      style={[styles.proseSizeBtn, selected && styles.proseSizeBtnActive]}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Prose text size ${opt.label.toLowerCase()}`}
                      testID={`settings-prose-size-${opt.key}`}
                    >
                      <Text style={[styles.proseSizeBtnText, selected && styles.proseSizeBtnTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <SettingToggle
              label="Reduced Motion"
              value={Boolean(settings.reducedMotion)}
              onToggle={handleToggle('reducedMotion')}
            />
            <SettingToggle
              label="Colorblind Mode"
              value={Boolean(settings.colorBlindMode)}
              onToggle={handleToggle('colorBlindMode')}
            />
            <SettingToggle
              label="High Contrast"
              value={Boolean(settings.highContrast)}
              onToggle={handleToggle('highContrast')}
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Reminders</Text>
            <Text style={styles.metaText}>
              A once-a-day nudge when a thread drifts back up, and one when Marden
              answers a reading you sealed. Off until you ask for them.
            </Text>
            <SettingToggle
              label="Daily Reminders"
              value={Boolean(settings.notificationsEnabled)}
              onToggle={handleNotificationToggle}
              disabled={notifBusy}
            />
            {notifFeedback ? (
              <Text style={[styles.feedbackText, notifFeedback.tone === 'ok' ? styles.feedbackOk : styles.feedbackWarn]}>
                {notifFeedback.text}
              </Text>
            ) : null}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Full Season Key</Text>
            <Text style={styles.metaText}>
              {premiumUnlocked
                ? 'Full Season Key active. Full Case Archive access and instant bypass for optional Daily Noir Pacing are unlocked.'
                : 'One-time supporter unlock: full Case Archive access and instant bypass whenever optional Daily Noir Pacing is enabled.'}
            </Text>
            {premiumUnlocked ? (
              <PrimaryButton label="Full Season Active" disabled arrow={false} />
            ) : (
              <PrimaryButton
                label={iapBusy ? 'Contacting Store…' : 'Unlock Full Season ($6.99)'}
                onPress={handlePurchasePress}
                disabled={iapBusy}
              />
            )}
            <SecondaryButton
              label={iapBusy ? 'Please Wait…' : 'Restore Purchase'}
              onPress={handleRestorePress}
              disabled={iapBusy}
            />
            {iapFeedback ? (
              <Text style={[styles.feedbackText, iapFeedback.tone === 'ok' ? styles.feedbackOk : styles.feedbackWarn]}>
                {iapFeedback.text}
              </Text>
            ) : null}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Story & Illustration Engine</Text>
            <Text style={styles.metaText}>
              {llmConfigured
                ? 'Connected to the live story server to generate chapters 1B–12C and graphic-novel panels.'
                : 'Story server is not configured. Chapter 1A plays offline with bundled graphic-novel panels.'}
            </Text>
            <View style={[styles.llmStatus, !llmConfigured && styles.llmStatusError]}>
              <Text style={[styles.llmStatusText, !llmConfigured && styles.llmStatusTextError]}>
                {llmConfigured ? 'Engine Ready' : 'Offline Mode'}
              </Text>
            </View>
            {__DEV__ ? (
              <>
                <SettingToggle
                  label="Verbose Mode"
                  value={Boolean(settings.verboseMode)}
                  onToggle={handleToggle('verboseMode')}
                />
                <SettingToggle
                  label="Log Full LLM Prompts"
                  value={Boolean(settings.logFullPrompts ?? false)}
                  onToggle={handleToggle('logFullPrompts')}
                />
                <SettingToggle
                  label="Prose Quality Checks"
                  value={Boolean(settings.enableProseQualityValidation ?? true)}
                  onToggle={handleToggle('enableProseQualityValidation')}
                />
                <SettingToggle
                  label="Sentence Variety Checks"
                  value={Boolean(settings.enableSentenceVarietyValidation ?? true)}
                  onToggle={handleToggle('enableSentenceVarietyValidation')}
                />
                <SettingToggle
                  label="LLM Semantic Validation"
                  value={Boolean(settings.enableLLMValidation ?? false)}
                  onToggle={handleToggle('enableLLMValidation')}
                />
              </>
            ) : null}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Data</Text>
            <PrimaryButton
              label="Reset Progress"
              onPress={handleConfirmReset}
              icon={<MaterialCommunityIcons name="trash-can-outline" size={18} color="#2a120c" />}
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>About</Text>
            <Text style={styles.metaText}>Dead Letters v1.0.0</Text>
            <Text style={styles.metaText}>Built for iOS, Android, and web via Expo.</Text>
            <Text style={styles.metaText}>Support: support@deadletters.app</Text>
          </View>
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

function SettingStepper({ label, value, onValueChange }) {
  const [internalValue, setInternalValue] = useState(() => clampToUnitInterval(value));

  useEffect(() => {
    const clamped = clampToUnitInterval(value);
    setInternalValue((previous) => (Math.abs(previous - clamped) < 0.0005 ? previous : clamped));
  }, [value]);

  const applyDelta = (delta) => {
    const next = formatVolumeValue(internalValue + delta);
    if (Math.abs(next - internalValue) < 0.0005) {
      return;
    }
    setInternalValue(next);
    onValueChange?.(next);
  };

  const handleDecrease = () => applyDelta(-VOLUME_STEP);
  const handleIncrease = () => applyDelta(VOLUME_STEP);

  const isAtMinimum = internalValue <= 0.001;
  const isAtMaximum = internalValue >= 0.999;

  return (
    <View style={styles.controlRow}>
      <Text style={styles.controlLabel}>{label}</Text>
      <View style={styles.stepper}>
        <AdjustButton
          label="−"
          onPress={handleDecrease}
          disabled={isAtMinimum}
          accessibilityLabel={`Decrease ${label}`}
          position="left"
        />
        <View style={styles.stepperValueContainer}>
          <Text style={styles.stepperValue}>{Math.round(internalValue * 100)}%</Text>
        </View>
        <AdjustButton
          label="+"
          onPress={handleIncrease}
          disabled={isAtMaximum}
          accessibilityLabel={`Increase ${label}`}
          position="right"
        />
      </View>
    </View>
  );
}

function AdjustButton({ label, onPress, disabled, accessibilityLabel, position }) {
  const handlePress = () => {
    if (disabled) {
      return;
    }
    onPress?.();
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.adjustButton,
        position === 'left' && styles.adjustButtonLeft,
        position === 'right' && styles.adjustButtonRight,
        pressed && !disabled && styles.adjustButtonPressed,
        disabled && styles.adjustButtonDisabled,
      ]}
    >
      <Text style={[styles.adjustLabel, disabled && styles.adjustLabelDisabled]}>{label}</Text>
    </Pressable>
  );
}

function SettingToggle({ label, subtitle = null, value, onToggle, disabled = false }) {
  const checked = Boolean(value);
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleLabelCol}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {subtitle ? <Text style={styles.toggleSubtitle}>{subtitle}</Text> : null}
      </View>
      {disabled ? (
        <Text style={styles.toggleDisabled}>Locked</Text>
      ) : (
        <Pressable
          onPress={onToggle}
          accessibilityRole="switch"
          accessibilityLabel={label}
          accessibilityState={{ checked, disabled }}
          aria-checked={checked}
          style={({ pressed }) => [
            styles.switchPill,
            checked ? styles.switchPillOn : styles.switchPillOff,
            pressed && styles.switchPillPressed,
          ]}
        >
          <View style={[styles.switchDot, checked ? styles.switchDotOn : styles.switchDotOff]} />
          <Text style={[styles.switchText, checked ? styles.switchTextOn : styles.switchTextOff]}>
            {checked ? 'ON' : 'OFF'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    paddingHorizontal: SPACING.xs,
    paddingTop: 0,
  },
  stickyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 230, 205, 0.12)',
    backgroundColor: 'rgba(13, 11, 10, 0.88)',
    zIndex: 10,
  },
  stickyHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 3,
    color: COLORS.accentSecondary,
  },
  stickyHeaderSpacer: {
    width: 68,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.sm,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  container: {
    flexGrow: 1,
    gap: SPACING.xl,
  },
  titleBlock: {
    gap: 2,
  },
  eyebrow: {
    fontFamily: FONTS.monoBold,
    fontSize: FONT_SIZES.xs,
    letterSpacing: 4,
    color: COLORS.accentSecondary,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.display,
    color: COLORS.textPrimary,
    letterSpacing: 3,
    textTransform: 'uppercase',
  },
  section: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.panelOutline,
    backgroundColor: COLORS.surfaceAlt,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  sectionTitle: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.textPrimary,
    letterSpacing: 2,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  controlLabel: {
    flexBasis: 120,
    flexShrink: 1,
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
  },
  stepper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.panelOutline,
    overflow: 'hidden',
    backgroundColor: 'rgba(21, 24, 32, 0.82)',
  },
  stepperValueContainer: {
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(246, 236, 219, 0.1)',
    minWidth: 72,
  },
  stepperValue: {
    fontFamily: FONTS.primarySemiBold,
    fontSize: FONT_SIZES.sm,
    color: COLORS.accentSecondary,
    letterSpacing: 1.4,
  },
  adjustButton: {
    flex: 1,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 4,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 44,
    minHeight: 44,
  },
  adjustButtonLeft: {
    borderTopLeftRadius: RADIUS.md,
    borderBottomLeftRadius: RADIUS.md,
  },
  adjustButtonRight: {
    borderTopRightRadius: RADIUS.md,
    borderBottomRightRadius: RADIUS.md,
  },
  adjustButtonPressed: {
    backgroundColor: 'rgba(30, 33, 42, 0.9)',
  },
  adjustButtonDisabled: {
    backgroundColor: 'transparent',
    opacity: 0.45,
  },
  adjustLabel: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.lg,
    color: COLORS.textPrimary,
    textAlign: 'center',
    letterSpacing: 0,
  },
  adjustLabelDisabled: {
    color: COLORS.textMuted,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    minHeight: 44,
  },
  toggleLabelCol: {
    flex: 1,
    gap: 2,
  },
  toggleLabel: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
  },
  toggleSubtitle: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.xs,
    lineHeight: LINE_HEIGHTS.tight,
    color: COLORS.textMuted,
  },
  toggleDisabled: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  switchPill: {
    minWidth: 78,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  switchPillOn: {
    backgroundColor: 'rgba(241, 197, 114, 0.2)',
    borderColor: COLORS.amberLight,
  },
  switchPillOff: {
    backgroundColor: 'rgba(16, 13, 10, 0.72)',
    borderColor: 'rgba(246, 236, 219, 0.2)',
  },
  switchPillPressed: {
    opacity: 0.85,
  },
  switchDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  switchDotOn: {
    backgroundColor: COLORS.amberLight,
  },
  switchDotOff: {
    backgroundColor: COLORS.textMuted,
  },
  switchText: {
    fontFamily: FONTS.monoBold,
    fontSize: 11.5,
    letterSpacing: 1.4,
  },
  switchTextOn: {
    color: COLORS.amberLight,
  },
  switchTextOff: {
    color: COLORS.textMuted,
  },
  feedbackText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.xs,
    lineHeight: LINE_HEIGHTS.tight,
    marginTop: 2,
  },
  feedbackOk: {
    color: COLORS.successGreen,
  },
  feedbackWarn: {
    color: COLORS.amberLight,
  },
  metaText: {
    fontFamily: FONTS.primary,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    lineHeight: LINE_HEIGHTS.relaxed,
  },
  // LLM Configuration Styles
  llmStatus: {
    backgroundColor: 'rgba(46, 125, 50, 0.2)',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: 'rgba(46, 125, 50, 0.5)',
    alignItems: 'center',
  },
  llmStatusError: {
    backgroundColor: 'rgba(181, 28, 28, 0.2)',
    borderColor: 'rgba(181, 28, 28, 0.5)',
  },
  llmStatusText: {
    fontFamily: FONTS.secondaryBold,
    fontSize: FONT_SIZES.md,
    color: '#4CAF50',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  llmStatusTextError: {
    color: '#ef5350',
  },
  proseSizeBlock: {
    marginBottom: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  proseSizeLabel: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.3,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  proseSizeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  proseSizeBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'rgba(245, 230, 205, 0.16)',
    backgroundColor: 'rgba(20, 17, 15, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  proseSizeBtnActive: {
    borderColor: COLORS.amberLight,
    backgroundColor: 'rgba(212, 168, 87, 0.2)',
  },
  proseSizeBtnText: {
    fontFamily: FONTS.monoBold,
    fontSize: 10.5,
    letterSpacing: 1.1,
    color: COLORS.textMuted,
  },
  proseSizeBtnTextActive: {
    color: COLORS.amberLight,
  },
});
