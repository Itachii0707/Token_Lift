import { redirect } from 'next/navigation';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { WelcomeGreet } from '@/components/welcome-greet';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const openAccess = !isSupabaseConfigured();
  const supabase = openAccess ? null : await createSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;

  // The welcome/workspace greeting is for signed-in users; in hosted mode send
  // logged-out visitors to login (and back here afterwards) instead of showing
  // a workspace page whose quick-launch can only fail with 401.
  if (!openAccess && !user) {
    redirect('/login?next=%2Fwelcome');
  }

  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    !openAccess && user
      ? (typeof meta.full_name === 'string' && meta.full_name) ||
        (typeof meta.user_name === 'string' && meta.user_name) ||
        (typeof meta.name === 'string' && meta.name) ||
        (user.email ? user.email.split('@')[0] : null)
      : null;

  const provider =
    !openAccess && typeof user?.app_metadata?.provider === 'string'
      ? user.app_metadata.provider
      : null;

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader isAuthenticated={Boolean(user)} openAccess={openAccess} userLabel={displayName} />
      <main id="main-content" className="flex-1">
        <WelcomeGreet displayName={displayName} provider={provider} nextPath={next} />
      </main>
      <SiteFooter />
    </div>
  );
}
