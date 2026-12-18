import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.js';
import { CommentDialog } from './CommentDialog.jsx';

function open({ requireComment, onSubmit = vi.fn().mockResolvedValue(undefined), onError } = {}) {
  const onOpenChange = vi.fn();
  render(
    <CommentDialog
      open
      onOpenChange={onOpenChange}
      title="Save to production"
      description="Applies to every user."
      confirmLabel="Save"
      requireComment={requireComment}
      onSubmit={onSubmit}
      onError={onError}
    />,
  );
  return { onSubmit, onOpenChange };
}

const comment = () => screen.getByRole('textbox', { name: /comment/i });

describe('CommentDialog', () => {
  it('will not save in production without a comment, and says so', async () => {
    const user = userEvent.setup();
    const { onSubmit } = open({ requireComment: true });
    expect(comment()).toHaveAccessibleName('Comment (required in production)');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('A comment is required.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('treats a comment of only spaces as missing', async () => {
    const user = userEvent.setup();
    const { onSubmit } = open({ requireComment: true });

    await user.type(comment(), '    ');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('A comment is required.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('saves with the comment once there is one, then closes', async () => {
    const user = userEvent.setup();
    const { onSubmit, onOpenChange } = open({ requireComment: true });

    await user.type(comment(), 'Ramp to 25%');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('Ramp to 25%'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('lets a non-production save go ahead without a comment, sending none', async () => {
    const user = userEvent.setup();
    const { onSubmit } = open({ requireComment: false });
    expect(comment()).toHaveAccessibleName('Comment (optional)');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(undefined));
  });

  it('refuses a comment over 500 characters', async () => {
    const user = userEvent.setup();
    const { onSubmit } = open({ requireComment: false });

    await user.click(comment());
    await user.paste('x'.repeat(501));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Comment must be at most 500 characters.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows what the server says when it refuses, and stays open', async () => {
    const user = userEvent.setup();
    const failure = new ApiError({
      status: 422,
      code: 'COMMENT_REQUIRED',
      message: 'A comment is required for this change.',
      details: [{ path: 'comment', message: 'Explain why you are making this change.' }],
    });
    const { onOpenChange } = open({
      requireComment: false,
      onSubmit: vi.fn().mockRejectedValue(failure),
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Explain why you are making this change.')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
