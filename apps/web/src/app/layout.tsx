import type { Metadata } from 'next';
import { AppProviders } from '@/components/app-providers';
import { PageTransition } from '@/components/ui/page-transition';
import { SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN, SITE_TITLE } from '@/lib/site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: {
    default: SITE_TITLE,
    template: '%s · Tokenlift',
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_ORIGIN }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: 'technology',
  keywords: [
    'design token extractor',
    'extract design tokens from website',
    'website to design.md',
    'design system extractor',
    'CSS style extractor',
    'website color palette extractor',
    'WCAG contrast checker',
    'Tailwind v4 theme generator',
    'shadcn/ui token extractor',
    'W3C DTCG tokens',
    'reverse engineer website UI',
  ],
  alternates: { canonical: '/' },
  // Google Search Console ownership (HTML-tag method). The token is public by
  // design — it renders into the page <head> — so the fallback keeps
  // verification working on any deploy; GOOGLE_SITE_VERIFICATION overrides it.
  verification: {
    google:
      process.env.GOOGLE_SITE_VERIFICATION || 'kFx_RNhQQbp5ngWIclz4FLCKn84kkIXCe8M-EvEndr0',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: '/',
    siteName: SITE_NAME,
    locale: 'en_US',
    type: 'website',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'Tokenlift — reverse-engineer any live website into design.md',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ['/opengraph-image'],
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
