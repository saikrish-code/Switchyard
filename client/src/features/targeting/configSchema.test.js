import { describe, expect, it } from 'vitest';
import { normalize } from './configModel.js';
import { validateConfig } from './configSchema.js';

const VARIATIONS = ['on', 'off'];

const valid = (overrides = {}) => ({
  offVariation: 'off',
  targets: [],
  rules: [],
  fallthrough: { variation: 'on' },
  ...overrides,
});

const clause = (overrides = {}) => ({
  attribute: 'country',
  operator: 'equals',
  values: ['IN'],
  negate: false,
  ...overrides,
});

const ruleWith = (clauses, serve = { variation: 'on' }) => ({ description: '', clauses, serve });

const errorsFor = (state) => validateConfig(normalize(state), VARIATIONS);

describe('validateConfig', () => {
  it('accepts a valid config', () => {
    expect(errorsFor(valid())).toEqual({});
  });

  it('maps a problem to the server-style path of the field', () => {
    const errors = errorsFor(valid({ rules: [ruleWith([clause(), clause({ attribute: '' })])] }));
    expect(Object.keys(errors)).toEqual(['rules.0.clauses.1.attribute']);
    expect(errors['rules.0.clauses.1.attribute']).toBe('Attribute is required.');
  });

  it('requires a value, and exactly one for a single-value operator', () => {
    expect(errorsFor(valid({ rules: [ruleWith([clause({ values: [] })])] }))).toHaveProperty(
      'rules.0.clauses.0.values',
    );
    expect(
      errorsFor(valid({ rules: [ruleWith([clause({ values: ['IN', 'US'] })])] })),
    ).toHaveProperty('rules.0.clauses.0.values');
  });

  it('requires numbers for numeric operators', () => {
    const errors = errorsFor(
      valid({ rules: [ruleWith([clause({ operator: 'gt', values: ['ten'] })])] }),
    );
    expect(Object.keys(errors).some((path) => path.startsWith('rules.0.clauses.0.values'))).toBe(
      true,
    );
  });

  it('requires text for text operators', () => {
    const errors = errorsFor(
      valid({ rules: [ruleWith([clause({ operator: 'contains', values: [5] })])] }),
    );
    expect(Object.keys(errors).some((path) => path.startsWith('rules.0.clauses.0.values'))).toBe(
      true,
    );
  });

  it('says a rollout must add up to 100%, in percent', () => {
    const errors = errorsFor(
      valid({
        fallthrough: {
          rollout: [
            { variation: 'on', weight: 3000 },
            { variation: 'off', weight: 3000 },
          ],
        },
      }),
    );
    expect(errors['fallthrough.rollout']).toBe(
      'Percentages must add up to 100% (they add up to 60%).',
    );
  });

  it('rejects a key in two target lists, naming the later list', () => {
    const errors = errorsFor(
      valid({
        targets: [
          { variation: 'on', values: ['u1'] },
          { variation: 'off', values: ['u1'] },
        ],
      }),
    );
    expect(Object.keys(errors).some((path) => path.startsWith('targets.'))).toBe(true);
  });

  it('rejects a variation the flag does not have', () => {
    const errors = errorsFor(valid({ fallthrough: { variation: 'ghost' } }));
    expect(errors['fallthrough.variation']).toBe('Variation "ghost" does not exist on this flag.');
  });

  it('limits a rule description to 200 characters', () => {
    const rule = { ...ruleWith([clause()]), description: 'x'.repeat(201) };
    expect(errorsFor(valid({ rules: [rule] }))).toHaveProperty('rules.0.description');
  });
});
