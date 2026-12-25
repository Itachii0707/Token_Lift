import { createHmac } from 'node:crypto';
import { assertSafePublicDestination } from '@tokenlift/extractor';
import type {
  BrowserExtractionOptions,
  ExtractionProgressEvent,
  ViewportKind,
} from '@tokenlift/extractor';

export interface ExtractionJobData {
  extractionId: string;
  userId: string;
  url: string;
  viewports: ViewportKind[];
  maxPages?: number;
  safeMode?: boolean;
  browserOptions?: BrowserExtractionOptions;
  requestId?: string;
}

export interface ProgressPublisher {
  publish(channel: string, message: string): Promise<unknown>;
}

export const EXTRACTION_CANCEL_CHANNEL = 'tokenlift:cancel';

const activeWorkerControllers = new Map<string, AbortController>();

/** Aborts a locally running extraction (cross-instance cancel via Redis pub/sub). */
export function abortWorkerExtraction(extractionId: string): boolean {
  const controller = activeWorkerControllers.get(extractionId);
  if (!controller || controller.signal.aborted) return false;
  controller.abort(new Error('Extraction cancelled by client.'));
  return true;
}

export interface CancelSubscriber {
  subscribe(channel: string): Promise<unknown>;
  on(event: 'message', listener: (channel: string, message: string) => void): unknown;
}

/** Subscribes to cross-instance cancellation requests for this worker. */
export async function subscribeWorkerCancellations(subscriber: CancelSubscriber): Promise<void> {
  subscriber.on('message', (_channel, raw) => {
    try {
      const parsed = JSON.parse(raw) as { id?: unknown };
      if (typeof parsed?.id === 'string') abortWorkerExtraction(parsed.id);
    } catch {
      // Ignore malformed cancel messages
    }
  });
  await subscriber.subscribe(EXTRACTION_CANCEL_CHANNEL);
}

export interface MinimalSupabase {
  from(table: string): {
    update(values: Record<string, unknown>): {
      eq(col: string, val: string): PromiseLike<{ error: { message: string } | null }>;
    };
    select(columns: string): {
      eq(col: string, val: string): {
        lt(col2: string, val2: string): PromiseLike<{
          data: Array<{ id: string; url?: string; status?: string; step?: string; updated_at?: string }> | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        body: Buffer | Uint8Array,
        options: { contentType: string; upsert: boolean }
      ): PromiseLike<{ error: { message: string } | null }>;
    };
  };
}

export interface WorkerLogger {
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}

export interface PipelineResult {
  desktopScreenshot?: Buffer | Uint8Array | null;
  tabletScreenshot?: Buffer | Uint8Array | null;
  mobileScreenshot?: Buffer | Uint8Array | null;
  tokens: { meta: { title?: string | null; pagesScanned?: number | null } & Record<string, unknown> } & Record<string, unknown>;
  markdown: string;
  figma: unknown;
  icons: unknown;
}

export type RunPipelineFn = (
  url: string,
  viewports: ViewportKind[],
  onProgress: (step: string, progress: number) => Promise<void>,
  maxPages: number,
  options: { forceSafeMode?: boolean; browserOptions?: BrowserExtractionOptions; signal: AbortSignal }
) => Promise<PipelineResult>;

export function toPlainLanguageError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/timeout/i.test(msg)) return 'The website took too long to respond and timed out.';
  if (/cloudflare|bot|captcha|access denied|403|429/i.test(msg)) return msg;
  if (/private network|blocked|resolve domain|dns/i.test(msg)) return msg;
  if (/net::ERR_NAME_NOT_RESOLVED/i.test(msg)) return 'Could not resolve that website address.';
  if (/net::ERR_CONNECTION_REFUSED/i.test(msg)) return 'The website refused the connection.';
  return `Extraction failed: ${msg.slice(0, 180)}`;
}

