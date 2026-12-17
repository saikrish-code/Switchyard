import { createHash } from 'node:crypto';
import { evaluate, TOTAL_WEIGHT } from '../evaluator/index.js';

// Rollout simulation (SPEC section 7). It runs the real evaluator over synthetic users, so the
// answer is what production would do, not a second implementation that could drift.

/** Chi-square critical values for p = 0.05, by degrees of freedom. A flag has at most 20 variations. */
const CRITICAL_VALUE = Object.freeze({
  1: 3.841,
  2: 5.991,
  3: 7.815,
  4: 9.488,
  5: 11.07,
  6: 12.592,
  7: 14.067,
  8: 15.507,
  9: 16.919,
  10: 18.307,
  11: 19.675,
  12: 21.026,
  13: 22.362,
  14: 23.685,
  15: 24.996,
  16: 26.296,
  17: 27.587,
  18: 28.869,
  19: 30.144,
});

const MIN_EXPECTED_COUNT = 5; // below this the chi-square approximation is not meaningful

const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places;

/**
 * UUID-shaped and derived from SHA-256 of the index, so the same request always gives the same answer
 * and the keys are well mixed. Sequential keys such as user-1, user-2 are correlated under FNV-1a (D11).
 */
export function syntheticTargetingKey(index) {
  const hex = createHash('sha256').update(`switchyard-simulation:${index}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

/**
 * Goodness of fit of the observed counts against the weights.
 * @param {{ count: number, weight: number }[]} entries
 * @returns {object | null} null when fewer than two variations can be served: nothing to test
 */
export function chiSquareTest(entries, sampleSize) {
  const served = entries.filter((entry) => entry.weight > 0);
  if (served.length < 2) return null;

  let statistic = 0;
  let reliable = true;
  for (const { count, weight } of served) {
    const expected = (sampleSize * weight) / TOTAL_WEIGHT;
    statistic += (count - expected) ** 2 / expected;
    if (expected < MIN_EXPECTED_COUNT) reliable = false;
  }

  const degreesOfFreedom = served.length - 1;
  const criticalValue = CRITICAL_VALUE[degreesOfFreedom];
  return {
    statistic: round(statistic, 3),
    degreesOfFreedom,
    criticalValue,
    withinExpected: statistic <= criticalValue,
    reliable,
  };
}

/**
 * @param {object} input
 * @param {{ key: string, variations: { key: string, value: unknown }[] }} input.flag
 * @param {string} input.salt the saved config's salt, so buckets match production
 * @param {{ variation: string, weight: number }[]} input.rollout checked by the caller
 * @param {number} input.sampleSize
 */
export function simulateRollout({ flag, salt, rollout, sampleSize }) {
  const simulatedFlag = { key: flag.key, archived: false, variations: flag.variations };
  const config = {
    enabled: true,
    offVariation: flag.variations[0].key,
    targets: [],
    rules: [],
    fallthrough: { rollout },
    salt,
  };

  const counts = new Map(rollout.map((entry) => [entry.variation, 0]));
  for (let index = 0; index < sampleSize; index += 1) {
    const result = evaluate(simulatedFlag, config, { targetingKey: syntheticTargetingKey(index) });
    if (!counts.has(result.variation)) {
      throw new Error(
        `Simulation got ${result.reason} ${result.errorCode ?? ''} from the evaluator`,
      );
    }
    counts.set(result.variation, counts.get(result.variation) + 1);
  }

  const entries = rollout.map(({ variation, weight }) => ({
    variation,
    weight,
    count: counts.get(variation),
  }));
  return {
    sampleSize,
    results: entries.map(({ variation, weight, count }) => ({
      variation,
      targetPercent: weight / 100,
      actualPercent: round((count / sampleSize) * 100, 2),
      count,
    })),
    chiSquare: chiSquareTest(entries, sampleSize),
  };
}
