import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans, Instrument_Serif } from 'next/font/google';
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
  title: 'Tokenlift — Automated Design System Extraction Engine',
  description:
    'Extract colors, typography, spacing, motion deltas, and component blueprints from any live website into AI-ready Markdown, Tailwind, shadcn, and Figma.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-dvh relative bg-background text-foreground antialiased selection:bg-accent selection:text-accent-foreground overflow-x-clip">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div className="absolute -inset-16 grid-paper opacity-55 ambient-grid-motion" />
          <div className="absolute -top-28 right-[-8%] size-[560px] rounded-full ambient-warm-aura opacity-90" />
          <div className="absolute -bottom-36 left-[-10%] size-[480px] rounded-full ambient-warm-aura opacity-70" />
        </div>
        {children}
      </body>
    </html>
  );
}
