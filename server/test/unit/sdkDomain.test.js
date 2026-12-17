import { describe, expect, it } from 'vitest';
import { canonicalJson } from '../../src/domain/canonicalJson.js';
import { compileEnvironment, payloadEtag } from '../../src/domain/compile.js';
import {
  chiSquareTest,
  simulateRollout,
  syntheticTargetingKey,
} from '../../src/domain/simulation.js';
import { etagMatches } from '../../src/lib/etag.js';
import { bearerToken } from '../../src/middleware/sdkAuth.js';

describe('canonicalJson', () => {
  it.each([
    [
      'sorts keys at every depth',
      { b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } },
      '{"a":{"c":null,"d":[1,{"y":2,"z":1}]},"b":1}',
    ],
    ['keeps array order', [3, 1, 2], '[3,1,2]'],
    ['writes primitives like JSON', ['a"b', 1.5, true, null], '["a\\"b",1.5,true,null]'],
    ['drops undefined properties', { a: undefined, b: 1 }, '{"b":1}'],
    ['writes an empty object and array', { a: {}, b: [] }, '{"a":{},"b":[]}'],
    ['handles a top-level undefined', undefined, 'null'],
  ])('%s', (_label, value, expected) => {
    expect(canonicalJson(value)).toBe(expected);
  });

  it('gives equal text for objects that differ only in key order', () => {
    expect(canonicalJson({ a: 1, b: { c: 1, d: 2 } })).toBe(
      canonicalJson({ b: { d: 2, c: 1 }, a: 1 }),
    );
  });
});

const flagDoc = (key, overrides = {}) => ({
  _id: `id-${key}`,
  key,
  type: 'boolean',
  archivedAt: null,
  description: 'private notes',
  createdAt: new Date(),
  variations: [
    { key: 'true', value: true },
    { key: 'false', value: false },
  ],
  ...overrides,
});
const configDoc = (flag, overrides = {}) => ({
  _id: 'config-id',
  flagId: flag._id,
  enabled: true,
  offVariation: 'false',
  targets: [{ variation: 'true', values: ['ana'] }],
  rules: [
    {
      id: 'rule-id',
      description: 'India',
      clauses: [{ attribute: 'country', operator: 'equals', values: ['IN'] }],
      serve: { variation: 'true' },
    },
  ],
  fallthrough: {
    rollout: [
      { variation: 'true', weight: 1000 },
      { variation: 'false', weight: 9000 },
    ],
  },
  salt: 'salt-1',
  version: 7,
  updatedBy: 'user-id',
  updatedAt: new Date(),
  ...overrides,
});

describe('compileEnvironment', () => {
  const beta = flagDoc('beta');
  const alpha = flagDoc('alpha');
  const compile = (flags, configs, options) =>
    compileEnvironment('production', flags, configs, options);

  it('lists flags sorted by key, whatever order they came in', () => {
    const payload = compile([beta, alpha], [configDoc(beta), configDoc(alpha)]);

    expect(payload.environment).toBe('production');
    expect(payload.flags.map((flag) => flag.key)).toEqual(['alpha', 'beta']);
  });

  it('contains exactly what evaluation needs, with no descriptions, actors or timestamps', () => {
    const [flag] = compile([alpha], [configDoc(alpha)]).flags;

    expect(flag).toEqual({
      key: 'alpha',
      type: 'boolean',
      archived: false,
      variations: [
        { key: 'true', value: true },
        { key: 'false', value: false },
      ],
      config: {
        enabled: true,
        offVariation: 'false',
        targets: [{ variation: 'true', values: ['ana'] }],
        rules: [
          {
            clauses: [{ attribute: 'country', operator: 'equals', values: ['IN'], negate: false }],
            serve: { variation: 'true' },
          },
        ],
        fallthrough: {
          rollout: [
            { variation: 'true', weight: 1000 },
            { variation: 'false', weight: 9000 },
          ],
        },
        salt: 'salt-1',
        version: 7,
      },
    });
    expect(JSON.stringify(flag)).not.toMatch(/private notes|India|user-id|updatedAt|createdAt/);
  });

  it('can include rule descriptions for the playground trace', () => {
    const [flag] = compile([alpha], [configDoc(alpha)], { withDescriptions: true }).flags;

    expect(flag.config.rules[0].description).toBe('India');
  });

  it('keeps archived flags, marked archived', () => {
    const archived = flagDoc('old', { archivedAt: new Date() });

    expect(compile([archived], [configDoc(archived)]).flags[0].archived).toBe(true);
  });

  it("uses config null when the environment has no config for a flag, and ignores other flags' configs", () => {
    const payload = compile([alpha, beta], [configDoc(beta)]);

    expect(payload.flags.find((flag) => flag.key === 'alpha').config).toBeNull();
    expect(payload.flags.find((flag) => flag.key === 'beta').config).not.toBeNull();
  });

  it('copies fixed serves without a rollout field', () => {
    const fixed = configDoc(alpha, { fallthrough: { variation: 'false' } });

    expect(compile([alpha], [fixed]).flags[0].config.fallthrough).toEqual({ variation: 'false' });
  });
});

