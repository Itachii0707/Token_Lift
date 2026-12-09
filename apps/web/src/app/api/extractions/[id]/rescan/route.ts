import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getLocalExtraction, rescanLocalExtraction } from '@/lib/extractions-store';
import { checkRateLimit } from '@/lib/queue';
import { canAccessLocalExtraction, getActiveWorkspaceId } from '@/lib/workspace';

const RescanSchema = z.object({
  maxPages: z.number().int().min(1).max(5).optional().default(2),
  safeMode: z.boolean().optional().default(false),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const currentUserId = await getActiveWorkspaceId();

  const local = getLocalExtraction(id);
  if (!local) {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }
  if (!canAccessLocalExtraction(local, currentUserId, 'write')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const rate = await checkRateLimit(currentUserId || 'usr_anonymous');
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
