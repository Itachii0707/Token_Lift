import { createClient } from '@supabase/supabase-js';
import { runExtractionPipeline } from '@tokenlift/extractor';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import { validateWorkerEnv } from './env.js';
import { logger, reportError } from './logger.js';
import {
  createShutdownHandler,
  createSupabaseWebhookDispatcher,
  processExtractionJob,
  recoverOrphanedExtractions,
  subscribeWorkerCancellations,
  type ExtractionJobData,
  type MinimalSupabase,
} from './worker-core.js';

const env = validateWorkerEnv(process.env, (msg) => logger.warn(msg));

const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
const publisher = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
const cancelSubscriber = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });

// Cross-instance cancellation: web SSE disconnects publish here; this worker
// aborts the matching in-flight pipeline AbortController.
void subscribeWorkerCancellations(cancelSubscriber).catch((err) => {
  logger.warn('Failed to subscribe to extraction cancellations', {
    error: err instanceof Error ? err.message : String(err),
  });
});

const supabase =
  env.supabaseUrl && env.supabaseServiceRoleKey
    ? (createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }) as unknown as MinimalSupabase)
    : null;

async function processJob(job: Job<ExtractionJobData>): Promise<void> {
  return processExtractionJob(job, {
    publisher,
    supabase,
    runPipeline: async (url, viewports, onProgress, maxPages, options) =>
      (await runExtractionPipeline(url, viewports, onProgress, maxPages, options)) as never,
    logger,
    maxPagesDefault: env.maxPages,
    jobTimeoutMs: env.jobTimeoutMs,
    heartbeatMs: env.heartbeatMs,
    onJobFinished: createSupabaseWebhookDispatcher(supabase, logger),
  });
}

const worker = new Worker<ExtractionJobData>('extraction-jobs', processJob, {
  connection,
  concurrency: env.workerConcurrency,
});

let orphanRecoveryRunning = false;
async function safeRecoverOrphanedExtractions(): Promise<void> {
  if (orphanRecoveryRunning) return;
  orphanRecoveryRunning = true;
  try {
    await recoverOrphanedExtractions({
      supabase,
      orphanAgeMs: env.orphanAgeMs,
      logger,
    });
  } finally {
    orphanRecoveryRunning = false;
  }
}

const orphanTimer = setInterval(() => {
  void safeRecoverOrphanedExtractions();
}, env.orphanRecoveryIntervalMs);
orphanTimer.unref();

worker.on('ready', async () => {
  logger.info('Worker ready and listening on extraction-jobs', {
    concurrency: env.workerConcurrency,
    timeoutMs: env.jobTimeoutMs,
  });
  await safeRecoverOrphanedExtractions();
});

worker.on('error', (err) => {
  void reportError(err, { event: 'worker_error' });
});

worker.on('failed', (job, err) => {
  void reportError(err, {
    event: 'job_failed',
    jobId: job?.id,
    extractionId: job?.data?.extractionId,
    requestId: job?.data?.requestId,
  });
});

const shutdown = createShutdownHandler({
  closeWorker: () => worker.close(),
  quitConnections: () =>
    Promise.allSettled([connection.quit(), publisher.quit(), cancelSubscriber.quit()]),
  clearTimers: () => clearInterval(orphanTimer),
  logger,
});

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
