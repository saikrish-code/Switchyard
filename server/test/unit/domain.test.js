import { describe, expect, it } from 'vitest';
import {
  missingVariationDetails,
  toConfigState,
  variationReferences,
} from '../../src/domain/configState.js';
import { diffStates } from '../../src/domain/diff.js';
import { toFlagState, variationsInUse } from '../../src/domain/flagState.js';
import { expectedLifetimeDays } from '../../src/domain/lifecycle.js';
import { rolloutPercent } from '../../src/domain/rollout.js';
import { computeStaleness, variationsServedBy } from '../../src/domain/staleness.js';
import { variationValueProblem } from '../../src/domain/variationValue.js';

describe('diffStates', () => {
  it.each([
    ['nothing changed', { a: 1, b: [1, 2] }, { a: 1, b: [1, 2] }, []],
    [
      'a changed value',
      { enabled: false },
      { enabled: true },
      [{ path: 'enabled', before: false, after: true }],
    ],
    [
      'a nested value',
      { fallthrough: { rollout: [{ variation: 'on', weight: 1000 }] } },
      { fallthrough: { rollout: [{ variation: 'on', weight: 2500 }] } },
      [{ path: 'fallthrough.rollout.0.weight', before: 1000, after: 2500 }],
    ],
    [
      'a value added to a list',
      { targets: [{ variation: 'on', values: ['ana'] }] },
      { targets: [{ variation: 'on', values: ['ana', 'bob'] }] },
      [{ path: 'targets.0.values.1', before: null, after: 'bob' }],
    ],
    [
      'a value removed from a list',
      { values: ['a', 'b', 'c'] },
      { values: ['a', 'b'] },
      [{ path: 'values.2', before: 'c', after: null }],
    ],
    [
      'a whole rule added, as one change',
      { rules: [] },
      { rules: [{ id: 'r1', clauses: [] }] },
      [{ path: 'rules.0', before: null, after: { id: 'r1', clauses: [] } }],
    ],
    [
      'a whole rule removed, as one change',
      { rules: [{ id: 'r1' }] },
      { rules: [] },
      [{ path: 'rules.0', before: { id: 'r1' }, after: null }],
    ],
    [
      'a key added and a key removed',
      { old: 1 },
      { fresh: 2 },
      [
        { path: 'old', before: 1, after: null },
        { path: 'fresh', before: null, after: 2 },
      ],
    ],
    ['a type change', { x: '5' }, { x: 5 }, [{ path: 'x', before: '5', after: 5 }]],
    [
      'an object replaced by a value',
      { x: { y: 1 } },
      { x: 2 },
      [{ path: 'x', before: { y: 1 }, after: 2 }],
    ],
    [
      'a list replaced by a value',
      { x: [1] },
      { x: 'one' },
      [{ path: 'x', before: [1], after: 'one' }],
    ],
    ['null versus a value', { x: null }, { x: 'a' }, [{ path: 'x', before: null, after: 'a' }]],
    ['two primitives at the root', 1, 2, [{ path: '', before: 1, after: 2 }]],
  ])('reports %s', (_label, before, after, expected) => {
    expect(diffStates(before, after)).toEqual(expected);
  });

  it('ignores the order of object keys', () => {
    expect(diffStates({ a: 1, b: 2 }, { b: 2, a: 1 })).toEqual([]);
  });

  it('reports every change when several things change at once', () => {
    const before = { enabled: false, offVariation: 'off', rules: [{ description: 'a' }] };
    const after = { enabled: true, offVariation: 'off', rules: [{ description: 'b' }] };

    expect(diffStates(before, after).map((change) => change.path)).toEqual([
      'enabled',
      'rules.0.description',
    ]);
  });

  it('does not change its inputs', () => {
    const before = Object.freeze({ list: Object.freeze([1]) });
    const after = Object.freeze({ list: Object.freeze([2]) });

    expect(() => diffStates(before, after)).not.toThrow();
  });
});

describe('expectedLifetimeDays', () => {
  it.each([
    ['release', 40],
    ['experiment', 90],
    ['ops', 7],
    ['kill-switch', null],
    ['unknown', null],
  ])('%s -> %s', (lifecycle, expected) => {
    expect(expectedLifetimeDays(lifecycle)).toBe(expected);
  });
});

