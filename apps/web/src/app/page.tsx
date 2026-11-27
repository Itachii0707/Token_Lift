import { LandingHero } from '@/components/landing-hero';
import { ShowcaseSwitcher } from '@/components/showcase-switcher';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function LandingPage() {
  const supabase = await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader isAuthenticated={Boolean(user)} />

      <main className="flex-1">
        <LandingHero isAuthenticated={Boolean(user)} />

        {/* Interactive Showcase Example Output */}
        <section id="examples" className="mx-auto max-w-6xl px-5 py-16 space-y-8">
          <h2 className="font-display text-4xl sm:text-5xl text-foreground text-balance">
            Reference spec sheets
          </h2>

          <ShowcaseSwitcher />
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
