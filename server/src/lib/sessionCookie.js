export const SESSION_COOKIE = 'sy_session';

/**
 * One place decides the cookie flags (SPEC section 9, ADR 004). `clear` must repeat the same
 * flags, or browsers treat it as a different cookie and keep the session.
 */
export function createSessionCookie(config) {
  const flags = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  };

  return {
    set(res, token) {
      res.cookie(SESSION_COOKIE, token, { ...flags, maxAge: config.sessionTtlSeconds * 1000 });
    },
    clear(res) {
      res.clearCookie(SESSION_COOKIE, flags);
    },
  };
}
