import { useQuery } from '@tanstack/react-query';

/**
 * /healthz is not wrapped in the {data} envelope and answers 503 with a useful body, so it
 * does its own fetch instead of going through the envelope-aware client.
 */
export async function fetchHealth() {
  const res = await fetch(new URL('/healthz', window.location.origin));
  return res.json();
}

export function useHealth() {
  return useQuery({ queryKey: ['health'], queryFn: fetchHealth });
}
