import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getLocalExtraction, saveLocalExtraction } from '@/lib/extractions-store';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { checkRouteRateLimit } from '@/lib/queue';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getActiveWorkspaceId } from '@/lib/workspace';

const ShareBodySchema = z.object({
  isPublic: z.boolean(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const accessWorkspace = await getActiveWorkspaceId();
  const rate = await checkRouteRateLimit('share', accessWorkspace || 'usr_anonymous', 30, 3600);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Share rate limit reached. Try again later.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = ShareBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Expected { isPublic: boolean }' }, { status: 400 });
  }

  // 1. Local extraction share toggle (strictly enforce workspace owner)
  const local = getLocalExtraction(id);
  if (local) {
    const activeWorkspaceId = await getActiveWorkspaceId();
    if (!local.user_id || !activeWorkspaceId || local.user_id !== activeWorkspaceId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    saveLocalExtraction({ ...local, is_public: parsed.data.isPublic });
    revalidatePath(`/s/${id}`);
    return NextResponse.json({ id: local.id, isPublic: parsed.data.isPublic });
  }

  // 2. Demo preset share toggle
  if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    return NextResponse.json({ id, isPublic: parsed.data.isPublic });
  }

  // 3. Supabase lookup
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: 'Service key unavailable.' }, { status: 503 });
  }

  const { data, error } = await admin
    .from('extractions')
    .update({ is_public: parsed.data.isPublic })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id, is_public')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Extraction not found or permission denied.' }, { status: 404 });
  }

  revalidatePath(`/s/${id}`);
  return NextResponse.json({ id: data.id, isPublic: data.is_public });
}
