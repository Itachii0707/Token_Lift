import { buildWebsiteBundleZip, type SvgIcon, type TokensPayload } from '@tokenlift/extractor/browser';
import { NextResponse } from 'next/server';
import { resolveExtractionAccess } from '@/lib/extraction-repository';
import { readExtractionScreenshot } from '@/lib/extractions-store';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

function zipResponse(zipBuffer: Uint8Array, id: string) {
  return new Response(new Uint8Array(zipBuffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="tokenlift-bundle-${id.slice(0, 16)}.zip"`,
    },
  });
}

type BundleAsset = { name: string; data: Buffer };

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
    const assets: BundleAsset[] = [];
    for (const kind of ['desktop', 'tablet', 'mobile'] as const) {
      const buf = readExtractionScreenshot(id, kind);
      if (buf) assets.push({ name: `screenshots/${kind}.png`, data: buf });
    }
    for (const sb of access.local.storyboards ?? []) {
      const buf = readExtractionScreenshot(id, `scroll-${sb.scrollY}`);
      if (buf) assets.push({ name: `screenshots/scroll-${sb.scrollY}.png`, data: buf });
    }
    for (const [i] of (access.local.canvasAssets ?? []).entries()) {
      const buf = readExtractionScreenshot(id, `canvas-${i + 1}`);
      if (buf) assets.push({ name: `screenshots/canvas-${i + 1}.png`, data: buf });
    }
    return zipResponse(
      await buildWebsiteBundleZip(access.local.tokens, access.local.icons ?? [], access.local.markdown ?? undefined, assets),
      id
    );
  }
  const tokens = access.row.tokens as TokensPayload | null;
  if (!tokens) {
    return NextResponse.json({ error: 'Extraction or design tokens not found.' }, { status: 404 });
  }
  const assets: BundleAsset[] = [];
  const admin = createSupabaseAdminClient();
  if (admin) {
    const row = access.row as { screenshot_url?: string | null; tablet_screenshot_url?: string | null };
    const paths: Array<{ name: string; path: string }> = [];
    if (row.screenshot_url) paths.push({ name: 'screenshots/desktop.png', path: row.screenshot_url });
    if (row.tablet_screenshot_url) paths.push({ name: 'screenshots/tablet.png', path: row.tablet_screenshot_url });
    for (const sb of tokens.storyboards ?? []) {
      if (sb.storagePath) paths.push({ name: `screenshots/scroll-${sb.scrollY}.png`, path: sb.storagePath });
    }
    for (const [i, ca] of (tokens.canvasAssets ?? []).entries()) {
      if (ca.storagePath) paths.push({ name: `screenshots/canvas-${i + 1}.png`, path: ca.storagePath });
    }
    for (const p of paths) {
      try {
        const { data } = await admin.storage.from('screenshots').download(p.path);
        if (data) assets.push({ name: p.name, data: Buffer.from(await data.arrayBuffer()) });
      } catch {
        // Missing object — bundle without that screenshot.
      }
    }
  }
  return zipResponse(
    await buildWebsiteBundleZip(tokens, (access.row.icons ?? []) as SvgIcon[], access.row.markdown as string | undefined, assets),
    id
  );
}
