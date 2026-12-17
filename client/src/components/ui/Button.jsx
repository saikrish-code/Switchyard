import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn.js';

const VARIANTS = {
  primary: 'bg-primary-solid text-white hover:bg-primary-hover',
  secondary: 'border border-border-strong bg-surface text-text hover:bg-raised',
  ghost: 'text-muted hover:bg-raised hover:text-text',
  // Outline, not filled: white text on the destructive red would miss AA in dark mode.
  danger: 'border border-off/50 text-off-fg hover:bg-off/10',
};

const SIZES = {
  sm: 'h-7 gap-1.5 px-2.5 text-xs',
  md: 'h-8 gap-2 px-3 text-[13px]',
};

/**
 * @param {{ variant?: 'primary' | 'secondary' | 'ghost' | 'danger', size?: 'sm' | 'md', loading?: boolean }} props
 * `loading` keeps the label so the button does not change width, and disables it so it cannot be pressed twice.
 */
export const Button = forwardRef(function Button(
  { variant = 'secondary', size = 'md', loading = false, disabled, className, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-md font-medium whitespace-nowrap',
        'transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98]',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />}
      {children}
    </button>
  );
});
