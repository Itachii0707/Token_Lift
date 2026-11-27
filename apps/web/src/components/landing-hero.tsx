'use client';

import { Code2, Layers, ScanLine, SlidersHorizontal, Wind } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { LandingLauncher } from './landing-launcher';

const PIPELINE_CAPABILITIES = [
  {
    icon: ScanLine,
    title: 'Browser DOM & Viewport Capture',
    body: 'Renders desktop and mobile viewports behind SSRF DNS guards, resolves @font-face assets, strips consent overlays, and audits inner pages.',
  },
  {
    icon: Wind,
    title: 'Bar, Font & Motion Extraction',
    body: 'Measures Top and Bottom Bar scroll transitions, word/heading reveals, WAAPI animations, easing curves, and hover/focus deltas.',
  },
  {
    icon: Code2,
    title: 'AI-Rebuildable design.md & Figma',
    body: 'Compiles extracted OKLCH palettes, type scales, layout rules, and motion recipes into design.md, Tailwind v4, shadcn, and Figma variables.',
  },
];

const PREVIEW_SWATCHES = ['#111112', '#f4f4ed', '#f25820', '#535450', '#d2ff00'];

export function LandingHero({ isAuthenticated }: { isAuthenticated: boolean }) {
  const prefersReducedMotion = useReducedMotion();

  const enter = (delay: number, y = 14) =>
    prefersReducedMotion
      ? { initial: false, animate: { opacity: 1, y: 0 } }
      : {
          initial: { opacity: 0, y },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.48, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <>
      <section className="relative border-b border-border overflow-hidden">
        {/* Theme-matched subtle ambient blueprint grid & warm paper aura */}
        <div className="pointer-events-none absolute -inset-8 grid-paper opacity-65 ambient-grid-motion" />
        <div className="pointer-events-none absolute -top-24 right-[-6%] size-[540px] rounded-full ambient-warm-aura" />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-24 lg:py-28">
          <div className="grid gap-10 lg:gap-12 lg:grid-cols-12 lg:items-center">
            <div className="space-y-6 sm:space-y-8 lg:col-span-7 min-w-0">
              <motion.h1
                {...enter(0, 16)}
                className="font-display text-4xl sm:text-6xl lg:text-7xl xl:text-[5.25rem] leading-[0.95] tracking-tight text-foreground text-balance"
              >
                Reverse-engineer any live website into a usable{' '}
                <span className="italic text-accent font-hover-glide cursor-default">design.md</span>{' '}
                spec
              </motion.h1>

              <motion.p
                {...enter(0.08, 12)}
                className="max-w-xl text-base sm:text-lg text-muted-foreground leading-relaxed text-pretty"
              >
                Tokenlift inspects live DOM styles, OKLCH palettes, typography scales, Top &amp;
                Bottom bar scroll transitions, and component anatomy—outputting an AI-ready{' '}
                <code className="font-mono text-foreground">design.md</code>, Tailwind theme, shadcn
                variables, and Figma payload.
              </motion.p>

              <motion.div
                {...(prefersReducedMotion
                  ? { initial: false, animate: { scaleX: 1 } }
                  : {
                      initial: { scaleX: 0 },
                      animate: { scaleX: 1 },
                      transition: { duration: 0.55, delay: 0.14, ease: [0.16, 1, 0.3, 1] as const },
                    })}
                style={{ transformOrigin: 'left center' }}
                className="h-px w-full max-w-xl bg-border"
              />

              <motion.div {...enter(0.18, 10)} className="space-y-3.5">
                <LandingLauncher isAuthenticated={isAuthenticated} />
                <div className="flex flex-wrap items-center gap-6 font-mono text-xs text-muted-foreground">
                  <Link href="/dashboard" className="font-hover-glide hover:text-foreground">
                    Open workspace
                  </Link>
                  <Link href="#examples" className="font-hover-glide hover:text-foreground">
                    Inspect reference specs
                  </Link>
                </div>
              </motion.div>
            </div>

            {/* Google Stitch-calibrated live design.md & WCAG workbench blueprint card */}
            <motion.div
              {...enter(0.22, 18)}
              className="lg:col-span-5"
            >
              <div className="rounded-sm border border-border bg-card/95 backdrop-blur-sm p-6 space-y-5 shadow-[0px_0px_0px_1px_rgba(0,0,0,0.06),0px_1px_1px_-0.5px_rgba(0,0,0,0.06),0px_3px_3px_-1.5px_rgba(0,0,0,0.06),0px_6px_6px_-3px_rgba(0,0,0,0.06),0px_12px_12px_-6px_rgba(0,0,0,0.06),0px_24px_24px_-12px_rgba(0,0,0,0.06)] dark:shadow-none">
                <div className="flex items-center justify-between border-b border-border pb-3.5">
                  <div className="flex items-center gap-2 font-mono text-xs text-foreground">
                    <FileBadgeIcon />
                    <span className="font-hover-glide cursor-default">design.md</span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-foreground tabular-nums">
                    OKLCH · DTCG · WCAG AA
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                    <span>Extracted Palette</span>
                    <span className="tabular-nums">OKLCH + HEX</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {PREVIEW_SWATCHES.map((hex) => (
                      <div
                        key={hex}
                        className="group space-y-1 cursor-default"
                      >
                        <div
                          className="h-9 rounded-sm border border-border transition-transform duration-200 ease-out group-hover:-translate-y-0.5"
                          style={{ backgroundColor: hex }}
                        />
                        <p className="font-mono text-[10px] text-muted-foreground truncate tabular-nums">
                          {hex}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Motion dynamics curve visualizer inspired by Stitch Workbench */}
                <div className="grid gap-3 sm:grid-cols-2 border-t border-border pt-4">
                  <div className="rounded-sm border border-border bg-muted/35 p-3 space-y-2">
                    <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Layers className="size-3 text-accent" aria-hidden="true" />
                        Easing Curve
                      </span>
                      <span className="text-foreground tabular-nums">220ms</span>
                    </div>
                    <svg
                      viewBox="0 0 120 48"
                      className="w-full h-11 overflow-visible"
                      aria-hidden="true"
                    >
                      <line x1="6" y1="42" x2="114" y2="42" stroke="currentColor" strokeOpacity="0.16" strokeDasharray="2 2" />
                      <line x1="6" y1="6" x2="6" y2="42" stroke="currentColor" strokeOpacity="0.16" strokeDasharray="2 2" />
                      <path
                        d="M 6 42 C 24 6, 40 6, 114 6"
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <circle cx="6" cy="42" r="2.5" fill="var(--foreground)" />
                      <circle cx="114" cy="6" r="2.5" fill="var(--accent)" />
                    </svg>
                    <p className="font-mono text-[10px] text-muted-foreground truncate">
                      cubic-bezier(0.16, 1, 0.3, 1)
                    </p>
                  </div>

                  <div className="rounded-sm border border-border bg-muted/35 p-3 space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <SlidersHorizontal className="size-3 text-accent" aria-hidden="true" />
                        WCAG Contrast
                      </span>
                      <span className="text-foreground font-semibold tabular-nums">100% AA</span>
                    </div>
                    <div className="space-y-1 pt-1 font-mono text-[10px] tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Ink / Paper</span>
                        <span className="text-foreground">14.8:1 · AAA</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Signal / Paper</span>
                        <span className="text-foreground">4.92:1 · AA</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Top Bar</span>
                        <span className="text-accent">glass-on-scroll</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-sm border border-border bg-muted/45 p-3 font-mono text-[11px] text-muted-foreground leading-relaxed flex items-center justify-between gap-2">
                  <span className="truncate">
                    <span className="text-foreground font-medium">h1:</span> Instrument Serif · kinetic-split
                  </span>
                  <span className="text-accent shrink-0 tabular-nums">Auto-LLM + SQLite</span>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-16 space-y-8">
          <h2 className="font-display text-3xl sm:text-5xl text-foreground text-balance font-hover-glide">
            Three deterministic phases
          </h2>

          <div className="grid gap-px bg-border border border-border sm:grid-cols-2 lg:grid-cols-3 shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none">
            {PIPELINE_CAPABILITIES.map((step, idx) => {
              const Icon = step.icon;
              return (
                <motion.div
                  key={step.title}
                  {...enter(0.12 + idx * 0.06, 10)}
                  className="group bg-card p-6 sm:p-8 space-y-3 transition-all duration-200 hover:bg-muted/40 hover:-translate-y-0.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-accent tabular-nums">0{idx + 1}</span>
                    <Icon
                      className="size-4 text-muted-foreground transition-transform duration-200 ease-out group-hover:scale-110 group-hover:text-accent"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="font-display text-2xl sm:text-3xl text-foreground text-balance font-hover-glide transition-transform duration-200 ease-out group-hover:translate-x-0.5">
                    {step.title}
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
                    {step.body}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>
    </>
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
