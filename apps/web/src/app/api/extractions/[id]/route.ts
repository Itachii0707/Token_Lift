import { NextResponse } from 'next/server';
import { getLocalExtraction, deleteLocalExtraction } from '@/lib/extractions-store';
import { signScreenshotUrl } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { canAccessLocalExtraction, getActiveWorkspaceId } from '@/lib/workspace';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const currentUserId = await getActiveWorkspaceId();

  // 1. Check local extractions store first (respect ownership or public share flag)
  const local = getLocalExtraction(id);
  if (local) {
    if (!canAccessLocalExtraction(local, currentUserId, 'read')) {
      return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
    }
    return NextResponse.json({
      extraction: local,
    });
  }

  // 2. Check Supabase
  if (!supabase) {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }

  const { data, error } = await supabase
    .from('extractions')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }

  const signedScreenshot = await signScreenshotUrl(data.screenshot_url);
  return NextResponse.json({
    extraction: {
      ...data,
      signed_screenshot_url: signedScreenshot,
    },
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const currentUserId = await getActiveWorkspaceId();

  // Handle local extractions deletion with strict owner check
  const local = getLocalExtraction(id);
  if (local) {
    if (local.user_id && local.user_id !== currentUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    deleteLocalExtraction(id);
    return NextResponse.json({ deleted: true });
  }
  if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    deleteLocalExtraction(id);
    return NextResponse.json({ deleted: true });
  }

  if (!supabase) {
    return NextResponse.json({ deleted: true });
  }

  const currentUser = (await supabase.auth.getUser()).data.user;
  if (!currentUser) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { error } = await supabase
    .from('extractions')
    .delete()
    .eq('id', id)
    .eq('user_id', currentUser.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
