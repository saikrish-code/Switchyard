import { Flag, SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { isProduction } from '../../app/ActiveEnvironment.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import { StaggerGroup, StaggerRow } from '../../components/motion/Stagger.jsx';
import { Badge, Button, EmptyState, Skeleton, StatusPill } from '../../components/ui/index.js';
import { cn } from '../../lib/cn.js';
import { fullDate, timeAgo } from '../../lib/format.js';
import { environmentStatus, formatPercent, summaryFor } from './flagStatus.js';
import { StaleBadge } from './StaleBadge.jsx';

const SKELETON_ROWS = 6;
const CELL = 'px-3 py-2.5 align-middle';

function EnvironmentCell({ flag, environmentKey }) {
  const summary = summaryFor(flag, environmentKey);
  if (!summary) return <span className="text-muted">-</span>;
  const { status, percent } = environmentStatus(summary);
  return (
    <StatusPill status={status}>
      {status === 'partial' ? `Partial · ${formatPercent(percent)}` : undefined}
    </StatusPill>
  );
}

function FlagRow({ flag, projectId, environments, index }) {
  return (
    <StaggerRow
      index={index}
      className="border-t border-border transition-colors hover:bg-raised/60"
    >
      <th scope="row" className={cn(CELL, 'text-left font-normal')}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <Link
              to={`/projects/${projectId}/flags/${flag.key}`}
              className="truncate rounded text-[13px] font-medium text-text hover:text-accent hover:underline"
            >
              {flag.name}
            </Link>
            {flag.archived && <Badge>Archived</Badge>}
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <code className="font-mono text-xs text-muted">{flag.key}</code>
            {flag.tags.map((tag) => (
              <Badge key={tag} className="px-1.5 py-0 text-[11px]">
                {tag}
              </Badge>
            ))}
          </span>
        </div>
      </th>
      <td className={CELL}>
        <Badge className="font-mono">{flag.type}</Badge>
      </td>
      {environments.map((key) => (
        <td key={key} className={CELL}>
          <EnvironmentCell flag={flag} environmentKey={key} />
        </td>
      ))}
      <td className={cn(CELL, 'text-xs text-muted')}>
        <time dateTime={flag.lastConfigChangeAt} title={fullDate(flag.lastConfigChangeAt)}>
          {timeAgo(flag.lastConfigChangeAt)}
        </time>
      </td>
      <td className={CELL}>
        <StaleBadge flag={flag} />
      </td>
    </StaggerRow>
  );
}

function SkeletonRows({ columns }) {
  return Array.from({ length: SKELETON_ROWS }, (_, row) => (
    <tr key={row} className="border-t border-border">
      {Array.from({ length: columns }, (_, cell) => (
        <td key={cell} className={CELL}>
          <Skeleton className={cell === 0 ? 'h-8 w-48' : 'h-5 w-16'} />
        </td>
      ))}
    </tr>
  ));
}

/**
 * The flag list. Every state is designed: loading skeleton rows, an error with a retry, an empty
 * project (with the way to create the first flag), no matches for the filters (with a way to clear
 * them), and the rows. Rows animate in on the first load only.
 */
export function FlagTable({
  projectId,
  flags,
  isLoading,
  isRefreshing,
  error,
  onRetry,
  environments,
  activeEnvironment,
  isFiltered,
  onClearFilters,
  onCreate,
  canCreate,
}) {
  const columns = 4 + environments.length;

  if (error && !flags) {
    return <ErrorState error={error} onRetry={onRetry} title="Could not load flags" />;
  }
  if (flags?.length === 0) {
    return isFiltered ? (
      <EmptyState
        icon={SearchX}
        title="No flags match these filters"
        description="Try a different search, or clear the filters to see every flag."
        action={<Button onClick={onClearFilters}>Clear filters</Button>}
      />
    ) : (
      <EmptyState
        icon={Flag}
        title="No flags yet"
        description="Flags let you ship code turned off, then turn it on for the people you choose."
        action={
          canCreate ? (
            <Button variant="primary" onClick={onCreate}>
              Create your first flag
            </Button>
          ) : (
            <p className="text-xs text-muted">Ask an editor or owner to create one.</p>
          )
        }
      />
    );
  }

  return (
    <div
      aria-busy={isLoading || isRefreshing || undefined}
      className={cn(
        'relative overflow-x-auto rounded-lg border border-border bg-surface shadow-card transition-opacity duration-150',
        isRefreshing && 'opacity-60',
      )}
    >
      <table className="w-full min-w-[44rem] border-collapse text-left">
        <caption className="sr-only">Flags in this project</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className={cn(CELL, 'font-medium')}>
              Flag
            </th>
            <th scope="col" className={cn(CELL, 'font-medium')}>
              Type
            </th>
            {environments.map((key) => (
              <th
                key={key}
                scope="col"
                className={cn(
                  CELL,
                  'font-medium capitalize',
                  key === activeEnvironment && (isProduction(key) ? 'text-off-fg' : 'text-accent'),
                )}
              >
                {key}
              </th>
            ))}
            <th scope="col" className={cn(CELL, 'font-medium')}>
              Last changed
            </th>
            <th scope="col" className={cn(CELL, 'font-medium')}>
              <span className="sr-only">Stale</span>
            </th>
          </tr>
        </thead>
        {isLoading ? (
          <tbody>
            <SkeletonRows columns={columns} />
          </tbody>
        ) : (
          <StaggerGroup>
            {flags.map((flag, index) => (
              <FlagRow
                key={flag.id}
                flag={flag}
                projectId={projectId}
                environments={environments}
                index={index}
              />
            ))}
          </StaggerGroup>
        )}
      </table>
    </div>
  );
}
