import { z } from 'zod';
import { LIMITS } from './limits.js';

// A 24-character hex string. mongoose.isValidObjectId also accepts any 12-character string, which would pass.
export const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a valid id.');

export const projectParams = z.object({ projectId: objectId });

// Keys in the URL are only checked for shape: an unknown flag or environment is a 404 after the
// membership and role checks, so the order of errors matches SPEC section 4.
export const flagParams = projectParams.extend({ flagKey: z.string().min(1).max(64) });
export const configParams = flagParams.extend({ envKey: z.string().min(1).max(32) });

/** The version the client was looking at when it made its change (ADR 002). */
export const expectedVersion = z
  .number('expectedVersion is required.')
  .int('expectedVersion must be a whole number.')
  .min(1, 'expectedVersion must be at least 1.');

// Trimmed first, so the limit applies to what is stored. Whether a comment is REQUIRED depends on
// the environment, so that check lives in the service and answers 422 COMMENT_REQUIRED, not 400.
export const comment = z
  .string()
  .trim()
  .max(LIMITS.commentChars, `Comment must be at most ${LIMITS.commentChars} characters.`)
  .optional();
