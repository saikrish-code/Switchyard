import { describe, expect, it } from 'vitest';
import { describePath, diffStates, formatDiffValue } from './diff.js';

describe('diffStates', () => {
  it('lists changed leaves with dotted paths', () => {
    expect(
      diffStates(
        { offVariation: 'a', rules: [{ serve: { variation: 'x' } }] },
        { offVariation: 'b', rules: [{ serve: { variation: 'x' } }] },
      ),
    ).toEqual([{ path: 'offVariation', before: 'a', after: 'b' }]);
  });

  it('reports an added array element with null for "absent"', () => {
    expect(diffStates({ targets: [] }, { targets: [{ variation: 'on' }] })).toEqual([
      { path: 'targets.0', before: null, after: { variation: 'on' } },
    ]);
  });

  it('returns nothing for equal states', () => {
    expect(diffStates({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toEqual([]);
  });
});

describe('describePath', () => {
  const states = [
    { rules: [{ description: 'India' }], targets: [{ variation: 'on' }] },
    { rules: [{ description: 'India' }], targets: [{ variation: 'on' }] },
  ];

  it('names fields in plain words', () => {
    expect(describePath('enabled')).toBe('Enabled');
    expect(describePath('offVariation')).toBe('Off variation');
  });

  it('counts rules and clauses from 1 and uses the rule description', () => {
    expect(describePath('rules.0.clauses.1.values.2', states)).toBe(
      'Rule 1 (India), clause 2: value 3',
    );
    expect(describePath('rules.3.serve.variation')).toBe('Rule 4: serves');
  });

  it('names a target list by its variation', () => {
    expect(describePath('targets.0.values.1', states)).toBe('Targets for on, key 2');
  });

  it('describes the default rule rollout weights', () => {
    expect(describePath('fallthrough.rollout.1.weight')).toBe(
      'Default rule: rollout, entry 2, weight',
    );
  });
});

describe('formatDiffValue', () => {
  it('shows weights as percentages and strings quoted', () => {
    expect(formatDiffValue('fallthrough.rollout.0.weight', 3333)).toBe('33.33%');
    expect(formatDiffValue('offVariation', 'off')).toBe('"off"');
    expect(formatDiffValue('x', null)).toBeNull();
  });
});
