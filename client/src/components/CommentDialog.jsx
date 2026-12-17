import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../api/client.js';
import { applyApiError } from '../lib/forms.js';
import { Button, Dialog, Input } from './ui/index.js';

const COMMENT_MAX = 500;

const schemaFor = (required) =>
  z.object({
    comment: z
      .string()
      .trim()
      .max(COMMENT_MAX, `Comment must be at most ${COMMENT_MAX} characters.`)
      .refine((value) => !required || value.length > 0, 'A comment is required.'),
  });

/**
 * A confirmation that asks why. Used wherever a change to a live flag is made: the comment lands in
 * the audit log, and production requires one (SPEC section 6).
 *
 * `onSubmit(comment)` does the work and may throw. The dialog closes when it resolves. When it
 * throws, `onError(error)` can claim the error (return true) and the dialog closes; otherwise the
 * message is shown in the dialog, under the comment field when the API names it.
 *
 * @param {object} props
 * @param {boolean} props.requireComment true in production, and for flag-wide changes
 * @param {string} [props.requiredLabel] label when the comment is required, if "in production" is not why
 * @param {import('react').ReactNode} [props.children] shown above the comment, such as the changes
 * @param {boolean} [props.disableConfirm] for a confirmation that cannot go ahead (nothing to change)
 */
export function CommentDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  confirmVariant = 'primary',
  requireComment,
  requiredLabel = 'Comment (required in production)',
  onSubmit,
  onError,
  disableConfirm = false,
  size = 'md',
  children,
}) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schemaFor(requireComment)), defaultValues: { comment: '' } });

  // A fresh form each time the dialog opens.
  useEffect(() => {
    if (open) reset({ comment: '' });
  }, [open, reset]);

  async function submit({ comment }) {
    clearErrors('root.server');
    try {
      // No comment means no field, not an empty one, so the audit event stores null rather than "".
      await onSubmit(comment.trim() === '' ? undefined : comment);
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiError && onError?.(error)) {
        onOpenChange(false);
        return;
      }
      applyApiError(error, setError, ['comment']);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !isSubmitting && onOpenChange(next)}
      size={size}
      title={title}
      description={description}
    >
      <form noValidate onSubmit={handleSubmit(submit)} className="flex flex-col gap-4">
        {children}
        <Input
          label={requireComment ? requiredLabel : 'Comment (optional)'}
          autoFocus={!children}
          autoComplete="off"
          error={errors.comment?.message}
          {...register('comment')}
        />
        {errors.root?.server && (
          <p
            role="alert"
            className="rounded-md border border-off/40 bg-off/10 px-3 py-2 text-[13px] text-off-fg"
          >
            {errors.root.server.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={confirmVariant}
            loading={isSubmitting}
            disabled={disableConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