export async function emitProgressEvent(
  event: ExtractionProgressEvent,
  deps: { publisher: ProgressPublisher; supabase: MinimalSupabase | null; logger: WorkerLogger; requestId?: string }
): Promise<void> {
  await deps.publisher.publish(`extraction:${event.extractionId}`, JSON.stringify(event)).catch(() => {});
  if (deps.supabase) {
    const { error: dbError } = await deps.supabase
      .from('extractions')
      .update({
        status: event.status,
        step: event.step,
        error: event.error ?? null,
      })
      .eq('id', event.extractionId);
    if (dbError) {
      deps.logger.error('Supabase progress update failed', {
        extractionId: event.extractionId,
        requestId: deps.requestId,
        error: dbError.message,
      });
    }
  }
}

export interface JobFinishedNotification {
  userId: string;
  extractionId: string;
  url: string;
  status: string;
  title?: string | null;
  error?: string | null;
}

export interface ProcessJobDeps {
  publisher: ProgressPublisher;
  supabase: MinimalSupabase | null;
  runPipeline: RunPipelineFn;
  logger: WorkerLogger;
  maxPagesDefault: number;
  jobTimeoutMs: number;
  heartbeatMs: number;
  /** Hosted webhook dispatch (Supabase webhooks table) fired on completion/failure. */
  onJobFinished?: (
    event: 'extraction.completed' | 'extraction.failed',
    data: JobFinishedNotification
  ) => Promise<void>;
}

export interface JobLike {
  id?: string;
  data: ExtractionJobData;
  updateProgress(progress: number): Promise<unknown>;
}

export async function processExtractionJob(job: JobLike, deps: ProcessJobDeps): Promise<void> {
  const { extractionId, userId, url, viewports, maxPages, safeMode, browserOptions, requestId } = job.data;

  const emit = (event: ExtractionProgressEvent) =>
    emitProgressEvent(event, {
      publisher: deps.publisher,
      supabase: deps.supabase,
      logger: deps.logger,
      requestId,
    });

  await emit({
    extractionId,
    status: 'running',
    step: 'Starting extraction',
    progress: 5,
  });

  const controller = new AbortController();
  activeWorkerControllers.set(extractionId, controller);
  const timer = setTimeout(() => controller.abort(new Error('Job exceeded timeout')), deps.jobTimeoutMs);

  let lastStep = 'Starting extraction';
  let lastProgress = 5;
  const heartbeat = setInterval(() => {
    void emit({
      extractionId,
      status: 'running',
      step: lastStep,
      progress: lastProgress,
    });
  }, deps.heartbeatMs);

  try {
    const result = await Promise.race([
      deps.runPipeline(
        url,
        viewports,
        async (step, progress) => {
          lastStep = step;
          lastProgress = progress;
          await job.updateProgress(progress).catch(() => {});
          await emit({ extractionId, status: 'running', step, progress });
        },
        Math.min(10, Math.max(1, maxPages ?? deps.maxPagesDefault)),
        { forceSafeMode: safeMode, browserOptions, signal: controller.signal }
      ),
      new Promise<never>((_, reject) => {
        if (controller.signal.aborted) {
          reject(controller.signal.reason);
          return;
        }
        controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
          once: true,
        });
      }),
    ]);

    let screenshotPath: string | null = null;
    if (deps.supabase && result.desktopScreenshot) {
      const storagePath = `${userId}/${extractionId}/desktop.png`;
      const { error: uploadError } = await deps.supabase.storage
        .from('screenshots')
        .upload(storagePath, result.desktopScreenshot, {
          contentType: 'image/png',
          upsert: true,
        });
      if (!uploadError) {
        screenshotPath = storagePath;
      }
    }
    let tabletScreenshotPath: string | null = null;
    if (deps.supabase && result.tabletScreenshot) {
      try {
        const tabletPath = `${userId}/${extractionId}/tablet.png`;
        const { error: tabletUploadError } = await deps.supabase.storage
          .from('screenshots')
          .upload(tabletPath, result.tabletScreenshot, {
            contentType: 'image/png',
            upsert: true,
          });
        if (!tabletUploadError) {
          tabletScreenshotPath = tabletPath;
        }
      } catch {
        // Tablet screenshot upload is best-effort
      }
    }
    if (deps.supabase && result.mobileScreenshot) {
      try {
        await deps.supabase.storage
          .from('screenshots')
          .upload(`${userId}/${extractionId}/mobile.png`, result.mobileScreenshot, {
            contentType: 'image/png',
            upsert: true,
          });
      } catch {
        // Mobile screenshot upload is best-effort
      }
    }

    if (deps.supabase) {
      const { error: updateError } = await deps.supabase
        .from('extractions')
        .update({
          status: 'done',
          step: 'Completed',
          error: null,
          title: result.tokens.meta.title,
          screenshot_url: screenshotPath,
          tablet_screenshot_url: tabletScreenshotPath,
          tokens: result.tokens,
          markdown: result.markdown,
          figma: result.figma,
          icons: result.icons,
          pages_scanned: result.tokens.meta.pagesScanned,
        })
        .eq('id', extractionId);

      if (updateError) {
        throw new Error(`Database update failed: ${updateError.message}`);
      }
    }

    await emit({
      extractionId,
      status: 'done',
      step: 'Completed',
      progress: 100,
    });
    deps.logger.info('Extraction job completed', {
      jobId: job.id,
      extractionId,
      requestId,
      url,
    });
    try {
      await deps.onJobFinished?.('extraction.completed', {
        userId,
        extractionId,
        url,
        status: 'done',
        title: result.tokens.meta.title ?? null,
        error: null,
      });
    } catch {
      // Webhook dispatch must never fail a completed extraction.
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const friendlyError = toPlainLanguageError(err);
    const isTimeout = /timeout|timed out|exceeded timeout/i.test(rawMsg) || /timed out/i.test(friendlyError);
    await emit({
      extractionId,
      status: 'failed',
      step: 'Failed',
      progress: 100,
      error: friendlyError,
    });
    deps.logger.warn('Extraction job failed', {
      jobId: job.id,
      extractionId,
      requestId,
      url,
      isTimeout,
      error: friendlyError,
    });
    try {
      await deps.onJobFinished?.('extraction.failed', {
        userId,
        extractionId,
        url,
        status: 'failed',
        error: friendlyError,
      });
    } catch {
      // Webhook dispatch must never mask the original job error.
    }
    // Do not re-throw timeout errors — BullMQ would retry and loop forever on
    // large sites that consistently exceed the timeout.
    if (!isTimeout) {
      throw err;
    }
  } finally {
    activeWorkerControllers.delete(extractionId);
    clearTimeout(timer);
    clearInterval(heartbeat);
  }
}

