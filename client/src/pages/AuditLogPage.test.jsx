import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { routes } from '../router.jsx';
import { apiError, installApi } from '../test/fakeApi.js';
import { makeConfig, makeEvent, makeFlag } from '../test/fixtures.js';
import { renderWithProviders } from '../test/render.jsx';

const SETTLE = { timeout: 4000 };
const auditRequests = (api) => api.requests.filter((r) => r.path.endsWith('/audit'));

const state = (overrides) => ({
  enabled: true,
  offVariation: 'false',
  targets: [],
  rules: [],
  fallthrough: { variation: 'true' },
  ...overrides,
});

function open({ events, role, route = '/projects/p1/audit', configs } = {}) {
  localStorage.setItem('switchyard-env', 'development');
  const api = installApi({
    flags: [makeFlag({ key: 'new-checkout' }), makeFlag({ key: 'legacy-search' })],
    events,
    role,
    configs,
  });
  const view = renderWithProviders(routes, { route });
  return { ...api, ...view };
}

describe('audit log', () => {
  it('lists events with actor, flag, environment, reason and diff', async () => {
    open({
      events: [
        makeEvent({
          action: 'config.updated',
          flagKey: 'new-checkout',
          environmentKey: 'production',
          comment: 'Ramp up',
          diff: [{ path: 'offVariation', before: 'false', after: 'true' }],
          before: state(),
          after: state({ offVariation: 'true' }),
        }),
      ],
    });

    const list = await screen.findByRole('list', { name: 'Audit events' }, SETTLE);
    expect(list).toHaveTextContent('ana');
    expect(list).toHaveTextContent('new-checkout');
    expect(list).toHaveTextContent('production');
    expect(list).toHaveTextContent('Ramp up');
    expect(within(list).getByRole('list', { name: 'Changes in this event' })).toHaveTextContent(
      'Off variation',
    );
  });

  it('shows an empty state, and says when filters are the reason', async () => {
    open({ events: [], route: '/projects/p1/audit?flag=legacy-search' });
    expect(
      await screen.findByText('No events match these filters', {}, SETTLE),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('filters by flag and environment, keeps them in the URL, and can clear them', async () => {
    const api = open({
      events: [
        makeEvent({ flagKey: 'new-checkout', environmentKey: 'production' }),
        makeEvent({ flagKey: 'legacy-search', environmentKey: 'development' }),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('list', { name: 'Audit events' }, SETTLE);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Flag' }), 'legacy-search');
    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Audit events' }).children).toHaveLength(1),
    );
    await user.selectOptions(screen.getByRole('combobox', { name: 'Environment' }), 'development');

    await waitFor(() =>
      expect(auditRequests(api).at(-1).query).toMatchObject({
        flagKey: 'legacy-search',
        environment: 'development',
      }),
    );
    expect(api.router.state.location.search).toBe('?flag=legacy-search&environment=development');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Audit events' }).children).toHaveLength(2),
    );
    expect(api.router.state.location.search).toBe('');
  });

  it('reads its filters from the URL', async () => {
    const api = open({
      route: '/projects/p1/audit?flag=new-checkout&environment=production',
      events: [makeEvent({ flagKey: 'new-checkout', environmentKey: 'production' })],
    });
    await screen.findByRole('list', { name: 'Audit events' }, SETTLE);

    expect(screen.getByRole('combobox', { name: 'Flag' })).toHaveValue('new-checkout');
    expect(screen.getByRole('combobox', { name: 'Environment' })).toHaveValue('production');
    expect(auditRequests(api)[0].query).toMatchObject({
      flagKey: 'new-checkout',
      environment: 'production',
    });
  });

  it('loads the next page with the cursor and appends it', async () => {
    const events = Array.from({ length: 25 }, (_, n) =>
      makeEvent({ flagKey: 'new-checkout', comment: `change ${n}` }),
    );
    const api = open({ events });
    const user = userEvent.setup();
    const list = await screen.findByRole('list', { name: 'Audit events' }, SETTLE);
    expect(list.children).toHaveLength(20);

    await user.click(screen.getByRole('button', { name: 'Load more' }));

    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Audit events' }).children).toHaveLength(25),
    );
    expect(auditRequests(api).at(-1).query.cursor).toBe('20');
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('reverts a config change after showing what it changes', async () => {
    const change = makeEvent({
      id: 'ev-1',
      action: 'config.updated',
      flagKey: 'new-checkout',
      environmentKey: 'development',
      before: state(),
      after: state({ offVariation: 'true' }),
      diff: [{ path: 'offVariation', before: 'false', after: 'true' }],
    });
    const api = open({
      events: [change],
      configs: {
        'new-checkout': {
          development: makeConfig('new-checkout', 'development', {
            offVariation: 'true',
            version: 2,
          }),
        },
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Revert' }, SETTLE));

    const dialog = screen.getByRole('dialog');
    expect(
      await within(dialog).findByRole('list', { name: 'What reverting changes' }, SETTLE),
    ).toHaveTextContent('Off variation');
    await user.click(within(dialog).getByRole('button', { name: 'Revert' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.requests.find((r) => r.path.endsWith('/revert')).body).toEqual({
      expectedVersion: 2,
    });
    expect(await screen.findByText('reverted', {}, SETTLE)).toBeInTheDocument();
  });

  it('disables Revert for a viewer', async () => {
    open({
      role: 'viewer',
      events: [
        makeEvent({
          action: 'config.toggled',
          flagKey: 'new-checkout',
          environmentKey: 'development',
        }),
      ],
    });
    expect(await screen.findByRole('button', { name: 'Revert' }, SETTLE)).toBeDisabled();
  });

  it('shows an error with a retry when the log cannot load', async () => {
    localStorage.setItem('switchyard-env', 'development');
    const api = installApi({ flags: [makeFlag({ key: 'new-checkout' })], events: [makeEvent()] });
    api.state.auditError = () => apiError(500, 'INTERNAL_ERROR', 'The log is down.');
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/projects/p1/audit' });

    expect(await screen.findByText('The log is down.', {}, SETTLE)).toBeInTheDocument();
    api.state.auditError = null;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('list', { name: 'Audit events' }, SETTLE)).toBeInTheDocument();
  });
});
