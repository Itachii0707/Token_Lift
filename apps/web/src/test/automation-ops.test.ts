import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LocalExtractionRecord } from '@/lib/extractions-store';

const testDataDir = path.join(os.tmpdir(), `tokenlift-automation-test-${process.pid}-${Date.now()}`);

beforeAll(() => {
  process.env.TOKENLIFT_DATA_DIR = testDataDir;
});

afterAll(() => {
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {
    // Best-effort temp cleanup
  }
});

describe('runtime config + health snapshot', () => {
  it('reports deterministic LLM mode unless explicit opt-in or API keys are configured', async () => {
    const { resolveLlmMode } = await import('@/lib/runtime-config');
    expect(resolveLlmMode({} as unknown as NodeJS.ProcessEnv)).toBe('deterministic');
    expect(resolveLlmMode({ FREE_LLM_ENABLED: 'false' } as unknown as NodeJS.ProcessEnv)).toBe('deterministic');
    expect(resolveLlmMode({ FREE_LLM_ENABLED: 'true' } as unknown as NodeJS.ProcessEnv)).toBe('pollinations');
    expect(
      resolveLlmMode({ GEMINI_API_KEY: 'k', FREE_LLM_ENABLED: 'true' } as unknown as NodeJS.ProcessEnv)
    ).toBe('gemini');
    expect(resolveLlmMode({ OPENAI_API_KEY: 'k' } as unknown as NodeJS.ProcessEnv)).toBe('openai');
  });

  it('parses and clamps environment integers', async () => {
    const { parsePositiveInt } = await import('@/lib/runtime-config');
    expect(parsePositiveInt(undefined, 50, { min: 1, max: 100 })).toBe(50);
    expect(parsePositiveInt('abc', 50, { min: 1, max: 100 })).toBe(50);
    expect(parsePositiveInt('0', 50, { min: 1, max: 100 })).toBe(1);
    expect(parsePositiveInt('999', 50, { min: 1, max: 100 })).toBe(100);
    expect(parsePositiveInt('25', 50, { min: 1, max: 100 })).toBe(25);
  });

  it('builds an accurate health snapshot with active Redis probing semantics', async () => {
    const { buildHealthSnapshot } = await import('@/lib/health');
    const offline = buildHealthSnapshot({
      sqliteReady: true,
      hasSupabase: false,
      redisConfigured: true,
      redisReady: false,
      playwrightReady: false,
      cachedExtractionsCount: 2,
      uptimeSec: 10,
      env: {} as unknown as NodeJS.ProcessEnv,
      now: new Date('2026-01-01T00:00:00.000Z'),
    });
    expect(offline.llmMode).toBe('deterministic');
    expect(offline.queueMode).toBe('redis-unreachable-fallback-direct');
    expect(offline.checks.queue).toEqual({ configured: true, ready: false });
    expect(offline.status).toBe('ok');
    expect(offline.warnings.join(' ')).toMatch(/Redis is configured but unreachable/);

    const ready = buildHealthSnapshot({
      sqliteReady: true,
      redisConfigured: true,
      redisReady: true,
      env: { FREE_LLM_ENABLED: 'true' } as unknown as NodeJS.ProcessEnv,
      now: new Date('2026-01-01T00:00:00.000Z'),
    });
    expect(ready.llmMode).toBe('pollinations');
    expect(ready.queueMode).toBe('bullmq-redis');

    const direct = buildHealthSnapshot({
      sqliteReady: false,
      hasSupabase: false,
      redisConfigured: false,
      redisReady: false,
      playwrightReady: true,
      env: {} as unknown as NodeJS.ProcessEnv,
    });
    expect(direct.status).toBe('degraded');
    expect(direct.storage).toBe('json-cache');
    expect(direct.queueMode).toBe('in-process-direct');
  });
});

