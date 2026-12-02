'use client';

import { ArrowRight, Globe, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';

const SAMPLE_TARGETS = ['https://vercel.com', 'https://supabase.com', 'https://resend.com'];

export function LandingLauncher({
  isAuthenticated,
  openAccess = false,
}: {
  isAuthenticated: boolean;
  openAccess?: boolean;
}) {
  const [url, setUrl] = useState('');
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const router = useRouter();

  const launchTarget = async (rawUrl: string) => {
    const cleaned = rawUrl.trim();
    if (!cleaned || launching) return;
    setError(null);

    if (!openAccess && !isAuthenticated) {
      const target = `/dashboard?url=${encodeURIComponent(cleaned)}`;
      router.push(`/auth?next=${encodeURIComponent(target)}`);
      return;
    }

    setLaunching(true);
    try {
      const res = await fetch('/api/extractions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned, viewports: ['desktop'] }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !json.id) {
        setError(json.error || 'Could not start extraction for this URL.');
        setLaunching(false);
        return;
      }
      router.push(`/extractions/${json.id}`);
    } catch {
      setError('Network error starting extraction. Check your connection and retry.');
      setLaunching(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void launchTarget(url);
  };

  return (
    <div className="space-y-3 max-w-2xl">
      <form onSubmit={onSubmit} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1 group">
          <Globe
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground transition-colors duration-150 group-focus-within:text-accent"
            aria-hidden="true"
          />
          <Input
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Enter your URL here"
            aria-label="Website URL to extract"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            required
            className="h-12 pl-10 pr-24 font-mono text-sm shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none transition-shadow duration-200 focus-visible:shadow-[0px_4px_12px_-2px_rgba(0,0,0,0.08)]"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center rounded-sm border border-border bg-muted/70 px-2 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            1440px
          </span>
        </div>
        <Button type="submit" size="lg" disabled={launching} className="shrink-0 group">
          {launching ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Extracting…
            </>
          ) : (
            <>
              Extract spec
              <ArrowRight
                className="size-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </>
          )}
        </Button>
      </form>

      <AnimatePresence>
        {error && (
          <motion.div
            id={errorId}
            role="alert"
            aria-live="polite"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2 font-mono text-xs text-destructive"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
        <span className="mr-1">Try:</span>
        {SAMPLE_TARGETS.map((sample) => {
          const host = sample.replace('https://', '');
          return (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setUrl(sample);
                setError(null);
              }}
              className="rounded-sm border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground hover:border-accent/50 hover:text-foreground transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
            >
              {host}
            </button>
          );
        })}
      </div>
    </div>
  );
}
