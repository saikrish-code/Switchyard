import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { routes } from '../router.jsx';
import { installApi } from '../test/fakeApi.js';
import { renderWithProviders } from '../test/render.jsx';

const SETTLE = { timeout: 4000 };
const OWNER = { userId: 'u1', email: 'ana@example.com', role: 'owner' };
const requests = (api, method, part) =>
  api.requests.filter((r) => r.method === method && r.path.includes(part));

function open({ role, members } = {}) {
  const api = installApi({ role, members: members ?? [{ ...OWNER }] });
  const view = renderWithProviders(routes, { route: '/projects/p1/settings' });
  return { ...api, ...view };
}

describe('project settings: viewing', () => {
  it('shows the name, each environment with its key prefix, and the members', async () => {
    open({ members: [{ ...OWNER }, { userId: 'u2', email: 'bo@example.com', role: 'viewer' }] });

    expect(await screen.findByRole('textbox', { name: 'Project name' }, SETTLE)).toHaveValue(
      'Demo Shop',
    );
    const environments = await screen.findByRole('list', { name: 'Environments' }, SETTLE);
    expect(
      within(environments).getByLabelText('development SDK key starts with sy_dev_ab'),
    ).toBeInTheDocument();
    expect(
      within(environments).getByLabelText('production SDK key starts with sy_prod_cd'),
    ).toBeInTheDocument();
    const members = screen.getByRole('list', { name: 'Members' });
    expect(members).toHaveTextContent('ana@example.com');
    expect(members).toHaveTextContent('You');
    expect(members).toHaveTextContent('bo@example.com');
  });

  it('is read-only for someone who is not an owner', async () => {
    open({ role: 'editor' });

    expect(await screen.findByText(/read-only/, {}, SETTLE)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Project name' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Rotate .* SDK key/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Role of/ })).not.toBeInTheDocument();
  });
});

describe('rename', () => {
  it('saves a new name only when it changed', async () => {
    const api = open();
    const user = userEvent.setup();
    const name = await screen.findByRole('textbox', { name: 'Project name' }, SETTLE);
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();

    await user.clear(name);
    await user.type(name, 'Shop 2');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    await waitFor(() => expect(requests(api, 'PATCH', '/projects/p1')).toHaveLength(1));
    expect(requests(api, 'PATCH', '/projects/p1')[0].body).toEqual({ name: 'Shop 2' });
  });

  it('refuses an empty name without calling the API', async () => {
    const api = open();
    const user = userEvent.setup();
    const name = await screen.findByRole('textbox', { name: 'Project name' }, SETTLE);
    await user.clear(name);
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText('Name is required.')).toBeInTheDocument();
    expect(requests(api, 'PATCH', '/projects/p1')).toHaveLength(0);
  });
});

describe('rotating an SDK key', () => {
  it('warns first, and cancelling sends nothing', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Rotate production SDK key' }, SETTLE),
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Rotate the production SDK key?');
    expect(dialog).toHaveTextContent('stops working immediately');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests(api, 'POST', 'sdk-key/rotate')).toHaveLength(0);
  });

  it('shows the new key once, in a dialog Escape cannot close, and drops it afterwards', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Rotate development SDK key' }, SETTLE),
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Rotate key' }),
    );

    const key = await screen.findByLabelText('development SDK key', {}, SETTLE);
    expect(key).toHaveTextContent('sy_new_zz99-THE-WHOLE-NEW-KEY');
    expect(requests(api, 'POST', 'environments/development/sdk-key/rotate')).toHaveLength(1);

    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('development SDK key')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'I have saved the key' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // Behind it the list now shows only the start of the new key, never the key.
    expect(
      await screen.findByLabelText('development SDK key starts with sy_new_zz99'),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('THE-WHOLE-NEW-KEY');
  });
});

describe('members', () => {
  it('adds a member with a role', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.type(
      await screen.findByRole('textbox', { name: 'Email' }, SETTLE),
      'bo@example.com',
    );
    await user.selectOptions(screen.getByRole('combobox', { name: 'Role' }), 'viewer');
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    expect(
      await within(screen.getByRole('list', { name: 'Members' })).findByText(
        'bo@example.com',
        {},
        SETTLE,
      ),
    ).toBeInTheDocument();
    expect(requests(api, 'POST', '/members')[0].body).toEqual({
      email: 'bo@example.com',
      role: 'viewer',
    });
  });

  it('puts "not registered" and "already a member" under the email field', async () => {
    open({ members: [{ ...OWNER }, { userId: 'u2', email: 'bo@example.com', role: 'editor' }] });
    const user = userEvent.setup();
    const email = await screen.findByRole('textbox', { name: 'Email' }, SETTLE);

    await user.type(email, 'nobody@example.com{Enter}');
    expect(await screen.findByText('Not registered.')).toBeInTheDocument();

    await user.clear(email);
    await user.type(email, 'bo@example.com{Enter}');
    expect(await screen.findByText('Already a member.')).toBeInTheDocument();
    expect(email).toBeInvalid();
  });

  it('checks the email before calling the API', async () => {
    const api = open();
    const user = userEvent.setup();
    await user.type(
      await screen.findByRole('textbox', { name: 'Email' }, SETTLE),
      'not-an-email{Enter}',
    );

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(requests(api, 'POST', '/members')).toHaveLength(0);
  });

  it('changes a role', async () => {
    const api = open({
      members: [{ ...OWNER }, { userId: 'u2', email: 'bo@example.com', role: 'editor' }],
    });
    const user = userEvent.setup();
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Role of bo@example.com' }, SETTLE),
      'viewer',
    );

    await waitFor(() => expect(requests(api, 'PATCH', '/members/u2')).toHaveLength(1));
    expect(requests(api, 'PATCH', '/members/u2')[0].body).toEqual({ role: 'viewer' });
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Role of bo@example.com' })).toHaveValue(
        'viewer',
      ),
    );
  });

  it('cannot demote the last owner, and the list keeps showing owner', async () => {
    open();
    const user = userEvent.setup();
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Role of ana@example.com' }, SETTLE),
      'viewer',
    );

    expect(
      await screen.findByText('A project must keep at least one owner.', {}, SETTLE),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Role of ana@example.com' })).toHaveValue('owner');
  });

  it('removes a member after confirmation, and reports the last-owner error in the dialog', async () => {
    const api = open({
      members: [{ ...OWNER }, { userId: 'u2', email: 'bo@example.com', role: 'editor' }],
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Remove bo@example.com' }, SETTLE));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Remove bo@example.com?');
    await user.click(within(dialog).getByRole('button', { name: 'Remove member' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests(api, 'DELETE', '/members/u2')).toHaveLength(1);
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Members' })).queryByText('bo@example.com'),
      ).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: 'Remove ana@example.com' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove member' }),
    );
    expect(
      await within(screen.getByRole('dialog')).findByText(
        'A project must keep at least one owner.',
      ),
    ).toBeInTheDocument();
  });
});