const NOW = new Date('2026-06-30T12:00:00Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const off = (offVariation = 'false') => ({
  enabled: false,
  offVariation,
  targets: [],
  rules: [],
  fallthrough: { variation: 'true' },
});
const on = (overrides = {}) => ({
  enabled: true,
  offVariation: 'false',
  targets: [],
  rules: [],
  fallthrough: { variation: 'true' },
  ...overrides,
});
const flag = (overrides = {}) => ({
  lifecycle: 'release',
  archivedAt: null,
  lastConfigChangeAt: daysAgo(1),
  createdAt: daysAgo(1),
  ...overrides,
});
// Two environments that serve different things, so only the lifetime rule can make a flag stale.
const varied = [off('false'), on()];

describe('variationsServedBy', () => {
  it.each([
    ['a disabled config serves only its off variation', off('false'), ['false']],
    ['an enabled config with a fixed fallthrough', on(), ['true']],
    [
      'an enabled config with targets, rules and a fallthrough',
      on({ targets: [{ variation: 'x', values: ['a'] }], rules: [{ serve: { variation: 'y' } }] }),
      ['x', 'y', 'true'],
    ],
    [
      'a target with no keys never fires',
      on({ targets: [{ variation: 'x', values: [] }] }),
      ['true'],
    ],
    [
      'a rollout lists each variation with weight',
      on({
        fallthrough: {
          rollout: [
            { variation: 'a', weight: 4000 },
            { variation: 'b', weight: 6000 },
          ],
        },
      }),
      ['a', 'b'],
    ],
    [
      'a rollout ignores weight 0',
      on({
        fallthrough: {
          rollout: [
            { variation: 'a', weight: 0 },
            { variation: 'b', weight: 10000 },
          ],
        },
      }),
      ['b'],
    ],
    [
      'missing lists count as empty',
      { enabled: true, offVariation: 'f', fallthrough: { variation: 't' } },
      ['t'],
    ],
  ])('%s', (_label, config, expected) => {
    expect(variationsServedBy(config)).toEqual(expected);
  });
});

describe('computeStaleness', () => {
  describe('LIFETIME_EXCEEDED: strictly more than the expected lifetime without a config change', () => {
    it.each([
      ['release', 40, false],
      ['release', 41, true],
      ['experiment', 90, false],
      ['experiment', 91, true],
      ['ops', 7, false],
      ['ops', 8, true],
    ])('a %s flag unchanged for %i days: stale = %s', (lifecycle, days, stale) => {
      const result = computeStaleness(
        flag({ lifecycle, lastConfigChangeAt: daysAgo(days) }),
        varied,
        NOW,
      );

      expect(result.stale).toBe(stale);
      expect(result.reasons).toEqual(stale ? ['LIFETIME_EXCEEDED'] : []);
    });

    it('is measured from the creation date when the config never changed', () => {
      const result = computeStaleness(
        flag({ lastConfigChangeAt: undefined, createdAt: daysAgo(100) }),
        varied,
        NOW,
      );

      expect(result.reasons).toEqual(['LIFETIME_EXCEEDED']);
    });
  });

  it('never marks a kill switch stale, however old and however constant', () => {
    const killSwitch = flag({ lifecycle: 'kill-switch', lastConfigChangeAt: daysAgo(1000) });

    expect(computeStaleness(killSwitch, [off(), off()], NOW)).toEqual({
      stale: false,
      reasons: [],
    });
  });

  it('never marks an archived flag stale', () => {
    const archived = flag({ archivedAt: daysAgo(2), lastConfigChangeAt: daysAgo(1000) });

    expect(computeStaleness(archived, [off(), off()], NOW)).toEqual({ stale: false, reasons: [] });
  });

  describe('SINGLE_VARIATION: every environment serves the same one variation for 14 days or more', () => {
    const everywhereFalse = [off('false'), off('false')];

    it.each([
      [13.9, false],
      [14, true],
      [30, true],
    ])('both environments off for %d days: stale = %s', (days, stale) => {
      const result = computeStaleness(
        flag({ lifecycle: 'experiment', lastConfigChangeAt: daysAgo(days) }),
        everywhereFalse,
        NOW,
      );

      expect(result.reasons).toEqual(stale ? ['SINGLE_VARIATION'] : []);
    });

    it('does not apply when the environments serve different variations', () => {
      const result = computeStaleness(
        flag({ lifecycle: 'experiment', lastConfigChangeAt: daysAgo(30) }),
        [off('false'), on()],
        NOW,
      );

      expect(result.stale).toBe(false);
    });

    it('does not apply when one environment serves two variations through a rule', () => {
      const withRule = on({
        fallthrough: { variation: 'true' },
        rules: [{ serve: { variation: 'false' } }],
      });

      const result = computeStaleness(
        flag({ lifecycle: 'experiment', lastConfigChangeAt: daysAgo(30) }),
        [withRule],
        NOW,
      );

      expect(result.stale).toBe(false);
    });

    it('counts a rollout with one non-zero weight as serving that variation', () => {
      const fixedRollout = on({
        fallthrough: {
          rollout: [
            { variation: 'true', weight: 10000 },
            { variation: 'false', weight: 0 },
          ],
        },
      });

      const result = computeStaleness(
        flag({ lifecycle: 'experiment', lastConfigChangeAt: daysAgo(30) }),
        [fixedRollout, fixedRollout],
        NOW,
      );

      expect(result.reasons).toEqual(['SINGLE_VARIATION']);
    });

    it('needs at least one config to say anything', () => {
      expect(
        computeStaleness(
          flag({ lifecycle: 'experiment', lastConfigChangeAt: daysAgo(30) }),
          [],
          NOW,
        ).stale,
      ).toBe(false);
    });
  });

  it('reports both reasons together', () => {
    const result = computeStaleness(
      flag({ lifecycle: 'ops', lastConfigChangeAt: daysAgo(30) }),
      [off(), off()],
      NOW,
    );

    expect(result).toEqual({ stale: true, reasons: ['LIFETIME_EXCEEDED', 'SINGLE_VARIATION'] });
  });
});

