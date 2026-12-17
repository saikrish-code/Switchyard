import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { AppProviders } from '../app/AppProviders.jsx';
import { configureApi } from '../api/client.js';
import { keys } from '../api/queryKeys.js';

/**
 * Renders routes with a fresh query client per test, so cached data never leaks between tests.
 * Returns the usual render result plus `router` (to read the URL) and `queryClient`.
 */
export function renderWithProviders(routes, { route = '/' } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  // The same wiring as main.jsx: a 401 ends the session in the cache, and RequireAuth does the redirect.
  configureApi({ onUnauthorized: () => queryClient.setQueryData(keys.me, null) });

  const result = render(
    <AppProviders>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AppProviders>,
  );
  return { ...result, router, queryClient };
}
