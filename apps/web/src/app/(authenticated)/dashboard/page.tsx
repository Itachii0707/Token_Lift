import { DashboardClient, type HistoryItem } from '@/components/dashboard-client';
import { listLocalExtractions } from '@/lib/extractions-store';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const { url } = await searchParams;
  const supabase = await createSupabaseServerClient();

  let history: HistoryItem[] = [];
  let activeUserId = 'usr_demo_studio';
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      activeUserId = user.id;
      const { data } = await supabase
        .from('extractions')
        .select('id, url, title, status, step, viewports, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      history = (data ?? []) as HistoryItem[];
    }
  }

  // Strictly scope local extractions to the currently authenticated user (zero cross-tenant leakage)
  const localList = listLocalExtractions(activeUserId);
  const seenIds = new Set(history.map((h) => h.id));
  for (const loc of localList) {
    if (!seenIds.has(loc.id)) {
      history.push({
        id: loc.id,
        url: loc.url,
        title: loc.title || loc.url,
        status: loc.status,
        step: loc.step,
        viewports: loc.viewports,
        created_at: loc.created_at,
      });
      seenIds.add(loc.id);
    }
  }

  history.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  return (
    <DashboardClient
      initialUrl={url ?? ''}
      initialHistory={history}
    />
  );
}
