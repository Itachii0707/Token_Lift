'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { ScrollReveal } from '@/components/ui/scroll-reveal';

export function CTA() {
  return (
    <section className="py-20 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <div className="rounded-sm border border-border bg-accent p-8 sm:p-12 text-accent-foreground text-center">
            <h2 className="font-display text-3xl sm:text-4xl text-accent-foreground text-balance mb-4">
              Ready to extract your first design system?
            </h2>
            <p className="text-lg text-accent-foreground/90 mb-8 leading-relaxed">
              Start with an instant extraction. Open-source, no API keys, and no Figma OAuth required.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/dashboard"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-sm bg-card px-6 font-mono text-xs uppercase tracking-[0.14em] text-foreground hover:bg-card/90 transition-all duration-150 active:scale-[0.985]"
              >
                Extract a website
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/compare"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-sm border border-accent-foreground/50 bg-transparent px-6 font-mono text-xs uppercase tracking-[0.14em] text-accent-foreground hover:bg-accent-foreground/10 transition-all duration-150 active:scale-[0.985]"
              >
                Compare systems
              </Link>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
