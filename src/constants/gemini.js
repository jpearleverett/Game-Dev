/**
 * Single source of truth for the Gemini models this app talks to.
 *
 * Keeping ids, thinking levels, and caching capabilities in one place stops
 * drift between the client, the Vercel proxy, and the contract tests.
 *
 * Text / narrative / art-direction model: Gemini 4 Helium (`gemini-helium`, GA Dec 2026).
 *  - 1,048,576 unified token window (input + thinking + output), 65,536 single-request max output.
 *  - thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' (default) | 'xhigh'.
 *  - Explicit context caching (`cachedContents`) is NOT supported; automatic durable
 *    implicit prefix caching applies a 95% read discount on shared prefixes >= 4,096 tokens.
 *  - Sampling parameters (temperature / topP / topK / candidateCount) and legacy
 *    thinkingBudget are deprecated/unsupported and must not be sent.
 *
 * Image generation model: Gemini Nano Banana 3 (`gemini-nano-banana-3`, GA Dec 2026).
 *  - Paid tier generateContent with responseModalities: ['IMAGE'], imageConfig,
 *    and multi-reference image inputs for character & visual-style consistency.
 */

export const GEMINI_MODEL = 'gemini-helium';
export const GEMINI_IMAGE_MODEL = 'gemini-nano-banana-3';

/** REST API version (generateContent for both Gemini Helium and Nano Banana 3). */
export const GEMINI_API_VERSION = 'v1beta';
export const GEMINI_API_BASE = `https://generativelanguage.googleapis.com/${GEMINI_API_VERSION}`;

/** Single-request output-token ceiling for Gemini Helium. */
export const GEMINI_MAX_OUTPUT_TOKENS = 65536;

/** Thinking levels accepted by Gemini Helium, ordered fastest -> deepest. */
export const THINKING_LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh'];

/** Thinking levels accepted by Nano Banana 3 image generation. */
export const IMAGE_THINKING_LEVELS = ['minimal', 'medium', 'high'];

/** The level Gemini Helium applies when thinkingConfig is omitted. */
export const DEFAULT_THINKING_LEVEL = 'high';

/**
 * Tiered thinking levels tuned per gameplay task for best latency vs. literary depth.
 * Always passed explicitly because Gemini Helium defaults to 'high' if omitted.
 */
export const TASK_THINKING_LEVELS = {
  narrative: 'medium',
  pathDecisions: 'medium',
  layer2: 'low',
  repair: 'low',
  personality: 'minimal',
  validation: 'low',
  imageGen: 'minimal',
};

/**
 * True for any Gemini 3.x model id ('gemini-3-flash', 'gemini-3.8-flash', ...).
 * Kept for backwards compatibility with older callers/tests.
 */
export function isGemini3Model(model) {
  return typeof model === 'string' && /gemini-3(?:[.\-_]|$)/.test(model);
}

/**
 * True for any Gemini 4 family model id ('gemini-helium', 'gemini-4-neon',
 * 'gemini-4-carbon', 'gemini-4-hydrogen', 'models/gemini-helium', ...).
 */
export function isGemini4Model(model) {
  return typeof model === 'string' && /(?:^|\/)gemini-(?:4(?:[.\-_]|$)|helium(?:[.\-_]|$))/i.test(model);
}

/**
 * True for any modern Gemini thinking model (Gemini 3.x, Gemini 4 / Helium,
 * and Nano Banana 3) that uses `thinkingConfig.thinkingLevel` and rejects/ignores
 * legacy sampling parameters (`temperature`/`topP`/`topK`/`thinkingBudget`).
 */
export function isThinkingModel(model) {
  if (typeof model !== 'string') return false;
  return (
    isGemini4Model(model)
    || isGemini3Model(model)
    || /(?:^|\/)gemini-nano-banana-3(?:[.\-_]|$)/i.test(model)
  );
}

/**
 * Explicit context caching (`cachedContents` / `cached_content`) is NOT supported
 * by Gemini 4 / Helium (which uses automatic 95%-discounted implicit prefix caching)
 * or image models. Returns false for those models so callers never waste 400 RPCs.
 */
export function supportsExplicitCaching(model) {
  if (typeof model !== 'string' || !model.trim()) return false;
  if (isGemini4Model(model)) return false;
  if (/nano-banana|image/i.test(model)) return false;
  return true;
}

/**
 * Coerce a requested thinking level into one Gemini Helium accepts.
 * Returns null when no level was requested (caller omits thinkingConfig).
 */
export function normalizeThinkingLevel(level) {
  if (!level) return null;
  const normalized = String(level).toLowerCase().trim();
  if (THINKING_LEVELS.includes(normalized)) return normalized;
  if (normalized === 'none' || normalized === 'off') {
    return 'minimal';
  }
  return DEFAULT_THINKING_LEVEL;
}

/**
 * Coerce a requested thinking level into one Nano Banana 3 accepts
 * ('minimal' | 'medium' | 'high'). Defaults to 'minimal' for snappy panel latency.
 */
export function normalizeImageThinkingLevel(level) {
  if (!level) return TASK_THINKING_LEVELS.imageGen;
  const normalized = String(level).toLowerCase().trim();
  if (IMAGE_THINKING_LEVELS.includes(normalized)) return normalized;
  if (normalized === 'low' || normalized === 'none' || normalized === 'off') return 'minimal';
  if (normalized === 'xhigh') return 'high';
  return TASK_THINKING_LEVELS.imageGen;
}

/**
 * Clamp a requested output budget to the model's ceiling.
 * Returns null for "unset", which callers translate into omitting the field.
 */
export function clampMaxOutputTokens(maxTokens) {
  if (maxTokens == null) return null;
  const n = Number(maxTokens);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(Math.floor(n), GEMINI_MAX_OUTPUT_TOKENS);
}
