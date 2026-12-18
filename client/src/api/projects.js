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

// Members and names live in the project detail, so a write to either refreshes it.
function useProjectWrite(projectId, send) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.project(projectId) }),
  });
}

const projectPath = (projectId) => `/projects/${projectId}`;

/** Renames the project (owner). The list shows names too, so it is refreshed with the project. */
export function useRenameProject(projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name) =>
      apiRequest(projectPath(projectId), { method: 'PATCH', body: { name } }).then((r) => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: keys.project(projectId) });
      queryClient.invalidateQueries({ queryKey: keys.projects, exact: true });
    },
  });
}

/** Adds a registered user by email (owner). A 404 USER_NOT_FOUND or 409 ALREADY_MEMBER names the email field. */
export function useAddMember(projectId) {
  return useProjectWrite(projectId, ({ email, role }) =>
    apiRequest(`${projectPath(projectId)}/members`, { method: 'POST', body: { email, role } }).then(
      (r) => r.data,
    ),
  );
}

/** Changes a member's role (owner). A 409 LAST_OWNER means the project would be left without an owner. */
export function useChangeMemberRole(projectId) {
  return useProjectWrite(projectId, ({ userId, role }) =>
    apiRequest(`${projectPath(projectId)}/members/${userId}`, {
      method: 'PATCH',
      body: { role },
    }).then((r) => r.data),
  );
}

/** Removes a member (owner). Their access ends on their next request. */
export function useRemoveMember(projectId) {
  return useProjectWrite(projectId, ({ userId }) =>
    apiRequest(`${projectPath(projectId)}/members/${userId}`, { method: 'DELETE' }),
  );
}

/**
 * Replaces an environment's SDK key (owner). The result holds the new key, which the API returns this
 * once and never again. `gcTime: 0` keeps it out of the mutation cache once nothing observes it, and
 * the caller resets the mutation when the dialog closes. Only the prefix and date reach the query cache.
 */
export function useRotateSdkKey(projectId) {
  const queryClient = useQueryClient();
  return useMutation({
    gcTime: 0,
    mutationFn: (environmentKey) =>
      apiRequest(`${projectPath(projectId)}/environments/${environmentKey}/sdk-key/rotate`, {
        method: 'POST',
      }).then((r) => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: keys.environments(projectId) });
      queryClient.invalidateQueries({ queryKey: keys.audit(projectId) });
    },
  });
}
