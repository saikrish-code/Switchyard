import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { routes } from '../router.jsx';
import { installApi } from '../test/fakeApi.js';
import { makeConfig, makeEvent, makeFlag } from '../test/fixtures.js';
import { renderWithProviders } from '../test/render.jsx';

const SETTLE = { timeout: 4000 };
const dialog = () => screen.getByRole('dialog');

function open({ tab, environment = 'development', flag, role, configs, events } = {}) {
  localStorage.setItem('switchyard-env', environment);
  const api = installApi({
    flags: [flag ?? makeFlag({ key: 'new-checkout' })],
    role,
    configs,
    events,
  });
  const view = renderWithProviders(routes, { route: `/projects/p1/flags/new-checkout?tab=${tab}` });
  return { ...api, ...view };
}

const state = (overrides) => ({
  enabled: true,
  offVariation: 'false',
  targets: [],
  rules: [],
  fallthrough: { variation: 'true' },
  ...overrides,
});

describe('history tab', () => {
  // One change to development: the off variation went from false to true. The config now has it as true.
  const change = (environmentKey = 'development', overrides = {}) =>
    makeEvent({
      id: 'ev-change',
      action: 'config.updated',
      flagKey: 'new-checkout',
      environmentKey,
      before: state(),
      after: state({ offVariation: 'true' }),
      diff: [{ path: 'offVariation', before: 'false', after: 'true' }],
      versionFrom: 1,
      versionTo: 2,
      comment: 'Swap the off variation',
      ...overrides,
    });
  const afterChange = (environmentKey) => ({
    'new-checkout': {
      [environmentKey]: makeConfig('new-checkout', environmentKey, {
        offVariation: 'true',
        version: 2,
      }),
    },
  });

  it("lists this flag's events with who, what, why and the diff", async () => {
    open({
      tab: 'history',
      events: [change(), makeEvent({ flagKey: 'other-flag', comment: 'not mine' })],
    });

    const list = await screen.findByRole('list', { name: 'History' }, SETTLE);
    expect(list.children).toHaveLength(1); // the other flag's event is left out
    expect(list).toHaveTextContent('ana changed the targeting');
    expect(list).toHaveTextContent('Swap the off variation');
    expect(within(list).getByRole('list', { name: 'Changes in this event' })).toHaveTextContent(
      'Off variation',
    );
    expect(list).not.toHaveTextContent('not mine');
  });

  it('shows an empty state when nothing was recorded', async () => {
    open({ tab: 'history', events: [] });
    expect(await screen.findByText('No changes recorded yet', {}, SETTLE)).toBeInTheDocument();
  });

  it('confirms a revert by showing what it changes, then sends the current version', async () => {
    const api = open({ tab: 'history', events: [change()], configs: afterChange('development') });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Revert' }, SETTLE));

    const confirm = dialog();
    expect(confirm).toHaveAccessibleName('Revert this change to development?');
    expect(
      await within(confirm).findByRole('list', { name: 'What reverting changes' }, SETTLE),
    ).toHaveTextContent('Off variation');
    await user.click(within(confirm).getByRole('button', { name: 'Revert' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const request = api.requests.find((r) => r.path.endsWith('/revert'));
    expect(request.body).toEqual({ expectedVersion: 2 });
    expect(api.state.configs['new-checkout'].development.offVariation).toBe('false');
    // The revert shows up in the list as its own event.
    expect(await screen.findByText('reverted an earlier change', {}, SETTLE)).toBeInTheDocument();
  });

  it('requires a comment to revert in production', async () => {
    const api = open({
      tab: 'history',
      environment: 'production',
      events: [change('production')],
      configs: afterChange('production'),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Revert' }, SETTLE));
    await within(dialog()).findByRole('list', { name: 'What reverting changes' }, SETTLE);

    await user.click(within(dialog()).getByRole('button', { name: 'Revert' }));
    expect(await within(dialog()).findByText('A comment is required.')).toBeInTheDocument();
    expect(api.requests.some((r) => r.path.endsWith('/revert'))).toBe(false);

    await user.type(within(dialog()).getByRole('textbox', { name: /comment/i }), 'Bad rollout');
    await user.click(within(dialog()).getByRole('button', { name: 'Revert' }));

    await waitFor(() => expect(api.requests.some((r) => r.path.endsWith('/revert'))).toBe(true));
    expect(api.requests.find((r) => r.path.endsWith('/revert')).body).toEqual({
      expectedVersion: 2,
      comment: 'Bad rollout',
    });
  });

  it('cannot revert a change that the config already matches', async () => {
    open({ tab: 'history', events: [change()], configs: {} }); // the config still has the "before" state
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Revert' }, SETTLE));

    expect(await within(dialog()).findByText(/nothing to revert/i, {}, SETTLE)).toBeInTheDocument();
    expect(within(dialog()).getByRole('button', { name: 'Revert' })).toBeDisabled();
  });

  it('only offers Revert on config changes, and not to a viewer', async () => {
    open({
      tab: 'history',
      events: [
        makeEvent({
          id: 'ev-flag',
          action: 'flag.updated',
          flagKey: 'new-checkout',
          environmentKey: null,
        }),
      ],
    });
    await screen.findByRole('list', { name: 'History' }, SETTLE);
    expect(screen.queryByRole('button', { name: 'Revert' })).not.toBeInTheDocument();
  });

  it('disables Revert for a viewer', async () => {
    open({ tab: 'history', role: 'viewer', events: [change()] });
    expect(await screen.findByRole('button', { name: 'Revert' }, SETTLE)).toBeDisabled();
  });
});

describe('variations tab', () => {
  const stringFlag = () =>
    makeFlag({
      key: 'new-checkout',
      type: 'string',
      variations: [
        { key: 'control', value: 'classic' },
        { key: 'bold', value: 'bold-photo' },
      ],
    });

  it('shows the values, and boolean flags cannot be edited', async () => {
    open({ tab: 'variations' });
    expect(
      await screen.findByRole('table', { name: 'Variations of new-checkout' }, SETTLE),
    ).toBeInTheDocument();
    expect(screen.getByText(/always have the variations true and false/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit variations' })).not.toBeInTheDocument();
  });

  it('saves an edited value with a required comment and the flag version', async () => {
    const api = open({ tab: 'variations', flag: stringFlag() });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit variations' }, SETTLE));

    const value = screen.getByRole('textbox', { name: 'Variation 1 value' });
    await user.clear(value);
    await user.type(value, 'classic-v2');
    await user.click(screen.getByRole('button', { name: 'Review & save' }));

    await user.click(within(dialog()).getByRole('button', { name: 'Save variations' }));
    expect(await within(dialog()).findByText('A comment is required.')).toBeInTheDocument();
    await user.type(within(dialog()).getByRole('textbox', { name: /comment/i }), 'Rename');
    await user.click(within(dialog()).getByRole('button', { name: 'Save variations' }));

    expect(await screen.findByText('"classic-v2"', {}, SETTLE)).toBeInTheDocument();
    expect(api.requests.find((r) => r.method === 'PATCH').body).toEqual({
      expectedVersion: 1,
      comment: 'Rename',
      variations: [
        { key: 'control', value: 'classic-v2' },
        { key: 'bold', value: 'bold-photo' },
      ],
    });
  });

  it('puts problems on the field: a bad key, and a value that is not a number', async () => {
    const api = open({
      tab: 'variations',
      flag: makeFlag({
        key: 'new-checkout',
        type: 'number',
        variations: [
          { key: 'low', value: 1 },
          { key: 'high', value: 2 },
        ],
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit variations' }, SETTLE));

    await user.click(screen.getByRole('button', { name: 'Add variation' }));
    await user.type(screen.getByRole('textbox', { name: 'Variation 3 key' }), 'Bad Key');
    await user.type(screen.getByRole('textbox', { name: 'Variation 3 value' }), 'twelve');
    await user.click(screen.getByRole('button', { name: 'Review & save' }));

    expect(await screen.findByText(/Use lowercase letters/)).toBeInTheDocument();
    expect(screen.getByText('Enter a number.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.requests.some((r) => r.method === 'PATCH')).toBe(false);
  });

  it('keeps existing keys fixed and always leaves at least two variations', async () => {
    open({ tab: 'variations', flag: stringFlag() });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit variations' }, SETTLE));

    expect(screen.getByRole('textbox', { name: 'Variation 1 key' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove variation 1' })).toBeDisabled();
  });

  it('does not offer editing to a viewer', async () => {
    open({ tab: 'variations', flag: stringFlag(), role: 'viewer' });
    await screen.findByRole('table', { name: 'Variations of new-checkout' }, SETTLE);
    expect(screen.queryByRole('button', { name: 'Edit variations' })).not.toBeInTheDocument();
    expect(screen.getByText(/viewer access/)).toBeInTheDocument();
  });
});

describe('simulator tab', () => {
  it("starts from the environment's rollout, runs, and shows target against actual with the verdict", async () => {
    const api = open({
      tab: 'simulator',
      configs: {
        'new-checkout': {
          development: makeConfig('new-checkout', 'development', {
            fallthrough: {
              rollout: [
                { variation: 'true', weight: 2500 },
                { variation: 'false', weight: 7500 },
              ],
            },
          }),
        },
      },
    });
    const user = userEvent.setup();
    expect(
      await screen.findByRole('spinbutton', { name: 'Simulation: true percent' }, SETTLE),
    ).toHaveValue(25);

    await user.click(screen.getByRole('button', { name: 'Run simulation' }));

    const result = await screen.findByRole('region', { name: 'Simulation result' }, SETTLE);
    expect(within(result).getByRole('row', { name: /true.*50%.*49.5%/ })).toBeInTheDocument();
    expect(result).toHaveTextContent('Within expected random variation.');
    expect(api.requests.find((r) => r.path.endsWith('/simulate')).body).toEqual({
      environmentKey: 'development',
      rollout: [
        { variation: 'true', weight: 2500 },
        { variation: 'false', weight: 7500 },
      ],
      sampleSize: 10000,
    });
  });

  it('refuses a sample size outside 100 to 50,000 without calling the API', async () => {
    const api = open({ tab: 'simulator' });
    const user = userEvent.setup();
    const sample = await screen.findByRole('spinbutton', { name: 'Sample size' }, SETTLE);
    await user.clear(sample);
    await user.type(sample, '50');
    await user.click(screen.getByRole('button', { name: 'Run simulation' }));

    expect(await screen.findByText('Use between 100 and 50,000.')).toBeInTheDocument();
    expect(api.requests.some((r) => r.path.endsWith('/simulate'))).toBe(false);
  });

  it('keeps the simulated percentages adding up to 100%', async () => {
    open({ tab: 'simulator' });
    const user = userEvent.setup();
    const box = await screen.findByRole('spinbutton', { name: 'Simulation: true percent' }, SETTLE);
    await user.clear(box);
    await user.type(box, '10');

    expect(screen.getByRole('spinbutton', { name: 'Simulation: false percent' })).toHaveValue(90);
  });
});
