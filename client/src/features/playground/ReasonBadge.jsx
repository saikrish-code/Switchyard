import { Badge } from '../../components/ui/index.js';

// Each reason is a different kind of outcome, so each gets its own colour and its own words.
const REASONS = {
  TARGETING_MATCH: {
    tone: 'on',
    label: 'Targeting match',
    hint: 'An individual target or a rule picked this.',
  },
  SPLIT: { tone: 'primary', label: 'Rollout split', hint: 'A percentage rollout picked this.' },
  DEFAULT: {
    tone: 'neutral',
    label: 'Default rule',
    hint: 'No target or rule matched, so the default rule applied.',
  },
  DISABLED: {
    tone: 'partial',
    label: 'Disabled',
    hint: 'The flag is off here, so it served its off variation.',
  },
  ERROR: { tone: 'off', label: 'Error', hint: 'The flag could not be evaluated.' },
};

/** The final reason of an evaluation, as a badge with a plain-words title. */
export function ReasonBadge({ reason, errorCode }) {
  const { tone, label, hint } = REASONS[reason] ?? { tone: 'neutral', label: reason, hint: '' };
  return (
    <Badge tone={tone} title={hint}>
      {label}
      {errorCode && <span className="font-mono font-normal opacity-80">{errorCode}</span>}
    </Badge>
  );
}
