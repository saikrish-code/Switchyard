import { Undo2 } from 'lucide-react';
import { isProduction } from '../../app/ActiveEnvironment.jsx';
import { DiffView } from '../../components/DiffView.jsx';
import { Badge, Button } from '../../components/ui/index.js';
import { fullDate, timeAgo } from '../../lib/format.js';
import {
  describeAction,
  describeHistoryAction,
  REVERTABLE_ACTIONS,
  shortActor,
} from '../audit/describeEvent.js';

/**
 * One audit event: who did what and when, why, the diff, and a Revert for config changes. Used by a
 * flag's History tab and by the project-wide audit log, which also names the flag (`showFlag`).
 */
export function EventCard({ event, canRevert, revertReason, onRevert, showFlag = false }) {
  const env = event.environmentKey;
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <p className="text-[13px] text-text">
            <span className="font-medium" title={event.actor.email}>
              {shortActor(event.actor.email)}
            </span>{' '}
            <span className="text-muted">
              {showFlag ? describeAction(event) : describeHistoryAction(event)}
            </span>
            {showFlag && event.flagKey && (
              <>
                {' '}
                <code className="font-mono text-xs text-text">{event.flagKey}</code>
              </>
            )}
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