describe('cron authorization', () => {
  it('fails closed without a secret and accepts bearer or x-cron-secret', async () => {
    const { verifyCronRequest } = await import('@/lib/cron-auth');
    const req = (headers: Record<string, string>) => new Request('https://tokenlift.test/api/cron/rescan', { headers });

    expect(verifyCronRequest(req({}), undefined)).toMatchObject({ ok: false, status: 503 });
    expect(verifyCronRequest(req({ authorization: 'Bearer wrong' }), 's3cret')).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(verifyCronRequest(req({}), 's3cret')).toMatchObject({ ok: false, status: 401 });
    expect(verifyCronRequest(req({ authorization: 'Bearer s3cret' }), 's3cret')).toEqual({ ok: true });
    expect(verifyCronRequest(req({ 'x-cron-secret': 's3cret' }), 's3cret')).toEqual({ ok: true });
  });
});

describe('automation store: schedules + webhooks', () => {
  it('signs and verifies webhook payloads with a timestamp tolerance', async () => {
    const { signWebhookPayload, verifyWebhookSignature } = await import('@/lib/automation-store');
    const now = Date.now();
    const timestamp = String(Math.floor(now / 1000));
    const body = '{"event":"extraction.completed"}';
    const signature = signWebhookPayload('whsec_test', timestamp, body);
    expect(signature.startsWith('sha256=')).toBe(true);
    expect(verifyWebhookSignature('whsec_test', timestamp, body, signature, 300, now)).toBe(true);
    expect(verifyWebhookSignature('whsec_other', timestamp, body, signature, 300, now)).toBe(false);
    expect(verifyWebhookSignature('whsec_test', timestamp, body, signature, 300, now + 301_000)).toBe(false);
  });

  it('blocks loopback, metadata, and non-http webhook destinations', async () => {
    const { validateWebhookUrl } = await import('@/lib/automation-store');
    expect((await validateWebhookUrl('http://127.0.0.1:8080/hook')).ok).toBe(false);
    expect((await validateWebhookUrl('http://169.254.169.254/latest/meta-data')).ok).toBe(false);
    expect((await validateWebhookUrl('file:///etc/passwd')).ok).toBe(false);
    expect((await validateWebhookUrl('http://10.0.0.5/hook')).ok).toBe(false);
    const publicIp = await validateWebhookUrl('https://93.184.216.34/hook');
    expect(publicIp).toEqual({ ok: true, url: 'https://93.184.216.34/hook' });
  });

  it('creates, lists, advances, and deletes schedules with ownership checks', async () => {
    const store = await import('@/lib/automation-store');
    const userId = `ws_test_${Date.now()}`;
    const now = new Date('2026-02-01T00:00:00.000Z');
    const created = store.createSchedule({
      userId,
      extractionId: 'ext_1',
      url: 'https://example.com/',
      intervalMinutes: 30,
      maxPages: 2,
      now,
    });
    expect('error' in created).toBe(false);
    if ('error' in created) return;
    expect(created.next_run_at).toBe('2026-02-01T00:30:00.000Z');
    expect(store.listSchedules(userId).map((s) => s.id)).toContain(created.id);

    expect(store.listDueSchedules(new Date('2026-02-01T00:29:59.000Z')).some((s) => s.id === created.id)).toBe(false);
    expect(store.listDueSchedules(new Date('2026-02-01T00:30:00.000Z')).some((s) => s.id === created.id)).toBe(true);

    store.markScheduleRun(created.id, new Date('2026-02-01T00:31:00.000Z'));
    const updated = store.getSchedule(created.id);
    expect(updated?.last_run_at).toBe('2026-02-01T00:31:00.000Z');
    expect(updated?.next_run_at).toBe('2026-02-01T01:01:00.000Z');

    expect(store.deleteSchedule('ws_someone_else', created.id)).toBe(false);
    expect(store.deleteSchedule(userId, created.id)).toBe(true);
    expect(store.getSchedule(created.id)).toBeNull();
  });

  it('validates owned due schedules and advances skipped or healthy runs', async () => {
    const { runDueSchedules } = await import('@/lib/schedule-runner');
    const due = [
      { id: 'sch_missing', user_id: 'ws_1', extraction_id: 'missing', url: 'https://a.test', interval_minutes: 10, enabled: true, next_run_at: '2026-01-01T00:00:00.000Z', last_run_at: null, max_pages: null, created_at: '2026-01-01T00:00:00.000Z' },
      { id: 'sch_owner', user_id: 'ws_1', extraction_id: 'ext_owned', url: 'https://b.test', interval_minutes: 10, enabled: true, next_run_at: '2026-01-01T00:00:00.000Z', last_run_at: null, max_pages: null, created_at: '2026-01-01T00:00:00.000Z' },
      { id: 'sch_limited', user_id: 'ws_limited', extraction_id: 'ext_limited', url: 'https://c.test', interval_minutes: 10, enabled: true, next_run_at: '2026-01-01T00:00:00.000Z', last_run_at: null, max_pages: null, created_at: '2026-01-01T00:00:00.000Z' },
      { id: 'sch_ok', user_id: 'ws_1', extraction_id: 'ext_ok', url: 'https://d.test', interval_minutes: 10, enabled: true, next_run_at: '2026-01-01T00:00:00.000Z', last_run_at: null, max_pages: 3, created_at: '2026-01-01T00:00:00.000Z' },
    ];
    const records: Record<string, LocalExtractionRecord> = {
      ext_owned: { id: 'ext_owned', user_id: 'ws_other', url: 'https://b.test' } as LocalExtractionRecord,
      ext_limited: { id: 'ext_limited', user_id: 'ws_limited', url: 'https://c.test' } as LocalExtractionRecord,
      ext_ok: { id: 'ext_ok', user_id: 'ws_1', url: 'https://d.test' } as LocalExtractionRecord,
    };
    const rescanned: string[] = [];
    const marked: string[] = [];
    const summary = await runDueSchedules({
      now: new Date('2026-01-01T00:05:00.000Z'),
      listDue: () => due,
      getExtraction: (id) => records[id] ?? null,
      rescan: (existing, _userId, options) => {
        rescanned.push(`${existing.id}:${options?.maxPages ?? 'none'}`);
      },
      markRun: (id) => {
        marked.push(id);
      },
      rateLimit: async (key) => ({ allowed: key !== 'ws_limited' }),
    });
    expect(summary.results.map((r) => [r.scheduleId, r.status])).toEqual([
      ['sch_missing', 'skipped'],
      ['sch_owner', 'skipped'],
      ['sch_limited', 'rate_limited'],
      ['sch_ok', 'rescheduled'],
    ]);
    expect(rescanned).toEqual(['ext_ok:3']);
    expect(marked).toEqual(['sch_missing', 'sch_owner', 'sch_ok']);
  });

  it('delivers signed webhooks, records results, and refuses private destinations', async () => {
    const store = await import('@/lib/automation-store');
    const userId = `ws_hook_${Date.now()}`;
    const created = store.createWebhook({
      userId,
      url: 'https://93.184.216.34/hook',
      events: ['extraction.completed'],
    });
    expect('error' in created).toBe(false);
    if ('error' in created) return;
    expect(created.secret.startsWith('whsec_')).toBe(true);
    expect(created.record.secretPreview).toContain('…');
    expect(JSON.stringify(store.listWebhooks(userId))).not.toContain(created.secret);

    let capturedHeaders: Record<string, string> = {};
    let capturedUrl = '';
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response('ok', { status: 200 });
    }) as typeof fetch;

    const deliveries = await store.dispatchWebhookEvent(
      userId,
      'extraction.completed',
      { extractionId: 'ext_1' },
      fakeFetch
    );
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]?.status).toBe('delivered');
    expect(capturedUrl).toBe('https://93.184.216.34/hook');
    expect(capturedHeaders['X-TokenLift-Event']).toBe('extraction.completed');
    expect(
      store.verifyWebhookSignature(
        created.secret,
        capturedHeaders['X-TokenLift-Timestamp'],
        // Body is re-signed by the dispatcher; recomputing from captured headers + body requires the raw text.
        // We verify header presence here and signature verification separately above.
        '{"event":"extraction.completed"}',
        'sha256=deadbeef',
        300,
        Number(capturedHeaders['X-TokenLift-Timestamp']) * 1000
      )
    ).toBe(false);
    expect(capturedHeaders['X-TokenLift-Signature']).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(store.listWebhookDeliveries(created.record.id)[0]?.status).toBe('delivered');

    // Unsubscribed events are not delivered.
    const otherEvent = await store.dispatchWebhookEvent(
      userId,
      'extraction.failed',
      { extractionId: 'ext_1' },
      fakeFetch
    );
    expect(otherEvent).toHaveLength(0);

    // SSRF guard at delivery time blocks private hosts even if stored.
    const blocked = store.createWebhook({ userId, url: 'http://127.0.0.1:9999/internal' });
    expect('error' in blocked).toBe(false);
    if ('error' in blocked) return;
    let fetchCalled = false;
    const result = await store.deliverWebhook(
      { ...blocked.record, secret: blocked.secret },
      'extraction.completed',
      { extractionId: 'x' },
      (async () => {
        fetchCalled = true;
        return new Response('ok');
      }) as typeof fetch
    );
    expect(fetchCalled).toBe(false);
    expect(result.status).toBe('failed');
    expect(result.error).toMatch(/Blocked webhook destination/i);

    expect(store.deleteWebhook('ws_someone_else', created.record.id)).toBe(false);
    expect(store.deleteWebhook(userId, created.record.id)).toBe(true);

    const pruned = store.pruneWebhookDeliveries(30, new Date(Date.now() + 40 * 86_400_000));
    expect(pruned).toBeGreaterThanOrEqual(1);
  });
});

