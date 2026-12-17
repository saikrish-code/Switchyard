import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client.js';
import { keys, STALE } from './queryKeys.js';

/** The user's projects, newest first, each with the user's own role: `[{ id, name, role, createdAt }]`. */
export function useProjects() {
  return useQuery({
    queryKey: keys.projects,
    staleTime: STALE.projects,
    queryFn: async ({ signal }) => (await apiRequest('/projects', { signal })).data,
  });
}

/**
 * Creates a project. The result is `{ project, environments: [{ id, key, sdkKeyPrefix, sdkKey }] }`
 * and holds the only copy of the SDK keys the API will ever return.
 */
export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name) =>
      apiRequest('/projects', { method: 'POST', body: { name } }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.projects }),
  });
}

/** One project the user belongs to, with its members. A 404 means "no such project, or not yours". */
export function useProject(projectId) {
  return useQuery({
    queryKey: keys.project(projectId),
    staleTime: STALE.projects,
    enabled: Boolean(projectId),
    retry: false,
    queryFn: async ({ signal }) => (await apiRequest(`/projects/${projectId}`, { signal })).data,
  });
}

/** The project's environments, `[{ id, key, sdkKeyPrefix, sdkKeyRotatedAt }]`. Never the keys themselves. */
export function useEnvironments(projectId) {
  return useQuery({
    queryKey: keys.environments(projectId),
    staleTime: STALE.projects,
    enabled: Boolean(projectId),
    queryFn: async ({ signal }) =>
      (await apiRequest(`/projects/${projectId}/environments`, { signal })).data,
  });
}
