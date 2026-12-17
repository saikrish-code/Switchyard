import { History } from 'lucide-react';
import { isProduction } from '../../app/ActiveEnvironment.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import {
  Badge,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  Skeleton,
} from '../../components/ui/index.js';
import { fullDate, timeAgo } from '../../lib/format.js';
import { describeAction, shortActor } from './describeEvent.js';

function Event({ event }) {
  const environment = event.environmentKey;
  return (
    <li className="flex flex-col gap-1 border-t border-border px-4 py-2.5 first:border-t-0">
      <p className="text-[13px] text-text">
        <span className="font-medium" title={event.actor.email}>
          {shortActor(event.actor.email)}
        </span>{' '}
        <span className="text-muted">{describeAction(event)}</span>
        {event.flagKey && (
          <>
            {' '}
            <code className="font-mono text-xs">{event.flagKey}</code>
          </>
        )}
      </p>
      <p className="flex items-center gap-2 text-xs text-muted">
        {environment && (
          <Badge
            tone={isProduction(environment) ? 'off' : 'neutral'}
            className="px-1.5 py-0 text-[11px] capitalize"
          >
            {environment}
          </Badge>
        )}
        <time dateTime={event.createdAt} title={fullDate(event.createdAt)}>
          {timeAgo(event.createdAt)}
        </time>
      </p>
      {event.comment && <p className="text-xs text-muted italic">&ldquo;{event.comment}&rdquo;</p>}
    </li>
  );
}

/** The right rail: the latest changes to flags and their configs, newest first. */
export function RecentChanges({ events, isLoading, error, onRetry }) {
  let body;
  if (isLoading) {
    body = (
      <div aria-busy="true" aria-label="Loading recent changes" className="flex flex-col gap-4 p-4">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        ))}
      </div>
    );
  } else if (error) {
    body = (
      <ErrorState
        error={error}
        onRetry={onRetry}
        title="Could not load changes"
        className="m-3 py-6"
      />
    );
  } else if (events.length === 0) {
    body = (
      <EmptyState
        icon={History}
        title="No changes yet"
        description="Edits to flags and targeting show up here."
        className="m-3 border-0 py-6"
      />
    );
  } else {
    body = (
      <ul>
        {events.map((event) => (
          <Event key={event.id} event={event} />
        ))}
      </ul>
    );
  }

  return (
    <Card role="region" aria-label="Recent changes" className="overflow-hidden">
      <CardHeader>
        <CardTitle as="h2">Recent changes</CardTitle>
      </CardHeader>
      {body}
    </Card>
  );
}
