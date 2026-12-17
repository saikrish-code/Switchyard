import { AppError } from '../lib/appError.js';
import { findEnvironmentBySdkKey } from '../services/environmentService.js';

const BEARER = /^Bearer +(\S+)$/i;

/** @returns {string | null} the token from `Authorization: Bearer <token>` */
export function bearerToken(header) {
  const match = typeof header === 'string' ? BEARER.exec(header) : null;
  return match ? match[1] : null;
}

/**
 * Authenticates an SDK request by its key (SPEC section 9). The key alone names the project and
 * environment, so there is no id to send and none to mismatch. Sets `req.sdk.environment`.
 * Every failure gets the same answer: a caller cannot tell a malformed key from a rotated one.
 * @param {{ limiters: { invalidKey: Function, perEnvironment: Function } }} deps
 */
export function createSdkAuth({ limiters }) {
  return async function sdkAuth(req, res, next) {
    const key = bearerToken(req.get('authorization'));
    const environment = key ? await findEnvironmentBySdkKey(key) : null;

    if (!environment) {
      // The limiter answers 429 once this IP has failed too often, otherwise the 401 below.
      return limiters.invalidKey(req, res, (limitError) => {
        if (limitError) return next(limitError);
        res.set('WWW-Authenticate', 'Bearer');
        return next(
          new AppError(
            401,
            'INVALID_SDK_KEY',
            'The SDK key is missing, malformed or no longer valid.',
          ),
        );
      });
    }

    req.sdk = { environment };
    return limiters.perEnvironment(req, res, next);
  };
}