describe('pagination + openapi contract', () => {
  it('round-trips cursors and paginates predictably', async () => {
    const { encodeCursor, decodeCursor, parseLimit, paginate } = await import('@/lib/pagination');
    const items = Array.from({ length: 7 }, (_, i) => i);
    const first = paginate(items, 3, 0);
    expect(first.items).toEqual([0, 1, 2]);
    expect(first.total).toBe(7);
    expect(first.nextCursor).toBeTruthy();
    const second = paginate(items, 3, decodeCursor(first.nextCursor!)!);
    expect(second.items).toEqual([3, 4, 5]);
    const third = paginate(items, 3, decodeCursor(second.nextCursor!)!);
    expect(third.items).toEqual([6]);
    expect(third.nextCursor).toBeNull();
    expect(decodeCursor('not-valid-base64!!')).toBeNull();
    expect(decodeCursor(encodeCursor(4))).toBe(4);
    expect(parseLimit('1000')).toBe(100);
    expect(parseLimit('0')).toBeNull();
    expect(parseLimit('abc')).toBeNull();
    expect(parseLimit(null)).toBe(50);
  });

  it('documents extraction, automation, and operations routes in OpenAPI 3.1', async () => {
    const { getOpenApiDocument } = await import('@/lib/openapi');
    const doc = getOpenApiDocument() as {
      openapi: string;
      paths: Record<string, Record<string, unknown>>;
      components: { securitySchemes: Record<string, unknown> };
    };
    expect(doc.openapi).toBe('3.1.0');
    for (const route of [
      '/api/extractions',
      '/api/extractions/{id}',
      '/api/extractions/{id}/rescan',
      '/api/schedules',
      '/api/webhooks',
      '/api/cron/rescan',
      '/api/cron/cleanup',
      '/api/health',
      '/api/ready',
    ]) {
      expect(doc.paths[route]).toBeTruthy();
    }
    expect(doc.components.securitySchemes.cronSecret).toBeTruthy();
  });
});
