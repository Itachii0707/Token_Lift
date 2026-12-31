import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { SHOWCASE_PRESETS } from '@/lib/showcase';

const TITLE = 'Example Design System Specs';
const DESCRIPTION =
  'Curated example Tokenlift specs for Linear, Stripe, and Apple — sample data shown in the real output format: palettes, typography, motion and WCAG audits.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/examples' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/examples',
    type: 'website',
    // Images come from this segment's opengraph-image.tsx file convention.
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function ExamplesPage() {
  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 pt-5">
          <nav aria-label="Breadcrumb" className="font-mono text-xs text-muted-foreground">
            <Link href="/" className="hover:text-foreground">Home</Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page" className="text-foreground">Examples</span>
          </nav>
        </div>

        <section className="border-b border-border py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-5">
            <div className="max-w-3xl space-y-5">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-accent">Reference specs</p>
              <h1 className="font-display text-4xl leading-[1.04] tracking-tight text-balance sm:text-5xl">
                Example design system specs
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground text-pretty sm:text-lg">
                Curated preset specs in the standard Tokenlift output format — palettes, typography,
                spacing, motion and WCAG findings you can inspect tab by tab. The data is sample
                preset data, clearly labeled on each page, not a live extraction of those sites.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-12 sm:py-14">
          <ul className="grid gap-6 md:grid-cols-3">
            {SHOWCASE_PRESETS.map((preset) => (
              <li key={preset.id} className="flex">
                <div className="flex w-full flex-col border border-border bg-card p-6">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">{preset.tagline}</p>
                  <h2 className="mt-3 font-display text-2xl tracking-tight">{preset.label}</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{preset.tokens.meta.title}</p>

                  <p className="mt-4 font-mono text-xs leading-relaxed text-muted-foreground">
                    {preset.tokens.colors.length} colors · {preset.tokens.fonts.families.join(', ')} ·{' '}
                    {preset.tokens.meta.pagesScanned.length} pages
                  </p>
                  <p className="mt-2 font-mono text-[11px] leading-relaxed tabular-nums text-muted-foreground">
                    {preset.tokens.colors.slice(0, 5).map((c) => c.hex).join('  ')}
                  </p>

                  <Link
                    href={`/s/preset-${preset.id}`}
                    className="mt-auto inline-flex items-center gap-1.5 pt-6 font-mono text-xs text-accent underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`View the ${preset.label} example spec`}
                  >
                    View example spec
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-12 border-t border-border pt-8">
            <h2 className="font-display text-2xl tracking-tight">Extract your own</h2>
            <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
              Presets show the output format with frozen sample data. Run a live extraction on any
              public URL from the <Link href="/dashboard" className="text-accent underline-offset-4 hover:underline">dashboard</Link> to get a
              spec grounded in that page’s rendered styles, or read how it works in the{' '}
              <Link href="/website-to-design-tokens" className="text-accent underline-offset-4 hover:underline">website-to-design-tokens guide</Link> and{' '}
              <Link href="/guides" className="text-accent underline-offset-4 hover:underline">practical guides</Link>.
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
