import { NextResponse } from 'next/server';
import { deleteLocalExtraction } from '@/lib/extractions-store';
import { resolveExtractionAccess } from '@/lib/extraction-repository';
import { signScreenshotUrl } from '@/lib/supabase/admin';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const access = await resolveExtractionAccess(id, 'read');
  if (access.source === 'none') {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }
  if (access.source === 'preset') {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }
  if (access.source === 'local') {
    return NextResponse.json({ extraction: access.local });
  }
  const [signedScreenshotUrl, signedTabletScreenshotUrl] = await Promise.all([
    signScreenshotUrl(access.row.screenshot_url as string | null),
    signScreenshotUrl((access.row.tablet_screenshot_url as string | null) ?? null),
  ]);
  return NextResponse.json({
    extraction: {
      ...access.row,
      signed_screenshot_url: signedScreenshotUrl,
      tablet_screenshot_url: signedTabletScreenshotUrl,
    },
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const access = await resolveExtractionAccess(id, 'write');
  if (access.source === 'none') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: access.reason === 'unauthorized' ? 403 : 404 });
  }
  if (access.source === 'preset') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }
  if (access.source === 'local') {
    deleteLocalExtraction(id);
    return NextResponse.json({ deleted: true });
  }

  const { createSupabaseServerClient } = await import('@/lib/supabase/server');
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('extractions')
    .delete()
    .eq('id', id)
    .eq('user_id', user?.id ?? '');
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ deleted: true });
}
