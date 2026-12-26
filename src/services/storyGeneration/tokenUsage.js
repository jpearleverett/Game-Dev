import { log } from '../../utils/llmTrace';

// ==========================================================================
// TOKEN USAGE TRACKING - Monitor costs and efficiency
// ==========================================================================

// Gemini 4 Helium pricing: $1.50/1M uncached input, $0.075/1M cached input (95% discount), $7.50/1M output
const HELIUM_INPUT_RATE = 1.50 / 1_000_000;
const HELIUM_CACHED_RATE = 0.075 / 1_000_000;
const HELIUM_OUTPUT_RATE = 7.50 / 1_000_000;

function computeHeliumCost(promptTokens, cachedTokens, completionTokens) {
  const safePrompt = Math.max(0, Number(promptTokens) || 0);
  const safeCached = Math.min(safePrompt, Math.max(0, Number(cachedTokens) || 0));
  const uncachedPrompt = safePrompt - safeCached;
  const safeCompletion = Math.max(0, Number(completionTokens) || 0);
  return (
    (uncachedPrompt * HELIUM_INPUT_RATE)
    + (safeCached * HELIUM_CACHED_RATE)
    + (safeCompletion * HELIUM_OUTPUT_RATE)
  );
}

/**
 * Log and track token usage from an LLM response
 * Provides prominent console logging and cumulative tracking for cost visibility
 * @param {Object} usage - Token usage object from LLM response
 * @param {string} context - Context string for the log (e.g., "Chapter 2.A")
 */
function _trackTokenUsage(usage, context) {
  if (!usage) return;

  const promptTokens = usage.promptTokens || 0;
  const cachedTokens = usage.cachedTokens || 0;
  const completionTokens = usage.completionTokens || 0;
  const totalTokens = usage.totalTokens || (promptTokens + completionTokens);

  // Update cumulative totals
  this.tokenUsage.totalPromptTokens += promptTokens;
  this.tokenUsage.totalCachedTokens += cachedTokens;
  this.tokenUsage.totalCompletionTokens += completionTokens;
  this.tokenUsage.totalTokens += totalTokens;
  this.tokenUsage.callCount += 1;

  // Calculate cache efficiency (percentage of prompt tokens that were cached)
  const cacheEfficiency = promptTokens > 0 ? Math.round((cachedTokens / promptTokens) * 100) : 0;

  // Estimate cost using Gemini 4 Helium pricing ($1.50/1M input, $7.50/1M output, 95% cache read discount)
  const callCost = computeHeliumCost(promptTokens, cachedTokens, completionTokens);

  // Token usage logging - only in verbose mode
  log.debug('StoryGen', `📊 ${context}: ${promptTokens.toLocaleString()} in (${cacheEfficiency}% cached), ${completionTokens.toLocaleString()} out, $${callCost.toFixed(4)}`);
}

/**
 * Get current token usage statistics
 * @returns {Object} Token usage stats with cost estimates
 */
function getTokenUsageStats() {
  const estimatedCost = computeHeliumCost(
    this.tokenUsage.totalPromptTokens,
    this.tokenUsage.totalCachedTokens,
    this.tokenUsage.totalCompletionTokens,
  );
  const sessionMinutes = Math.round((Date.now() - this.tokenUsage.sessionStart) / 60000);

  return {
    ...this.tokenUsage,
    estimatedCost,
    cacheEfficiency: this.tokenUsage.totalPromptTokens > 0
      ? Math.round((this.tokenUsage.totalCachedTokens / this.tokenUsage.totalPromptTokens) * 100)
      : 0,
    sessionDurationMinutes: sessionMinutes,
  };
}

export const tokenUsageMethods = {
  _trackTokenUsage,
  getTokenUsageStats,
};
