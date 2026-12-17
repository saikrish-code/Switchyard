import { config as loadDotenv } from 'dotenv';
import { loadEnv } from './config/env.js';
import { createApp } from './app.js';
import { createLogger } from './lib/logger.js';
import { connectDb, disconnectDb } from './db/connect.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

loadDotenv({ quiet: true });
const config = loadEnv();
const logger = createLogger(config);

let connection;
try {
  connection = await connectDb(config.mongodbUri);
} catch (err) {
  logger.fatal({ err }, 'could not connect to MongoDB');
  process.exit(1);
}

const server = createApp({ config, connection, logger }).listen(config.port, () => {
  logger.info({ port: config.port, env: config.nodeEnv }, 'switchyard api listening');
});

// Stop accepting requests, let in-flight ones finish, then close the database.
function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
  force.unref();
  server.close(async () => {
    await disconnectDb();
    process.exit(0);
  });
  // Idle keep-alive connections would otherwise hold close() open until the force timeout.
  server.closeIdleConnections();
}

// An unhandled rejection outside a request leaves the process in an unknown state: log it and restart.
process.on('unhandledRejection', (err) => {
  logger.fatal({ err }, 'unhandled rejection');
  process.exit(1);
});

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
