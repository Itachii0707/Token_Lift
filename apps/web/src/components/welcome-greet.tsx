'use client';

import { ArrowRight, GitCompare, Layers, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface WelcomeGreetProps {
  displayName?: string | null;
  provider?: string | null;
  nextPath?: string;
}

const CALIBRATION_SWATCHES = [
  { label: 'Paper', token: 'oklch(0.975 0.008 85)', colorClass: 'bg-background' },
  { label: 'Card', token: 'oklch(0.992 0.004 85)', colorClass: 'bg-card' },
  { label: 'Muted', token: 'oklch(0.94 0.01 85)', colorClass: 'bg-muted' },
  { label: 'Ink', token: 'oklch(0.17 0.01 60)', colorClass: 'bg-foreground' },
  { label: 'Signal', token: 'oklch(0.52 0.20 35)', colorClass: 'bg-accent' },
];

export function WelcomeGreet({ displayName, provider, nextPath = '/dashboard' }: WelcomeGreetProps) {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/dashboard';

  const enter = (delay: number, y = 8) => ({
    initial: { opacity: 0, y },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.28, delay, ease: [0.16, 1, 0.3, 1] as const },
  });

  const ruleAnim = (delay: number) => ({
    initial: { scaleX: 0, opacity: 0 },
    animate: { scaleX: 1, opacity: 1 },
    transition: { duration: 0.32, delay, ease: [0.16, 1, 0.3, 1] as const },
  });

  const handleQuickLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = url.trim();
    if (!cleaned || launching) return;
    setLaunchError(null);
    setLaunching(true);
    try {
      const res = await fetch('/api/extractions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned, viewports: ['desktop'] }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !json.id) {
        setLaunchError(json.error || 'Could not start extraction for this URL.');
        setLaunching(false);
        return;
      }
      router.push(`/extractions/${json.id}`);
    } catch {
      router.push(`/dashboard?url=${encodeURIComponent(cleaned)}`);
    }
  };

  return (
    <section className="relative overflow-hidden border-b border-border">
      <div className="relative mx-auto max-w-5xl px-5 py-14 sm:py-20 space-y-10">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {provider ? `Signed in via ${provider}` : 'Ready to inspect live DOM & CSS'}
            </span>
          </div>

          <motion.h1
            {...enter(0.02, 8)}
            className="font-display text-4xl sm:text-6xl lg:text-7xl leading-[0.96] tracking-tight text-foreground text-balance max-w-3xl"
          >
            {displayName ? `Welcome back, ${displayName}.` : 'Tokenlift Workspace'}
          </motion.h1>

          <motion.p
            {...enter(0.06, 6)}
            className="max-w-2xl text-base sm:text-lg text-muted-foreground leading-relaxed text-pretty"
          >
            Paste any public website URL to extract its OKLCH palette, type scale, bar transitions,
            and component blueprints into <code className="font-mono text-foreground">design.md</code>{' '}
            and Figma variables.
          </motion.p>
        </div>

        <motion.div
          {...ruleAnim(0.08)}
          style={{ transformOrigin: 'left center' }}
          className="h-px w-full bg-border"
        />

        <div className="space-y-3">
          <motion.p
            {...enter(0.1, 4)}
            className="font-mono text-xs text-muted-foreground"
          >
            Active surface tokens
          </motion.p>

          <div className="grid gap-px bg-border border border-border grid-cols-2 sm:grid-cols-5">
            {CALIBRATION_SWATCHES.map((swatch, index) => (
              <motion.div
                key={swatch.label}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: 0.1 + index * 0.025,
                  ease: [0.16, 1, 0.3, 1] as const,
                }}
                className="bg-card p-3.5 space-y-2"
              >
                <div className={`h-7 w-full rounded-sm border border-border ${swatch.colorClass}`} />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-foreground">{swatch.label}</span>
                  <span className="font-mono text-[11px] text-muted-foreground truncate tabular-nums">
                    {swatch.token}
                  </span>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        <motion.div {...enter(0.18, 6)} className="space-y-6 pt-2">
          <form onSubmit={handleQuickLaunch} className="space-y-2 max-w-2xl">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                type="text"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (launchError) setLaunchError(null);
                }}
                placeholder="Enter your URL here"
                required
                aria-label="Website URL to extract from welcome page"
                className="h-11 font-mono text-sm"
              />
              <Button type="submit" size="lg" disabled={launching} className="shrink-0">
                {launching ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Extracting…
                  </>
                ) : (
                  <>
                    Start extracting
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </div>
            {launchError && (
              <p role="alert" className="font-mono text-xs text-destructive">
                {launchError}
              </p>
            )}
          </form>

          <div className="grid gap-px bg-border border border-border sm:grid-cols-3 shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none">
            <Link
              href={safeNext}
              className="group bg-card p-5 space-y-1.5 hover:bg-muted/50 transition-colors duration-150"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-accent">Workspace</span>
                <Layers className="size-4 text-muted-foreground group-hover:text-foreground transition-colors" aria-hidden="true" />
              </div>
              <p className="font-display text-2xl text-foreground font-hover-glide">Open Dashboard</p>
              <p className="text-xs text-muted-foreground text-pretty">
                Launch desktop and mobile scans and inspect saved extractions
              </p>
            </Link>

            <Link
              href="/compare"
              className="group bg-card p-5 space-y-1.5 hover:bg-muted/50 transition-all duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-accent">Diff</span>
                <GitCompare className="size-4 text-muted-foreground group-hover:text-foreground transition-colors" aria-hidden="true" />
              </div>
              <p className="font-display text-2xl text-foreground font-hover-glide">Compare Systems</p>
              <p className="text-xs text-muted-foreground text-pretty">
                Inspect palettes, grids, and motion curves side by side
              </p>
            </Link>

            <Link
              href="/#examples"
              className="group bg-card p-5 space-y-1.5 hover:bg-muted/50 transition-all duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-accent">Specs</span>
                <ArrowRight className="size-4 text-muted-foreground group-hover:text-foreground transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
              <p className="font-display text-2xl text-foreground font-hover-glide">Browse Examples</p>
              <p className="text-xs text-muted-foreground text-pretty">
                Explore reference design extractions across Linear, Stripe, and Apple
              </p>
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
