import type { Metadata } from 'next';
import { AppProviders } from '@/components/app-providers';
import { PageTransition } from '@/components/ui/page-transition';
import './globals.css';

const SITE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Tokenlift — Automated Design System Extraction Engine',
    template: '%s · Tokenlift',
  },
  description:
    'Extract OKLCH color palettes, typography scales, scroll bar transitions, WCAG contrast audits, and component blueprints from any live website into design.md, Tailwind v4, and shadcn/ui.',
  openGraph: {
    title: 'Tokenlift — Automated Design System Extraction Engine',
    description:
      'Reverse-engineer any live website into AI-ready design.md, Tailwind v4 @theme, and W3C DTCG tokens.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tokenlift — Design & Motion Spec Engine',
    description:
      'Inspect live DOM styles, OKLCH palettes, typography scales, and motion curves into design.md.',
  },
};

// Fonts load via stylesheet links at runtime (not next/font/google at build
// time) so Docker/CI builds never depend on fetching Google Fonts — the same
// flake fixed historically in 6960d83. Families/weights mirror the DESIGN.md pins.
const FONT_STYLESHEET_URL =
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap';

const THEME_INIT_SCRIPT = `try{const stored=localStorage.getItem('tokenlift-theme');const prefersDark=window.matchMedia('(prefers-color-scheme: dark)').matches;if(stored==='dark'||(!stored&&prefersDark)){document.documentElement.classList.add('dark');}else if(stored==='light'){document.documentElement.classList.remove('dark');}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href={FONT_STYLESHEET_URL} rel="stylesheet" />
      </head>
      <body className="min-h-dvh relative bg-background text-foreground antialiased selection:bg-accent selection:text-accent-foreground overflow-x-clip">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-accent focus:px-3.5 focus:py-2 focus:font-mono focus:text-xs focus:font-medium focus:text-accent-foreground focus:shadow-md"
        >
          Skip to content
        </a>
        <AppProviders>
          <PageTransition>{children}</PageTransition>
        </AppProviders>
      </body>
    </html>
  );
}
