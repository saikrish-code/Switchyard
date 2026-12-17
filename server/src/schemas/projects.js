import { z } from 'zod';
import { projectParams } from './common.js';

export const createProjectBody = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, 'Name is required.')
    .max(100, 'Name must be at most 100 characters.'),
});

// envKey is only checked for shape here. An unknown environment is a 404 from the service, after
// membership and role checks, so the order of errors matches SPEC section 4.
export const environmentParams = projectParams.extend({
  envKey: z.string().min(1).max(32),
});
