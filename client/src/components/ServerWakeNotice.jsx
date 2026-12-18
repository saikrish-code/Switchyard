import { useEffect, useState } from 'react';

/**
 * On serverless hosting the first request after a quiet spell waits for the function and the database
 * to start. Rather than leave every page on a spinner, ping /healthz once at load and, if it has not
 * answered within `delayMs`, say what is going on. It disappears as soon as the server answers, or fails.
 */
export function ServerWakeNotice({ delayMs = 2500 }) {
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => setWaiting(true), delayMs);
    fetch('/healthz', { signal: controller.signal, cache: 'no-store' })
      // An error answer is not "still waking up": pages show their own error states.
      .catch(() => {})
      .finally(() => {
        clearTimeout(timer);
        setWaiting(false);
      });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [delayMs]);

  if (!waiting) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[65] border-b border-border bg-surface px-4 py-2 text-center text-xs text-muted"
    >
      Waking the server up. The first request after a quiet spell can take a few seconds.
    </div>
  );
}
