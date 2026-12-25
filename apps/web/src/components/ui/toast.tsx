'use client';

import { CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import * as React from 'react';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone?: 'success' | 'error' | 'info';
}

interface ToastContextValue {
  toast: (item: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = React.createContext<ToastContextValue>({
  toast: () => {},
});

export function useToast() {
  return React.useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const timersRef = React.useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = React.useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const scheduleDismiss = React.useCallback(
    (id: string, tone: ToastItem['tone'] = 'success') => {
      const existing = timersRef.current.get(id);
      if (existing) clearTimeout(existing);
      // Errors stay longer than confirmations; hover/focus pauses via pauseDismiss.
      const timer = setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 2800);
      timersRef.current.set(id, timer);
    },
    [dismiss]
  );

  const pauseDismiss = React.useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const toast = React.useCallback(
    ({ title, description, tone = 'success' }: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      scheduleDismiss(id, tone);
    },
    [scheduleDismiss]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        data-print-hide
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]"
      >
        <AnimatePresence initial={false}>
          {items.map((item) => {
            const Icon =
              item.tone === 'error'
                ? AlertTriangle
                : item.tone === 'info'
                  ? Info
                  : CheckCircle2;
            const iconColor =
              item.tone === 'error'
                ? 'text-destructive'
                : item.tone === 'info'
                  ? 'text-accent'
                  : 'text-success';

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                role={item.tone === 'error' ? 'alert' : 'status'}
                onMouseEnter={() => pauseDismiss(item.id)}
                onMouseLeave={() => scheduleDismiss(item.id, item.tone)}
                onFocus={() => pauseDismiss(item.id)}
                onBlur={() => scheduleDismiss(item.id, item.tone)}
                className="pointer-events-auto flex items-start gap-3 rounded-sm border border-border bg-card p-3.5 text-card-foreground shadow-md dark:shadow-none"
              >
                <Icon className={`mt-0.5 size-4 shrink-0 ${iconColor}`} aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-mono text-xs font-medium text-foreground">{item.title}</p>
                  {item.description && (
                    <p className="text-xs text-muted-foreground text-pretty">{item.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Dismiss notification"
                  className="pointer-events-auto flex size-8 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
