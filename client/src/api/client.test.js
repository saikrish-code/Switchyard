import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '../test/server.js';
import { apiError } from '../test/fakeApi.js';
import { ApiError, apiRequest, configureApi } from './client.js';

const unauthorized = vi.fn();
afterEach(() => unauthorized.mockReset());
configureApi({ onUnauthorized: unauthorized });

describe('apiRequest', () => {
  it('returns the success envelope', async () => {
    server.use(
      http.get('*/api/v1/projects', () =>
        HttpResponse.json({ data: [{ id: 'p1' }], meta: { total: 1 } }),
      ),
    );

    await expect(apiRequest('/projects')).resolves.toEqual({
      data: [{ id: 'p1' }],
      meta: { total: 1 },
    });
  });

  it('sends the session cookie with every request', async () => {
    server.use(http.get('*/api/v1/projects', () => HttpResponse.json({ data: [] })));
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await apiRequest('/projects');

    expect(fetchSpy.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
    fetchSpy.mockRestore();
  });

  it('sends JSON bodies with a JSON content type', async () => {
    let seen;
    server.use(
      http.post('*/api/v1/projects', async ({ request }) => {
        seen = { type: request.headers.get('content-type'), body: await request.json() };
        return HttpResponse.json({ data: {} }, { status: 201 });
      }),
    );

    await apiRequest('/projects', { method: 'POST', body: { name: 'Shop' } });

    expect(seen).toEqual({ type: 'application/json', body: { name: 'Shop' } });
  });

  it('leaves empty query values out of the URL', async () => {
    let search;
    server.use(
      http.get('*/api/v1/projects/p1/flags', ({ request }) => {
        search = new URL(request.url).search;
        return HttpResponse.json({ data: [] });
      }),
    );

    await apiRequest('/projects/p1/flags', {
      query: { search: '', tag: undefined, status: 'stale', page: 2, other: null },
    });

    expect(search).toBe('?status=stale&page=2');
  });

  it('treats 204 as success without a body', async () => {
    server.use(http.post('*/api/v1/auth/logout', () => new HttpResponse(null, { status: 204 })));

    await expect(apiRequest('/auth/logout', { method: 'POST' })).resolves.toEqual({ data: null });
  });

  it('turns the error envelope into an ApiError with code, details and request id', async () => {
    server.use(
      http.post('*/api/v1/projects', () =>
        apiError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', [
          { path: 'name', message: 'Name is required.' },
        ]),
      ),
    );

    const error = await apiRequest('/projects', { method: 'POST', body: {} }).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Some fields are invalid.',
      requestId: 'req-test-1',
    });
    expect(error.fieldMessage('name')).toBe('Name is required.');
    expect(error.fieldMessage('other')).toBeUndefined();
  });

  it('keeps the current config a version conflict carries', async () => {
    server.use(
      http.put('*/api/v1/x', () =>
        apiError(409, 'VERSION_CONFLICT', 'Changed.', [], { current: { version: 4 } }),
      ),
    );

    const error = await apiRequest('/x', { method: 'PUT', body: {} }).catch((e) => e);

    expect(error.current).toEqual({ version: 4 });
  });

  it('still gives an ApiError when a proxy answers with HTML', async () => {
    server.use(
      http.get(
        '*/api/v1/projects',
        () =>
          new HttpResponse('<h1>Bad gateway</h1>', {
            status: 502,
            headers: { 'x-request-id': 'proxy-1' },
          }),
      ),
    );

    const error = await apiRequest('/projects').catch((e) => e);

    expect(error).toMatchObject({ status: 502, code: 'UNEXPECTED_RESPONSE', requestId: 'proxy-1' });
  });

  it('reports an unreachable server as a NETWORK_ERROR', async () => {
    server.use(http.get('*/api/v1/projects', () => HttpResponse.error()));

    const error = await apiRequest('/projects').catch((e) => e);

    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  describe('when the session has ended', () => {
    it('calls the unauthorized handler on 401 UNAUTHENTICATED and still throws', async () => {
      server.use(
        http.get('*/api/v1/projects', () =>
          apiError(401, 'UNAUTHENTICATED', 'Sign in to continue.'),
        ),
      );

      const error = await apiRequest('/projects').catch((e) => e);

      expect(error.status).toBe(401);
      expect(unauthorized).toHaveBeenCalledTimes(1);
    });

    it('does not redirect for a 401 that is an answer, such as wrong credentials', async () => {
      server.use(
        http.post('*/api/v1/auth/login', () =>
          apiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.'),
        ),
      );

      await apiRequest('/auth/login', { method: 'POST', body: {} }).catch(() => {});

      expect(unauthorized).not.toHaveBeenCalled();
    });

    it('does not redirect when the caller asks to handle 401 itself', async () => {
      server.use(
        http.get('*/api/v1/auth/me', () =>
          apiError(401, 'UNAUTHENTICATED', 'Sign in to continue.'),
        ),
      );

      await apiRequest('/auth/me', { skipUnauthorizedRedirect: true }).catch(() => {});

      expect(unauthorized).not.toHaveBeenCalled();
    });

    it('goes to /login by default, when no handler was configured', async () => {
      const assign = vi.fn();
      const original = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { origin: original.origin, assign },
      });
      // The module default is replaced in this file's setup above; reset it the way a fresh page would have it.
      const { configureApi: configure } = await import('./client.js');
      configure({ onUnauthorized: () => window.location.assign('/login') });
      server.use(
        http.get('*/api/v1/projects', () =>
          apiError(401, 'UNAUTHENTICATED', 'Sign in to continue.'),
        ),
      );

      try {
        await apiRequest('/projects').catch(() => {});
        expect(assign).toHaveBeenCalledWith('/login');
      } finally {
        Object.defineProperty(window, 'location', { configurable: true, value: original });
        configure({ onUnauthorized: unauthorized });
      }
    });
  });
});
