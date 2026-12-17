import { useEnvironments } from '../../api/projects.js';
import { isProduction, useActiveEnvironment } from '../../app/ActiveEnvironment.jsx';
import { cn } from '../../lib/cn.js';

const LABELS = { development: 'Development', production: 'Production' };

/**
 * Chooses the environment the rest of the UI is about. Production is red whenever it is the one
 * chosen, so nobody edits it thinking it is development. The environments come from the project,
 * so a third one would appear here without a change.
 */
export function EnvSwitcher({ projectId }) {
  const { data: environments } = useEnvironments(projectId);
  const { environment, setEnvironment } = useActiveEnvironment();
  const keys = environments?.map((item) => item.key) ?? ['development', 'production'];

  return (
    <div
      role="group"
      aria-label="Environment"
      className="inline-flex rounded-md border border-border-strong bg-surface p-0.5"
    >
      {keys.map((key) => {
        const selected = key === environment;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={selected}
            onClick={() => setEnvironment(key)}
            className={cn(
              'h-6 rounded px-2.5 text-xs font-medium transition-colors duration-150',
              selected
                ? isProduction(key)
                  ? 'bg-off/15 text-off-fg'
                  : 'bg-primary/15 text-accent'
                : 'text-muted hover:bg-raised hover:text-text',
            )}
          >
            {LABELS[key] ?? key}
          </button>
        );
      })}
    </div>
  );
}
