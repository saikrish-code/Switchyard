import { Check, Minus, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo } from 'react';
import { cn } from '../../lib/cn.js';
import { useMotion } from '../../lib/motion.js';
import { formatNumber } from '../../lib/format.js';
import { parseTrace } from './parseTrace.js';
import { ReasonBadge } from './ReasonBadge.jsx';

const STEP_DELAY = 0.045; // seconds between steps: slow enough to follow the order, fast enough not to wait
const MAX_DELAYED = 14;

// Icons carry the meaning with words for screen readers; colour is only a second cue.
const KINDS = {
  pass: { Icon: Check, tone: 'bg-on/15 text-on-fg', word: 'Passed' },
  fail: { Icon: X, tone: 'bg-off/15 text-off-fg', word: 'Failed' },
  note: { Icon: Minus, tone: 'bg-raised text-muted', word: 'Note' },
  rollout: { Icon: Check, tone: 'bg-primary/15 text-accent', word: 'Rollout' },
};

/** Where a user's bucket landed on the 0 to 10,000 line, and which slice belongs to the variation served. */
function BucketBar({ rollout }) {
  const { bucket, total, start, end, variation } = rollout;
  const percent = (n) => `${(n / total) * 100}%`;
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <div
        role="img"
        aria-label={`Bucket ${bucket} of ${total}, inside ${start} to ${end - 1}, which is variation ${variation}`}
        className="relative h-2 rounded-full bg-raised"
      >
        <div
          className="absolute inset-y-0 rounded-full bg-primary/50"
          style={{ left: percent(start), width: `${((end - start) / total) * 100}%` }}
        />
        <div
          className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-text"
          style={{ left: percent(bucket) }}
        />
      </div>
      <p className="font-mono text-xs text-muted">
        bucket {formatNumber(bucket)} &middot; {variation} owns {formatNumber(start)} to{' '}
        {formatNumber(end - 1)} &middot;{' '}
        {bucket >= start && bucket < end
          ? `${formatNumber(bucket)} < ${formatNumber(end)}`
          : 'outside'}
      </p>
    </div>
  );
}

function Step({ step, index }) {
  const { base, reduced } = useMotion();
  const { Icon, tone, word } = KINDS[step.kind];
  return (
    <motion.li
      initial={reduced ? false : { opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ ...base, delay: reduced ? 0 : Math.min(index, MAX_DELAYED) * STEP_DELAY }}
      className={cn('flex gap-2.5', step.depth === 1 && 'ml-7 border-l border-border pl-3')}
    >
      <span
        aria-hidden="true"
        className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', tone)}
      >
        <Icon className="size-3" strokeWidth={3} />
      </span>
      <div className="min-w-0 flex-1 text-[13px] text-text">
        <span className="sr-only">{word}: </span>
        {step.rule && <span className="mr-1.5 text-xs text-muted">{step.rule}</span>}
        <span className="break-words">{step.text}</span>
        {step.rollout && <BucketBar rollout={step.rollout} />}
      </div>
    </motion.li>
  );
}

/**
 * Walks through how one flag was decided: each target, rule and clause with a check or a cross, the
 * rollout bucket when a percentage split decided it, and the final reason. It reads the evaluator's
 * own trace, so it can never describe something other than what really happened.
 * @param {{ result: { flagKey: string, variation: string | null, reason: string, errorCode?: string, trace: string[] } }} props
 */
export function ExplainTrace({ result }) {
  const steps = useMemo(() => parseTrace(result.trace), [result.trace]);
  const { base, reduced } = useMotion();

  return (
    <div className="flex flex-col gap-3">
      <ol aria-label={`How ${result.flagKey} was decided`} className="flex flex-col gap-2.5">
        {steps.map((step, index) => (
          <Step key={index} step={step} index={index} />
        ))}
      </ol>
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          ...base,
          delay: reduced ? 0 : Math.min(steps.length, MAX_DELAYED) * STEP_DELAY,
        }}
        className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-[13px]"
      >
        <span className="text-muted">Result</span>
        <code className="font-mono text-xs text-text">{result.variation ?? 'none'}</code>
        <ReasonBadge reason={result.reason} errorCode={result.errorCode} />
      </motion.div>
    </div>
  );
}
