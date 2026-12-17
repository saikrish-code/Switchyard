import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { routes } from '../router.jsx';
import { apiError, installApi } from '../test/fakeApi.js';
import { hoursAgo, makeEvent, makeFlag, makeProject } from '../test/fixtures.js';
import { renderWithProviders } from '../test/render.jsx';
import { server } from '../test/server.js';

const SETTLE = { timeout: 4000 };

const FLAGS = () => [
  makeFlag({
    key: 'new-checkout',
    tags: ['checkout'],
    development: [true, 100],
    production: [true, 25],
  }),
  makeFlag({
    key: 'legacy-search',
    tags: ['search'],
    development: [true, 100],
    production: [true, 100],
    stale: true,
  }),
  makeFlag({ key: 'kill-switch', tags: ['ops'] }),
  makeFlag({ key: 'old-banner', archived: true, archivedAt: hoursAgo(10) }),
];

const open = (api, route = '/projects/p1') => renderWithProviders(routes, { route, ...api });

// A card's number as a screen reader hears it: the count-up animates a visual copy that is hidden from them.
const kpi = (label) => {
  const card = within(screen.getByLabelText('Summary')).getByText(label).closest('div');
  return card.querySelector('.sr-only').textContent;
};

const row = (name) => screen.getByRole('row', { name: new RegExp(name) });

describe('summary cards', () => {
  it('counts flags, production state, partial rollouts, stale flags and recent changes', async () => {
    installApi({
      flags: FLAGS(),
      events: [makeEvent(), makeEvent(), makeEvent({ createdAt: hoursAgo(30) })],
    });

    open();

    await screen.findByRole('row', { name: /New Checkout/ });
    await waitFor(() => expect(kpi('Total flags')).toBe('3'));
    expect(kpi('On in production')).toBe('2');
    expect(kpi('Partial rollouts')).toBe('1');
    expect(kpi('Stale')).toBe('1');
    expect(kpi('Changes in 24h')).toBe('2');
  });

  it('shows a lower bound with a plus when more recent changes exist than one page holds', async () => {
    installApi({ flags: FLAGS(), events: Array.from({ length: 101 }, () => makeEvent()) });

    open();

    await waitFor(() => expect(kpi('Changes in 24h')).toBe('100+'));
  });

  it('lets one card fail on its own, with a retry', async () => {
    const api = installApi({ flags: FLAGS(), events: [makeEvent()] });
    api.state.auditError = () => apiError(500, 'INTERNAL_ERROR', 'Audit is down.');
    const user = userEvent.setup();

    open();

    await waitFor(() => expect(kpi('Total flags')).toBe('3'));
    const retry = await screen.findByRole('button', { name: 'Retry Changes in 24h' });
    api.state.auditError = null;
    await user.click(retry);
    await waitFor(() => expect(kpi('Changes in 24h')).toBe('1'));
  });
});

