import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { routes } from '../router.jsx';
import { renderWithProviders } from '../test/render.jsx';

const SECTIONS = [
  'Colour tokens',
  'Typography',
  'Button',
  'Input and Select',
  'Switch',
  'Badge and StatusPill',
  'Card',
  'Tabs',
  'Dialog, Tooltip and Toast',
  'Skeleton and EmptyState',
  'CodeBlock',
  'Kbd',
  'Motion: KPI count-up',
  'Motion: staggered rows',
  'Motion: layout animations',
];

describe('/dev/ui', () => {
  it('shows every primitive in its own section', async () => {
    renderWithProviders(routes, { route: '/dev/ui' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'UI primitives' }),
    ).toBeInTheDocument();
    for (const name of SECTIONS) {
      expect(screen.getByRole('heading', { level: 2, name }), name).toBeInTheDocument();
    }
  });

  it('opens the dialog and shows a toast from the page', async () => {
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/dev/ui' });
    await screen.findByRole('heading', { level: 1, name: 'UI primitives' });

    await user.click(screen.getByRole('button', { name: 'Open dialog' }));
    const dialog = await screen.findByRole('dialog', { name: 'Archive this flag?' });
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText('Flag archived')).toBeInTheDocument();
  });

  it('adds, moves and removes rules in the animated list', async () => {
    const user = userEvent.setup();
    renderWithProviders(routes, { route: '/dev/ui' });
    await screen.findByRole('heading', { level: 1, name: 'UI primitives' });
    const rules = () =>
      within(screen.getByRole('list', { name: 'Rules' })).getAllByRole('listitem');

    await user.click(screen.getByRole('button', { name: 'Add rule' }));
    expect(rules()).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Move Country is IN down' }));
    expect(rules()[0]).toHaveTextContent('Plan is pro or team');
    await user.click(screen.getByRole('button', { name: 'Remove Plan is pro or team' }));

    await screen.findByText('Country is IN');
    await vi_waitFor(() => expect(rules()).toHaveLength(2));
  });
});

const vi_waitFor = (assertion) => import('vitest').then(({ vi }) => vi.waitFor(assertion));
