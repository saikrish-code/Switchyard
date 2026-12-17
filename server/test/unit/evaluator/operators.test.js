import { describe, expect, it } from 'vitest';
import { matchClause, OPERATOR_NAMES } from '../../../src/evaluator/index.js';
import { clause } from './fixtures.js';

const matches = (operator, actual, values, negate = false) =>
  matchClause(clause('attr', operator, values, negate), { attr: actual }).matched;

describe('operator list', () => {
  it('is exactly the eleven operators in SPEC section 5, and has no regex operator', () => {
    expect([...OPERATOR_NAMES].sort()).toEqual(
      [
        'contains',
        'endsWith',
        'equals',
        'gt',
        'gte',
        'in',
        'lt',
        'lte',
        'notEquals',
        'notIn',
        'startsWith',
      ].sort(),
    );
  });
});

describe('each operator, without negate', () => {
  // [operator, attribute value, clause values, expected]
  it.each([
    // equals: strict, case-sensitive, no coercion
    ['equals', 'IN', ['IN'], true],
    ['equals', 'in', ['IN'], false],
    ['equals', 'US', ['IN'], false],
    ['equals', 5, [5], true],
    ['equals', 5.5, [5.5], true],
    ['equals', '5', [5], false],
    ['equals', 5, ['5'], false],
    ['equals', true, [true], true],
    ['equals', false, [false], true],
    ['equals', true, [1], false],
    ['equals', 0, [false], false],
    ['equals', '', [''], true],
    // notEquals
    ['notEquals', 'US', ['IN'], true],
    ['notEquals', 'IN', ['IN'], false],
    ['notEquals', '5', [5], true],
    ['notEquals', false, [true], true],
    // in
    ['in', 'b', ['a', 'b', 'c'], true],
    ['in', 'd', ['a', 'b', 'c'], false],
    ['in', 'B', ['a', 'b', 'c'], false],
    ['in', 2, [1, 2, 3], true],
    ['in', '2', [1, 2, 3], false],
    ['in', true, [false, true], true],
    ['in', 'x', ['x'], true],
    // notIn
    ['notIn', 'd', ['a', 'b', 'c'], true],
    ['notIn', 'a', ['a', 'b', 'c'], false],
    ['notIn', '2', [1, 2, 3], true],
    // contains: true when ANY value is a substring
    ['contains', 'ana@example.com', ['@example.com'], true],
    ['contains', 'ana@example.com', ['@other.com', 'ana'], true],
    ['contains', 'ana@example.com', ['@other.com', 'bob'], false],
    ['contains', 'ANA@EXAMPLE.COM', ['example'], false],
    ['contains', 'abc', [''], true],
    // startsWith
    ['startsWith', 'beta-user-1', ['beta-'], true],
    ['startsWith', 'user-beta-1', ['beta-'], false],
    ['startsWith', 'beta-user-1', ['alpha-', 'beta-'], true],
    ['startsWith', 'Beta-user', ['beta-'], false],
    // endsWith
    ['endsWith', 'ana@example.com', ['.com'], true],
    ['endsWith', 'ana@example.com', ['.org'], false],
    ['endsWith', 'ana@example.com', ['.org', '.com'], true],
    ['endsWith', 'ana@example.com', ['.COM'], false],
    // gt, gte, lt, lte: the bound is the single clause value
    ['gt', 6, [5], true],
    ['gt', 5, [5], false],
    ['gt', 4, [5], false],
    ['gte', 6, [5], true],
    ['gte', 5, [5], true],
    ['gte', 4, [5], false],
    ['lt', 4, [5], true],
    ['lt', 5, [5], false],
    ['lt', 6, [5], false],
    ['lte', 4, [5], true],
    ['lte', 5, [5], true],
    ['lte', 6, [5], false],
    ['gt', 0.5, [0.25], true],
    ['lt', -3, [-2], true],
    ['gte', 0, [0], true],
    ['lte', -0, [0], true],
    ['gt', 1e21, [1e20], true],
  ])('%s: attribute %j against %j -> %s', (operator, actual, values, expected) => {
    expect(matches(operator, actual, values)).toBe(expected);
  });
});

