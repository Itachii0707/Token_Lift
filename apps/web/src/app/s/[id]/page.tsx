import type { FigmaPayload, SvgIcon, TokensPayload } from '@tokenlift/extractor/browser';
import { notFound } from 'next/navigation';
import { ResultView } from '@/components/result-view';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { getLocalExtraction } from '@/lib/extractions-store';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { signScreenshotUrl } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // 1. Local extraction share page
  const local = getLocalExtraction(id);
  if (local && local.is_public && local.status === 'done' && local.tokens && local.markdown && local.figma) {
    return (
      <div className="min-h-dvh flex flex-col bg-background text-foreground">
        <SiteHeader />
        <main id="main-content" className="flex-1 mx-auto w-full max-w-6xl px-5 py-10">
          <ResultView
            extractionId={local.id}
            tokens={local.tokens}
            markdown={local.markdown}
            figma={local.figma}
            icons={local.icons ?? []}
            screenshotUrl={local.signed_screenshot_url}
            mobileScreenshotUrl={local.mobile_screenshot_url ?? null}
            isPublic
            canShare={false}
          />
        </main>
        <SiteFooter />
      </div>
    );
  }

  // 2. Demo showcase preset share page
  if (id.startsWith('ext_demo_') || id.startsWith('preset-')) {
    const presetKey = id.includes('stripe') ? 'stripe' : id.includes('apple') ? 'apple' : 'linear';
    const preset = SHOWCASE_PRESETS.find((p) => p.id === presetKey) ?? SHOWCASE_PRESETS[0];
    return (
      <div className="min-h-dvh flex flex-col bg-background text-foreground">
        <SiteHeader />
        <main id="main-content" className="flex-1 mx-auto w-full max-w-6xl px-5 py-10">
          <ResultView
            extractionId={id}
            tokens={preset.tokens}
            markdown={preset.markdown}
            figma={preset.figma}
            icons={preset.icons}
            screenshotUrl={null}
            isPublic
            canShare={false}
          />
        </main>
        <SiteFooter />
      </div>
    );
  }

  // 3. Supabase lookup
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();

  const { data, error } = await supabase
    .from('extractions')
    .select('*')
    .eq('id', id)
    .eq('is_public', true)
    .eq('status', 'done')
    .single();

  if (error || !data || !data.tokens || !data.markdown || !data.figma) {
    notFound();
  }

  const signedScreenshot = await signScreenshotUrl(data.screenshot_url);

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1 mx-auto w-full max-w-6xl px-5 py-10">
        <ResultView
          extractionId={data.id}
          tokens={data.tokens as TokensPayload}
          markdown={data.markdown}
          figma={data.figma as FigmaPayload}
          icons={(data.icons ?? []) as SvgIcon[]}
          screenshotUrl={signedScreenshot}
          isPublic
          canShare={false}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
