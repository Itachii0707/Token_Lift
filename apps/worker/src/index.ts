import { createClient } from '@supabase/supabase-js';
import { runExtractionPipeline, type ExtractionProgressEvent, type ViewportKind } from '@tokenlift/extractor';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';

export interface ExtractionJobData {
  extractionId: string;
  userId: string;
  url: string;
  viewports: ViewportKind[];
}

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const MAX_PAGES = Number(process.env.EXTRACTION_MAX_PAGES || '5');
const JOB_TIMEOUT_MS = Number(process.env.EXTRACTION_TIMEOUT_MS || '180000');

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
  const { extractionId, userId, url, viewports } = job.data;

  await emitProgress({
    extractionId,
    status: 'running',
    step: 'Starting extraction',
    progress: 5,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Job exceeded timeout')), JOB_TIMEOUT_MS);

  try {
    const result = await Promise.race([
      runExtractionPipeline(
        url,
        viewports,
        async (step, progress) => {
          await emitProgress({ extractionId, status: 'running', step, progress });
        },
        MAX_PAGES
      ),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () => reject(controller.signal.reason));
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
  concurrency: 2,
});

worker.on('ready', async () => {
  console.log('[tokenlift-worker] Ready and listening on extraction-jobs');
  await recoverOrphanedExtractions();
});

worker.on('failed', (job, err) => {
  console.error(`[tokenlift-worker] Job ${job?.id} failed:`, err.message);
});

const shutdown = async () => {
  await worker.close();
  await connection.quit();
  await publisher.quit();
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
