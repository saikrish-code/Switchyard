import { z } from 'zod';

// A 24-character hex string. mongoose.isValidObjectId also accepts any 12-character string, which would pass.
export const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a valid id.');

export const projectParams = z.object({ projectId: objectId });
