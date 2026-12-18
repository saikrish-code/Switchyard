import mongoose from 'mongoose';

// Fail within 5 seconds when Atlas is unreachable instead of Mongoose's default 30.
const SERVER_SELECTION_TIMEOUT_MS = 5000;

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS });
  return mongoose.connection;
}

// Serverless: a warm instance serves many requests, and each new connection costs a TLS handshake to Atlas
// and a slot on its connection limit. The promise (not the connection) is cached, so two requests that
// arrive while the first is still connecting share one attempt instead of starting two.
let pending = null;

/** Like connectDb, but connects once per process. A failed attempt is not cached, so the next request retries. */
export function connectDbOnce(uri) {
  pending ??= connectDb(uri).catch((err) => {
    pending = null;
    throw err;
  });
  return pending;
}

export function disconnectDb() {
  pending = null;
  return mongoose.disconnect();
}
