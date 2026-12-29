import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import type { GuideContent } from '@/lib/guides';

export interface GuideLink {
  label: string;
  href: string;
}

/** Server-rendered code block: visible and crawlable without JavaScript. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <pre
      tabIndex={0}
      role="region"
      aria-label={label}
      className="mt-3 overflow-x-auto border border-border bg-muted/40 px-4 py-3 font-mono text-xs leading-relaxed text-foreground"
    >
      <code>{code}</code>
    </pre>
  );
}

export function GuideLayout({
  guide,
  related,
  children,
}: {
  guide: GuideContent;
  related: GuideLink[];
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 pt-5">
          <nav aria-label="Breadcrumb" className="font-mono text-xs text-muted-foreground">
            <Link href="/" className="hover:text-foreground">Home</Link>
            <span aria-hidden="true"> / </span>
            <Link href="/guides" className="hover:text-foreground">Guides</Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page" className="text-foreground">{guide.eyebrow}</span>
          </nav>
        </div>

        <section className="border-b border-border py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-5">
            <div className="max-w-3xl space-y-5">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-accent">{guide.eyebrow}</p>
              <h1 className="font-display text-4xl leading-[1.04] tracking-tight text-balance sm:text-5xl">
                {guide.title}
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground text-pretty sm:text-lg">
                {guide.description}
              </p>
            </div>
          </div>
        </section>

        <article className="mx-auto w-full max-w-6xl px-5 py-12">
          <div className="max-w-[72ch] [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:tracking-tight [&_h2]:text-balance [&_h3]:mt-6 [&_h3]:font-medium [&_ol]:mt-3 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_ol]:text-sm [&_ol]:leading-relaxed [&_ol]:text-muted-foreground [&_p]:mt-3 [&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-muted-foreground [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ul]:text-sm [&_ul]:leading-relaxed [&_ul]:text-muted-foreground sm:[&_ol]:text-base sm:[&_p]:text-base sm:[&_ul]:text-base [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-foreground">
            {children}
          </div>
        </article>

        <section className="border-t border-border">
          <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-12 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-2xl tracking-tight">Keep going</h2>
              <nav aria-label="Related Tokenlift pages" className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {related.map((item) => (
                  <Link key={item.href} href={item.href} className="text-accent underline-offset-4 hover:underline">
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-sm bg-accent px-5 font-mono text-xs uppercase text-accent-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:self-center"
            >
              Try Tokenlift <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export function guideMetadata(guide: GuideContent) {
  return {
    title: guide.title,
    description: guide.description,
    alternates: { canonical: `/${guide.slug}` },
    openGraph: {
      title: guide.title,
      description: guide.description,
      url: `/${guide.slug}`,
      type: 'website' as const,
      images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: guide.title }],
    },
    twitter: {
      card: 'summary_large_image' as const,
      title: guide.title,
      description: guide.description,
      images: ['/opengraph-image'],
    },
  };
}
