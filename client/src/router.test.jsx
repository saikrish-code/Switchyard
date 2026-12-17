import { screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { routes } from './router.jsx';
import { server } from './test/server.js';
import { renderWithProviders } from './test/render.jsx';

describe('placeholder page', () => {
  it('shows the API and database status from /healthz', async () => {
    server.use(http.get('*/healthz', () => HttpResponse.json({ status: 'ok', db: 'up' })));

    renderWithProviders(routes);

    expect(screen.getByRole('status')).toHaveTextContent('Checking the API');
    expect(await screen.findByText('API ok · database up')).toBeInTheDocument();
  });

  it('shows a degraded state when the API reports the database down', async () => {
    server.use(
      http.get('*/healthz', () =>
        HttpResponse.json({ status: 'degraded', db: 'down' }, { status: 503 }),
      ),
    );

    renderWithProviders(routes);

    expect(await screen.findByText('API degraded · database down')).toBeInTheDocument();
  });

  it('shows an unreachable state when the request fails', async () => {
    server.use(http.get('*/healthz', () => HttpResponse.error()));

    renderWithProviders(routes);

    expect(await screen.findByText('API unreachable')).toBeInTheDocument();
  });

  it('renders the not-found page for an unknown route', () => {
    renderWithProviders(routes, { route: '/nowhere' });

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
