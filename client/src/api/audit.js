import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { apiRequest } from './client.js';
import { keys, STALE } from './queryKeys.js';

/**
 * Audit events, newest first. `params` is { flagKey, environment, cursor, limit }.
 * @returns the query, with `data` = { items, meta: { nextCursor } }
 */
export function useAudit(projectId, params = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: keys.auditList(projectId, params),
    staleTime: STALE.audit,
    placeholderData: keepPreviousData,
    enabled: Boolean(projectId) && enabled,
    queryFn: async ({ signal }) => {
      const { data, meta } = await apiRequest(`/projects/${projectId}/audit`, {
        query: params,
        signal,
      });
      return { items: data, meta };
    },
  });
}

/**
 * Audit events as one growing list: each "load more" appends the next page, using the cursor the
 * API returned. `params` is { flagKey, environment, limit }.
 * @returns the infinite query; `data.pages[n]` = { items, meta: { nextCursor } }
 */
export function useAuditFeed(projectId, params = {}) {
  return useInfiniteQuery({
    queryKey: keys.auditFeed(projectId, params),
    staleTime: STALE.audit,
    enabled: Boolean(projectId),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, meta } = await apiRequest(`/projects/${projectId}/audit`, {
        query: { ...params, cursor: pageParam },
        signal,
      });
      return { items: data, meta };
    },
  });
}
