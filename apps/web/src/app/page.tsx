import { LazyShowcase } from '@/components/lazy-showcase';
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
            <LazyShowcase />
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
