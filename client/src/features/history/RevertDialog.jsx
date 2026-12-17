import { ApiError } from '../../api/client.js';
import { useFlagConfig, useRevertEvent } from '../../api/flags.js';
import { useQueryClient } from '@tanstack/react-query';
import { keys } from '../../api/queryKeys.js';
import { isProduction } from '../../app/ActiveEnvironment.jsx';
import { CommentDialog } from '../../components/CommentDialog.jsx';
import { DiffView } from '../../components/DiffView.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import { Skeleton, useToast } from '../../components/ui/index.js';
import { diffStates } from '../../lib/diff.js';

// The editable part of a config, as an audit event stores it.
const stateOf = (config) => ({
  enabled: config.enabled,
  offVariation: config.offVariation,
  targets: config.targets,
  rules: config.rules,
  fallthrough: config.fallthrough,
});

function Body({ config, error, isPending, refetch, changes, before }) {
  if (isPending) return <Skeleton className="h-24 w-full" />;
  if (error)
    return (
      <ErrorState
        error={error}
        onRetry={refetch}
        title="Could not load the current config"
        className="py-6"
      />
    );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] text-muted">
        This puts the config back the way it was before this change. Anything saved since then is
        replaced too, as the list below shows.
      </p>
      {changes.length === 0 ? (
        <p className="text-[13px] text-text">
          The config already matches that state, so there is nothing to revert.
        </p>
      ) : (
        <DiffView
          label="What reverting changes"
          changes={changes}
          states={[stateOf(config), before]}
        />
      )}
    </div>
  );
}

/** Confirms a revert by showing exactly what it would change against the config as it is now. */
export function RevertDialog({ projectId, flagKey, event, open, onOpenChange }) {
  const environmentKey = event.environmentKey;
  const {
    data: config,
    isPending,
    error,
    refetch,
  } = useFlagConfig(projectId, flagKey, environmentKey);
  const revert = useRevertEvent(projectId, flagKey);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const changes = config ? diffStates(stateOf(config), event.before) : [];

  return (
    <CommentDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={`Revert this change to ${environmentKey}?`}
      confirmLabel="Revert"
      confirmVariant="danger"
      requireComment={isProduction(environmentKey)}
      disableConfirm={!config || changes.length === 0}
      onSubmit={async (comment) => {
        try {
          await revert.mutateAsync({ eventId: event.id, expectedVersion: config.version, comment });
        } catch (failure) {
          // Show every reason the API gave, not just the headline: "a variation was removed" matters.
          queryClient.invalidateQueries({
            queryKey: keys.flagConfig(projectId, flagKey, environmentKey),
          });
          if (
            failure instanceof ApiError &&
            failure.details.length > 0 &&
            !failure.details.some((d) => d.path === 'comment')
          ) {
            throw new ApiError({
              ...failure,
              message: [failure.message, ...failure.details.map((d) => d.message)].join(' '),
            });
          }
          throw failure;
        }
        toast({
          tone: 'success',
          title: 'Change reverted',
          description: `${flagKey} in ${environmentKey}`,
        });
      }}
    >
      <Body
        config={config}
        error={error}
        isPending={isPending}
        refetch={refetch}
        changes={changes}
        before={event.before}
      />
    </CommentDialog>
  );
}
