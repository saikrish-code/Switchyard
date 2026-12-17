import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { AppError } from '../lib/appError.js';
import { User } from '../models/User.js';

const MONGO_DUPLICATE_KEY = 11000;

const toPublicUser = (user) => ({ id: String(user._id), email: user.email });

/**
 * Account rules: hashing, credential checks, user lookup. Knows nothing about HTTP or cookies.
 * @param {{ config: { bcryptRounds: number } }} deps
 */
export function createAuthService({ config }) {
  // Compared against when the email is unknown, so a miss costs as much time as a wrong password
  // and response time does not reveal which emails have accounts. Created once, on first use.
  let dummyHash;
  const getDummyHash = () =>
    (dummyHash ??= bcrypt.hash('not-a-real-password', config.bcryptRounds));

  async function register({ email, password }) {
    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    try {
      return toPublicUser(await User.create({ email, passwordHash }));
    } catch (err) {
      // Rely on the unique index, not a read-then-write check: two simultaneous sign-ups both pass a check.
      if (err.code === MONGO_DUPLICATE_KEY) {
        throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', [
          { path: 'email', message: 'Already registered.' },
        ]);
      }
      throw err;
    }
  }

  async function login({ email, password }) {
    const user = await User.findOne({ email }).select('+passwordHash').lean();
    const passwordMatches = await bcrypt.compare(
      password,
      user?.passwordHash ?? (await getDummyHash()),
    );

    // Same message for both failures: telling them apart would let anyone probe for registered emails.
    if (!user || !passwordMatches) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    return toPublicUser(user);
  }

  /** @returns {Promise<{ id: string, email: string } | null>} */
  async function getUserById(id) {
    if (!mongoose.isValidObjectId(id)) return null;
    const user = await User.findById(id).lean();
    return user ? toPublicUser(user) : null;
  }

  return { register, login, getUserById };
}
