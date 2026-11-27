import type { ViewportKind } from '@tokenlift/extractor/browser';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const RATE_LIMIT_MAX_PER_HOUR = Number(process.env.RATE_LIMIT_MAX_PER_HOUR || '20');

// In-memory fallback rate limiter when Redis is offline
const memoryBuckets = new Map<string, { count: number; expiresAt: number }>();

let sharedRedis: IORedis | null = null;
let sharedQueue: Queue | null = null;
let redisAvailable: boolean | null = null;

function createFastRedis(): IORedis {
  const client = new IORedis(REDIS_URL, {
    maxRetriesPerRequest: 1,
    connectTimeout: 800,
    lazyConnect: true,
    enableOfflineQueue: false,
    retryStrategy: () => null, // Do not reconnect on failure
  });
  // Prevent unhandled error event crashes
  client.on('error', () => {
    redisAvailable = false;
  });
  return client;
}

export function getRedisConnection(): IORedis {
  if (!sharedRedis) {
    sharedRedis = createFastRedis();
  }
  return sharedRedis;
}

export function createRedisSubscriber(): IORedis {
  return createFastRedis();
}

export function getExtractionQueue(): Queue {
  if (!sharedQueue) {
    sharedQueue = new Queue('extraction-jobs', {
      connection: getRedisConnection(),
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
}): Promise<void> {
  // If we already know Redis is offline, fail fast to allow direct in-process fallback
  if (redisAvailable === false) {
    throw new Error('Redis is offline');
  }

  const queue = getExtractionQueue();
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Redis enqueue timeout')), 1000)
  );
  await Promise.race([
    queue.add('extract', payload, { jobId: payload.extractionId }),
    timeoutPromise,
  ]);
  redisAvailable = true;
}

export async function checkRateLimit(key: string): Promise<{ allowed: boolean; remaining: number }> {
  // If Redis is confirmed offline, use high-speed in-memory rate limiting
  if (redisAvailable === false) {
    return checkMemoryRateLimit(key);
  }

  try {
    const redis = getRedisConnection();
    const bucketKey = `rl:extract:${key}`;

    const redisOp = async () => {
      const current = await redis.incr(bucketKey);
      if (current === 1) {
        await redis.expire(bucketKey, 3600);
      }
      return current;
    };

    const timeoutOp = new Promise<number>((_, reject) =>
      setTimeout(() => reject(new Error('Redis timeout')), 800)
    );

    const current = await Promise.race([redisOp(), timeoutOp]);
    redisAvailable = true;
    return {
      allowed: current <= RATE_LIMIT_MAX_PER_HOUR,
      remaining: Math.max(0, RATE_LIMIT_MAX_PER_HOUR - current),
    };
  } catch {
    redisAvailable = false;
    return checkMemoryRateLimit(key);
  }
}

function checkMemoryRateLimit(key: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const bucket = memoryBuckets.get(key);
  if (!bucket || bucket.expiresAt < now) {
    memoryBuckets.set(key, { count: 1, expiresAt: now + 3600 * 1000 });
    return { allowed: true, remaining: RATE_LIMIT_MAX_PER_HOUR - 1 };
  }

  bucket.count += 1;
  return {
    allowed: bucket.count <= RATE_LIMIT_MAX_PER_HOUR,
    remaining: Math.max(0, RATE_LIMIT_MAX_PER_HOUR - bucket.count),
  };
}

export async function refundRateLimit(key: string): Promise<void> {
  const bucket = memoryBuckets.get(key);
  if (bucket && bucket.count > 0) {
    bucket.count -= 1;
  }

  if (redisAvailable !== false) {
    try {
      const redis = getRedisConnection();
      const bucketKey = `rl:extract:${key}`;
      await Promise.race([
        redis.decr(bucketKey),
        new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 500)),
      ]);
    } catch {
      // Best effort
    }
  }
}