describe('negate', () => {
  it.each([
    ['equals', 'IN', ['IN'], false],
    ['equals', 'US', ['IN'], true],
    ['notEquals', 'US', ['IN'], false],
    ['notEquals', 'IN', ['IN'], true],
    ['in', 'a', ['a', 'b'], false],
    ['in', 'z', ['a', 'b'], true],
    ['notIn', 'z', ['a', 'b'], false],
    ['contains', 'abc', ['b'], false],
    ['contains', 'abc', ['z'], true],
    ['startsWith', 'abc', ['a'], false],
    ['endsWith', 'abc', ['z'], true],
    ['gt', 6, [5], false],
    ['gt', 5, [5], true],
    ['gte', 5, [5], false],
    ['lt', 5, [5], true],
    ['lte', 5, [5], false],
  ])(
    '%s with negate flips the result for %j against %j -> %s',
    (operator, actual, values, expected) => {
      expect(matches(operator, actual, values, true)).toBe(expected);
    },
  );

  it('treats only a real true as negate', () => {
    const odd = { attribute: 'attr', operator: 'equals', values: ['IN'], negate: 'yes' };

    expect(matchClause(odd, { attr: 'IN' }).matched).toBe(true);
  });

  it('treats a missing negate as false', () => {
    const noNegate = { attribute: 'attr', operator: 'equals', values: ['IN'] };

    expect(matchClause(noNegate, { attr: 'IN' }).matched).toBe(true);
  });
});

// The fail-safe rule from SPEC decision D8: a clause that cannot be evaluated never matches,
// with or without negate. "country is not IN" must not include users whose country is unknown.
describe('attributes that cannot be evaluated never match, with or without negate', () => {
  const validValues = {
    equals: ['x'],
    notEquals: ['x'],
    in: ['x'],
    notIn: ['x'],
    contains: ['x'],
    startsWith: ['x'],
    endsWith: ['x'],
    gt: [1],
    gte: [1],
    lt: [1],
    lte: [1],
  };
  const missingKinds = [
    ['absent', {}],
    ['undefined', { attr: undefined }],
    ['null', { attr: null }],
    ['an object', { attr: { nested: 'x' } }],
    ['an array', { attr: ['x'] }],
    ['an empty array', { attr: [] }],
    ['NaN', { attr: Number.NaN }],
    ['Infinity', { attr: Number.POSITIVE_INFINITY }],
    ['a function', { attr: () => 'x' }],
  ];
  const cases = OPERATOR_NAMES.flatMap((operator) =>
    missingKinds.flatMap(([kind, context]) =>
      [false, true].map((negate) => [operator, kind, negate, context]),
    ),
  );

  it.each(cases)(
    '%s with attribute %s (negate: %s) does not match',
    (operator, _kind, negate, context) => {
      const result = matchClause(clause('attr', operator, validValues[operator], negate), context);

      expect(result.matched).toBe(false);
      expect(result.invalid).toBeUndefined();
    },
  );

  it.each([['constructor'], ['toString'], ['__proto__'], ['hasOwnProperty']])(
    'reads only own properties, so %s is missing',
    (name) => {
      const result = matchClause(clause(name, 'notEquals', ['x'], true), {});

      expect(result.matched).toBe(false);
      expect(result.explanation).toMatch(/missing/);
    },
  );

  it('does read an own property that happens to be called "constructor"', () => {
    const context = JSON.parse('{"constructor": "IN"}');

    expect(matchClause(clause('constructor', 'equals', ['IN']), context).matched).toBe(true);
  });

  it('matches attribute names literally: a dot is not a path separator', () => {
    const context = { 'user.country': 'IN', user: { country: 'IN' } };

    expect(matchClause(clause('user.country', 'equals', ['IN']), context).matched).toBe(true);
    expect(matchClause(clause('user.city', 'equals', ['IN']), context).matched).toBe(false);
  });
});

describe('operators on an attribute type they do not support never match, with or without negate', () => {
  it.each([
    ['gt', 'a string', '6', [5]],
    ['gte', 'a string', '6', [5]],
    ['lt', 'a string', '4', [5]],
    ['lte', 'a string', '4', [5]],
    ['gt', 'a boolean', true, [0]],
    ['lte', 'a boolean', false, [0]],
    ['contains', 'a number', 123, ['2']],
    ['startsWith', 'a number', 123, ['1']],
    ['endsWith', 'a number', 123, ['3']],
    ['contains', 'a boolean', true, ['tr']],
    ['startsWith', 'a boolean', true, ['t']],
  ])('%s on %s', (operator, _kind, actual, values) => {
    expect(matches(operator, actual, values, false)).toBe(false);
    expect(matches(operator, actual, values, true)).toBe(false);
  });

  it('says why in the explanation', () => {
    const result = matchClause(clause('attr', 'gt', [5]), { attr: '6' });

    expect(result.explanation).toBe(
      'gt does not apply to a string attribute, so the clause does not match',
    );
  });
});

