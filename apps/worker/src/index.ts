import { createClient } from '@supabase/supabase-js';
import { runExtractionPipeline, type BrowserExtractionOptions, type ExtractionProgressEvent, type ViewportKind } from '@tokenlift/extractor';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';

export interface ExtractionJobData {
  extractionId: string;
  userId: string;
  url: string;
  viewports: ViewportKind[];
  maxPages?: number;
  safeMode?: boolean;
  browserOptions?: BrowserExtractionOptions;
}

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
if (!/^rediss?:\/\//i.test(REDIS_URL)) {
  throw new Error('REDIS_URL must start with redis:// or rediss://');
}
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function parseIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    console.warn(`[tokenlift-worker] Ignoring non-numeric ${name}=${raw}; using ${fallback}`);
    return fallback;
  }
  const clamped = Math.min(max, Math.max(min, Math.floor(parsed)));
  if (clamped !== parsed) {
    console.warn(`[tokenlift-worker] Clamped ${name}=${raw} to ${clamped} (allowed ${min}-${max})`);
  }
  return clamped;
}

const MAX_PAGES = parseIntEnv('EXTRACTION_MAX_PAGES', 5, 1, 10);
const JOB_TIMEOUT_MS = parseIntEnv('EXTRACTION_TIMEOUT_MS', 180_000, 5_000, 900_000);
const WORKER_CONCURRENCY = parseIntEnv('WORKER_CONCURRENCY', 2, 1, 16);
const HEARTBEAT_MS = parseIntEnv('WORKER_HEARTBEAT_MS', 30_000, 5_000, 300_000);
const ORPHAN_RECOVERY_INTERVAL_MS = parseIntEnv('ORPHAN_RECOVERY_INTERVAL_MS', 300_000, 30_000, 3_600_000);

const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
const publisher = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });

const supabase =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

async function emitProgress(event: ExtractionProgressEvent): Promise<void> {
  await publisher.publish(`extraction:${event.extractionId}`, JSON.stringify(event)).catch(() => {});
  if (supabase) {
    const { error: dbError } = await supabase
      .from('extractions')
      .update({
        status: event.status,
        step: event.step,
        error: event.error ?? null,
      })
      .eq('id', event.extractionId);
    if (dbError) {
      // Supabase progress updates are best-effort; a transient DB error must not
      // fail the entire extraction job. The SSE events route falls back to polling
      // the DB, so a missed progress write is self-healing on the next poll.
      console.error(
        `[tokenlift-worker] Supabase progress update failed for extraction ${event.extractionId}: ${dbError.message}`,
      );
    }
  }
}

function toPlainLanguageError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/timeout/i.test(msg)) return 'The website took too long to respond and timed out.';
  if (/cloudflare|bot|captcha|access denied|403|429/i.test(msg)) return msg;
  if (/private network|blocked|resolve domain|dns/i.test(msg)) return msg;
  if (/net::ERR_NAME_NOT_RESOLVED/i.test(msg)) return 'Could not resolve that website address.';
  if (/net::ERR_CONNECTION_REFUSED/i.test(msg)) return 'The website refused the connection.';
  return `Extraction failed: ${msg.slice(0, 180)}`;
}

