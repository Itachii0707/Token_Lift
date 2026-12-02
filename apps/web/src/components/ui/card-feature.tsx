'use client';

import { motion } from 'motion/react';
import * as React from 'react';
import { cn } from '@/lib/utils';

interface CardFeatureProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  href?: string;
  className?: string;
}

export function CardFeature({
  title,
  description,
  icon,
  href,
  className,
  ...props
}: CardFeatureProps) {
  const Comp = href ? 'a' : 'div';

  return (
    <motion.div
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      className={cn(
        'group relative min-w-0 rounded-sm border border-border bg-card p-6 sm:p-8 transition-[border-color,box-shadow] duration-200 ease-out hover:border-accent/60 hover:shadow-[0px_12px_24px_-6px_rgba(0,0,0,0.08)] dark:shadow-none',
        className
      )}
    >
      {icon && (
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-muted/50">
          {icon}
        </div>
      )}
      {title && (
        <h3 className="mb-2 font-display text-lg sm:text-xl text-foreground">{title}</h3>
      )}
      {description && (
        <p className="text-sm text-muted-foreground leading-relaxed">{description}</p>
      )}
      {href && (
        <Comp
          href={href}
          className="absolute inset-0 z-10"
          aria-label={title}
        />
      )}
    </motion.div>
  );
}
