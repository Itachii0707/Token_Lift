'use client';

import { ArrowRight, Globe, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { GradientText } from '@/components/ui/gradient-text';
import { Input } from '@/components/ui/input';
import { KineticText } from '@/components/ui/kinetic-text';
import { useToast } from '@/components/ui/toast';
import { isSupabaseConfigured } from '@/lib/demo-auth';

const HERO_PHRASES = ['Reverse-engineer', 'any website', 'into a'];
const SAMPLE_TARGETS = ['https://vercel.com', 'https://supabase.com', 'https://resend.com'];

interface HeroSpecimen {
  id: 'linear' | 'stripe' | 'apple';
  label: string;
  domain: string;
  swatches: Array<{ hex: string; role: string }>;
  easing: string;
  bezier: [number, number, number, number];
  durationMs: number;
  inkRatio: string;
  signalRatio: string;
  barBehavior: string;
  typeSummary: string;
}

const HERO_SPECIMENS: HeroSpecimen[] = [
  {
    id: 'linear',
    label: 'Linear',
    domain: 'linear.app',
    swatches: [
      { hex: '#08090a', role: 'surface' },
      { hex: '#111316', role: 'card' },
      { hex: '#f7f8f8', role: 'ink' },
      { hex: '#5e6ad2', role: 'accent' },
      { hex: '#8a8f98', role: 'muted' },
    ],
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    bezier: [0.22, 1, 0.36, 1],
    durationMs: 240,
    inkRatio: '18.2:1 · AAA',
    signalRatio: '4.68:1 · AA',
    barBehavior: 'glass-on-scroll',
    typeSummary: 'Inter · 64px / 16px · -0.03em',
  },
  {
    id: 'stripe',
    label: 'Stripe',
    domain: 'stripe.com',
    swatches: [
      { hex: '#ffffff', role: 'surface' },
      { hex: '#f6f9fc', role: 'card' },
      { hex: '#0a2540', role: 'ink' },
      { hex: '#635bff', role: 'accent' },
      { hex: '#425466', role: 'muted' },
    ],
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    bezier: [0.16, 1, 0.3, 1],
    durationMs: 220,
    inkRatio: '15.1:1 · AAA',
    signalRatio: '4.94:1 · AA',
    barBehavior: 'sticky-elevate',
    typeSummary: 'Sohne · 56px / 16px · -0.025em',
  },
  {
    id: 'apple',
    label: 'Apple',
    domain: 'apple.com',
    swatches: [
      { hex: '#fbfbfd', role: 'surface' },
      { hex: '#f5f5f7', role: 'card' },
      { hex: '#1d1d1f', role: 'ink' },
      { hex: '#0071e3', role: 'accent' },
      { hex: '#6e6e73', role: 'muted' },
    ],
    easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
    bezier: [0.25, 0.1, 0.25, 1],
    durationMs: 280,
    inkRatio: '16.4:1 · AAA',
    signalRatio: '4.65:1 · AA',
    barBehavior: 'translucent-pin',
    typeSummary: 'SF Pro · 56px / 17px · -0.022em',
  },
];

function bezierSvgPath([x1, y1, x2, y2]: [number, number, number, number]): string {
  const xStart = 6;
  const xEnd = 114;
  const yBottom = 38;
  const yTop = 6;
  const w = xEnd - xStart;
  const h = yBottom - yTop;
  const cx1 = (xStart + x1 * w).toFixed(1);
  const cy1 = (yBottom - y1 * h).toFixed(1);
  const cx2 = (xStart + x2 * w).toFixed(1);
  const cy2 = (yBottom - y2 * h).toFixed(1);
  return `M ${xStart} ${yBottom} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${xEnd} ${yTop}`;
}

export function Hero({
  isAuthenticated = false,
  openAccess = !isSupabaseConfigured(),
}: {
  isAuthenticated?: boolean;
  openAccess?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const urlInputId = useId();
  const errorId = useId();
  const [url, setUrl] = useState('');
  const [launching, setLaunching] = useState(false);
  const [launchProgress, setLaunchProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [specimenId, setSpecimenId] = useState<'linear' | 'stripe' | 'apple'>('linear');
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [curveTick, setCurveTick] = useState(0);

  const specimen = HERO_SPECIMENS.find((s) => s.id === specimenId) ?? HERO_SPECIMENS[0];

  const launchTarget = async (rawUrl: string) => {
    const cleaned = rawUrl.trim();
    if (!cleaned || launching) return;
    setError(null);

    if (!openAccess && !isAuthenticated) {
      router.push(`/dashboard?url=${encodeURIComponent(cleaned)}`);
      return;
    }

    setLaunching(true);
    setLaunchProgress(0);
    try {
      // Simulate extraction progress for visual feedback
      const progressInterval = setInterval(() => {
        setLaunchProgress((p) => (p < 85 ? p + 12 : p));
      }, 150);

      const res = await fetch('/api/extractions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned, viewports: ['desktop'] }),
      });
      clearInterval(progressInterval);
      setLaunchProgress(100);

      const json = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !json.id) {
        setError(json.error || 'Could not start extraction for this URL.');
        setLaunching(false);
        setLaunchProgress(0);
        return;
      }
      router.push(`/extractions/${json.id}`);
    } catch {
      setError('Network error starting extraction. Check your connection and retry.');
      setLaunching(false);
      setLaunchProgress(0);
    }
  };

  const copySwatch = async (hex: string) => {
    try {
      await navigator.clipboard?.writeText(hex);
    } catch {
      // ignore
    }
    setCopiedHex(hex);
    toast({ title: `Copied ${hex}`, description: `${specimen.label} specimen color token` });
    setTimeout(() => setCopiedHex(null), 1400);
  };

  return (
    <section className="relative border-b border-border overflow-hidden py-20 sm:py-24 lg:py-32">
      {/* Ambient decorative grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 grid-paper opacity-20 ambient-grid-motion"
      />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-12 lg:gap-16 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
                Automated Design System Extraction
              </span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[4rem] leading-[0.95] tracking-tight text-foreground">
              <KineticText
                tag="span"
                className="block"
                delay={0}
                duration={0.5}
                stagger={0.04}
              >
                {HERO_PHRASES.join(' ')}
              </KineticText>
              <GradientText className="block mt-2 text-4xl sm:text-5xl lg:text-[4rem] leading-[0.95]">
                design.md
              </GradientText>
              <span className="block mt-2 font-mono text-xs text-muted-foreground">
                spec · AI-ready · export-ready
              </span>
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-xl text-base sm:text-lg text-muted-foreground leading-relaxed text-pretty"
            >
              Tokenlift inspects live DOM styles, OKLCH palettes, typography scales, Top &
              Bottom bar scroll transitions, and component anatomy — outputting an AI-ready{' '}
              <code className="font-mono text-foreground">design.md</code>, Tailwind v4 theme,
              shadcn/ui variables, and a free-tier Figma payload.
            </motion.p>

            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.4, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformOrigin: 'left center' }}
              className="h-px w-full max-w-xl bg-border"
            />

            <div
              className="mt-8 space-y-4"
              style={{ animationDelay: '0.35s' }}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void launchTarget(url);
                }}
                className="flex flex-col gap-3 sm:flex-row sm:items-center"
              >
                <div className="relative flex-1 group">
                  <Globe
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground transition-colors duration-150 group-focus-within:text-accent"
                    aria-hidden="true"
                  />
                  <Input
                    id={urlInputId}
                    name="url"
                    type="text"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="https://example.com"
                    aria-label="Website URL to extract"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? errorId : undefined}
                    required
                    className="h-12 pl-10 pr-24 font-mono text-sm shadow-sm transition-shadow duration-200 focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center rounded-sm border border-border bg-muted/70 px-2 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    1440px
                  </span>
                </div>
                <Button type="submit" size="lg" disabled={launching} className="shrink-0 group relative overflow-hidden">
                  {launching ? (
                    <>
                      <div
                        className="absolute left-0 top-0 h-full w-full bg-accent-foreground/25 origin-left transition-transform duration-150 ease-out"
                        style={{ transform: `scaleX(${launchProgress / 100})` }}
                      />
                      <Loader2 className="relative z-10 size-4 animate-spin" aria-hidden="true" />
                      <span className="relative z-10">Extracting…</span>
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
              {error && (
                <div
                  id={errorId}
                  role="alert"
                  aria-live="polite"
                  className="flex items-center gap-2 rounded-sm border border-destructive/30 bg-destructive/8 px-3 py-2 font-mono text-xs text-destructive"
                >
                  {error}
                </div>
              )}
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

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs text-muted-foreground">
              <Link href="/dashboard" className="font-hover-glide hover:text-foreground">
                Open workspace →
              </Link>
              <Link href="#examples" className="font-hover-glide hover:text-foreground">
                Inspect reference specs
              </Link>
              <span>8 export formats · WCAG 2.2 AA · SSRF guarded</span>
            </div>
          </div>

          {/* Live Specimen Workbench */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5"
          >
            <div className="relative overflow-hidden rounded-sm border border-border bg-card p-5 sm:p-6 space-y-5 shadow-[0px_0px_0px_1px_rgba(0,0,0,0.06),0px_1px_1px_-0.5px_rgba(0,0,0,0.06),0px_3px_3px_-1.5px_rgba(0,0,0,0.06),0px_6px_6px_-3px_rgba(0,0,0,0.06),0px_12px_12px_-6px_rgba(0,0,0,0.06),0px_24px_24px_-12px_rgba(0,0,0,0.06)] dark:shadow-none">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 grid-paper opacity-30 ambient-grid-motion"
              />

              <div className="relative space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
                  <div className="flex items-center gap-2 font-mono text-xs text-foreground">
                    <span className="font-hover-glide cursor-default">design.md</span>
                    <span className="text-muted-foreground">· {specimen.domain}</span>
                  </div>
                  <div
                    className="inline-flex rounded-sm border border-border bg-muted/60 p-0.5"
                    role="group"
                    aria-label="Hero specimen selector"
                  >
                    {HERO_SPECIMENS.map((item) => {
                      const active = item.id === specimen.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSpecimenId(item.id);
                            setCurveTick((t) => t + 1);
                          }}
                          className={`relative px-2 py-0.5 rounded-sm font-mono text-[11px] transition-colors cursor-pointer ${
                            active
                              ? 'text-foreground font-semibold'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="hero-specimen-pill"
                              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                              className="absolute inset-0 rounded-sm bg-card shadow-xs"
                            />
                          )}
                          <span className="relative z-10">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
                    <span>Extracted Palette</span>
                    <span className="tabular-nums">OKLCH + HEX</span>
                  </div>
                  <motion.div
                    key={specimen.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="grid grid-cols-5 gap-1.5"
                  >
                    {specimen.swatches.map((sw, idx) => {
                      const copied = copiedHex === sw.hex;
                      return (
                        <motion.button
                          key={`${specimen.id}-${sw.hex}`}
                          type="button"
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.18, delay: idx * 0.025, ease: [0.16, 1, 0.3, 1] }}
                          onClick={() => copySwatch(sw.hex)}
                          aria-label={`Copy ${sw.role} color ${sw.hex}`}
                          className="group space-y-1 text-left cursor-pointer"
                        >
                          <div
                            className="relative h-9 rounded-sm border border-border transition-transform duration-150 ease-out group-hover:-translate-y-0.5 flex items-center justify-center"
                            style={{ backgroundColor: sw.hex }}
                          >
                            {copied && (
                              <span className="inline-flex size-5 items-center justify-center rounded-full bg-card/90 text-foreground shadow-xs">
                                <span className="size-3" aria-hidden="true">✓</span>
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-muted-foreground truncate tabular-nums">
                            {copied ? 'Copied' : sw.hex}
                          </p>
                        </motion.button>
                      );
                    })}
                  </motion.div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 border-t border-border pt-4">
                  <div className="bg-muted/45 p-3 space-y-2">
                    <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <span className="size-3 text-accent" aria-hidden="true">▶</span>
                        Easing Curve
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurveTick((t) => t + 1)}
                        aria-label="Replay motion curve preview"
                        className="inline-flex items-center gap-1 border border-border bg-card px-1.5 py-0.5 text-[11px] text-foreground hover:border-accent/60 transition-colors cursor-pointer tabular-nums"
                      >
                        <span className="size-2.5 text-accent" aria-hidden="true">▶</span>
                        {specimen.durationMs}ms
                      </button>
                    </div>
                    <svg
                      viewBox="0 0 120 44"
                      className="w-full h-10 overflow-visible"
                      aria-hidden="true"
                    >
                      <line
                        x1="6"
                        y1="38"
                        x2="114"
                        y2="38"
                        stroke="currentColor"
                        strokeOpacity="0.16"
                        strokeDasharray="2 2"
                      />
                      <line
                        x1="6"
                        y1="6"
                        x2="6"
                        y2="38"
                        stroke="currentColor"
                        strokeOpacity="0.16"
                        strokeDasharray="2 2"
                      />
                      <motion.path
                        key={`curve-${specimen.id}-${curveTick}`}
                        d={bezierSvgPath(specimen.bezier)}
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2"
                        strokeLinecap="round"
                        initial={{ pathLength: 0, opacity: 0.35 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{
                          duration: specimen.durationMs / 1000 + 0.32,
                          ease: specimen.bezier,
                        }}
                      />
                      <circle cx="6" cy="38" r="2.5" fill="var(--foreground)" />
                      <circle cx="114" cy="6" r="2.5" fill="var(--accent)" />
                    </svg>
                    <div className="relative h-1.5 w-full rounded-full bg-border overflow-hidden">
                      <motion.div
                        key={`${specimen.id}-${curveTick}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        style={{ transformOrigin: 'left center' }}
                        transition={{
                          duration: specimen.durationMs / 1000 + 0.35,
                          ease: specimen.bezier,
                        }}
                        className="h-full w-full bg-accent rounded-full"
                      />
                    </div>
                    <p className="font-mono text-xs text-muted-foreground truncate">
                      {specimen.easing}
                    </p>
                  </div>

                  <div className="bg-muted/45 p-3 space-y-2">
                    <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <span className="size-3 text-accent" aria-hidden="true">◐</span>
                        WCAG Audit
                      </span>
                      <span className="text-success font-semibold tabular-nums">100% AA</span>
                    </div>
                    <div className="space-y-1.5 pt-1 font-mono text-[11px] tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground whitespace-nowrap">Ink / BG</span>
                        <span className="text-foreground whitespace-nowrap">{specimen.inkRatio}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground whitespace-nowrap">Signal / BG</span>
                        <span className="text-foreground whitespace-nowrap">{specimen.signalRatio}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground whitespace-nowrap">Top Bar</span>
                        <span className="text-accent whitespace-nowrap">{specimen.barBehavior}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <motion.div
                  key={`type-${specimen.id}`}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="border-t border-border pt-3 font-mono text-xs text-muted-foreground flex items-center justify-between gap-2"
                >
                  <span className="truncate">
                    <span className="text-foreground font-medium">Type:</span> {specimen.typeSummary}
                  </span>
                  <span className="text-accent shrink-0 tabular-nums">DTCG · Figma</span>
                </motion.div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
