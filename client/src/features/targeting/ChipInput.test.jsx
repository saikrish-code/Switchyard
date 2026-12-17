import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChipInput } from './ChipInput.jsx';

const setup = (props = {}) => {
  const onAdd = vi.fn();
  const onRemove = vi.fn();
  render(<ChipInput label="Keys" chips={[]} onAdd={onAdd} onRemove={onRemove} {...props} />);
  return {
    onAdd,
    onRemove,
    user: userEvent.setup(),
    box: () => screen.getByRole('textbox', { name: 'Keys' }),
  };
};

describe('ChipInput', () => {
  it('adds what is typed on Enter, trimmed', async () => {
    const { onAdd, user, box } = setup();
    await user.type(box(), '  user-1  {Enter}');
    expect(onAdd).toHaveBeenCalledWith(['user-1']);
    expect(box()).toHaveValue('');
  });

  it('ends a value at a comma', async () => {
    const { onAdd, user, box } = setup();
    await user.type(box(), 'IN,');
    expect(onAdd).toHaveBeenCalledWith(['IN']);
  });

  it('splits a pasted list on commas and new lines and drops empties', async () => {
    const { onAdd, user, box } = setup();
    await user.click(box());
    await user.paste('a, b\nc,,  ,d');
    expect(onAdd).toHaveBeenCalledWith(['a', 'b', 'c', 'd']);
  });

  it('adds nothing for blank input', async () => {
    const { onAdd, user, box } = setup();
    await user.type(box(), '   {Enter}');
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('gives every chip its own remove button, named after it', async () => {
    const { onRemove, user } = setup({
      chips: [
        { id: '1', text: 'a' },
        { id: '2', text: 'b' },
      ],
    });
    await user.click(screen.getByRole('button', { name: 'Remove b' }));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it("lists a chip's own problem next to its text, and the list's problem on the box", () => {
    setup({ chips: [{ id: '1', text: 'x', error: 'Not a number.' }], error: 'Add at least 2.' });
    expect(screen.getByText(/Not a number\./)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Keys' })).toBeInvalid();
  });

  it('shows only the chips when disabled', () => {
    setup({ disabled: true, chips: [{ id: '1', text: 'a' }] });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove a' })).not.toBeInTheDocument();
    expect(screen.getByText('a')).toBeInTheDocument();
  });
});
