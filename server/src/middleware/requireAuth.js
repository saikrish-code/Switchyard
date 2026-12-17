import { AppError } from '../lib/appError.js';
import { SESSION_COOKIE } from '../lib/sessionCookie.js';

/**
 * Sets `req.user` from the session cookie, or ends the request with 401. The user is loaded from
 * the database each time, so a deleted account stops working at once even with a valid token.
 */
export function createRequireAuth({ tokens, authService }) {
  return async function requireAuth(req, _res, next) {
    const userId = tokens.verify(req.cookies?.[SESSION_COOKIE]);
    const user = userId ? await authService.getUserById(userId) : null;

    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Sign in required.');
    req.user = user;
    next();
  };
}
