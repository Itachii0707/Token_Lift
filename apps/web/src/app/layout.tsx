import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans, Instrument_Serif } from 'next/font/google';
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

// impeccable-disable-next-line overused-font -- Instrument Serif display voice is pinned by DESIGN.md
const displayFont = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--tl-font-display',
  display: 'swap',
});
const sansFont = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--tl-font-sans',
  display: 'swap',
});
const monoFont = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--tl-font-mono',
  display: 'swap',
});

const THEME_INIT_SCRIPT = `try{const stored=localStorage.getItem('tokenlift-theme');const prefersDark=window.matchMedia('(prefers-color-scheme: dark)').matches;if(stored==='dark'||(!stored&&prefersDark)){document.documentElement.classList.add('dark');}else if(stored==='light'){document.documentElement.classList.remove('dark');}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${displayFont.variable} ${sansFont.variable} ${monoFont.variable}`}
    >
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
