import { PrimaryNav } from '@/components/nav/primary-nav';
import { Hero } from '@/components/sections/hero';
import { Features } from '@/components/sections/features';
import { Testimonials } from '@/components/sections/testimonials';
import { Pricing } from '@/components/sections/pricing';
import { CTA } from '@/components/sections/cta';
import { Footer } from '@/components/sections/footer';
import { ShowcaseSwitcher } from '@/components/showcase-switcher';
import { ScrollReveal } from '@/components/ui/scroll-reveal';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function LandingPage() {
  const openAccess = !isSupabaseConfigured();
  const supabase = openAccess ? null : await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  const isAuthenticated = Boolean(user);

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <PrimaryNav isAuthenticated={isAuthenticated} openAccess={openAccess} />

      <main id="main-content" className="flex-1">
        <Hero isAuthenticated={isAuthenticated} openAccess={openAccess} />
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
                Interactive output from real extractions — inspect every tab
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.08} amount={0.08}>
            <ShowcaseSwitcher />
          </ScrollReveal>
        </section>

        <Testimonials />
        <Pricing />
        <CTA />
      </main>

      <Footer />
    </div>
  );
}
