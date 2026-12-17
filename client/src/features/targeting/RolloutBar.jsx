import { cn } from '../../lib/cn.js';
import { formatPercent } from './rollout.js';

// One colour per variation, by its position in the list. The legend names every colour, so the bar
// never relies on colour alone.
const SWATCHES = ['bg-primary', 'bg-on', 'bg-partial', 'bg-off', 'bg-stale', 'bg-accent'];
export const swatch = (index) => SWATCHES[index % SWATCHES.length];

/**
 * The rollout as one stacked bar, widest slice first as listed, with a legend. Slices animate their
 * width when a weight changes (instantly with reduced motion).
 * @param {{ rollout: { variation: string, weight: number }[] }} props
 */
export function RolloutBar({ rollout }) {
  const summary = rollout
    .map((entry) => `${entry.variation} ${formatPercent(entry.weight)}`)
    .join(', ');
  return (
    <div className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={`Rollout: ${summary}`}
        className="flex h-3 overflow-hidden rounded-full bg-raised"
      >
        {rollout.map((entry, index) => (
          <div
            key={entry.variation}
            style={{ width: `${entry.weight / 100}%` }}
            className={cn('h-full transition-[width] duration-200 ease-out', swatch(index))}
          />
        ))}
      </div>
      <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {rollout.map((entry, index) => (
          <li key={entry.variation} className="flex items-center gap-1.5">
            <span className={cn('size-2 rounded-sm', swatch(index))} />
            <span className="font-mono">{entry.variation}</span>
            <span className="text-text tabular-nums">{formatPercent(entry.weight)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
