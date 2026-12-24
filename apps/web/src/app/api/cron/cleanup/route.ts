import { NextResponse } from 'next/server';
import { pruneWebhookDeliveries } from '@/lib/automation-store';
import { backupSqliteNow } from '@/lib/backup';
import { verifyCronRequest } from '@/lib/cron-auth';
import { cleanupExpiredScreenshots } from '@/lib/extractions-store';
import { parsePositiveInt } from '@/lib/runtime-config';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

async function handle(req: Request) {
  const auth = verifyCronRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status ?? 401 });
  }
  const screenshots = cleanupExpiredScreenshots();
  const retentionDays = parsePositiveInt(process.env.RETENTION_DAYS, 30, { min: 1, max: 365 });
  const prunedDeliveries = pruneWebhookDeliveries(retentionDays);

  // Best-effort local snapshot next to the DB (same persistent volume in Docker).
  const backup = backupSqliteNow();

  // Conservative hosted retention: only long-failed Supabase rows are pruned,
  // and only well past the delivery-log retention window.
  const dataRetentionDays = parsePositiveInt(process.env.DATA_RETENTION_DAYS, 365, {
    min: 30,
    max: 3650,
  });
  let prunedSupabaseExtractions: number | null = null;
  try {
    const admin = createSupabaseAdminClient();
    if (admin) {
      const cutoff = new Date(Date.now() - dataRetentionDays * 86_400_000).toISOString();
      const { data, error } = await admin
        .from('extractions')
        .delete()
        .eq('status', 'failed')
        .lt('created_at', cutoff)
        .select('id');
      if (!error) prunedSupabaseExtractions = data?.length ?? 0;
    }
  } catch {
    prunedSupabaseExtractions = null;
  }

  return NextResponse.json(
    {
      deletedScreenshots: screenshots.deletedFiles,
      clearedScreenshotRecords: screenshots.clearedRecords,
      prunedWebhookDeliveries: prunedDeliveries,
      prunedSupabaseExtractions,
      dataRetentionDays,
      backup: { status: backup.status, path: backup.path ?? null, error: backup.error ?? null },
      screenshotTtlHours: parsePositiveInt(process.env.SCREENSHOT_TTL_HOURS, 168, {
        min: 1,
        max: 24 * 365,
      }),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
