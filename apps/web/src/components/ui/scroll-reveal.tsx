'use client';

import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  once?: boolean;
  amount?: number;
  delay?: number;
  duration?: number;
  y?: number;
  opacity?: number;
}

export function ScrollReveal({
  children,
  className = '',
  once = true,
  amount = 0.2,
  delay = 0,
  duration = 0.45,
  y = 16,
  opacity = 0,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          if (once) observer.disconnect();
        } else if (!once) {
          setVisible(false);
        }
      },
      { threshold: amount },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [once, amount]);

  return (
    <motion.div
      ref={ref}
      className={className}
      initial={{ opacity, y }}
      animate={visible ? { opacity: 1, y: 0 } : { opacity, y }}
      transition={{ duration, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
