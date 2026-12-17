import { forwardRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { controlClasses, Field, useField } from './Field.jsx';

/**
 * A native <select> with a custom chevron. Native on purpose: it is fully keyboard and screen-reader
 * operable, and it uses the platform picker on phones, which no custom listbox matches.
 */
export const Select = forwardRef(function Select(
  { label, hint, error, id, className, wrapperClassName, children, ...props },
  ref,
) {
  const field = useField({ id, hint, error });

  return (
    <Field {...field} label={label} hint={hint} error={error} className={wrapperClassName}>
      <div className="relative">
        <select
          ref={ref}
          id={field.controlId}
          aria-invalid={error ? true : undefined}
          aria-describedby={field.describedBy}
          className={cn(controlClasses(error), 'cursor-pointer appearance-none pr-8', className)}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted"
        />
      </div>
    </Field>
  );
});
