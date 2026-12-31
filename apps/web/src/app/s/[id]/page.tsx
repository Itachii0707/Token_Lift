import { createClient } from '@supabase/supabase-js';
import type { SvgIcon, TokensPayload } from '@tokenlift/extractor/browser';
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
    // No brand suffix: the root template appends "· Tokenlift".
    const title = `${preset.label} Design Tokens & Color Palette`;
    const description = `Extracted ${preset.label} design tokens: OKLCH color palette, typography scale, spacing, motion curves and WCAG audit — as design.md, Tailwind v4 and DTCG.`;
    // ext_demo_* aliases canonicalize to the single preset-* URL so both
    // entry points rank one page instead of splitting duplicate signals.
    const canonical = `/s/preset-${preset.id}`;
    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { title, description, type: 'article', url: canonical },
      twitter: { card: 'summary_large_image', title, description },
    };
  }

  const local = getLocalExtraction(id);
  if (local && local.is_public && local.status === 'done') {
    const label = local.title || local.url;
    const title = `${label} — Design Spec`;
    const description = `Shared design system specification, tokens, and motion audit extracted from ${local.url}.`;
    const canonical = `/s/${id}`;
    return {
      title,
      description,
      alternates: { canonical },
      // User-generated shares are useful to their recipients, but should not
      // become unreviewed, potentially thin search landing pages.
      robots: { index: false, follow: true },
      openGraph: { title, description, type: 'article', url: canonical },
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
      const title = `${label} — Design Spec`;
      const description = `Shared design system specification, tokens, and motion audit extracted from ${data.url}.`;
      const canonical = `/s/${id}`;
      return {
        title,
        description,
        alternates: { canonical },
        robots: { index: false, follow: true },
        openGraph: { title, description, type: 'article', url: canonical },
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
  if (local && local.is_public && local.status === 'done' && local.tokens && local.markdown) {
    return (
      <div className="min-h-dvh flex flex-col bg-background text-foreground">
        <SiteHeader />
        <main id="main-content" className="flex-1 mx-auto w-full max-w-6xl px-5 py-10">
          <ResultView
            extractionId={local.id}
            tokens={local.tokens}
            markdown={local.markdown}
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
          <p className="mb-6 border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed text-muted-foreground">
            Curated example preset — sample data displayed in the standard Tokenlift output format.
            Illustrative only: this is not a live extraction of {preset.label}.
          </p>
          <ResultView
            extractionId={id}
            tokens={preset.tokens}
            markdown={preset.markdown}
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

  if (error || !data || !data.tokens || !data.markdown) {
    notFound();
  }

  const [signedScreenshot, signedTabletScreenshot] = await Promise.all([
    signScreenshotUrl(data.screenshot_url),
    signScreenshotUrl(data.tablet_screenshot_url ?? null),
  ]);
  const rawTokens = data.tokens as TokensPayload;
  const signedTokens: TokensPayload = {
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
  };

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1 mx-auto w-full max-w-6xl px-5 py-10">
        <ResultView
          extractionId={data.id}
          tokens={signedTokens}
          markdown={data.markdown}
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
