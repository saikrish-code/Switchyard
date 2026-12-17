import mongoose from 'mongoose';

/**
 * Runs `work(session)` in a MongoDB transaction and returns its result (ADR 003).
 * `withTransaction` re-runs the callback on transient errors such as a write conflict, so `work`
 * may execute more than once: keep it to database operations, and pass `{ session }` to every one.
 * A query that forgets the session silently runs outside the transaction.
 * @template T
 * @param {(session: import('mongoose').ClientSession) => Promise<T>} work
 * @returns {Promise<T>}
 */
export async function runInTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(
      async () => {
        result = await work(session);
      },
      { writeConcern: { w: 'majority' } },
    );
    return result;
  } finally {
    await session.endSession();
  }
}
