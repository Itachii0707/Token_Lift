export interface WorkerEnv {
  redisUrl: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  maxPages: number;
  jobTimeoutMs: number;
  workerConcurrency: number;
  heartbeatMs: number;
  orphanRecoveryIntervalMs: number;
  orphanAgeMs: number;
  isProduction: boolean;
}

export function parseIntEnv(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
  onWarn?: (msg: string) => void
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    onWarn?.(`Ignoring non-numeric ${name}=${raw}; using ${fallback}`);
    return fallback;
  }
  const clamped = Math.min(max, Math.max(min, Math.floor(parsed)));
  if (clamped !== parsed) {
    onWarn?.(`Clamped ${name}=${raw} to ${clamped} (allowed ${min}-${max})`);
  }
  return clamped;
}

export function validateWorkerEnv(
  env: NodeJS.ProcessEnv = process.env,
  onWarn?: (msg: string) => void
): WorkerEnv {
  const errors: string[] = [];
  const isProduction = env.NODE_ENV === 'production';
  const redisUrl = env.REDIS_URL || 'redis://localhost:6379';
  if (!/^rediss?:\/\//i.test(redisUrl)) {
    errors.push('REDIS_URL must start with redis:// or rediss://');
  }

  const supabaseUrl = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseServiceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (isProduction) {
    if (!env.REDIS_URL?.trim()) {
      errors.push('REDIS_URL is required in production');
    }
    if (!supabaseUrl || !supabaseServiceRoleKey) {
      errors.push('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in production');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid worker environment:\n- ${errors.join('\n- ')}`);
  }

  return {
    redisUrl,
    supabaseUrl,
    supabaseServiceRoleKey,
    maxPages: parseIntEnv(env, 'EXTRACTION_MAX_PAGES', 5, 1, 10, onWarn),
    jobTimeoutMs: parseIntEnv(env, 'EXTRACTION_TIMEOUT_MS', 180_000, 5_000, 900_000, onWarn),
    workerConcurrency: parseIntEnv(env, 'WORKER_CONCURRENCY', 2, 1, 16, onWarn),
    heartbeatMs: parseIntEnv(env, 'WORKER_HEARTBEAT_MS', 30_000, 5_000, 300_000, onWarn),
    orphanRecoveryIntervalMs: parseIntEnv(
      env,
      'ORPHAN_RECOVERY_INTERVAL_MS',
      300_000,
      30_000,
      3_600_000,
      onWarn
    ),
    orphanAgeMs: parseIntEnv(env, 'ORPHAN_EXTRACTION_AGE_MS', 900_000, 60_000, 86_400_000, onWarn),
    isProduction,
  };
}
