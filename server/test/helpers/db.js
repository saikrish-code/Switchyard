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
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri());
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
