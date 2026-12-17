import { z } from 'zod';
import { decodeCursor } from '../lib/cursor.js';

export const auditEventParams = z.object({
  projectId: z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a valid id.'),
  eventId: z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a valid id.'),
});

export const listAuditQuery = z.strictObject({
  flagKey: z.string().trim().min(1).max(64).optional(),
  environment: z.string().trim().min(1).max(32).optional(),
  cursor: z
    .string()
    .max(100)
    .transform((value, ctx) => {
      const id = decodeCursor(value);
      if (id === null) ctx.addIssue({ code: 'custom', message: 'Not a valid cursor.' });
      return id;
    })
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
