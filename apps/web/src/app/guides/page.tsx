import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { GUIDES } from '@/lib/guides';

const TITLE = 'Tokenlift Guides';
const DESCRIPTION =
  'Practical Tokenlift guides: export a Tailwind v4 theme, gate design drift in CI, and interpret measured vs estimated WCAG contrast pairs.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/guides' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/guides',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: TITLE }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/opengraph-image'],
  },
};

export default function GuidesIndexPage() {
  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 pt-5">
          <nav aria-label="Breadcrumb" className="font-mono text-xs text-muted-foreground">
            <Link href="/" className="hover:text-foreground">Home</Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page" className="text-foreground">Guides</span>
          </nav>
        </div>

        <section className="border-b border-border py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-5">
            <div className="max-w-3xl space-y-5">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-accent">How to use Tokenlift</p>
              <h1 className="font-display text-4xl leading-[1.04] tracking-tight text-balance sm:text-5xl">
                Guides for real workflows
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground text-pretty sm:text-lg">
                Short, runnable walkthroughs checked against this repository: turn an extraction into a
                Tailwind v4 theme, fail CI on design drift, and read the contrast audit correctly.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-12 sm:py-14">
          <ul className="grid gap-6 md:grid-cols-3">
            {GUIDES.map((guide) => (
              <li key={guide.slug} className="flex">
                <Link
                  href={`/${guide.slug}`}
                  className="group flex w-full flex-col border border-border bg-card p-6 transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-accent">{guide.eyebrow}</span>
                  <span className="mt-3 font-display text-xl leading-snug tracking-tight text-balance">{guide.title}</span>
                  <span className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{guide.summary}</span>
                  <span className="mt-5 inline-flex items-center gap-1.5 font-mono text-xs text-accent">
                    Read the guide
                    <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-12 border-t border-border pt-8">
            <h2 className="font-display text-2xl tracking-tight">New to Tokenlift?</h2>
            <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
              Start with the workflow overviews, then come back here for the runnable details:{' '}
              <Link href="/website-to-design-tokens" className="text-accent underline-offset-4 hover:underline">website to design tokens</Link>,{' '}
              <Link href="/website-to-tailwind-theme" className="text-accent underline-offset-4 hover:underline">website to Tailwind theme</Link>,{' '}
              <Link href="/website-wcag-contrast-audit" className="text-accent underline-offset-4 hover:underline">WCAG contrast audit</Link>, and{' '}
              <Link href="/design-drift-detection" className="text-accent underline-offset-4 hover:underline">design drift in CI</Link>. Prefer seeing
              finished output first? The <Link href="/#examples" className="text-accent underline-offset-4 hover:underline">reference spec sheets</Link> on
              the homepage show the result view with curated sample data.
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
