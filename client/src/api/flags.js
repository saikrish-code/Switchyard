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
