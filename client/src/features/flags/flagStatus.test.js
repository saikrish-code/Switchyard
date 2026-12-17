import { describe, expect, it } from 'vitest';
import { makeEvent, makeFlag, hoursAgo } from '../../test/fixtures.js';
import { computeKpis, countRecentChanges, environmentStatus, formatPercent } from './flagStatus.js';

describe('environmentStatus', () => {
  it.each([
    ['a missing summary', undefined, 'off', null],
    ['a disabled flag', { enabled: false, rolloutPercent: null }, 'off', null],
    ['a flag at 100%', { enabled: true, rolloutPercent: 100 }, 'on', 100],
    ['a flag at 25%', { enabled: true, rolloutPercent: 25 }, 'partial', 25],
    [
      'an enabled flag that serves nobody by default',
      { enabled: true, rolloutPercent: 0 },
      'partial',
      0,
    ],
    [
      'an enabled flag with no percentage reported',
      { enabled: true, rolloutPercent: null },
      'on',
      100,
    ],
  ])('classifies %s', (_label, summary, status, percent) => {
    expect(environmentStatus(summary)).toEqual({ status, percent });
  });
});

describe('formatPercent', () => {
  it.each([
    [25, '25%'],
    [12.5, '12.5%'],
    [100, '100%'],
    [0.01, '0.01%'],
  ])('formats %s as %s', (value, text) => expect(formatPercent(value)).toBe(text));
});

describe('computeKpis', () => {
  const flags = [
    makeFlag({ production: [true, 100] }),
    makeFlag({ production: [true, 30] }),
    makeFlag({ production: [false], development: [true, 100] }),
    makeFlag({ production: [true, 100], stale: true }),
  ];

  it('counts what is on in production, including partial rollouts, separately from them', () => {
    expect(computeKpis(flags)).toEqual({ onInProduction: 3, partialRollouts: 1, stale: 1 });
  });

  it('is all zero for no flags', () => {
    expect(computeKpis([])).toEqual({ onInProduction: 0, partialRollouts: 0, stale: 0 });
  });
});

describe('countRecentChanges', () => {
  const NOW = new Date();
  const recent = makeEvent({ createdAt: hoursAgo(2) });
  const old = makeEvent({ createdAt: hoursAgo(30) });

  it('counts only the last 24 hours', () => {
    expect(countRecentChanges([recent, recent, old], false, NOW)).toEqual({
      count: 2,
      capped: false,
    });
  });

  it('is a floor when every fetched event is recent and older ones may exist', () => {
    expect(countRecentChanges([recent, recent], true, NOW)).toEqual({ count: 2, capped: true });
  });

  it('is exact when an old event shows the window was fully read', () => {
    expect(countRecentChanges([recent, old], true, NOW)).toEqual({ count: 1, capped: false });
  });
});
