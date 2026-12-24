'use client';

import { MotionConfig } from 'motion/react';
import { useEffect } from 'react';
import { BackToTop } from './back-to-top';
import { CommandPalette } from './command-palette';
import { ThemeProvider } from '@/lib/theme';
import { ToastProvider } from './ui/toast';

/** Pauses looping ambient animations when off-screen or when the tab is hidden. */
function useAmbientMotionPause() {
  useEffect(() => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>('.ambient-grid-motion'));
    if (elements.length === 0) return;
    const setPaused = (el: HTMLElement, paused: boolean) =>
      el.classList.toggle('motion-paused', paused || document.hidden);

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                setPaused(entry.target as HTMLElement, !entry.isIntersecting);
              }
            },
            { threshold: 0 }
          )
        : null;
    elements.forEach((el) => observer?.observe(el));

    const onVisibility = () => elements.forEach((el) => setPaused(el, false));
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  useAmbientMotionPause();
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <ToastProvider>
          {children}
          <CommandPalette />
          <BackToTop />
        </ToastProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
