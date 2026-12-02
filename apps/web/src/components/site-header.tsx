'use client';

import { Command, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { Button } from './ui/button';

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-baseline gap-2 group shrink-0">
      <span className="font-display text-2xl tracking-tight text-foreground font-hover-glide transition-opacity duration-150 group-hover:opacity-90">
        Tokenlift
      </span>
      <span className="hidden sm:inline-block font-mono text-[11px] uppercase tracking-[0.16em] text-accent border border-border px-1.5 py-0.5 rounded-sm transition-all duration-200 group-hover:border-accent/60 group-hover:-translate-y-0.5">
        Spec
      </span>
    </Link>
  );
}

const NAV_LINKS = [
  { href: '/welcome', label: 'Overview', className: 'hidden md:inline-flex' },
  { href: '/dashboard', label: 'Dashboard', className: 'inline-flex' },
  { href: '/compare', label: 'Compare', className: 'hidden sm:inline-flex' },
];

export function SiteHeader({
  isAuthenticated = false,
  openAccess = !isSupabaseConfigured(),
  userLabel,
}: {
  isAuthenticated?: boolean;
  openAccess?: boolean;
  userLabel?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [dark, setDark] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    const syncTheme = () => {
      const stored = typeof window !== 'undefined' ? localStorage.getItem('tokenlift-theme') : null;
      const hasClass = document.documentElement.classList.contains('dark');
      const nextDark = stored === 'dark' || hasClass;
      if (stored === 'dark') {
        document.documentElement.classList.add('dark');
      }
      setDark(nextDark);
    };
    syncTheme();

    const onThemeChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ dark?: boolean }>).detail;
      if (typeof detail?.dark === 'boolean') setDark(detail.dark);
    };

    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('tokenlift:theme-changed', onThemeChanged);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('tokenlift:theme-changed', onThemeChanged);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('tokenlift-theme', next ? 'dark' : 'light');
    window.dispatchEvent(new CustomEvent('tokenlift:theme-changed', { detail: { dark: next } }));
  };

  const openCommandPalette = () => {
    window.dispatchEvent(new CustomEvent('tokenlift:open-command-palette'));
  };

  const handleSignOut = async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
    } catch {
      // Ignore when client env vars are absent
    }
    try {
      await fetch('/api/auth/signout', { method: 'POST' });
    } catch {
      // Ignore
    }
    if (typeof window !== 'undefined') {
      window.location.assign('/');
      return;
    }
    router.push('/');
    router.refresh();
  };

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[background-color,border-color,backdrop-filter,box-shadow] duration-200 ease-out ${
        scrolled
          ? 'border-border bg-background/90 backdrop-blur-lg shadow-[0_6px_24px_-8px_rgba(23,22,20,0.1)] dark:shadow-[0_6px_24px_-8px_rgba(0,0,0,0.45)]'
          : 'border-border/75 bg-background/95'
      }`}
    >
      <div className="mx-auto flex h-14 sm:h-15 max-w-6xl items-center justify-between gap-2 px-4 sm:px-5">
        <Logo />
        <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-4">
          {NAV_LINKS.map((item) => {
            const active =
              pathname === item.href ||
              (item.href === '/dashboard' && pathname?.startsWith('/extractions'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`${item.className} nav-link-glide relative h-14 sm:h-15 items-center font-mono text-[11px] sm:text-xs uppercase tracking-[0.12em] sm:tracking-[0.14em] transition-colors duration-150 ${
                  active ? 'text-foreground font-medium' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="header-active-nav"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
                  />
                )}
              </Link>
            );
          })}

          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Open command palette"
            className="hidden lg:inline-flex h-8 items-center gap-2 rounded-sm border border-border bg-card px-2.5 font-mono text-[11px] text-muted-foreground hover:border-foreground/30 hover:text-foreground transition-colors cursor-pointer"
          >
            <Command className="size-3" aria-hidden="true" />
            <span>Jump</span>
            <kbd className="rounded-sm bg-muted px-1 py-0.5 text-[11px] text-foreground">⌘K</kbd>
          </button>

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleTheme}
            aria-pressed={dark}
            aria-label="Toggle color theme"
          >
            {dark ? (
              <Sun className="size-4" aria-hidden="true" />
            ) : (
              <Moon className="size-4" aria-hidden="true" />
            )}
          </Button>

          {openAccess ? (
            <Link
              href="/dashboard"
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-sm border border-border bg-card px-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-foreground hover:border-accent/60 hover:text-accent transition-all duration-150 active:scale-[0.985]"
              title="Open-source mode — no sign-in required"
            >
              <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
              OSS Mode
            </Link>
          ) : isAuthenticated ? (
            <div className="flex items-center gap-2">
              {userLabel && (
                <span className="hidden sm:inline font-mono text-xs text-muted-foreground truncate max-w-28">
                  {userLabel}
                </span>
              )}
              <Button variant="outline" size="sm" onClick={handleSignOut} aria-label="Sign out">
                <LogOut className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </div>
          ) : (
            <Link
              href="/auth"
              className="inline-flex h-8 items-center rounded-sm bg-accent px-3 font-mono text-xs uppercase tracking-[0.14em] text-accent-foreground hover:opacity-90 transition-all duration-150 active:scale-[0.985]"
            >
              Sign in
            </Link>
          )}

          <Button
            variant="ghost"
            size="sm"
            className="md:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
          </Button>
        </nav>
      </div>

      <AnimatePresence initial={false}>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-t border-border bg-card md:hidden"
          >
            <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-3 font-mono text-xs">
              <Link
                href="/welcome"
                className="flex items-center justify-between rounded-sm px-2.5 py-2.5 text-foreground hover:bg-muted transition-colors"
              >
                <span>Overview</span>
                <span className="text-[11px] text-muted-foreground">/welcome</span>
              </Link>
              <Link
                href="/dashboard"
                className="flex items-center justify-between rounded-sm px-2.5 py-2.5 text-foreground hover:bg-muted transition-colors"
              >
                <span>Dashboard</span>
                <span className="text-[11px] text-muted-foreground">/dashboard</span>
              </Link>
              <Link
                href="/compare"
                className="flex items-center justify-between rounded-sm px-2.5 py-2.5 text-foreground hover:bg-muted transition-colors"
              >
                <span>Compare</span>
                <span className="text-[11px] text-muted-foreground">/compare</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  openCommandPalette();
                }}
                className="flex items-center justify-between rounded-sm px-2.5 py-2.5 text-left text-accent hover:bg-muted transition-colors cursor-pointer"
              >
                <span>Quick Jump &amp; Commands</span>
                <span className="text-[11px] text-muted-foreground">⌘K</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        aria-hidden="true"
        style={{ scaleX: smoothProgress, transformOrigin: 'left center' }}
        className="h-[2px] w-full bg-accent/85 motion-reduce:hidden"
      />
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-6xl px-4 sm:px-5 py-10 space-y-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2.5 lg:col-span-2">
            <div className="flex items-center gap-2.5">
              <span className="font-display text-2xl text-foreground">Tokenlift</span>
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-accent border border-border px-1.5 py-0.5 rounded-sm">
                v1.0
              </span>
            </div>
            <p className="max-w-md text-xs text-muted-foreground leading-relaxed text-pretty">
              Automated Design System &amp; Motion Extraction Engine. Inspects live DOM styles, OKLCH
              palettes, variable fonts, bar scroll choreography, and WCAG 2.2 contrast into{' '}
              <code className="font-mono text-foreground">design.md</code>, Tailwind v4, and Figma.
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-foreground">
              Workspace
            </p>
            <ul className="space-y-2 font-mono text-xs text-muted-foreground">
              <li>
                <Link href="/dashboard" className="font-hover-glide hover:text-foreground">
                  Dashboard
                </Link>
              </li>
              <li>
                <Link href="/compare" className="font-hover-glide hover:text-foreground">
                  Compare Systems
                </Link>
              </li>
              <li>
                <Link href="/#examples" className="font-hover-glide hover:text-foreground">
                  Reference Specs
                </Link>
              </li>
              <li>
                <Link href="/welcome" className="font-hover-glide hover:text-foreground">
                  Overview
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-foreground">
              Standards &amp; Legal
            </p>
            <ul className="space-y-2 font-mono text-xs text-muted-foreground">
              <li>
                <Link href="/s/ext_demo_linear" className="font-hover-glide hover:text-foreground">
                  Linear Reference
                </Link>
              </li>
              <li>
                <Link href="/s/ext_demo_stripe" className="font-hover-glide hover:text-foreground">
                  Stripe Reference
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="font-hover-glide hover:text-foreground">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="font-hover-glide hover:text-foreground">
                  Terms &amp; SSRF Guard
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between font-mono text-[11px] text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="inline-block size-2 rounded-full bg-success" aria-hidden="true" />
            <span>SSRF DNS Guard · Zero-telemetry local SQLite + Playwright engine</span>
          </div>
          <div className="flex items-center gap-4">
            <span>OKLCH · W3C DTCG · WCAG 2.2 · Figma Starter</span>
            <span className="hidden sm:inline text-foreground/70">Press ⌘K to jump</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
