import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Switch } from './index.js';

describe('Switch', () => {
  it('is a switch named by its label, with its state in aria-checked', () => {
    const { rerender } = render(
      <Switch checked={false} onCheckedChange={() => {}} label="Enabled" />,
    );

    expect(screen.getByRole('switch', { name: 'Enabled' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    rerender(<Switch checked onCheckedChange={() => {}} label="Enabled" />);
    expect(screen.getByRole('switch', { name: 'Enabled' })).toHaveAttribute('aria-checked', 'true');
  });

  it('asks for the opposite state when clicked', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    const { rerender } = render(
      <Switch checked={false} onCheckedChange={onCheckedChange} label="Enabled" />,
    );

    await user.click(screen.getByRole('switch'));
    rerender(<Switch checked onCheckedChange={onCheckedChange} label="Enabled" />);
    await user.click(screen.getByRole('switch'));

    expect(onCheckedChange.mock.calls).toEqual([[true], [false]]);
  });

  it('toggles with Space and Enter', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Switch checked={false} onCheckedChange={onCheckedChange} label="Enabled" />);

    await user.tab();
    await user.keyboard(' ');
    await user.keyboard('{Enter}');

    expect(screen.getByRole('switch')).toHaveFocus();
    expect(onCheckedChange).toHaveBeenCalledTimes(2);
  });

  it('does nothing while disabled', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Switch checked disabled onCheckedChange={onCheckedChange} label="Enabled" />);

    await user.click(screen.getByRole('switch'));

    expect(screen.getByRole('switch')).toBeDisabled();
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it('can be named by aria-label when the surrounding text already says what it is', () => {
    render(<Switch checked onCheckedChange={() => {}} aria-label="Production" />);

    expect(screen.getByRole('switch', { name: 'Production' })).toBeInTheDocument();
  });
});
