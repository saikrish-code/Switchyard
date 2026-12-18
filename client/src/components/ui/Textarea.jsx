import { forwardRef } from 'react';
import { cn } from '../../lib/cn.js';
import { Field, useField } from './Field.jsx';

/** A multi-line text box with its label, hint and error. Monospace with `mono`, for JSON and code. */
export const Textarea = forwardRef(function Textarea(
  { label, hint, error, id, mono = false, className, wrapperClassName, rows = 6, ...props },
  ref,
) {
  const field = useField({ id, hint, error });

  return (
    <Field {...field} label={label} hint={hint} error={error} className={wrapperClassName}>
      <textarea
        ref={ref}
        id={field.controlId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={field.describedBy}
        className={cn(
          'w-full resize-y rounded-md border bg-surface px-2.5 py-2 text-[13px] text-text placeholder:text-muted',
          'transition-colors duration-150 hover:bg-raised disabled:pointer-events-none disabled:opacity-50',
          error ? 'border-off' : 'border-border-strong',
          mono && 'font-mono text-xs leading-relaxed',
          className,
        )}
        {...props}
      />
    </Field>
  );
});