describe('flag table', () => {
  it('shows each flag with its key, type, state per environment and rollout percentage', async () => {
    installApi({ flags: FLAGS() });

    open();

    const checkout = await screen.findByRole('row', { name: /New Checkout/ });
    expect(within(checkout).getByText('new-checkout')).toBeInTheDocument();
    expect(within(checkout).getByText('boolean')).toBeInTheDocument();
    expect(within(checkout).getByText('checkout')).toBeInTheDocument();
    expect(within(checkout).getByText('On')).toBeInTheDocument();
    expect(within(checkout).getByText('Partial · 25%')).toBeInTheDocument();
    expect(within(row('Kill Switch')).getAllByText('Off')).toHaveLength(2);
    expect(screen.getByRole('columnheader', { name: 'development' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'production' })).toBeInTheDocument();
  });

  it('marks stale flags with the reason, and only those', async () => {
    installApi({ flags: FLAGS() });

    open();

    const legacy = await screen.findByRole('row', { name: /Legacy Search/ });
    expect(within(legacy).getByText('Stale')).toBeInTheDocument();
    expect(legacy).toHaveTextContent(
      'Unchanged for longer than the 40 days expected of a release flag.',
    );
    expect(within(row('New Checkout')).queryByText('Stale')).not.toBeInTheDocument();
  });

  it('hides archived flags by default and shows them under the Archived status', async () => {
    installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    open();
    await screen.findByRole('row', { name: /New Checkout/ });
    expect(screen.queryByRole('row', { name: /Old Banner/ })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'archived');

    const archived = await screen.findByRole('row', { name: /Old Banner/ });
    expect(within(archived).getByText('Archived')).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /New Checkout/ })).not.toBeInTheDocument();
  });

  it('shows skeleton rows while loading and designed content afterwards', async () => {
    installApi({ flags: FLAGS() });

    open();

    expect(await screen.findByLabelText('Loading recent changes')).toBeInTheDocument();
    await screen.findByRole('row', { name: /New Checkout/ });
    await waitFor(() =>
      expect(screen.queryByLabelText('Loading recent changes')).not.toBeInTheDocument(),
    );
  });

  it('explains an empty project and offers to create the first flag', async () => {
    installApi({ flags: [] });
    const user = userEvent.setup();
    open();

    expect(await screen.findByRole('heading', { name: 'No flags yet' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create your first flag' }));

    expect(await screen.findByRole('dialog', { name: 'Create flag' })).toBeInTheDocument();
  });

  it('tells a viewer to ask an editor instead of offering a button that would fail', async () => {
    installApi({ flags: [], role: 'viewer' });

    open();

    expect(await screen.findByText('Ask an editor or owner to create one.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Create your first flag' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create flag/ })).toBeDisabled();
  });

  it('shows the error with a request id, and recovers on retry', async () => {
    const api = installApi({ flags: FLAGS() });
    api.state.flagListError = () => apiError(500, 'INTERNAL_ERROR', 'Could not read flags.');
    const user = userEvent.setup();
    open();

    const alert = await screen.findByRole('alert', {}, SETTLE);
    expect(within(alert).getByText('Could not load flags')).toBeInTheDocument();
    expect(alert).toHaveTextContent('Could not read flags.');
    expect(alert).toHaveTextContent('Request ID req-test-1');

    api.state.flagListError = null;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('row', { name: /New Checkout/ })).toBeInTheDocument();
  });
});

