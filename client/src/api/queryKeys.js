// Query keys in one place, nested so one invalidation covers everything beneath it:
// invalidating keys.flags(projectId) refreshes the list, the full list and every flag's config.
export const keys = {
  me: ['auth', 'me'],
  projects: ['projects'],
  project: (projectId) => ['projects', projectId, 'detail'],
  environments: (projectId) => ['projects', projectId, 'environments'],
  flags: (projectId) => ['projects', projectId, 'flags'],
  flagList: (projectId, query) => ['projects', projectId, 'flags', 'list', query],
  flagsAll: (projectId) => ['projects', projectId, 'flags', 'all'],
  flagDetail: (projectId, flagKey) => ['projects', projectId, 'flags', 'detail', flagKey],
  flagConfig: (projectId, flagKey, environmentKey) => [
    'projects',
    projectId,
    'flags',
    'config',
    flagKey,
    environmentKey,
  ],
  audit: (projectId) => ['projects', projectId, 'audit'],
  auditList: (projectId, params) => ['projects', projectId, 'audit', params],
  auditFeed: (projectId, params) => ['projects', projectId, 'audit', 'feed', params],
};

// How long data counts as fresh. Short for things other people change (flags, audit), longer for
// things that rarely do (who is signed in, which projects exist).
export const STALE = {
  session: 5 * 60_000,
  projects: 30_000,
  flags: 15_000,
  config: 10_000,
  audit: 15_000,
};
