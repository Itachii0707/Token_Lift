import { NextResponse } from 'next/server';
import { readExtractionScreenshot } from '@/lib/extractions-store';
import { resolveExtractionAccess } from '@/lib/extraction-repository';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const kindParam = searchParams.get('kind');
  const kind =
    kindParam && /^(desktop|tablet|mobile|scroll-\d+|canvas-\d+)$/.test(kindParam) ? kindParam : 'desktop';
  const access = await resolveExtractionAccess(id, 'read');
  if (access.source !== 'local') {
    return NextResponse.json({ error: 'Screenshot not found.' }, { status: 404 });
  }
  const local = access.local;

  const buffer = readExtractionScreenshot(id, kind);
  if (buffer) {
    return new Response(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  }

  // Backward compatibility with legacy base64 screenshots stored inline on older records
  const inline =
    kind === 'desktop'
      ? local.signed_screenshot_url
      : kind === 'tablet'
        ? local.tablet_screenshot_url
        : kind === 'mobile'
          ? local.mobile_screenshot_url
          : null;
  if (inline && inline.startsWith('data:image/png;base64,')) {
    const raw = Buffer.from(inline.slice('data:image/png;base64,'.length), 'base64');
    return new Response(new Uint8Array(raw), {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  }

  return NextResponse.json({ error: 'Screenshot not found.' }, { status: 404 });
}
