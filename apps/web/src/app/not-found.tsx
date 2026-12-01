import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/site-header';

export default function NotFound() {
  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <SiteHeader />
      <main id="main-content" className="flex-1 flex items-center justify-center px-5 py-20">
        <div className="max-w-md space-y-5 border border-border bg-card p-8 rounded-sm">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">Error 404</p>
          <h1 className="font-display text-5xl text-foreground text-balance">Spec sheet not found</h1>
          <p className="text-sm text-muted-foreground text-pretty">
            This extraction does not exist, or the owner has not enabled public sharing.
          </p>
          <Link
            href="/"
            className="inline-flex h-10 items-center rounded-sm bg-accent px-4 font-mono text-xs uppercase tracking-[0.14em] text-accent-foreground hover:opacity-90 transition-opacity"
          >
            Return home
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
