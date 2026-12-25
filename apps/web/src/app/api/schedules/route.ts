import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createScheduleAsync, listSchedulesAsync } from '@/lib/automation-store';
import { resolveExtractionAccess } from '@/lib/extraction-repository';
import { checkRouteRateLimit } from '@/lib/queue';
import { getActiveWorkspaceId } from '@/lib/workspace';

const CreateScheduleSchema = z.object({
  extractionId: z.string().min(1).max(128),
  intervalMinutes: z.number().int().min(1).max(43_200),
  maxPages: z.number().int().min(1).max(10).optional(),
});

export async function GET() {
  const userId = await getActiveWorkspaceId();
  if (!userId) {
    return NextResponse.json({ error: 'Workspace session required.' }, { status: 401 });
  }
  return NextResponse.json(
    { schedules: await listSchedulesAsync(userId) },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export async function POST(req: Request) {
  const userId = await getActiveWorkspaceId();
  if (!userId) {
    return NextResponse.json({ error: 'Workspace session required.' }, { status: 401 });
  }
  const rate = await checkRouteRateLimit('schedules', userId, 30, 3600);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Schedule rate limit reached. Try again later.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = CreateScheduleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid schedule input.' },
      { status: 400 }
    );
  }

  const access = await resolveExtractionAccess(parsed.data.extractionId, 'write');
  if (access.source === 'preset') {
    return NextResponse.json({ error: 'Showcase presets are immutable.' }, { status: 403 });
  }
  if (access.source === 'none') {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }

  // Local extractions persist schedules in SQLite; Supabase extractions use the
  // Postgres automation tables (createScheduleAsync dispatches by backend).
  const extractionId =
    access.source === 'local' ? access.local.id : String(access.row.id ?? parsed.data.extractionId);
  const url =
    access.source === 'local'
      ? access.local.url
      : String(access.row.url ?? parsed.data.extractionId);
  const created = await createScheduleAsync({
    userId,
    extractionId,
    url,
    intervalMinutes: parsed.data.intervalMinutes,
    maxPages: parsed.data.maxPages ?? null,
  });
  if ('error' in created) {
    return NextResponse.json({ error: created.error }, { status: 400 });
  }
  return NextResponse.json({ schedule: created }, { status: 201 });
}
