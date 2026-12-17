import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { createLogger } from './lib/logger.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRouter } from './routes/api.js';
import { sdkRouter } from './routes/sdk.js';
import { healthRouter } from './routes/health.js';

// SPEC section 8. The SDK router has its own 32 KB limit. This limit also protects data
// integrity: a config at the per-item limits would otherwise outgrow MongoDB's 16 MB document size.
const DASHBOARD_JSON_LIMIT = '512kb';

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

  app.use(healthRouter({ connection }));
  app.use('/sdk/v1', sdkRouter({ config }));
  app.use('/api/v1', express.json({ limit: DASHBOARD_JSON_LIMIT }), apiRouter({ config }));

  app.use(notFoundHandler);
  app.use(createErrorHandler({ exposeStack: !config.isProduction }));
  return app;
}
