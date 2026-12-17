import { bucket } from '../../../src/evaluator/index.js';

// Builders for evaluator tests. Each call returns fresh objects, so a test can never leak state to another.

export const makeFlag = (overrides = {}) => ({
  key: 'color',
  type: 'string',
  archived: false,
  variations: [
    { key: 'red', value: '#f00' },
    { key: 'green', value: '#0f0' },
    { key: 'blue', value: '#00f' },
  ],
  ...overrides,
});

export const makeConfig = (overrides = {}) => ({
  enabled: true,
  offVariation: 'red',
  targets: [],
  rules: [],
  fallthrough: { variation: 'green' },
  salt: 'salt-1',
  version: 1,
  ...overrides,
});

export const clause = (attribute, operator, values, negate = false) => ({
  attribute,
  operator,
  values,
  negate,
});

export const rule = (clauses, serve, description = '') => ({
  id: `rule-${description || 'x'}`,
  description,
  clauses,
  serve,
});

/** split(['green', 1000], ['red', 9000]) -> a rollout serve in basis points. */
export const split = (...entries) => ({
  rollout: entries.map(([variation, weight]) => ({ variation, weight })),
});

/** A flag with one boolean-style config, enough for tests that only care about the rollout. */
export const rolloutConfig = (...entries) => makeConfig({ fallthrough: split(...entries) });

export function deepFreeze(value) {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/**
 * Finds a targeting key that lands in exactly `target` for this salt and flag, to test boundaries end to end.
 * Bounded, so a broken hash fails the test instead of hanging the run: every bucket is hit about once in 10,000 tries.
 */
export function keyInBucket(salt, flagKey, target) {
  const MAX_TRIES = 2_000_000;
  for (let i = 0; i < MAX_TRIES; i += 1) {
    const key = `probe-${i}`;
    if (bucket(salt, flagKey, key) === target) return key;
  }
  throw new Error(`no key found for bucket ${target} in ${MAX_TRIES} tries`);
}

/** Small seeded generator (mulberry32): statistical tests need many ids, and must give the same ids every run. */
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** UUID-shaped ids from a seeded generator. */
export function randomIds(count, seed) {
  const random = seededRandom(seed);
  const hex = (length) =>
    Array.from({ length }, () => Math.floor(random() * 16).toString(16)).join('');
  return Array.from({ length: count }, () => `${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}`);
}

export const sequentialIds = (count) => Array.from({ length: count }, (_, i) => `user-${i}`);
