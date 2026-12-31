
import Link from 'next/link';
import { ScrollReveal } from '@/components/ui/scroll-reveal';

const FOOTER_LINKS = [
  {
    title: 'Product',
    items: [
      { label: 'Overview', href: '/#examples' },
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Compare', href: '/compare' },
      { label: 'Open Source', href: '/#pricing' },
    ],
  },
  {
    title: 'Resources',
    items: [
      { label: 'Capabilities', href: '/#features' },
      { label: 'Reference Specs', href: '/#examples' },
      { label: 'Extract Design Tokens', href: '/website-to-design-tokens' },
      { label: 'Tailwind v4 Theme', href: '/website-to-tailwind-theme' },
      { label: 'WCAG Contrast Audit', href: '/website-wcag-contrast-audit' },
      { label: 'Design Drift in CI', href: '/design-drift-detection' },
      { label: 'Guides', href: '/guides' },
      { label: 'Example Specs', href: '/examples' },
      { label: 'Linear Example', href: '/s/preset-linear' },
      { label: 'Stripe Example', href: '/s/preset-stripe' },
      { label: 'Apple Example', href: '/s/preset-apple' },
    ],
  },
  {
    title: 'Legal',
    items: [
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Terms & SSRF Guard', href: '/terms' },
      { label: 'System Health', href: '/api/health' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-6xl px-4 sm:px-5 py-12 space-y-8">
        <ScrollReveal>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3 lg:col-span-2">
              <div className="flex items-center gap-2">
                <span className="font-display text-xl text-foreground">Tokenlift</span>
                <span className="font-mono text-xs uppercase text-accent border border-border px-1.5 py-0.5 rounded-sm">
                  v1.0
                </span>
              </div>
              <p className="max-w-[54ch] text-xs text-muted-foreground leading-relaxed text-pretty">
                Automated Design System &amp; Motion Extraction Engine. Inspects live DOM styles,
                OKLCH palettes, variable fonts, bar scroll choreography, and WCAG 2.2 contrast into{' '}
                <code className="font-mono text-foreground">design.md</code> and Tailwind v4.
              </p>
            </div>

            {FOOTER_LINKS.map((group) => (
              <div key={group.title} className="space-y-2">
                <p className="font-mono text-xs uppercase text-foreground">
                  {group.title}
                </p>
                <ul className="space-y-2 font-mono text-xs text-muted-foreground">
                  {group.items.map((item) => (
                    <li key={item.label}>
                      <Link
                        href={item.href}
                        className="font-hover-glide hover:text-foreground"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </ScrollReveal>

        <ScrollReveal delay={0.1}>
          <div className="flex flex-col gap-3 border-t border-border pt-8 sm:flex-row sm:items-center sm:justify-between font-mono text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span className="inline-block size-1.5 rounded-full bg-success" aria-hidden="true" />
              <span>SSRF DNS Guard · Zero-telemetry local SQLite + Playwright engine</span>
            </div>
            <div className="flex items-center gap-4">
              <span>OKLCH · W3C DTCG · WCAG 2.2 · MIT</span>
              <span className="hidden sm:inline text-foreground/70">Press ⌘K to jump</span>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </footer>
  );
}
