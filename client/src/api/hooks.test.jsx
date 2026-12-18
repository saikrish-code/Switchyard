import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiError, installApi } from '../test/fakeApi.js';
import { makeEvent, makeFlag } from '../test/fixtures.js';
import { server } from '../test/server.js';
import { useAudit } from './audit.js';
import { useFlagConfig, useAllFlags, useCreateFlag, useFlags } from './flags.js';
import { keys } from './queryKeys.js';
import { useCreateProject, useProjects } from './projects.js';

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('useFlags', () => {
  it('sends the filters as a query and returns the page with its meta', async () => {
    const api = installApi({ flags: [makeFlag({ key: 'alpha' }), makeFlag({ key: 'beta' })] });
    const { wrapper } = setup();

    const { result } = renderHook(
      () => useFlags('p1', { search: 'alp', tag: '', status: 'active', page: 1, limit: 20 }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data.items.map((flag) => flag.key)).toEqual(['alpha']);
    expect(result.current.data.meta).toEqual({ page: 1, limit: 20, total: 1 });
    expect(api.requests.find((r) => r.path === '/projects/p1/flags').query).toEqual({
      search: 'alp',
      status: 'active',
      page: '1',
      limit: '20',
    });
  });

  it('keeps the previous page on screen while the next one loads', async () => {
    installApi({ flags: Array.from({ length: 30 }, () => makeFlag()) });
    const { wrapper } = setup();
    const { result, rerender } = renderHook(
      ({ page }) => useFlags('p1', { status: 'active', page, limit: 20 }),
      {
        wrapper,
        initialProps: { page: 1 },
      },
    );
    await waitFor(() => expect(result.current.data?.meta.page).toBe(1));

    rerender({ page: 2 });

    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data.meta.page).toBe(1);
    await waitFor(() => expect(result.current.data.meta.page).toBe(2));
  });

  it('does nothing without a project id', () => {
    const { wrapper } = setup();

    const { result } = renderHook(() => useFlags(undefined, {}), { wrapper });

    expect(result.current.fetchStatus).toBe('idle');
  });
});

describe('useAllFlags', () => {
  it('reads every active page until the total is reached', async () => {
    const api = installApi({ flags: Array.from({ length: 230 }, () => makeFlag()) });
    const { wrapper } = setup();

    const { result } = renderHook(() => useAllFlags('p1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data.items).toHaveLength(230);
    expect(result.current.data.total).toBe(230);
    expect(
      api.requests.filter((r) => r.path === '/projects/p1/flags').map((r) => r.query.page),
    ).toEqual(['1', '2', '3']);
  });
});

describe('useFlagConfig', () => {
  const config = { flagKey: 'alpha', environmentKey: 'production', enabled: true, version: 7 };

  it('loads one flag config in one environment', async () => {
    server.use(
      http.get('*/api/v1/projects/p1/flags/alpha/configs/production', () =>
        HttpResponse.json({ data: config }),
      ),
    );
    const { wrapper } = setup();

    const { result } = renderHook(() => useFlagConfig('p1', 'alpha', 'production'), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(config));
  });

  it('waits until it knows the flag and the environment', () => {
    const { wrapper } = setup();

    const { result } = renderHook(() => useFlagConfig('p1', 'alpha', undefined), { wrapper });

    expect(result.current.fetchStatus).toBe('idle');
  });

  it('exposes the API error, such as a 404 for a flag that does not exist', async () => {
    server.use(
      http.get('*/api/v1/projects/p1/flags/nope/configs/production', () =>
        apiError(404, 'NOT_FOUND', 'Flag not found.'),
      ),
    );
    const { wrapper } = setup();

    const { result } = renderHook(() => useFlagConfig('p1', 'nope', 'production'), { wrapper });

    await waitFor(() => expect(result.current.error?.code).toBe('NOT_FOUND'));
  });
});

describe('useAudit', () => {
  it('passes the filters and returns events with the cursor for the next page', async () => {
    const api = installApi({ events: Array.from({ length: 5 }, () => makeEvent()) });
    const { wrapper } = setup();

    const { result } = renderHook(() => useAudit('p1', { limit: 2, flagKey: 'new-checkout' }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data.items).toHaveLength(2);
    expect(result.current.data.meta.nextCursor).toBe('2'); // the fake's cursor is the offset of the next page
    expect(api.requests.find((r) => r.path === '/projects/p1/audit').query).toEqual({
      limit: '2',
      flagKey: 'new-checkout',
    });
  });
});

describe('mutations refresh what they change', () => {
  it('creating a flag invalidates the list, the totals and every config of the project', async () => {
    installApi({ flags: [makeFlag({ key: 'alpha' })] });
    server.use(
      http.post('*/api/v1/projects/p1/flags', () =>
        HttpResponse.json({ data: makeFlag({ key: 'beta' }) }, { status: 201 }),
      ),
    );
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(keys.flagConfig('p1', 'alpha', 'production'), { version: 1 });
    queryClient.setQueryData(keys.flagList('p1', { page: 1 }), { items: [] });
    queryClient.setQueryData(keys.flagsAll('p1'), { items: [], total: 0 });
    queryClient.setQueryData(keys.projects, []);
    const { result } = renderHook(() => useCreateFlag('p1'), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        key: 'beta',
        name: 'Beta',
        type: 'boolean',
        lifecycle: 'release',
        tags: [],
      }),
    );

    const stale = (key) => queryClient.getQueryState(key).isInvalidated;
    expect(stale(keys.flagConfig('p1', 'alpha', 'production'))).toBe(true);
    expect(stale(keys.flagList('p1', { page: 1 }))).toBe(true);
    expect(stale(keys.flagsAll('p1'))).toBe(true);
    expect(stale(keys.projects)).toBe(false); // unrelated data is left alone
  });

  it('creating a project makes a list that is on screen load again', async () => {
    const api = installApi();
    server.use(
      http.post('*/api/v1/projects', () =>
        HttpResponse.json({ data: { project: {}, environments: [] } }, { status: 201 }),
      ),
    );
    const { wrapper } = setup();
    const projects = renderHook(() => useProjects(), { wrapper });
    await waitFor(() => expect(projects.result.current.isSuccess).toBe(true));
    const create = renderHook(() => useCreateProject(), { wrapper });
    const listRequests = () =>
      api.requests.filter((r) => r.method === 'GET' && r.path === '/projects').length;
    expect(listRequests()).toBe(1);

    await act(() => create.result.current.mutateAsync('New one'));

    await waitFor(() => expect(listRequests()).toBe(2));
  });
});
