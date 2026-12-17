import { cn } from '../../lib/cn.js';
import { Select } from '../../components/ui/index.js';
import { serveAsRollout, serveAsVariation } from './configModel.js';
import { RolloutEditor } from './RolloutEditor.jsx';

const MODES = [
  ['variation', 'Serve a variation'],
  ['rollout', 'Percentage rollout'],
];

/**
 * What a rule (or the default rule) hands out: one variation to everyone, or a percentage split.
 * @param {{ serve: object, onChange: (serve: object) => void, variationKeys: string[], name: string, errors: Record<string, string>, path: string, readOnly?: boolean }} props
 * `path` is the serve's path in the config ("fallthrough", "rules.0.serve"), to find its errors.
 */
export function ServeEditor({
  serve,
  onChange,
  variationKeys,
  name,
  errors,
  path,
  readOnly = false,
}) {
  const mode = serve.rollout ? 'rollout' : 'variation';

  function chooseMode(next) {
    if (next === mode) return;
    onChange(next === 'rollout' ? serveAsRollout(serve, variationKeys) : serveAsVariation(serve));
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label={`${name}: what to serve`}
        className="inline-flex w-fit rounded-md border border-border-strong bg-surface p-0.5"
      >
        {MODES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            disabled={readOnly}
            onClick={() => chooseMode(value)}
            className={cn(
              'h-6 rounded px-2.5 text-xs font-medium transition-colors duration-150 disabled:pointer-events-none',
              mode === value
                ? 'bg-primary/15 text-accent'
                : 'text-muted hover:bg-raised hover:text-text',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'variation' ? (
        <Select
          aria-label={`${name}: variation to serve`}
          wrapperClassName="max-w-xs"
          value={serve.variation}
          disabled={readOnly}
          error={errors[`${path}.variation`]}
          onChange={(event) => onChange({ variation: event.target.value })}
        >
          {variationKeys.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </Select>
      ) : (
        <RolloutEditor
          name={name}
          rollout={serve.rollout}
          readOnly={readOnly}
          error={errors[`${path}.rollout`]}
          onChange={(rollout) => onChange({ rollout })}
        />
      )}
    </div>
  );
}
