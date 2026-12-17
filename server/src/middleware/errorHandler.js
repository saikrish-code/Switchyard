import { AppError } from '../lib/appError.js';

const MONGO_DUPLICATE_KEY = 11000;

// body-parser errors carry `type` and a 4xx `status`.
function fromBodyParser(err) {
  if (err.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  }
  if (err.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON.');
  }
  if (err.status >= 400 && err.status < 500 && err.expose) {
    return new AppError(400, 'VALIDATION_FAILED', 'Request could not be read.');
  }
  return null;
}

// Details name the fields only. `keyValue` and `err.value` hold user data and must not be echoed.
function fromMongo(err) {
  if (err.code === MONGO_DUPLICATE_KEY) {
    const fields = Object.keys(err.keyPattern ?? {});
    return new AppError(
      409,
      'DUPLICATE_KEY',
      'A record with this value already exists.',
      fields.map((path) => ({ path, message: 'Already exists.' })),
    );
  }
  if (err.name === 'CastError') {
    const details = err.path ? [{ path: err.path, message: 'Invalid value.' }] : [];
    return new AppError(400, 'INVALID_ID', 'Invalid identifier.', details);
  }
  return null;
}

/** Anything unexpected becomes a generic 500: the real cause is logged, never sent. */
export function toAppError(err) {
  if (err instanceof AppError) return err;
  return (
    fromBodyParser(err) ??
    fromMongo(err) ??
    new AppError(500, 'INTERNAL_ERROR', 'Something went wrong.')
  );
}

export function notFoundHandler(_req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', 'Resource not found.'));
}

/**
 * @param {{ exposeStack: boolean }} options true everywhere except production. A stack trace
 *   helps while developing and tells an attacker about file paths and libraries in production.
 */
export function createErrorHandler({ exposeStack }) {
  // Express recognises error middleware by its four parameters, so `next` must stay.
  return function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);

    const appError = toAppError(err);
    const isServerError = appError.status >= 500;
    if (isServerError) req.log?.error({ err }, 'unhandled error');

    return res.status(appError.status).json({
      error: {
        code: appError.code,
        message: appError.message,
        details: appError.details,
        ...appError.extra,
        requestId: req.id,
        ...(exposeStack && isServerError && err?.stack ? { stack: err.stack } : {}),
      },
    });
  };
}
