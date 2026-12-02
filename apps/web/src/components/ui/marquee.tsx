'use client';

import { motion } from 'motion/react';

interface MarqueeProps {
  items: string[];
  className?: string;
  speed?: number;
  pauseOnHover?: boolean;
}

export function Marquee({
  items,
  className = '',
  speed = 40,
  pauseOnHover = true,
}: MarqueeProps) {
  return (
    <div
      className={`overflow-hidden relative ${className}`}
      style={{ maskImage: 'linear-gradient(90deg, transparent, black 20%, black 80%, transparent)' }}
    >
      <motion.div
        initial={{ x: 0 }}
        animate={{
          x: -items.length * 200,
        }}
        transition={{
          duration: speed,
          repeat: Infinity,
          ease: 'linear',
        }}
        whileHover={pauseOnHover ? { animationPlayState: 'paused' } : {}}
        className="flex items-center gap-12 whitespace-nowrap"
      >
        {items.map((item, i) => (
          <span
            key={i}
            className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground"
          >
            {item}
          </span>
        ))}
        {items.map((item, i) => (
          <span
            key={`dup-${i}`}
            className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground"
          >
            {item}
          </span>
        ))}
      </motion.div>
    </div>
  );
}
