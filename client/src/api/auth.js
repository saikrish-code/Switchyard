import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, apiRequest } from './client.js';
import { keys, STALE } from './queryKeys.js';

/**
 * Who is signed in. `user` is null when nobody is; that is an answer, not an error, so this call
 * never triggers the login redirect. Everything else about auth is a mutation below.
 */
export function useAuth() {
  const query = useQuery({
    queryKey: keys.me,
    staleTime: STALE.session,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        return (await apiRequest('/auth/me', { signal, skipUnauthorizedRedirect: true })).data.user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
  });

  return {
    user: query.data ?? null,
    isLoading: query.isPending,
    isAuthenticated: Boolean(query.data),
    error: query.error,
    refetch: query.refetch,
  };
}

// Drops everything cached except the session. queryClient.clear() would also detach the observers of
// the session query, so a mounted component would never see the new value.
function forgetSessionData(queryClient, user) {
  queryClient.removeQueries({ predicate: (query) => query.queryKey !== keys.me });
  queryClient.setQueryData(keys.me, user);
}

// Signing in or up starts a session: remember who it is and drop anything cached for someone else.
function useStartSession(path) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (credentials) =>
      apiRequest(path, { method: 'POST', body: credentials, skipUnauthorizedRedirect: true }).then(
        (r) => r.data.user,
      ),
    onSuccess: (user) => {
      forgetSessionData(queryClient, user);
    },
  });
}

export const useLogin = () => useStartSession('/auth/login');
export const useRegister = () => useStartSession('/auth/register');

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest('/auth/logout', { method: 'POST', skipUnauthorizedRedirect: true }),
    onSuccess: () => {
      // Nothing cached may outlive the session: it could belong to a project the next user cannot see.
      forgetSessionData(queryClient, null);
    },
  });
}
