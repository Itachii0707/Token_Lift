import {
  listDueSchedulesAsync,
  markScheduleRunAsync,
  type ScheduleRecord,
} from './automation-store';
import { getLocalExtraction, rescanLocalExtraction, type LocalExtractionRecord } from './extractions-store';
import { parseExtractionViewports } from './extraction-repository';
import { checkRouteRateLimit, enqueueExtractionJob } from './queue';
import { createSupabaseAdminClient } from './supabase/admin';

export interface ScheduleRunResult {
  scheduleId: string;
  extractionId: string;
  status: 'rescheduled' | 'skipped' | 'rate_limited';
  reason?: string;
}

export interface ScheduleRunnerDeps {
  now?: Date;
  listDue: (now: Date) => ScheduleRecord[] | Promise<ScheduleRecord[]>;
  getExtraction: (id: string) => LocalExtractionRecord | null;
  rescan: (
    existing: LocalExtractionRecord,
    userId: string,
    options?: { maxPages?: number; forceSafeMode?: boolean }
  ) => void;
  markRun: (id: string, now: Date) => void | Promise<void>;
  rateLimit: (key: string, max: number, windowSeconds: number) => Promise<{ allowed: boolean }>;
  /** Hosted (Supabase) fallback when no local extraction exists. Returns true if queued. */
  hostedRescan?: (schedule: ScheduleRecord) => Promise<boolean>;
}

type AdminClient = NonNullable<ReturnType<typeof createSupabaseAdminClient>>;

/**
 * Re-queues a Supabase-hosted extraction for a due schedule: verifies the row
 * belongs to the schedule owner, flips it back to queued, and enqueues a fresh
 * BullMQ job (unique jobId so rescans don't dedupe against the completed job).
 * Restores the previous status if enqueueing fails.
 */
export async function rescanHostedExtraction(
  schedule: ScheduleRecord,
  clientOverride?: AdminClient | null
): Promise<boolean> {
  const admin = clientOverride === null ? null : (clientOverride ?? createSupabaseAdminClient());
  if (!admin) return false;
  try {
    const { data: row, error } = await admin
      .from('extractions')
      .select('*')
      .eq('id', schedule.extraction_id)
      .single();
    if (error || !row) return false;
    if (String(row.user_id) !== schedule.user_id) return false;

    const previousStatus = typeof row.status === 'string' ? row.status : 'done';
    const { error: updateError } = await admin
      .from('extractions')
      .update({ status: 'queued', step: 'Queued', error: null })
      .eq('id', schedule.extraction_id);
    if (updateError) return false;

    try {
      await enqueueExtractionJob({
        extractionId: schedule.extraction_id,
        userId: schedule.user_id,
        url: typeof row.url === 'string' && row.url ? row.url : schedule.url,
        viewports: parseExtractionViewports(row.viewports),
        maxPages: schedule.max_pages ?? 4,
        jobId: `${schedule.extraction_id}-rescan-${Date.now()}`,
      });
      return true;
    } catch {
      await Promise.resolve(
        admin.from('extractions').update({ status: previousStatus }).eq('id', schedule.extraction_id)
      ).catch(() => {});
      return false;
    }
  } catch {
    return false;
  }
}

const defaultDeps: ScheduleRunnerDeps = {
  listDue: (now) => listDueSchedulesAsync(now),
  getExtraction: getLocalExtraction,
  rescan: rescanLocalExtraction,
  markRun: (id, now) => markScheduleRunAsync(id, now),
  rateLimit: (key, max, windowSeconds) => checkRouteRateLimit('scheduled-rescan', key, max, windowSeconds),
  hostedRescan: (schedule) => rescanHostedExtraction(schedule),
};

/**
 * Processes every enabled schedule whose next_run_at has elapsed.
 * Local extractions re-scan in-process; Supabase-hosted ones are re-queued to
 * the worker. Each schedule advances even when the target was deleted, so a
 * broken schedule cannot spin forever and starve healthy ones.
 */
export async function runDueSchedules(overrides: Partial<ScheduleRunnerDeps> = {}): Promise<{
  now: string;
  processed: number;
  results: ScheduleRunResult[];
}> {
  const deps: ScheduleRunnerDeps = { ...defaultDeps, ...overrides };
  const now = overrides.now ?? new Date();
  const due = await deps.listDue(now);
  const results: ScheduleRunResult[] = [];

  for (const schedule of due) {
    const existing = deps.getExtraction(schedule.extraction_id);
    if (!existing) {
      // No local record: try the hosted (Supabase) extraction this schedule owns.
      const rate = await deps.rateLimit(schedule.user_id, 60, 3600);
      if (!rate.allowed) {
        results.push({
          scheduleId: schedule.id,
          extractionId: schedule.extraction_id,
          status: 'rate_limited',
          reason: 'Hourly scheduled rescan limit reached.',
        });
        continue;
      }
      const hosted = deps.hostedRescan
        ? await deps.hostedRescan(schedule).catch(() => false)
        : false;
      await deps.markRun(schedule.id, now);
      results.push(
        hosted
          ? { scheduleId: schedule.id, extractionId: schedule.extraction_id, status: 'rescheduled' }
          : {
              scheduleId: schedule.id,
              extractionId: schedule.extraction_id,
              status: 'skipped',
              reason: 'Extraction no longer exists.',
            }
      );
      continue;
    }
    if (existing.user_id && existing.user_id !== schedule.user_id) {
      await deps.markRun(schedule.id, now);
      results.push({
        scheduleId: schedule.id,
        extractionId: schedule.extraction_id,
        status: 'skipped',
        reason: 'Schedule owner does not match extraction owner.',
      });
      continue;
    }
    const rate = await deps.rateLimit(schedule.user_id, 60, 3600);
    if (!rate.allowed) {
      results.push({
        scheduleId: schedule.id,
        extractionId: schedule.extraction_id,
        status: 'rate_limited',
        reason: 'Hourly scheduled rescan limit reached.',
      });
      continue;
    }
    deps.rescan(existing, schedule.user_id, {
      maxPages: schedule.max_pages ?? undefined,
    });
    await deps.markRun(schedule.id, now);
    results.push({
      scheduleId: schedule.id,
      extractionId: schedule.extraction_id,
      status: 'rescheduled',
    });
  }

  return { now: now.toISOString(), processed: results.length, results };
}
