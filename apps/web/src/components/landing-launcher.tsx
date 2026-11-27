'use client';

import { ArrowRight, Globe } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';

export function LandingLauncher({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [url, setUrl] = useState('');
  const router = useRouter();

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = url.trim();
    if (!cleaned) return;
    const target = `/dashboard?url=${encodeURIComponent(cleaned)}`;
    router.push(isAuthenticated ? target : `/auth?next=${encodeURIComponent(target)}`);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2.5 sm:flex-row sm:items-center max-w-2xl">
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
          className="h-12 pl-10 pr-28 font-mono text-sm shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.05),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none transition-shadow duration-200 focus-visible:shadow-[0px_4px_12px_-2px_rgba(0,0,0,0.08)]"
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center rounded-sm border border-border bg-muted/60 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
          1440px
        </span>
      </div>
      <Button type="submit" size="lg" className="shrink-0 group">
        Extract spec
        <ArrowRight className="size-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5" aria-hidden="true" />
      </Button>
    </form>
  );
}
