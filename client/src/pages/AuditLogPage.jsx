import { ScrollText } from 'lucide-react';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useAuditFeed } from '../api/audit.js';
import { useAllFlags } from '../api/flags.js';
import { useProject } from '../api/projects.js';
import { ErrorState } from '../components/ErrorState.jsx';
import { Button, EmptyState, Select, Skeleton } from '../components/ui/index.js';
import { EventCard } from '../features/history/EventCard.jsx';
import { RevertDialog } from '../features/history/RevertDialog.jsx';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

const ENVIRONMENTS = ['development', 'production'];
const PAGE_SIZE = 20;

/** Everything recorded in the project, newest first. Filters live in the URL, so a filtered log can be linked. */
export function AuditLogPage() {
  useDocumentTitle('Audit log');
  const { projectId } = useParams();
  const [params, setParams] = useSearchParams();
  const flagKey = params.get('flag') ?? '';
  const environment = ENVIRONMENTS.includes(params.get('environment'))
    ? params.get('environment')
    : '';

  const { data: project } = useProject(projectId);
  const flags = useAllFlags(projectId);
  const feed = useAuditFeed(projectId, {
    ...(flagKey && { flagKey }),
    ...(environment && { environment }),
    limit: PAGE_SIZE,
  });
  const [reverting, setReverting] = useState(null);

  const setFilter = (name, value) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    });

  const canEdit = project?.role === 'owner' || project?.role === 'editor';
  const events = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const filtered = Boolean(flagKey || environment);
  // A flag in the URL that is archived or gone is still a valid filter, so it stays selectable.
  const flagOptions = flags.data?.items.map((flag) => flag.key) ?? [];
  if (flagKey && !flagOptions.includes(flagKey)) flagOptions.push(flagKey);

  let body;
  if (feed.isPending) {
    body = (
      <div aria-busy="true" aria-label="Loading audit log" className="flex flex-col gap-3">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-20 w-full" />
        ))}
      </div>
    );
  } else if (feed.error) {
    body = (
      <ErrorState error={feed.error} onRetry={feed.refetch} title="Could not load the audit log" />
    );
  } else if (events.length === 0) {
    body = (
      <EmptyState
        icon={ScrollText}
        title={filtered ? 'No events match these filters' : 'Nothing recorded yet'}
        description={
          filtered
            ? 'Try another flag or environment, or clear the filters.'
            : 'Changes to flags, configs and SDK keys are listed here with who made them and why.'
        }
      />
    );
  } else {
    body = (
      <>
        <ul aria-label="Audit events" className="flex flex-col gap-3">
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              showFlag
              canRevert={canEdit}
              revertReason="Only editors and owners can revert."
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
      </>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight text-text">Audit log</h1>
        <p className="text-[13px] text-muted">
          Every change to a flag, a config or an SDK key. Filtering by environment also shows
          changes that affect all environments, such as archiving.
        </p>
      </header>

      <div role="group" aria-label="Filters" className="flex flex-wrap items-end gap-3">
        <Select
          label="Flag"
          wrapperClassName="w-56"
          value={flagKey}
          onChange={(event) => setFilter('flag', event.target.value)}
        >
          <option value="">All flags</option>
          {flagOptions.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </Select>
        <Select
          label="Environment"
          wrapperClassName="w-48"
          value={environment}
          onChange={(event) => setFilter('environment', event.target.value)}
        >
          <option value="">All environments</option>
          {ENVIRONMENTS.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </Select>
        {filtered && (
          <Button variant="ghost" onClick={() => setParams({})}>
            Clear filters
          </Button>
        )}
      </div>

      {body}

      {reverting?.flagKey && (
        <RevertDialog
          projectId={projectId}
          flagKey={reverting.flagKey}
          event={reverting}
          open
          onOpenChange={(open) => !open && setReverting(null)}
        />
      )}
    </div>
  );
}
