import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { apiError } from '../../test/fakeApi.js';
import { makeFlag } from '../../test/fixtures.js';
import { renderWithProviders } from '../../test/render.jsx';
import { server } from '../../test/server.js';
import { CreateFlagDialog, toRequestBody } from './CreateFlagDialog.jsx';

const FORM = {
  key: 'dark-mode',
  name: ' Dark mode ',
  description: ' Night theme ',
  type: 'boolean',
  lifecycle: 'release',
  tags: 'UI, beta  ui',
  variations: [],
};

describe('toRequestBody', () => {
  it('trims text, normalises tags and sends no variations for a boolean flag', () => {
    expect(toRequestBody(FORM)).toEqual({
      key: 'dark-mode',
      name: 'Dark mode',
      description: 'Night theme',
      type: 'boolean',
      lifecycle: 'release',
      tags: ['ui', 'beta'],
    });
  });

  it.each([
    ['string', '20% off', '20% off'],
    ['number', '30', 30],
    ['json', '{"limit": 5}', { limit: 5 }],
  ])('sends %s variation values as that type', (type, text, value) => {
    const body = toRequestBody({
      ...FORM,
      type,
      variations: [
        { key: 'a', value: text },
        { key: 'b', value: text },
      ],
    });

    expect(body.variations).toEqual([
      { key: 'a', value },
      { key: 'b', value },
    ]);
  });
});

function setup() {
  const onOpenChange = vi.fn();
  const posted = [];
  server.use(
    http.post('*/api/v1/projects/p1/flags', async ({ request }) => {
      const body = await request.json();
      posted.push(body);
      return HttpResponse.json({ data: makeFlag({ key: body.key }) }, { status: 201 });
    }),
  );
  const user = userEvent.setup();
  renderWithProviders([
    { path: '/', element: <CreateFlagDialog projectId="p1" open onOpenChange={onOpenChange} /> },
  ]);
  return { user, posted, onOpenChange };
}

const dialog = () => screen.findByRole('dialog', { name: 'Create flag' });
const field = (name) => screen.getByRole('textbox', { name });
const submit = (user) => user.click(screen.getByRole('button', { name: 'Create flag' }));

describe('CreateFlagDialog', () => {
  it('creates a boolean flag with only what the API needs, then closes', async () => {
    const { user, posted, onOpenChange } = setup();
    await dialog();

    await user.type(field('Name'), 'Dark mode');
    await user.type(field('Key'), 'dark-mode');
    await user.type(field('Tags'), 'ui, beta');
    await submit(user);

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(posted).toEqual([
      {
        key: 'dark-mode',
        name: 'Dark mode',
        description: '',
        type: 'boolean',
        lifecycle: 'release',
        tags: ['ui', 'beta'],
      },
    ]);
    expect(await screen.findByText('Flag created')).toBeInTheDocument();
  });

  it('asks for variations when the type needs them, and sends them typed', async () => {
    const { user, posted } = setup();
    await dialog();
    await user.type(field('Name'), 'Shipping threshold');
    await user.type(field('Key'), 'shipping-threshold');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'number');
    await user.type(field('Variation 1 key'), 'standard');
    await user.type(field('Variation 1 value'), '50');
    await user.type(field('Variation 2 key'), 'promo');
    await user.type(field('Variation 2 value'), '30');
    await submit(user);

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      type: 'number',
      variations: [
        { key: 'standard', value: 50 },
        { key: 'promo', value: 30 },
      ],
    });
  });

  it('adds and removes variations, never going below two', async () => {
    const { user } = setup();
    await dialog();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'string');

    expect(screen.getByRole('button', { name: 'Remove variation 1' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Add variation' }));
    expect(field('Variation 3 key')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove variation 3' }));

    expect(screen.queryByRole('textbox', { name: 'Variation 3 key' })).not.toBeInTheDocument();
  });

  it('shows no variation fields for a boolean flag', async () => {
    setup();
    await dialog();

    expect(
      screen.getByText('Boolean flags get the variations true and false automatically.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Variation/ })).not.toBeInTheDocument();
  });

  it('checks the form in the browser and sends nothing while it is invalid', async () => {
    const { user, posted } = setup();
    await dialog();

    await user.type(field('Key'), 'Bad Key');
    await submit(user);

    expect(await screen.findByText('Name is required.')).toBeInTheDocument();
    expect(field('Key')).toHaveAccessibleDescription(/lowercase letters, digits/);
    expect(posted).toHaveLength(0);
  });

  it.each([
    ['number', 'abc', 'Enter a number.'],
    ['json', '{not json', 'Not valid JSON.'],
    ['json', '"just a string"', 'Must be a JSON object or array.'],
  ])('rejects %s value %j with "%s"', async (type, text, message) => {
    const { user } = setup();
    await dialog();
    await user.type(field('Name'), 'X flag');
    await user.type(field('Key'), 'x-flag');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), type);
    await user.type(field('Variation 1 key'), 'a');
    await user.type(field('Variation 1 value'), text.replaceAll('{', '{{'));
    await user.type(field('Variation 2 key'), 'b');
    await user.type(field('Variation 2 value'), text.replaceAll('{', '{{'));
    await submit(user);

    expect(await screen.findAllByText(message)).toHaveLength(2);
  });

  it('rejects duplicate variation keys', async () => {
    const { user } = setup();
    await dialog();
    await user.type(field('Name'), 'X flag');
    await user.type(field('Key'), 'x-flag');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'string');
    await user.type(field('Variation 1 key'), 'a');
    await user.type(field('Variation 1 value'), 'one');
    await user.type(field('Variation 2 key'), 'a');
    await user.type(field('Variation 2 value'), 'two');
    await submit(user);

    expect(await screen.findByText('Variation keys must be unique.')).toBeInTheDocument();
  });

  it('shows a rejected key under the Key field, keeps the dialog open and keeps what was typed', async () => {
    const { user, onOpenChange } = setup();
    server.use(
      http.post('*/api/v1/projects/p1/flags', () =>
        apiError(409, 'FLAG_KEY_TAKEN', 'A flag with this key already exists.', [
          { path: 'key', message: 'Already in use.' },
        ]),
      ),
    );
    await dialog();
    await user.type(field('Name'), 'Dark mode');
    await user.type(field('Key'), 'dark-mode');
    await submit(user);

    await waitFor(() => expect(field('Key')).toHaveAccessibleDescription(/Already in use\./));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(field('Name')).toHaveValue('Dark mode');
    expect(screen.getByRole('button', { name: 'Create flag' })).toBeEnabled();
  });

  it('shows an error that names no field above the buttons', async () => {
    const { user } = setup();
    server.use(
      http.post('*/api/v1/projects/p1/flags', () =>
        apiError(403, 'FORBIDDEN', 'Your role cannot create flags.'),
      ),
    );
    await dialog();
    await user.type(field('Name'), 'Dark mode');
    await user.type(field('Key'), 'dark-mode');
    await submit(user);

    const alert = await within(await dialog()).findByRole('alert');
    expect(alert).toHaveTextContent('Your role cannot create flags.');
  });

  it('closes without sending anything on Cancel', async () => {
    const { user, posted, onOpenChange } = setup();
    await dialog();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(posted).toHaveLength(0);
  });
});
