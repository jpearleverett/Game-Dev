import { useCallback, useMemo } from 'react';
import { normalizeStoryCampaignShape, computeStoryUnlockAt, formatCaseNumber, hasFullUnlock } from '../utils/gameLogic';
import { resolveStoryPathKey, getStoryEntry, computeBranchPathKey } from '../data/storyContent';
import { advanceWithDecision, caseOrder, CHAPTER_UNLOCK_DELAY_MS, FIRST_GATED_CHAPTER } from '../utils/storyAdvance';
import { log } from '../utils/llmTrace';

export function useStoryEngine(progress, updateProgress) {

  // Memoized: normalizeStoryCampaignShape returned a fresh object on every
  // render, so this reference changed every render, which invalidated
  // StoryContext's value memo, which invalidated GameContext's, so every screen
  // subscribed to the game context re-rendered on every render of any of them.
  const storyCampaign = useMemo(
    () => normalizeStoryCampaignShape(progress.storyCampaign),
    [progress.storyCampaign],
  );

  // NOTE: `enterStoryCampaign` used to live here as a half-written stub whose own
  // comments said it could not do the job ("this is tricky without the createBlank
  // function"). It wiped the campaign to defaults with a non-functional write and
  // returned true regardless, so a caller that reached it would have lost a
  // completed run's New Game+ carry-over. GameContext.enterStoryCampaign is the
  // single owner; nothing consumed this one.

  const selectDecision = useCallback((optionKey) => {
    const decisionTime = new Date().toISOString();
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      if (!current.awaitingDecision) return null;
      const selectedOption = (current.pendingDecisionOptions || {})[optionKey] || {};
      const updatedStory = advanceWithDecision(current, {
        decisionCase: current.pendingDecisionCase,
        optionKey,
        optionTitle: selectedOption.title || null,
        optionFocus: selectedOption.focus || null,
        timestamp: decisionTime,
        dailyPacingEnabled: !!prev.settings?.dailyPacingEnabled,
        fullUnlock: hasFullUnlock({ ...prev, storyCampaign: current }),
      });
      return { storyCampaign: updatedStory, nextUnlockAt: updatedStory.nextStoryUnlockAt };
    });
  }, [updateProgress]);

  const selectDecisionBeforePuzzle = useCallback((optionKey, optionDetails = {}, explicitCaseNumber = null) => {
    if (!optionKey) return;

    const timestamp = new Date().toISOString();
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const caseNumber = explicitCaseNumber || current.activeCaseNumber;
      if (!caseNumber) return null;
      const subchapterLetter = caseNumber.slice(-1);
      if (subchapterLetter !== 'C') {
        console.warn('[useStoryEngine] selectDecisionBeforePuzzle called on non-C subchapter:', caseNumber);
        return null;
      }
      log.debug('useStoryEngine', `Pre-puzzle decision stored for ${caseNumber}: Option ${optionKey}`);
      return {
        storyCampaign: {
          ...current,
          preDecision: {
            caseNumber,
            optionKey,
            optionTitle: optionDetails.title || null,
            optionFocus: optionDetails.focus || null,
            timestamp,
          },
        },
      };
    });
  }, [updateProgress]);

  const applyPreDecision = useCallback(() => {
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const preDecision = current.preDecision;
      if (!preDecision) return null;
      if (caseOrder(preDecision.caseNumber) < caseOrder(current.activeCaseNumber)) {
        console.warn('[useStoryEngine] Pre-decision is behind the campaign:', preDecision.caseNumber, 'vs', current.activeCaseNumber);
        return null;
      }
      const updatedStory = advanceWithDecision(current, {
        decisionCase: preDecision.caseNumber,
        optionKey: preDecision.optionKey,
        optionTitle: preDecision.optionTitle || null,
        optionFocus: preDecision.optionFocus || null,
        timestamp: preDecision.timestamp,
        dailyPacingEnabled: !!prev.settings?.dailyPacingEnabled,
        fullUnlock: hasFullUnlock({ ...prev, storyCampaign: current }),
      });
      log.debug('useStoryEngine', `Applied pre-decision for ${preDecision.caseNumber}: advancing to Chapter ${updatedStory.chapter}`);
      return { storyCampaign: updatedStory, nextUnlockAt: updatedStory.nextStoryUnlockAt };
    });

    return true;
  }, [updateProgress]);

  const saveBranchingChoice = useCallback((caseNumber, firstChoice, secondChoice, options = {}) => {
    if (!caseNumber || !firstChoice || !secondChoice) {
      console.warn('[useStoryEngine] saveBranchingChoice called with missing params:', { caseNumber, firstChoice, secondChoice });
      return false;
    }
    const isComplete = options?.isComplete !== false;

    const fc = String(firstChoice).trim().toUpperCase();
    let sc = String(secondChoice).trim().toUpperCase();

    const firstOk = /^1[ABC]$/.test(fc);
    const secondFullOk = /^1[ABC]-2[ABC]$/.test(sc);
    const secondShortOk = /^2[ABC]$/.test(sc);

    if (firstOk && secondShortOk) {
      sc = `${fc}-${sc}`;
    }

    const dupMatch = sc.match(/^(1[ABC])-(1[ABC]-2[ABC])$/);
    if (dupMatch) {
      sc = dupMatch[2];
    }

    if (!firstOk || !/^1[ABC]-2[ABC]$/.test(sc)) {
      console.warn('[useStoryEngine] Rejecting malformed branching choice keys:', {
        caseNumber,
        firstChoice,
        secondChoice,
        normalizedFirst: fc,
        normalizedSecond: sc,
      });
      return false;
    }

    const nowIso = new Date().toISOString();
    updateProgress((prev) => {
      const current = normalizeStoryCampaignShape(prev.storyCampaign);
      const existingChoices = current.branchingChoices || [];
      const existingIndex = existingChoices.findIndex((bc) => bc.caseNumber === caseNumber);

      if (existingIndex >= 0) {
        const existing = existingChoices[existingIndex];
        const sameChoice = existing.firstChoice === fc && existing.secondChoice === sc;
        if (!sameChoice) {
          console.warn('[useStoryEngine] Branching choice mismatch - keeping existing choice:', {
            caseNumber,
            existingFirst: existing.firstChoice,
            existingSecond: existing.secondChoice,
            incomingFirst: fc,
            incomingSecond: sc,
          });
          return null;
        }
        if (existing.isComplete === false && isComplete) {
          const updatedChoices = [...existingChoices];
          updatedChoices[existingIndex] = { ...existing, isComplete: true, completedAt: nowIso };
          return { storyCampaign: { ...current, branchingChoices: updatedChoices } };
        }
        return null;
      }

      const newChoice = { caseNumber, firstChoice: fc, secondChoice: sc, completedAt: nowIso, isComplete };
      log.debug('useStoryEngine', `Saving branching choice for ${caseNumber}: ${fc} -> ${sc}`);
      return { storyCampaign: { ...current, branchingChoices: [...existingChoices, newChoice] } };
    });

    return true;
  }, [updateProgress]);

  const activateStoryCase = useCallback(({ skipLock = false } = {}) => {
      const caseNumber = storyCampaign.activeCaseNumber;
      if (!caseNumber) return { ok: false, reason: 'missing-case' };

      const pacingActive = !!progress?.settings?.dailyPacingEnabled
        && !hasFullUnlock({ ...progress, storyCampaign });

      if (!skipLock) {
          if (storyCampaign.awaitingDecision) {
              return { ok: false, reason: 'decision-required' };
          }
          if (pacingActive && storyCampaign.nextStoryUnlockAt) {
              const now = new Date();
              const unlockTime = new Date(storyCampaign.nextStoryUnlockAt);
              if (now < unlockTime) {
                  return { ok: false, reason: 'locked', unlockAt: storyCampaign.nextStoryUnlockAt };
              }
          }
      }

      return { ok: true, caseNumber };
  }, [storyCampaign, progress?.settings?.dailyPacingEnabled, progress?.premiumUnlocked, progress?.fullUnlock]);

  return {
      storyCampaign,
      selectDecision,
      selectDecisionBeforePuzzle,
      applyPreDecision,
      activateStoryCase,
      saveBranchingChoice,
  };
}
