import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExtractionDetailClient, type ExtractionRecord } from '@/components/extraction-detail-client';
import { getLocalExtraction } from '@/lib/extractions-store';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { signScreenshotUrl } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getActiveWorkspaceId } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Extraction Detail — Tokenlift',
  robots: { index: false, follow: false },
};

export default async function ExtractionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const activeWorkspaceId = await getActiveWorkspaceId();

  // 1. Check local extractions store first (strictly verify workspace owner or explicit public share)
  const local = getLocalExtraction(id);
  if (local) {
    if (local.user_id && local.user_id !== activeWorkspaceId && !local.is_public) {
      notFound();
    }
    const initial: ExtractionRecord = {
      id: local.id,
      url: local.url,
      title: local.title,
      status: local.status,
      step: local.step,
      tokens: local.tokens,
      markdown: local.markdown,
      icons: local.icons,
      viewports: local.viewports,
      signed_screenshot_url: local.signed_screenshot_url,
      mobile_screenshot_url: local.mobile_screenshot_url ?? null,
      tablet_screenshot_url: local.tablet_screenshot_url ?? null,
      live_preview: local.live_preview,
      is_public: local.is_public,
      error: local.error,
    };
    return <ExtractionDetailClient initial={initial} />;
  }

  // 2. Seamless Demo Spec handling when reviewing showcase items or in offline mode
  if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    const presetKey = id.includes('stripe') ? 'stripe' : id.includes('apple') ? 'apple' : 'linear';
    const preset = SHOWCASE_PRESETS.find((p) => p.id === presetKey) ?? SHOWCASE_PRESETS[0];
    const initial: ExtractionRecord = {
      id,
      url: preset.tokens.meta.url,
      title: preset.tokens.meta.title,
      status: 'done',
      step: 'Completed',
      tokens: preset.tokens,
      markdown: preset.markdown,
      icons: preset.icons,
      viewports: preset.tokens.meta.viewports,
      signed_screenshot_url: null,
      is_public: true,
      error: null,
    };
    return <ExtractionDetailClient initial={initial} />;
  }

  // 3. Supabase lookup
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();

  const { data, error } = await supabase
    .from('extractions')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !data) notFound();

  const signedScreenshot = await signScreenshotUrl(data.screenshot_url);
  const signedTabletScreenshot = data.tablet_screenshot_url
    ? await signScreenshotUrl(data.tablet_screenshot_url)
    : null;
  const rawTokens = (data as ExtractionRecord).tokens;
  const tokens = rawTokens
    ? {
        ...rawTokens,
        storyboards: await Promise.all(
          (rawTokens.storyboards ?? []).map(async (s) => {
            const signed = s.storagePath ? await signScreenshotUrl(s.storagePath) : null;
            return { scrollY: s.scrollY, storagePath: s.storagePath, url: s.url ?? signed ?? undefined };
          })
        ),
        canvasAssets: await Promise.all(
          (rawTokens.canvasAssets ?? []).map(async (c) => {
            const signed = c.storagePath ? await signScreenshotUrl(c.storagePath) : null;
            return { ...c, url: c.url ?? signed ?? undefined };
          })
        ),
      }
    : rawTokens;
  const initial: ExtractionRecord = {
    ...(data as ExtractionRecord),
    tokens,
    signed_screenshot_url: signedScreenshot,
    tablet_screenshot_url: signedTabletScreenshot,
  };

  return <ExtractionDetailClient initial={initial} />;
}
