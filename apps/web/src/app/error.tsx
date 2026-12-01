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
  useEffect(() => {
    console.error('[tokenlift-error]', error);
  }, [error]);

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1 flex items-center justify-center px-5 py-20">
        <div className="max-w-md space-y-5 border border-border bg-card p-8 rounded-sm">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-destructive">Runtime Error</p>
          <h1 className="font-display text-4xl text-foreground text-balance">Something went off-grid</h1>
          <p className="text-sm text-muted-foreground text-pretty">
            {error.message || 'An unexpected error occurred while rendering this page.'}
          </p>
          <Button onClick={reset}>Try again</Button>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
