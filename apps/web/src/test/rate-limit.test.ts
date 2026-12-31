import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Regression tests for the production "Hourly extraction limit reached" outage:
 * STRICT_RATE_LIMIT=true plus an unreachable/loopback REDIS_URL on Vercel made
 * every extraction POST fail 429 even for users with zero extractions.
 * queue.ts reads STRICT_RATE_LIMIT at module load, so each case re-imports it.
 */
describe('rate limiter configuration handling', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('applies the in-memory quota in strict mode when no Redis is configured', async () => {
    vi.stubEnv('STRICT_RATE_LIMIT', 'true');
    vi.stubEnv('REDIS_URL', '');
    vi.stubEnv('VERCEL', '1');
    const { checkRateLimit, isRedisConfigured } = await import('@/lib/queue');
    expect(isRedisConfigured()).toBe(false);
    await expect(checkRateLimit('user-a', 'extract', 2, 3600)).resolves.toMatchObject({
      allowed: true,
      remaining: 1,
    });
    await expect(checkRateLimit('user-a', 'extract', 2, 3600)).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });
    await expect(checkRateLimit('user-a', 'extract', 2, 3600)).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
      reason: 'quota',
    });
  });

  it('treats a loopback REDIS_URL as unconfigured on Vercel', async () => {
    vi.stubEnv('STRICT_RATE_LIMIT', 'true');
    vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6399');
    vi.stubEnv('VERCEL', '1');
    const { checkRateLimit, isRedisConfigured } = await import('@/lib/queue');
    expect(isRedisConfigured()).toBe(false);
    await expect(checkRateLimit('user-b', 'extract', 2, 3600)).resolves.toMatchObject({
      allowed: true,
    });
  });

  it('keeps a loopback REDIS_URL configured off Vercel (local dev)', async () => {
    vi.stubEnv('STRICT_RATE_LIMIT', 'false');
    vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6399');
    vi.stubEnv('VERCEL', '');
    const { isRedisConfigured } = await import('@/lib/queue');
    expect(isRedisConfigured()).toBe(true);
  });

  it('ignores a dedicated loopback RATE_LIMIT_REDIS_URL on Vercel (memory quota applies)', async () => {
    vi.stubEnv('STRICT_RATE_LIMIT', 'true');
    vi.stubEnv('REDIS_URL', '');
    vi.stubEnv('RATE_LIMIT_REDIS_URL', 'redis://127.0.0.1:6399');
    vi.stubEnv('VERCEL', '1');
    const { checkRateLimit, isRateLimitRedisConfigured } = await import('@/lib/queue');
    expect(isRateLimitRedisConfigured()).toBe(false);
    await expect(checkRateLimit('user-d', 'extract', 2, 3600)).resolves.toMatchObject({
      allowed: true,
    });
  });

  it('fails closed via a dedicated RATE_LIMIT_REDIS_URL when no queue Redis is configured', async () => {
    vi.stubEnv('STRICT_RATE_LIMIT', 'true');
    vi.stubEnv('REDIS_URL', '');
    vi.stubEnv('RATE_LIMIT_REDIS_URL', 'redis://127.0.0.1:6399');
    vi.stubEnv('VERCEL', '');
    const { checkRateLimit, isRateLimitRedisConfigured } = await import('@/lib/queue');
    expect(isRateLimitRedisConfigured()).toBe(true);
    await expect(checkRateLimit('user-e', 'extract', 2, 3600)).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
      reason: 'strict-redis-unreachable',
    });
  });

  it('fails closed with a distinct reason when configured Redis is unreachable in strict mode', async () => {
    vi.stubEnv('STRICT_RATE_LIMIT', 'true');
    vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6399');
    vi.stubEnv('VERCEL', '');
    const { checkRateLimit, isRedisConfigured } = await import('@/lib/queue');
    expect(isRedisConfigured()).toBe(true);
    await expect(checkRateLimit('user-c', 'extract', 2, 3600)).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
      reason: 'strict-redis-unreachable',
    });
  });
});
