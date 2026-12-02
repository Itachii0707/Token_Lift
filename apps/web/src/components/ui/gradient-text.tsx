'use client';

import { motion } from 'motion/react';

interface GradientTextProps {
  children: string;
  className?: string;
  gradient?: string;
  animate?: boolean;
}

export function GradientText({
  children,
  className = '',
  gradient = 'linear-gradient(135deg, var(--accent), oklch(0.7 0.19 40))',
  animate = false,
}: GradientTextProps) {
  return (
    <motion.span
      initial={animate ? { opacity: 0, y: 10 } : { opacity: 1, y: 0 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className={`bg-clip-text text-transparent ${className}`}
      style={{ backgroundImage: gradient }}
    >
      {children}
    </motion.span>
  );
}
