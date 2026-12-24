import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rescanLocalExtraction } from '@/lib/extractions-store';
import { resolveExtractionAccess } from '@/lib/extraction-repository';
import { checkRouteRateLimit } from '@/lib/queue';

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
  if (access.source === 'none' || access.source !== 'local') {
    return NextResponse.json(
      { error: access.source === 'preset' ? 'Unauthorized' : 'Extraction not found.' },
      { status: access.source === 'preset' ? 403 : 404 }
    );
  }
  const local = access.local;
  const currentUserId = access.activeWorkspaceId;

  const rate = await checkRouteRateLimit('rescan', currentUserId || 'usr_anonymous', 12, 3600);
  if (!rate.allowed) {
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

  rescanLocalExtraction(local, currentUserId || local.user_id || 'usr_demo_studio', {
    maxPages: opts.maxPages,
    forceSafeMode: opts.safeMode,
  });

  return NextResponse.json({ id: local.id, status: 'running' }, { status: 202 });
}
