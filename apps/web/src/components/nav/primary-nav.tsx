'use client';

import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { isSupabaseConfigured } from '@/lib/demo-auth';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { useTheme } from '@/lib/theme';

export function TokenliftLogoMark() {
  return (
    <motion.svg
      viewBox="0 0 32 32"
      fill="none"
      className="size-7 shrink-0 rounded-sm border border-border/80 bg-foreground text-background shadow-xs transition-transform duration-200 group-hover:scale-105"
      aria-hidden="true"
    >
      <motion.path
        d="M8 11H19.5"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="square"
        initial={{ pathLength: 0.2, opacity: 0.6 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.path
        d="M13.75 11V24"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="square"
        initial={{ pathLength: 0.2, opacity: 0.6 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.5, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.rect
        x="20"
        y="7.5"
        width="5"
        height="5"
        rx="1"
        fill="var(--accent)"
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.35, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
      />
      <rect x="18" y="18" width="6" height="2" rx="0.5" fill="currentColor" fillOpacity="0.65" />
      <rect x="18" y="22" width="4" height="2" rx="0.5" fill="var(--accent)" />
    </motion.svg>
  );
}

export function Logo() {
  const pathname = usePathname();
  return (
    <Link
      href="/"
      onClick={(e) => {
        // Already home: a soft navigation to "/" is a no-op, so reload instead
        // (users expect the logo/home button to refresh the landing page).
        if (pathname === '/') {
          e.preventDefault();
          window.location.reload();
        }
      }}
      aria-label="Tokenlift home — reload landing page when already home"
      className="inline-flex items-center gap-2.5 group shrink-0"
    >
      <TokenliftLogoMark />
      <span className="font-display text-2xl tracking-tight text-foreground font-hover-glide transition-opacity duration-150 group-hover:opacity-90">
        Tokenlift
      </span>
    </Link>
  );
}

const NAV_LINKS = [
  { href: '/#examples', label: 'Overview' },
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
  const { dark, toggleTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);

  // The landing page renders this header with isAuthenticated=false (static page),
  // so detect the real Supabase session client-side. Without this, reloading via
  // the logo on the home page made logged-in users look logged out.
  const [detectedUserLabel, setDetectedUserLabel] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (openAccess) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    let cancelled = false;
    const labelFromUser = (user: { user_metadata?: Record<string, unknown>; email?: string } | null) => {
      if (!user) return null;
      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      const fromMeta =
        (typeof meta.full_name === 'string' && meta.full_name) ||
        (typeof meta.user_name === 'string' && meta.user_name) ||
        (typeof meta.name === 'string' && meta.name) ||
        null;
      return fromMeta || (user.email ? user.email.split('@')[0] : 'Account');
    };
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!cancelled) setDetectedUserLabel(labelFromUser(data.user));
      })
      .catch(() => {
        if (!cancelled) setDetectedUserLabel((prev) => prev ?? null);
      });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) setDetectedUserLabel(labelFromUser(session?.user ?? null));
    });
    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, [openAccess]);

  const effectiveUserLabel = detectedUserLabel !== undefined ? detectedUserLabel : (userLabel ?? null);
  const effectiveAuthenticated =
    detectedUserLabel !== undefined ? detectedUserLabel !== null : isAuthenticated;

  // Escape closes the mobile menu and returns focus to its toggle.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        mobileToggleRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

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
          ? 'border-border bg-background shadow-md dark:shadow-none'
          : 'border-border/60 bg-background'
      }`}
    >
      <div className="mx-auto flex h-14 sm:h-15 max-w-6xl items-center justify-between gap-2 px-4 sm:px-5">
        <Logo />
        <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
          {NAV_LINKS.map((item) => {
            const active =
              pathname === item.href ||
              (item.href === '/dashboard' && pathname?.startsWith('/extractions'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative hidden sm:inline-flex h-9 items-center justify-center px-3 rounded-sm font-mono text-[11px] sm:text-xs uppercase transition-colors duration-200 ${
                  active
                    ? 'text-foreground font-medium bg-accent/10'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="header-active-nav"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-x-1 bottom-0 h-[2px] bg-accent rounded-full"
                  />
                )}
              </Link>
            );
          })}

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleTheme}
            aria-pressed={dark}
            aria-label="Toggle color theme"
            className="ml-1"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={dark ? 'sun' : 'moon'}
                initial={{ opacity: 0, rotate: -35, scale: 0.85 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 35, scale: 0.85 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="inline-flex"
              >
                {dark ? (
                  <Sun className="size-4" aria-hidden="true" />
                ) : (
                  <Moon className="size-4" aria-hidden="true" />
                )}
              </motion.span>
            </AnimatePresence>
          </Button>

          {!openAccess && !effectiveAuthenticated && (
            <Link
              href="/login"
              className="ml-1 inline-flex h-8 items-center justify-center rounded-sm border border-border bg-card px-3 font-mono text-xs font-medium text-foreground shadow-sm hover:bg-muted/70 transition-colors"
            >
              Sign in
            </Link>
          )}

          {!openAccess && effectiveAuthenticated && (
            <div className="flex items-center gap-2 ml-1">
              {effectiveUserLabel && (
                <span className="hidden sm:inline font-mono text-xs text-muted-foreground truncate max-w-28">
                  {effectiveUserLabel}
                </span>
              )}
              <Button variant="outline" size="sm" onClick={handleSignOut} aria-label="Sign out">
                <LogOut className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </div>
          )}

          <Button
            ref={mobileToggleRef}
            variant="ghost"
            size="sm"
            className="sm:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls="primary-mobile-menu"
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
            id="primary-mobile-menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="border-t border-border bg-card sm:hidden"
          >
            <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-3 font-mono text-xs">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between rounded-sm px-2.5 py-2.5 text-foreground hover:bg-muted transition-colors"
                >
                  <span>{item.label}</span>
                  <span className="text-[11px] text-muted-foreground">{item.href}</span>
                </Link>
              ))}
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
