import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';

// Always generate the id: trusting a client-supplied header would let callers forge log correlation.
function assignRequestId(_req, res) {
  const id = randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

function logLevelFor(_req, res, err) {
  if (err || res.statusCode >= 500) return 'error';
  return res.statusCode >= 400 ? 'warn' : 'info';
}

export function requestLogger(logger) {
  return pinoHttp({
    logger,
    genReqId: assignRequestId,
    customLogLevel: logLevelFor,
    // Health checks run every few seconds in production and would drown the log.
    autoLogging: { ignore: (req) => req.url === '/healthz' },
  });
}
