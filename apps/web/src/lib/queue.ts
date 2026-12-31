import type { BrowserExtractionOptions, ViewportKind } from '@tokenlift/extractor/browser';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { parsePositiveInt } from './runtime-config';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
/**
 * Optional dedicated Redis for rate limiting only (e.g. Upstash free tier),
 * decoupled from the BullMQ queue Redis above: when set, quotas are enforced
 * cross-instance without requiring a worker to consume queue jobs. Falls back
 * to REDIS_URL when unset.
 */
const RATE_LIMIT_REDIS_URL = process.env.RATE_LIMIT_REDIS_URL || '';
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
let sharedRateLimitRedis: IORedis | null = null;
let sharedQueue: Queue | null = null;
let redisAvailable: boolean | null = null;
let rateRedisAvailable: boolean | null = null;
let lastRedisFailureAt = 0;
let lastRateFailureAt = 0;
const REDIS_RETRY_COOLDOWN_MS = 5_000;

function createFastRedis(url: string = REDIS_URL, onError?: () => void): IORedis {
  const client = new IORedis(url, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2500,
    lazyConnect: true,
    enableOfflineQueue: false,
    retryStrategy: () => null, // Managed reconnect on next call
  });
  // Prevent unhandled error event crashes
  client.on('error', () => {
    if (onError) {
      onError();
    } else {
      redisAvailable = false;
      lastRedisFailureAt = Date.now();
    }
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

async function ensureReadyFor(
  getClient: () => IORedis,
  setClient: (client: IORedis) => void,
  url: string,
  onError: () => void,
  onRecreate?: () => void,
  timeoutMs = 2500
): Promise<IORedis> {
  const redis = getClient();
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
  const fresh = createFastRedis(url, onError);
  setClient(fresh);
  onRecreate?.();
  await Promise.race([
    fresh.connect(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Redis connect timeout')), timeoutMs)
    ),
  ]);
  return fresh;
}

function markQueueRedisFailure(): void {
  redisAvailable = false;
  lastRedisFailureAt = Date.now();
}

function markRateRedisFailure(): void {
  rateRedisAvailable = false;
  lastRateFailureAt = Date.now();
  if (!isDedicatedRateLimitRedis()) markQueueRedisFailure();
}

async function ensureRedisReady(timeoutMs = 2500): Promise<IORedis> {
  return ensureReadyFor(
    getRedisConnection,
    (client) => {
      sharedRedis = client;
    },
    REDIS_URL,
    markQueueRedisFailure,
    () => {
      sharedQueue = null;
    },
    timeoutMs
  );
}

function isDedicatedRateLimitRedis(): boolean {
  return isConfiguredRedisUrl(RATE_LIMIT_REDIS_URL);
}

export function getRateLimitRedis(): IORedis {
  if (!isDedicatedRateLimitRedis()) return getRedisConnection();
  if (!sharedRateLimitRedis || sharedRateLimitRedis.status === 'end') {
    sharedRateLimitRedis = createFastRedis(RATE_LIMIT_REDIS_URL, markRateRedisFailure);
  }
  return sharedRateLimitRedis;
}

async function ensureRateLimitReady(timeoutMs = 2500): Promise<IORedis> {
  return ensureReadyFor(
    getRateLimitRedis,
    (client) => {
      if (isDedicatedRateLimitRedis()) {
        sharedRateLimitRedis = client;
      } else {
        sharedRedis = client;
        sharedQueue = null;
      }
    },
    isDedicatedRateLimitRedis() ? RATE_LIMIT_REDIS_URL : REDIS_URL,
    markRateRedisFailure,
    undefined,
    timeoutMs
  );
}

function isWithinFailureCooldown(): boolean {
  return redisAvailable === false && Date.now() - lastRedisFailureAt < REDIS_RETRY_COOLDOWN_MS;
}

export function createRedisSubscriber(): IORedis {
  return createFastRedis();
}

function isLoopbackRedisUrl(rawUrl?: string): boolean {
  try {
    const hostname = new URL(rawUrl ?? process.env.REDIS_URL ?? '').hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

function isConfiguredRedisUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl?.trim()) return false;
  // A loopback Redis URL can never be reached from Vercel/serverless hosting —
  // copying .env.example's redis://localhost:6379 into Vercel env vars is a
  // common misconfiguration. Treat it as unconfigured there so health reports
  // the real in-process mode and limits use per-instance counters instead of
  // failing every request.
  if (process.env.VERCEL && isLoopbackRedisUrl(rawUrl)) return false;
  return true;
}

export function isRedisConfigured(): boolean {
  return isConfiguredRedisUrl(process.env.REDIS_URL);
}

/** Rate limiting uses the dedicated RATE_LIMIT_REDIS_URL when set, else the queue Redis. */
export function isRateLimitRedisConfigured(): boolean {
  return isConfiguredRedisUrl(RATE_LIMIT_REDIS_URL) || isRedisConfigured();
}

function isRateLimitWithinCooldown(): boolean {
  return isDedicatedRateLimitRedis()
    ? rateRedisAvailable === false && Date.now() - lastRateFailureAt < REDIS_RETRY_COOLDOWN_MS
    : isWithinFailureCooldown();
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

/** Readiness probe for the rate-limit Redis (dedicated or queue-backed). Never throws. */
export async function pingRateLimitRedis(timeoutMs = 2000): Promise<boolean> {
  if (!isRateLimitRedisConfigured()) return false;
  if (!isDedicatedRateLimitRedis()) return pingRedis(timeoutMs);
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const redis = await ensureRateLimitReady(timeoutMs);
    const pong = await Promise.race([
      redis.ping(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis ping timeout')), timeoutMs);
      }),
    ]);
    const ok = pong === 'PONG';
    rateRedisAvailable = ok;
    if (!ok) lastRateFailureAt = Date.now();
    return ok;
  } catch {
    markRateRedisFailure();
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
  if (!isRateLimitRedisConfigured() || isRateLimitWithinCooldown()) {
    return checkMemoryRateLimit(bucketKey, max, windowSeconds);
  }

  try {
    const redis = await ensureRateLimitReady(2500);
    const timeoutOp = new Promise<number>((_, reject) =>
      setTimeout(() => reject(new Error('Redis timeout')), 1500)
    );
    const current = await Promise.race([
      redis.eval(RATE_LIMIT_LUA, 1, bucketKey, String(max), String(windowSeconds)) as Promise<number>,
      timeoutOp,
    ]);
    rateRedisAvailable = true;
    if (!isDedicatedRateLimitRedis()) redisAvailable = true;
    return {
      allowed: current <= max,
      remaining: Math.max(0, max - current),
      ...(current > max ? { reason: 'quota' as const } : {}),
    };
  } catch {
    markRateRedisFailure();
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
  if (STRICT_RATE_LIMIT && isRateLimitRedisConfigured()) {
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
  if (!isRateLimitRedisConfigured() || isRateLimitWithinCooldown()) return;
  try {
    const redis = await ensureRateLimitReady(1500);
    await Promise.race([
      redis.eval(REFUND_LUA, 1, bucketKey) as Promise<number>,
      new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 1000)),
    ]);
  } catch {
    // Best effort — never blocks the response
  }
}
