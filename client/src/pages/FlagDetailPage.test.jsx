import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { routes } from '../router.jsx';
import { apiError, installApi } from '../test/fakeApi.js';
import { makeConfig, makeFlag } from '../test/fixtures.js';
import { renderWithProviders } from '../test/render.jsx';
import { server } from '../test/server.js';

const SETTLE = { timeout: 4000 };

// Opens /projects/p1/flags/new-checkout with the environment the person has chosen (stored in localStorage).
function open({ environment = 'development', query = '', role, configs, flag } = {}) {
  localStorage.setItem('switchyard-env', environment);
  const api = installApi({ flags: [flag ?? makeFlag({ key: 'new-checkout' })], role, configs });
  const view = renderWithProviders(routes, { route: `/projects/p1/flags/new-checkout${query}` });
  return { ...api, ...view };
}

const config = (environmentKey, overrides) => makeConfig('new-checkout', environmentKey, overrides);
const serverConfig = (api, environmentKey) => api.state.configs['new-checkout'][environmentKey];
const puts = (api) => api.requests.filter((request) => request.method === 'PUT');

const addTarget = async (user, variation, key) => {
  await user.type(
    await screen.findByRole('textbox', { name: `Targeting keys for ${variation}` }),
    `${key}{Enter}`,
  );
};
const unsavedBar = () => screen.queryByRole('region', { name: 'Unsaved changes' });
const reviewAndSave = (user) => user.click(screen.getByRole('button', { name: 'Review & save' }));
const dialog = () => screen.getByRole('dialog');

describe('flag header', () => {
  it('shows the flag, its tabs, and a not-found page for an unknown flag', async () => {
    const api = open();
    await screen.findByRole('heading', { name: 'New Checkout' }, SETTLE);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Targeting',
      'Variations',
      'History',
      'Simulator',
    ]);
    api.unmount();

    localStorage.setItem('switchyard-env', 'development');
    installApi({ flags: [] });
    renderWithProviders(routes, { route: '/projects/p1/flags/ghost' });
    expect(
      await screen.findByRole('heading', { name: 'Page not found' }, SETTLE),
    ).toBeInTheDocument();
  });

  it('applies ?env= once on arrival, so a link can open production', async () => {
    open({ environment: 'development', query: '?env=production' });
    expect(await screen.findByText('On in production', {}, SETTLE)).toBeInTheDocument();
  });

  it('archives with a required comment and offers restore afterwards', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Archive flag' }, SETTLE));

    await user.click(within(dialog()).getByRole('button', { name: 'Archive' }));
    expect(await within(dialog()).findByText('A comment is required.')).toBeInTheDocument();

    await user.type(within(dialog()).getByRole('textbox', { name: /comment/i }), 'Sunset');
    await user.click(within(dialog()).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByRole('button', { name: 'Restore flag' }, SETTLE)).toBeInTheDocument();
    expect(api.requests.find((r) => r.path.endsWith('/archive')).body).toEqual({
      expectedVersion: 1,
      comment: 'Sunset',
    });
  });
});

describe('kill switch', () => {
  it('asks before turning a flag off and sends nothing if cancelled', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('switch', { name: 'Enabled in development' }, SETTLE));

    expect(dialog()).toHaveAccessibleName('Turn new-checkout off in development?');
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));

    expect(api.requests.some((request) => request.path.endsWith('/toggle'))).toBe(false);
    expect(screen.getByRole('switch', { name: 'Enabled in development' })).toBeChecked();
  });

  it('turns it off outside production without needing a comment', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('switch', { name: 'Enabled in development' }, SETTLE));
    await user.click(within(dialog()).getByRole('button', { name: 'Turn off' }));

    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Enabled in development' })).not.toBeChecked(),
    );
    expect(api.requests.find((r) => r.path.endsWith('/toggle')).body).toEqual({
      expectedVersion: 1,
      enabled: false,
    });
  });

  it('requires a comment in production and sends it with the current version', async () => {
    const api = open({ environment: 'production' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('switch', { name: 'Enabled in production' }, SETTLE));

    await user.click(within(dialog()).getByRole('button', { name: 'Turn off' }));
    expect(await within(dialog()).findByText('A comment is required.')).toBeInTheDocument();
    expect(api.requests.some((request) => request.path.endsWith('/toggle'))).toBe(false);

    await user.type(within(dialog()).getByRole('textbox', { name: /comment/i }), 'Incident 42');
    await user.click(within(dialog()).getByRole('button', { name: 'Turn off' }));

    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Enabled in production' })).not.toBeChecked(),
    );
    expect(api.requests.find((r) => r.path.endsWith('/toggle')).body).toEqual({
      expectedVersion: 1,
      enabled: false,
      comment: 'Incident 42',
    });
  });
});

