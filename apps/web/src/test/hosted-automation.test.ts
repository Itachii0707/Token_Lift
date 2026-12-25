import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createScheduleAsync,
  createWebhookAsync,
  dispatchWebhookEvent,
  listDueSchedulesAsync,
  listSchedulesAsync,
  listWebhooksAsync,
  markScheduleRunAsync,
  resolveAutomationBackend,
  type AutomationPgClient,
} from '@/lib/automation-store';

type Row = Record<string, unknown>;

class FakeQuery implements PromiseLike<{ data: Row[] | null; error: { message: string } | null }> {
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private filters: Array<{ column: string; op: string; value: unknown }> = [];
  private insertValues: Row = {};
  private updateValues: Row = {};
  private orderColumn: string | null = null;
  private orderAscending = true;
  private limitCount: number | null = null;

  constructor(
    private db: Record<string, Row[]>,
    private table: string
  ) {}

  select() {
    // PostgREST: .insert(...).select() still performs the insert and returns rows.
    if (this.op === 'select') this.op = 'select';
    return this;
  }
  insert(values: Row) {
    this.op = 'insert';
    this.insertValues = values;
    return this;
  }
  update(values: Row) {
    this.op = 'update';
    this.updateValues = values;
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push({ column, op: 'eq', value });
    return this;
  }
  lt(column: string, value: unknown) {
    this.filters.push({ column, op: 'lt', value });
    return this;
  }
  lte(column: string, value: unknown) {
    this.filters.push({ column, op: 'lte', value });
    return this;
  }
  order(column: string, options?: { ascending?: boolean }) {
    this.orderColumn = column;
    this.orderAscending = options?.ascending ?? true;
    return this;
  }
  limit(count: number) {
    this.limitCount = count;
    return this;
  }
  async single(): Promise<{ data: Row | null; error: { message: string } | null }> {
    const result = this.execute();
    const row = result.data?.[0] ?? null;
    return row ? { data: row, error: null } : { data: null, error: { message: 'no rows' } };
  }
  then<TResult1, TResult2>(
    onfulfilled?: ((value: { data: Row[] | null; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
  private matches(row: Row): boolean {
    return this.filters.every((f) => {
      const actual = row[f.column];
      if (f.op === 'eq') return actual === f.value;
      if (f.op === 'lt') return String(actual) < String(f.value);
      if (f.op === 'lte') return String(actual) <= String(f.value);
      return true;
    });
  }
  private execute(): { data: Row[] | null; error: { message: string } | null } {
    const rows = (this.db[this.table] ??= []);
    if (this.op === 'insert') {
      const row: Row = {
        id: randomUUID(),
        created_at: new Date().toISOString(),
        delivered_at: new Date().toISOString(),
        ...this.insertValues,
      };
      rows.push(row);
      return { data: [row], error: null };
    }
    const matched = rows.filter((r) => this.matches(r));
    if (this.op === 'update') {
      for (const row of matched) Object.assign(row, this.updateValues);
      return { data: matched, error: null };
    }
    if (this.op === 'delete') {
      this.db[this.table] = rows.filter((r) => !this.matches(r));
      return { data: matched, error: null };
    }
    let out = [...matched];
    if (this.orderColumn) {
      const col = this.orderColumn;
      out.sort((a, b) => {
        const cmp = String(a[col]).localeCompare(String(b[col]));
        return this.orderAscending ? cmp : -cmp;
      });
    }
    if (this.limitCount !== null) out = out.slice(0, this.limitCount);
    return { data: out, error: null };
  }
}

function createFakeClient(seed: Record<string, Row[]> = {}) {
  const db: Record<string, Row[]> = {
    schedules: [],
    webhooks: [],
    webhook_deliveries: [],
    ...seed,
  };
  const client: AutomationPgClient = {
    from: (table: string) => new FakeQuery(db, table) as never,
  };
  return { client, db };
}

const USER = '11111111-1111-4111-8111-111111111111';
const EXT = '22222222-2222-4222-8222-222222222222';

describe('hosted Postgres automation backend', () => {
  it('resolves backend from override/env', () => {
    const { client } = createFakeClient();
    expect(resolveAutomationBackend(client)).toBe('postgres');
    expect(resolveAutomationBackend(null)).toBe('sqlite');
  });

  it('creates, lists, advances and deletes schedules in Postgres', async () => {
    const { client, db } = createFakeClient();
    const created = await createScheduleAsync(
      {
        userId: USER,
        extractionId: EXT,
        url: 'https://example.com/',
        intervalMinutes: 60,
        now: new Date('2026-02-01T00:00:00.000Z'),
      },
      client
    );
    expect('error' in created).toBe(false);
    if ('error' in created) return;
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.next_run_at).toBe('2026-02-01T01:00:00.000Z');
    expect(db.schedules).toHaveLength(1);

    expect(await listSchedulesAsync(USER, client)).toHaveLength(1);
    expect(await listSchedulesAsync('someone-else', client)).toHaveLength(0);

    const due = await listDueSchedulesAsync(new Date('2026-02-01T01:00:00.000Z'), client);
    expect(due.map((s) => s.id)).toEqual([created.id]);

    await markScheduleRunAsync(created.id, new Date('2026-02-01T01:05:00.000Z'), client);
    expect(db.schedules[0].last_run_at).toBe('2026-02-01T01:05:00.000Z');
    expect(db.schedules[0].next_run_at).toBe('2026-02-01T02:05:00.000Z');

    const { deleteScheduleAsync } = await import('@/lib/automation-store');
    expect(await deleteScheduleAsync('someone-else', created.id, client)).toBe(false);
    expect(await deleteScheduleAsync(USER, created.id, client)).toBe(true);
    expect(db.schedules).toHaveLength(0);
  });

  it('creates masked webhooks and dispatches events from Postgres rows', async () => {
    const { client, db } = createFakeClient();
    const created = await createWebhookAsync(
      { userId: USER, url: 'https://93.184.216.34/hook', events: ['extraction.completed'] },
      client
    );
    expect('error' in created).toBe(false);
    if ('error' in created) return;
    expect(created.secret.startsWith('whsec_')).toBe(true);
    expect(JSON.stringify(await listWebhooksAsync(USER, client))).not.toContain(created.secret);

    const previousBackend = process.env.AUTOMATION_BACKEND;
    process.env.AUTOMATION_BACKEND = 'postgres';
    try {
      let sawAttemptHeader = '';
      const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
        sawAttemptHeader = String(
          (init?.headers as Record<string, string> | undefined)?.['X-TokenLift-Attempt'] ?? ''
        );
        return new Response('ok', { status: 200 });
      }) as typeof fetch;
      const deliveries = await dispatchWebhookEvent(
        USER,
        'extraction.completed',
        { extractionId: EXT },
        fakeFetch,
        client
      );
      expect(deliveries).toHaveLength(1);
      expect(deliveries[0]?.status).toBe('delivered');
      expect(sawAttemptHeader).toBe('1');
      // Unsubscribed event type is not delivered.
      const none = await dispatchWebhookEvent(USER, 'extraction.failed', {}, fakeFetch, client);
      expect(none).toHaveLength(0);
      expect(db.webhooks).toHaveLength(1);
    } finally {
      if (previousBackend === undefined) delete process.env.AUTOMATION_BACKEND;
      else process.env.AUTOMATION_BACKEND = previousBackend;
    }
  });
});
