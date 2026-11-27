import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'outline' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      default:
        'bg-accent text-accent-foreground hover:opacity-92 border border-transparent shadow-[0px_1px_2px_rgba(0,0,0,0.14),inset_0px_1px_0px_rgba(255,255,255,0.16)]',
      outline:
        'bg-card text-foreground border border-border hover:bg-muted/70 shadow-[0px_1px_2px_rgba(0,0,0,0.04)]',
      ghost: 'bg-transparent text-foreground hover:bg-muted/70 border border-transparent',
      destructive: 'bg-destructive text-destructive-foreground hover:opacity-92 border border-transparent',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-8 px-3 text-xs',
      md: 'h-10 px-4 text-sm',
      lg: 'h-12 px-6 text-sm',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-sm font-mono font-medium transition-[background-color,border-color,color,opacity,transform,box-shadow] duration-150 ease-out active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
