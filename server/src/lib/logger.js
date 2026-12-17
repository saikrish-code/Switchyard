import pino from 'pino';

// SPEC section 9: never log passwords, cookies, SDK keys or evaluation contexts.
// Bodies are not logged at all; these paths cover the headers pino-http does log.
const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

export function createLogger(config) {
  return pino({
    level: config.nodeEnv === 'test' ? 'silent' : 'info',
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  });
}
