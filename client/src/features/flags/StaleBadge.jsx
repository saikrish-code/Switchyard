import { StatusPill, Tooltip } from '../../components/ui/index.js';

function reasonText(reason, flag) {
  if (reason === 'LIFETIME_EXCEEDED') {
    return `Unchanged for longer than the ${flag.expectedLifetimeDays} days expected of a ${flag.lifecycle} flag.`;
  }
  if (reason === 'SINGLE_VARIATION')
    return 'Serves one variation everywhere, so it no longer decides anything.';
  return 'Marked stale.';
}

/** Shown only for stale flags. The reasons are in the page for screen readers and in a tooltip for the rest. */
export function StaleBadge({ flag }) {
  if (!flag.staleness?.stale) return null;
  const reasons = flag.staleness.reasons.map((reason) => reasonText(reason, flag));

  return (
    <Tooltip content={reasons.join(' ')}>
      <span tabIndex={0} className="inline-flex rounded-full">
        <StatusPill status="stale" />
        <span className="sr-only">{reasons.join(' ')}</span>
      </span>
    </Tooltip>
  );
}
