/**
 * What an environment's summary means for the pill: off, fully on, or partly rolled out.
 * `rolloutPercent` is the share served something other than the off variation (null when off).
 * @param {{ enabled: boolean, rolloutPercent: number | null } | undefined} summary
 * @returns {{ status: 'on' | 'partial' | 'off', percent: number | null }}
 */
export function environmentStatus(summary) {
  if (!summary?.enabled) return { status: 'off', percent: null };
  const percent = summary.rolloutPercent ?? 100;
  return { status: percent >= 100 ? 'on' : 'partial', percent };
}

/** "25%", "12.5%" and "100%" without trailing zeros. */
export const formatPercent = (percent) => `${Number(percent.toFixed(2))}%`;

export const summaryFor = (flag, environmentKey) =>
  flag.environments.find((environment) => environment.key === environmentKey);

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The numbers on the dashboard cards, from every active flag. "On in production" counts flags that
 * are enabled there, including partial rollouts, which are also counted separately.
 */
export function computeKpis(flags, productionKey = 'production') {
  let onInProduction = 0;
  let partialRollouts = 0;
  let stale = 0;
  for (const flag of flags) {
    const { status } = environmentStatus(summaryFor(flag, productionKey));
    if (status !== 'off') onInProduction += 1;
    if (status === 'partial') partialRollouts += 1;
    if (flag.staleness?.stale) stale += 1;
  }
  return { onInProduction, partialRollouts, stale };
}

/**
 * Changes in the last 24 hours, from the newest audit events. The API pages by cursor and cannot
 * count, so when the whole fetched page is recent and more exist, the count is a floor: `capped`.
 * @param {{ createdAt: string }[]} events newest first
 * @param {boolean} hasMore whether older events exist beyond `events`
 */
export function countRecentChanges(events, hasMore, now = new Date()) {
  const since = now.getTime() - DAY_MS;
  const count = events.filter((event) => new Date(event.createdAt).getTime() >= since).length;
  return { count, capped: hasMore && count === events.length };
}
