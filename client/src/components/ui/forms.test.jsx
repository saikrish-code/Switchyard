import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, Input, Select } from './index.js';

describe('Button', () => {
  it('is a button that does not submit a form by accident', () => {
    render(<Button>Save</Button>);

    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button');
  });

  it('calls onClick, but not while disabled or loading', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Save</Button>);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    rerender(
      <Button onClick={onClick} disabled>
        Save
      </Button>,
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    rerender(
      <Button onClick={onClick} loading>
        Save
      </Button>,
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps its label and says it is busy while loading', () => {
    render(<Button loading>Saving</Button>);

    const button = screen.getByRole('button', { name: 'Saving' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  it('is operable by keyboard', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);

    await user.tab();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    expect(screen.getByRole('button')).toHaveFocus();
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('can be named by aria-label when it holds only an icon', () => {
    render(<Button aria-label="Copy key">★</Button>);

    expect(screen.getByRole('button', { name: 'Copy key' })).toBeInTheDocument();
  });
});

describe('Input', () => {
  it('is named by its label', () => {
    render(<Input label="Flag name" />);

    expect(screen.getByRole('textbox', { name: 'Flag name' })).toBeInTheDocument();
  });

  it('describes the field with its hint', () => {
    render(<Input label="Flag key" hint="Lowercase only." />);

    expect(screen.getByRole('textbox', { name: 'Flag key' })).toHaveAccessibleDescription(
      'Lowercase only.',
    );
  });

  it('marks the field invalid and reads the error with it', () => {
    render(<Input label="Comment" hint="Why?" error="A comment is required." />);

    const field = screen.getByRole('textbox', { name: 'Comment' });
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription('Why? A comment is required.');
  });

  it('is valid and has no description when there is no error or hint', () => {
    render(<Input label="Name" />);

    const field = screen.getByRole('textbox', { name: 'Name' });
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(field).not.toHaveAttribute('aria-describedby');
  });

  it('gives two inputs separate ids, and honours an explicit id', () => {
    render(
      <>
        <Input label="One" />
        <Input label="Two" />
        <Input label="Three" id="custom" />
      </>,
    );

    const ids = ['One', 'Two', 'Three'].map((name) => screen.getByLabelText(name).id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[2]).toBe('custom');
  });

  it('accepts typing and forwards props and ref', async () => {
    const user = userEvent.setup();
    const ref = { current: null };
    render(<Input ref={ref} label="Name" placeholder="New checkout" maxLength={5} />);

    await user.type(screen.getByLabelText('Name'), 'abcdefgh');

    expect(screen.getByLabelText('Name')).toHaveValue('abcde');
    expect(ref.current).toBe(screen.getByLabelText('Name'));
  });

  it('cannot be edited while disabled', async () => {
    const user = userEvent.setup();
    render(<Input label="Name" disabled />);

    await user.type(screen.getByLabelText('Name'), 'x');

    expect(screen.getByLabelText('Name')).toHaveValue('');
  });
});

describe('Select', () => {
  it('is a labelled combobox whose options can be chosen by keyboard or pointer', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Select label="Lifecycle" defaultValue="release" onChange={onChange}>
        <option value="release">Release</option>
        <option value="ops">Ops</option>
      </Select>,
    );

    const select = screen.getByRole('combobox', { name: 'Lifecycle' });
    await user.selectOptions(select, 'ops');

    expect(select).toHaveValue('ops');
    expect(onChange).toHaveBeenCalled();
  });

  it('marks the field invalid and reads the error', () => {
    render(
      <Select label="Type" error="Pick a type.">
        <option>Boolean</option>
      </Select>,
    );

    const select = screen.getByRole('combobox', { name: 'Type' });
    expect(select).toBeInvalid();
    expect(select).toHaveAccessibleDescription('Pick a type.');
  });
});
