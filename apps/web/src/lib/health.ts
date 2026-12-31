import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { isSqliteActive } from './sqlite-store';
import { isRateLimitRedisConfigured, isRedisConfigured, pingRateLimitRedis, pingRedis } from './queue';
import { resolveLlmMode, type LlmMode } from './runtime-config';

export type QueueMode = 'bullmq-redis' | 'redis-unreachable-fallback-direct' | 'in-process-direct';

export interface HealthSnapshot {
  status: 'ok' | 'degraded';
  service: 'tokenlift-web';
  authMode: 'supabase' | 'native-scrypt-hmac';
  storage: 'supabase+sqlite' | 'sqlite' | 'json-cache';
  queueMode: QueueMode;
  llmMode: LlmMode;
  playwrightReady: boolean;
  cachedExtractionsCount: number;
  uptimeSec: number;
  timestamp: string;
  checks: {
    storage: { ready: boolean; sqlite: boolean; supabase: boolean };
    queue: { configured: boolean; ready: boolean };
    rateLimit: { configured: boolean; ready: boolean };
    browser: { ready: boolean };
  };
  warnings: string[];
}

export function detectPlaywrightBrowsers(env: NodeJS.ProcessEnv = process.env): boolean {
  // Serverless deployments bundle Chromium via @sparticuz/chromium instead of
  // a Playwright browser cache — report readiness from its traced binary.
  if (env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME) {
    const candidates: string[] = [];
    try {
      const req = createRequire(import.meta.url);
      // package.json subpath may not be exported; the entry file resolves reliably.
      try {
        candidates.push(path.join(path.dirname(req.resolve('@sparticuz/chromium/package.json')), 'bin', 'chromium.br'));
      } catch {
        const entry = req.resolve('@sparticuz/chromium');
        candidates.push(path.join(path.dirname(entry), '..', 'bin', 'chromium.br'));
      }
    } catch {
      // Fall through to cwd-based candidates.
    }
    candidates.push(
      path.join(process.cwd(), 'node_modules', '@sparticuz', 'chromium', 'bin', 'chromium.br'),
      path.join(process.cwd(), '..', '..', 'node_modules', '@sparticuz', 'chromium', 'bin', 'chromium.br')
    );
    const found = candidates.some((candidate) => fs.existsSync(candidate));
    console.error('[health-debug] sparticuz candidates:', JSON.stringify({ cwd: process.cwd(), candidates, found }));
    return found;
  }
  try {
    const candidates: string[] = [];
    if (env.PLAYWRIGHT_BROWSERS_PATH) candidates.push(env.PLAYWRIGHT_BROWSERS_PATH);
    candidates.push(path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright'));
    candidates.push(path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'));
    candidates.push('/ms-playwright');
    return candidates.some((candidate) => candidate.length > 0 && fs.existsSync(candidate));
  } catch {
    return false;
  }
}

export function buildHealthSnapshot(input: {
  sqliteReady?: boolean;
  hasSupabase?: boolean;
  redisConfigured?: boolean;
  redisReady?: boolean;
  rateLimitConfigured?: boolean;
  rateLimitReady?: boolean;
  playwrightReady?: boolean;
  cachedExtractionsCount?: number;
  uptimeSec?: number;
  env?: NodeJS.ProcessEnv;
  now?: Date;
}): HealthSnapshot {
  const env = input.env ?? process.env;
  const sqliteReady = input.sqliteReady ?? isSqliteActive();
  const hasSupabase = Boolean(
    input.hasSupabase ??
      (env.NEXT_PUBLIC_SUPABASE_URL?.trim() && env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim())
  );
  const redisConfigured = input.redisConfigured ?? isRedisConfigured();
  const redisReady = Boolean(input.redisReady) && redisConfigured;
  const rateLimitConfigured = input.rateLimitConfigured ?? isRateLimitRedisConfigured();
  const rateLimitReady = Boolean(input.rateLimitReady) && rateLimitConfigured;
  const playwrightReady = input.playwrightReady ?? detectPlaywrightBrowsers(env);
  // SQLite under os.tmpdir() on Vercel is per-instance and lost on cold start: it must
  // not count as durable storage readiness. Hosted deploys need Supabase/Postgres.
  const ephemeralServerless = Boolean(env.VERCEL?.trim()) && !hasSupabase;
  const storageReady = (hasSupabase || sqliteReady) && !ephemeralServerless;
  const queueMode: QueueMode = !redisConfigured
    ? 'in-process-direct'
    : redisReady
      ? 'bullmq-redis'
      : 'redis-unreachable-fallback-direct';

  const warnings: string[] = [];
  if (ephemeralServerless) {
    warnings.push('Serverless ephemeral storage detected (no Supabase configured); local SQLite data will be lost. Configure Supabase for hosted deployments.');
  } else if (!storageReady) warnings.push('No durable storage backend is ready; using in-process JSON cache.');
  if (redisConfigured && !redisReady) {
    warnings.push('Redis is configured but unreachable; falling back to in-process direct extraction.');
  }
  if (rateLimitConfigured && !rateLimitReady && env.RATE_LIMIT_REDIS_URL?.trim()) {
    warnings.push('Rate-limit Redis is configured but unreachable; falling back to in-memory quotas.');
  }
  if (!playwrightReady) {
    warnings.push('Playwright browser cache not found; live browser extraction may fail until installed.');
  }

  return {
    status: storageReady ? 'ok' : 'degraded',
    service: 'tokenlift-web',
    authMode: hasSupabase ? 'supabase' : 'native-scrypt-hmac',
    storage: hasSupabase ? 'supabase+sqlite' : sqliteReady ? 'sqlite' : 'json-cache',
    queueMode,
    llmMode: resolveLlmMode(env),
    playwrightReady,
    cachedExtractionsCount: input.cachedExtractionsCount ?? 0,
    uptimeSec: Math.round(input.uptimeSec ?? process.uptime()),
    timestamp: (input.now ?? new Date()).toISOString(),
    checks: {
      storage: { ready: storageReady, sqlite: sqliteReady, supabase: hasSupabase },
      queue: { configured: redisConfigured, ready: redisReady },
      rateLimit: { configured: rateLimitConfigured, ready: rateLimitReady },
      browser: { ready: playwrightReady },
    },
    warnings,
  };
}

export async function collectHealthSnapshot(now?: Date): Promise<HealthSnapshot> {
  const redisConfigured = isRedisConfigured();
  const redisReady = redisConfigured ? await pingRedis() : false;
  const rateLimitConfigured = isRateLimitRedisConfigured();
  const rateLimitReady = rateLimitConfigured ? await pingRateLimitRedis() : false;
  return buildHealthSnapshot({
    redisConfigured,
    redisReady,
    rateLimitConfigured,
    rateLimitReady,
    now,
  });
}