async function processJob(job: Job<ExtractionJobData>): Promise<void> {
  const { extractionId, userId, url, viewports, maxPages, safeMode, browserOptions } = job.data;

  await emitProgress({
    extractionId,
    status: 'running',
    step: 'Starting extraction',
    progress: 5,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Job exceeded timeout')), JOB_TIMEOUT_MS);

  let lastStep = 'Starting extraction';
  let lastProgress = 5;
  // Heartbeat updates updated_at (via the Supabase trigger) and keeps SSE clients
  // informed so orphan recovery never mistakes a long extraction for a dead worker.
  const heartbeat = setInterval(() => {
    void emitProgress({
      extractionId,
      status: 'running',
      step: lastStep,
      progress: lastProgress,
    });
  }, HEARTBEAT_MS);

  try {
    const result = await Promise.race([
      runExtractionPipeline(
        url,
        viewports,
        async (step, progress) => {
          lastStep = step;
          lastProgress = progress;
          await job.updateProgress(progress).catch(() => {});
          await emitProgress({ extractionId, status: 'running', step, progress });
        },
        Math.min(10, Math.max(1, maxPages ?? MAX_PAGES)),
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
    if (supabase && result.desktopScreenshot) {
      const storagePath = `${userId}/${extractionId}/desktop.png`;
      const { error: uploadError } = await supabase.storage
        .from('screenshots')
        .upload(storagePath, result.desktopScreenshot, {
          contentType: 'image/png',
          upsert: true,
        });
      if (!uploadError) {
        screenshotPath = storagePath;
      }
    }
    if (supabase && result.mobileScreenshot) {
      await supabase.storage
        .from('screenshots')
        .upload(`${userId}/${extractionId}/mobile.png`, result.mobileScreenshot, {
          contentType: 'image/png',
          upsert: true,
        })
        .catch(() => {});
    }

    if (supabase) {
      const { error: updateError } = await supabase
        .from('extractions')
        .update({
          status: 'done',
          step: 'Completed',
          error: null,
          title: result.tokens.meta.title,
          screenshot_url: screenshotPath,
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

    await emitProgress({
      extractionId,
      status: 'done',
      step: 'Completed',
      progress: 100,
    });
  } catch (err) {
    const friendlyError = toPlainLanguageError(err);
    const isTimeout = /timeout|exceeded timeout/i.test(friendlyError);
    await emitProgress({
      extractionId,
      status: 'failed',
      step: 'Failed',
      progress: 100,
      error: friendlyError,
    });
    // Do not re-throw timeout errors — BullMQ would retry and loop forever on
    // large sites that consistently exceed the timeout. The UI already offers
    // a "Try again" button for manual retry.
    if (!isTimeout) {
      throw err;
    }
  } finally {
    clearTimeout(timer);
    clearInterval(heartbeat);
  }
}

async function recoverOrphanedExtractions(): Promise<void> {
  if (!supabase) return;
  const ORPHAN_AGE_MS = Number(process.env.ORPHAN_EXTRACTION_AGE_MS || '900000'); // 15 min default
  const cutoff = new Date(Date.now() - ORPHAN_AGE_MS).toISOString();
  const { data: orphans, error } = await supabase
    .from('extractions')
    .select('id, url, status, step, updated_at')
    .eq('status', 'running')
    .lt('updated_at', cutoff);
  if (error) {
    console.error(`[tokenlift-worker] Orphan recovery query failed: ${error.message}`);
    return;
  }
  for (const row of orphans ?? []) {
    const { error: updateError } = await supabase
      .from('extractions')
      .update({
        status: 'failed',
        step: 'Orphaned (worker unavailable)',
        error: 'Extraction was interrupted and could not complete. Please retry.',
      })
      .eq('id', row.id);
    if (updateError) {
      console.error(`[tokenlift-worker] Failed to mark orphan ${row.id} as failed: ${updateError.message}`);
    } else {
      console.log(`[tokenlift-worker] Marked orphaned extraction ${row.id} (${row.url}) as failed`);
    }
  }
}

const worker = new Worker<ExtractionJobData>('extraction-jobs', processJob, {
  connection,
  concurrency: WORKER_CONCURRENCY,
});

let orphanRecoveryRunning = false;
async function safeRecoverOrphanedExtractions(): Promise<void> {
  if (orphanRecoveryRunning) return;
  orphanRecoveryRunning = true;
  try {
    await recoverOrphanedExtractions();
  } finally {
    orphanRecoveryRunning = false;
  }
}

const orphanTimer = setInterval(() => {
  void safeRecoverOrphanedExtractions();
}, ORPHAN_RECOVERY_INTERVAL_MS);
orphanTimer.unref();

worker.on('ready', async () => {
  console.log(
    `[tokenlift-worker] Ready and listening on extraction-jobs (concurrency=${WORKER_CONCURRENCY}, timeout=${JOB_TIMEOUT_MS}ms)`
  );
  await safeRecoverOrphanedExtractions();
});

worker.on('error', (err) => {
  console.error('[tokenlift-worker] Worker error:', err.message);
});

worker.on('failed', (job, err) => {
  console.error(`[tokenlift-worker] Job ${job?.id} failed:`, err.message);
});

let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[tokenlift-worker] ${signal} received; draining active jobs...`);
  const forceExit = setTimeout(() => {
    console.error('[tokenlift-worker] Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, 15_000);
  forceExit.unref();
  clearInterval(orphanTimer);
  try {
    await worker.close();
    await Promise.allSettled([connection.quit(), publisher.quit()]);
  } catch (err) {
    console.error('[tokenlift-worker] Error while shutting down:', err);
  } finally {
    clearTimeout(forceExit);
    process.exit(0);
  }
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
