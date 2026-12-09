import { buildWebsiteBundleZip, type SvgIcon, type TokensPayload } from '@tokenlift/extractor/browser';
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

  // 1. Local extraction bundle (strictly enforce owner or public share)
  const local = getLocalExtraction(id);
  if (local) {
    if (!canAccessLocalExtraction(local, currentUserId, 'read')) {
      return NextResponse.json({ error: 'Extraction not found.' }, { status: 404 });
    }
    if (local.tokens) {
      const zipBuffer = await buildWebsiteBundleZip(
        local.tokens,
        local.icons ?? [],
        local.markdown ?? undefined
      );
      return new Response(new Uint8Array(zipBuffer), {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="tokenlift-bundle-${id.slice(0, 16)}.zip"`,
        },
      });
    }
  }

  // 2. Showcase preset bundle
  if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    const presetKey = id.includes('stripe') ? 'stripe' : id.includes('apple') ? 'apple' : 'linear';
    const preset = SHOWCASE_PRESETS.find((p) => p.id === presetKey) ?? SHOWCASE_PRESETS[0];
    const zipBuffer = await buildWebsiteBundleZip(preset.tokens, preset.icons, preset.markdown);
    return new Response(new Uint8Array(zipBuffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="tokenlift-bundle-${id.slice(0, 16)}.zip"`,
      },
    });
  }

  // 3. Supabase extraction bundle
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }

  const { data, error } = await supabase
    .from('extractions')
    .select('id, title, tokens, markdown, icons')
    .eq('id', id)
    .single();

  if (error || !data || !data.tokens) {
    return NextResponse.json({ error: 'Extraction or design tokens not found.' }, { status: 404 });
  }

  const tokens = data.tokens as TokensPayload;
  const icons = (data.icons ?? []) as SvgIcon[];
  const markdown = data.markdown as string | undefined;

  const zipBuffer = await buildWebsiteBundleZip(tokens, icons, markdown);

  return new Response(new Uint8Array(zipBuffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="tokenlift-bundle-${id.slice(0, 8)}.zip"`,
    },
  });
}
