import type { Metadata } from 'next';
import { AutomationPanel } from '@/components/automation-panel';
import { DashboardClient, type HistoryItem } from '@/components/dashboard-client';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { listLocalExtractions } from '@/lib/extractions-store';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getActiveWorkspaceId } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const { url } = await searchParams;
  const openAccess = !isSupabaseConfigured();
  const supabase = await createSupabaseServerClient();
  const activeUserId = await getActiveWorkspaceId();

  let history: HistoryItem[] = [];
  if (supabase && !openAccess && activeUserId) {
    const { data } = await supabase
      .from('extractions')
      .select('id, url, title, status, step, viewports, created_at')
      .eq('user_id', activeUserId)
      .order('created_at', { ascending: false })
      .limit(50);
    history = (data ?? []) as HistoryItem[];
  }

  // Strictly scope local extractions to the current browser workspace (zero cross-visitor leakage)
  const localList = activeUserId ? listLocalExtractions(activeUserId) : [];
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
    <>
      <DashboardClient initialUrl={url ?? ''} initialHistory={history} />
      <div className="mt-10">
        <AutomationPanel />
      </div>
    </>
  );
}
