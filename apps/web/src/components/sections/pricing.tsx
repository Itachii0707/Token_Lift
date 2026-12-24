'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { ScrollReveal } from '@/components/ui/scroll-reveal';

const PLANS = [
  {
    name: 'Open Web Studio',
    price: '$0',
    cadence: 'forever · OSS Mode',
    description: 'Run live extractions directly in your browser with zero login required',
    features: [
      'Desktop (1440px) + Mobile (390px) capture',
      'Multi-page crawl & drift analysis',
      'WCAG 2.2 contrast & CSS telemetry audit',
      'design.md, Tailwind v4, shadcn, DTCG exports',
      'Local SQLite persistence & public share links',
    ],
    popular: true,
    cta: 'Open workspace',
    href: '/dashboard',
  },
  {
    name: 'Figma Starter Bundle',
    price: '$0',
    cadence: 'no OAuth required',
    description: 'Drop extracted tokens and SVGs into Personal Drafts on free Figma',
    features: [
      'Single-mode Variable Collection JSON',
      'Manifest-ready Figma plugin ZIP download',
      'Text styles, shadow effects & SVG vectors',
      'Zero Figma Enterprise / Developer seat needed',
    ],
    popular: false,
    cta: 'Inspect examples',
    href: '/#examples',
  },
  {
    name: 'Self-Hosted Engine',
    price: '$0',
    cadence: 'MIT · Docker / Node 22',
    description: 'Deploy on Railway, Docker, or locally with optional Supabase / Redis',
    features: [
      'SSRF DNS & private-IP request guard',
      'Playwright Chromium + heuristic synthesizer',
      'Side-by-side spec comparison workbench',
      'Full REST & SSE streaming extraction API',
    ],
    popular: false,
    cta: 'Compare systems',
    href: '/compare',
  },
];

export function Pricing() {
  return (
    <section id="pricing" className="border-b border-border py-20 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <ScrollReveal>
            <h2 className="font-display text-3xl sm:text-4xl text-foreground text-balance">
              Open-source &amp; free by design
            </h2>
          </ScrollReveal>
          <ScrollReveal delay={0.1}>
            <p className="text-lg text-muted-foreground leading-relaxed">
              Every extraction format, Figma plugin ZIP, and Playwright analyzer works locally or in
              OSS Mode with zero paywalls.
            </p>
          </ScrollReveal>
        </div>

        <div className="grid gap-6 sm:grid-cols-3">
          {PLANS.map((plan, idx) => (
            <ScrollReveal key={plan.name} delay={idx * 0.1} amount={0.15}>
              <div
                className={`rounded-sm border border-border bg-card p-8 sm:p-10 h-full flex flex-col ${
                  plan.popular
                    ? 'ring-1 ring-accent shadow-lg'
                    : ''
                }`}
              >
                <div className="mb-6">
                  <h3 className="font-display text-xl sm:text-2xl text-foreground">
                    {plan.name}
                  </h3>
                  {plan.popular && (
                    <span className="mt-2 inline-flex items-center gap-1.5 rounded-sm border border-accent/30 bg-accent/8 px-2.5 py-0.5 font-mono text-xs text-accent uppercase">
                      Default Open Mode
                    </span>
                  )}
                </div>
                <div className="mb-6">
                  <span className="font-display text-3xl sm:text-4xl text-foreground tabular-nums">
                    {plan.price}
                  </span>
                  <span className="ml-2 font-mono text-xs text-muted-foreground">
                    {plan.cadence}
                  </span>
                </div>
                <p className="mb-6 text-sm text-muted-foreground text-pretty">
                  {plan.description}
                </p>
                <ul className="space-y-3 mb-8 flex-1">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-3 font-mono text-xs text-muted-foreground">
                      <span className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-sm border border-accent/20 bg-accent/5 text-accent">
                        <Check className="size-3" aria-hidden="true" />
                      </span>
                      <span className="leading-relaxed">{feature}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href={plan.href}
                  className={`inline-flex h-11 w-full items-center justify-center rounded-sm font-mono text-xs uppercase transition-all duration-150 active:scale-[0.985] ${
                    plan.popular
                      ? 'bg-accent text-accent-foreground hover:opacity-90'
                      : 'border border-border bg-card text-foreground hover:bg-muted/70'
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
