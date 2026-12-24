'use client';

import * as React from 'react';

interface ThemeContextValue {
  dark: boolean;
  toggleTheme: () => void;
}

const ThemeContext = React.createContext<ThemeContextValue>({
  dark: false,
  toggleTheme: () => {},
});

export function useTheme(): ThemeContextValue {
  return React.useContext(ThemeContext);
}

function readStoredTheme(): string | null {
  try {
    return typeof window.localStorage?.getItem === 'function'
      ? window.localStorage.getItem('tokenlift-theme')
      : null;
  } catch {
    return null;
  }
}

/**
 * Single owner of theme state. The inline script in the root layout applies the
 * initial class before first paint; this provider adopts that state on mount,
 * owns toggling (class + storage + `tokenlift:theme-changed` event for any
 * legacy listeners), and follows system changes only when no explicit choice
 * is stored.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [dark, setDark] = React.useState(false);

  React.useEffect(() => {
    const syncFromClass = () => setDark(document.documentElement.classList.contains('dark'));
    syncFromClass();

    const onThemeChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ dark?: boolean }>).detail;
      if (typeof detail?.dark === 'boolean') setDark(detail.dark);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'tokenlift-theme') syncFromClass();
    };
    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const onSystemChange = () => {
      if (!readStoredTheme()) syncFromClass();
    };

    window.addEventListener('tokenlift:theme-changed', onThemeChanged);
    window.addEventListener('storage', onStorage);
    mediaQuery?.addEventListener('change', onSystemChange);
    return () => {
      window.removeEventListener('tokenlift:theme-changed', onThemeChanged);
      window.removeEventListener('storage', onStorage);
      mediaQuery?.removeEventListener('change', onSystemChange);
    };
  }, []);

  const toggleTheme = React.useCallback(() => {
    const next = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', next);
    setDark(next);
    try {
      window.localStorage?.setItem('tokenlift-theme', next ? 'dark' : 'light');
    } catch {
      // Storage unavailable
    }
    window.dispatchEvent(new CustomEvent('tokenlift:theme-changed', { detail: { dark: next } }));
  }, []);

  const value = React.useMemo(() => ({ dark, toggleTheme }), [dark, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
