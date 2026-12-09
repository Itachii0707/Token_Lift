'use client';

import { Code2, Layers, MonitorSmartphone, ShieldCheck, Wind, Figma } from 'lucide-react';
import { CardFeature } from '@/components/ui/card-feature';
import { ScrollReveal } from '@/components/ui/scroll-reveal';

const FEATURES = [
  {
    icon: <Code2 className="size-5" aria-hidden="true" />,
    title: 'Design System Tokens',
    description: 'Extract OKLCH color palettes, typography scales, spacing grids, radii, and shadows into W3C DTCG, Tailwind v4, and shadcn/ui variables.',
  },
  {
    icon: <Layers className="size-5" aria-hidden="true" />,
    title: 'Component Blueprints',
    description: 'Detect headers, heroes, cards, pricing tables, forms, and footers with full anatomy, token usage, and responsive notes.',
  },
  {
    icon: <MonitorSmartphone className="size-5" aria-hidden="true" />,
    title: 'Viewport & Breakpoint Capture',
    description: 'Desktop (1440px) and mobile (390px) inspection with cross-page drift detection and mobile scale overrides.',
  },
  {
    icon: <Wind className="size-5" aria-hidden="true" />,
    title: 'Motion & Bar Audit',
    description: 'Detect sticky/glass top bars, WAAPI keyframes, hover/focus deltas, and flag layout-thrashing vs compositor-safe animations.',
  },
  {
    icon: <ShieldCheck className="size-5" aria-hidden="true" />,
    title: 'WCAG 2.2 Contrast Audit',
    description: 'AA/AAA contrast ratio checking for every color pair with actionable remediation suggestions.',
  },
  {
    icon: <Figma className="size-5" aria-hidden="true" />,
    title: 'Figma Starter Ready',
    description: 'Export variables, text styles, shadow styles, and SVG vectors — no Figma OAuth required, works on free Starter tier.',
  },
];

export function Features() {
  return (
    <section id="features" className="border-b border-border py-20 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <ScrollReveal className="mb-4">
            <h2 className="font-display text-3xl sm:text-4xl text-foreground text-balance">
              Everything one extraction compiles
            </h2>
          </ScrollReveal>
          <ScrollReveal delay={0.1}>
            <p className="text-lg text-muted-foreground leading-relaxed text-pretty">
              Real computed styles from live websites, ready to compile into your design system or
              coding&nbsp;agent.
            </p>
          </ScrollReveal>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, idx) => (
            <ScrollReveal
              key={feature.title}
              delay={idx * 0.08}
              amount={0.15}
            >
              <CardFeature
                icon={feature.icon}
                title={feature.title}
                description={feature.description}
                className="group"
              />
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
