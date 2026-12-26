/**
 * LLMDebugOverlay
 *
 * A real-time debug overlay that shows LLM generation status when verbose mode is enabled.
 * Displays at the top of the screen with scrolling log entries.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, Animated } from 'react-native';
import { subscribeToLogs, clearLogBuffer, setVerboseMode } from '../utils/llmTrace';
import { COLORS } from '../constants/colors';
import { FONTS, FONT_SIZES } from '../constants/typography';

const MAX_VISIBLE_LOGS = 50;
const MAX_ACTIVE_GENERATIONS = 30;

export default function LLMDebugOverlay({ visible, onClose }) {
  const [logs, setLogs] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const [activeGenerations, setActiveGenerations] = useState(new Map());
  const scrollViewRef = useRef(null);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const timersRef = useRef(new Set());

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current.clear();
  }, []);

  useEffect(() => () => {
    clearAllTimers();
  }, [clearAllTimers]);

  // Track active generations for status display
  const updateActiveGenerations = useCallback((entry) => {
    if (entry.type === 'clear') {
      clearAllTimers();
      setActiveGenerations(new Map());
      return;
    }

    const eventName = String(entry.event || '');
    const key = entry.data?.generationKey || entry.data?.caseNumber || entry.traceId;
    let scheduleErrorRemovalKey = null;

    setActiveGenerations((prev) => {
      const next = new Map(prev);

      if (eventName.includes('generation.start') || eventName.includes('prefetch.branch.start')) {
        next.set(key, {
          status: 'generating',
          startTime: Date.now(),
          caseNumber: entry.data?.caseNumber || entry.data?.nextCaseNumber,
          event: eventName,
        });
      } else if (eventName.includes('generation.complete') || eventName.includes('prefetch.branch.complete')) {
        next.delete(key);
      } else if (eventName.includes('generation.error') || eventName.includes('timeout')) {
        next.set(key, {
          status: 'error',
          error: entry.data?.error || 'Failed',
          caseNumber: entry.data?.caseNumber,
        });
        scheduleErrorRemovalKey = key;
      } else if (eventName.includes('llm.request') || eventName.includes('llm.proxy') || eventName.includes('llm.response')) {
        const llmKey = `llm_${entry.traceId}`;
        if (eventName.includes('start') || eventName.endsWith('.send')) {
          next.set(llmKey, {
            status: 'llm_request',
            startTime: Date.now(),
            model: entry.data?.model,
          });
        } else if (
          eventName.includes('complete') ||
          eventName.includes('success') ||
          eventName.includes('response.ok') ||
          eventName.includes('response.error') ||
          eventName.includes('error') ||
          eventName.includes('fail')
        ) {
          next.delete(llmKey);
        }
      }

      // Enforce hard upper bound so activeGenerations never leaks memory during long verbose sessions
      while (next.size > MAX_ACTIVE_GENERATIONS) {
        const oldestKey = next.keys().next().value;
        next.delete(oldestKey);
      }

      return next;
    });

    if (scheduleErrorRemovalKey !== null) {
      const timerId = setTimeout(() => {
        timersRef.current.delete(timerId);
        setActiveGenerations((current) => {
          if (!current.has(scheduleErrorRemovalKey)) return current;
          const updated = new Map(current);
          updated.delete(scheduleErrorRemovalKey);
          return updated;
        });
      }, 5000);
      timersRef.current.add(timerId);
    }
  }, [clearAllTimers]);

  // Subscribe to log events
  useEffect(() => {
    if (!visible) return undefined;

    setVerboseMode(true);

    const unsubscribe = subscribeToLogs((entry) => {
      if (entry.type === 'clear') {
        setLogs([]);
        updateActiveGenerations(entry);
        return;
      }

      setLogs((prev) => {
        const next = [...prev, entry];
        while (next.length > MAX_VISIBLE_LOGS) {
          next.shift();
        }
        return next;
      });

      updateActiveGenerations(entry);
    });

    return () => {
      unsubscribe();
      clearAllTimers();
      setVerboseMode(false);
    };
  }, [visible, updateActiveGenerations, clearAllTimers]);

  // Auto-scroll to bottom on new logs
  useEffect(() => {
    if (expanded && scrollViewRef.current) {
      scrollViewRef.current.scrollToEnd({ animated: true });
    }
  }, [logs, expanded]);

  // Animate expansion
  useEffect(() => {
    const anim = Animated.timing(slideAnim, {
      toValue: expanded ? 1 : 0,
      duration: 200,
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [expanded, slideAnim]);

  if (!visible) return null;

  const expandedHeight = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [60, 300],
  });

  // Get current status summary
  const getStatusSummary = () => {
    const active = Array.from(activeGenerations.values());
    const generating = active.filter((g) => g.status === 'generating' || g.status === 'llm_request');
    const errors = active.filter((g) => g.status === 'error');

    if (errors.length > 0) {
      return { text: `ERROR: ${errors[0].error}`, color: COLORS.bloodRed };
    }
    if (generating.length > 0) {
      const gen = generating[0];
      const elapsed = Math.round((Date.now() - gen.startTime) / 1000);
      if (gen.status === 'llm_request') {
        return { text: `LLM request... ${elapsed}s`, color: COLORS.accentSecondary };
      }
      return { text: `Generating ${gen.caseNumber || ''}... ${elapsed}s`, color: COLORS.accentPrimary };
    }
    if (logs.length === 0) {
      return { text: 'Waiting for LLM activity...', color: COLORS.textSecondary };
    }
    return { text: 'Idle', color: COLORS.successGreen };
  };

  const status = getStatusSummary();
  const lastLog = logs[logs.length - 1];

  return (
    <Animated.View style={[styles.container, { height: expandedHeight }]}>
      {/* Header bar - always visible */}
      <Pressable style={styles.header} onPress={() => setExpanded(!expanded)}>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: status.color }]} />
          <Text style={styles.statusText} numberOfLines={1}>
            {status.text}
          </Text>
          <Text style={styles.logCount}>{logs.length} logs</Text>
          <Text style={styles.expandIcon}>{expanded ? '▼' : '▲'}</Text>
        </View>
        {!expanded && lastLog && (
          <Text style={styles.lastLogPreview} numberOfLines={1}>
            {lastLog.summary}
          </Text>
        )}
      </Pressable>

      {/* Expanded log view */}
      {expanded && (
        <View style={styles.logContainer}>
          <View style={styles.toolbar}>
            <Pressable style={styles.toolButton} onPress={() => { clearLogBuffer(); setLogs([]); }}>
              <Text style={styles.toolButtonText}>Clear</Text>
            </Pressable>
            <Pressable style={styles.toolButton} onPress={onClose}>
              <Text style={styles.toolButtonText}>Close</Text>
            </Pressable>
          </View>
          <ScrollView
            ref={scrollViewRef}
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
          >
            {logs.length === 0 ? (
              <Text style={styles.emptyText}>No LLM activity yet. Play the game to see generation logs.</Text>
            ) : (
              logs.map((entry) => (
                <LogEntry key={entry.id} entry={entry} />
              ))
            )}
          </ScrollView>
        </View>
      )}
    </Animated.View>
  );
}

