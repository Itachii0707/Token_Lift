'use client';

import { LogOut, Moon, Sun } from 'lucide-react';
import { motion, useReducedMotion, useScroll, useSpring } from 'motion/react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { Button } from './ui/button';

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-baseline gap-2 group shrink-0">
      <span className="font-display text-2xl tracking-tight text-foreground font-hover-glide transition-opacity duration-150 group-hover:opacity-90">
        Tokenlift
      </span>
      <span className="hidden sm:inline-block font-mono text-[10px] uppercase tracking-[0.18em] text-accent border border-border px-1.5 py-0.5 rounded-sm transition-all duration-200 group-hover:border-accent/60 group-hover:-translate-y-0.5">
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
  userLabel,
}: {
  isAuthenticated?: boolean;
  userLabel?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const prefersReducedMotion = useReducedMotion();
  const [dark, setDark] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem('tokenlift-theme') : null;
    if (stored === 'dark') {
      document.documentElement.classList.add('dark');
      setDark(true);
    }

    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('tokenlift-theme', next ? 'dark' : 'light');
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
      className={`sticky top-0 z-40 border-b transition-[background-color,border-color,backdrop-filter,box-shadow] duration-250 ease-out ${
        scrolled
          ? 'border-border bg-background/88 backdrop-blur-lg shadow-[0_6px_24px_-8px_rgba(23,22,20,0.12)] dark:shadow-[0_6px_24px_-8px_rgba(0,0,0,0.45)]'
          : 'border-border/75 bg-background/95'
      }`}
    >
      <div className="mx-auto flex h-14 sm:h-15 max-w-6xl items-center justify-between gap-2 px-4 sm:px-5">
        <Logo />
        <nav aria-label="Primary" className="flex items-center gap-2.5 sm:gap-5">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href || (item.href === '/dashboard' && pathname?.startsWith('/extractions'));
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
                    transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
                  />
                )}
              </Link>
            );
          })}

          <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label="Toggle color theme">
            {dark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
          </Button>
          {isAuthenticated ? (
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
        </nav>
      </div>
      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          style={{ scaleX: smoothProgress, transformOrigin: 'left center' }}
          className="h-[2px] w-full bg-accent/85"
        />
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-lg text-foreground">Tokenlift</span>
          <span className="text-muted-foreground/40">·</span>
          <span className="font-mono text-xs text-muted-foreground">
            Design &amp; Motion Spec Engine
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-5 font-mono text-xs text-muted-foreground">
          <Link href="/dashboard" className="font-hover-glide hover:text-foreground">
            Dashboard
          </Link>
          <Link href="/compare" className="font-hover-glide hover:text-foreground">
            Compare
          </Link>
          <Link href="/#examples" className="font-hover-glide hover:text-foreground">
            Specs
          </Link>
        </div>
      </div>
    </footer>
  );
}
