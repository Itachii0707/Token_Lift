import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// Workspace routes are private app surface, never search results
// (robots.ts also disallows them as defense in depth).
export const metadata: Metadata = {
  title: 'Workspace',
  robots: { index: false, follow: false },
};

export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const openAccess = !isSupabaseConfigured();
  const supabase = await createSupabaseServerClient();

  let user: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, unknown>;
  } | null = null;

  if (supabase && !openAccess) {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  }

  if (!openAccess && (!supabase || !user)) {
    redirect('/login');
  }

  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const userLabel =
    !openAccess && user
      ? (typeof meta.full_name === 'string' && meta.full_name) ||
        (typeof meta.name === 'string' && meta.name) ||
        (user.email ? user.email.split('@')[0] : null)
      : null;

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader isAuthenticated={Boolean(user)} openAccess={openAccess} userLabel={userLabel} />
      <main id="main-content" className="flex-1 mx-auto w-full max-w-6xl px-5 py-10 min-w-0 overflow-x-clip">{children}</main>
      <SiteFooter />
    </div>
  );
}
