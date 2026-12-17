import { z } from 'zod';
import { ROLES } from '../lib/roles.js';
import { email } from './auth.js';
import { objectId, projectParams } from './common.js';

const name = z
  .string()
  .trim()
  .min(1, 'Name is required.')
  .max(100, 'Name must be at most 100 characters.');
const role = z.enum(ROLES, `Must be one of: ${ROLES.join(', ')}.`);

export const createProjectBody = z.strictObject({ name });
export const renameProjectBody = z.strictObject({ name });
export const addMemberBody = z.strictObject({ email, role });
export const changeRoleBody = z.strictObject({ role });
export const memberParams = projectParams.extend({ userId: objectId });

// envKey is only checked for shape here. An unknown environment is a 404 from the service, after
// membership and role checks, so the order of errors matches SPEC section 4.
export const environmentParams = projectParams.extend({
  envKey: z.string().min(1).max(32),
});
