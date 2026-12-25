import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { assertSafePublicDestination, fetchPublicPinned } from '@tokenlift/extractor/url';
import { createSupabaseAdminClient } from './supabase/admin';
import { getSqliteDb } from './sqlite-store';

export const WEBHOOK_EVENTS = ['extraction.completed', 'extraction.failed'] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

const MAX_WEBHOOKS_PER_USER = 10;
const MAX_SCHEDULES_PER_USER = 25;

export interface ScheduleRecord {
  id: string;
  user_id: string;
  extraction_id: string;
  url: string;
  interval_minutes: number;
  enabled: boolean;
  next_run_at: string;
  last_run_at: string | null;
  max_pages: number | null;
  created_at: string;
}

export interface WebhookRecord {
  id: string;
  user_id: string;
  url: string;
  events: string[];
  secret: string;
  active: boolean;
  created_at: string;
}

export type PublicWebhookRecord = Omit<WebhookRecord, 'secret'> & { secretPreview: string };

export interface WebhookDeliveryRecord {
  id: string;
  webhook_id: string;
  event: string;
  url: string;
  status: 'delivered' | 'failed' | 'dead_letter';
  status_code: number | null;
  error: string | null;
  attempts?: number;
  delivered_at: string;
}

declare global {
   
  var __tokenlift_schedules: Map<string, ScheduleRecord> | undefined;
   
  var __tokenlift_webhooks: Map<string, WebhookRecord> | undefined;
   
  var __tokenlift_webhook_deliveries: WebhookDeliveryRecord[] | undefined;
}

const memSchedules = (globalThis.__tokenlift_schedules ??= new Map<string, ScheduleRecord>());
const memWebhooks = (globalThis.__tokenlift_webhooks ??= new Map<string, WebhookRecord>());
const memDeliveries = (globalThis.__tokenlift_webhook_deliveries ??= []);

function rowToSchedule(row: Record<string, unknown>): ScheduleRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    extraction_id: String(row.extraction_id),
    url: String(row.url),
    interval_minutes: Number(row.interval_minutes),
    enabled: Boolean(row.enabled),
    next_run_at: String(row.next_run_at),
    last_run_at: row.last_run_at ? String(row.last_run_at) : null,
    max_pages: row.max_pages === null || row.max_pages === undefined ? null : Number(row.max_pages),
    created_at: String(row.created_at),
  };
}

function rowToWebhook(row: Record<string, unknown>): WebhookRecord {
  let events: string[] = [];
  try {
    const parsed = JSON.parse(String(row.events_json ?? '[]'));
    if (Array.isArray(parsed)) events = parsed.map(String);
  } catch {
    events = [];
  }
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    url: String(row.url),
    events,
    secret: String(row.secret),
    active: Boolean(row.active),
    created_at: String(row.created_at),
  };
}

export function clampIntervalMinutes(value: number): number {
  if (!Number.isFinite(value)) return 60;
  return Math.max(1, Math.min(43_200, Math.round(value)));
}

export function computeNextRun(intervalMinutes: number, from: Date = new Date()): string {
  return new Date(from.getTime() + clampIntervalMinutes(intervalMinutes) * 60_000).toISOString();
}

