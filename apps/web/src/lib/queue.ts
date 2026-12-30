import type { BrowserExtractionOptions, ViewportKind } from '@tokenlift/extractor/browser';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { parsePositiveInt } from './runtime-config';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const RATE_LIMIT_MAX_PER_HOUR = parsePositiveInt(process.env.RATE_LIMIT_MAX_PER_HOUR, 20, {
  min: 1,
  max: 10_000,
});
const STRICT_RATE_LIMIT = process.env.STRICT_RATE_LIMIT === 'true';

// Atomic check-and-expire: INCR and EXPIRE execute in one Redis round trip,
// eliminating the race that could leave a bucket with no TTL.
const RATE_LIMIT_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2])) end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2])) end
return current
`;

const REFUND_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current > 0 then return redis.call('DECR', KEYS[1]) end
return 0
`;

// In-memory fallback rate limiter when Redis is offline
const memoryBuckets = new Map<string, { count: number; expiresAt: number }>();

let sharedRedis: IORedis | null = null;
let sharedQueue: Queue | null = null;
let redisAvailable: boolean | null = null;
let lastRedisFailureAt = 0;
const REDIS_RETRY_COOLDOWN_MS = 5_000;

function createFastRedis(): IORedis {
  const client = new IORedis(REDIS_URL, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2500,
    lazyConnect: true,
    enableOfflineQueue: false,
    retryStrategy: () => null, // Managed reconnect on next call
  });
  // Prevent unhandled error event crashes
  client.on('error', () => {
    redisAvailable = false;
    lastRedisFailureAt = Date.now();
  });
  return client;
}

export function getRedisConnection(): IORedis {
  if (!sharedRedis || sharedRedis.status === 'end') {
    sharedRedis = createFastRedis();
    sharedQueue = null;
  }
  return sharedRedis;
}

async function ensureRedisReady(timeoutMs = 2500): Promise<IORedis> {
  const redis = getRedisConnection();
  if (redis.status === 'ready') return redis;
  if (redis.status === 'wait') {
    await Promise.race([
      redis.connect(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Redis connect timeout')), timeoutMs)
      ),
    ]);
    return redis;
  }
  if (redis.status === 'connecting' || redis.status === 'connect') {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        const onReady = () => {
          redis.off('error', onErr);
          resolve();
        };
        const onErr = (err: Error) => {
          redis.off('ready', onReady);
          reject(err);
        };
        redis.once('ready', onReady);
        redis.once('error', onErr);
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Redis ready timeout')), timeoutMs)
      ),
    ]);
    return redis;
  }
  // If closed/reconnecting, recreate a fresh client
  sharedRedis = createFastRedis();
  sharedQueue = null;
  await Promise.race([
    sharedRedis.connect(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Redis connect timeout')), timeoutMs)
    ),
  ]);
  return sharedRedis;
}

function isWithinFailureCooldown(): boolean {
  return redisAvailable === false && Date.now() - lastRedisFailureAt < REDIS_RETRY_COOLDOWN_MS;
}

export function createRedisSubscriber(): IORedis {
  return createFastRedis();
}

