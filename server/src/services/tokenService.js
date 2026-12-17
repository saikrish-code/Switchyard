import jwt from 'jsonwebtoken';

// Pinning the algorithm on verify blocks the classic "alg: none" and key-confusion downgrades.
const ALGORITHM = 'HS256';

/**
 * Signs and verifies session tokens. The token carries only the user id: roles are read from the
 * database on every request, so a role change or a removed member takes effect immediately.
 */
export function createTokenService(config) {
  return {
    sign(userId) {
      return jwt.sign({}, config.jwtSecret, {
        algorithm: ALGORITHM,
        subject: String(userId),
        expiresIn: config.sessionTtlSeconds,
      });
    },

    /** @returns {string | null} the user id, or null for anything missing, forged or expired */
    verify(token) {
      if (!token) return null;
      try {
        const payload = jwt.verify(token, config.jwtSecret, { algorithms: [ALGORITHM] });
        return typeof payload.sub === 'string' ? payload.sub : null;
      } catch {
        return null;
      }
    },
  };
}
