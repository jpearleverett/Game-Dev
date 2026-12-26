import React, { useState, useEffect, useRef } from 'react';
import { Text, Pressable } from 'react-native';
import * as haptics from '../utils/haptics';
import { COLORS } from '../constants/colors';

// Memoized to prevent expensive re-renders in FlatList
// Dramatic pacing: linger after the beats that carry dread, so the prose breathes
// like noir narration instead of spooling at a flat rate. Multipliers of `speed`.
function punctuationPause(ch, speed) {
  switch (ch) {
    case '.':
    case '!':
    case '?':
      return speed * 14; // a full-stop beat
    case '…': // …
      return speed * 18; // trailing dread
    case '—': // —
    case '–': // –
      return speed * 10; // a cut
    case ',':
    case ';':
    case ':':
      return speed * 5; // a soft breath
    case '\n':
      return speed * 12;
    default:
      return 0;
  }
}

function buildSchedule(text, speed) {
  const s = Math.max(1, speed);
  const sched = new Array(text.length);
  let t = 0;
  for (let i = 0; i < text.length; i += 1) {
    t += s + punctuationPause(text[i], s);
    sched[i] = t; // ms at which char i becomes visible
  }
  return sched;
}

function TypewriterText({
  text = '',
  style,
  speed = 25,
  delay = 0,
  onComplete,
  isActive = true,
  isFinished = false,
  inline = false,
  reducedMotion = false,
  dropCap = false,
  dropCapStyle,
}) {
  const safeText = typeof text === 'string' ? text : '';
  const [displayedText, setDisplayedText] = useState(
    isFinished || (reducedMotion && isActive) ? safeText : '',
  );
  const [cursorVisible, setCursorVisible] = useState(true);

  const requestRef = useRef(null);
  const timeoutRef = useRef(null);
  const startTimeRef = useRef(null);
  const lastRenderedIndexRef = useRef(0);
  const completedRef = useRef(false);

  // Refs to hold latest values of props to avoid effect re-runs
  const textRef = useRef(safeText);
  const onCompleteRef = useRef(onComplete);
  const speedRef = useRef(speed);

  const hapticThrottleRef = useRef(0);
  const cursorTimerRef = useRef(null);
  const scheduleRef = useRef([]);

  // Update refs when props change
  useEffect(() => {
    textRef.current = safeText;
    onCompleteRef.current = onComplete;
    speedRef.current = speed;
  }, [safeText, onComplete, speed]);

  // Main Typing Logic
  useEffect(() => {
    const clearScheduled = () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
        requestRef.current = null;
      }
    };

    // 1. If finished — or reduced motion is on — show full text immediately.
    //    (Reduced motion still fires onComplete once so the page is marked read.)
    if (isFinished || (reducedMotion && isActive)) {
      clearScheduled();
      setDisplayedText(safeText);
      lastRenderedIndexRef.current = safeText.length;
      if (reducedMotion && !isFinished && !completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current?.();
      }
      return undefined;
    }

    // 2. If not active, clear and reset
    if (!isActive) {
      clearScheduled();
      completedRef.current = false;
      setDisplayedText('');
      startTimeRef.current = null;
      lastRenderedIndexRef.current = 0;
      return undefined;
    }

    // 3. Start typing sequence
    clearScheduled();
    completedRef.current = false;
    setDisplayedText('');
    lastRenderedIndexRef.current = 0;
    startTimeRef.current = null;
    scheduleRef.current = buildSchedule(safeText, speedRef.current);

    const animate = () => {
      if (completedRef.current) return;
      const now = Date.now();
      if (!startTimeRef.current) startTimeRef.current = now;

      const elapsed = now - startTimeRef.current;
      const fullText = textRef.current;
      const sched = scheduleRef.current;

      // Advance through the punctuation-aware schedule (linger on dramatic beats).
      let targetIndex = lastRenderedIndexRef.current;
      while (targetIndex < fullText.length && sched[targetIndex] <= elapsed) {
        targetIndex += 1;
      }

      // Check for completion
      if (targetIndex >= fullText.length) {
        completedRef.current = true;
        requestRef.current = null;
        setDisplayedText(fullText);
        lastRenderedIndexRef.current = fullText.length;
        onCompleteRef.current?.();
        return; // Stop animation
      }

      // Only update if we advanced by at least one character
      if (targetIndex > lastRenderedIndexRef.current) {
        setDisplayedText(fullText.slice(0, targetIndex));

        // Haptic Feedback (Throttled & Batch Aware via src/utils/haptics.js).
        const nowTime = Date.now();
        if (!reducedMotion && nowTime - hapticThrottleRef.current > 180) {
          let shouldHaptic = false;
          for (let i = lastRenderedIndexRef.current; i < targetIndex; i++) {
            const char = fullText[i];
            if (char === ' ' || i % 3 === 0) {
              shouldHaptic = true;
              break;
            }
          }

          if (shouldHaptic) {
            (haptics.triggerLight || haptics.impactHaptic)?.();
            hapticThrottleRef.current = nowTime;
          }
        }

        lastRenderedIndexRef.current = targetIndex;
      }

      requestRef.current = requestAnimationFrame(animate);
    };

    // Initial delay before starting the loop
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      if (!completedRef.current) {
        requestRef.current = requestAnimationFrame(animate);
      }
    }, delay);

    return () => {
      clearScheduled();
    };
  }, [safeText, delay, isActive, isFinished, reducedMotion]);

  // Track if typing is in progress
  const isTyping = displayedText.length < safeText.length;

  // Cursor blink effect
  useEffect(() => {
    if (!isActive || isFinished || !isTyping) {
      if (cursorTimerRef.current) {
        clearInterval(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
      setCursorVisible(true);
      return undefined;
    }

    cursorTimerRef.current = setInterval(() => {
      setCursorVisible((v) => !v);
    }, 500);

    return () => {
      if (cursorTimerRef.current) {
        clearInterval(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
    };
  }, [isActive, isFinished, isTyping]);

  const handlePress = () => {
    if (!isTyping) return;
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (requestRef.current) {
      cancelAnimationFrame(requestRef.current);
      requestRef.current = null;
    }
    const fullText = textRef.current;
    setDisplayedText(fullText);
    lastRenderedIndexRef.current = fullText.length;
    if (!completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current?.();
    }
  };

  const showCursor = isTyping && cursorVisible && isActive && !isFinished;

  const renderTextBody = () => {
    if (dropCap && displayedText.length > 0) {
      const ci = displayedText.search(/\S/);
      if (ci !== -1) {
        const pre = displayedText.slice(0, ci);
        const cap = displayedText[ci];
        const rest = displayedText.slice(ci + 1);
        return (
          <>
            {pre ? <Text>{pre}</Text> : null}
            <Text style={dropCapStyle}>{cap}</Text>
            {rest}
          </>
        );
      }
    }
    return displayedText;
  };

  if (inline) {
    return (
      <Text style={style}>
        {renderTextBody()}
        {showCursor && (
          <Text style={{ color: COLORS.accentSecondary }}>_</Text>
        )}
      </Text>
    );
  }

  return (
    <Pressable onPress={handlePress} disabled={!isTyping}>
      <Text style={style}>
        {renderTextBody()}
        {showCursor && (
          <Text style={{ color: COLORS.accentSecondary }}>_</Text>
        )}
      </Text>
    </Pressable>
  );
}

// Custom comparison to avoid re-renders when only callbacks change
export default React.memo(TypewriterText, (prevProps, nextProps) => {
  return (
    prevProps.text === nextProps.text &&
    prevProps.speed === nextProps.speed &&
    prevProps.delay === nextProps.delay &&
    prevProps.isActive === nextProps.isActive &&
    prevProps.isFinished === nextProps.isFinished &&
    prevProps.inline === nextProps.inline &&
    prevProps.reducedMotion === nextProps.reducedMotion &&
    prevProps.dropCap === nextProps.dropCap &&
    prevProps.dropCapStyle === nextProps.dropCapStyle &&
    prevProps.style === nextProps.style
  );
});
