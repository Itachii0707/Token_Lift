'use client';

import { Check, Layers, Play, SlidersHorizontal } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';
import { LandingLauncher } from './landing-launcher';
import { useToast } from './ui/toast';

const HERO_PHRASES = ['Reverse-engineer', 'any website', 'into a'];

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

export function LandingHero({
  isAuthenticated,
  openAccess = false,
}: {
  isAuthenticated: boolean;
  openAccess?: boolean;
}) {
  const { toast } = useToast();
  const [specimenId, setSpecimenId] = useState<'linear' | 'stripe' | 'apple'>('linear');
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [curveTick, setCurveTick] = useState(0);

  const specimen = HERO_SPECIMENS.find((s) => s.id === specimenId) ?? HERO_SPECIMENS[0];

  const enter = (delay: number, y = 10) => ({
    initial: { opacity: 0, y },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.36, delay, ease: [0.16, 1, 0.3, 1] as const },
  });

  const copySwatch = async (hex: string) => {
    try {
      await navigator.clipboard?.writeText(hex);
    } catch {
      // ignore clipboard errors in headless environments
    }
    setCopiedHex(hex);
    toast({ title: `Copied ${hex}`, description: `${specimen.label} specimen color token` });
    setTimeout(() => setCopiedHex(null), 1400);
  };

  return (
    <section className="relative border-b border-border overflow-hidden">
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-16 lg:py-20">
        <div className="grid gap-10 lg:gap-12 lg:grid-cols-12 lg:items-center">
          <div className="space-y-5 sm:space-y-6 lg:col-span-7 min-w-0">
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[4rem] leading-[0.98] tracking-tight text-foreground text-balance">
              {HERO_PHRASES.map((phrase, idx) => (
                <span key={phrase} className="inline-block overflow-hidden align-bottom mr-[0.22em]">
                  <motion.span
                    initial={{ y: '105%', opacity: 0 }}
                    animate={{ y: '0%', opacity: 1 }}
                    transition={{
                      duration: 0.42,
                      delay: idx * 0.055,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="inline-block"
                  >
                    {phrase}
                  </motion.span>
                </span>
              ))}
              <span className="inline-block overflow-hidden align-bottom mr-[0.22em]">
                <motion.span
                  initial={{ y: '105%', opacity: 0 }}
                  animate={{ y: '0%', opacity: 1 }}
                  transition={{ duration: 0.44, delay: 0.17, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-block text-accent font-kinetic-underline font-hover-glide cursor-default"
                >
                  design.md
                </motion.span>
              </span>
              <span className="inline-block overflow-hidden align-bottom">
                <motion.span
                  initial={{ y: '105%', opacity: 0 }}
                  animate={{ y: '0%', opacity: 1 }}
                  transition={{ duration: 0.44, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-block"
                >
                  spec
                </motion.span>
              </span>
            </h1>

            <motion.p
              {...enter(0.14, 8)}
              className="max-w-xl text-base sm:text-lg text-muted-foreground leading-relaxed text-pretty"
            >
              Tokenlift inspects live DOM styles, OKLCH palettes, typography scales, Top &amp; Bottom
              bar scroll transitions, and component anatomy—outputting an AI-ready{' '}
              <code className="font-mono text-foreground">design.md</code>, Tailwind v4 theme, shadcn
              variables, and a free-tier Figma payload.
            </motion.p>

            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.42, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformOrigin: 'left center' }}
              className="h-px w-full max-w-xl bg-border"
            />

            <motion.div {...enter(0.22, 8)} className="space-y-4">
              <LandingLauncher isAuthenticated={isAuthenticated} openAccess={openAccess} />
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs text-muted-foreground">
                <Link href="/dashboard" className="font-hover-glide hover:text-foreground">
                  Open workspace →
                </Link>
                <Link href="#examples" className="font-hover-glide hover:text-foreground">
                  Inspect reference specs
                </Link>
                <span>8 export formats · WCAG 2.2 AA · SSRF guarded</span>
              </div>
            </motion.div>
          </div>

          {/* Interactive Live Specimen Workbench */}
          <motion.div {...enter(0.16, 12)} className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-sm border border-border bg-card p-5 sm:p-6 space-y-5 shadow-[0px_0px_0px_1px_rgba(0,0,0,0.06),0px_1px_1px_-0.5px_rgba(0,0,0,0.06),0px_3px_3px_-1.5px_rgba(0,0,0,0.06),0px_6px_6px_-3px_rgba(0,0,0,0.06),0px_12px_12px_-6px_rgba(0,0,0,0.06),0px_24px_24px_-12px_rgba(0,0,0,0.06)] dark:shadow-none">
              {/* Scoped blueprint dot-grid inside the live specimen frame */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 grid-paper opacity-35 ambient-grid-motion"
              />

              <div className="relative space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
                  <div className="flex items-center gap-2 font-mono text-xs text-foreground">
                    <FileBadgeIcon />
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
                                <Check className="size-3" aria-hidden="true" />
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
                        <Layers className="size-3 text-accent" aria-hidden="true" />
                        Easing Curve
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurveTick((t) => t + 1)}
                        aria-label="Replay motion curve preview"
                        className="inline-flex items-center gap-1 border border-border bg-card px-1.5 py-0.5 text-[11px] text-foreground hover:border-accent/60 transition-colors cursor-pointer tabular-nums"
                      >
                        <Play className="size-2.5 text-accent" aria-hidden="true" />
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
                        <SlidersHorizontal className="size-3 text-accent" aria-hidden="true" />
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

function FileBadgeIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="size-4 text-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <path d="M5 2.5h6.5L15.5 6.5V17.5H5V2.5Z" />
      <path d="M11.5 2.5V6.5H15.5" />
      <path d="M7.5 10.5H12.5" />
      <path d="M7.5 13.5H10.5" />
    </svg>
  );
}