describe('payloadEtag', () => {
  const payload = { environment: 'production', flags: [{ key: 'a', config: { version: 1 } }] };

  it('is a quoted strong ETag of 64 hex characters', () => {
    expect(payloadEtag(payload)).toMatch(/^"[0-9a-f]{64}"$/);
  });

  it('is the same for equal content, whatever the key order', () => {
    const reordered = { flags: [{ config: { version: 1 }, key: 'a' }], environment: 'production' };

    expect(payloadEtag(reordered)).toBe(payloadEtag(payload));
  });

  it.each([
    ['a version', { ...payload, flags: [{ key: 'a', config: { version: 2 } }] }],
    ['a flag key', { ...payload, flags: [{ key: 'b', config: { version: 1 } }] }],
    ['the environment', { ...payload, environment: 'development' }],
    [
      'an added flag',
      { ...payload, flags: [...payload.flags, { key: 'c', config: { version: 1 } }] },
    ],
  ])('changes when %s changes', (_label, other) => {
    expect(payloadEtag(other)).not.toBe(payloadEtag(payload));
  });
});

describe('etagMatches', () => {
  const etag = '"abc"';

  it.each([
    ['an exact match', '"abc"', true],
    ['a weakened copy, which proxies may send', 'W/"abc"', true],
    ['one of several', '"x", "abc"', true],
    ['one of several, weak', 'W/"x",W/"abc"', true],
    ['a wildcard', '*', true],
    ['a different tag', '"abd"', false],
    ['an unquoted tag', 'abc', false],
    ['an empty header', '', false],
    ['no header', undefined, false],
  ])('%s', (_label, header, expected) => {
    expect(etagMatches(header, etag)).toBe(expected);
  });

  it('matches when the stored ETag is weak', () => {
    expect(etagMatches('"abc"', 'W/"abc"')).toBe(true);
  });
});

describe('bearerToken', () => {
  it.each([
    ['Bearer sy_prod_abc', 'sy_prod_abc'],
    ['bearer sy_prod_abc', 'sy_prod_abc'],
    ['BEARER   sy_prod_abc', 'sy_prod_abc'],
    ['Basic sy_prod_abc', null],
    ['Bearer', null],
    ['Bearer ', null],
    ['Bearer two tokens', null],
    ['sy_prod_abc', null],
    ['', null],
    [undefined, null],
  ])('%j -> %j', (header, expected) => {
    expect(bearerToken(header)).toBe(expected);
  });
});

