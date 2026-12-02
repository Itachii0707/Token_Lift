'use client';

import { motion } from 'motion/react';

interface KineticTextProps {
  children: string;
  className?: string;
  delay?: number;
  duration?: number;
  stagger?: number;
  tag?: 'h1' | 'h2' | 'h3' | 'h4' | 'span' | 'div';
}

export function KineticText({
  children,
  className = '',
  delay = 0,
  duration = 0.5,
  stagger = 0.03,
  tag = 'span',
}: KineticTextProps) {
  const Tag = tag;
  const words = children.split(' ');

  return (
    <Tag className={className} style={{ display: 'inline-block' }}>
      <span className="sr-only">{children}</span>
      <span aria-hidden="true">
        {words.map((word, wordIdx) => (
          <motion.span
            key={wordIdx}
            className="inline-block overflow-hidden"
            initial={{ opacity: 0, y: '100%' }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration,
              delay: delay + wordIdx * stagger,
              ease: [0.16, 1, 0.3, 1],
            }}
          >
            {word.split('').map((char, charIdx) => (
              <motion.span
                key={`${wordIdx}-${charIdx}`}
                className="inline-block"
                initial={{ opacity: 0, y: '100%' }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: duration * 0.6,
                  delay: delay + wordIdx * stagger + charIdx * 0.015,
                  ease: [0.16, 1, 0.3, 1],
                }}
              >
                {char}
              </motion.span>
            ))}
            <span className="inline-block w-[0.25em]" />
          </motion.span>
        ))}
      </span>
    </Tag>
  );
}
