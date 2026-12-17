import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { routes } from '../router.jsx';
import { apiError, installApi } from '../test/fakeApi.js';
import { makeProject } from '../test/fixtures.js';
import { renderWithProviders } from '../test/render.jsx';
import { server } from '../test/server.js';

const SETTLE = { timeout: 4000 };

describe('project list', () => {
  it('lists the projects with the user role in each', async () => {
    installApi({
      projects: [makeProject(), makeProject({ id: 'p2', name: 'Billing', role: 'viewer' })],
    });

    renderWithProviders(routes, { route: '/projects' });

    const billing = await screen.findByRole('link', { name: /Billing/ });
    expect(billing).toHaveAttribute('href', '/projects/p2');
    expect(billing).toHaveTextContent('viewer');
    expect(screen.getByRole('link', { name: /Demo Shop/ })).toHaveTextContent('owner');
  });

  it('shows what to do first when there are no projects', async () => {
    installApi({ projects: [] });

    renderWithProviders(routes, { route: '/projects' });

    expect(await screen.findByRole('heading', { name: 'No projects yet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New project' })).toBeInTheDocument();
  });

  it('shows a skeleton while loading', async () => {
    installApi();

    renderWithProviders(routes, { route: '/projects' });

    expect(await screen.findByLabelText('Loading projects')).toHaveAttribute('aria-busy', 'true');
    await screen.findByRole('link', { name: /Demo Shop/ });
    expect(screen.queryByLabelText('Loading projects')).not.toBeInTheDocument();
  });

  it('shows the error with its request id and recovers on retry', async () => {
    installApi();
    let failing = true;
    server.use(
      http.get('*/api/v1/projects', () =>
        failing
          ? apiError(500, 'INTERNAL_ERROR', 'Something went wrong on our side.')
          : HttpResponse.json({ data: [makeProject()] }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/projects' });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong on our side.');
    expect(alert).toHaveTextContent('Request ID req-test-1');

    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('link', { name: /Demo Shop/ })).toBeInTheDocument();
  });
});

describe('creating a project', () => {
  const KEYS = [
    {
      id: 'e1',
      key: 'development',
      sdkKeyPrefix: 'sy_dev_ab',
      sdkKey: 'sy_dev_ONLY-SHOWN-ONCE-111',
    },
    {
      id: 'e2',
      key: 'production',
      sdkKeyPrefix: 'sy_prod_cd',
      sdkKey: 'sy_prod_ONLY-SHOWN-ONCE-222',
    },
  ];

  function stubCreate(state) {
    const bodies = [];
    server.use(
      http.post('*/api/v1/projects', async ({ request }) => {
        const body = await request.json();
        bodies.push(body);
        const project = makeProject({ id: 'p9', name: body.name });
        state.projects = [project, ...state.projects];
        return HttpResponse.json({ data: { project, environments: KEYS } }, { status: 201 });
      }),
    );
    return bodies;
  }

  async function createBilling(user) {
    await user.click(await screen.findByRole('button', { name: 'New project' }));
    await user.type(screen.getByRole('textbox', { name: 'Project name' }), 'Billing App');
    await user.click(screen.getByRole('button', { name: 'Create project' }));
  }

  it('shows each SDK key once, with a warning and a copy button per key', async () => {
    const { state } = installApi();
    const bodies = stubCreate(state);
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/projects' });

    await createBilling(user);

    const dialog = await screen.findByRole('dialog', { name: 'Billing App is ready' });
    expect(bodies).toEqual([{ name: 'Billing App' }]);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Copy these keys now.');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('shown only once');
    expect(within(dialog).getByLabelText('development SDK key')).toHaveTextContent(
      'sy_dev_ONLY-SHOWN-ONCE-111',
    );
    expect(within(dialog).getByLabelText('production SDK key')).toHaveTextContent(
      'sy_prod_ONLY-SHOWN-ONCE-222',
    );
    expect(within(dialog).getByText('Production')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Copy production SDK key' }));
    expect(await navigator.clipboard.readText()).toBe('sy_prod_ONLY-SHOWN-ONCE-222');
    expect(
      within(dialog)
        .getAllByRole('status')
        .map((s) => s.textContent),
    ).toContain('production SDK key copied');
  });

  it('keeps the keys on screen when Escape is pressed, so a stray key cannot lose them', async () => {
    const { state } = installApi();
    stubCreate(state);
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/projects' });
    await createBilling(user);
    await screen.findByRole('dialog', { name: 'Billing App is ready' });

    await user.keyboard('{Escape}');

    expect(screen.getByRole('dialog', { name: 'Billing App is ready' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
  });

  it('puts keyboard focus inside the dialog when the keys appear', async () => {
    const { state } = installApi();
    stubCreate(state);
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/projects' });

    await createBilling(user);

    const dialog = await screen.findByRole('dialog', { name: 'Billing App is ready' });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement));
  });

  it('opens the new project once the keys are acknowledged, and the keys are gone for good', async () => {
    const { state } = installApi();
    stubCreate(state);
    const user = userEvent.setup();
    const { router } = renderWithProviders(routes, { route: '/projects' });
    await createBilling(user);

    await user.click(await screen.findByRole('button', { name: 'I have saved my keys' }));

    expect(await screen.findByRole('heading', { name: 'Billing App' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/projects/p9');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), SETTLE);
    expect(document.body).not.toHaveTextContent('ONLY-SHOWN-ONCE');
  });

  it('requires a name', async () => {
    installApi();
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/projects' });

    await user.click(await screen.findByRole('button', { name: 'New project' }));
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByText('Name is required.')).toBeInTheDocument();
  });

  it('shows a server rejection under the name field and lets the user try again', async () => {
    installApi();
    server.use(
      http.post('*/api/v1/projects', () =>
        apiError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', [
          { path: 'name', message: 'Name is too long.' },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/projects' });

    await createBilling(user);

    const name = await screen.findByRole('textbox', { name: 'Project name' });
    await waitFor(() => expect(name).toHaveAccessibleDescription('Name is too long.'));
    expect(screen.getByRole('button', { name: 'Create project' })).toBeEnabled();
  });
});
