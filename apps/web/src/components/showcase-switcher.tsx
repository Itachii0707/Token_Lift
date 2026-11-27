'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { ResultView } from './result-view';

export function ShowcaseSwitcher() {
  const [selectedId, setSelectedId] = useState(SHOWCASE_PRESETS[0].id);
  const prefersReducedMotion = useReducedMotion();
  const current = SHOWCASE_PRESETS.find((p) => p.id === selectedId) ?? SHOWCASE_PRESETS[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap gap-1 rounded-sm border border-border bg-muted/50 p-1"
          role="group"
          aria-label="Example design systems"
        >
          {SHOWCASE_PRESETS.map((preset) => {
            const active = preset.id === current.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedId(preset.id)}
                className={`relative h-8 px-3 rounded-sm font-mono text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  active ? 'text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="showcase-pill"
                    transition={
                      prefersReducedMotion ? { duration: 0 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
                    }
                    className="absolute inset-0 rounded-sm bg-accent shadow-[0px_1px_2px_rgba(0,0,0,0.12)]"
                  />
                )}
                <span className="relative z-10">{preset.label}</span>
              </button>
            );
          })}
        </div>
        <span className="font-mono text-xs text-muted-foreground">{current.tagline}</span>
      </div>

      <div className="rounded-sm border border-border bg-background p-5 sm:p-8 shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={current.id}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            <ResultView
              tokens={current.tokens}
              markdown={current.markdown}
              figma={current.figma}
              icons={current.icons}
              canShare={false}
            />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
