// The editable part of a flag, as it is recorded in audit events (SPEC section 3). Pure.
import { variationReferences } from './configState.js';

/** @param {{ name: string, description: string, tags: string[], lifecycle: string, variations: object[], archivedAt?: Date | null }} flag */
export function toFlagState(flag) {
  return structuredClone({
    name: flag.name,
    description: flag.description ?? '',
    tags: flag.tags,
    lifecycle: flag.lifecycle,
    variations: flag.variations.map(({ key, value }) => ({ key, value })),
    archived: Boolean(flag.archivedAt),
  });
}

/**
 * Finds the places in each environment's config that still use a variation the flag is about to lose
 * (a rename counts as losing the old key).
 * @param {Set<string>} removedKeys
 * @param {{ environmentKey: string, state: object }[]} configs
 * @returns {{ path: string, message: string }[]}
 */
export function variationsInUse(removedKeys, configs) {
  return configs.flatMap(({ environmentKey, state }) =>
    variationReferences(state)
      .filter((reference) => removedKeys.has(reference.variation))
      .map((reference) => ({
        path: `${environmentKey}.${reference.path}`,
        message: `Variation "${reference.variation}" is still used here.`,
      })),
  );
}
