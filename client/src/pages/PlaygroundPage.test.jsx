import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { routes } from '../router.jsx';
import { installApi } from '../test/fakeApi.js';
import { makeFlag } from '../test/fixtures.js';
import { renderWithProviders } from '../test/render.jsx';

const SETTLE = { timeout: 4000 };
const evaluations = (api) => api.requests.filter((r) => r.path.endsWith('/playground/evaluate'));

function open({ flags, role, environment = 'development' } = {}) {
  localStorage.setItem('switchyard-env', environment);
  const api = installApi({
    flags: flags ?? [makeFlag({ key: 'new-checkout' }), makeFlag({ key: 'legacy-search' })],
    role,
  });
  renderWithProviders(routes, { route: '/projects/p1/playground' });
  return api;
}

const setContext = async (user, text) => {
  const box = await screen.findByRole('textbox', { name: 'Context (JSON)' }, SETTLE);
  await user.clear(box);
  // userEvent treats { and [ as key descriptors, so a JSON literal is pasted instead of typed.
  await user.click(box);
  await user.paste(text);
};

describe('playground', () => {
  it('evaluates all flags in the chosen environment with the starting context', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Evaluate' }, SETTLE));

    const list = await screen.findByRole('list', { name: 'Evaluation results' }, SETTLE);
    expect(list.children).toHaveLength(2);
    expect(evaluations(api)[0].body).toEqual({
      environmentKey: 'development',
      context: { targetingKey: 'user-in-42', country: 'IN', plan: 'free' },
    });
    expect(within(list).getAllByText('Default rule')).toHaveLength(2);
  });

  it('sends the environment picked in the select', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Environment' }, SETTLE),
      'production',
    );
    await user.click(screen.getByRole('button', { name: 'Evaluate' }));

    await waitFor(() => expect(evaluations(api)).toHaveLength(1));
    expect(evaluations(api)[0].body.environmentKey).toBe('production');
  });

  it('evaluates only the chosen flags, and needs at least one', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: 'Chosen flags' }, SETTLE));

    await user.click(screen.getByRole('button', { name: 'Evaluate' }));
    expect(await screen.findByText('Choose at least one flag.')).toBeInTheDocument();
    expect(evaluations(api)).toHaveLength(0);

    await user.click(screen.getByRole('checkbox', { name: /legacy-search/ }));
    await user.click(screen.getByRole('button', { name: 'Evaluate' }));

    await waitFor(() => expect(evaluations(api)).toHaveLength(1));
    expect(evaluations(api)[0].body.flagKeys).toEqual(['legacy-search']);
  });

  it('loads a preset into the editor, including one with no targetingKey', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'No userId' }, SETTLE));
    expect(screen.getByRole('textbox', { name: 'Context (JSON)' })).not.toHaveValue(
      expect.stringContaining('targetingKey'),
    );

    await user.click(screen.getByRole('button', { name: 'Evaluate' }));
    await waitFor(() => expect(evaluations(api)).toHaveLength(1));
    expect(evaluations(api)[0].body.context).toEqual({ country: 'IN' });
  });

  it('shows the problem and sends nothing when the context is invalid', async () => {
    const api = open();
    const user = userEvent.setup();
    await setContext(user, '{"a": {"nested": 1}}');
    await user.click(screen.getByRole('button', { name: 'Evaluate' }));

    expect(await screen.findByText(/Nested values are not allowed/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Context (JSON)' })).toBeInvalid();
    expect(evaluations(api)).toHaveLength(0);
  });

  it('expands a result into the trace with checks, crosses, the bucket and the reason', async () => {
    const api = open();
    api.state.evaluation = [
      {
        flagKey: 'new-checkout',
        value: true,
        variation: 'true',
        reason: 'SPLIT',
        trace: [
          'Evaluating flag "new-checkout".',
          'The flag is enabled.',
          'targetingKey "user-in-42" is not in any individual target.',
          'Rule 1 (India), clause 1: attribute "country" is "IN"; equals ["IN"]: matches.',
          'Rule 1 (India) matches: all 1 clause(s) matched.',
          'Rollout: targetingKey "user-in-42" is in bucket 5752 of 10000, which belongs to variation "true" (buckets 3400 to 6698).',
          'Result: variation "true" (SPLIT).',
        ],
      },
    ];
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Evaluate' }, SETTLE));
    const row = await screen.findByRole('button', { name: /New Checkout|new-checkout/ }, SETTLE);
    expect(row).toHaveAttribute('aria-expanded', 'false');

    await user.click(row);

    expect(row).toHaveAttribute('aria-expanded', 'true');
    const trace = await screen.findByRole('list', { name: 'How new-checkout was decided' });
    expect(within(trace).getAllByText(/^Passed:/)).toHaveLength(3); // enabled, clause, rule
    expect(within(trace).getByText(/^Failed:/)).toBeInTheDocument(); // not an individual target
    expect(
      within(trace).getByRole('img', { name: /Bucket 5752 of 10000, inside 3400 to 6698/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Rollout split').length).toBeGreaterThan(0);
  });

  it('shows an error state when the API fails', async () => {
    const api = open();
    const { server } = await import('../test/server.js');
    const { http, HttpResponse } = await import('msw');
    server.use(
      http.post('*/api/v1/projects/:projectId/playground/evaluate', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'Evaluation is down.', details: [] } },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Evaluate' }, SETTLE));

    expect(await screen.findByText('Evaluation is down.', {}, SETTLE)).toBeInTheDocument();
    expect(api.requests.length).toBeGreaterThan(0);
  });
});
