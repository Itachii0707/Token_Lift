import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { validateWorkerEnv } from './env.js';
import {
  abortWorkerExtraction,
  createShutdownHandler,
  createSupabaseWebhookDispatcher,
  processExtractionJob,
  recoverOrphanedExtractions,
  subscribeWorkerCancellations,
  toPlainLanguageError,
  type MinimalSupabase,
  type WorkerLogger,
} from './worker-core.js';

function createMockLogger(): WorkerLogger & { entries: Array<{ level: string; msg: string; fields?: Record<string, unknown> }> } {
  const entries: Array<{ level: string; msg: string; fields?: Record<string, unknown> }> = [];
  return {
    entries,
    info: (msg, fields) => entries.push({ level: 'info', msg, fields }),
    warn: (msg, fields) => entries.push({ level: 'warn', msg, fields }),
    error: (msg, fields) => entries.push({ level: 'error', msg, fields }),
  };
}

function createMockSupabase(options?: {
  orphans?: Array<{ id: string; url?: string }>;
  updateError?: string | null;
}) {
  const updates: Array<{ table: string; values: Record<string, unknown>; eqCol: string; eqVal: string }> = [];
  const uploads: Array<{ bucket: string; path: string }> = [];
  const client: MinimalSupabase = {
    from(table) {
      return {
        update(values) {
          return {
            async eq(eqCol, eqVal) {
              updates.push({ table, values, eqCol, eqVal });
              return { error: options?.updateError ? { message: options.updateError } : null };
            },
          };
        },
        select() {
          return {
            eq() {
              return {
                async lt() {
                  return { data: options?.orphans ?? [], error: null };
                },
              };
            },
          };
        },
      };
    },
    storage: {
      from(bucket) {
        return {
          async upload(path) {
            uploads.push({ bucket, path });
            return { error: null };
          },
        };
      },
    },
  };
  return { client, updates, uploads };
}

function createMockPublisher() {
  const messages: Array<{ channel: string; event: Record<string, unknown> }> = [];
  return {
    messages,
    async publish(channel: string, raw: string) {
      messages.push({ channel, event: JSON.parse(raw) });
      return 1;
    },
  };
}

describe('worker env validation', () => {
  it('allows local dev defaults', () => {
    const env = validateWorkerEnv({ NODE_ENV: 'development' });
    assert.equal(env.redisUrl, 'redis://localhost:6379');
    assert.equal(env.maxPages, 5);
  });

  it('clamps numeric env values and warns', () => {
    const warnings: string[] = [];
    const env = validateWorkerEnv(
      { NODE_ENV: 'development', EXTRACTION_MAX_PAGES: '99', WORKER_CONCURRENCY: 'abc' },
      (m) => warnings.push(m)
    );
    assert.equal(env.maxPages, 10);
    assert.equal(env.workerConcurrency, 2);
    assert.equal(warnings.length, 2);
  });

  it('fails fast in production without required vars', () => {
    assert.throws(
      () => validateWorkerEnv({ NODE_ENV: 'production' }),
      /Invalid worker environment/
    );
  });
});