describe('filters', () => {
  it('searches by name or key after a short pause, and puts the search in the URL', async () => {
    const api = installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    const { router } = open();
    await screen.findByRole('row', { name: /New Checkout/ });

    await user.type(screen.getByRole('searchbox', { name: 'Search flags' }), 'legacy');

    await waitFor(() => expect(router.state.location.search).toBe('?q=legacy'), SETTLE);
    expect(await screen.findByRole('row', { name: /Legacy Search/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('row', { name: /New Checkout/ })).not.toBeInTheDocument(),
    );
    const typed = api.requests.filter((r) => r.path === '/projects/p1/flags' && r.query.search);
    expect(typed.map((r) => r.query.search)).toEqual(['legacy']); // one request, not one per keystroke
  });

  it('filters by tag and by status, each in the URL', async () => {
    installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    const { router } = open();
    await screen.findByRole('row', { name: /New Checkout/ });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Tag' }), 'ops');
    expect(await screen.findByRole('row', { name: /Kill Switch/ })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?tag=ops');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tag' }), '');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'stale');

    expect(await screen.findByRole('row', { name: /Legacy Search/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('row', { name: /New Checkout/ })).not.toBeInTheDocument(),
    );
    expect(router.state.location.search).toBe('?status=stale');
  });

  it('reads the filters from the URL, so a shared link shows the same view', async () => {
    installApi({ flags: FLAGS() });

    open(undefined, '/projects/p1?q=legacy&tag=search&status=stale');

    expect(await screen.findByRole('row', { name: /Legacy Search/ })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search flags' })).toHaveValue('legacy');
    expect(screen.getByRole('combobox', { name: 'Tag' })).toHaveValue('search');
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('stale');
  });

  it('offers a tag that is in the URL even when no flag carries it', async () => {
    installApi({ flags: FLAGS() });

    open(undefined, '/projects/p1?tag=gone');

    expect(
      await screen.findByRole('heading', { name: 'No flags match these filters' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Tag' })).toHaveValue('gone');
  });

  it('says when nothing matches and clears every filter with one button', async () => {
    installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    const { router } = open(undefined, '/projects/p1?q=zzz&status=all');

    expect(
      await screen.findByRole('heading', { name: 'No flags match these filters' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(await screen.findByRole('row', { name: /New Checkout/ })).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('searchbox', { name: 'Search flags' })).toHaveValue('');
  });
});

describe('pagination', () => {
  const many = () =>
    Array.from({ length: 45 }, (_, i) =>
      makeFlag({ key: `flag-${String(i + 1).padStart(2, '0')}`, tags: ['bulk'] }),
    );

  it('pages through the list and keeps the page in the URL', async () => {
    installApi({ flags: many() });
    const user = userEvent.setup();
    const { router } = open();

    expect(await screen.findByText('1–20 of 45')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('21–40 of 45')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?page=2');
    expect(screen.getByRole('row', { name: /Flag 21/ })).toBeInTheDocument();
  });

  it('returns to the first page when a filter changes', async () => {
    installApi({ flags: many() });
    const user = userEvent.setup();
    const { router } = open(undefined, '/projects/p1?page=3');
    await screen.findByText('41–45 of 45');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Tag' }), 'bulk');

    await screen.findByText('1–20 of 45');
    expect(router.state.location.search).toBe('?tag=bulk');
  });

  it('treats a nonsense page as the first page', async () => {
    installApi({ flags: many() });

    open(undefined, '/projects/p1?page=banana');

    expect(await screen.findByText('1–20 of 45')).toBeInTheDocument();
  });
});

describe('recent changes', () => {
  it('lists who changed what, where, and when, newest first, with the comment', async () => {
    installApi({
      flags: FLAGS(),
      events: [
        makeEvent({
          action: 'config.toggled',
          flagKey: 'new-checkout',
          after: { enabled: false },
          comment: 'Rolling back.',
        }),
        makeEvent({
          action: 'config.updated',
          flagKey: 'legacy-search',
          environmentKey: 'development',
          actor: { userId: 'u2', email: 'bo@example.com' },
        }),
      ],
    });

    open();

    const feed = await screen.findByRole('region', { name: 'Recent changes' });
    const [first, second] = await within(feed).findAllByRole('listitem');
    expect(first).toHaveTextContent('ana turned off new-checkout');
    expect(first).toHaveTextContent('production');
    expect(first).toHaveTextContent('Rolling back.');
    expect(second).toHaveTextContent('bo changed targeting for legacy-search');
    expect(second).toHaveTextContent('development');
  });

  it('shows the eight latest, not the whole page that was fetched', async () => {
    installApi({ flags: FLAGS(), events: Array.from({ length: 12 }, () => makeEvent()) });

    open();

    const feed = await screen.findByRole('region', { name: 'Recent changes' });
    expect(await within(feed).findAllByRole('listitem')).toHaveLength(8);
  });

  it('has an empty state and an error state with a retry', async () => {
    const api = installApi({ flags: FLAGS(), events: [] });
    api.state.auditError = () => apiError(500, 'INTERNAL_ERROR', 'Audit is down.');
    const user = userEvent.setup();
    open();

    const feed = await screen.findByRole('region', { name: 'Recent changes' });
    const alert = await within(feed).findByRole('alert', {}, SETTLE);
    expect(alert).toHaveTextContent('Could not load changes');

    api.state.auditError = null;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(
      await within(feed).findByRole('heading', { name: 'No changes yet' }),
    ).toBeInTheDocument();
  });
});

describe('keyboard shortcuts', () => {
  it('"/" moves focus to search', async () => {
    installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    open();
    await screen.findByRole('row', { name: /New Checkout/ });

    await user.keyboard('/');

    expect(screen.getByRole('searchbox', { name: 'Search flags' })).toHaveFocus();
    expect(screen.getByRole('searchbox', { name: 'Search flags' })).toHaveValue(''); // the slash is not typed into it
  });

  it('"c" opens the create flag dialog', async () => {
    installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    open();
    await screen.findByRole('row', { name: /New Checkout/ });

    await user.keyboard('c');

    expect(await screen.findByRole('dialog', { name: 'Create flag' })).toBeInTheDocument();
  });

  it('does not steal letters while someone is typing in a field', async () => {
    installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    open();
    await screen.findByRole('row', { name: /New Checkout/ });

    await user.type(screen.getByRole('searchbox', { name: 'Search flags' }), 'c/c');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search flags' })).toHaveValue('c/c');
  });

  it('does nothing for a viewer, who cannot create flags', async () => {
    installApi({ flags: FLAGS(), role: 'viewer' });
    const user = userEvent.setup();
    open();
    await screen.findByRole('row', { name: /New Checkout/ });

    await user.keyboard('c');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create flag/ })).toBeDisabled();
  });
});

describe('creating a flag from the dashboard', () => {
  it('refreshes the list and the totals once the flag exists', async () => {
    const api = installApi({ flags: FLAGS() });
    server.use(
      http.post('*/api/v1/projects/p1/flags', async ({ request }) => {
        const body = await request.json();
        const flag = makeFlag({ key: body.key, name: body.name });
        api.state.flags = [flag, ...api.state.flags];
        return HttpResponse.json({ data: flag }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    open();
    await waitFor(() => expect(kpi('Total flags')).toBe('3'));

    await user.click(screen.getByRole('button', { name: /Create flag/ }));
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'Dark mode');
    await user.type(screen.getByRole('textbox', { name: 'Key' }), 'dark-mode');
    await user.click(screen.getByRole('button', { name: 'Create flag' }));

    expect(await screen.findByRole('row', { name: /Dark mode/ })).toBeInTheDocument();
    await waitFor(() => expect(kpi('Total flags')).toBe('4'));
    expect(await screen.findByText('Flag created')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), SETTLE);
  });

  it('opens with an empty form every time', async () => {
    installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    open();
    await screen.findByRole('row', { name: /New Checkout/ });
    await user.keyboard('c');
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'Half typed');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), SETTLE);

    await user.keyboard('c');

    expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveValue('');
  });
});

describe('environments', () => {
  it('starts in development, without any production marking', async () => {
    installApi({ flags: FLAGS() });

    open();

    expect(
      await screen.findByRole('button', { name: 'Development', pressed: true }),
    ).toBeInTheDocument();
    expect(screen.queryByText('PRODUCTION')).not.toBeInTheDocument();
    expect(screen.queryByTestId('production-strip')).not.toBeInTheDocument();
  });

  it('marks production with a badge and a red strip, and remembers the choice', async () => {
    installApi({ flags: FLAGS() });
    const user = userEvent.setup();
    open();

    await user.click(await screen.findByRole('button', { name: 'Production' }));

    expect(screen.getByText('PRODUCTION')).toBeInTheDocument();
    expect(screen.getByTestId('production-strip')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Production', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'production' })).toHaveClass('text-off-fg');
    expect(localStorage.getItem('switchyard-env')).toBe('production');
  });

  it('opens straight into production when that was the last choice', async () => {
    localStorage.setItem('switchyard-env', 'production');
    installApi({ flags: FLAGS() });

    open();

    expect(await screen.findByText('PRODUCTION')).toBeInTheDocument();
  });

  it('does not show production on pages that are not about an environment', async () => {
    localStorage.setItem('switchyard-env', 'production');
    installApi();

    open(undefined, '/projects');

    await screen.findByRole('link', { name: /Demo Shop/ });
    expect(screen.queryByText('PRODUCTION')).not.toBeInTheDocument();
    expect(screen.queryByTestId('production-strip')).not.toBeInTheDocument();
  });
});

describe('navigation', () => {
  it('switches project from the sidebar', async () => {
    installApi({
      projects: [makeProject(), makeProject({ id: 'p2', name: 'Billing' })],
      flags: FLAGS(),
    });
    const user = userEvent.setup();
    const { router } = open();
    await screen.findByRole('row', { name: /New Checkout/ });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Project' }), 'Billing');

    expect(router.state.location.pathname).toBe('/projects/p2');
  });

  it('shows not found for a project the user cannot see, without offering environments for it', async () => {
    installApi();

    open(undefined, '/projects/zzzz');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Environment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Flags' })).not.toBeInTheDocument();
  });

  it('shows a retryable error when the project itself fails to load', async () => {
    installApi();
    server.use(
      http.get('*/api/v1/projects/p1', () =>
        apiError(500, 'INTERNAL_ERROR', 'Project lookup failed.'),
      ),
    );

    open();

    expect(await screen.findByRole('alert', {}, SETTLE)).toHaveTextContent(
      'Project lookup failed.',
    );
  });

  it('redirects / to the projects page and shows not found for unknown routes', async () => {
    installApi();
    const home = open(undefined, '/');
    await screen.findByRole('heading', { name: 'Projects' });
    expect(home.router.state.location.pathname).toBe('/projects');
    home.unmount();

    open(undefined, '/nowhere');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