export function listSchedules(userId: string): ScheduleRecord[] {
  const db = getSqliteDb();
  if (!db) {
    return Array.from(memSchedules.values())
      .filter((s) => s.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  try {
    const rows = db
      .prepare('SELECT * FROM schedules WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId);
    return rows.map(rowToSchedule);
  } catch {
    return [];
  }
}

export function getSchedule(id: string): ScheduleRecord | null {
  const db = getSqliteDb();
  if (!db) return memSchedules.get(id) ?? null;
  try {
    const row = db.prepare('SELECT * FROM schedules WHERE id = ?').get(id);
    return row ? rowToSchedule(row) : null;
  } catch {
    return null;
  }
}

export function createSchedule(input: {
  userId: string;
  extractionId: string;
  url: string;
  intervalMinutes: number;
  maxPages?: number | null;
  now?: Date;
}): ScheduleRecord | { error: string } {
  const existing = listSchedules(input.userId);
  if (existing.length >= MAX_SCHEDULES_PER_USER) {
    return { error: `Schedule limit reached (${MAX_SCHEDULES_PER_USER} per workspace).` };
  }
  const now = input.now ?? new Date();
  const record: ScheduleRecord = {
    id: `sch_${randomUUID()}`,
    user_id: input.userId,
    extraction_id: input.extractionId,
    url: input.url,
    interval_minutes: clampIntervalMinutes(input.intervalMinutes),
    enabled: true,
    next_run_at: computeNextRun(input.intervalMinutes, now),
    last_run_at: null,
    max_pages: input.maxPages ?? null,
    created_at: now.toISOString(),
  };
  const db = getSqliteDb();
  if (!db) {
    memSchedules.set(record.id, record);
    return record;
  }
  try {
    db.prepare(
      `INSERT INTO schedules (id, user_id, extraction_id, url, interval_minutes, enabled, next_run_at, last_run_at, max_pages, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      record.id,
      record.user_id,
      record.extraction_id,
      record.url,
      record.interval_minutes,
      record.enabled ? 1 : 0,
      record.next_run_at,
      record.last_run_at,
      record.max_pages,
      record.created_at
    );
    return record;
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to create schedule.' };
  }
}

export function deleteSchedule(userId: string, id: string): boolean {
  const existing = getSchedule(id);
  if (!existing || existing.user_id !== userId) return false;
  const db = getSqliteDb();
  if (!db) return memSchedules.delete(id);
  try {
    db.prepare('DELETE FROM schedules WHERE id = ? AND user_id = ?').run(id, userId);
    return true;
  } catch {
    return false;
  }
}

export function listDueSchedules(now: Date = new Date()): ScheduleRecord[] {
  const nowIso = now.toISOString();
  const db = getSqliteDb();
  if (!db) {
    return Array.from(memSchedules.values())
      .filter((s) => s.enabled && s.next_run_at <= nowIso)
      .sort((a, b) => a.next_run_at.localeCompare(b.next_run_at));
  }
  try {
    const rows = db
      .prepare('SELECT * FROM schedules WHERE enabled = 1 AND next_run_at <= ? ORDER BY next_run_at ASC LIMIT 100')
      .all(nowIso);
    return rows.map(rowToSchedule);
  } catch {
    return [];
  }
}

export function markScheduleRun(id: string, now: Date = new Date()): void {
  const schedule = getSchedule(id);
  if (!schedule) return;
  const lastRunAt = now.toISOString();
  const nextRunAt = computeNextRun(schedule.interval_minutes, now);
  const db = getSqliteDb();
  if (!db) {
    memSchedules.set(id, { ...schedule, last_run_at: lastRunAt, next_run_at: nextRunAt });
    return;
  }
  try {
    db.prepare('UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?').run(
      lastRunAt,
      nextRunAt,
      id
    );
  } catch {
    // Best effort; next cron tick will retry this schedule.
  }
}

function normalizeEvents(events: string[] | undefined): string[] {
  const allowed = new Set<string>([...WEBHOOK_EVENTS, '*']);
  const cleaned = Array.from(new Set((events ?? []).map((e) => e.trim()).filter((e) => allowed.has(e))));
  return cleaned.length > 0 ? cleaned : ['*'];
}

export async function validateWebhookUrl(rawUrl: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Webhook URL must use http or https.' };
    }
    if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Webhook URL must use https in production.' };
    }
    // Reuse the extractor SSRF guard: blocks loopback, link-local, private ranges and DNS rebinding.
    const safe = await assertSafePublicDestination(rawUrl);
    return { ok: true, url: safe.url.toString() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Webhook URL is not allowed.' };
  }
}

export function listWebhooks(userId: string): PublicWebhookRecord[] {
  const db = getSqliteDb();
  const records: WebhookRecord[] = db
    ? (() => {
        try {
          return db
            .prepare('SELECT * FROM webhooks WHERE user_id = ? ORDER BY created_at DESC')
            .all(userId)
            .map(rowToWebhook);
        } catch {
          return [];
        }
      })()
    : Array.from(memWebhooks.values())
        .filter((w) => w.user_id === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return records.map(({ secret, ...rest }) => ({
    ...rest,
    secretPreview: secret.length > 8 ? `${secret.slice(0, 6)}…${secret.slice(-4)}` : '••••',
  }));
}

export function createWebhook(input: {
  userId: string;
  url: string;
  events?: string[];
  now?: Date;
}): { record: PublicWebhookRecord; secret: string } | { error: string } {
  const existing = listWebhooks(input.userId);
  if (existing.length >= MAX_WEBHOOKS_PER_USER) {
    return { error: `Webhook limit reached (${MAX_WEBHOOKS_PER_USER} per workspace).` };
  }
  const record: WebhookRecord = {
    id: `wh_${randomUUID()}`,
    user_id: input.userId,
    url: input.url,
    events: normalizeEvents(input.events),
    secret: `whsec_${randomBytes(24).toString('hex')}`,
    active: true,
    created_at: (input.now ?? new Date()).toISOString(),
  };
  const db = getSqliteDb();
  if (!db) {
    memWebhooks.set(record.id, record);
  } else {
    try {
      db.prepare(
        `INSERT INTO webhooks (id, user_id, url, events_json, secret, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        record.id,
        record.user_id,
        record.url,
        JSON.stringify(record.events),
        record.secret,
        record.active ? 1 : 0,
        record.created_at
      );
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Failed to create webhook.' };
    }
  }
  const { secret, ...rest } = record;
  return {
    record: { ...rest, secretPreview: `${secret.slice(0, 6)}…${secret.slice(-4)}` },
    secret,
  };
}

export function deleteWebhook(userId: string, id: string): boolean {
  const db = getSqliteDb();
  if (!db) {
    const existing = memWebhooks.get(id);
    if (!existing || existing.user_id !== userId) return false;
    return memWebhooks.delete(id);
  }
  try {
    const existing = db.prepare('SELECT user_id FROM webhooks WHERE id = ?').get(id);
    if (!existing || String(existing.user_id) !== userId) return false;
    db.prepare('DELETE FROM webhooks WHERE id = ? AND user_id = ?').run(id, userId);
    return true;
  } catch {
    return false;
  }
}

function listActiveWebhooksWithSecrets(userId: string): WebhookRecord[] {
  const db = getSqliteDb();
  if (!db) {
    return Array.from(memWebhooks.values()).filter((w) => w.user_id === userId && w.active);
  }
  try {
    return db
      .prepare('SELECT * FROM webhooks WHERE user_id = ? AND active = 1')
      .all(userId)
      .map(rowToWebhook);
  } catch {
    return [];
  }
}

function recordDelivery(delivery: WebhookDeliveryRecord): void {
  // Hosted mode: persist into Postgres (fire-and-forget; delivery outcome is
  // already decided and must never break extraction completion).
  if (resolveAutomationBackend() === 'postgres') {
    const client = resolvePgClient();
    if (client) {
      void client
        .from('webhook_deliveries')
        .insert({
          webhook_id: delivery.webhook_id,
          event: delivery.event,
          url: delivery.url,
          status: delivery.status,
          status_code: delivery.status_code,
          error: delivery.error,
          attempts: delivery.attempts ?? 1,
          delivered_at: delivery.delivered_at,
        })
        .then(
          () => {},
          () => {}
        );
      return;
    }
  }
  const db = getSqliteDb();
  if (!db) {
    memDeliveries.push(delivery);
    if (memDeliveries.length > 500) memDeliveries.splice(0, memDeliveries.length - 500);
    return;
  }
  try {
    db.prepare(
      `INSERT INTO webhook_deliveries (id, webhook_id, event, url, status, status_code, error, delivered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      delivery.id,
      delivery.webhook_id,
      delivery.event,
      delivery.url,
      delivery.status,
      delivery.status_code,
      delivery.error,
      delivery.delivered_at
    );
  } catch {
    // Delivery logging must never break extraction completion.
  }
}

export function listWebhookDeliveries(webhookId: string, limit = 20): WebhookDeliveryRecord[] {
  const db = getSqliteDb();
  if (!db) {
    return memDeliveries
      .filter((d) => d.webhook_id === webhookId)
      .slice(-limit)
      .reverse();
  }
  try {
    return db
      .prepare(
        'SELECT id, webhook_id, event, url, status, status_code, error, delivered_at FROM webhook_deliveries WHERE webhook_id = ? ORDER BY delivered_at DESC LIMIT ?'
      )
      .all(webhookId, Math.max(1, Math.min(100, limit)))
      .map((row) => ({
        id: String(row.id),
        webhook_id: String(row.webhook_id),
        event: String(row.event),
        url: String(row.url),
        status: row.status === 'delivered' ? 'delivered' : 'failed',
        status_code: row.status_code === null || row.status_code === undefined ? null : Number(row.status_code),
        error: row.error === null || row.error === undefined ? null : String(row.error),
        delivered_at: String(row.delivered_at),
      }));
  } catch {
    return [];
  }
}

export function signWebhookPayload(secret: string, timestamp: string, body: string): string {
  const mac = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return `sha256=${mac}`;
}

export function verifyWebhookSignature(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  toleranceSeconds = 300,
  nowMs: number = Date.now()
): boolean {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs - ts * 1000) > toleranceSeconds * 1000) return false;
  const expected = Buffer.from(signWebhookPayload(secret, timestamp, body));
  const provided = Buffer.from(signature ?? '');
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(expected, provided);
}

export async function deliverWebhook(
  webhook: WebhookRecord,
  event: WebhookEvent,
  data: unknown,
  fetchImpl: typeof fetch = fetch,
  retryOptions?: { maxAttempts?: number; baseDelayMs?: number }
): Promise<WebhookDeliveryRecord> {
  const maxAttempts = Math.max(1, Math.min(5, retryOptions?.maxAttempts ?? 1));
  const baseDelayMs = Math.max(0, retryOptions?.baseDelayMs ?? 250);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ event, timestamp: new Date(Number(timestamp) * 1000).toISOString(), data });
  const signature = signWebhookPayload(webhook.secret, timestamp, body);
  const base = {
    id: `whd_${randomUUID()}`,
    webhook_id: webhook.id,
    event,
    url: webhook.url,
    delivered_at: new Date().toISOString(),
  };

  const safe = await validateWebhookUrl(webhook.url);
  if (!safe.ok) {
    const failed: WebhookDeliveryRecord = {
      ...base,
      status: maxAttempts > 1 ? 'dead_letter' : 'failed',
      status_code: null,
      error: `Blocked webhook destination: ${safe.error}`,
      attempts: 1,
    };
    recordDelivery(failed);
    return failed;
  }

  let lastStatusCode: number | null = null;
  let lastError: string | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const webhookInit = {
        method: 'POST',
        redirect: 'error' as const,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'TokenLift-Webhook/1.0',
          'X-TokenLift-Event': event,
          'X-TokenLift-Timestamp': timestamp,
          'X-TokenLift-Signature': signature,
          'X-TokenLift-Attempt': String(attempt),
        },
        body,
        signal: AbortSignal.timeout(5000),
      };
      // Real deliveries pin the connection to the just-validated IPs (closes the
      // DNS-rebinding window); injected fetchImpls (tests) keep the plain path.
      const res =
        fetchImpl === fetch
          ? await fetchPublicPinned(safe.url.toString(), webhookInit)
          : await fetchImpl(safe.url, webhookInit);
      lastStatusCode = res.status;
      if (res.ok) {
        const result: WebhookDeliveryRecord = {
          ...base,
          status: 'delivered',
          status_code: res.status,
          error: null,
          attempts: attempt,
        };
        recordDelivery(result);
        return result;
      }
      lastError = `Webhook endpoint responded with HTTP ${res.status}`;
    } catch (err) {
      lastStatusCode = null;
      lastError = err instanceof Error ? err.message : 'Webhook delivery failed.';
    }

    if (attempt < maxAttempts && baseDelayMs > 0) {
      const delay = baseDelayMs * 2 ** (attempt - 1);
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  const finalResult: WebhookDeliveryRecord = {
    ...base,
    status: maxAttempts > 1 ? 'dead_letter' : 'failed',
    status_code: lastStatusCode,
    error: lastError,
    attempts: maxAttempts,
  };
  recordDelivery(finalResult);
  return finalResult;
}

/**
 * Delivers an event to every active webhook the user registered for it (or `*`).
 * Never throws: webhook failures must not affect extraction state.
 */
export async function dispatchWebhookEvent(
  userId: string,
  event: WebhookEvent,
  data: unknown,
  fetchImpl: typeof fetch = fetch,
  clientOverride?: AutomationPgClient | null
): Promise<WebhookDeliveryRecord[]> {
  if (!userId) return [];
  const hooks = (
    resolveAutomationBackend(clientOverride) === 'postgres'
      ? await listActiveWebhooksWithSecretsPg(userId, clientOverride)
      : listActiveWebhooksWithSecrets(userId)
  ).filter((w) => w.events.includes('*') || w.events.includes(event));
  if (hooks.length === 0) return [];
  const results = await Promise.allSettled(
    // Production dispatch retries with backoff (3 attempts ≈ 0.5s/1s spacing);
    // direct deliverWebhook() callers keep the single-attempt default.
    hooks.map((hook) =>
      deliverWebhook(hook, event, data, fetchImpl, { maxAttempts: 3, baseDelayMs: 500 })
    )
  );
  return results
    .filter((r): r is PromiseFulfilledResult<WebhookDeliveryRecord> => r.status === 'fulfilled')
    .map((r) => r.value);
}

export function pruneWebhookDeliveries(olderThanDays = 30, now: Date = new Date()): number {
  const cutoff = new Date(now.getTime() - Math.max(1, olderThanDays) * 86_400_000).toISOString();
  const db = getSqliteDb();
  if (!db) {
    const before = memDeliveries.length;
    for (let i = memDeliveries.length - 1; i >= 0; i--) {
      if (memDeliveries[i].delivered_at < cutoff) memDeliveries.splice(i, 1);
    }
    return before - memDeliveries.length;
  }
  try {
    const res = db.prepare('DELETE FROM webhook_deliveries WHERE delivered_at < ?').run(cutoff) as
      | { changes?: number }
      | undefined;
    return Number(res?.changes ?? 0);
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Hosted Postgres backend (Supabase). Selected automatically when a Supabase
// admin client is configured (or AUTOMATION_BACKEND=postgres); otherwise all
// async entry points fall back to the synchronous SQLite store above.
// Tables: see drizzle/migrations/0003_automation_tables.sql (RLS owner-scoped;
// accessed here with the service-role client after route-level auth checks).
// ---------------------------------------------------------------------------

export type AutomationBackend = 'postgres' | 'sqlite';

interface PgResult<T> {
  data: T | null;
  error: { message: string } | null;
}

interface PgQuery<T> extends PromiseLike<PgResult<T>> {
  eq(column: string, value: unknown): PgQuery<T>;
  lt(column: string, value: unknown): PgQuery<T>;
  lte(column: string, value: unknown): PgQuery<T>;
  order(column: string, options?: { ascending?: boolean }): PgQuery<T>;
  limit(count: number): PgQuery<T>;
  select(columns?: string): PgQuery<T>;
  single(): Promise<PgResult<Record<string, unknown>>>;
}

interface PgTable {
  select(columns?: string): PgQuery<Array<Record<string, unknown>>>;
  insert(values: Record<string, unknown>): PgQuery<Array<Record<string, unknown>>>;
  update(values: Record<string, unknown>): PgQuery<Array<Record<string, unknown>>>;
  delete(): PgQuery<Array<Record<string, unknown>>>;
}

export interface AutomationPgClient {
  from(table: string): PgTable;
}

export function resolveAutomationBackend(
  clientOverride?: AutomationPgClient | null
): AutomationBackend {
  if (clientOverride === null) return 'sqlite';
  if (clientOverride) return 'postgres';
  const forced = process.env.AUTOMATION_BACKEND?.trim().toLowerCase();
  if (forced === 'sqlite') return 'sqlite';
  if (forced === 'postgres') return 'postgres';
  return createSupabaseAdminClient() ? 'postgres' : 'sqlite';
}

function resolvePgClient(
  clientOverride?: AutomationPgClient | null
): AutomationPgClient | null {
  if (clientOverride === null) return null;
  if (clientOverride) return clientOverride;
  if (process.env.AUTOMATION_BACKEND?.trim().toLowerCase() === 'sqlite') return null;
  const client = createSupabaseAdminClient();
  return client ? (client as unknown as AutomationPgClient) : null;
}

function rowToWebhookPg(row: Record<string, unknown>): WebhookRecord {
  const rawEvents = Array.isArray(row.events)
    ? row.events
    : (() => {
        try {
          const parsed = JSON.parse(String(row.events_json ?? '[]'));
          return Array.isArray(parsed) ? parsed.map(String) : [];
        } catch {
          return [];
        }
      })();
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    url: String(row.url),
    events: rawEvents.map(String),
    secret: String(row.secret),
    active: Boolean(row.active),
    created_at: String(row.created_at),
  };
}

function toPublicWebhook(record: WebhookRecord): PublicWebhookRecord {
  const { secret, ...rest } = record;
  return {
    ...rest,
    secretPreview: secret.length > 8 ? `${secret.slice(0, 6)}…${secret.slice(-4)}` : '••••',
  };
}

export async function listSchedulesAsync(
  userId: string,
  clientOverride?: AutomationPgClient | null
): Promise<ScheduleRecord[]> {
  const client = resolvePgClient(clientOverride);
  if (!client) return listSchedules(userId);
  try {
    const { data, error } = await client
      .from('schedules')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error || !data) return [];
    return data.map(rowToSchedule);
  } catch {
    return [];
  }
}

export async function getScheduleAsync(
  id: string,
  clientOverride?: AutomationPgClient | null
): Promise<ScheduleRecord | null> {
  const client = resolvePgClient(clientOverride);
  if (!client) return getSchedule(id);
  try {
    const { data, error } = await client.from('schedules').select('*').eq('id', id).single();
    if (error || !data) return null;
    return rowToSchedule(data);
  } catch {
    return null;
  }
}

export async function createScheduleAsync(
  input: {
    userId: string;
    extractionId: string;
    url: string;
    intervalMinutes: number;
    maxPages?: number | null;
    now?: Date;
  },
  clientOverride?: AutomationPgClient | null
): Promise<ScheduleRecord | { error: string }> {
  const client = resolvePgClient(clientOverride);
  if (!client) {
    if (resolveAutomationBackend(clientOverride) === 'postgres') {
      return { error: 'Hosted automation backend is not configured (missing Supabase admin client).' };
    }
    return createSchedule(input);
  }
  const existing = await listSchedulesAsync(input.userId, client);
  if (existing.length >= MAX_SCHEDULES_PER_USER) {
    return { error: `Schedule limit reached (${MAX_SCHEDULES_PER_USER} per workspace).` };
  }
  const now = input.now ?? new Date();
  try {
    const { data, error } = await client
      .from('schedules')
      .insert({
        user_id: input.userId,
        extraction_id: input.extractionId,
        url: input.url,
        interval_minutes: clampIntervalMinutes(input.intervalMinutes),
        enabled: true,
        next_run_at: computeNextRun(input.intervalMinutes, now),
        last_run_at: null,
        max_pages: input.maxPages ?? null,
        created_at: now.toISOString(),
      })
      .select()
      .single();
    if (error || !data) {
      return { error: error?.message || 'Failed to create schedule.' };
    }
    return rowToSchedule(data);
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to create schedule.' };
  }
}

export async function deleteScheduleAsync(
  userId: string,
  id: string,
  clientOverride?: AutomationPgClient | null
): Promise<boolean> {
  const client = resolvePgClient(clientOverride);
  if (!client) return deleteSchedule(userId, id);
  try {
    const { data, error } = await client
      .from('schedules')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

export async function listDueSchedulesAsync(
  now: Date = new Date(),
  clientOverride?: AutomationPgClient | null
): Promise<ScheduleRecord[]> {
  const client = resolvePgClient(clientOverride);
  if (!client) return listDueSchedules(now);
  try {
    const { data, error } = await client
      .from('schedules')
      .select('*')
      .eq('enabled', true)
      .lte('next_run_at', now.toISOString())
      .order('next_run_at', { ascending: true })
      .limit(100);
    if (error || !data) return [];
    return data.map(rowToSchedule);
  } catch {
    return [];
  }
}

export async function markScheduleRunAsync(
  id: string,
  now: Date = new Date(),
  clientOverride?: AutomationPgClient | null
): Promise<void> {
  const client = resolvePgClient(clientOverride);
  if (!client) {
    markScheduleRun(id, now);
    return;
  }
  const schedule = await getScheduleAsync(id, client);
  if (!schedule) return;
  try {
    await client
      .from('schedules')
      .update({
        last_run_at: now.toISOString(),
        next_run_at: computeNextRun(schedule.interval_minutes, now),
      })
      .eq('id', id);
  } catch {
    // Best effort; next cron tick will retry this schedule.
  }
}

export async function listWebhooksAsync(
  userId: string,
  clientOverride?: AutomationPgClient | null
): Promise<PublicWebhookRecord[]> {
  const client = resolvePgClient(clientOverride);
  if (!client) return listWebhooks(userId);
  try {
    const { data, error } = await client
      .from('webhooks')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error || !data) return [];
    return data.map((row) => toPublicWebhook(rowToWebhookPg(row)));
  } catch {
    return [];
  }
}

export async function createWebhookAsync(
  input: { userId: string; url: string; events?: string[]; now?: Date },
  clientOverride?: AutomationPgClient | null
): Promise<{ record: PublicWebhookRecord; secret: string } | { error: string }> {
  const client = resolvePgClient(clientOverride);
  if (!client) {
    if (resolveAutomationBackend(clientOverride) === 'postgres') {
      return { error: 'Hosted automation backend is not configured (missing Supabase admin client).' };
    }
    return createWebhook(input);
  }
  const existing = await listWebhooksAsync(input.userId, client);
  if (existing.length >= MAX_WEBHOOKS_PER_USER) {
    return { error: `Webhook limit reached (${MAX_WEBHOOKS_PER_USER} per workspace).` };
  }
  const secret = `whsec_${randomBytes(24).toString('hex')}`;
  try {
    const { data, error } = await client
      .from('webhooks')
      .insert({
        user_id: input.userId,
        url: input.url,
        events: normalizeEvents(input.events),
        secret,
        active: true,
        created_at: (input.now ?? new Date()).toISOString(),
      })
      .select()
      .single();
    if (error || !data) {
      return { error: error?.message || 'Failed to create webhook.' };
    }
    return { record: toPublicWebhook(rowToWebhookPg(data)), secret };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to create webhook.' };
  }
}

export async function deleteWebhookAsync(
  userId: string,
  id: string,
  clientOverride?: AutomationPgClient | null
): Promise<boolean> {
  const client = resolvePgClient(clientOverride);
  if (!client) return deleteWebhook(userId, id);
  try {
    const { data, error } = await client
      .from('webhooks')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

export async function listWebhookDeliveriesAsync(
  webhookId: string,
  limit = 20,
  clientOverride?: AutomationPgClient | null
): Promise<WebhookDeliveryRecord[]> {
  const client = resolvePgClient(clientOverride);
  if (!client) return listWebhookDeliveries(webhookId, limit);
  try {
    const { data, error } = await client
      .from('webhook_deliveries')
      .select('*')
      .eq('webhook_id', webhookId)
      .order('delivered_at', { ascending: false })
      .limit(Math.max(1, Math.min(100, limit)));
    if (error || !data) return [];
    return data.map((row) => ({
      id: String(row.id),
      webhook_id: String(row.webhook_id),
      event: String(row.event),
      url: String(row.url),
      status:
        row.status === 'delivered'
          ? 'delivered'
          : row.status === 'dead_letter'
            ? 'dead_letter'
            : 'failed',
      status_code:
        row.status_code === null || row.status_code === undefined ? null : Number(row.status_code),
      error: row.error === null || row.error === undefined ? null : String(row.error),
      attempts: row.attempts === null || row.attempts === undefined ? undefined : Number(row.attempts),
      delivered_at: String(row.delivered_at),
    }));
  } catch {
    return [];
  }
}

async function listActiveWebhooksWithSecretsPg(
  userId: string,
  clientOverride?: AutomationPgClient | null
): Promise<WebhookRecord[]> {
  const client = resolvePgClient(clientOverride);
  if (!client) return listActiveWebhooksWithSecrets(userId);
  try {
    const { data, error } = await client
      .from('webhooks')
      .select('*')
      .eq('user_id', userId)
      .eq('active', true);
    if (error || !data) return [];
    return data.map(rowToWebhookPg);
  } catch {
    return [];
  }
}

export async function pruneWebhookDeliveriesAsync(
  olderThanDays = 30,
  now: Date = new Date(),
  clientOverride?: AutomationPgClient | null
): Promise<number> {
  const client = resolvePgClient(clientOverride);
  if (!client) return pruneWebhookDeliveries(olderThanDays, now);
  try {
    const cutoff = new Date(now.getTime() - Math.max(1, olderThanDays) * 86_400_000).toISOString();
    const { data, error } = await client
      .from('webhook_deliveries')
      .delete()
      .lt('delivered_at', cutoff)
      .select('id');
    return error || !data ? 0 : data.length;
  } catch {
    return 0;
  }
}
