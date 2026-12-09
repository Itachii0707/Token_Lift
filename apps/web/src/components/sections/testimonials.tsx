'use client';

import { ScrollReveal } from '@/components/ui/scroll-reveal';
import { StatCounter } from '@/components/ui/stat-counter';

const GUARANTEES = [
  {
    title: 'Computed OKLCH & WCAG 2.2 Audits',
    detail: 'Reads live rendered styles rather than scraping raw stylesheet text, pairing semantic colors against AA (4.5:1) and AAA (7:1) thresholds.',
    tag: 'Accessibility & Tokens',
    scope: 'packages/extractor/src/audit.ts',
  },
  {
    title: 'Free Figma Starter Drafts Bridge',
    detail: 'Generates single-mode Variable collections, Text Styles, Shadow Effects, and SVG layers with zero Figma OAuth or paid seats required.',
    tag: 'Figma Plugin ZIP',
    scope: 'apps/web/public/figma-plugin',
  },
  {
    title: 'Scroll Bar & Interaction Choreography',
    detail: 'Captures sticky/glass top-bar scroll deltas, cubic-bezier easings, WAAPI keyframes, and hover/focus state diffs across viewports.',
    tag: 'Playwright Motion',
    scope: 'packages/extractor/src/playwright-runner.ts',
  },
];

const STATS = [
  { value: 8, label: 'Export formats', suffix: '' },
  { value: 4, label: 'Extraction layers', suffix: '' },
  { value: 2, label: 'Viewports captured', suffix: '' },
  { value: 0, label: 'API keys required', suffix: '' },
];

export function Testimonials() {
  return (
    <section className="border-b border-border py-20 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 items-start">
          {STATS.map((stat, idx) => (
            <ScrollReveal key={stat.label} delay={idx * 0.08} amount={0.15}>
              <StatCounter
                value={stat.value}
                label={stat.label}
                suffix={stat.suffix}
                className="text-center"
              />
            </ScrollReveal>
          ))}
        </div>

        <div className="mt-16 border-t border-border pt-12">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="font-display text-3xl sm:text-4xl text-foreground text-balance">
              Engineered for verifiable output
            </h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {GUARANTEES.map((item, idx) => (
              <ScrollReveal key={item.title} delay={idx * 0.1} amount={0.15} className="min-w-0">
                <div className="min-w-0 rounded-sm border border-border bg-card p-6 h-full flex flex-col justify-between gap-5">
                  <div className="space-y-2 min-w-0">
                    <h3 className="font-display text-2xl text-foreground text-balance">
                      {item.title}
                    </h3>
                    <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
                      {item.detail}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 min-w-0 font-mono text-xs text-muted-foreground border-t border-border pt-3">
                    <span className="truncate min-w-0">{item.scope}</span>
                    <span className="shrink-0 text-accent">{item.tag}</span>
                  </div>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
