import { expectedLifetimeDays } from './lifecycle.js';

// SPEC section 7. Pure: the caller passes the time, so the result is the same on every call.

const DAY_MS = 24 * 60 * 60 * 1000;
export const SINGLE_VARIATION_DAYS = 14;

export const STALE_REASON = Object.freeze({
  LIFETIME_EXCEEDED: 'LIFETIME_EXCEEDED',
  SINGLE_VARIATION: 'SINGLE_VARIATION',
});

// A rollout entry with weight 0 never serves anyone, so it does not count as a variation served.
function variationsOfServe(serve) {
  if (serve?.variation !== undefined) return [serve.variation];
  return (serve?.rollout ?? []).filter((entry) => entry.weight > 0).map((entry) => entry.variation);
}

/** Every variation this config can hand out. A disabled config only ever serves its off variation. */
export function variationsServedBy(config) {
  if (config.enabled !== true) return [config.offVariation];

  const fromTargets = (config.targets ?? [])
    .filter((target) => target.values.length > 0)
    .map((target) => target.variation);
  const fromRules = (config.rules ?? []).flatMap((rule) => variationsOfServe(rule.serve));
  return [...fromTargets, ...fromRules, ...variationsOfServe(config.fallthrough)];
}

/**
 * @param {{ archivedAt?: Date | null, lifecycle: string, lastConfigChangeAt: Date, createdAt: Date }} flag
 * @param {object[]} configs the flag's config in each environment
 * @param {Date} now
 * @returns {{ stale: boolean, reasons: string[] }}
 */
export function computeStaleness(flag, configs, now) {
  // Archived flags are already retired. Kill switches are meant to serve one value for a long time (D2).
  if (flag.archivedAt || flag.lifecycle === 'kill-switch') return { stale: false, reasons: [] };

  const unchangedDays = (now - (flag.lastConfigChangeAt ?? flag.createdAt)) / DAY_MS;
  const reasons = [];

  const limit = expectedLifetimeDays(flag.lifecycle);
  if (limit !== null && unchangedDays > limit) reasons.push(STALE_REASON.LIFETIME_EXCEEDED);

  const served = new Set(configs.flatMap(variationsServedBy));
  if (served.size === 1 && unchangedDays >= SINGLE_VARIATION_DAYS) {
    reasons.push(STALE_REASON.SINGLE_VARIATION);
  }

  return { stale: reasons.length > 0, reasons };
}
