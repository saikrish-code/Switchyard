import { AlertTriangle } from 'lucide-react';
import { ApiError } from '../api/client.js';
import { Button } from './ui/index.js';
import { cn } from '../lib/cn.js';

/**
 * A failed load: what went wrong, the request id to quote when reporting it, and a retry.
 * Shows the API's own message for an ApiError and a generic one for anything else, so an internal
 * error message never reaches the screen.
 */
export function ErrorState({ error, onRetry, title = 'Something went wrong', className }) {
  const isApi = error instanceof ApiError;

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center gap-3 rounded-lg border border-off/40 bg-off/5 px-6 py-10 text-center',
        className,
      )}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-off/15 text-off-fg">
        <AlertTriangle aria-hidden="true" className="size-5" />
      </span>
      <div className="flex max-w-md flex-col gap-1">
        <h3 className="text-sm font-semibold text-text">{title}</h3>
        <p className="text-[13px] text-muted">
          {isApi ? error.message : 'An unexpected error occurred. Try again.'}
        </p>
        {isApi && error.requestId && (
          <p className="font-mono text-[11px] text-muted">Request ID {error.requestId}</p>
        )}
      </div>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
