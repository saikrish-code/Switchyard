import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, Dialog, Input } from './index.js';

afterEach(() => {
  document.getElementById('root')?.remove();
  document.body.style.overflow = '';
});

function Harness({ dismissible = true, withInitialFocus = false, onOpenChange }) {
  const [open, setOpen] = useState(false);
  const target = useRef(null);
  const change = (next) => {
    onOpenChange?.(next);
    setOpen(next);
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <Dialog
        open={open}
        onOpenChange={change}
        dismissible={dismissible}
        title="Archive flag"
        description="It will serve its off variation."
        initialFocusRef={withInitialFocus ? target : undefined}
        footer={
          <>
            <Button onClick={() => change(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => change(false)}>
              Archive
            </Button>
          </>
        }
      >
        <Input label="Comment" />
        <Input ref={target} label="Second field" />
      </Dialog>
    </>
  );
}

const openDialog = async (user) => {
  await user.click(screen.getByRole('button', { name: 'Open' }));
  return screen.findByRole('dialog');
};

describe('Dialog', () => {
  it('renders nothing while closed', () => {
    render(<Harness />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is a modal dialog named by its title and described by its description', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const dialog = await openDialog(user);

    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('Archive flag');
    expect(dialog).toHaveAccessibleDescription('It will serve its off variation.');
  });

  it('moves focus into the dialog, to the first control in its body', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await openDialog(user);

    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveFocus();
  });

  it('focuses the control it is told to', async () => {
    const user = userEvent.setup();
    render(<Harness withInitialFocus />);

    await openDialog(user);

    expect(screen.getByRole('textbox', { name: 'Second field' })).toHaveFocus();
  });

  it('keeps Tab inside: from the last control to the first, and Shift+Tab back', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await openDialog(user);
    const first = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('button', { name: 'Archive' });

    last.focus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  it('closes on Escape and returns focus to the button that opened it', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    await openDialog(user);

    await user.keyboard('{Escape}');

    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  it('closes from the close button, the footer and a click on the backdrop', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);

    await openDialog(user);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await openDialog(user);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await openDialog(user);
    const backdrop = document.querySelector('.bg-overlay');
    await user.pointer({ keys: '[MouseLeft]', target: backdrop });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onOpenChange).toHaveBeenCalledTimes(3);
  });

  it('does not close when the click is inside the dialog', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const dialog = await openDialog(user);

    await user.click(dialog);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('ignores Escape, the backdrop and the close button when a choice is required', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness dismissible={false} onOpenChange={onOpenChange} />);
    await openDialog(user);

    await user.keyboard('{Escape}');
    await user.pointer({ keys: '[MouseLeft]', target: document.querySelector('.bg-overlay') });

    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('stops the page behind from scrolling or taking focus, and gives both back on close', async () => {
    const user = userEvent.setup();
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    render(<Harness />, { container: root });

    await openDialog(user);
    expect(document.body.style.overflow).toBe('hidden');
    expect(root).toHaveAttribute('inert');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(root).not.toHaveAttribute('inert'));
    await waitFor(() => expect(document.body.style.overflow).toBe(''));
  });

  it('lets the page take focus again before it hands focus back, because a browser ignores focus on an inert page', async () => {
    const user = userEvent.setup();
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    render(<Harness />, { container: root });
    const opener = screen.getByRole('button', { name: 'Open' });
    const inertWhenFocused = [];
    const focus = opener.focus.bind(opener);
    opener.focus = () => {
      inertWhenFocused.push(root.hasAttribute('inert'));
      focus();
    };

    await openDialog(user);
    await user.keyboard('{Escape}');

    await waitFor(() => expect(inertWhenFocused).toContain(false));
    expect(inertWhenFocused).not.toContain(true);
  });
});
