import { describe, expect, it } from 'vitest';
import {
  completeRollout,
  equalShares,
  formatPercent,
  fromPercentText,
  rebalance,
  rolloutServing,
  TOTAL,
} from './rollout.js';

const sum = (weights) => weights.reduce((total, n) => total + n, 0);

describe('equalShares', () => {
  it('gives earlier shares the extra unit so the shares add up to the total', () => {
    expect(equalShares(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(sum(equalShares(10000, 7))).toBe(10000);
  });
});

describe('rebalance', () => {
  it('keeps the others in proportion to each other while the total stays 100%', () => {
    expect(rebalance([5000, 3000, 2000], 0, 7000)).toEqual([7000, 1800, 1200]);
  });

  it('always adds up to exactly 100%, for awkward splits', () => {
    for (const requested of [0, 1, 3333, 3334, 6667, 9999, 10000]) {
      const next = rebalance([3334, 3333, 3333], 1, requested);
      expect(sum(next)).toBe(TOTAL);
      expect(next.every(Number.isInteger)).toBe(true);
    }
  });

  it('shares the rest equally when every other weight was 0', () => {
    expect(rebalance([10000, 0, 0], 0, 4000)).toEqual([4000, 3000, 3000]);
  });

  it('clamps out-of-range requests to 0 and 100%', () => {
    expect(rebalance([5000, 5000], 0, 15000)).toEqual([10000, 0]);
    expect(rebalance([5000, 5000], 0, -50)).toEqual([0, 10000]);
  });

  it('gives a single variation the whole 100%', () => {
    expect(rebalance([10000], 0, 2500)).toEqual([10000]);
  });
});

describe('percent text', () => {
  it('turns text into basis points and rejects what is not a number', () => {
    expect(fromPercentText('33.33')).toBe(3333);
    expect(fromPercentText('')).toBeNull();
    expect(fromPercentText('abc')).toBeNull();
    expect(fromPercentText('250')).toBe(TOTAL);
  });

  it('formats without trailing zeros', () => {
    expect(formatPercent(2500)).toBe('25%');
    expect(formatPercent(1250)).toBe('12.5%');
    expect(formatPercent(1)).toBe('0.01%');
  });
});

describe('rollout lists', () => {
  it('keeps stored entries first and adds missing variations at 0%', () => {
    expect(completeRollout([{ variation: 'b', weight: 10000 }], ['a', 'b', 'c'])).toEqual([
      { variation: 'b', weight: 10000 },
      { variation: 'a', weight: 0 },
      { variation: 'c', weight: 0 },
    ]);
  });

  it('serves one variation to everyone', () => {
    expect(rolloutServing('b', ['a', 'b'])).toEqual([
      { variation: 'a', weight: 0 },
      { variation: 'b', weight: 10000 },
    ]);
  });
});
