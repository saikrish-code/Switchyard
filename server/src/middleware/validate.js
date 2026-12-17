import { AppError } from '../lib/appError.js';

const LOCATIONS = ['body', 'query', 'params'];

// Body fields keep their plain name so a form can map details straight to inputs.
// Query and path problems get a prefix, because `limit` alone would be ambiguous.
function pathFor(location, segments) {
  const joined = segments.join('.');
  if (location === 'body') return joined || 'body';
  return joined ? `${location}.${joined}` : location;
}

// Zod reports unknown keys as one issue on the parent; the client needs one entry per key.
function detailsFor(location, error) {
  return error.issues.flatMap((issue) => {
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        path: pathFor(location, [...issue.path, key]),
        message: 'Unknown field.',
      }));
    }
    return [{ path: pathFor(location, issue.path), message: issue.message }];
  });
}

/**
 * Validates request parts against Zod schemas and exposes the parsed result on `req.validated`.
 * Express 5 made `req.query` read-only, so parsed values cannot be written back to the request.
 * Handlers must read `req.validated`, never the raw `req.body`.
 * @param {{ body?: import('zod').ZodType, query?: import('zod').ZodType, params?: import('zod').ZodType }} schemas
 */
export function validate(schemas) {
  return function validateRequest(req, _res, next) {
    const validated = {};
    const details = [];

    for (const location of LOCATIONS) {
      const schema = schemas[location];
      if (!schema) continue;

      const result = schema.safeParse(req[location]);
      if (result.success) validated[location] = result.data;
      else details.push(...detailsFor(location, result.error));
    }

    if (details.length > 0) {
      throw new AppError(400, 'VALIDATION_FAILED', 'Request validation failed.', details);
    }
    req.validated = { ...req.validated, ...validated };
    next();
  };
}
