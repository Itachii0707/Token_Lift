export interface PageResult<T> {
  items: T[];
  total: number;
  limit: number;
  nextCursor: string | null;
}

export function encodeCursor(offset: number): string {
  return Buffer.from(String(Math.max(0, Math.floor(offset))), 'utf8').toString('base64url');
}

/** Returns null for malformed cursors so callers can answer 400 instead of silently resetting. */
export function decodeCursor(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return 0;
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    if (!/^\d+$/.test(decoded)) return null;
    const n = Number(decoded);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

export function parseLimit(raw: string | null | undefined, fallback = 50, max = 100): number | null {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 1) return null;
  return Math.min(max, n);
}

export function paginate<T>(items: T[], limit: number, offset: number): PageResult<T> {
  const start = Math.max(0, Math.min(offset, items.length));
  const slice = items.slice(start, start + limit);
  const nextOffset = start + slice.length;
  return {
    items: slice,
    total: items.length,
    limit,
    nextCursor: nextOffset < items.length ? encodeCursor(nextOffset) : null,
  };
}
