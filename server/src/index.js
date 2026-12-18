import pino from 'pino';
import { parseEnv } from './config/env.js';
import { connectDbOnce } from './db/connect.js';
import { createApp } from './app.js';

// The entry Vercel runs: it default-exports a request handler instead of listening (server.js is for
// local development and a long-running host). The app and the database connection are built on the
// first request and reused by every later request on the same warm instance.

const bootLogger = pino({ level: 'error' });

function unavailable(res) {
  // Same envelope as every other error (SPEC section 4). No detail: the cause is in the logs.
  res.statusCode = 503;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'The service could not start. Try again shortly.',
        details: [],
      },
    }),
  );
}

/**
 * @param {{ source?: Record<string, string | undefined>, connect?: (uri: string) => Promise<import('mongoose').Connection>, logger?: import('pino').Logger }} [deps]
 *   Injectable so a test can count connections, inject failures and silence the log.
 * @returns {import('node:http').RequestListener}
 */
export function createHandler({
  source = process.env,
  connect = connectDbOnce,
  logger = bootLogger,
} = {}) {
  let appPromise = null;

  async function build() {
    const parsed = parseEnv(source);
    // Names the variables and the rules, never the values (see config/env.js).
    if (!parsed.ok)
      throw new Error(`Invalid environment configuration: ${parsed.errors.join('; ')}`);
    const connection = await connect(parsed.config.mongodbUri);
    return createApp({ config: parsed.config, connection });
  }

  return async (req, res) => {
    let app;
    try {
      appPromise ??= build();
      app = await appPromise;
    } catch (err) {
      appPromise = null; // let the next request try again
      logger.error({ err }, 'could not start the app');
      return unavailable(res);
    }
    return app(req, res);
  };
}

export default createHandler();
