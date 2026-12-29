import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { EvidenceSection, type EvidenceKind } from '@/components/seo/evidence';

export interface SolutionPageContent {
  slug: string;
  title: string;
  description: string;
  eyebrow: string;
  heading: string;
  intro: string;
  stepsHeading: string;
  steps: Array<{ title: string; description: string }>;
  outputHeading: string;
  outputs: string[];
  detailHeading: string;
  detail: string;
  audience: string;
  /** Worked example rendered from real exporter/audit/scorer output (see evidence.tsx). */
  evidence?: EvidenceKind;
  related: Array<{ label: string; href: string }>;
}

export function SolutionPage({ content }: { content: SolutionPageContent }) {
  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 pt-5">
          <nav aria-label="Breadcrumb" className="font-mono text-xs text-muted-foreground">
            <Link href="/" className="hover:text-foreground">Home</Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page" className="text-foreground">{content.eyebrow}</span>
          </nav>
        </div>

        <section className="border-b border-border py-16 sm:py-20 lg:py-24">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-end">
            <div className="max-w-3xl space-y-6">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-accent">{content.eyebrow}</p>
              <h1 className="font-display text-4xl leading-[1.04] tracking-tight text-balance sm:text-5xl lg:text-6xl">
                {content.heading}
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground text-pretty sm:text-lg">
                {content.intro}
              </p>
              <Link
                href="/dashboard"
                className="inline-flex min-h-11 items-center gap-2 rounded-sm bg-accent px-5 font-mono text-xs uppercase text-accent-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Try Tokenlift <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <aside className="border border-border bg-card p-5 sm:p-6" aria-label="What Tokenlift produces">
              <h2 className="font-display text-xl">Made for real workflows</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{content.audience}</p>
              <Link href="/#examples" className="mt-5 inline-flex font-mono text-xs text-accent hover:underline">
                Explore reference specs <span aria-hidden="true" className="ml-1">→</span>
              </Link>
            </aside>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-12 px-5 py-14 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.7fr)]">
          <div>
            <h2 className="font-display text-3xl tracking-tight text-balance sm:text-4xl">{content.stepsHeading}</h2>
            <ol className="mt-8 divide-y divide-border border-y border-border">
              {content.steps.map((step, index) => (
                <li key={step.title} className="grid gap-3 py-5 sm:grid-cols-[2.5rem_1fr] sm:gap-5">
                  <span className="font-mono text-xs tabular-nums text-accent">0{index + 1}</span>
                  <div>
                    <h3 className="font-medium">{step.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <aside className="h-fit border border-border bg-muted/30 p-5 sm:p-6">
            <h2 className="font-display text-2xl tracking-tight">{content.outputHeading}</h2>
            <ul className="mt-5 space-y-3">
              {content.outputs.map((output) => (
                <li key={output} className="flex gap-2.5 text-sm leading-relaxed">
                  <Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>{output}</span>
                </li>
              ))}
            </ul>
            <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
              Tokenlift is free and open source. Extraction runs without an AI API key; optional synthesis providers are opt-in.
            </p>
          </aside>
        </section>

        {content.evidence ? (
          <div className="pb-12 sm:pb-14">
            <EvidenceSection kind={content.evidence} />
          </div>
        ) : null}

        <section className="border-y border-border bg-card/40">
          <div className="mx-auto grid max-w-6xl gap-5 px-5 py-12 sm:py-14 md:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)] md:gap-12">
            <h2 className="font-display text-2xl tracking-tight sm:text-3xl">{content.detailHeading}</h2>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">{content.detail}</p>
          </div>
        </section>

        <section className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-12 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl tracking-tight">Explore related workflows</h2>
            <nav aria-label="Related Tokenlift guides" className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {content.related.map((item) => (
                <Link key={item.href} href={item.href} className="text-accent underline-offset-4 hover:underline">{item.label}</Link>
              ))}
            </nav>
          </div>
          <Link href="/" className="shrink-0 font-mono text-xs text-muted-foreground hover:text-foreground">Back to Tokenlift home →</Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export function solutionMetadata(content: SolutionPageContent) {
  return {
    title: content.title,
    description: content.description,
    alternates: { canonical: `/${content.slug}` },
    openGraph: {
      title: content.title,
      description: content.description,
      url: `/${content.slug}`,
      type: 'website' as const,
      // Page-level openGraph replaces the root one, so reference the root
      // generated image explicitly or subpages ship without og:image.
      images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: content.title }],
    },
    twitter: {
      card: 'summary_large_image' as const,
      title: content.title,
      description: content.description,
      images: ['/opengraph-image'],
    },
  };
}
