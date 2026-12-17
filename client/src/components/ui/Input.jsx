import { forwardRef } from 'react';
import { cn } from '../../lib/cn.js';
import { controlClasses, Field, useField } from './Field.jsx';

/** A text input with its label, hint and error. Monospace with `mono`, for keys and identifiers. */
export const Input = forwardRef(function Input(
  { label, hint, error, id, mono = false, className, wrapperClassName, ...props },
  ref,
) {
  const field = useField({ id, hint, error });

  return (
    <Field {...field} label={label} hint={hint} error={error} className={wrapperClassName}>
      <input
        ref={ref}
        id={field.controlId}
        aria-invalid={error ? true : undefined}
        aria-describedby={field.describedBy}
        className={cn(controlClasses(error), mono && 'font-mono text-xs', className)}
        {...props}
      />
    </Field>
  );
});
