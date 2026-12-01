import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'accent' | 'success' | 'warning' | 'destructive' | 'muted';
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  const variants: Record<NonNullable<BadgeProps['variant']>, string> = {
    default: 'border-border bg-card text-foreground',
    accent: 'border-accent/35 bg-accent/8 text-accent',
    success: 'border-success/35 bg-success/8 text-success',
    warning: 'border-warning/45 bg-warning/12 text-foreground',
    destructive: 'border-destructive/35 bg-destructive/8 text-destructive',
    muted: 'border-border bg-muted text-foreground/85',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.12em]',
        variants[variant],
        className
      )}
      {...props}
    />
  );
}
