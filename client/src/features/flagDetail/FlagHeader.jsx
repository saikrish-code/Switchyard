import { Archive, ArchiveRestore, ArrowLeft } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFlagTransition } from '../../api/flags.js';
import { keys } from '../../api/queryKeys.js';
import { CommentDialog } from '../../components/CommentDialog.jsx';
import { Badge, Button, StatusPill, useToast } from '../../components/ui/index.js';
import { timeAgo } from '../../lib/format.js';
import { environmentStatus, formatPercent } from '../flags/flagStatus.js';
import { StaleBadge } from '../flags/StaleBadge.jsx';

function EnvironmentSummary({ summary }) {
  const { status, percent } = environmentStatus(summary);
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted">
      <span className="capitalize">{summary.key}</span>
      <StatusPill status={status}>
        {status === 'partial' ? `Partial · ${formatPercent(percent)}` : undefined}
      </StatusPill>
    </span>
  );
}

/**
 * The flag's identity and state at a glance, and archive or restore. Archiving takes the flag out of
 * every environment's list and makes its configs read-only, so it asks for a comment like any change.
 */
export function FlagHeader({ projectId, flag, canEdit }) {
  const [transition, setTransition] = useState(null); // 'archive' | 'restore' | null
  const mutation = useFlagTransition(projectId, flag.key);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return (
    <header className="flex flex-col gap-3">
      <Link
        to={`/projects/${projectId}`}
        className="flex w-fit items-center gap-1.5 text-xs text-muted hover:text-text"
      >
        <ArrowLeft aria-hidden="true" className="size-3.5" />
        All flags
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight text-text">{flag.name}</h1>
            {flag.archived && <Badge>Archived</Badge>}
            <StaleBadge flag={flag} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="font-mono text-xs text-muted">{flag.key}</code>
            <Badge className="font-mono">{flag.type}</Badge>
            <Badge>{flag.lifecycle}</Badge>
            {flag.tags.map((tag) => (
              <Badge key={tag} className="px-1.5 py-0 text-[11px]">
                {tag}
              </Badge>
            ))}
          </div>
          {flag.description && (
            <p className="max-w-2xl text-[13px] text-muted">{flag.description}</p>
          )}
          <div className="flex flex-wrap items-center gap-4">
            {flag.environments.map((summary) => (
              <EnvironmentSummary key={summary.key} summary={summary} />
            ))}
            <span className="text-xs text-muted">
              Last config change {timeAgo(flag.lastConfigChangeAt)}
            </span>
          </div>
        </div>
        {canEdit && (
          <Button onClick={() => setTransition(flag.archived ? 'restore' : 'archive')}>
            {flag.archived ? (
              <ArchiveRestore aria-hidden="true" className="size-4" />
            ) : (
              <Archive aria-hidden="true" className="size-4" />
            )}
            {flag.archived ? 'Restore flag' : 'Archive flag'}
          </Button>
        )}
      </div>
      <CommentDialog
        open={transition !== null}
        onOpenChange={(open) => !open && setTransition(null)}
        title={transition === 'restore' ? `Restore ${flag.key}?` : `Archive ${flag.key}?`}
        description={
          transition === 'restore'
            ? 'The flag becomes active again and its configs can be edited.'
            : 'The flag stops being served: SDKs get its off variation in every environment, and its configs become read-only. You can restore it later.'
        }
        confirmLabel={transition === 'restore' ? 'Restore' : 'Archive'}
        confirmVariant={transition === 'restore' ? 'primary' : 'danger'}
        requireComment

        requiredLabel="Comment (required)"
        onSubmit={async (comment) => {
          await mutation.mutateAsync({
            action: transition,
            expectedVersion: flag.version,
            comment,
          });
          toast({
            tone: 'success',
            title: transition === 'restore' ? 'Flag restored' : 'Flag archived',
            description: flag.key,
          });
        }}
        onError={(error) => {
          if (error.code !== 'VERSION_CONFLICT') return false;
          queryClient.invalidateQueries({ queryKey: keys.flagDetail(projectId, flag.key) });
          toast({
            tone: 'error',
            title: 'The flag changed while you were deciding',
            description: 'It has been reloaded. Check it and try again.',
          });
          return true;
        }}
      />
    </header>
  );
}
