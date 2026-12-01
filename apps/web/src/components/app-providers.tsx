'use client';

import { MotionConfig } from 'motion/react';
import { BackToTop } from './back-to-top';
import { CommandPalette } from './command-palette';
import { ToastProvider } from './ui/toast';

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        {children}
        <CommandPalette />
        <BackToTop />
      </ToastProvider>
    </MotionConfig>
  );
}
