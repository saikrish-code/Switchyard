import { cn } from '../../lib/cn.js';

/** A keyboard key, for shortcuts and hints: <Kbd>Esc</Kbd> */
export function Kbd({ className, children }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded border border-border-strong bg-raised px-1',
        'font-mono text-[11px] font-medium text-muted',
        className,
      )}
    >
      {children}
    </kbd>
  );
}
