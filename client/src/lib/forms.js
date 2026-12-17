import { ApiError } from '../api/client.js';

const GENERIC = 'Something went wrong. Please try again.';

/**
 * Puts an API failure where the user can act on it: a message under each field the server named
 * (its `details[].path` is the request field), and anything else on `root.server`, which forms show
 * above the submit button. React Hook Form's own validation errors stay as they are.
 * @param {unknown} error what the mutation threw
 * @param {(name: string, error: { type: string, message: string }) => void} setError RHF's setError
 * @param {string[]} fields the form's field names, so a path the form does not have is not lost
 */
export function applyApiError(error, setError, fields) {
  if (!(error instanceof ApiError)) {
    setError('root.server', { type: 'server', message: GENERIC });
    return;
  }

  let mapped = false;
  for (const { path, message } of error.details) {
    // "variations.0.value" belongs to the variations field array, so match on the first segment too.
    if (fields.includes(path) || fields.includes(path.split('.')[0])) {
      setError(path, { type: 'server', message });
      mapped = true;
    }
  }
  if (!mapped) setError('root.server', { type: 'server', message: error.message });
}

/** Only same-site paths: `next` comes from the URL, and "//evil.example" or "https://…" would be an open redirect. */
export function safeNext(next, fallback = '/projects') {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//')
    ? next
    : fallback;
}