describe('editing targets and saving', () => {
  it('shows the unsaved bar after an edit and hides it again on Discard', async () => {
    open();
    const user = userEvent.setup();
    expect(await screen.findByRole('switch', { name: /Enabled in/ }, SETTLE)).toBeInTheDocument();
    expect(unsavedBar()).not.toBeInTheDocument();

    await addTarget(user, 'true', 'user-1');
    expect(unsavedBar()).toHaveTextContent('1 change in development');

    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(unsavedBar()).not.toBeInTheDocument());
    expect(screen.queryByText('user-1')).not.toBeInTheDocument();
  });

  it('reviews the diff, saves the full config with expectedVersion, and clears the bar', async () => {
    const api = open();
    const user = userEvent.setup();
    await addTarget(user, 'true', 'user-1');
    await reviewAndSave(user);

    expect(within(dialog()).getByRole('list', { name: 'Changes to save' })).toHaveTextContent(
      'Targets for true',
    );
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(unsavedBar()).not.toBeInTheDocument());
    expect(puts(api)).toHaveLength(1);
    expect(puts(api)[0].body).toEqual({
      expectedVersion: 1,
      enabled: true,
      offVariation: 'false',
      targets: [{ variation: 'true', values: ['user-1'] }],
      rules: [],
      fallthrough: { variation: 'true' },
    });
    expect(serverConfig(api, 'development').version).toBe(2);
  });

  it('needs a comment to save in production', async () => {
    const api = open({ environment: 'production' });
    const user = userEvent.setup();
    await addTarget(user, 'true', 'user-1');
    await reviewAndSave(user);

    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog()).findByText('A comment is required.')).toBeInTheDocument();
    expect(puts(api)).toHaveLength(0);

    await user.type(within(dialog()).getByRole('textbox', { name: /comment/i }), 'Pin a tester');
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0].body.comment).toBe('Pin a tester');
  });

  it('keeps a separate draft per environment', async () => {
    open();
    const user = userEvent.setup();
    await addTarget(user, 'true', 'dev-user');

    await user.click(screen.getByRole('button', { name: 'Production' }));
    expect(
      await screen.findByRole('switch', { name: 'Enabled in production' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('dev-user')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Development' }));
    expect(await screen.findByText('dev-user')).toBeInTheDocument();
  });
});

describe('rules', () => {
  it('adds, reorders and removes rules', async () => {
    open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add rule' }, SETTLE));
    await user.click(screen.getByRole('button', { name: 'Add rule' }));
    await user.type(screen.getByRole('textbox', { name: 'Rule 1 description' }), 'First');
    await user.type(screen.getByRole('textbox', { name: 'Rule 2 description' }), 'Second');

    await user.click(screen.getByRole('button', { name: 'Move rule 1 down' }));
    expect(screen.getByRole('textbox', { name: 'Rule 1 description' })).toHaveValue('Second');
    expect(screen.getByRole('textbox', { name: 'Rule 2 description' })).toHaveValue('First');

    await user.click(screen.getByRole('button', { name: 'Remove rule 1' }));
    // The removed card fades out before it leaves the page.
    await waitFor(() =>
      expect(screen.getAllByRole('textbox', { name: 'Rule 1 description' })).toHaveLength(1),
    );
    expect(screen.getByRole('textbox', { name: 'Rule 1 description' })).toHaveValue('First');
    expect(screen.queryByRole('textbox', { name: 'Rule 2 description' })).not.toBeInTheDocument();
  });

  it('builds a clause with an operator and typed value chips', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add rule' }, SETTLE));

    await user.type(screen.getByRole('textbox', { name: 'Rule 1 clause 1: attribute' }), 'age');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Rule 1 clause 1: operator' }),
      'gte',
    );
    // "is at least" only takes numbers, so the value is stored as a number, not as text.
    await user.type(screen.getByRole('textbox', { name: 'Rule 1 clause 1: values' }), '18{Enter}');
    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0].body.rules).toEqual([
      {
        description: '',
        clauses: [{ attribute: 'age', operator: 'gte', values: [18], negate: false }],
        serve: { variation: 'true' },
      },
    ]);
  });

  it('shows problems only after Review & save, focuses the first, and sends nothing', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add rule' }, SETTLE));
    expect(screen.queryByText('Attribute is required.')).not.toBeInTheDocument();

    await reviewAndSave(user);

    expect(await screen.findByText('Attribute is required.')).toBeInTheDocument();
    expect(screen.getByText('Add at least one value.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Rule 1 clause 1: attribute' })).toHaveFocus();
    expect(puts(api)).toHaveLength(0);
  });

  it('puts the server message on the exact field its path names', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add rule' }, SETTLE));
    await user.type(screen.getByRole('textbox', { name: 'Rule 1 clause 1: attribute' }), 'country');
    await user.type(screen.getByRole('textbox', { name: 'Rule 1 clause 1: values' }), 'IN{Enter}');
    api.state.configWriteError = () =>
      apiError(422, 'INVALID_CONFIG', 'The config is invalid.', [
        {
          path: 'rules.0.clauses.0.attribute',
          message: 'The server does not accept this attribute.',
        },
      ]);

    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));

    const clause = await screen.findByRole('group', { name: 'Rule 1 clause 1' });
    expect(
      await within(clause).findByText('The server does not accept this attribute.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('rollout', () => {
  it('keeps the percentages adding up to 100% as one box changes', async () => {
    const api = open();
    const user = userEvent.setup();
    const group = await screen.findByRole('group', { name: 'Default rule: what to serve' }, SETTLE);
    await user.click(within(group).getByRole('button', { name: 'Percentage rollout' }));

    const trueBox = screen.getByRole('spinbutton', { name: 'Default rule: true percent' });
    await user.clear(trueBox);
    await user.type(trueBox, '30');

    expect(screen.getByRole('spinbutton', { name: 'Default rule: false percent' })).toHaveValue(70);
    expect(screen.getByRole('img', { name: 'Rollout: true 30%, false 70%' })).toBeInTheDocument();

    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(puts(api)[0].body.fallthrough).toEqual({
      rollout: [
        { variation: 'true', weight: 3000 },
        { variation: 'false', weight: 7000 },
      ],
    });
  });
});

