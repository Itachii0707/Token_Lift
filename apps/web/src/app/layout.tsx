import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans, Instrument_Serif } from 'next/font/google';
import { AppProviders } from '@/components/app-providers';
import './globals.css';

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  variable: '--font-display',
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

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

const THEME_INIT_SCRIPT = `try{if(localStorage.getItem('tokenlift-theme')==='dark'){document.documentElement.classList.add('dark');}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-dvh relative bg-background text-foreground antialiased selection:bg-accent selection:text-accent-foreground overflow-x-clip">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-accent focus:px-3.5 focus:py-2 focus:font-mono focus:text-xs focus:font-medium focus:text-accent-foreground focus:shadow-md"
        >
          Skip to content
        </a>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
