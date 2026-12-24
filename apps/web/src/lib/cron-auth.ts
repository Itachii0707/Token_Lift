import { timingSafeEqual } from 'node:crypto';

export interface CronAuthResult {
  ok: boolean;
  status?: 401 | 503;
  error?: string;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Cron endpoints are protected by CRON_SECRET. When the secret is not configured the
 * endpoint is disabled (fail closed) rather than left publicly triggerable.
 * Accepts `Authorization: Bearer <secret>` (Vercel Cron) or `x-cron-secret`.
 */
export function verifyCronRequest(req: Request, expectedSecret = process.env.CRON_SECRET): CronAuthResult {
  const secret = expectedSecret?.trim();
  if (!secret) {
    return { ok: false, status: 503, error: 'CRON_SECRET is not configured.' };
  }
  const auth = req.headers.get('authorization') ?? '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const headerSecret = req.headers.get('x-cron-secret')?.trim() ?? '';
  const provided = bearer || headerSecret;
  if (!provided || !safeEqual(provided, secret)) {
    return { ok: false, status: 401, error: 'Unauthorized cron request.' };
  }
  return { ok: true };
}
