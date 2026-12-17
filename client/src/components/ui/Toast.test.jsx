import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, ToastProvider, useToast } from './index.js';

afterEach(() => vi.useRealTimers());

// Fake only what the component uses: faking requestAnimationFrame as well stalls motion's animations.
const TIMERS_ONLY = { toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true };

function Trigger({ options }) {
  const { toast } = useToast();
  return <Button onClick={() => toast(options)}>Notify</Button>;
}

const setup = (options) =>
  render(
    <ToastProvider>
      <Trigger options={options} />
    </ToastProvider>,
  );

describe('Toast', () => {
  it('announces a message politely, with its title and description', async () => {
    const user = userEvent.setup();
    setup({ tone: 'success', title: 'Flag saved', description: 'Now at version 8.' });

    await user.click(screen.getByRole('button', { name: 'Notify' }));

    const toast = await screen.findByRole('status');
    expect(toast).toHaveTextContent('Flag saved');
    expect(toast).toHaveTextContent('Now at version 8.');
    expect(screen.getByRole('list', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('announces an error assertively', async () => {
    const user = userEvent.setup();
    setup({ tone: 'error', title: 'Could not save' });

    await user.click(screen.getByRole('button', { name: 'Notify' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
  });

  it('stacks several toasts', async () => {
    const user = userEvent.setup();
    setup({ title: 'Hello' });

    await user.click(screen.getByRole('button', { name: 'Notify' }));
    await user.click(screen.getByRole('button', { name: 'Notify' }));

    expect(await screen.findAllByRole('status')).toHaveLength(2);
  });

  it('is dismissed by its close button', async () => {
    const user = userEvent.setup();
    setup({ title: 'Flag saved' });
    await user.click(screen.getByRole('button', { name: 'Notify' }));
    await screen.findByRole('status');

    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('goes away by itself after its duration', async () => {
    vi.useFakeTimers(TIMERS_ONLY);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    setup({ title: 'Flag saved', duration: 1000 });
    await user.click(screen.getByRole('button', { name: 'Notify' }));
    expect(await screen.findByRole('status')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1100));

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('stays while the pointer is over it, so it can be read, then resumes', async () => {
    vi.useFakeTimers(TIMERS_ONLY);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    setup({ title: 'Flag saved', duration: 1000 });
    await user.click(screen.getByRole('button', { name: 'Notify' }));
    const toast = await screen.findByRole('status');

    await user.hover(toast);
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole('status')).toBeInTheDocument();
    await user.unhover(toast);
    act(() => vi.advanceTimersByTime(1100));

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('stays until dismissed when the duration is Infinity', async () => {
    vi.useFakeTimers(TIMERS_ONLY);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    setup({ title: 'Sticky', duration: Infinity });
    await user.click(screen.getByRole('button', { name: 'Notify' }));
    await screen.findByRole('status');

    act(() => vi.advanceTimersByTime(60_000));

    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
