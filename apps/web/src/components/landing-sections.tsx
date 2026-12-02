'use client';

import {
  ChevronDown,
  Code2,
  Figma,
  MonitorSmartphone,
  ShieldCheck,
  Wind,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from './ui/badge';

const MINI_EXPORT_SNIPPETS = {
  'theme.css': `@theme inline {
  --color-surface-primary: oklch(0.14 0.005 250);
  --color-accent-primary: oklch(0.57 0.16 272);
  --font-display: "Inter", sans-serif;
  --radius-card: 8px;
}`,
  'tokens.dtcg.json': `{
  "color": {
    "accent": {
      "$type": "color",
      "$value": "oklch(0.57 0.16 272)"
    }
  }
}`,
  'design.md': `# Design System Spec
- Base Grid: 4px (WCAG AA: 100%)
- Top Bar: glass-on-scroll (56px)
- Primary Easing: cubic-bezier(0.22, 1, 0.36, 1)`,
} as const;

const FAQS = [
  {
    q: 'Does the Figma plugin require an Enterprise plan or Figma OAuth login?',
    a: 'No. Tokenlift generates a single-mode variable collection JSON and a local manifest-ready Figma plugin ZIP that runs directly inside Personal Drafts on free Figma Starter accounts.',
  },
  {
    q: 'How does Tokenlift capture scroll bar transitions and hover deltas?',
    a: 'During headless Chromium inspection, the engine drives desktop (1440×900) and mobile (390×844) scroll checkpoints, records Top/Bottom Bar backdrop and position deltas, and samples computed CSS/WAAPI before-and-after states.',
  },
  {
    q: 'Is it safe against SSRF or private network probing?',
    a: 'Yes. Every target URL passes protocol and DNS/IP validation blocking localhost, loopback, link-local cloud metadata (169.254.169.254), and RFC 1918 private ranges before Playwright launches.',
  },
  {
    q: 'What export formats are included in every extraction?',
    a: 'Each finished spec ships with design.md, Tailwind v4 @theme CSS, tailwind.config.ts, CSS Custom Properties, shadcn/ui theme variables, Style Dictionary JSON, W3C DTCG tokens, Agent SKILL.md, evidence.json, SVG icon ZIP, and a whole-website bundle.',
  },
  {
    q: 'Can I compare two extracted websites side by side?',
    a: 'Yes. The Compare workbench aligns color roles, typography scale ratios, base spacing grids, radii, motion easings, and detected component blueprints between any two extractions or reference presets.',
  },
];

export function LandingBento() {
  const [miniTab, setMiniTab] = useState<keyof typeof MINI_EXPORT_SNIPPETS>('theme.css');

  return (
    <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20 space-y-8">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
          >
            <h2 className="font-display text-3xl sm:text-5xl text-foreground text-balance max-w-xl">
              What one extraction compiles automatically
            </h2>
            <p className="font-mono text-xs text-muted-foreground tabular-nums">
              Desktop 1440px + Mobile 390px · Multi-page crawl
            </p>
          </motion.div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Tile 1: Wide DOM & Viewport Diffing */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.34, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
              className="surface-interactive lg:col-span-7 rounded-sm border border-border bg-card p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-accent">
                    <MonitorSmartphone className="size-4" aria-hidden="true" />
                    Viewport &amp; Breakpoint Capture
                  </span>
                  <Badge variant="success">
                    <ShieldCheck className="size-3" aria-hidden="true" />
                    SSRF Guarded
                  </Badge>
                </div>
                <h3 className="font-display text-2xl sm:text-3xl text-foreground text-balance">
                  Real computed styles across desktop and mobile
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed text-pretty max-w-xl">
                  Strips cookie overlays, resolves <code className="font-mono text-foreground">@font-face</code>{' '}
                  descriptors, crawls secondary routes for cross-page drift, and records exact mobile
                  scale overrides.
                </p>
              </div>

              <div className="bg-muted/45 p-4 font-mono text-xs tabular-nums space-y-2">
                <div className="grid grid-cols-4 text-[11px] text-muted-foreground border-b border-border pb-1.5">
                  <span>Role</span>
                  <span>1440px</span>
                  <span>390px</span>
                  <span>Delta</span>
                </div>
                <div className="grid grid-cols-4 text-foreground">
                  <span className="font-semibold">h1</span>
                  <span>64px</span>
                  <span>40px</span>
                  <span className="text-accent">-38%</span>
                </div>
                <div className="grid grid-cols-4 text-foreground">
                  <span className="font-semibold">h2</span>
                  <span>40px</span>
                  <span>28px</span>
                  <span className="text-accent">-30%</span>
                </div>
                <div className="grid grid-cols-4 text-foreground">
                  <span className="font-semibold">body</span>
                  <span>16px</span>
                  <span>15px</span>
                  <span className="text-muted-foreground">-6%</span>
                </div>
              </div>
            </motion.div>

            {/* Tile 2: Bar & Motion Telemetry */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.34, delay: 0.09, ease: [0.16, 1, 0.3, 1] }}
              className="surface-interactive lg:col-span-5 rounded-sm border border-border bg-card p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none"
            >
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-accent">
                  <Wind className="size-4" aria-hidden="true" />
                  Bar &amp; Motion Audit
                </span>
                <h3 className="font-display text-2xl sm:text-3xl text-foreground text-balance">
                  Scroll choreography &amp; GPU safety
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
                  Detects sticky/glass top bars, WAAPI keyframes, hover/focus property deltas, and flags
                  layout-thrashing animations vs compositor-safe transforms.
                </p>
              </div>

              <div className="divide-y divide-border bg-muted/45 font-mono text-xs">
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="text-foreground">Top Bar · header</span>
                  <Badge variant="accent">glass-on-scroll</Badge>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="text-foreground">Hero Reveal · WAAPI</span>
                  <Badge variant="success">GPU Safe</Badge>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="text-foreground">CSS Telemetry</span>
                  <span className="text-muted-foreground tabular-nums">!important · z-index</span>
                </div>
              </div>
            </motion.div>

            {/* Tile 3: Interactive Mini Code Export */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.34, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              className="surface-interactive lg:col-span-6 rounded-sm border border-border bg-card p-6 sm:p-8 space-y-5 shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-accent">
                  <Code2 className="size-4" aria-hidden="true" />
                  8 Developer &amp; Agent Formats
                </span>
                <div className="inline-flex rounded-sm border border-border bg-muted/60 p-0.5">
                  {(Object.keys(MINI_EXPORT_SNIPPETS) as Array<keyof typeof MINI_EXPORT_SNIPPETS>).map(
                    (key) => {
                      const active = miniTab === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setMiniTab(key)}
                          className={`relative px-2 py-0.5 rounded-sm font-mono text-[11px] transition-colors cursor-pointer ${
                            active
                              ? 'text-foreground font-semibold'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="bento-mini-export-pill"
                              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                              className="absolute inset-0 rounded-sm bg-card shadow-xs"
                            />
                          )}
                          <span className="relative z-10">{key}</span>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <h3 className="font-display text-2xl sm:text-3xl text-foreground text-balance">
                Drop extracted tokens straight into code
              </h3>

              <motion.pre
                key={miniTab}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-x-auto bg-muted/45 p-3.5 font-mono text-xs leading-relaxed text-foreground"
              >
                {MINI_EXPORT_SNIPPETS[miniTab]}
              </motion.pre>
            </motion.div>

            {/* Tile 4: Free-tier Figma Starter Plugin */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.34, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="surface-interactive lg:col-span-6 rounded-sm border border-border bg-card p-6 sm:p-8 flex flex-col justify-between gap-5 shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-accent">
                    <Figma className="size-4" aria-hidden="true" />
                    Figma Starter Ready
                  </span>
                  <Badge variant="muted">No OAuth Required</Badge>
                </div>
                <h3 className="font-display text-2xl sm:text-3xl text-foreground text-balance">
                  Import variables, text styles, and SVG vectors in one click
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
                  Generates a single-mode Variable Collection, Swatch Board, Text Styles, Shadow Effect
                  Styles, Auto-Layout frames, and clean SVGs compatible with free Personal Drafts.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                {['Color Vars', 'Spacing FLOAT', 'Text Styles', 'SVG Icons'].map((item) => (
                  <div
                    key={item}
                    className="bg-muted/45 px-2.5 py-2 text-center text-foreground transition-colors hover:bg-muted"
                  >
                    {item}
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </section>
  );
}

export function LandingFaqAndCta({
  isAuthenticated,
  openAccess = false,
}: {
  isAuthenticated: boolean;
  openAccess?: boolean;
}) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const directWorkspace = openAccess || isAuthenticated;

  return (
    <>
      {/* Expandable FAQ Stack (#39) */}
      <section className="border-b border-border">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 py-16 sm:py-20 space-y-8">
          <h2 className="font-display text-3xl sm:text-5xl text-foreground text-balance">
            Frequently asked questions
          </h2>

          <div className="divide-y divide-border rounded-sm border border-border bg-card">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-muted/35 transition-colors cursor-pointer"
                  >
                    <span className="font-sans text-sm sm:text-base font-medium text-foreground">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-accent' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <p className="px-5 pb-4 text-sm text-muted-foreground leading-relaxed text-pretty max-w-[60ch]">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Matching Final Conversion Band */}
      <section className="bg-muted/35">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-16 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2 max-w-xl">
            <h2 className="font-display text-3xl sm:text-4xl text-foreground text-balance">
              Inspect your first URL in under 20 seconds
            </h2>
            <p className="text-sm text-muted-foreground text-pretty">
              1-click workspace access with local SQLite persistence, instant <code className="font-mono text-foreground">design.md</code>{' '}
              synthesis, and downloadable website bundles.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href={directWorkspace ? '/dashboard' : '/auth?next=%2Fdashboard'}
              className="inline-flex h-11 items-center gap-2 rounded-sm bg-accent px-5 font-mono text-xs uppercase tracking-[0.14em] text-accent-foreground hover:opacity-90 transition-all duration-150 active:scale-[0.985]"
            >
              {directWorkspace ? 'Open Workspace' : 'Extract a Website'}
            </Link>
            <Link
              href="/compare"
              className="inline-flex h-11 items-center rounded-sm border border-border bg-card px-4 font-mono text-xs text-foreground hover:bg-muted transition-all duration-150 active:scale-[0.985]"
            >
              Compare Systems
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
