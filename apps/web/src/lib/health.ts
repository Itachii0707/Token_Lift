import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isSqliteActive } from './sqlite-store';
import { isRedisConfigured, pingRedis } from './queue';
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
    browser: { ready: boolean };
  };
  warnings: string[];
}

export function detectPlaywrightBrowsers(env: NodeJS.ProcessEnv = process.env): boolean {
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
      browser: { ready: playwrightReady },
    },
    warnings,
  };
}

export async function collectHealthSnapshot(now?: Date): Promise<HealthSnapshot> {
  const redisConfigured = isRedisConfigured();
  const redisReady = redisConfigured ? await pingRedis() : false;
  return buildHealthSnapshot({
    redisConfigured,
    redisReady,
    now,
  });
}
