import { z } from 'zod';

// bcrypt silently ignores everything after byte 72, so a longer password would be weaker than it looks.
const BCRYPT_MAX_BYTES = 72;
const MIN_PASSWORD_LENGTH = 8;

// Trim and lowercase first, then check the format, so " Ana@Example.com " is accepted and stored as "ana@example.com".
export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long.')
  .pipe(z.email('Enter a valid email address.'));

const withinBcryptLimit = (value) => Buffer.byteLength(value, 'utf8') <= BCRYPT_MAX_BYTES;
const tooLong = `Password must be at most ${BCRYPT_MAX_BYTES} bytes.`;

export const registerBody = z.strictObject({
  email,
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
    .refine(withinBcryptLimit, tooLong),
});

// Login does not repeat the length rule: a wrong password is a 401, not a hint about the policy.
export const loginBody = z.strictObject({
  email,
  password: z.string().min(1, 'Password is required.').refine(withinBcryptLimit, tooLong),
});
