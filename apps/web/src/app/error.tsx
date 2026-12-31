'use client';

import { useEffect } from 'react';
import { SiteFooter, SiteHeader } from '@/components/site-header';
import { Button } from '@/components/ui/button';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Stale-tab recovery: after a redeploy, an already-open page requests JS
  // chunks from the previous deployment that no longer exist ("Loading chunk
  // N failed"). Reload once (loop-guarded) to pick up the current build
  // instead of stranding the user on this screen.
  const isChunkError = /Loading chunk|ChunkLoadError|dynamically imported module/i.test(error.message ?? '');

  useEffect(() => {
    console.error('[tokenlift-error]', error);
    if (!isChunkError) return;
    try {
      const key = 'tokenlift-chunk-reload';
      const [countRaw, tsRaw] = (sessionStorage.getItem(key) ?? '0:0').split(':');
      const count = Date.now() - Number(tsRaw) > 60_000 ? 0 : Number(countRaw);
      if (count < 2) {
        sessionStorage.setItem(key, `${count + 1}:${Date.now()}`);
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  }, [error, isChunkError]);

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1 flex items-center justify-center px-5 py-20">
        <div className="max-w-md space-y-5 border border-border bg-card p-8 rounded-sm">
          <p className="font-mono text-xs uppercase text-destructive">Runtime Error</p>
          <h1 className="font-display text-4xl text-foreground text-balance">Something went off-grid</h1>
          <p className="text-sm text-muted-foreground text-pretty">
            {error.message || 'An unexpected error occurred while rendering this page.'}
          </p>
          <Button
            onClick={() => {
              if (isChunkError) {
                window.location.reload();
              } else {
                reset();
              }
            }}
          >
            Try again
          </Button>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
