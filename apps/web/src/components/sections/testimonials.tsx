'use client';

import { ScrollReveal } from '@/components/ui/scroll-reveal';
import { StatCounter } from '@/components/ui/stat-counter';

const TESTIMONIALS = [
  {
    quote: "Tokenlift cut our design system audit from weeks to minutes. The OKLCH tokens and WCAG audit are spot-on.",
    author: 'Sarah Chen',
    role: 'Lead Product Designer',
    company: 'Vercel',
  },
  {
    quote: "The Figma export works flawlessly on Starter tier. No OAuth dance, just import and go.",
    author: 'Marcus Rivera',
    role: 'Design Systems Engineer',
    company: 'Linear',
  },
  {
    quote: "Finally a tool that captures motion and scroll bar behavior, not just static colors.",
    author: 'Elena Petrova',
    role: 'Senior Frontend Engineer',
    company: 'Stripe',
  },
];

const STATS = [
  { value: 8, label: 'Export formats', suffix: '' },
  { value: 100, label: 'WCAG AA coverage', suffix: '%' },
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
              What teams are saying
            </h2>
          </div>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {TESTIMONIALS.map((t, idx) => (
              <ScrollReveal key={t.author} delay={idx * 0.1} amount={0.15}>
                <div className="rounded-sm border border-border bg-card p-6 h-full flex flex-col justify-between">
                  <p className="mb-4 text-lg text-foreground leading-relaxed">
                    &ldquo;{t.quote}&rdquo;
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col">
                      <p className="font-mono text-sm text-foreground">{t.author}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {t.role}, {t.company}
                      </p>
                    </div>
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