describe('processExtractionJob', () => {
  it('processes a successful job, uploads screenshots, and emits progress', async () => {
    const publisher = createMockPublisher();
    const { client, updates, uploads } = createMockSupabase();
    const logger = createMockLogger();

    await processExtractionJob(
      {
        id: 'job-1',
        data: {
          extractionId: 'ext-1',
          userId: 'user-1',
          url: 'https://example.com',
          viewports: ['desktop'],
          requestId: 'req-123',
        },
        updateProgress: async () => {},
      },
      {
        publisher,
        supabase: client,
        logger,
        maxPagesDefault: 5,
        jobTimeoutMs: 5_000,
        heartbeatMs: 1_000,
        runPipeline: async (_url, _vp, onProgress) => {
          await onProgress('Capturing DOM', 45);
          return {
            desktopScreenshot: Buffer.from('png'),
            tabletScreenshot: Buffer.from('png-tablet'),
            tokens: { meta: { title: 'Example', pagesScanned: 1 } },
            markdown: '# Design',
            figma: {},
            icons: [],
          };
        },
      }
    );

    assert.equal(uploads.length, 2);
    assert.equal(uploads[0].path, 'user-1/ext-1/desktop.png');
    assert.equal(uploads[1].path, 'user-1/ext-1/tablet.png');
    assert.equal(publisher.messages[0].event.status, 'running');
    assert.equal(publisher.messages.at(-1)?.event.status, 'done');
    const doneUpdate = updates.find((u) => u.values.status === 'done' && 'markdown' in u.values);
    assert.ok(doneUpdate);
    assert.equal(doneUpdate.values.title, 'Example');
    assert.equal(doneUpdate.values.tablet_screenshot_url, 'user-1/ext-1/tablet.png');
  });

  it('aborts the pipeline signal on timeout and does not re-throw', async () => {
    const publisher = createMockPublisher();
    const logger = createMockLogger();
    let aborted = false;

    await processExtractionJob(
      {
        id: 'job-timeout',
        data: {
          extractionId: 'ext-timeout',
          userId: 'user-1',
          url: 'https://slow.example.com',
          viewports: ['desktop'],
        },
        updateProgress: async () => {},
      },
      {
        publisher,
        supabase: null,
        logger,
        maxPagesDefault: 5,
        jobTimeoutMs: 40,
        heartbeatMs: 1_000,
        runPipeline: async (_url, _vp, _onProgress, _maxPages, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => {
              aborted = true;
              reject(options.signal.reason);
            });
          }),
      }
    );

    assert.equal(aborted, true, 'pipeline must receive abort signal on timeout');
    assert.equal(publisher.messages.at(-1)?.event.status, 'failed');
    assert.match(String(publisher.messages.at(-1)?.event.error), /too long to respond/i);
  });

  it('aborts a running pipeline via cross-instance cancel registry', async () => {
    const publisher = createMockPublisher();
    const logger = createMockLogger();
    let aborted = false;

    const jobPromise = processExtractionJob(
      {
        id: 'job-cancel',
        data: {
          extractionId: 'ext-cancel',
          userId: 'user-1',
          url: 'https://slow.example.com',
          viewports: ['desktop'],
        },
        updateProgress: async () => {},
      },
      {
        publisher,
        supabase: null,
        logger,
        maxPagesDefault: 5,
        jobTimeoutMs: 5_000,
        heartbeatMs: 1_000,
        runPipeline: async (_url, _vp, _onProgress, _maxPages, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => {
              aborted = true;
              reject(options.signal.reason);
            });
          }),
      }
    );
    // Let the job register its controller before cancelling.
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(abortWorkerExtraction('ext-cancel'), true);
    assert.equal(abortWorkerExtraction('ext-cancel'), false, 'second abort is a no-op');
    await assert.rejects(jobPromise, /cancelled/i);
    assert.equal(aborted, true);
  });

  it('routes Redis cancel messages to the local registry', async () => {
    const publisher = createMockPublisher();
    const logger = createMockLogger();
    let messageListener: ((channel: string, message: string) => void) | null = null;
    const subscribed: string[] = [];

    const jobPromise = processExtractionJob(
      {
        id: 'job-cancel-msg',
        data: {
          extractionId: 'ext-cancel-msg',
          userId: 'user-1',
          url: 'https://slow.example.com',
          viewports: ['desktop'],
        },
        updateProgress: async () => {},
      },
      {
        publisher,
        supabase: null,
        logger,
        maxPagesDefault: 5,
        jobTimeoutMs: 5_000,
        heartbeatMs: 1_000,
        runPipeline: async (_url, _vp, _onProgress, _maxPages, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(options.signal.reason));
          }),
      }
    );
    await subscribeWorkerCancellations({
      subscribe: async (channel: string) => {
        subscribed.push(channel);
      },
      on: (_event, listener) => {
        messageListener = listener;
      },
    });
    assert.deepEqual(subscribed, ['tokenlift:cancel']);
    await new Promise((r) => setTimeout(r, 20));
    messageListener!('tokenlift:cancel', JSON.stringify({ id: 'ext-cancel-msg' }));
    await assert.rejects(jobPromise, /cancelled/i);
  });

  it('emits heartbeat updates while a job is running', async () => {
    const publisher = createMockPublisher();
    const logger = createMockLogger();

    await processExtractionJob(
      {
        id: 'job-hb',
        data: {
          extractionId: 'ext-hb',
          userId: 'user-1',
          url: 'https://example.com',
          viewports: ['desktop'],
        },
        updateProgress: async () => {},
      },
      {
        publisher,
        supabase: null,
        logger,
        maxPagesDefault: 5,
        jobTimeoutMs: 2_000,
        heartbeatMs: 25,
        runPipeline: async () => {
          await new Promise((r) => setTimeout(r, 90));
          return {
            tokens: { meta: { title: 'HB', pagesScanned: 1 } },
            markdown: '',
            figma: {},
            icons: [],
          };
        },
      }
    );

    const runningEvents = publisher.messages.filter((m) => m.event.status === 'running');
    assert.ok(runningEvents.length >= 2, `expected heartbeat events, got ${runningEvents.length}`);
  });

  it('re-throws non-timeout errors so BullMQ can retry', async () => {
    const publisher = createMockPublisher();
    const logger = createMockLogger();

    await assert.rejects(
      () =>
        processExtractionJob(
          {
            id: 'job-err',
            data: {
              extractionId: 'ext-err',
              userId: 'user-1',
              url: 'https://broken.example.com',
              viewports: ['desktop'],
            },
            updateProgress: async () => {},
          },
          {
            publisher,
            supabase: null,
            logger,
            maxPagesDefault: 5,
            jobTimeoutMs: 2_000,
            heartbeatMs: 1_000,
            runPipeline: async () => {
              throw new Error('Browser crashed unexpectedly');
            },
          }
        ),
      /Browser crashed unexpectedly/
    );
    assert.equal(publisher.messages.at(-1)?.event.status, 'failed');
  });
});

