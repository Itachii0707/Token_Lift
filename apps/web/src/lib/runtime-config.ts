export type LlmMode = 'gemini' | 'openai' | 'pollinations' | 'deterministic';

/**
 * Resolves the LLM backend the extractor will actually attempt.
 * Third-party free endpoints (Pollinations) are strictly opt-in via FREE_LLM_ENABLED=true.
 */
export function resolveLlmMode(env: NodeJS.ProcessEnv = process.env): LlmMode {
  if (env.GEMINI_API_KEY?.trim()) return 'gemini';
  if (env.OPENAI_API_KEY?.trim()) return 'openai';
  if (env.FREE_LLM_ENABLED === 'true') return 'pollinations';
  return 'deterministic';
}

export interface IntBounds {
  min: number;
  max: number;
}

/**
 * Parses a positive integer environment variable, clamping out-of-range or malformed values
 * back to a safe fallback instead of leaking NaN into timeouts and pool sizes.
 */
export function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  bounds: IntBounds
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  const rounded = Math.floor(parsed);
  return Math.min(bounds.max, Math.max(bounds.min, rounded));
}

export function parseBooleanFlag(raw: string | undefined): boolean {
  return raw === 'true' || raw === '1';
}