describe('config state helpers', () => {
  const config = {
    _id: 'x',
    version: 3,
    salt: 'secret',
    enabled: true,
    offVariation: 'off',
    targets: [{ variation: 'a', values: ['ana'] }],
    rules: [
      {
        id: 'r1',
        serve: {
          rollout: [
            { variation: 'a', weight: 5000 },
            { variation: 'b', weight: 5000 },
          ],
        },
      },
    ],
    fallthrough: { variation: 'c' },
  };

  it('toConfigState keeps only the editable fields and detaches them from the source', () => {
    const state = toConfigState(config);

    expect(Object.keys(state).sort()).toEqual([
      'enabled',
      'fallthrough',
      'offVariation',
      'rules',
      'targets',
    ]);
    state.targets[0].values.push('bob');
    expect(config.targets[0].values).toEqual(['ana']);
  });

  it('variationReferences lists every place a variation is named, with its path', () => {
    expect(variationReferences(config)).toEqual([
      { path: 'offVariation', variation: 'off' },
      { path: 'targets.0.variation', variation: 'a' },
      { path: 'rules.0.serve.rollout.0.variation', variation: 'a' },
      { path: 'rules.0.serve.rollout.1.variation', variation: 'b' },
      { path: 'fallthrough.variation', variation: 'c' },
    ]);
  });

  it('missingVariationDetails names each reference to a variation the flag lacks', () => {
    expect(missingVariationDetails(config, new Set(['off', 'a', 'c']))).toEqual([
      {
        path: 'rules.0.serve.rollout.1.variation',
        message: 'Variation "b" does not exist on this flag.',
      },
    ]);
    expect(missingVariationDetails(config, new Set(['off', 'a', 'b', 'c']))).toEqual([]);
  });

  it('variationsInUse reports usage per environment', () => {
    const details = variationsInUse(new Set(['a']), [
      { environmentKey: 'development', state: config },
      {
        environmentKey: 'production',
        state: { ...config, targets: [], rules: [], offVariation: 'off' },
      },
    ]);

    expect(details.map((detail) => detail.path)).toEqual([
      'development.targets.0.variation',
      'development.rules.0.serve.rollout.0.variation',
    ]);
  });
});

