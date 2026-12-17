import { AppError } from '../lib/appError.js';

// body-parser errors carry `type` and a 4xx `status`; map the ones SPEC section 4 names.
function fromBodyParser(err) {
  if (err.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  }
  if (err.type === 'entity.parse.failed') {
    return new AppError(400, 'VALIDATION_ERROR', 'Request body is not valid JSON.');
  }
  if (err.status >= 400 && err.status < 500 && err.expose) {
    return new AppError(400, 'VALIDATION_ERROR', 'Request could not be read.');
  }
  return null;
}

/** Anything unexpected becomes a generic 500: the real cause is logged, never sent. */
export function toAppError(err) {
  if (err instanceof AppError) return err;
  return fromBodyParser(err) ?? new AppError(500, 'INTERNAL_ERROR', 'Something went wrong.');
}

export function notFoundHandler(_req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', 'Resource not found.'));
}

// Express recognises error middleware by its four parameters, so `_next` must stay.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const appError = toAppError(err);
  if (appError.status >= 500) req.log?.error({ err }, 'unhandled error');

  return res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      details: appError.details,
      requestId: req.id,
    },
  });
}
