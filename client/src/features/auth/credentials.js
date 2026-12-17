import { z } from 'zod';

// The same rules the API enforces (SPEC section 8), checked first so a typo never costs a round trip.
// The server stays the authority: whatever it rejects is shown under the field it names.
const BCRYPT_MAX_BYTES = 72;

const email = z
  .string()
  .trim()
  .min(1, 'Email is required.')
  .pipe(z.email('Enter a valid email address.'));

const withinBcryptLimit = (value) => new TextEncoder().encode(value).length <= BCRYPT_MAX_BYTES;

export const loginSchema = z.object({
  email,
  // No length rule here: a wrong password is "incorrect", not a hint about the policy.
  password: z.string().min(1, 'Password is required.'),
});

export const registerSchema = z.object({
  email,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .refine(withinBcryptLimit, `Password must be at most ${BCRYPT_MAX_BYTES} bytes.`),
});
