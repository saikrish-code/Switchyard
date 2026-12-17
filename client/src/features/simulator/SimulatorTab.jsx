import { FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { useFlagConfig, useSimulate } from '../../api/flags.js';
import { useActiveEnvironment } from '../../app/ActiveEnvironment.jsx';
import { ErrorState } from '../../components/ErrorState.jsx';
import { Button, Card, EmptyState, Input, Skeleton } from '../../components/ui/index.js';
import { formatNumber } from '../../lib/format.js';
import { completeRollout, equalShares } from '../targeting/rollout.js';
import { RolloutEditor } from '../targeting/RolloutEditor.jsx';
import { swatch } from '../targeting/RolloutBar.jsx';
import { cn } from '../../lib/cn.js';

const MIN_SAMPLE = 100;
const MAX_SAMPLE = 50000;
const DEFAULT_SAMPLE = 10000;

// Start from what the environment does now, so the first run shows the real rollout.
function startingRollout(config, variationKeys) {
  if (config.fallthrough.rollout) return completeRollout(config.fallthrough.rollout, variationKeys);
  const shares = equalShares(10000, variationKeys.length);
  return variationKeys.map((variation, index) => ({ variation, weight: shares[index] }));
}

function sampleProblem(text) {
  const n = Number(text);
  if (text.trim() === '' || !Number.isInteger(n)) return 'Enter a whole number.';
  if (n < MIN_SAMPLE || n > MAX_SAMPLE)
    return `Use between ${formatNumber(MIN_SAMPLE)} and ${formatNumber(MAX_SAMPLE)}.`;
  return null;
}

function Verdict({ chiSquare }) {
  if (chiSquare === null) {
    return (
      <p className="text-[13px] text-muted">
        Only one variation gets traffic, so there is nothing to test for fairness.
      </p>
    );
  }
  const { statistic, degreesOfFreedom, criticalValue, withinExpected, reliable } = chiSquare;
  return (
    <div className="flex flex-col gap-1.5 text-[13px]">
      <p className="text-text">
        <strong className="font-semibold">
          {withinExpected ? 'Within expected random variation.' : 'Outside the expected range.'}
        </strong>{' '}
        Chi-square {statistic} with {degreesOfFreedom} degree{degreesOfFreedom === 1 ? '' : 's'} of
        freedom; the limit at 95% is {criticalValue}.
      </p>
      <p className="text-muted">
        A perfectly fair split still lands outside the range about 1 run in 20, so one miss is not
        proof of a problem: run it again with a bigger sample.
      </p>
      {!reliable && (
        <p className="text-partial-fg">
          Some groups expect fewer than 5 users, so this test is not meaningful at this size. Use a
          larger sample.
        </p>
      )}
    </div>
  );
}

function Results({ result }) {
  return (
    <section aria-label="Simulation result" className="flex flex-col gap-4">
      <p className="text-[13px] text-muted">
        {formatNumber(result.sampleSize)} synthetic users bucketed with the same hash production
        uses. The bars compare the share you asked for with the share that landed.
      </p>
      <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Target against actual share per variation</caption>
          <thead>
            <tr className="text-xs text-muted">
              <th scope="col" className="px-3 py-2.5 font-medium">
                Variation
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Target
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Actual
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Users
              </th>
              <th scope="col" className="w-1/2 px-3 py-2.5 font-medium">
                <span className="sr-only">Chart</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {result.results.map((row, index) => (
              <tr key={row.variation} className="border-t border-border">
                <th scope="row" className="px-3 py-2.5 text-left font-normal">
                  <code className="font-mono text-xs text-text">{row.variation}</code>
                </th>
                <td className="px-3 py-2.5 text-[13px] tabular-nums">{row.targetPercent}%</td>
                <td className="px-3 py-2.5 text-[13px] tabular-nums">{row.actualPercent}%</td>
                <td className="px-3 py-2.5 text-[13px] text-muted tabular-nums">
                  {formatNumber(row.count)}
                </td>
                <td className="px-3 py-2.5">
                  <div aria-hidden="true" className="flex flex-col gap-1">
                    <div className="h-1.5 rounded-full bg-raised">
                      <div
                        style={{ width: `${row.targetPercent}%` }}
                        className="h-full rounded-full bg-muted/60"
                      />
                    </div>
                    <div className="h-1.5 rounded-full bg-raised">
                      <div
                        style={{ width: `${row.actualPercent}%` }}
                        className={cn('h-full rounded-full', swatch(index))}
                      />
                    </div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p aria-hidden="true" className="flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded-full bg-muted/60" /> target
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded-full bg-primary" /> actual
        </span>
      </p>
      <Verdict chiSquare={result.chiSquare} />
    </section>
  );
}

function SimulatorForm({ projectId, flag, environmentKey, config }) {
  const variationKeys = flag.variations.map((variation) => variation.key);
  const [rollout, setRollout] = useState(() => startingRollout(config, variationKeys));
  const [sample, setSample] = useState(String(DEFAULT_SAMPLE));
  const [showProblem, setShowProblem] = useState(false);
  const simulate = useSimulate(projectId, flag.key);
  const problem = sampleProblem(sample);

  function run(event) {
    event.preventDefault();
    if (problem) return setShowProblem(true);
    simulate.mutate({
      environmentKey,
      rollout: rollout.filter((entry) => entry.weight > 0),
      sampleSize: Number(sample),
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-4">
        <form noValidate onSubmit={run} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold text-text">Try a rollout before you save it</h3>
            <p className="text-[13px] text-muted">
              Set the percentages, then run. Nothing is saved: this only measures how a split would
              land using the salt of {environmentKey}.
            </p>
          </div>
          <RolloutEditor name="Simulation" rollout={rollout} onChange={setRollout} />
          <Input
            label="Sample size"
            type="number"
            inputMode="numeric"
            wrapperClassName="w-48"
            hint={`${formatNumber(MIN_SAMPLE)} to ${formatNumber(MAX_SAMPLE)} synthetic users.`}
            value={sample}
            error={showProblem ? problem : undefined}
            onChange={(event) => setSample(event.target.value)}
          />
          {simulate.error && (
            <p
              role="alert"
              className="rounded-md border border-off/40 bg-off/10 px-3 py-2 text-[13px] text-off-fg"
            >
              {simulate.error.message}
            </p>
          )}
          <Button type="submit" variant="primary" className="w-fit" loading={simulate.isPending}>
            <FlaskConical aria-hidden="true" className="size-4" />
            Run simulation
          </Button>
        </form>
      </Card>
      {simulate.data && <Results result={simulate.data} />}
    </div>
  );
}

/** Tests how a percentage split lands on many synthetic users, against what was asked for. */
export function SimulatorTab({ projectId, flag }) {
  const { environment } = useActiveEnvironment();
  const {
    data: config,
    isPending,
    error,
    refetch,
  } = useFlagConfig(projectId, flag.key, environment);

  if (isPending) {
    return (
      <div aria-busy="true" aria-label="Loading simulator">
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error)
    return <ErrorState error={error} onRetry={refetch} title="Could not load this configuration" />;
  if (flag.variations.length < 2) {
    return (
      <EmptyState
        title="Nothing to simulate"
        description="A rollout needs at least two variations."
      />
    );
  }
  // Keyed, so a different environment or a newer config starts a fresh simulation from its own rollout.
  return (
    <SimulatorForm
      key={`${environment}:${config.version}`}
      projectId={projectId}
      flag={flag}
      environmentKey={environment}
      config={config}
    />
  );
}
