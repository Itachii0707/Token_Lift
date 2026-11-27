import { redirect } from 'next/navigation';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect('/auth');
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/auth');
  }

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader isAuthenticated />
      <main className="flex-1 mx-auto w-full max-w-6xl px-5 py-10 min-w-0 overflow-x-clip">{children}</main>
      <SiteFooter />
    </div>
  );
}
