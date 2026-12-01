'use client';

import { ArrowRight, Globe } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';

const SAMPLE_TARGETS = ['https://vercel.com', 'https://supabase.com', 'https://resend.com'];

export function LandingLauncher({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [url, setUrl] = useState('');
  const router = useRouter();

  const launchTarget = (rawUrl: string) => {
    const cleaned = rawUrl.trim();
    if (!cleaned) return;
    const target = `/dashboard?url=${encodeURIComponent(cleaned)}`;
    router.push(isAuthenticated ? target : `/auth?next=${encodeURIComponent(target)}`);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    launchTarget(url);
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
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Enter your URL here"
            aria-label="Website URL to extract"
            required
            className="h-12 pl-10 pr-24 font-mono text-sm shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none transition-shadow duration-200 focus-visible:shadow-[0px_4px_12px_-2px_rgba(0,0,0,0.08)]"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center rounded-sm border border-border bg-muted/70 px-2 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            1440px
          </span>
        </div>
        <Button type="submit" size="lg" className="shrink-0 group">
          Extract spec
          <ArrowRight
            className="size-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
        <span className="mr-1">Try:</span>
        {SAMPLE_TARGETS.map((sample) => {
          const host = sample.replace('https://', '');
          return (
            <button
              key={sample}
              type="button"
              onClick={() => setUrl(sample)}
              className="rounded-sm border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors cursor-pointer"
            >
              {host}
            </button>
          );
        })}
      </div>
    </div>
  );
}
