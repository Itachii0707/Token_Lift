import { buildWebsiteBundleZip, type SvgIcon, type TokensPayload } from '@tokenlift/extractor/browser';
import { NextResponse } from 'next/server';
import { resolveExtractionAccess } from '@/lib/extraction-repository';
import { SHOWCASE_PRESETS } from '@/lib/showcase';

function zipResponse(zipBuffer: Uint8Array, id: string) {
  return new Response(new Uint8Array(zipBuffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="tokenlift-bundle-${id.slice(0, 16)}.zip"`,
    },
  });
}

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
    const presetKey = id.includes('stripe') ? 'stripe' : id.includes('apple') ? 'apple' : 'linear';
    const preset = SHOWCASE_PRESETS.find((p) => p.id === presetKey) ?? SHOWCASE_PRESETS[0];
    return zipResponse(await buildWebsiteBundleZip(preset.tokens, preset.icons, preset.markdown), id);
  }
  if (access.source === 'local') {
    if (!access.local.tokens) {
      return NextResponse.json({ error: 'Extraction or design tokens not found.' }, { status: 404 });
    }
    return zipResponse(
      await buildWebsiteBundleZip(access.local.tokens, access.local.icons ?? [], access.local.markdown ?? undefined),
      id
    );
  }
  const tokens = access.row.tokens as TokensPayload | null;
  if (!tokens) {
    return NextResponse.json({ error: 'Extraction or design tokens not found.' }, { status: 404 });
  }
  return zipResponse(
    await buildWebsiteBundleZip(tokens, (access.row.icons ?? []) as SvgIcon[], access.row.markdown as string | undefined),
    id
  );
}
