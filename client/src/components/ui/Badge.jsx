import { cn } from '../../lib/cn.js';

// Tinted background with the -fg text shade: that pairing is what clears AA in both themes.
const TONES = {
  neutral: 'bg-raised text-muted',
  primary: 'bg-primary/15 text-accent',
  on: 'bg-on/15 text-on-fg',
  partial: 'bg-partial/15 text-partial-fg',
  off: 'bg-off/15 text-off-fg',
  stale: 'bg-stale/15 text-stale-fg',
};

const DOTS = {
  neutral: 'bg-muted',
  primary: 'bg-primary',
  on: 'bg-on',
  partial: 'bg-partial',
  off: 'bg-off',
  stale: 'bg-stale',
};

const BASE =
  'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap';

/** A small label. Use StatusPill when the label states the state of a flag. */
export function Badge({ tone = 'neutral', className, children, ...props }) {
  return (
    <span className={cn(BASE, TONES[tone], className)} {...props}>
      {children}
    </span>
  );
}

const STATUS = {
  on: { tone: 'on', label: 'On' },
  partial: { tone: 'partial', label: 'Partial rollout' },
  off: { tone: 'off', label: 'Off' },
  stale: { tone: 'stale', label: 'Stale' },
};

/**
 * The state of a flag: on, partially rolled out, off or stale. The dot and the words carry the
 * meaning as well as the colour, so it reads for people who cannot tell the colours apart.
 */
export function StatusPill({ status, children, className }) {
  const { tone, label } = STATUS[status];
  return (
    <span className={cn(BASE, TONES[tone], className)}>
      <span aria-hidden="true" className={cn('size-1.5 rounded-full', DOTS[tone])} />
      {children ?? label}
    </span>
  );
}
