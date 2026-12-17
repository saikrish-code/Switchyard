// The editable part of a flag config, and rules about which variations it refers to. Pure.

/** The fields a user can change. Everything else on a config (salt, version, ids) is server-owned. */
export function toConfigState(config) {
  return structuredClone({
    enabled: config.enabled,
    offVariation: config.offVariation,
    targets: config.targets,
    rules: config.rules,
    fallthrough: config.fallthrough,
  });
}

function serveReferences(serve, path) {
  if (serve?.rollout) {
    return serve.rollout.map((entry, index) => ({
      path: `${path}.rollout.${index}.variation`,
      variation: entry.variation,
    }));
  }
  return [{ path: `${path}.variation`, variation: serve?.variation }];
}

/** Every place a config names a variation, as { path, variation }. */
export function variationReferences(state) {
  return [
    { path: 'offVariation', variation: state.offVariation },
    ...state.targets.map((target, index) => ({
      path: `targets.${index}.variation`,
      variation: target.variation,
    })),
    ...state.rules.flatMap((rule, index) => serveReferences(rule.serve, `rules.${index}.serve`)),
    ...serveReferences(state.fallthrough, 'fallthrough'),
  ];
}

/** References to variations the flag does not have, as request-style details. */
export function missingVariationDetails(state, variationKeys) {
  return variationReferences(state)
    .filter((reference) => !variationKeys.has(reference.variation))
    .map((reference) => ({
      path: reference.path,
      message: `Variation "${reference.variation}" does not exist on this flag.`,
    }));
}
