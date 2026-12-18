import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ExplainTrace } from './ExplainTrace.jsx';

const result = (overrides) => ({
  flagKey: 'new-checkout',
  value: true,
  variation: 'true',
  reason: 'DEFAULT',
  trace: ['Evaluating flag "new-checkout".', 'Result: variation "true" (DEFAULT).'],
  ...overrides,
});

const steps = () => screen.getByRole('list', { name: 'How new-checkout was decided' });

describe('ExplainTrace', () => {
  it('shows the rollout bucket, which slice the variation owns, and the Rollout split reason', () => {
    render(
      <ExplainTrace
        result={result({
          reason: 'SPLIT',
          trace: [
            'Evaluating flag "new-checkout".',
            'The flag is enabled.',
            'Rollout: targetingKey "user-1" is in bucket 5459 of 10000, which belongs to variation "true" (buckets 5000 to 5999).',
            'Result: variation "true" (SPLIT).',
          ],
        })}
      />,
    );

    expect(
      within(steps()).getByRole('img', {
        name: 'Bucket 5459 of 10000, inside 5000 to 5999, which is variation "true"',
      }),
    ).toBeInTheDocument();
    expect(within(steps()).getByText(/bucket 5,459/)).toHaveTextContent('5,459 < 6,000');
    expect(screen.getByText('Rollout split')).toBeInTheDocument();
    expect(screen.getByText('true', { selector: 'code' })).toBeInTheDocument();
  });

  it('marks a matched target as passed and a missed one as failed', () => {
    render(
      <ExplainTrace
        result={result({
          reason: 'TARGETING_MATCH',
          trace: [
            'The flag is enabled.',
            'targetingKey "vip-1" is an individual target for variation "vip".',
            'Result: variation "vip" (TARGETING_MATCH).',
          ],
          variation: 'vip',
        })}
      />,
    );

    expect(within(steps()).getAllByText(/^Passed:/)).toHaveLength(2);
    expect(screen.getByText('Targeting match')).toBeInTheDocument();
  });

  it('shows each clause under its rule, and a rule that did not match as failed', () => {
    render(
      <ExplainTrace
        result={result({
          trace: [
            'The flag is enabled.',
            'Rule 1 (India), clause 1: attribute "country" is "US"; equals ["IN"]: does not match.',
            'Rule 1 (India) does not match.',
            'No target or rule applies, so the fallthrough is used.',
            'Result: variation "true" (DEFAULT).',
          ],
        })}
      />,
    );

    expect(within(steps()).getAllByText(/^Failed:/)).toHaveLength(2);
    expect(within(steps()).getAllByText('Rule 1 (India)').length).toBeGreaterThan(0);
    expect(screen.getByText('Default rule')).toBeInTheDocument();
  });

  it('says a disabled flag was disabled', () => {
    render(
      <ExplainTrace
        result={result({
          reason: 'DISABLED',
          variation: 'false',
          trace: [
            'The flag is disabled, so it serves the off variation.',
            'Result: variation "false" (DISABLED).',
          ],
        })}
      />,
    );

    expect(within(steps()).getByText(/^Failed:/)).toBeInTheDocument();
    expect(screen.getByText('Disabled')).toBeInTheDocument();
  });

  it('shows an error reason with its code, and "none" when nothing was served', () => {
    render(
      <ExplainTrace
        result={result({
          reason: 'ERROR',
          errorCode: 'FLAG_NOT_FOUND',
          variation: null,
          trace: ['The flag does not exist.'],
        })}
      />,
    );

    expect(screen.getByText('FLAG_NOT_FOUND')).toBeInTheDocument();
    expect(screen.getByText('none')).toBeInTheDocument();
    expect(within(steps()).getByText(/^Failed:/)).toBeInTheDocument();
  });

  it('keeps a line it does not recognise instead of dropping it', () => {
    render(<ExplainTrace result={result({ trace: ['Something the server added later.'] })} />);

    expect(within(steps()).getByText('Something the server added later')).toBeInTheDocument();
  });
});
