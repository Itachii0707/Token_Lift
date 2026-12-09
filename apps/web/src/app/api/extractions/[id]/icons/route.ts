import { buildSvgBundleZip, type SvgIcon } from '@tokenlift/extractor/browser';
import { NextResponse } from 'next/server';
import { getLocalExtraction } from '@/lib/extractions-store';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { canAccessLocalExtraction, getActiveWorkspaceId } from '@/lib/workspace';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const currentUserId = await getActiveWorkspaceId();

  // 1. Local extraction icons (strictly enforce owner or public share)
  const local = getLocalExtraction(id);
  if (local) {
    if (!canAccessLocalExtraction(local, currentUserId, 'read')) {
      return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
    }
    const zipBuffer = await buildSvgBundleZip(local.icons ?? []);
    return new Response(new Uint8Array(zipBuffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="tokenlift-icons-${id.slice(0, 16)}.zip"`,
      },
    });
  }

  // 2. Showcase preset icons
  if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    const presetKey = id.includes('stripe') ? 'stripe' : id.includes('apple') ? 'apple' : 'linear';
    const preset = SHOWCASE_PRESETS.find((p) => p.id === presetKey) ?? SHOWCASE_PRESETS[0];
    const zipBuffer = await buildSvgBundleZip(preset.icons);
    return new Response(new Uint8Array(zipBuffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="tokenlift-icons-${id.slice(0, 16)}.zip"`,
      },
    });
  }

  // 3. Supabase lookup
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }

  const { data, error } = await supabase
    .from('extractions')
    .select('id, title, icons')
    .eq('id', id)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
  }

  const icons = (data.icons ?? []) as SvgIcon[];
  const zipBuffer = await buildSvgBundleZip(icons);

  return new Response(new Uint8Array(zipBuffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="tokenlift-icons-${id.slice(0, 8)}.zip"`,
    },
  });
}
