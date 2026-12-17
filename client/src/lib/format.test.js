import { describe, expect, it } from 'vitest';
import { formatNumber, timeAgo } from './format.js';

const NOW = new Date('2026-06-15T12:00:00Z');
const ago = (ms) => new Date(NOW.getTime() - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('timeAgo', () => {
  it.each([
    ['seconds ago', 20_000, 'just now'],
    ['minutes ago', 5 * MIN, '5 min. ago'],
    ['hours ago', 3 * HOUR, '3 hr. ago'],
    ['yesterday', DAY, 'yesterday'],
    ['days ago', 6 * DAY, '6 days ago'],
    ['months ago', 70 * DAY, '2 mo. ago'],
    ['years ago', 800 * DAY, '2 yr. ago'],
  ])('says %s', (_label, elapsed, expected) => {
    expect(timeAgo(ago(elapsed), NOW)).toBe(expected);
  });
});

describe('formatNumber', () => {
  it('groups thousands', () => expect(formatNumber(1234567)).toBe('1,234,567'));
  it('rounds, so a count-up never shows part of a flag', () =>
    expect(formatNumber(2.94)).toBe('3'));
});
