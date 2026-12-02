'use client';

import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

interface StatCounterProps {
  value: number;
  label: string;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  duration?: number;
  className?: string;
}

export function StatCounter({
  value,
  label,
  prefix = '',
  suffix = '',
  decimals = 0,
  duration = 0.9,
  className = '',
}: StatCounterProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [displayValue, setDisplayValue] = useState<number>(value);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let rafId = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          const frames = Math.max(1, Math.round(duration * 60));
          let frame = 0;

          const animate = () => {
            frame += 1;
            const progress = Math.min(1, frame / frames);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplayValue(value * eased);
            if (frame < frames) {
              rafId = requestAnimationFrame(animate);
            } else {
              setDisplayValue(value);
            }
          };

          rafId = requestAnimationFrame(animate);
          observer.disconnect();
        }
      },
      { threshold: 0.1 },
    );

    observer.observe(el);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [value, duration]);

  const formatted = Number.isFinite(displayValue) ? displayValue.toFixed(decimals) : '0';

  return (
    <div ref={scrollRef} className={className}>
      <div className="inline-flex items-baseline justify-center gap-1">
        {prefix && <span className="font-mono text-xs text-muted-foreground">{prefix}</span>}
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="font-display text-3xl sm:text-4xl text-foreground tabular-nums"
        >
          {formatted}
        </motion.span>
        {suffix && <span className="font-mono text-sm text-accent">{suffix}</span>}
      </div>
      <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
    </div>
  );
}
