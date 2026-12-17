import { useState } from 'react';
import { cn } from '../../lib/cn.js';
import { RolloutBar, swatch } from './RolloutBar.jsx';
import { formatPercent, fromPercentText, rebalance, toPercent } from './rollout.js';

const SLIDER_STEP = 100; // 1%. The number box takes finer values (down to 0.01%).

function PercentBox({ label, weight, disabled, onCommit }) {
  // While the box is focused it shows what is being typed, so "12." is not rewritten to "12" under the cursor.
  const [typing, setTyping] = useState(null);
  const shown = typing ?? String(toPercent(weight));

  return (
    <div className="relative w-24">
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        min={0}
        max={100}
        step={0.01}
        disabled={disabled}
        value={shown}
        onFocus={() => setTyping(String(toPercent(weight)))}
        onBlur={() => setTyping(null)}
        onChange={(event) => {
          setTyping(event.target.value);
          const bp = fromPercentText(event.target.value);
          if (bp !== null) onCommit(bp);
        }}
        className={cn(
          'h-8 w-full rounded-md border border-border-strong bg-surface py-0 pr-6 pl-2 text-right text-[13px] text-text tabular-nums',
          'disabled:opacity-50',
        )}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-muted"
      >
        %
      </span>
    </div>
  );
}

/**
 * Splits traffic between a flag's variations. Every variation has a slider and a number box. They are
 * linked: changing one rescales the others in proportion, so the total is always exactly 100% (stored
 * as basis points, 10000 = 100%, so no rounding drift). The bar shows the result.
 * @param {{ rollout: { variation: string, weight: number }[], onChange: (rollout: object[]) => void, readOnly?: boolean, error?: string, name: string }} props
 * `name` identifies this editor in labels ("Default rule", "Rule 2").
 */
export function RolloutEditor({ rollout, onChange, readOnly = false, error, name }) {
  const weights = rollout.map((entry) => entry.weight);
  const total = weights.reduce((sum, weight) => sum + weight, 0);

  function setWeight(index, requested) {
    const next = rebalance(weights, index, requested);
    onChange(rollout.map((entry, i) => ({ ...entry, weight: next[i] })));
  }

  return (
    <div className="flex flex-col gap-3">
      <RolloutBar rollout={rollout} />
      <ul className="flex flex-col gap-2">
        {rollout.map((entry, index) => (
          <li key={entry.variation} className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={cn('size-2.5 shrink-0 rounded-sm', swatch(index))}
            />
            <span
              className="w-24 shrink-0 truncate font-mono text-xs text-text"
              title={entry.variation}
            >
              {entry.variation}
            </span>
            <input
              type="range"
              aria-label={`${name}: ${entry.variation} percentage`}
              aria-valuetext={formatPercent(entry.weight)}
              min={0}
              max={10000}
              step={SLIDER_STEP}
              value={entry.weight}
              disabled={readOnly}
              onChange={(event) => setWeight(index, Number(event.target.value))}
              className="h-1.5 min-w-24 flex-1 cursor-pointer accent-primary disabled:cursor-default disabled:opacity-50"
            />
            <PercentBox
              label={`${name}: ${entry.variation} percent`}
              weight={entry.weight}
              disabled={readOnly}
              onCommit={(bp) => setWeight(index, bp)}
            />
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">
        Total <span className="text-text tabular-nums">{formatPercent(total)}</span>. Moving one
        percentage rescales the others.
      </p>
      {error && <p className="text-xs text-off-fg">{error}</p>}
    </div>
  );
}
