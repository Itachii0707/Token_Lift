'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { SHOWCASE_PRESETS } from '@/lib/showcase';
import { ResultView } from './result-view';

export function ShowcaseSwitcher() {
  const [selectedId, setSelectedId] = useState(SHOWCASE_PRESETS[0].id);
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
                aria-pressed={active}
                onClick={() => setSelectedId(preset.id)}
                className={`relative h-8 px-3 rounded-sm font-mono text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  active ? 'text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="showcase-pill"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-sm bg-accent shadow-sm"
                  />
                )}
                <span className="relative z-10">{preset.label}</span>
              </button>
            );
          })}
        </div>
        <span className="font-mono text-xs text-muted-foreground">{current.tagline}</span>
      </div>
      <p className="font-mono text-[11px] leading-relaxed text-muted-foreground">
        Sample preset data shown in the standard Tokenlift output format — illustrative examples, not live extractions of these sites.
      </p>

      <div className="border-t border-border pt-6">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            <ResultView
              headingLevel="h2"
              tokens={current.tokens}
              markdown={current.markdown}
              icons={current.icons}
              canShare={false}
            />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
