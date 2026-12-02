import type { TokensPayload } from '@tokenlift/extractor/browser';
import { CompareView, type CompareItem } from '@/components/compare-view';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { listLocalExtractions } from '@/lib/extractions-store';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ComparePage() {
  const openAccess = !isSupabaseConfigured();
  const supabase = await createSupabaseServerClient();
  let userItems: CompareItem[] = [];
  let activeUserId: string | undefined = openAccess ? 'usr_demo_studio' : undefined;

  if (supabase && !openAccess) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      activeUserId = user.id;
      const { data } = await supabase
        .from('extractions')
        .select('id, title, url, tokens')
        .eq('user_id', user.id)
        .eq('status', 'done')
        .order('created_at', { ascending: false })
        .limit(30);

      userItems = (data ?? [])
        .filter((r) => Boolean(r.tokens))
        .map((r) => ({
          id: r.id,
          title: r.title || r.url,
          url: r.url,
          tokens: r.tokens as TokensPayload,
        }));
    }
  }

  const localItems = activeUserId ? listLocalExtractions(activeUserId) : [];
  const seenIds = new Set(userItems.map((u) => u.id));
  for (const loc of localItems) {
    if (loc.status === 'done' && loc.tokens && !seenIds.has(loc.id)) {
      userItems.push({
        id: loc.id,
        title: loc.title || loc.url,
        url: loc.url,
        tokens: loc.tokens,
      });
      seenIds.add(loc.id);
    }
  }

  const presetItems: CompareItem[] = SHOWCASE_PRESETS.map((p) => ({
    id: `preset-${p.id}`,
    title: `${p.label} (Showcase)`,
    url: p.tokens.meta.finalUrl,
    tokens: p.tokens,
  }));

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="font-display text-4xl text-foreground text-balance">Compare design systems</h1>
      </div>
      <CompareView items={[...userItems, ...presetItems]} />
    </div>
  );
}
