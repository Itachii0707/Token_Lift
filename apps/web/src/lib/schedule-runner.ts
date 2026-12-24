import {
  listDueSchedules,
  markScheduleRun,
  type ScheduleRecord,
} from './automation-store';
import { getLocalExtraction, rescanLocalExtraction, type LocalExtractionRecord } from './extractions-store';
import { checkRouteRateLimit } from './queue';

export interface ScheduleRunResult {
  scheduleId: string;
  extractionId: string;
  status: 'rescheduled' | 'skipped' | 'rate_limited';
  reason?: string;
}

export interface ScheduleRunnerDeps {
  now?: Date;
  listDue: (now: Date) => ScheduleRecord[];
  getExtraction: (id: string) => LocalExtractionRecord | null;
  rescan: (
    existing: LocalExtractionRecord,
    userId: string,
    options?: { maxPages?: number; forceSafeMode?: boolean }
  ) => void;
  markRun: (id: string, now: Date) => void;
  rateLimit: (key: string, max: number, windowSeconds: number) => Promise<{ allowed: boolean }>;
}

const defaultDeps: ScheduleRunnerDeps = {
  listDue: listDueSchedules,
  getExtraction: getLocalExtraction,
  rescan: rescanLocalExtraction,
  markRun: markScheduleRun,
  rateLimit: (key, max, windowSeconds) => checkRouteRateLimit('scheduled-rescan', key, max, windowSeconds),
};

/**
 * Processes every enabled schedule whose next_run_at has elapsed.
 * Each schedule advances even when the target was deleted, so a broken schedule cannot
 * spin forever and starve healthy ones.
 */
export async function runDueSchedules(overrides: Partial<ScheduleRunnerDeps> = {}): Promise<{
  now: string;
  processed: number;
  results: ScheduleRunResult[];
}> {
  const deps: ScheduleRunnerDeps = { ...defaultDeps, ...overrides };
  const now = overrides.now ?? new Date();
  const due = deps.listDue(now);
  const results: ScheduleRunResult[] = [];

  for (const schedule of due) {
    const existing = deps.getExtraction(schedule.extraction_id);
    if (!existing) {
      deps.markRun(schedule.id, now);
      results.push({
        scheduleId: schedule.id,
        extractionId: schedule.extraction_id,
        status: 'skipped',
        reason: 'Extraction no longer exists.',
      });
      continue;
    }
    if (existing.user_id && existing.user_id !== schedule.user_id) {
      deps.markRun(schedule.id, now);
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
    deps.markRun(schedule.id, now);
    results.push({
      scheduleId: schedule.id,
      extractionId: schedule.extraction_id,
      status: 'rescheduled',
    });
  }

  return { now: now.toISOString(), processed: results.length, results };
}
