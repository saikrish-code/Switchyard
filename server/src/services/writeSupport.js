import { AppError } from '../lib/appError.js';

// Pieces shared by the config and flag write paths (ADR 002, ADR 003).

export const cleanComment = (comment) => (typeof comment === 'string' ? comment.trim() : '');

export function requireComment(comment) {
  if (cleanComment(comment) === '') {
    throw new AppError(422, 'COMMENT_REQUIRED', 'A comment is required for this change.', [
      { path: 'comment', message: 'Explain why you are making this change.' },
    ]);
  }
}

/** 409 carrying the current state, so the UI can show what changed and let the user decide (SPEC D1). */
export function versionConflict(current, what) {
  return new AppError(
    409,
    'VERSION_CONFLICT',
    `This ${what} was changed by someone else. Review the current version and try again.`,
    [{ path: 'expectedVersion', message: `The ${what} is no longer at the version you loaded.` }],
    { current },
  );
}

export const notFound = (what) => new AppError(404, 'NOT_FOUND', `${what} not found.`);

export function flagArchivedError() {
  return new AppError(409, 'FLAG_ARCHIVED', 'This flag is archived. Restore it to change it.');
}
