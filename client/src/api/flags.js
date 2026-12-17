import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client.js';
import { keys, STALE } from './queryKeys.js';

const PAGE_SIZE = 100; // the API maximum
const MAX_PAGES = 10; // a dashboard summary stops at 1,000 flags instead of paging forever

/**
 * One page of flags. `query` is { search, tag, status, page, limit }. While the next page loads, the
 * previous one stays on screen, so paging and filtering do not flash a skeleton.
 * @returns the query, with `data` = { items, meta: { page, limit, total } }
 */
export function useFlags(projectId, query) {
  return useQuery({
    queryKey: keys.flagList(projectId, query),
    staleTime: STALE.flags,
    placeholderData: keepPreviousData,
    enabled: Boolean(projectId),
    queryFn: async ({ signal }) => {
      const { data, meta } = await apiRequest(`/projects/${projectId}/flags`, { query, signal });
      return { items: data, meta };
    },
  });
}

/**
 * Every active flag, for numbers that need all of them (the dashboard totals and the tag list).
 * It reads whole pages of 100, so it is a few requests for a big project and one for a small one.
 * @returns the query, with `data` = { items, total }
 */
export function useAllFlags(projectId) {
  return useQuery({
    queryKey: keys.flagsAll(projectId),
    staleTime: STALE.flags,
    enabled: Boolean(projectId),
    queryFn: async ({ signal }) => {
      const items = [];
      let total = 0;
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const result = await apiRequest(`/projects/${projectId}/flags`, {
          query: { status: 'active', page, limit: PAGE_SIZE },
          signal,
        });
        items.push(...result.data);
        total = result.meta.total;
        if (items.length >= total) break;
      }
      return { items, total };
    },
  });
}

/** One flag's config in one environment, with its version for the next write (ADR 002). */
export function useFlagConfig(projectId, flagKey, environmentKey) {
  return useQuery({
    queryKey: keys.flagConfig(projectId, flagKey, environmentKey),
    staleTime: STALE.config,
    enabled: Boolean(projectId && flagKey && environmentKey),
    queryFn: async ({ signal }) =>
      (
        await apiRequest(`/projects/${projectId}/flags/${flagKey}/configs/${environmentKey}`, {
          signal,
        })
      ).data,
  });
}

/** Creates a flag, which also creates a disabled config in every environment. */
export function useCreateFlag(projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (flag) =>
      apiRequest(`/projects/${projectId}/flags`, { method: 'POST', body: flag }).then(
        (r) => r.data,
      ),
    // The list, the totals and every config sit under this key, so one call refreshes them all.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.flags(projectId) }),
  });
}

const FLAG_PATH = (projectId, flagKey) => `/projects/${projectId}/flags/${flagKey}`;

/** One flag with its per-environment summaries, staleness and configs. A 404 means no such flag. */
export function useFlag(projectId, flagKey) {
  return useQuery({
    queryKey: keys.flagDetail(projectId, flagKey),
    staleTime: STALE.flags,
    enabled: Boolean(projectId && flagKey),
    retry: false,
    queryFn: async ({ signal }) =>
      (await apiRequest(FLAG_PATH(projectId, flagKey), { signal })).data,
  });
}

// Lists, totals and flag details show the state of configs (on or off, rollout %), so a config
// write refreshes them. The config that was just written is set directly and is left out.
const SUMMARY_VIEWS = new Set(['list', 'all', 'detail']);

function refreshAfterWrite(queryClient, projectId) {
  queryClient.invalidateQueries({
    queryKey: keys.flags(projectId),
    predicate: (query) => SUMMARY_VIEWS.has(query.queryKey[3]),
  });
  queryClient.invalidateQueries({ queryKey: keys.audit(projectId) });
}

function useConfigWrite(projectId, flagKey, environmentKey, send) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: ({ data }) => {
      queryClient.setQueryData(keys.flagConfig(projectId, flagKey, environmentKey), data);
      refreshAfterWrite(queryClient, projectId);
    },
  });
}

const configPath = (projectId, flagKey, environmentKey) =>
  `${FLAG_PATH(projectId, flagKey)}/configs/${environmentKey}`;

/**
 * Replaces a config (full replacement, SPEC section 4). `fields` is { expectedVersion, enabled,
 * offVariation, targets, rules, fallthrough, comment? }. The result is `{ data: config, meta: { changed } }`.
 * Throws an ApiError; for VERSION_CONFLICT its `current` is the config someone else saved.
 */
export function useSaveConfig(projectId, flagKey, environmentKey) {
  return useConfigWrite(projectId, flagKey, environmentKey, (fields) =>
    apiRequest(configPath(projectId, flagKey, environmentKey), { method: 'PUT', body: fields }),
  );
}

/** Sets `enabled` (the kill switch). Takes the value wanted, not "flip", so a retry cannot undo it. */
export function useToggleConfig(projectId, flagKey, environmentKey) {
  return useConfigWrite(projectId, flagKey, environmentKey, (body) =>
    apiRequest(`${configPath(projectId, flagKey, environmentKey)}/toggle`, {
      method: 'POST',
      body,
    }),
  );
}

/** Restores the state from before an audit event, as a new change. `{ eventId, environmentKey, expectedVersion, comment? }`. */
export function useRevertEvent(projectId, flagKey) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, expectedVersion, comment }) =>
      apiRequest(`/projects/${projectId}/audit/${eventId}/revert`, {
        method: 'POST',
        body: { expectedVersion, comment },
      }),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(keys.flagConfig(projectId, flagKey, data.environmentKey), data);
      refreshAfterWrite(queryClient, projectId);
    },
  });
}

function useFlagWrite(projectId, flagKey, send) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () => {
      // A flag change can touch every environment (archiving, variations), so refresh everything under it.
      queryClient.invalidateQueries({ queryKey: keys.flags(projectId) });
      queryClient.invalidateQueries({ queryKey: keys.audit(projectId) });
    },
  });
}

/** Edits name, description, tags, lifecycle or variations. `{ expectedVersion, comment?, ...changes }` is the flag's own version. */
export function usePatchFlag(projectId, flagKey) {
  return useFlagWrite(projectId, flagKey, (body) =>
    apiRequest(FLAG_PATH(projectId, flagKey), { method: 'PATCH', body }).then((r) => r.data),
  );
}

/** Archives or restores a flag. `{ action: 'archive' | 'restore', expectedVersion, comment }`. */
export function useFlagTransition(projectId, flagKey) {
  return useFlagWrite(projectId, flagKey, ({ action, ...body }) =>
    apiRequest(`${FLAG_PATH(projectId, flagKey)}/${action}`, { method: 'POST', body }).then(
      (r) => r.data,
    ),
  );
}

/** Runs a rollout simulation (read-only). `{ environmentKey, rollout: [{ variation, weight }], sampleSize }`. */
export function useSimulate(projectId, flagKey) {
  return useMutation({
    mutationFn: (body) =>
      apiRequest(`${FLAG_PATH(projectId, flagKey)}/simulate`, { method: 'POST', body }).then(
        (r) => r.data,
      ),
  });
}
