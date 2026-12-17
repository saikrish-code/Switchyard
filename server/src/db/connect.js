import mongoose from 'mongoose';

// Fail within 5 seconds when Atlas is unreachable instead of Mongoose's default 30.
const SERVER_SELECTION_TIMEOUT_MS = 5000;

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS });
  return mongoose.connection;
}

export function disconnectDb() {
  return mongoose.disconnect();
}
