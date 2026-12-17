import { AlertTriangle } from 'lucide-react';
import { DiffView } from '../../components/DiffView.jsx';
import { Button } from '../../components/ui/index.js';
import { diffStates } from '../../lib/diff.js';
import { fullDate, timeAgo } from '../../lib/format.js';
import { normalize } from './configModel.js';

/**
 * Shown when someone else saved this config after the edits began. It says what they changed and
 * offers two ways out, so nobody's work is overwritten by accident:
 *  - Reload theirs: drop my edits and take their version.
 *  - Reapply mine: keep my edits on top of their version, then review and save again.
 * @param {{ base: object, theirs: object, actor?: string, onReload: () => void, onReapply: () => void }} props
 */
export function ConflictBanner({ base, theirs, actor, onReload, onReapply }) {
  const before = normalize(base);
  const after = normalize(theirs);
  const changes = diffStates(before, after);

  return (
    <section
      role="alert"
      aria-labelledby="conflict-title"
      className="flex flex-col gap-3 rounded-lg border border-partial/50 bg-partial/10 p-4"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-partial-fg" />
        <div className="flex flex-col gap-1">
          <h3 id="conflict-title" className="text-sm font-semibold text-text">
            Someone else changed this while you were editing
          </h3>
          <p className="text-[13px] text-text">
            {actor ? `${actor} saved ` : 'A new version was saved '}
            <time dateTime={theirs.updatedAt} title={fullDate(theirs.updatedAt)}>
              {timeAgo(theirs.updatedAt)}
            </time>
            , version {base.version} to {theirs.version}. Your changes have not been saved.
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-medium text-text">What they changed</p>
        <DiffView label="Their changes" changes={changes} states={[before, after]} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onReload}>Reload theirs (discard mine)</Button>
        <Button variant="primary" onClick={onReapply}>
          Reapply mine on top
        </Button>
      </div>
    </section>
  );
}
