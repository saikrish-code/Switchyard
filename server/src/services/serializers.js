import { expectedLifetimeDays } from '../domain/lifecycle.js';
import { rolloutPercent } from '../domain/rollout.js';

// What the API returns. Raw documents never leave the service layer: these functions pick the
// fields, so a new field on a model is not exposed until someone decides it should be.

const idOf = (value) => (value ? String(value) : null);

export function serializeConfig(config, { flagKey, environmentKey }) {
  return {
    id: String(config._id),
    flagKey,
    environmentKey,
    enabled: config.enabled,
    offVariation: config.offVariation,
    targets: config.targets,
    rules: config.rules,
    fallthrough: config.fallthrough,
    salt: config.salt,
    version: config.version,
    updatedBy: idOf(config.updatedBy),
    updatedAt: config.updatedAt,
  };
}

export function serializeFlag(flag) {
  return {
    id: String(flag._id),
    key: flag.key,
    name: flag.name,
    description: flag.description ?? '',
    type: flag.type,
    variations: flag.variations.map(({ key, value }) => ({ key, value })),
    tags: flag.tags,
    lifecycle: flag.lifecycle,
    expectedLifetimeDays: expectedLifetimeDays(flag.lifecycle),
    archived: Boolean(flag.archivedAt),
    archivedAt: flag.archivedAt ?? null,
    version: flag.version,
    lastConfigChangeAt: flag.lastConfigChangeAt,
    createdBy: idOf(flag.createdBy),
    createdAt: flag.createdAt,
    updatedAt: flag.updatedAt,
  };
}

/** One entry per environment: whether the flag is on there, and which config version that is. */
export function environmentSummaries(environments, configs) {
  return environments.map((environment) => {
    const config = configs.find(
      (candidate) => String(candidate.environmentId) === String(environment._id),
    );
    return {
      key: environment.key,
      enabled: config?.enabled ?? false,
      rolloutPercent: config ? rolloutPercent(config) : null,
      version: config?.version ?? null,
      updatedAt: config?.updatedAt ?? null,
    };
  });
}

export function serializeFlagSummary(flag, summaries, staleness) {
  const { variations, ...rest } = serializeFlag(flag);
  // The list shows which variations exist, not their values, which can be large JSON.
  return {
    ...rest,
    variations: variations.map(({ key }) => ({ key })),
    environments: summaries,
    staleness,
  };
}

export function serializeFlagDetail(flag, summaries, staleness) {
  return { ...serializeFlag(flag), environments: summaries, staleness };
}

export function serializeAuditEvent(event) {
  return {
    id: String(event._id),
    action: event.action,
    flagKey: event.flagKey ?? null,
    environmentKey: event.environmentKey ?? null,
    actor: { userId: String(event.actor.userId), email: event.actor.email },
    before: event.before ?? null,
    after: event.after ?? null,
    diff: event.diff ?? [],
    versionFrom: event.versionFrom ?? null,
    versionTo: event.versionTo ?? null,
    comment: event.comment ?? null,
    revertedEventId: idOf(event.revertedEventId),
    createdAt: event.createdAt,
  };
}