describe('conflicts', () => {
  // Someone else saved a different off variation after this page loaded.
  const theySave = (api) => {
    Object.assign(serverConfig(api, 'development'), { version: 2, offVariation: 'true' });
  };

  it('shows their diff on a 409 and does not discard my edits', async () => {
    const api = open();
    const user = userEvent.setup();
    await addTarget(user, 'true', 'user-1');
    theySave(api);

    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));

    const banner = await screen.findByRole('alert', {}, SETTLE);
    expect(banner).toHaveTextContent('Someone else changed this while you were editing');
    expect(within(banner).getByRole('list', { name: 'Their changes' })).toHaveTextContent(
      'Off variation',
    );
    expect(puts(api)[0].body.expectedVersion).toBe(1);
    expect(screen.getByText('user-1')).toBeInTheDocument();
  });

  it('"Reload theirs" drops my edits and shows their version', async () => {
    const api = open();
    const user = userEvent.setup();
    await addTarget(user, 'true', 'user-1');
    theySave(api);
    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('alert', {}, SETTLE);

    await user.click(screen.getByRole('button', { name: 'Reload theirs (discard mine)' }));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.queryByText('user-1')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Off variation' })).toHaveValue('true');
    await waitFor(() => expect(unsavedBar()).not.toBeInTheDocument());
  });

  it('"Reapply mine on top" keeps both changes and saves against their version', async () => {
    const api = open();
    const user = userEvent.setup();
    await addTarget(user, 'true', 'user-1');
    theySave(api);
    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('alert', {}, SETTLE);

    await user.click(screen.getByRole('button', { name: 'Reapply mine on top' }));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByText('user-1')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Off variation' })).toHaveValue('true');

    await reviewAndSave(user);
    const changes = within(dialog()).getByRole('list', { name: 'Changes to save' });
    expect(changes).toHaveTextContent('Targets for true'); // my change...
    expect(changes).not.toHaveTextContent('Off variation'); // ...not theirs, which is already saved
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(puts(api)).toHaveLength(2));
    expect(puts(api)[1].body).toMatchObject({
      expectedVersion: 2,
      offVariation: 'true',
      targets: [{ variation: 'true', values: ['user-1'] }],
    });
  });

  it('says when we both changed the same field, and keeps mine', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Off variation' }, SETTLE),
      'true',
    );
    Object.assign(serverConfig(api, 'development'), { version: 2, offVariation: 'weird' });
    api.state.flags[0].variations.push({ key: 'weird' });
    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));
    await screen.findByRole('alert', {}, SETTLE);

    await user.click(screen.getByRole('button', { name: 'Reapply mine on top' }));

    expect(await screen.findByRole('status')).toHaveTextContent('You both changed offVariation');
    expect(screen.getByRole('combobox', { name: 'Off variation' })).toHaveValue('true');
  });

  it('quietly moves on to a newer version when only the on/off switch changed', async () => {
    const api = open();
    const user = userEvent.setup();
    await addTarget(user, 'true', 'user-1');
    Object.assign(serverConfig(api, 'development'), { version: 2, enabled: false });

    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));

    // The server rejects the stale version, but nothing the draft edits changed, so there is no banner to resolve.
    await waitFor(() => expect(puts(api)).toHaveLength(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await reviewAndSave(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(puts(api)).toHaveLength(2));
    expect(puts(api)[1].body).toMatchObject({ expectedVersion: 2, enabled: false });
  });
});

