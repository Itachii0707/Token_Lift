'use client';

import { Command, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { Button } from '@/components/ui/button';

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 group shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.svg"
        alt=""
        width={24}
        height={24}
        aria-hidden="true"
        className="size-6 rounded-sm border border-border/60 transition-transform duration-200 group-hover:scale-105"
      />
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
  { href: '/welcome', label: 'Overview' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/compare', label: 'Compare' },
];

export function PrimaryNav({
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
  const [mounted, setMounted] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    setMounted(true);
    const syncTheme = () => {
      const stored =
        typeof window !== 'undefined' ? localStorage.getItem('tokenlift-theme') : null;
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const nextDark = stored === 'dark' || (!stored && prefersDark);
      if (nextDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      setDark(nextDark);
    };
    syncTheme();

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => {
      const stored = localStorage.getItem('tokenlift-theme');
      if (!stored) {
        syncTheme();
      }
    };
    mediaQuery.addEventListener('change', onSystemThemeChange);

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
      mediaQuery.removeEventListener('change', onSystemThemeChange);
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
    if (next) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('tokenlift-theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('tokenlift-theme', 'light');
    }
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
      className={`sticky top-0 z-40 border-b transition-[background-color,border-color,backdrop-filter,box-shadow] duration-300 ease-out ${
        scrolled
          ? 'border-border bg-background/92 backdrop-blur-xl shadow-[0_8px_32px_-10px_rgba(23,22,20,0.12)] dark:shadow-[0_8px_32px_-10px_rgba(0,0,0,0.5)]'
          : 'border-border/60 bg-background/96 backdrop-blur-md'
      }`}
    >
      <div className="mx-auto flex h-14 sm:h-15 max-w-6xl items-center justify-between gap-2 px-4 sm:px-5">
        <Logo />
        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-3">
          {NAV_LINKS.map((item) => {
            const active =
              pathname === item.href ||
              (item.href === '/dashboard' && pathname?.startsWith('/extractions'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative hidden sm:inline-flex h-14 sm:h-15 items-center justify-center px-3 font-mono text-[11px] sm:text-xs uppercase tracking-[0.12em] sm:tracking-[0.14em] transition-all duration-200 ${
                  active
                    ? 'text-foreground font-medium bg-accent/10 rounded-sm border border-accent/20'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="header-active-nav"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-accent rounded-t-sm"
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
              href="/dashboard"
              className="inline-flex h-8 items-center rounded-sm bg-accent px-3 font-mono text-xs uppercase tracking-[0.14em] text-accent-foreground hover:opacity-90 transition-all duration-150 active:scale-[0.985]"
            >
              Workspace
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
                <span>Quick Jump & Commands</span>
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
