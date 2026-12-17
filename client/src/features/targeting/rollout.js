import { LIMITS } from './operators.js';

export const TOTAL = LIMITS.totalWeight; // 10000 basis points = 100%

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

/** Splits `total` into `count` whole shares that add up to exactly `total`; earlier shares get the extra. */
export function equalShares(total, count) {
  const base = Math.floor(total / count);
  const extra = total - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < extra ? 1 : 0));
}

/**
 * Spreads `total` over `weights` in proportion to what they were, in whole numbers that add up to
 * exactly `total` (largest remainder method). Weights that are all zero share it equally.
 */
function distribute(weights, total) {
  const current = sum(weights);
  if (current === 0) return equalShares(total, weights.length);

  const raw = weights.map((weight) => (weight * total) / current);
  const result = raw.map(Math.floor);
  let leftover = total - sum(result);
  // Hand the remaining units to the largest fractional parts, the first of equals first, so it is deterministic.
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (leftover === 0) break;
    result[index] += 1;
    leftover -= 1;
  }
  return result;
}

/**
 * Sets one weight and rebalances the others so the whole still adds up to 100%. The others keep their
 * proportions to each other: moving one slider never rearranges the rest.
 * @param {number[]} weights basis points that add up to 10000
 * @param {number} index which weight the person changed
 * @param {number} requested the weight they asked for, in basis points (clamped to 0-10000)
 * @returns {number[]} whole basis points that add up to exactly 10000
 */
export function rebalance(weights, index, requested) {
  const value = clamp(Math.round(requested), 0, TOTAL);
  if (weights.length === 1) return [TOTAL];

  const others = weights.filter((_, i) => i !== index);
  const spread = distribute(others, TOTAL - value);
  let next = 0;
  return weights.map((_, i) => (i === index ? value : spread[next++]));
}

/** Basis points to a percentage for display: 2500 -> 25, 1 -> 0.01. */
export const toPercent = (bp) => bp / 100;

/** Text from a percentage box to basis points, or null when it is not a number. */
export function fromPercentText(text) {
  if (text.trim() === '') return null;
  const percent = Number(text);
  return Number.isFinite(percent) ? clamp(Math.round(percent * 100), 0, TOTAL) : null;
}

/** "25%", "12.5%", "0.01%": no trailing zeros. */
export const formatPercent = (bp) => `${Number(toPercent(bp).toFixed(2))}%`;

/**
 * A rollout listing every variation of the flag: the stored entries first, in their stored order (it
 * decides which users move when weights change), then any variation missing from it at 0%.
 */
export function completeRollout(rollout, variationKeys) {
  const present = new Set(rollout.map((entry) => entry.variation));
  return [
    ...rollout.map(({ variation, weight }) => ({ variation, weight })),
    ...variationKeys
      .filter((key) => !present.has(key))
      .map((variation) => ({ variation, weight: 0 })),
  ];
}

/** A fresh rollout that serves `variation` to everyone, with the other variations at 0%. */
export const rolloutServing = (variation, variationKeys) =>
  variationKeys.map((key) => ({ variation: key, weight: key === variation ? TOTAL : 0 }));
