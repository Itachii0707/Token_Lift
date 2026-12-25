import type { Metadata } from 'next';
import type { TokensPayload } from '@tokenlift/extractor/browser';
import { CompareView, type CompareItem } from '@/components/compare-view';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { listLocalExtractions } from '@/lib/extractions-store';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { signScreenshotUrl } from '@/lib/supabase/admin';
import { getActiveWorkspaceId } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Compare design systems',
  robots: { index: false, follow: false },
};

export default async function ComparePage() {
  const openAccess = !isSupabaseConfigured();
  const supabase = await createSupabaseServerClient();
  let userItems: CompareItem[] = [];
  const activeUserId = await getActiveWorkspaceId();

  if (supabase && !openAccess && activeUserId) {
    const { data } = await supabase
      .from('extractions')
      .select('id, title, url, tokens, screenshot_url')
      .eq('user_id', activeUserId)
      .eq('status', 'done')
      .order('created_at', { ascending: false })
      .limit(30);

    userItems = await Promise.all(
      (data ?? [])
        .filter((r) => Boolean(r.tokens))
        .map(async (r) => ({
          id: r.id,
          title: r.title || r.url,
          url: r.url,
          tokens: r.tokens as TokensPayload,
          screenshotUrl: r.screenshot_url ? await signScreenshotUrl(r.screenshot_url) : null,
        }))
    );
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
        screenshotUrl: loc.signed_screenshot_url ?? null,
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