export async function recoverOrphanedExtractions(deps: {
  supabase: MinimalSupabase | null;
  orphanAgeMs: number;
  logger: WorkerLogger;
}): Promise<number> {
  if (!deps.supabase) return 0;
  const cutoff = new Date(Date.now() - deps.orphanAgeMs).toISOString();
  const { data: orphans, error } = await deps.supabase
    .from('extractions')
    .select('id, url, status, step, updated_at')
    .eq('status', 'running')
    .lt('updated_at', cutoff);
  if (error) {
    deps.logger.error('Orphan recovery query failed', { error: error.message });
    return 0;
  }
  let recovered = 0;
  for (const row of orphans ?? []) {
    const { error: updateError } = await deps.supabase
      .from('extractions')
      .update({
        status: 'failed',
        step: 'Orphaned (worker unavailable)',
        error: 'Extraction was interrupted and could not complete. Please retry.',
      })
      .eq('id', row.id);
    if (updateError) {
      deps.logger.error('Failed to mark orphaned extraction as failed', {
        extractionId: row.id,
        error: updateError.message,
      });
    } else {
      recovered += 1;
      deps.logger.info('Marked orphaned extraction as failed', {
        extractionId: row.id,
        url: row.url,
      });
    }
  }
  return recovered;
}

export function createShutdownHandler(deps: {
  closeWorker: () => Promise<unknown>;
  quitConnections: () => Promise<unknown>;
  clearTimers: () => void;
  logger: WorkerLogger;
  exit?: (code: number) => void;
  timeoutMs?: number;
}): (signal: string) => Promise<void> {
  let shuttingDown = false;
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const timeoutMs = deps.timeoutMs ?? 15_000;

  return async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    deps.logger.info('Shutdown signal received; draining active jobs', { signal });
    const forceExit = setTimeout(() => {
      deps.logger.error('Graceful shutdown timed out; forcing exit', { signal });
      exit(1);
    }, timeoutMs);
    forceExit.unref?.();
    deps.clearTimers();
    try {
      await deps.closeWorker();
      await deps.quitConnections();
    } catch (err) {
      deps.logger.error('Error while shutting down', {
        signal,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      clearTimeout(forceExit);
      exit(0);
    }
  };
}

// ---------------------------------------------------------------------------
// Hosted webhook dispatch: delivers signed webhooks registered in the
// Supabase `webhooks` table when a queued job finishes (the web process is
// not involved, so worker-completed extractions notify receivers too).
// ---------------------------------------------------------------------------

interface HostedWebhookRow {
  id: string;
  url: string;
  events: string[] | null;
  secret: string;
  active: boolean;
}

interface HostedWebhookClient {
  from(table: string): {
    select(columns?: string): {
      eq(column: string, value: unknown): {
        eq(column: string, value: unknown): PromiseLike<{
          data: Array<Record<string, unknown>> | null;
          error: { message: string } | null;
        }>;
      };
    };
    insert(values: Record<string, unknown>): Promise<unknown>;
  };
}

export function createSupabaseWebhookDispatcher(
  supabase: MinimalSupabase | null,
  logger: WorkerLogger,
  fetchImpl: typeof fetch = fetch
): ProcessJobDeps['onJobFinished'] | undefined {
  if (!supabase) return undefined;
  const client = supabase as unknown as HostedWebhookClient;

  return async (event, data) => {
    try {
      const { data: rows, error } = await client
        .from('webhooks')
        .select('*')
        .eq('user_id', data.userId)
        .eq('active', true);
      if (error || !rows) return;
      const hooks = (rows as unknown as HostedWebhookRow[]).filter(
        (hook) =>
          hook.active &&
          (Array.isArray(hook.events) ? hook.events.includes('*') || hook.events.includes(event) : true)
      );

      for (const hook of hooks) {
        const timestamp = String(Math.floor(Date.now() / 1000));
        const body = JSON.stringify({
          event,
          timestamp: new Date(Number(timestamp) * 1000).toISOString(),
          data: {
            extractionId: data.extractionId,
            url: data.url,
            status: data.status,
            title: data.title ?? null,
            error: data.error ?? null,
          },
        });
        const signature = `sha256=${createHmac('sha256', hook.secret).update(`${timestamp}.${body}`).digest('hex')}`;

        let statusCode: number | null = null;
        let deliveryError: string | null = null;
        let attempts = 0;
        try {
          const safe = await assertSafePublicDestination(hook.url);
          for (let attempt = 1; attempt <= 3; attempt++) {
            attempts = attempt;
            try {
              const res = await fetchImpl(safe.url.toString(), {
                method: 'POST',
                redirect: 'error',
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
              });
              statusCode = res.status;
              if (res.ok) {
                deliveryError = null;
                break;
              }
              deliveryError = `Webhook endpoint responded with HTTP ${res.status}`;
            } catch (err) {
              statusCode = null;
              deliveryError = err instanceof Error ? err.message : 'Webhook delivery failed.';
            }
            if (attempt < 3) {
              await new Promise((r) => setTimeout(r, 500 * 2 ** (attempt - 1)));
            }
          }
        } catch (err) {
          deliveryError = `Blocked webhook destination: ${err instanceof Error ? err.message : 'unsafe URL'}`;
          attempts = Math.max(1, attempts);
        }

        const delivered = deliveryError === null;
        await client
          .from('webhook_deliveries')
          .insert({
            webhook_id: hook.id,
            event,
            url: hook.url,
            status: delivered ? 'delivered' : attempts >= 3 ? 'dead_letter' : 'failed',
            status_code: statusCode,
            error: deliveryError,
            attempts,
          })
          .catch(() => {});
        if (!delivered) {
          logger.warn('Hosted webhook delivery failed', {
            extractionId: data.extractionId,
            webhookId: hook.id,
            attempts,
            error: deliveryError,
          });
        }
      }
    } catch (err) {
      logger.warn('Hosted webhook dispatch failed', {
        extractionId: data.extractionId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
}
