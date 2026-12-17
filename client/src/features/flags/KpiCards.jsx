import { CountUp } from '../../components/motion/CountUp.jsx';
import { Button, Card, Skeleton } from '../../components/ui/index.js';
import { formatNumber } from '../../lib/format.js';

function Kpi({ label, value, suffix = '', loading, error, onRetry, tone }) {
  return (
    <Card className="flex flex-col gap-1 px-4 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="flex h-8 items-center">
        {loading ? (
          <Skeleton className="h-6 w-12" />
        ) : error ? (
          <span className="flex items-center gap-2 text-[13px] text-muted">
            Unavailable
            <Button size="sm" variant="ghost" onClick={onRetry} aria-label={`Retry ${label}`}>
              Retry
            </Button>
          </span>
        ) : (
          <span
            className={`text-2xl font-semibold tracking-tight tabular-nums ${tone ?? 'text-text'}`}
          >
            <CountUp value={value} format={(n) => formatNumber(n) + suffix} />
          </span>
        )}
      </dd>
    </Card>
  );
}

/**
 * The five numbers at the top of the dashboard. The first four come from the full flag list, the
 * last from recent audit events; each can load or fail on its own.
 * @param {{ flags: object, changes: object }} props `flags` and `changes` are { loading, error, retry, ...values }
 */
export function KpiCards({ flags, changes }) {
  const flagProps = { loading: flags.loading, error: flags.error, onRetry: flags.retry };
  return (
    <dl aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Kpi label="Total flags" value={flags.total} {...flagProps} />
      <Kpi label="On in production" value={flags.onInProduction} {...flagProps} tone="text-on-fg" />
      <Kpi
        label="Partial rollouts"
        value={flags.partialRollouts}
        {...flagProps}
        tone="text-partial-fg"
      />
      <Kpi label="Stale" value={flags.stale} {...flagProps} tone="text-stale-fg" />
      <Kpi
        label="Changes in 24h"
        value={changes.count}
        suffix={changes.capped ? '+' : ''}
        loading={changes.loading}
        error={changes.error}
        onRetry={changes.retry}
      />
    </dl>
  );
}