describe('leaving with unsaved changes', () => {
  it('asks before switching tab, keeps the edit on "Keep editing", and leaves on "Discard and leave"', async () => {
    const { router } = open();
    const user = userEvent.setup();
    await addTarget(user, 'true', 'user-1');

    await user.click(screen.getByRole('tab', { name: 'History' }));
    expect(dialog()).toHaveAccessibleName('Discard unsaved changes?');
    await user.click(within(dialog()).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByText('user-1')).toBeInTheDocument();
    expect(router.state.location.search).not.toContain('history');

    await user.click(screen.getByRole('tab', { name: 'History' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Discard and leave' }));
    await waitFor(() => expect(router.state.location.search).toContain('tab=history'));
  });

  it('does not ask when nothing changed', async () => {
    const { router } = open();
    const user = userEvent.setup();
    await screen.findByRole('switch', { name: /Enabled in/ }, SETTLE);

    await user.click(screen.getByRole('tab', { name: 'History' }));

    await waitFor(() => expect(router.state.location.search).toContain('tab=history'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('without edit rights', () => {
  it('is read-only for a viewer: no archive, switch disabled, fields disabled', async () => {
    open({ role: 'viewer' });
    const toggle = await screen.findByRole('switch', { name: /Enabled in/ }, SETTLE);

    expect(toggle).toBeDisabled();
    expect(screen.getByText(/viewer access/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive flag' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', { name: 'Targeting keys for true' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add rule' })).not.toBeInTheDocument();
  });

  it('is read-only for an archived flag, with the reason', async () => {
    open({ flag: makeFlag({ key: 'new-checkout', archived: true }) });

    expect(
      await screen.findByText(/archived. Restore it to edit/i, {}, SETTLE),
    ).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /Enabled in/ })).toBeDisabled();
  });
});

describe('loading the config fails', () => {
  it('shows an error with a retry that recovers', async () => {
    localStorage.setItem('switchyard-env', 'development');
    installApi({ flags: [makeFlag({ key: 'new-checkout' })] });
    let failing = true;
    server.use(
      http.get('*/api/v1/projects/:projectId/flags/:flagKey/configs/:environmentKey', () =>
        failing
          ? apiError(500, 'INTERNAL_ERROR', 'The config store is down.')
          : HttpResponse.json({ data: config('development') }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/projects/p1/flags/new-checkout' });

    expect(await screen.findByText('The config store is down.', {}, SETTLE)).toBeInTheDocument();
    failing = false;
    await user.click(screen.getByRole('button', { name: /try again|retry/i }));

    expect(
      await screen.findByRole('switch', { name: 'Enabled in development' }, SETTLE),
    ).toBeInTheDocument();
  });
});
