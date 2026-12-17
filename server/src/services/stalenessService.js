import { computeStaleness } from '../domain/staleness.js';
import { FlagConfig } from '../models/FlagConfig.js';

/**
 * Staleness is worked out when flags are read (SPEC section 7): it needs each flag's configs in every
 * environment, so loading them is this service's job and the rules stay in the pure domain function.
 *
 * @param {object[]} flags lean flag documents
 * @param {Date} now injected, so tests control the clock
 * @returns {Promise<{ flag: object, configs: object[], staleness: { stale: boolean, reasons: string[] } }[]>}
 *   in the same order as `flags`
 */
export async function assessFlags(flags, now) {
  const configs = await FlagConfig.find({ flagId: { $in: flags.map((flag) => flag._id) } }).lean();

  const byFlag = new Map();
  for (const config of configs) {
    const id = String(config.flagId);
    byFlag.set(id, [...(byFlag.get(id) ?? []), config]);
  }

  return flags.map((flag) => {
    const flagConfigs = byFlag.get(String(flag._id)) ?? [];
    return { flag, configs: flagConfigs, staleness: computeStaleness(flag, flagConfigs, now) };
  });
}