describe('toFlagState', () => {
  it('records the editable fields, with archived as a boolean', () => {
    const state = toFlagState({
      name: 'N',
      description: undefined,
      tags: ['a'],
      lifecycle: 'ops',
      variations: [{ key: 'on', value: true, _id: 'ignored' }],
      archivedAt: new Date(),
    });

    expect(state).toEqual({
      name: 'N',
      description: '',
      tags: ['a'],
      lifecycle: 'ops',
      variations: [{ key: 'on', value: true }],
      archived: true,
    });
    expect(
      toFlagState({ name: 'N', tags: [], lifecycle: 'ops', variations: [], archivedAt: null })
        .archived,
    ).toBe(false);
  });
});

describe('variationValueProblem', () => {
  it.each([
    ['boolean', true, null],
    ['boolean', false, null],
    ['boolean', 'true', 'Must be true or false.'],
    ['boolean', 1, 'Must be true or false.'],
    ['string', '', null],
    ['string', 'abc', null],
    ['string', 'x'.repeat(4096), null],
    ['string', 'x'.repeat(4097), 'Must be at most 4096 characters.'],
    ['string', 5, 'Must be a string.'],
    ['number', 0, null],
    ['number', -1.5, null],
    ['number', '5', 'Must be a finite number.'],
    ['number', Number.NaN, 'Must be a finite number.'],
    ['number', Number.POSITIVE_INFINITY, 'Must be a finite number.'],
    ['json', {}, null],
    ['json', [], null],
    ['json', { a: { b: [1, { c: 2 }] } }, null],
    ['json', 'text', 'Must be a JSON object or array.'],
    ['json', null, 'Must be a JSON object or array.'],
    ['json', 5, 'Must be a JSON object or array.'],
    ['json', { $set: 1 }, 'Keys starting with "$" are not allowed.'],
    ['json', { a: { $where: 1 } }, 'Keys starting with "$" are not allowed.'],
    ['json', [{ $ne: 1 }], 'Keys starting with "$" are not allowed.'],
    ['json', { text: 'x'.repeat(9000) }, 'Must be at most 8192 bytes of JSON.'],
    ['mystery', 1, 'Unknown flag type.'],
  ])('%s value %j -> %s', (type, value, expected) => {
    expect(variationValueProblem(type, value)).toBe(expected);
  });

  it('measures JSON size in UTF-8 bytes, not characters', () => {
    const justUnder = { t: 'é'.repeat(4000) }; // 8000 characters but 8000+ bytes with the key and quotes
    const over = { t: 'é'.repeat(4100) }; // under 8192 characters, over 8192 bytes

    expect(variationValueProblem('json', justUnder)).toBeNull();
    expect(variationValueProblem('json', over)).toMatch(/at most 8192 bytes/);
  });
});

describe('rolloutPercent', () => {
  const config = (overrides) => ({
    enabled: true,
    offVariation: 'false',
    fallthrough: { variation: 'true' },
    ...overrides,
  });
  const rollout = (...entries) => ({
    rollout: entries.map(([variation, weight]) => ({ variation, weight })),
  });

  it.each([
    ['null when disabled', config({ enabled: false }), null],
    ['100 when the fallthrough serves a non-off variation', config(), 100],
    [
      '0 when the fallthrough serves the off variation',
      config({ fallthrough: { variation: 'false' } }),
      0,
    ],
    [
      'the share not served the off variation',
      config({ fallthrough: rollout(['true', 2500], ['false', 7500]) }),
      25,
    ],
    [
      '100 for a rollout that never serves the off variation',
      config({ fallthrough: rollout(['true', 10000], ['false', 0]) }),
      100,
    ],
    [
      '0 for a rollout that only serves the off variation',
      config({ fallthrough: rollout(['true', 0], ['false', 10000]) }),
      0,
    ],
    [
      'two decimals of precision',
      config({ fallthrough: rollout(['true', 1], ['false', 9999]) }),
      0.01,
    ],
    [
      'the sum over several variations',
      config({
        offVariation: 'control',
        fallthrough: rollout(['a', 2000], ['b', 3000], ['control', 5000]),
      }),
      50,
    ],
  ])('is %s', (_label, input, expected) => {
    expect(rolloutPercent(input)).toBe(expected);
  });

  it('ignores targets and rules: they are exceptions to the default', () => {
    const withRules = config({
      targets: [{ variation: 'true', values: ['a'] }],
      rules: [{}],
      fallthrough: { variation: 'false' },
    });

    expect(rolloutPercent(withRules)).toBe(0);
  });
});