describe('recoverOrphanedExtractions', () => {
  it('marks stale running extractions as failed', async () => {
    const { client, updates } = createMockSupabase({
      orphans: [
        { id: 'orphan-1', url: 'https://a.example' },
        { id: 'orphan-2', url: 'https://b.example' },
      ],
    });
    const logger = createMockLogger();
    const count = await recoverOrphanedExtractions({
      supabase: client,
      orphanAgeMs: 60_000,
      logger,
    });
    assert.equal(count, 2);
    assert.equal(updates.length, 2);
    assert.equal(updates[0].values.status, 'failed');
    assert.equal(updates[0].eqVal, 'orphan-1');
  });
});

describe('createShutdownHandler', () => {
  it('drains worker, closes connections, clears timers, and exits 0', async () => {
    const calls: string[] = [];
    let exitCode: number | null = null;
    const logger = createMockLogger();

    const shutdown = createShutdownHandler({
      closeWorker: async () => {
        calls.push('closeWorker');
      },
      quitConnections: async () => {
        calls.push('quitConnections');
      },
      clearTimers: () => {
        calls.push('clearTimers');
      },
      logger,
      exit: (code) => {
        exitCode = code;
      },
    });

    await shutdown('SIGTERM');
    await shutdown('SIGINT'); // idempotent
    assert.deepEqual(calls, ['clearTimers', 'closeWorker', 'quitConnections']);
    assert.equal(exitCode, 0);
  });
});

