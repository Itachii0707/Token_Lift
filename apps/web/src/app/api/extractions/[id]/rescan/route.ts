import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { rescanLocalExtraction, runDirectExtraction } from '@/lib/extractions-store';
import { parseExtractionViewports, resolveExtractionAccess } from '@/lib/extraction-repository';
import { checkRouteRateLimit, enqueueExtractionJob } from '@/lib/queue';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

const RescanSchema = z.object({
  maxPages: z.number().int().min(1).max(10).optional().default(4),
  safeMode: z.boolean().optional().default(false),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const access = await resolveExtractionAccess(id, 'write');
  if (access.source === 'none') {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }
  if (access.source === 'preset') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }
  const currentUserId = access.activeWorkspaceId;

  const rate = await checkRouteRateLimit('rescan', currentUserId || 'usr_anonymous', 12, 3600);
  if (!rate.allowed) {
    if (rate.reason === 'strict-redis-unreachable') {
      return NextResponse.json(
        {
          error:
            'Extraction unavailable: Redis is configured but unreachable and STRICT_RATE_LIMIT fails closed. Fix REDIS_URL or unset STRICT_RATE_LIMIT.',
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Hourly extraction limit reached.' }, { status: 429 });
  }

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    // Optional JSON body
  }
  const parsed = RescanSchema.safeParse(body);
  const opts = parsed.success ? parsed.data : { maxPages: 2, safeMode: false };

  if (access.source === 'local') {
    const local = access.local;
    rescanLocalExtraction(local, currentUserId || local.user_id || 'usr_demo_studio', {
      maxPages: opts.maxPages,
      forceSafeMode: opts.safeMode,
    });
    return NextResponse.json({ id: local.id, status: 'running' }, { status: 202 });
  }

  // Supabase-hosted extraction: flip the row back to queued and enqueue a fresh
  // worker job (fall back to in-process direct extraction when Redis is down).
  const row = access.row;
  const admin = createSupabaseAdminClient();
  const userId = currentUserId || String(row.user_id ?? 'usr_anonymous');
  const url = String(row.url ?? '');
  const viewports = parseExtractionViewports(row.viewports);
  if (admin) {
    await admin
      .from('extractions')
      .update({ status: 'queued', step: 'Queued', error: null })
      .eq('id', id);
  }
  try {
    await enqueueExtractionJob({
      extractionId: id,
      userId,
      url,
      viewports,
      maxPages: opts.maxPages,
      safeMode: opts.safeMode,
      jobId: `${id}-rescan-${Date.now()}`,
    });
    return NextResponse.json({ id, status: 'queued' }, { status: 202 });
  } catch {
    after(() =>
      runDirectExtraction(id, url, viewports, userId, {
        maxPages: opts.maxPages,
        forceSafeMode: opts.safeMode,
      })
    );
    return NextResponse.json({ id, status: 'running' }, { status: 202 });
  }
}
