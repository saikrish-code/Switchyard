import { describePath, formatDiffValue } from '../lib/diff.js';
import { cn } from '../lib/cn.js';

function Value({ path, value, tone }) {
  const text = formatDiffValue(path, value);
  if (text === null) return <span className="text-xs text-muted italic">nothing</span>;
  return (
    <code
      className={cn(
        'max-w-full rounded px-1.5 py-0.5 font-mono text-xs break-all whitespace-pre-wrap',
        tone === 'before'
          ? 'bg-off/10 text-off-fg line-through decoration-off/50'
          : 'bg-on/10 text-on-fg',
      )}
    >
      {text}
    </code>
  );
}

/**
 * A list of changes, each as "what" then the old value struck through and the new one beside it.
 * Colour is a second signal: "was" and "now" are written out, and old values are struck through.
 * @param {{ changes: { path: string, before: unknown, after: unknown }[], states?: object[], label?: string }} props
 * `states` are the before and after states, used to name rules and target lists in the labels.
 */
export function DiffView({ changes, states, label = 'Changes' }) {
  if (changes.length === 0) {
    return <p className="text-[13px] text-muted">No changes.</p>;
  }
  return (
    <ul
      aria-label={label}
      className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg"
    >
      {changes.map((change) => (
        <li key={change.path} className="flex flex-col gap-1.5 px-3 py-2">
          <span className="text-xs font-medium text-text">{describePath(change.path, states)}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="text-muted">was</span>
            <Value path={change.path} value={change.before} tone="before" />
            <span className="text-muted">now</span>
            <Value path={change.path} value={change.after} tone="after" />
          </span>
        </li>
      ))}
    </ul>
  );
}
