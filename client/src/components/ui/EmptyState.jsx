import { cn } from '../../lib/cn.js';

/** What a list or page shows when there is nothing to show yet, and the next step to take. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  as: Heading = 'h3',
  className,
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong px-6 py-10 text-center',
        className,
      )}
    >
      {Icon && (
        <span className="flex size-10 items-center justify-center rounded-full bg-raised text-muted">
          <Icon aria-hidden="true" className="size-5" />
        </span>
      )}
      <div className="flex max-w-sm flex-col gap-1">
        <Heading className="text-sm font-semibold text-text">{title}</Heading>
        {description && <p className="text-[13px] text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
