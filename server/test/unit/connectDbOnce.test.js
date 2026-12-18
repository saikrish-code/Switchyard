import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectDbOnce, disconnectDb } from '../../src/db/connect.js';

afterEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(mongoose, 'disconnect').mockResolvedValue(); // reset the cache without a real connection
  await disconnectDb();
  vi.restoreAllMocks();
});

describe('connectDbOnce', () => {
  it('connects once, however many times it is called, even before the first attempt finishes', async () => {
    const connect = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);

    const [first, second] = await Promise.all([
      connectDbOnce('mongodb://x/db'),
      connectDbOnce('mongodb://x/db'),
    ]);
    await connectDbOnce('mongodb://x/db');

    expect(connect).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
  });

  it('does not cache a failure, so the next call tries again', async () => {
    const connect = vi
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('Atlas unreachable'))
      .mockResolvedValue(mongoose);

    await expect(connectDbOnce('mongodb://x/db')).rejects.toThrow('Atlas unreachable');
    await expect(connectDbOnce('mongodb://x/db')).resolves.toBe(mongoose.connection);

    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('connects again after a disconnect', async () => {
    const connect = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);
    vi.spyOn(mongoose, 'disconnect').mockResolvedValue();

    await connectDbOnce('mongodb://x/db');
    await disconnectDb();
    await connectDbOnce('mongodb://x/db');

    expect(connect).toHaveBeenCalledTimes(2);
  });
});
