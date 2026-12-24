'use client';

import {
  ArrowRight,
  Command,
  FileCode2,
  GitCompare,
  Home,
  LayoutDashboard,
  Moon,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface CommandAction {
  id: string;
  label: string;
  hint: string;
  group: 'Navigate' | 'Showcase Specs' | 'Actions';
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isDark, setIsDark] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'));
    const onThemeChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ dark?: boolean }>).detail;
      if (typeof detail?.dark === 'boolean') setIsDark(detail.dark);
    };
    window.addEventListener('tokenlift:theme-changed', onThemeChanged);
    return () => window.removeEventListener('tokenlift:theme-changed', onThemeChanged);
  }, [open]);

  const closePalette = useCallback(() => {
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
    if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => {
          if (!prev) {
            previousFocusRef.current = document.activeElement as HTMLElement | null;
          } else if (previousFocusRef.current) {
            previousFocusRef.current.focus();
            previousFocusRef.current = null;
          }
          return !prev;
        });
      }
    };
    const onCustomOpen = () => {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('tokenlift:open-command-palette', onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('tokenlift:open-command-palette', onCustomOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => inputRef.current?.focus());
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePalette();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [open, closePalette]);

  const actions = useMemo<CommandAction[]>(() => {
    const go = (path: string) => {
      closePalette();
      router.push(path);
    };
    const toggleTheme = () => {
      const next = !document.documentElement.classList.contains('dark');
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem('tokenlift-theme', next ? 'dark' : 'light');
      window.dispatchEvent(new CustomEvent('tokenlift:theme-changed', { detail: { dark: next } }));
      setIsDark(next);
      closePalette();
    };

    return [
      {
        id: 'nav-home',
        label: 'Home & Reference Workbench',
        hint: '/',
        group: 'Navigate',
        keywords: 'landing home hero extractor',
        icon: Home,
        run: () => go('/'),
      },
      {
        id: 'nav-dashboard',
        label: 'Extraction Workspace',
        hint: '/dashboard',
        group: 'Navigate',
        keywords: 'dashboard extractions run new',
        icon: LayoutDashboard,
        run: () => go('/dashboard'),
      },
      {
        id: 'nav-compare',
        label: 'Compare Design Systems',
        hint: '/compare',
        group: 'Navigate',
        keywords: 'diff side by side compare',
        icon: GitCompare,
        run: () => go('/compare'),
      },
      {
        id: 'nav-welcome',
        label: 'Workspace Overview',
        hint: '/welcome',
        group: 'Navigate',
        keywords: 'welcome overview tokens',
        icon: Sparkles,
        run: () => go('/welcome'),
      },
      {
        id: 'spec-linear',
        label: 'Inspect Linear Showcase Spec',
        hint: 'Dark Workspace',
        group: 'Showcase Specs',
        keywords: 'linear preset spec tokens dark',
        icon: FileCode2,
        run: () => go('/s/ext_demo_linear'),
      },
      {
        id: 'spec-stripe',
        label: 'Inspect Stripe Showcase Spec',
        hint: 'Daylight Fintech',
        group: 'Showcase Specs',
        keywords: 'stripe preset spec tokens light',
        icon: FileCode2,
        run: () => go('/s/ext_demo_stripe'),
      },
      {
        id: 'spec-apple',
        label: 'Inspect Apple Showcase Spec',
        hint: 'Minimal Hardware',
        group: 'Showcase Specs',
        keywords: 'apple preset spec tokens minimal',
        icon: FileCode2,
        run: () => go('/s/ext_demo_apple'),
      },
      {
        id: 'act-theme',
        label: isDark ? 'Switch to Light Paper Theme' : 'Switch to Dark Studio Theme',
        hint: 'Theme',
        group: 'Actions',
        keywords: 'dark light theme mode appearance',
        icon: isDark ? Sun : Moon,
        run: toggleTheme,
      },
    ];
  }, [closePalette, isDark, router]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q) ||
        a.hint.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
      return;
    }
    if (e.key === 'Tab' && dialogRef.current) {
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      return;
    }
    if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].run();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-foreground/30 px-4 pt-[14vh]"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePalette();
          }}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            onKeyDown={handleKeyDown}
            initial={{ opacity: 0, y: -8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-lg overflow-hidden rounded-sm border border-border bg-card shadow-lg dark:shadow-none"
          >
            <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5">
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                role="combobox"
                aria-expanded={open}
                aria-controls="command-palette-listbox"
                aria-autocomplete="list"
                aria-activedescendant={
                  filtered[activeIndex] ? `cmd-opt-${filtered[activeIndex].id}` : undefined
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to workspace, showcase spec, or action..."
                aria-label="Search commands"
                className="flex-1 bg-transparent font-mono text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <kbd className="rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                ESC
              </kbd>
            </div>

            <div
              id="command-palette-listbox"
              className="max-h-80 overflow-y-auto p-1.5"
              role="listbox"
              aria-label="Command results"
            >
              {filtered.length === 0 ? (
                <div className="px-4 py-8 text-center font-mono text-xs text-muted-foreground">
                  No matching routes or actions for &ldquo;{query}&rdquo;.
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === activeIndex;
                  return (
                    <div
                      key={item.id}
                      id={`cmd-opt-${item.id}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el as unknown as HTMLButtonElement | null;
                      }}
                      role="option"
                      aria-selected={active}
                      tabIndex={-1}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => item.run()}
                      className={`flex w-full items-center justify-between gap-3 rounded-sm px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`size-4 shrink-0 ${active ? 'text-accent' : 'text-muted-foreground'}`}
                        />
                        <span className="truncate font-sans text-sm font-medium text-foreground">
                          {item.label}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-muted-foreground">
                        <span>{item.hint}</span>
                        {active && <ArrowRight className="size-3 text-accent" aria-hidden="true" />}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border bg-muted/40 px-3.5 py-2 font-mono text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Command className="size-3" aria-hidden="true" />
                Navigate with ↑ ↓ · Enter to open
              </span>
              <span>Cmd/Ctrl + K</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