function LogEntry({ entry }) {
  const levelColor = {
    error: COLORS.bloodRed,
    warn: COLORS.amberLight,
    info: COLORS.textPrimary,
    debug: COLORS.textSecondary,
  }[entry.level] || COLORS.textSecondary;

  const time = new Date(entry.timestamp).toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <View style={styles.logEntry}>
      <Text style={styles.logTime}>{time}</Text>
      <Text style={[styles.logSummary, { color: levelColor }]} numberOfLines={2}>
        {entry.summary}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(10, 12, 18, 0.95)',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.accentPrimary,
    zIndex: 9999,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 60,
    justifyContent: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    flex: 1,
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textPrimary,
  },
  logCount: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  expandIcon: {
    fontFamily: FONTS.mono,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    marginLeft: 4,
  },
  lastLogPreview: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  logContainer: {
    flex: 1,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
    paddingBottom: 4,
    gap: 12,
  },
  toolButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  toolButtonText: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.accentPrimary,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  emptyText: {
    fontFamily: FONTS.monoItalic,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 20,
  },
  logEntry: {
    flexDirection: 'row',
    paddingVertical: 3,
    gap: 8,
  },
  logTime: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    color: COLORS.textSecondary,
    width: 60,
  },
  logSummary: {
    flex: 1,
    fontFamily: FONTS.mono,
    fontSize: 11,
  },
});
