import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { keys } from '../../api/queryKeys.js';
import { routes } from '../../router.jsx';
import { apiError, installApi } from '../../test/fakeApi.js';
import { USER } from '../../test/fixtures.js';
import { renderWithProviders } from '../../test/render.jsx';
import { server } from '../../test/server.js';

const fill = async (user, email, password) => {
  await user.type(await screen.findByRole('textbox', { name: 'Email' }), email);
  await user.type(screen.getByLabelText('Password'), password);
};

describe('signed out', () => {
  it('sends a visitor to /login and remembers the page they asked for', async () => {
    installApi({ user: null });

    const { router } = renderWithProviders(routes, { route: '/projects/p1?tab=x' });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/projects/p1?tab=x')}`);
  });

  it('says so when the API cannot be reached, instead of pretending nobody is signed in', async () => {
    server.use(http.get('*/api/v1/auth/me', () => HttpResponse.error()));

    renderWithProviders(routes, { route: '/projects' });

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('login', () => {
  it('signs in and goes back to the page that was asked for', async () => {
    const { state } = installApi({ user: null });
    server.use(
      http.post('*/api/v1/auth/login', async ({ request }) => {
        expect(await request.json()).toEqual({
          email: 'ana@example.com',
          password: 'a-long-password',
        });
        state.user = USER;
        return HttpResponse.json({ data: { user: USER } });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderWithProviders(routes, { route: '/login?next=%2Fprojects%2Fp1' });

    await fill(user, 'ana@example.com', 'a-long-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Demo Shop' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/projects/p1');
  });

  it('shows the API message for wrong credentials and stays on the page', async () => {
    installApi({ user: null });
    server.use(
      http.post('*/api/v1/auth/login', () =>
        apiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.'),
      ),
    );
    const user = userEvent.setup();
    const { router } = renderWithProviders(routes, { route: '/login' });

    await fill(user, 'ana@example.com', 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
    expect(router.state.location.pathname).toBe('/login');
  });

  it('shows a field error from the server envelope under the field it names', async () => {
    installApi({ user: null });
    server.use(
      http.post('*/api/v1/auth/login', () =>
        apiError(400, 'VALIDATION_FAILED', 'Request validation failed.', [
          { path: 'email', message: 'Enter a valid email address.' },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/login' });

    await fill(user, 'ana@example.com', 'a-long-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const email = await screen.findByRole('textbox', { name: 'Email' });
    await waitFor(() => expect(email).toBeInvalid());
    expect(email).toHaveAccessibleDescription('Enter a valid email address.');
    // The message belongs to the field, so it is not repeated in a banner above the button.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Password')).not.toBeInvalid();
  });

  it('puts a rate-limit answer, which names no field, in the banner above the button', async () => {
    installApi({ user: null });
    server.use(
      http.post('*/api/v1/auth/login', () =>
        apiError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.'),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/login' });

    await fill(user, 'ana@example.com', 'a-long-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Try again later.',
    );
  });

  it('checks the form before sending anything', async () => {
    installApi({ user: null });
    let sent = false;
    server.use(http.post('*/api/v1/auth/login', () => ((sent = true), HttpResponse.json({}))));
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/login' });

    await user.click(await screen.findByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(sent).toBe(false);
  });

  it.each(['//evil.example', 'https://evil.example/phish'])(
    'ignores an off-site next target (%s) after sign in',
    async (next) => {
      installApi();

      const { router } = renderWithProviders(routes, {
        route: `/login?next=${encodeURIComponent(next)}`,
      });

      await screen.findByRole('heading', { name: 'Projects' });
      expect(router.state.location.pathname).toBe('/projects');
    },
  );

  it('keeps the requested page when moving to the register form', async () => {
    installApi({ user: null });
    renderWithProviders(routes, { route: '/login?next=%2Fprojects%2Fp1' });

    const link = await screen.findByRole('link', { name: 'Create an account' });

    expect(link).toHaveAttribute('href', '/register?next=%2Fprojects%2Fp1');
  });
});

describe('register', () => {
  it('rejects a short password in the browser', async () => {
    installApi({ user: null });
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/register' });

    await fill(user, 'ana@example.com', 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Password must be at least 8 characters.')).toBeInTheDocument();
  });

  it('shows a server error under the field it names', async () => {
    installApi({ user: null });
    server.use(
      http.post('*/api/v1/auth/register', () =>
        apiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', [
          { path: 'email', message: 'Already registered.' },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/register' });

    await fill(user, 'ana@example.com', 'a-long-password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const email = await screen.findByRole('textbox', { name: 'Email' });
    await waitFor(() => expect(email).toBeInvalid());
    expect(email).toHaveAccessibleDescription('Already registered.');
  });

  it('creates the account and lands on the projects page', async () => {
    const { state } = installApi({ user: null, projects: [] });
    server.use(
      http.post('*/api/v1/auth/register', () => {
        state.user = USER;
        return HttpResponse.json({ data: { user: USER } }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderWithProviders(routes, { route: '/register' });

    await fill(user, 'ana@example.com', 'a-long-password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'No projects yet' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/projects');
  });
});

describe('a session that ends while the app is open', () => {
  it('sends the user to /login with the current page as the way back', async () => {
    installApi();
    const { router, queryClient } = renderWithProviders(routes, { route: '/projects' });
    await screen.findByRole('link', { name: /Demo Shop/ });

    server.use(
      http.get('*/api/v1/projects', () => apiError(401, 'UNAUTHENTICATED', 'Sign in to continue.')),
    );
    await queryClient.invalidateQueries({ queryKey: keys.projects });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/projects')}`);
  });

  it('is what signing out does too, and the next person sees none of the cached data', async () => {
    const { state } = installApi();
    const user = userEvent.setup();
    const { queryClient } = renderWithProviders(routes, { route: '/projects' });
    await screen.findByRole('link', { name: /Demo Shop/ });

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(state.user).toBeNull();
    expect(queryClient.getQueryData(keys.projects)).toBeUndefined();
  });
});