describe('malformed clauses are reported, never thrown', () => {
  const context = { attr: 'x', n: 5 };

  it.each([
    ['null', null, /not an object/],
    ['undefined', undefined, /not an object/],
    ['a string', 'attr equals x', /not an object/],
    ['an array', [], /not an object/],
    ['no attribute', { operator: 'equals', values: ['x'] }, /no attribute name/],
    [
      'an empty attribute',
      { attribute: '', operator: 'equals', values: ['x'] },
      /no attribute name/,
    ],
    [
      'a non-string attribute',
      { attribute: 7, operator: 'equals', values: ['x'] },
      /no attribute name/,
    ],
    ['no operator', { attribute: 'attr', values: ['x'] }, /unknown operator/],
    [
      'an unknown operator',
      { attribute: 'attr', operator: 'matches', values: ['x'] },
      /unknown operator "matches"/,
    ],
    [
      'the regex operator',
      { attribute: 'attr', operator: 'regex', values: ['.*'] },
      /unknown operator "regex"/,
    ],
    [
      'an inherited operator name',
      { attribute: 'attr', operator: 'constructor', values: ['x'] },
      /unknown operator/,
    ],
    [
      'an inherited operator name (toString)',
      { attribute: 'attr', operator: 'toString', values: ['x'] },
      /unknown operator/,
    ],
    [
      'values that are not a list',
      { attribute: 'attr', operator: 'equals', values: 'x' },
      /not a list/,
    ],
    ['missing values', { attribute: 'attr', operator: 'equals' }, /not a list/],
    [
      'equals with no values',
      { attribute: 'attr', operator: 'equals', values: [] },
      /exactly one value/,
    ],
    [
      'equals with two values',
      { attribute: 'attr', operator: 'equals', values: ['x', 'y'] },
      /exactly one value/,
    ],
    ['gt with two values', { attribute: 'n', operator: 'gt', values: [1, 2] }, /exactly one value/],
    ['in with no values', { attribute: 'attr', operator: 'in', values: [] }, /at least one value/],
    [
      'contains with no values',
      { attribute: 'attr', operator: 'contains', values: [] },
      /at least one value/,
    ],
    ['gt with a string bound', { attribute: 'n', operator: 'gt', values: ['5'] }, /wrong type/],
    [
      'gt with an infinite bound',
      { attribute: 'n', operator: 'gt', values: [Number.POSITIVE_INFINITY] },
      /wrong type/,
    ],
    [
      'contains with a number',
      { attribute: 'attr', operator: 'contains', values: [5] },
      /wrong type/,
    ],
    [
      'equals with an object',
      { attribute: 'attr', operator: 'equals', values: [{}] },
      /wrong type/,
    ],
    [
      'in with a null value',
      { attribute: 'attr', operator: 'in', values: ['a', null] },
      /wrong type/,
    ],
  ])('%s', (_label, malformed, message) => {
    const result = matchClause(malformed, context);

    expect(result).toEqual({
      matched: false,
      invalid: true,
      explanation: expect.stringMatching(message),
    });
  });
});

describe('explanations for the trace', () => {
  it('shows the attribute, its value, the operator and the outcome', () => {
    const result = matchClause(clause('country', 'in', ['IN', 'US']), { country: 'IN' });

    expect(result.explanation).toBe('attribute "country" is "IN"; in ["IN", "US"]: matches');
  });

  it('marks a negated clause', () => {
    const result = matchClause(clause('country', 'in', ['IN', 'US'], true), { country: 'IN' });

    expect(result.explanation).toBe(
      'attribute "country" is "IN"; in ["IN", "US"] (negated): does not match',
    );
  });

  it('names a missing attribute', () => {
    expect(matchClause(clause('age', 'gt', [18]), {}).explanation).toBe(
      'attribute "age" is missing, so the clause does not match',
    );
  });

  it('names an attribute that is not a simple value', () => {
    expect(matchClause(clause('plan', 'equals', ['pro']), { plan: { id: 1 } }).explanation).toBe(
      'attribute "plan" is not a string, number or boolean, so the clause does not match',
    );
  });

  it('keeps a long value list and a long attribute value short', () => {
    const values = Array.from({ length: 100 }, (_, i) => `value-${i}`);
    const result = matchClause(clause('plan', 'in', values), { plan: 'x'.repeat(500) });

    expect(result.explanation.length).toBeLessThan(200);
    expect(result.explanation).toContain('… 95 more');
  });
});
