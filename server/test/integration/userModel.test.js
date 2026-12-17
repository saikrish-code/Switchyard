import { describe, expect, it } from 'vitest';
import { User } from '../../src/models/User.js';
import { useTestDb } from '../helpers/db.js';

useTestDb();

const validUser = { email: 'ana@example.com', passwordHash: '$2b$04$hash' };

describe('User model', () => {
  it('trims and lowercases the email', async () => {
    const user = await User.create({ ...validUser, email: '  Ana@Example.COM ' });

    expect(user.email).toBe('ana@example.com');
  });

  it('enforces a unique email at the database, whatever the capitalisation', async () => {
    await User.create(validUser);

    await expect(User.create({ ...validUser, email: 'ANA@example.com' })).rejects.toMatchObject({
      code: 11000,
    });
  });

  it('keeps passwordHash out of queries unless it is requested by name', async () => {
    await User.create(validUser);

    const plain = await User.findOne({ email: validUser.email }).lean();
    const withHash = await User.findOne({ email: validUser.email }).select('+passwordHash').lean();

    expect(plain).not.toHaveProperty('passwordHash');
    expect(withHash.passwordHash).toBe(validUser.passwordHash);
  });

  it('requires an email and a password hash', async () => {
    await expect(User.create({ email: 'ana@example.com' })).rejects.toThrow(/passwordHash/);
    await expect(User.create({ passwordHash: 'x' })).rejects.toThrow(/email/);
  });

  it('records createdAt and updatedAt', async () => {
    const user = await User.create(validUser);

    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });
});