describe('toPlainLanguageError', () => {
  it('maps network errors to readable messages', () => {
    assert.match(toPlainLanguageError(new Error('net::ERR_NAME_NOT_RESOLVED')), /resolve/);
    assert.match(toPlainLanguageError(new Error('net::ERR_CONNECTION_REFUSED')), /refused/);
    assert.match(toPlainLanguageError(new Error('Job exceeded timeout')), /too long/);
  });
});

describe('hosted webhook dispatch from worker', () => {
  it('notifies onJobFinished on queued job completion and failure', async () => {
    const events: Array<{ event: string; extractionId: string; status: string }> = [];
    const onJobFinished = async (event: string, data: { extractionId: string; status: string }) => {
      events.push({ event, extractionId: data.extractionId, status: data.status });
    };
    const baseDeps = {
      publisher: createMockPublisher(),
      supabase: null,
      logger: createMockLogger(),
      maxPagesDefault: 5,
      jobTimeoutMs: 5_000,
      heartbeatMs: 1_000,
      onJobFinished,
    };

    await processExtractionJob(
      {
        id: 'job-hook-ok',
        data: { extractionId: 'ext-hook-ok', userId: 'user-1', url: 'https://example.com', viewports: ['desktop'] },
        updateProgress: async () => {},
      },
      {
        ...baseDeps,
        runPipeline: async () => ({
          tokens: { meta: { title: 'OK', pagesScanned: 1 } },
          markdown: '',
          figma: {},
          icons: [],
        }),
      }
    );

    await assert.rejects(() =>
      processExtractionJob(
        {
          id: 'job-hook-fail',
          data: { extractionId: 'ext-hook-fail', userId: 'user-1', url: 'https://example.com', viewports: ['desktop'] },
          updateProgress: async () => {},
        },
        {
          ...baseDeps,
          runPipeline: async () => {
            throw new Error('net::ERR_NAME_NOT_RESOLVED');
          },
        }
      )
    );

    assert.deepEqual(events, [
      { event: 'extraction.completed', extractionId: 'ext-hook-ok', status: 'done' },
      { event: 'extraction.failed', extractionId: 'ext-hook-fail', status: 'failed' },
    ]);
  });

  it('delivers signed webhooks from Supabase rows and records the delivery', async () => {
    const logger = createMockLogger();
    const inserted: Array<Record<string, unknown>> = [];
    const hook = {
      id: '33333333-3333-4333-8333-333333333333',
      url: 'https://93.184.216.34/hook',
      events: ['extraction.completed'],
      secret: 'whsec_worker_test_secret',
      active: true,
    };
    const fakeClient = {
      from(table: string) {
        if (table === 'webhooks') {
          return {
            select: () => ({
              eq: () => ({
                eq: async () => ({ data: [hook], error: null }),
              }),
            }),
          };
        }
        return {
          insert: async (row: Record<string, unknown>) => {
            inserted.push(row);
            return { data: null, error: null };
          },
        };
      },
    };

    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response('ok', { status: 200 });
    }) as typeof fetch;

    const dispatch = createSupabaseWebhookDispatcher(fakeClient as never, logger, fakeFetch);
    assert.ok(dispatch);
    await dispatch('extraction.completed', {
      userId: 'user-1',
      extractionId: 'ext-9',
      url: 'https://example.com',
      status: 'done',
      title: 'Example',
      error: null,
    });

    assert.equal(capturedUrl, 'https://93.184.216.34/hook');
    const headers = (capturedInit?.headers ?? {}) as Record<string, string>;
    const body = String(capturedInit?.body ?? '');
    const expected = `sha256=${createHmac('sha256', 'whsec_worker_test_secret')
      .update(`${headers['X-TokenLift-Timestamp']}.${body}`)
      .digest('hex')}`;
    assert.equal(headers['X-TokenLift-Signature'], expected);
    assert.equal(headers['X-TokenLift-Event'], 'extraction.completed');
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].status, 'delivered');
    assert.equal(inserted[0].webhook_id, hook.id);
    assert.equal(inserted[0].attempts, 1);
  });
});
