import { LandingHero } from '@/components/landing-hero';
import { LandingBento, LandingFaqAndCta } from '@/components/landing-sections';
import { ShowcaseSwitcher } from '@/components/showcase-switcher';
import { SiteFooter, SiteHeader } from '@/components/site-header';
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
      <SiteHeader isAuthenticated={isAuthenticated} openAccess={openAccess} />

      <main id="main-content" className="flex-1">
        <LandingHero isAuthenticated={isAuthenticated} openAccess={openAccess} />

        <LandingBento />

        {/* Interactive Showcase Example Output */}
        <section id="examples" className="mx-auto max-w-6xl px-4 sm:px-6 py-16 space-y-8 border-b border-border">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="font-display text-4xl sm:text-5xl text-foreground text-balance">
              Reference spec sheets
            </h2>
            <p className="font-mono text-xs text-muted-foreground">
              Interactive output from real extractions — inspect every tab
            </p>
          </div>

          <ShowcaseSwitcher />
        </section>

        <LandingFaqAndCta isAuthenticated={isAuthenticated} openAccess={openAccess} />
      </main>

      <SiteFooter />
    </div>
  );
}
