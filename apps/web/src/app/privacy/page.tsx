import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { ScrollReveal } from '@/components/ui/scroll-reveal';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Tokenlift handles extracted website tokens, session cookies, and local storage.',
};

export default async function PrivacyPage() {
  const supabase = await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader isAuthenticated={Boolean(user)} />
      <main id="main-content" className="flex-1 mx-auto w-full max-w-3xl px-5 py-14 space-y-8">
        <ScrollReveal>
          <div className="space-y-3 border-b border-border pb-6">
            <h1 className="font-display text-4xl sm:text-5xl text-foreground text-balance">
              Privacy Policy
            </h1>
            <p className="font-mono text-xs text-muted-foreground">
              Effective 2026 · Tokenlift Design &amp; Motion Extraction Engine
            </p>
          </div>
        </ScrollReveal>

        <div className="space-y-6 text-sm leading-relaxed text-muted-foreground text-pretty max-w-[70ch]">
          <ScrollReveal delay={0.05}>
            <section className="space-y-2">
              <h2 className="font-display text-2xl text-foreground">1. What Tokenlift Inspects</h2>
              <p>
                When you submit a public URL, Tokenlift opens the target page inside an isolated headless
                browser solely to read computed CSS styles, font metadata, SVG assets, layout metrics,
                and animation timings. Private or internal network ranges are blocked at the DNS layer.
              </p>
            </section>
          </ScrollReveal>

          <ScrollReveal delay={0.1}>
            <section className="space-y-2">
              <h2 className="font-display text-2xl text-foreground">2. Private Browser Workspaces &amp; Sharing</h2>
              <p>
                Each visitor receives an isolated anonymous workspace cookie so extraction history on{' '}
                <code className="font-mono text-foreground">/dashboard</code> and{' '}
                <code className="font-mono text-foreground">/compare</code> remains private to your
                own browser. Public share links (
                <code className="font-mono text-foreground">/s/[id]</code>) remain disabled by default
                until you explicitly toggle sharing on inside an extraction spec sheet.
              </p>
            </section>
          </ScrollReveal>

          <ScrollReveal delay={0.15}>
            <section className="space-y-2">
              <h2 className="font-display text-2xl text-foreground">3. Cookies &amp; Preferences</h2>
              <p>
                Tokenlift stores only an HTTP-only workspace ID cookie (so your extracted specs are
                isolated from other visitors) and a{' '}
                <code className="font-mono text-foreground">tokenlift-theme</code> preference in browser
                storage for Light/Dark mode persistence.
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
