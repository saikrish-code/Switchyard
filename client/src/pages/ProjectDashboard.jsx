import { Plus } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAudit } from '../api/audit.js';
import { useAllFlags, useFlags } from '../api/flags.js';
import { useEnvironments, useProject } from '../api/projects.js';
import { isProduction, useActiveEnvironment } from '../app/ActiveEnvironment.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { Badge, Button, Kbd } from '../components/ui/index.js';
import { RecentChanges } from '../features/audit/RecentChanges.jsx';
import { CreateFlagDialog } from '../features/flags/CreateFlagDialog.jsx';
import { FlagFilters } from '../features/flags/FlagFilters.jsx';
import { FlagTable } from '../features/flags/FlagTable.jsx';
import { computeKpis, countRecentChanges } from '../features/flags/flagStatus.js';
import { KpiCards } from '../features/flags/KpiCards.jsx';
import { useFlagFilters } from '../features/flags/useFlagFilters.js';
import { useHotkeys } from '../lib/useHotkeys.js';
import { useDocumentTitle } from '../lib/useDocumentTitle.js';

const PAGE_SIZE = 20;
const AUDIT_WINDOW = 100; // one request feeds both the "changes in 24h" count and the feed
const FEED_LENGTH = 8;
const CAN_CREATE = new Set(['editor', 'owner']);

export function ProjectDashboard() {
  useDocumentTitle('Flags');
  const { projectId } = useParams();
  const { data: project } = useProject(projectId);
  const { data: environmentList } = useEnvironments(projectId);
  const { environment } = useActiveEnvironment();
  const [creating, setCreating] = useState(false);
  const searchRef = useRef(null);

  const { filters, searchInput, setSearch, setTag, setStatus, setPage, clear, isFiltered } =
    useFlagFilters();
  const flags = useFlags(projectId, {
    search: filters.search,
    tag: filters.tag,
    status: filters.status,
    page: filters.page,
    limit: PAGE_SIZE,
  });
  const allFlags = useAllFlags(projectId);
  const audit = useAudit(projectId, { limit: AUDIT_WINDOW });

  const canCreate = CAN_CREATE.has(project?.role);
  useHotkeys({
    '/': () => searchRef.current?.focus(),
    c: () => canCreate && setCreating(true),
  });

  const kpis = useMemo(() => computeKpis(allFlags.data?.items ?? []), [allFlags.data]);
  const tags = useMemo(
    () => [...new Set((allFlags.data?.items ?? []).flatMap((flag) => flag.tags))].sort(),
    [allFlags.data],
  );
  const changes = useMemo(
    () => countRecentChanges(audit.data?.items ?? [], Boolean(audit.data?.meta.nextCursor)),
    [audit.data],
  );

  const environments = environmentList?.map((item) => item.key) ?? ['development', 'production'];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg font-semibold tracking-tight text-text">{project.name}</h1>
          <Badge>{project.role}</Badge>
          {isProduction(environment) && <span className="sr-only">Viewing production</span>}
        </div>
        <Button
          variant="primary"
          disabled={!canCreate}
          title={canCreate ? undefined : 'Only editors and owners can create flags.'}
          onClick={() => setCreating(true)}
        >
          <Plus aria-hidden="true" className="size-4" />
          Create flag
          {canCreate && <Kbd className="border-white/30 bg-white/15 text-white">C</Kbd>}
        </Button>
      </header>

      <KpiCards
        flags={{
          total: allFlags.data?.total ?? 0,
          ...kpis,
          loading: allFlags.isPending,
          error: allFlags.error,
          retry: allFlags.refetch,
        }}
        changes={{ ...changes, loading: audit.isPending, error: audit.error, retry: audit.refetch }}
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="Flags" className="flex min-w-0 flex-col gap-3">
          <FlagFilters
            ref={searchRef}
            searchInput={searchInput}
            onSearch={setSearch}
            tag={filters.tag}
            onTag={setTag}
            tags={tags}
            status={filters.status}
            onStatus={setStatus}
          />
          <FlagTable
            projectId={projectId}
            flags={flags.data?.items}
            isLoading={flags.isPending}
            isRefreshing={flags.isPlaceholderData}
            error={flags.error}
            onRetry={flags.refetch}
            environments={environments}
            activeEnvironment={environment}
            isFiltered={isFiltered}
            onClearFilters={clear}
            onCreate={() => setCreating(true)}
            canCreate={canCreate}
          />
          {flags.data && (
            <Pagination
              page={filters.page}
              limit={PAGE_SIZE}
              total={flags.data.meta.total}
              onPageChange={setPage}
            />
          )}
        </section>
        <RecentChanges
          events={(audit.data?.items ?? []).slice(0, FEED_LENGTH)}
          isLoading={audit.isPending}
          error={audit.error}
          onRetry={audit.refetch}
        />
      </div>

      <CreateFlagDialog projectId={projectId} open={creating} onOpenChange={setCreating} />
    </div>
  );
}
