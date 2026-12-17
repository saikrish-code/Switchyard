// Percentage rollouts: a stable hash turns "salt + flag + user" into a bucket from 0 to 9999.

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const utf8 = new TextEncoder();

/** Weights are basis points: 10000 means 100%, 1000 means 10%. */
export const TOTAL_WEIGHT = 10000;

/**
 * FNV-1a, 32 bit, over the UTF-8 bytes of the text. Written by hand so the result is identical on every
 * server and in any future SDK: a library could change its algorithm, and every user would change bucket.
 * `Math.imul` multiplies as 32-bit integers; a plain `*` would exceed 2^53 and lose low bits.
 * @returns {number} an unsigned 32-bit integer
 */
export function fnv1a32(text) {
  let hash = FNV_OFFSET_BASIS;
  for (const byte of utf8.encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

/**
 * The user's slice of the rollout, 0 to 9999. The salt differs per config, so one user can land
 * differently in development and production; the flag key keeps two flags independent of each other.
 * The key goes last because only it is free text: flag keys and salts never contain ':'.
 */
export function bucket(salt, flagKey, targetingKey) {
  return fnv1a32(`${salt}:${flagKey}:${targetingKey}`) % TOTAL_WEIGHT;
}

/**
 * Walks the rollout in order and returns the entry whose range holds the bucket, or null if the
 * bucket is out of range or the weights do not cover it. A range is [start, end): with weight 1000
 * first, bucket 999 is still the first entry and bucket 1000 is the second.
 * @param {{ variation: string, weight: number }[]} rollout
 * @returns {{ variation: string, start: number, end: number } | null}
 */
export function pickRolloutEntry(rollout, bucketValue) {
  if (!Number.isInteger(bucketValue) || bucketValue < 0 || bucketValue >= TOTAL_WEIGHT) return null;

  let start = 0;
  for (const { variation, weight } of rollout) {
    const end = start + weight;
    if (bucketValue < end) return { variation, start, end };
    start = end;
  }
  return null;
}

/**
 * Describes what is wrong with a rollout, or returns null when it is usable. Write validation
 * already enforces this; the evaluator checks again because it must never trust stored data.
 * @returns {string | null}
 */
export function rolloutProblem(rollout) {
  if (!Array.isArray(rollout) || rollout.length === 0) return 'the rollout is empty';

  let total = 0;
  for (const [index, entry] of rollout.entries()) {
    const weight = entry?.weight;
    if (typeof entry?.variation !== 'string') return `rollout entry ${index + 1} has no variation`;
    if (!Number.isInteger(weight) || weight < 0 || weight > TOTAL_WEIGHT) {
      return `rollout entry ${index + 1} has an invalid weight`;
    }
    total += weight;
  }
  return total === TOTAL_WEIGHT
    ? null
    : `the rollout weights add up to ${total}, not ${TOTAL_WEIGHT}`;
}
