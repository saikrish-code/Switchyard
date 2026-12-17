import { useHealth } from '../api/health.js';

function describe({ isPending, isError, data }) {
  if (isPending) return { label: 'Checking the API…', tone: 'text-muted' };
  if (isError) return { label: 'API unreachable', tone: 'text-off-fg' };
  if (data.status === 'ok') return { label: `API ok · database ${data.db}`, tone: 'text-on-fg' };
  return { label: `API degraded · database ${data.db}`, tone: 'text-partial-fg' };
}

// Placeholder until the real pages exist (SPEC section 10). It proves the dev proxy works.
export function HealthPage() {
  const health = useHealth();
  const { label, tone } = describe(health);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center gap-2 p-6">
      <h1 className="text-3xl font-semibold text-text">Switchyard</h1>
      <p role="status" className={tone}>
        {label}
      </p>
    </main>
  );
}
