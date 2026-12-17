import { History, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useAuditFeed } from '../../api/audit.js';
import { isProduction } from '../../app/ActiveEnvironment.jsx';
import { DiffView } from '../../components/DiffView.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import { Badge, Button, EmptyState, Skeleton } from '../../components/ui/index.js';
import { fullDate, timeAgo } from '../../lib/format.js';
import { describeHistoryAction, REVERTABLE_ACTIONS, shortActor } from '../audit/describeEvent.js';
import { RevertDialog } from './RevertDialog.jsx';

function EventCard({ event, canRevert, revertReason, onRevert }) {
  const env = event.environmentKey;
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <p className="text-[13px] text-text">
            <span className="font-medium" title={event.actor.email}>
              {shortActor(event.actor.email)}
            </span>{' '}
            <span className="text-muted">{describeHistoryAction(event)}</span>
          </p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {env ? (
              <Badge
                tone={isProduction(env) ? 'off' : 'neutral'}
                className="px-1.5 py-0 text-[11px] capitalize"
              >
                {env}
              </Badge>
            ) : (
              <Badge className="px-1.5 py-0 text-[11px]">all environments</Badge>
            )}
            <time dateTime={event.createdAt} title={fullDate(event.createdAt)}>
              {timeAgo(event.createdAt)}
            </time>
            {event.versionFrom !== null && (
              <span>
                version {event.versionFrom} to {event.versionTo}
              </span>
            )}
          </p>
        </div>
        {REVERTABLE_ACTIONS.has(event.action) && (
          <Button
            size="sm"
            disabled={!canRevert}
            title={canRevert ? undefined : revertReason}
            onClick={() => onRevert(event)}
          >
            <Undo2 aria-hidden="true" className="size-3.5" />
            Revert
          </Button>
        )}
      </div>
      {event.comment && (
        <p className="text-[13px] text-muted italic">&ldquo;{event.comment}&rdquo;</p>
      )}
      {event.diff.length > 0 && (
        <details className="group">
          <summary className="w-fit cursor-pointer rounded text-xs font-medium text-accent hover:underline">
            Show changes ({event.diff.length})
          </summary>
          <div className="mt-2">
            <DiffView
              label={`Changes in this event`}
              changes={event.diff}
              states={[event.before, event.after]}
            />
          </div>
        </details>
      )}
    </li>
  );
}

/** Every recorded change to this flag, newest first, with the diff of each and a revert for config changes. */
export function HistoryTab({ projectId, flag, canEdit }) {
  const feed = useAuditFeed(projectId, { flagKey: flag.key, limit: 20 });
  const [reverting, setReverting] = useState(null);

  if (feed.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading history" className="flex flex-col gap-3">
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-20 w-full" />
        ))}
      </div>
    );
  }
  if (feed.error)
    return (
      <ErrorState error={feed.error} onRetry={feed.refetch} title="Could not load the history" />
    );

  const events = feed.data.pages.flatMap((page) => page.items);
  if (events.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="No changes recorded yet"
        description="Edits to this flag's targeting, variations and state are listed here, with who made them and why."
      />
    );
  }

  let revertReason = 'Only editors and owners can revert.';
  if (flag.archived) revertReason = 'Restore this flag before reverting its configuration.';
  const canRevert = canEdit && !flag.archived;

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="History" className="flex flex-col gap-3">
        {events.map((event) => (
          <EventCard
            key={event.id}
            event={event}
            canRevert={canRevert}
            revertReason={revertReason}
            onRevert={setReverting}
          />
        ))}
      </ul>
      {feed.hasNextPage && (
        <Button
          className="w-fit"
          loading={feed.isFetchingNextPage}
          onClick={() => feed.fetchNextPage()}
        >
          Load more
        </Button>
      )}
      {reverting && (
        <RevertDialog
          projectId={projectId}
          flagKey={flag.key}
          event={reverting}
          open
          onOpenChange={(open) => !open && setReverting(null)}
        />
      )}
    </div>
  );
}
