import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll } from 'vitest';

/**
 * Call once at the top of a test file. Starts one in-memory replica set for the whole file
 * (transactions need a replica set, ADR 003), connects Mongoose, and empties every collection
 * after each test. deleteMany keeps the indexes, so tests still hit unique constraints.
 * @returns {import('mongoose').Connection} the connection to pass to createApp()
 */
export function useTestDb() {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1 },
      // The library default is 30 s, which a loaded machine can exceed while it elects a primary.
      instanceOpts: [{ launchTimeout: 120_000 }],
    });
    await mongoose.connect(replSet.getUri());
    // Models are registered when the test file imports the app, so build their indexes now:
    // unique constraints must hold in tests exactly as they do in production.
    await mongoose.syncIndexes();
  });

  afterEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await replSet?.stop();
  });

  return mongoose.connection;
}
