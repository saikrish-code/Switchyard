import { useMutation } from '@tanstack/react-query';
import { apiRequest } from './client.js';

/**
 * Evaluates a context against the saved config of one environment (read-only, nothing is stored).
 * Takes `{ environmentKey, context, flagKeys? }` and returns `[{ flagKey, value, variation, reason,
 * errorCode?, trace }]`. A mutation because it is a POST the user triggers, not data that goes stale.
 */
export function useEvaluate(projectId) {
  return useMutation({
    mutationFn: (body) =>
      apiRequest(`/projects/${projectId}/playground/evaluate`, { method: 'POST', body }).then(
        (r) => r.data,
      ),
  });
}
