import { NextResponse } from 'next/server';
import { pruneWebhookDeliveries } from '@/lib/automation-store';
import { verifyCronRequest } from '@/lib/cron-auth';
import { cleanupExpiredScreenshots } from '@/lib/extractions-store';
import { parsePositiveInt } from '@/lib/runtime-config';

export const dynamic = 'force-dynamic';

async function handle(req: Request) {
  const auth = verifyCronRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status ?? 401 });
  }
  const screenshots = cleanupExpiredScreenshots();
  const retentionDays = parsePositiveInt(process.env.RETENTION_DAYS, 30, { min: 1, max: 365 });
  const prunedDeliveries = pruneWebhookDeliveries(retentionDays);
  return NextResponse.json(
    {
      deletedScreenshots: screenshots.deletedFiles,
      clearedScreenshotRecords: screenshots.clearedRecords,
      prunedWebhookDeliveries: prunedDeliveries,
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