function isLoopbackRedisUrl(): boolean {
  try {
    const hostname = new URL(process.env.REDIS_URL || '').hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

export function isRedisConfigured(): boolean {
  if (!process.env.REDIS_URL?.trim()) return false;
  // A loopback Redis URL can never be reached from Vercel/serverless hosting —
  // copying .env.example's redis://localhost:6379 into Vercel env vars is a
  // common misconfiguration. Treat it as unconfigured there so health reports
  // the real in-process mode and limits use per-instance counters instead of
  // failing every request.
  if (process.env.VERCEL && isLoopbackRedisUrl()) return false;
  return true;
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  /** Why a request was denied — quota exhausted vs strict fail-closed. */
  reason?: 'quota' | 'strict-redis-unreachable';
};

/**
 * Active Redis readiness probe with a bounded timeout. Never throws.
 */
export async function pingRedis(timeoutMs = 2000): Promise<boolean> {
  if (!isRedisConfigured()) return false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const redis = await ensureRedisReady(timeoutMs);
    const pong = await Promise.race([
      redis.ping(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis ping timeout')), timeoutMs);
      }),
    ]);
    const ok = pong === 'PONG';
    redisAvailable = ok;
    if (!ok) lastRedisFailureAt = Date.now();
    return ok;
  } catch {
    redisAvailable = false;
    lastRedisFailureAt = Date.now();
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function getExtractionQueue(): Queue {
  const conn = getRedisConnection();
  if (!sharedQueue) {
    sharedQueue = new Queue('extraction-jobs', {
      connection: conn,
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    });
  }
  return sharedQueue;
}

export async function enqueueExtractionJob(payload: {
  extractionId: string;
  userId: string;
  url: string;
  viewports: ViewportKind[];
  maxPages?: number;
  safeMode?: boolean;
  browserOptions?: BrowserExtractionOptions;
  /** BullMQ job id override (defaults to extractionId; rescans pass a unique id). */
  jobId?: string;
}): Promise<void> {
  if (!isRedisConfigured() || isWithinFailureCooldown()) {
    throw new Error('Redis is offline');
  }

  await ensureRedisReady(2500);
  const queue = getExtractionQueue();
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Redis enqueue timeout')), 2500)
  );
  await Promise.race([
    queue.add('extract', payload, { jobId: payload.jobId ?? payload.extractionId }),
    timeoutPromise,
  ]);
  redisAvailable = true;
}

export async function checkRateLimit(
  key: string,
  scope: string = 'extract',
  max = RATE_LIMIT_MAX_PER_HOUR,
  windowSeconds = 3600
): Promise<RateLimitResult> {
  const bucketKey = `rl:${scope}:${key}`;
  if (!isRedisConfigured() || isWithinFailureCooldown()) {
    return checkMemoryRateLimit(bucketKey, max, windowSeconds);
  }

  try {
    const redis = await ensureRedisReady(2500);
    const timeoutOp = new Promise<number>((_, reject) =>
      setTimeout(() => reject(new Error('Redis timeout')), 1500)
    );
    const current = await Promise.race([
      redis.eval(RATE_LIMIT_LUA, 1, bucketKey, String(max), String(windowSeconds)) as Promise<number>,
      timeoutOp,
    ]);
    redisAvailable = true;
    return {
      allowed: current <= max,
      remaining: Math.max(0, max - current),
      ...(current > max ? { reason: 'quota' as const } : {}),
    };
  } catch {
    redisAvailable = false;
    lastRedisFailureAt = Date.now();
    return checkMemoryRateLimit(bucketKey, max, windowSeconds);
  }
}

/** Per-route rate limit (e.g. rescan, share, versions) using the same atomic script. */
export async function checkRouteRateLimit(
  scope: string,
  key: string,
  max: number,
  windowSeconds = 3600
): Promise<RateLimitResult> {
  return checkRateLimit(key, scope, max, windowSeconds);
}

function checkMemoryRateLimit(
  bucketKey: string,
  max: number,
  windowSeconds: number
): RateLimitResult {
  if (STRICT_RATE_LIMIT && isRedisConfigured()) {
    // A deployment that configured Redis but cannot reach it fails closed
    // rather than allowing unbounded traffic. When no Redis is configured at
    // all (local/open mode, or a loopback URL on serverless hosting), strict
    // mode would brick every request indistinguishably from quota exhaustion,
    // so the per-instance quota applies instead.
    return { allowed: false, remaining: 0, reason: 'strict-redis-unreachable' };
  }
  const now = Date.now();
  // Opportunistic sweep bounds memory growth from attacker-minted bucket keys.
  if (memoryBuckets.size > 10_000) {
    for (const [key, entry] of memoryBuckets) {
      if (entry.expiresAt < now) memoryBuckets.delete(key);
    }
  }
  const bucket = memoryBuckets.get(bucketKey);
  if (!bucket || bucket.expiresAt < now) {
    memoryBuckets.set(bucketKey, { count: 1, expiresAt: now + windowSeconds * 1000 });
    return { allowed: true, remaining: Math.max(0, max - 1) };
  }

  bucket.count += 1;
  return {
    allowed: bucket.count <= max,
    remaining: Math.max(0, max - bucket.count),
    ...(bucket.count > max ? { reason: 'quota' as const } : {}),
  };
}

export async function refundRateLimit(key: string, scope: string = 'extract'): Promise<void> {
  const bucketKey = `rl:${scope}:${key}`;
  const bucket = memoryBuckets.get(bucketKey);
  if (bucket && bucket.count > 0) {
    bucket.count -= 1;
  }
  if (!isRedisConfigured() || isWithinFailureCooldown()) return;
  try {
    const redis = await ensureRedisReady(1500);
    await Promise.race([
      redis.eval(REFUND_LUA, 1, bucketKey) as Promise<number>,
      new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 1000)),
    ]);
  } catch {
    // Best effort — never blocks the response
  }
}
