import type { Metadata } from 'next';
import { AppProviders } from '@/components/app-providers';
import { PageTransition } from '@/components/ui/page-transition';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://tokenlift-production.up.railway.app'),
  title: {
    default: 'Tokenlift — Automated Design System Extraction Engine',
    template: '%s · Tokenlift',
  },
  description:
    'Extract OKLCH color palettes, typography scales, scroll bar transitions, WCAG contrast audits, and component blueprints from any live website into design.md, Tailwind v4, shadcn, and Figma.',
  openGraph: {
    title: 'Tokenlift — Automated Design System Extraction Engine',
    description:
      'Reverse-engineer any live website into AI-ready design.md, Tailwind v4 @theme, W3C DTCG tokens, and Figma variables.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tokenlift — Design & Motion Spec Engine',
    description:
      'Inspect live DOM styles, OKLCH palettes, typography scales, and motion curves into design.md & Figma.',
  },
};

const THEME_INIT_SCRIPT = `try{const stored=localStorage.getItem('tokenlift-theme');const prefersDark=window.matchMedia('(prefers-color-scheme: dark)').matches;if(stored==='dark'||(!stored&&prefersDark)){document.documentElement.classList.add('dark');}else if(stored==='light'){document.documentElement.classList.remove('dark');}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap"
        />
      </head>
      <body className="min-h-dvh relative bg-background text-foreground antialiased selection:bg-accent selection:text-accent-foreground overflow-x-clip">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-accent focus:px-3.5 focus:py-2 focus:font-mono focus:text-xs focus:font-medium focus:text-accent-foreground focus:shadow-md"
        >
          Skip to content
        </a>
        <div className="ambient-glow" aria-hidden="true" />
        <div className="floating-particle" style={{ top: '18%', left: '12%', animationDelay: '0s' }} aria-hidden="true" />
        <div className="floating-particle" style={{ top: '42%', left: '78%', animationDelay: '3.5s' }} aria-hidden="true" />
        <div className="floating-particle" style={{ top: '68%', left: '35%', animationDelay: '7s' }} aria-hidden="true" />
        <div className="floating-particle" style={{ top: '12%', left: '88%', animationDelay: '10.5s' }} aria-hidden="true" />
        <div className="floating-particle" style={{ top: '82%', left: '62%', animationDelay: '14s' }} aria-hidden="true" />
        <AppProviders>
          <PageTransition>{children}</PageTransition>
        </AppProviders>
      </body>
    </html>
  );
}
