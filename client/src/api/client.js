// The only place the browser talks to the API. Everything else goes through apiRequest(), so error
// handling, the session cookie and the 401 redirect are written once.

const API_BASE = '/api/v1';

/**
 * A failed API call, parsed from the SPEC section 4 error envelope.
 * `details` is `[{ path, message }]`, one per field problem. `current` is only set for
 * VERSION_CONFLICT. `requestId` is what to quote when reporting a problem.
 */
export class ApiError extends Error {
  constructor({ status, code, message, details = [], requestId = null, current } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    this.current = current;
  }

  /** The message for one field, or undefined. `path` is the request field name, for example "email". */
  fieldMessage(path) {
    return this.details.find((detail) => detail.path === path)?.message;
  }
}

const isEnvelope = (body) =>
  typeof body === 'object' &&
  body !== null &&
  typeof body.error?.code === 'string' &&
  typeof body.error?.message === 'string';

// A proxy or load balancer can answer with HTML or nothing. Still an ApiError, so callers handle one type.
async function readError(response) {
  const requestId = response.headers.get('x-request-id');
  let body = null;
  try {
    body = await response.json();
  } catch {
    // Not JSON: fall through to the generic error below.
  }
  if (isEnvelope(body)) {
    return new ApiError({
      status: response.status,
      requestId: body.error.requestId ?? requestId,
      ...body.error,
    });
  }
  return new ApiError({
    status: response.status,
    code: 'UNEXPECTED_RESPONSE',
    message: `The server answered with an unexpected response (${response.status}).`,
    requestId,
  });
}

function buildUrl(path, query) {
  const url = new URL(`${API_BASE}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '')
      url.searchParams.set(key, String(value));
  }
  return url;
}

// 401 UNAUTHENTICATED means the session ended. The handler is set once at startup (main.jsx) so it
// can use the router; before that, and in tests, it does a plain redirect.
let onUnauthorized = () => window.location.assign('/login');

export function configureApi(options) {
  onUnauthorized = options.onUnauthorized;
}

/**
 * @param {string} path under /api/v1, for example '/projects'
 * @param {object} [options]
 * @param {'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'} [options.method]
 * @param {unknown} [options.body] sent as JSON
 * @param {Record<string, unknown>} [options.query] empty values are left out
 * @param {AbortSignal} [options.signal]
 * @param {boolean} [options.skipUnauthorizedRedirect] for calls where 401 is an answer, not a logout (the session check)
 * @returns {Promise<{ data: any, meta?: any }>} the success envelope
 * @throws {ApiError}
 */
export async function apiRequest(
  path,
  { method = 'GET', body, query, signal, skipUnauthorizedRedirect = false } = {},
) {
  let response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      credentials: 'include',
      signal,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check your connection and try again.',
    });
  }

  if (response.status === 204) return { data: null };
  if (!response.ok) {
    const error = await readError(response);
    if (error.status === 401 && error.code === 'UNAUTHENTICATED' && !skipUnauthorizedRedirect)
      onUnauthorized(error);
    throw error;
  }

  try {
    return await response.json();
  } catch {
    throw new ApiError({
      status: response.status,
      code: 'UNEXPECTED_RESPONSE',
      message: 'The server sent a response that could not be read.',
    });
  }
}
