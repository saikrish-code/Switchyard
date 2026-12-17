import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { createLogger } from './lib/logger.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRouter } from './routes/api.js';
import { healthRouter } from './routes/health.js';

// Scaffold default. SPEC section 8 sets 512 KB for the dashboard API and 32 KB for the SDK API;
// those are applied per router when the config and SDK endpoints land.
const JSON_BODY_LIMIT = '16kb';

/**
 * Builds the app without listening, so tests (Supertest) and server.js share one setup.
 * Dependencies are passed in, never imported, which keeps tests free of process.env.
 * @param {{ config: object, connection: import('mongoose').Connection, logger?: import('pino').Logger }} deps
 */
export function createApp({ config, connection, logger = createLogger(config) }) {
  const app = express();

  // Without this, req.ip behind a proxy is the proxy's address and IP rate limits are shared (ADR 004).
  if (config.trustProxyHops > 0) app.set('trust proxy', config.trustProxyHops);

  app.use(requestLogger(logger));
  app.use(helmet());
  app.use(cookieParser());
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.use(healthRouter({ connection }));
  app.use('/api/v1', apiRouter({ config }));

  app.use(notFoundHandler);
  app.use(createErrorHandler({ exposeStack: !config.isProduction }));
  return app;
}
