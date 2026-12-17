const UNITS = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
];

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' });
const absolute = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

/** "5 min. ago", "yesterday", "3 mo. ago". `now` is injected so tests do not depend on the clock. */
export function timeAgo(date, now = new Date()) {
  const seconds = Math.round((new Date(date).getTime() - now.getTime()) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

/** The full date and time, for a tooltip or a title attribute. */
export const fullDate = (date) => absolute.format(new Date(date));

/** "1,234". Rounds, so a count-up passing through 0.7 does not show a fraction of a flag. */
export const formatNumber = (n) => Math.round(n).toLocaleString('en');
