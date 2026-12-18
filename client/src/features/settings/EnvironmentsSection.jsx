import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { useEnvironments, useRotateSdkKey } from '../../api/projects.js';
import { isProduction } from '../../app/ActiveEnvironment.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import { Badge, Button, Card, Dialog, Skeleton } from '../../components/ui/index.js';
import { fullDate, timeAgo } from '../../lib/format.js';
import { SdkKeysPanel } from '../projects/SdkKeysPanel.jsx';

/**
 * Rotating replaces the key at once: the old one stops working and anything still using it is
 * rejected. So the first step says that in words, and the second shows the new key exactly once in a
 * dialog that only its button can close, because the API never returns the key again.
 */
function RotateDialog({ projectId, environment, onClose }) {
  const rotate = useRotateSdkKey(projectId);
  const rotated = rotate.data;
  const production = isProduction(environment.key);

  function close() {
    rotate.reset(); // drops the new key from memory
    onClose();
  }

  if (rotated) {
    return (
      <Dialog
        open
        onOpenChange={() => {}}
        dismissible={false}
        title={`New ${environment.key} SDK key`}
        description="The old key no longer works."
        footer={
          <Button variant="primary" onClick={close}>
            I have saved the key
          </Button>
        }
      >
        <SdkKeysPanel environments={[rotated]} />
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !rotate.isPending && close()}
      title={`Rotate the ${environment.key} SDK key?`}
      description={
        production
          ? 'This is production. The current key stops working immediately, and every app or service still using it will be rejected until it is given the new key.'
          : 'The current key stops working immediately, and anything still using it will be rejected until it is given the new key.'
      }
      footer={
        <>
          <Button onClick={close} disabled={rotate.isPending}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={rotate.isPending}
            onClick={() => rotate.mutate(environment.key)}
          >
            Rotate key
          </Button>
        </>
      }
    >
      {rotate.error && (
        <p role="alert" className="text-[13px] text-off-fg">
          {rotate.error.message}
        </p>
      )}
    </Dialog>
  );
}

/** Each environment, the start of its SDK key (the rest is never shown), and rotation for owners. */
export function EnvironmentsSection({ projectId, isOwner }) {
  const { data: environments, isPending, error, refetch } = useEnvironments(projectId);
  const [rotating, setRotating] = useState(null);

  if (isPending)
    return <Skeleton aria-busy="true" aria-label="Loading environments" className="h-28 w-full" />;
  if (error)
    return <ErrorState error={error} onRetry={refetch} title="Could not load environments" />;

  return (
    <>
      <Card className="overflow-hidden">
        <ul aria-label="Environments">
          {environments.map((environment) => (
            <li
              key={environment.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 first:border-t-0"
            >
              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-2 text-[13px] font-medium text-text capitalize">
                  {environment.key}
                  {isProduction(environment.key) && <Badge tone="off">Production</Badge>}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>SDK key</span>
                  <code
                    aria-label={`${environment.key} SDK key starts with ${environment.sdkKeyPrefix}`}
                    className="rounded bg-raised px-1.5 py-0.5 font-mono text-text"
                  >
                    {environment.sdkKeyPrefix}&hellip;
                  </code>
                  <span title={fullDate(environment.sdkKeyRotatedAt)}>
                    created or rotated {timeAgo(environment.sdkKeyRotatedAt)}
                  </span>
                </span>
              </div>
              {isOwner && (
                <Button
                  size="sm"
                  aria-label={`Rotate ${environment.key} SDK key`}
                  onClick={() => setRotating(environment)}
                >
                  <KeyRound aria-hidden="true" className="size-3.5" />
                  Rotate key
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>
      {rotating && (
        <RotateDialog
          projectId={projectId}
          environment={rotating}
          onClose={() => setRotating(null)}
        />
      )}
    </>
  );
}
