import { createClient } from '@supabase/supabase-js';
import type { FigmaPayload, SvgIcon, TokensPayload } from '@tokenlift/extractor/browser';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ResultView } from '@/components/result-view';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { getLocalExtraction } from '@/lib/extractions-store';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { signScreenshotUrl } from '@/lib/supabase/admin';

export const revalidate = 300;

/**
 * Cookie-less anon client for ISR public share lookups so `cookies()` never
 * triggers DYNAMIC_SERVER_USAGE under `revalidate = 300`.
 */
function createPublicSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function findPreset(id: string) {
  if (!id.startsWith('ext_demo_') && !id.startsWith('preset-')) return null;
  const presetKey = id.includes('stripe') ? 'stripe' : id.includes('apple') ? 'apple' : 'linear';
  return SHOWCASE_PRESETS.find((p) => p.id === presetKey) ?? SHOWCASE_PRESETS[0];
}

export async function generateStaticParams() {
  return [
    { id: 'preset-linear' },
    { id: 'preset-stripe' },
    { id: 'preset-apple' },
    { id: 'ext_demo_linear' },
    { id: 'ext_demo_stripe' },
    { id: 'ext_demo_apple' },
  ];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;

  const preset = findPreset(id);
  if (preset) {
    const title = `${preset.label} Design Tokens — Tokenlift`;
    const description = `Extracted design tokens, typography, color palette, and motion specs for ${preset.label}.`;
    return {
      title,
      description,
      openGraph: { title, description, type: 'article' },
      twitter: { card: 'summary_large_image', title, description },
    };
  }

  const local = getLocalExtraction(id);
  if (local && local.is_public && local.status === 'done') {
    const label = local.title || local.url;
    const title = `${label} — Tokenlift Design Spec`;
    const description = `Shared design system specification, tokens, and motion audit extracted from ${local.url}.`;
    return {
      title,
      description,
      openGraph: { title, description, type: 'article' },
      twitter: { card: 'summary_large_image', title, description },
    };
  }

  const supabase = createPublicSupabaseClient();
  if (supabase) {
    const { data } = await supabase
      .from('extractions')
      .select('title, url')
      .eq('id', id)
      .eq('is_public', true)
      .eq('status', 'done')
      .single();
    if (data) {
      const label = (data.title as string | null) || (data.url as string);
      const title = `${label} — Tokenlift Design Spec`;
      const description = `Shared design system specification, tokens, and motion audit extracted from ${data.url}.`;
      return {
        title,
        description,
        openGraph: { title, description, type: 'article' },
        twitter: { card: 'summary_large_image', title, description },
      };
    }
  }

  return {
    title: 'Shared Design Spec — Tokenlift',
    description: 'View an extracted design system specification on Tokenlift.',
    robots: { index: false, follow: false },
  };
}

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
  const preset = findPreset(id);
  if (preset) {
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

  // 3. Supabase lookup (cookie-less anon client for ISR)
  const supabase = createPublicSupabaseClient();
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

  const [signedScreenshot, signedTabletScreenshot] = await Promise.all([
    signScreenshotUrl(data.screenshot_url),
    signScreenshotUrl(data.tablet_screenshot_url ?? null),
  ]);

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
          tabletScreenshotUrl={signedTabletScreenshot}
          isPublic
          canShare={false}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
