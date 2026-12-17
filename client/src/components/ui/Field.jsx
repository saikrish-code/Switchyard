import { useId } from 'react';
import { cn } from '../../lib/cn.js';

/**
 * The label, hint and error around a form control, wired together for assistive technology.
 * Pass the returned ids to the control: `describedBy` goes in aria-describedby, `controlId` in id.
 * Every control needs a visible `label`; icon-only controls pass `aria-label` to the control instead.
 */
export function useField({ id, hint, error }) {
  const generated = useId();
  const controlId = id ?? generated;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  return {
    controlId,
    hintId,
    errorId,
    describedBy: [hintId, errorId].filter(Boolean).join(' ') || undefined,
  };
}

export function Field({ controlId, hintId, errorId, label, hint, error, className, children }) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={controlId} className="text-xs font-medium text-text">
          {label}
        </label>
      )}
      {children}
      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-off-fg">
          {error}
        </p>
      )}
    </div>
  );
}

/** Classes shared by Input and Select, so the two always look like one family. */
export const controlClasses = (error) =>
  cn(
    'h-8 w-full rounded-md border bg-surface px-2.5 text-[13px] text-text placeholder:text-muted',
    'transition-colors duration-150 hover:bg-raised disabled:pointer-events-none disabled:opacity-50',
    error ? 'border-off' : 'border-border-strong',
  );
