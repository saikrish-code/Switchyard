import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, Tooltip } from './index.js';

afterEach(() => vi.useRealTimers());

// Fake only the timers the component uses. Faking requestAnimationFrame too leaves motion waiting
// for a frame that never comes once real timers return, and every later animation stalls.
const TIMERS_ONLY = { toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true };

// The exit animation runs on a timer, which can lag when many test files run at once.
const SETTLE = { timeout: 4000 };

const setup = () =>
  render(
    <Tooltip content="Copy the SDK key">
      <Button aria-label="Copy">c</Button>
    </Tooltip>,
  );

describe('Tooltip', () => {
  it('shows nothing until the control is hovered or focused', () => {
    setup();

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('shows at once on keyboard focus, describes the control, and hides on blur', async () => {
    const user = userEvent.setup();
    setup();

    await user.tab();

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip).toHaveTextContent('Copy the SDK key');
    expect(screen.getByRole('button', { name: 'Copy' })).toHaveAccessibleDescription(
      'Copy the SDK key',
    );
    await user.tab();
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument(), SETTLE);
  });

  it('shows after a short delay on hover, not instantly, and hides again when the pointer leaves', async () => {
    vi.useFakeTimers(TIMERS_ONLY);
    setup();
    const anchor = screen.getByRole('button', { name: 'Copy' }).parentElement;

    fireEvent.mouseEnter(anchor);
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(150));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Copy the SDK key');

    // Finish the exit before the test ends: a test must not leave an animation running behind it.
    fireEvent.mouseLeave(anchor);
    act(() => vi.advanceTimersByTime(150));
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument(), SETTLE);
  });

  it('is dismissed by Escape', async () => {
    const user = userEvent.setup();
    setup();
    await user.tab();
    await screen.findByRole('tooltip');

    await user.keyboard('{Escape}');

    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument(), SETTLE);
  });

  it('stays open while the pointer moves onto it, and closes shortly after it leaves', async () => {
    vi.useFakeTimers(TIMERS_ONLY);
    setup();
    const anchor = screen.getByRole('button', { name: 'Copy' }).parentElement;
    fireEvent.mouseEnter(anchor);
    act(() => vi.advanceTimersByTime(350));

    fireEvent.mouseLeave(anchor);
    fireEvent.mouseEnter(screen.getByRole('tooltip'));
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByRole('tooltip'));
    act(() => vi.advanceTimersByTime(150));

    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument(), SETTLE);
  });
});
