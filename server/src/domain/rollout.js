const TOTAL_WEIGHT = 10000;

/**
 * How much of the traffic that reaches the fallthrough is served something other than the off
 * variation, as a percentage from 0 to 100 (two decimals). It is what a dashboard means by "rolled
 * out to 25%". Targets and rules are not counted: they are exceptions, and the fallthrough is the
 * default everyone else gets. null when the config is disabled, because then nobody is served it.
 * @param {{ enabled: boolean, offVariation: string, fallthrough: object }} config
 * @returns {number | null}
 */
export function rolloutPercent(config) {
  if (config.enabled !== true) return null;

  const { fallthrough, offVariation } = config;
  if (fallthrough.rollout) {
    const served = fallthrough.rollout
      .filter((entry) => entry.variation !== offVariation)
      .reduce((sum, entry) => sum + entry.weight, 0);
    return Math.round((served / TOTAL_WEIGHT) * 10000) / 100;
  }
  return fallthrough.variation === offVariation ? 0 : 100;
}
