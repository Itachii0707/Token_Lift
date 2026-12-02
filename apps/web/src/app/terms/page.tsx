import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { ScrollReveal } from '@/components/ui/scroll-reveal';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Terms & SSRF Guard',
  description: 'Acceptable use, SSRF network guardrails, and output artifact licensing for Tokenlift.',
};

export default async function TermsPage() {
  const supabase = await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader isAuthenticated={Boolean(user)} />
      <main id="main-content" className="flex-1 mx-auto w-full max-w-3xl px-5 py-14 space-y-8">
        <ScrollReveal>
          <div className="space-y-3 border-b border-border pb-6">
            <h1 className="font-display text-4xl sm:text-5xl text-foreground text-balance">
              Terms &amp; SSRF Guardrails
            </h1>
            <p className="font-mono text-xs text-muted-foreground">
              Effective 2026 · Acceptable Use &amp; Sandboxed Capture
            </p>
          </div>
        </ScrollReveal>

        <div className="space-y-6 text-sm leading-relaxed text-muted-foreground text-pretty max-w-[70ch]">
          <ScrollReveal delay={0.05}>
            <section className="space-y-2">
              <h2 className="font-display text-2xl text-foreground">1. Public Websites Only</h2>
              <p>
                Tokenlift is built for auditing and documenting publicly reachable websites. Every request
                passes DNS and IP blocklist validation preventing access to loopback, link-local,
                cloud metadata (<code className="font-mono text-foreground">169.254.169.254</code>), and
                private RFC 1918 addresses.
              </p>
            </section>
          </ScrollReveal>

          <ScrollReveal delay={0.1}>
            <section className="space-y-2">
              <h2 className="font-display text-2xl text-foreground">2. Respect Brand Assets</h2>
              <p>
                Extracted design tokens, typography metrics, and SVG icons are provided for design
                reference, accessibility auditing, and interoperability. Respect third-party trademarks
                and proprietary font licenses when shipping derivative products.
              </p>
            </section>
          </ScrollReveal>
        </div>

        <div className="pt-4 border-t border-border">
          <Link
            href="/"
            className="font-mono text-xs text-accent hover:underline"
          >
            ← Back to Tokenlift
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
