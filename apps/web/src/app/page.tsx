import dynamic from 'next/dynamic';
import { PrimaryNav } from '@/components/nav/primary-nav';
import { Hero } from '@/components/sections/hero';
import { Features } from '@/components/sections/features';
import { Testimonials } from '@/components/sections/testimonials';
import { Pricing } from '@/components/sections/pricing';
import { CTA } from '@/components/sections/cta';
import { Faq } from '@/components/sections/faq';
import { Footer } from '@/components/sections/footer';
import { ScrollReveal } from '@/components/ui/scroll-reveal';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { homepageJsonLd } from '@/lib/site';

// The showcase pulls in the full result workspace + browser extractor generators.
// Loading it as a separate chunk keeps that weight out of the landing page's
// initial hydration payload (it renders below the fold and is SSR'd on demand).
const ShowcaseSwitcher = dynamic(
  () => import('@/components/showcase-switcher').then((m) => m.ShowcaseSwitcher),
  {
    loading: () => (
      <div aria-busy="true" className="space-y-6">
        <p className="font-mono text-xs text-muted-foreground">Loading interactive examples…</p>
        <div className="h-96 border border-border bg-muted/35" />
      </div>
    ),
  }
);

export default function LandingPage() {
  const openAccess = !isSupabaseConfigured();

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homepageJsonLd) }}
      />
      <PrimaryNav isAuthenticated={false} openAccess={openAccess} />

      <main id="main-content" className="flex-1">
        <Hero isAuthenticated={false} openAccess={openAccess} />
        <Features />

        {/* Interactive Showcase Example Output */}
        <section
          id="examples"
          className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20 space-y-8 border-b border-border"
        >
          <ScrollReveal>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="font-display text-4xl sm:text-5xl text-foreground text-balance">
                Reference spec sheets
              </h2>
              <p className="font-mono text-xs text-muted-foreground">
                Curated example specs with sample data, in the real output format — inspect every tab
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.08} amount={0.08}>
            <ShowcaseSwitcher />
          </ScrollReveal>
        </section>

        <Testimonials />
        <Pricing />
        <Faq />
        <CTA />
      </main>

      <Footer />
    </div>
  );
}
