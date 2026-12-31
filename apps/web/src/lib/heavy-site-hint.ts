import { normalizeExtractionUrl } from '@tokenlift/extractor/url';

export interface TimeoutFailureLike {
  url: string;
  error?: string | null;
  created_at?: string | null;
}

const DEFAULT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Suggests Safe Mode when the same site has already timed out twice recently
 * for this user — rich extraction on heavy/animation-rich pages regularly
 * exceeds serverless budgets, and Safe Mode is the reliable $0-tier path.
 */
export function shouldSuggestSafeMode(
  failures: TimeoutFailureLike[],
  normalizedUrl: string,
  now: number = Date.now(),
  windowMs: number = DEFAULT_WINDOW_MS
): boolean {
  const cutoff = now - windowMs;
  let count = 0;
  for (const rec of failures) {
    if (!/timed out/i.test(rec.error ?? '')) continue;
    const createdMs = Date.parse(rec.created_at || '');
    if (!Number.isFinite(createdMs) || createdMs < cutoff) continue;
    try {
      if (normalizeExtractionUrl(rec.url) === normalizedUrl) count += 1;
    } catch {
      // Ignore invalid cached URLs
    }
    if (count >= 2) return true;
  }
  return false;
}
