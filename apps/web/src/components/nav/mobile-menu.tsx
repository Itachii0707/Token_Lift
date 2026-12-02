'use client';

import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';

interface MobileMenuProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileMenu({ isOpen, onClose }: MobileMenuProps) {
  const links = [
    { href: '/welcome', label: 'Overview' },
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/compare', label: 'Compare' },
  ];

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 overflow-hidden border-t border-border bg-card md:hidden"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-6 font-mono text-xs">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className="flex items-center justify-between rounded-sm px-2.5 py-3 text-foreground hover:bg-muted transition-colors"
              >
                <span>{item.label}</span>
                <span className="text-[11px] text-muted-foreground">{item.href}</span>
              </Link>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
