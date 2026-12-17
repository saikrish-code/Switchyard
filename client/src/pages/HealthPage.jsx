import { useHealth } from '../api/health.js';

function describe({ isPending, isError, data }) {
  if (isPending) return { label: 'Checking the API…', tone: 'text-slate-500' };
  if (isError) return { label: 'API unreachable', tone: 'text-red-600' };
  if (data.status === 'ok')
    return { label: `API ok · database ${data.db}`, tone: 'text-green-700' };
  return { label: `API degraded · database ${data.db}`, tone: 'text-amber-700' };
}

// Placeholder until the real pages exist (SPEC section 10). It proves the dev proxy works.
export function HealthPage() {
  const health = useHealth();
  const { label, tone } = describe(health);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-2 p-6">
      <h1 className="text-3xl font-semibold">Switchyard</h1>
      <p role="status" className={tone}>
        {label}
      </p>
    </main>
  );
}
