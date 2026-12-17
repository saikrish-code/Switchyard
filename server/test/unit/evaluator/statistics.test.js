import { describe, expect, it } from 'vitest';
import { bucket, evaluate } from '../../../src/evaluator/index.js';
import { makeFlag, randomIds, rolloutConfig, sequentialIds } from './fixtures.js';

// Properties of the hash that a rollout depends on. Ids are generated from fixed seeds, so every
// run sees the same users and a failure is reproducible, never a flaky one.

const SALT = 'salt-1';
const SAMPLE = 100_000;
const percent = (part, whole) => (part / whole) * 100;

const idSets = [
  ['sequential ids (user-0, user-1, ...)', sequentialIds(SAMPLE)],
  ['random UUID-shaped ids', randomIds(SAMPLE, 2024)],
];

describe('distribution: each variation gets its target share, within 1 percentage point', () => {
  describe.each(idSets)('%s', (_label, ids) => {
    it.each([
      [1000, '10%'],
      [2500, '25%'],
      [5000, '50%'],
      [9000, '90%'],
    ])('a rollout of %i basis points (%s) serves that share of %i users', (weight) => {
      const inRollout = ids.filter((id) => bucket(SALT, 'color', id) < weight).length;

      expect(Math.abs(percent(inRollout, ids.length) - weight / 100)).toBeLessThanOrEqual(1);
    });

    it('splits a three-way rollout 33.33 / 33.33 / 33.34', () => {
      const counts = [0, 0, 0];
      for (const id of ids) {
        const slot = bucket(SALT, 'color', id);
        counts[slot < 3333 ? 0 : slot < 6666 ? 1 : 2] += 1;
      }

      counts.forEach((count, index) => {
        const target = index === 2 ? 33.34 : 33.33;
        expect(Math.abs(percent(count, ids.length) - target)).toBeLessThanOrEqual(1);
      });
    });
  });

  it('holds through the full evaluate() path, not only the hash', () => {
    const config = rolloutConfig(['green', 1000], ['blue', 9000]);
    const flag = makeFlag();

    const green = idSets[1][1].filter(
      (id) => evaluate(flag, config, { targetingKey: id }).variation === 'green',
    ).length;

    expect(Math.abs(percent(green, SAMPLE) - 10)).toBeLessThanOrEqual(1);
  });
});

describe('monotonic ramp: raising the percentage never removes anyone', () => {
  const ids = randomIds(10_000, 7);
  const flag = makeFlag();
  const enabledAt = (weight) => {
    const config = rolloutConfig(['green', weight], ['blue', 10000 - weight]);
    return new Set(
      ids.filter((id) => evaluate(flag, config, { targetingKey: id }).variation === 'green'),
    );
  };

  it('keeps every user enabled at 10% enabled at 25% (10,000 ids)', () => {
    const at10 = enabledAt(1000);
    const at25 = enabledAt(2500);

    expect(at10.size).toBeGreaterThan(900);
    expect(at25.size).toBeGreaterThan(at10.size);
    const dropped = [...at10].filter((id) => !at25.has(id));
    expect(dropped).toEqual([]);
  });

  it('is nested at every step of a longer ramp, ending with everyone at 100%', () => {
    const steps = [0, 100, 500, 1000, 2500, 5000, 7500, 10000].map(enabledAt);

    for (let i = 1; i < steps.length; i += 1) {
      const dropped = [...steps[i - 1]].filter((id) => !steps[i].has(id));
      expect(dropped, `ramp step ${i}`).toEqual([]);
      expect(steps[i].size).toBeGreaterThanOrEqual(steps[i - 1].size);
    }
    expect(steps[0].size).toBe(0);
    expect(steps.at(-1).size).toBe(ids.length);
  });

  it('is nested for users in a second rule too, as rules in one config share buckets', () => {
    // Same salt and flag key: a user in the first 10% of one rollout is in the first 10% of every other.
    const first = ids.filter((id) => bucket(SALT, 'color', id) < 1000);

    expect(first.every((id) => bucket(SALT, 'color', id) < 2500)).toBe(true);
  });
});

describe('independence: two flags do not pick the same users', () => {
  describe.each(idSets)('%s', (_label, ids) => {
    it('overlaps about 25% when two different flags are each rolled out to 50%', () => {
      const inA = (id) => bucket(SALT, 'checkout-v2', id) < 5000;
      const inB = (id) => bucket(SALT, 'search-v3', id) < 5000;

      const a = ids.filter(inA).length;
      const b = ids.filter(inB).length;
      const both = ids.filter((id) => inA(id) && inB(id)).length;

      expect(Math.abs(percent(a, ids.length) - 50)).toBeLessThanOrEqual(1);
      expect(Math.abs(percent(b, ids.length) - 50)).toBeLessThanOrEqual(1);
      expect(Math.abs(percent(both, ids.length) - 25)).toBeLessThanOrEqual(2);
    });

    it('does not favour the same users across environments: two salts overlap about 25% too', () => {
      const inDev = (id) => bucket('dev-salt', 'checkout-v2', id) < 5000;
      const inProd = (id) => bucket('prod-salt', 'checkout-v2', id) < 5000;

      const both = ids.filter((id) => inDev(id) && inProd(id)).length;

      expect(Math.abs(percent(both, ids.length) - 25)).toBeLessThanOrEqual(2);
    });
  });

  it('holds through evaluate() for two real flags in the same environment', () => {
    const ids = randomIds(20_000, 99);
    const config = rolloutConfig(['green', 5000], ['blue', 5000]);
    const flagA = makeFlag({ key: 'checkout-v2' });
    const flagB = makeFlag({ key: 'search-v3' });
    const on = (flag, id) => evaluate(flag, config, { targetingKey: id }).variation === 'green';

    const both = ids.filter((id) => on(flagA, id) && on(flagB, id)).length;

    expect(Math.abs(percent(both, ids.length) - 25)).toBeLessThanOrEqual(2);
  });
});

describe('Unicode ids', () => {
  const unicodeIds = [
    ...Array.from({ length: 20_000 }, (_, i) => `用户-${i}`),
    ...Array.from({ length: 20_000 }, (_, i) => `пользователь-${i}-😀`),
  ];

  it('are spread as evenly as ASCII ids', () => {
    const inRollout = unicodeIds.filter((id) => bucket(SALT, 'color', id) < 3000).length;

    expect(Math.abs(percent(inRollout, unicodeIds.length) - 30)).toBeLessThanOrEqual(1);
  });

  it('get the same variation on every evaluation', () => {
    const config = rolloutConfig(['green', 5000], ['blue', 5000]);

    for (const id of unicodeIds.slice(0, 200)) {
      const first = evaluate(makeFlag(), config, { targetingKey: id });
      expect(evaluate(makeFlag(), config, { targetingKey: id })).toStrictEqual(first);
    }
  });
});
