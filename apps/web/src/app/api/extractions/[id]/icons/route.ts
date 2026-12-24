import { buildSvgBundleZip, type SvgIcon } from '@tokenlift/extractor/browser';
import { NextResponse } from 'next/server';
import { resolveExtractionAccess } from '@/lib/extraction-repository';
import { SHOWCASE_PRESETS } from '@/lib/showcase';

function zipResponse(zipBuffer: Uint8Array, id: string) {
  return new Response(new Uint8Array(zipBuffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="tokenlift-icons-${id.slice(0, 16)}.zip"`,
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
    return zipResponse(await buildSvgBundleZip(preset.icons), id);
  }
  if (access.source === 'local') {
    return zipResponse(await buildSvgBundleZip(access.local.icons ?? []), id);
  }
  return zipResponse(await buildSvgBundleZip((access.row.icons ?? []) as SvgIcon[]), id);
}
