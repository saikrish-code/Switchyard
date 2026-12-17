// Plain data shaped like the API's responses (SPEC section 4), so tests state only what they care about.

const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
export { hoursAgo };

export const USER = { id: 'u1', email: 'ana@example.com' };

export const makeProject = (overrides = {}) => ({
  id: 'p1',
  name: 'Demo Shop',
  role: 'owner',
  createdAt: hoursAgo(48),
  ...overrides,
});

export const ENVIRONMENTS = [
  { id: 'e1', key: 'development', sdkKeyPrefix: 'sy_dev_ab', sdkKeyRotatedAt: hoursAgo(48) },
  { id: 'e2', key: 'production', sdkKeyPrefix: 'sy_prod_cd', sdkKeyRotatedAt: hoursAgo(48) },
];

/** One environment's summary. `rolloutPercent` is null when the flag is off there. */
export const summary = (key, enabled = false, rolloutPercent = null) => ({
  key,
  enabled,
  rolloutPercent: enabled ? rolloutPercent : null,
  version: 1,
  updatedAt: hoursAgo(5),
});

let flagCounter = 0;

/** A flag as the list returns it. `development` and `production` take [enabled, rolloutPercent]. */
export function makeFlag({
  key,
  development = [false],
  production = [false],
  stale = false,
  ...overrides
} = {}) {
  flagCounter += 1;
  const flagKey = key ?? `flag-${flagCounter}`;
  return {
    id: `f${flagCounter}`,
    key: flagKey,
    name: flagKey
      .split('-')
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join(' '),
    description: '',
    type: 'boolean',
    variations: [{ key: 'true' }, { key: 'false' }],
    tags: [],
    lifecycle: 'release',
    expectedLifetimeDays: 40,
    archived: false,
    archivedAt: null,
    version: 1,
    lastConfigChangeAt: hoursAgo(5),
    createdAt: hoursAgo(100),
    environments: [summary('development', ...development), summary('production', ...production)],
    staleness: stale
      ? { stale: true, reasons: ['LIFETIME_EXCEEDED'] }
      : { stale: false, reasons: [] },
    ...overrides,
  };
}

let eventCounter = 0;

export function makeEvent({
  action = 'config.toggled',
  flagKey = 'new-checkout',
  ...overrides
} = {}) {
  eventCounter += 1;
  return {
    id: `ev${eventCounter}`,
    action,
    flagKey,
    environmentKey: 'production',
    actor: { userId: 'u1', email: 'ana@example.com' },
    before: null,
    after: { enabled: true },
    diff: [],
    versionFrom: 1,
    versionTo: 2,
    comment: null,
    revertedEventId: null,
    createdAt: hoursAgo(1),
    ...overrides,
  };
}

/** A flag's config in one environment as the API returns it (SPEC section 3). */
export const makeConfig = (flagKey, environmentKey, overrides = {}) => ({
  flagKey,
  environmentKey,
  enabled: true,
  offVariation: 'false',
  targets: [],
  rules: [],
  fallthrough: { variation: 'true' },
  salt: 'salt-1',
  version: 1,
  updatedBy: 'u1',
  updatedAt: hoursAgo(5),
  ...overrides,
});
