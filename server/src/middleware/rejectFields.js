import { AppError } from '../lib/appError.js';

/**
 * Fails with 400 IMMUTABLE_FIELD when the body tries to set a field that can never change, such as a
 * flag's key. A specific code tells the client "this is not editable" instead of "unknown field".
 * Run it before validate(), so the answer does not depend on whatever else is wrong with the body.
 * @param {string[]} fields
 */
export function rejectFields(fields) {
  return function rejectImmutable(req, _res, next) {
    const body = req.body;
    const attempted =
      typeof body === 'object' && body !== null
        ? fields.filter((field) => Object.hasOwn(body, field))
        : [];
    if (attempted.length > 0) {
      throw new AppError(
        400,
        'IMMUTABLE_FIELD',
        'These fields cannot be changed after creation.',
        attempted.map((path) => ({ path, message: 'Cannot be changed.' })),
      );
    }
    next();
  };
}
