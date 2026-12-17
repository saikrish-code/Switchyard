import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiRequest } from './client.js';
import { keys, STALE } from './queryKeys.js';

/**
 * Audit events, newest first. `params` is { flagKey, environment, cursor, limit }.
 * @returns the query, with `data` = { items, meta: { nextCursor } }
 */
export function useAudit(projectId, params = {}) {
  return useQuery({
    queryKey: keys.auditList(projectId, params),
    staleTime: STALE.audit,
    placeholderData: keepPreviousData,
    enabled: Boolean(projectId),
    queryFn: async ({ signal }) => {
      const { data, meta } = await apiRequest(`/projects/${projectId}/audit`, {
        query: params,
        signal,
      });
      return { items: data, meta };
    },
  });
}