describe('syntheticTargetingKey', () => {
  it('is a UUID-shaped string', () => {
    expect(syntheticTargetingKey(0)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('is deterministic and different for every index', () => {
    expect(syntheticTargetingKey(41)).toBe(syntheticTargetingKey(41));
    expect(new Set(Array.from({ length: 2000 }, (_, i) => syntheticTargetingKey(i))).size).toBe(
      2000,
    );
  });

  it('is not a sequential key such as user-1 (decision D11)', () => {
    expect(syntheticTargetingKey(1)).not.toMatch(/user|^\d+$/);
  });
});

describe('chiSquareTest', () => {
  const entries = (...pairs) => pairs.map(([count, weight]) => ({ count, weight }));

  it('is zero when the counts match the weights exactly', () => {
    expect(chiSquareTest(entries([1000, 1000], [9000, 9000]), 10000)).toEqual({
      statistic: 0,
      degreesOfFreedom: 1,
      criticalValue: 3.841,
      withinExpected: true,
      reliable: true,
    });
  });

  it('computes sum((observed - expected)^2 / expected)', () => {
    // 10% / 90% of 10000 -> expected 1000 and 9000. Observed 1100 / 8900:
    // 100^2/1000 + 100^2/9000 = 10 + 1.111 = 11.111
    const result = chiSquareTest(entries([1100, 1000], [8900, 9000]), 10000);

    expect(result.statistic).toBe(11.111);
    expect(result.withinExpected).toBe(false);
  });

  it('uses the table for the number of variations served: 3 variations -> 2 degrees of freedom', () => {
    const result = chiSquareTest(entries([3333, 3333], [3333, 3333], [3334, 3334]), 10000);

    expect(result).toMatchObject({
      degreesOfFreedom: 2,
      criticalValue: 5.991,
      withinExpected: true,
    });
  });

  it('ignores zero-weight variations when it counts degrees of freedom', () => {
    const result = chiSquareTest(entries([0, 0], [500, 5000], [500, 5000]), 1000);

    expect(result.degreesOfFreedom).toBe(1);
  });

  it('returns null when fewer than two variations can be served', () => {
    expect(chiSquareTest(entries([1000, 10000], [0, 0]), 1000)).toBeNull();
    expect(chiSquareTest(entries([1000, 10000]), 1000)).toBeNull();
  });

  it('is not reliable when any expected count is below 5', () => {
    // 1% of 400 = 4 expected.
    expect(chiSquareTest(entries([4, 100], [396, 9900]), 400).reliable).toBe(false);
    // 1% of 500 = 5 expected: exactly enough.
    expect(chiSquareTest(entries([5, 100], [495, 9900]), 500).reliable).toBe(true);
  });

  it('has a critical value for the most variations a flag can serve (20)', () => {
    const twenty = Array.from({ length: 20 }, () => ({ count: 50, weight: 500 }));

    expect(chiSquareTest(twenty, 1000).criticalValue).toBe(30.144);
  });
});

describe('simulateRollout', () => {
  const flag = {
    key: 'checkout',
    variations: [
      { key: 'on', value: true },
      { key: 'off', value: false },
    ],
  };
  const run = (overrides = {}) =>
    simulateRollout({
      flag,
      salt: 'salt-a',
      rollout: [
        { variation: 'on', weight: 1000 },
        { variation: 'off', weight: 9000 },
      ],
      sampleSize: 10000,
      ...overrides,
    });

  it('reports target and actual percent and a count per variation, in rollout order', () => {
    const result = run();

    expect(result.sampleSize).toBe(10000);
    expect(result.results.map((entry) => entry.variation)).toEqual(['on', 'off']);
    expect(result.results.map((entry) => entry.targetPercent)).toEqual([10, 90]);
    expect(result.results[0].count + result.results[1].count).toBe(10000);
    expect(result.results[0].actualPercent).toBe(result.results[0].count / 100);
  });

  it('lands within a percentage point of the target at 10,000 samples', () => {
    const [on, off] = run().results;

    expect(Math.abs(on.actualPercent - 10)).toBeLessThan(1);
    expect(Math.abs(off.actualPercent - 90)).toBeLessThan(1);
  });

  it('passes the chi-square test for a fair hash at 50,000 samples', () => {
    const { chiSquare } = run({ sampleSize: 50000 });

    expect(chiSquare).toMatchObject({ degreesOfFreedom: 1, criticalValue: 3.841, reliable: true });
    expect(chiSquare.withinExpected).toBe(true);
  });

  it('is deterministic', () => {
    expect(run()).toEqual(run());
  });

  it('uses the salt: another salt puts the same users in different buckets', () => {
    expect(run({ salt: 'salt-b' }).results[0].count).not.toBe(run().results[0].count);
  });

  it('serves everyone the same variation at 100% and 0%', () => {
    const all = run({
      rollout: [
        { variation: 'on', weight: 10000 },
        { variation: 'off', weight: 0 },
      ],
    });

    expect(all.results.map((entry) => entry.count)).toEqual([10000, 0]);
    expect(all.chiSquare).toBeNull();
  });

  it('handles a split of three or more', () => {
    const three = { ...flag, variations: [...flag.variations, { key: 'mid', value: null }] };
    const result = run({
      flag: three,
      rollout: [
        { variation: 'on', weight: 2500 },
        { variation: 'mid', weight: 2500 },
        { variation: 'off', weight: 5000 },
      ],
    });

    expect(result.chiSquare.degreesOfFreedom).toBe(2);
    expect(result.results.map((entry) => Math.round(entry.actualPercent))).toEqual([25, 25, 50]);
  });

  it('throws when the evaluator rejects the rollout, which callers must prevent', () => {
    expect(() => run({ rollout: [{ variation: 'missing', weight: 10000 }] })).toThrow(
      /INVALID_CONFIG/,
    );
  });
});
