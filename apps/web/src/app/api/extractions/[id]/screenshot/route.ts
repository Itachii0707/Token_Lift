import { NextResponse } from 'next/server';
import { getLocalExtraction, readExtractionScreenshot } from '@/lib/extractions-store';
import { canAccessLocalExtraction, getActiveWorkspaceId } from '@/lib/workspace';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const kind = searchParams.get('kind') === 'mobile' ? 'mobile' : 'desktop';
  const currentUserId = await getActiveWorkspaceId();

  const local = getLocalExtraction(id);
  if (!local || !canAccessLocalExtraction(local, currentUserId, 'read')) {
    return NextResponse.json({ error: 'Screenshot not found.' }, { status: 404 });
  }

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
  const inline = kind === 'desktop' ? local.signed_screenshot_url : local.mobile_screenshot_url;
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
