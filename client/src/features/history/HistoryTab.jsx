import { History } from 'lucide-react';
import { useState } from 'react';
import { useAuditFeed } from '../../api/audit.js';
import { ErrorState } from '../../components/ErrorState.jsx';
import { Button, EmptyState, Skeleton } from '../../components/ui/index.js';
import { EventCard } from './EventCard.jsx';
import { RevertDialog } from './RevertDialog.jsx';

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
