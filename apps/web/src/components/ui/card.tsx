import * as React from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-sm border border-border bg-card text-card-foreground shadow-sm dark:shadow-none transition-[border-color,box-shadow] duration-200 ease-out',
        className
      )}
      {...props}
    />
  );
}
