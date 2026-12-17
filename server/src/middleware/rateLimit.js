import { rateLimit } from 'express-rate-limit';
import { AppError } from '../lib/appError.js';

const WINDOW_MS = 15 * 60 * 1000;
const passThrough = (_req, _res, next) => next();

// A custom handler routes the rejection through the error middleware, so a 429 uses the same
// envelope and request id as every other error. The library has already set Retry-After by then.
function limiter(options) {
  return rateLimit({
    windowMs: WINDOW_MS,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.')),
    ...options,
  });
}

/**
 * Brute-force limits for register and login (SPEC section 9). In memory, so they are per process.
 * `config.rateLimitEnabled` is false in tests; each call builds fresh counters.
 */
export function createAuthLimiters(config) {
  if (!config.rateLimitEnabled) return { byIp: passThrough, byEmail: passThrough };

  return {
    byIp: limiter({ limit: 20 }),
    // Keyed by email so rotating IPs does not help an attacker. Successful logins are not counted,
    // otherwise a real user signing in repeatedly would lock themselves out.
    // Must run after validate(): it reads the normalised email.
    byEmail: limiter({
      limit: 10,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => req.validated.body.email,
    }),
  };
}

const SDK_WINDOW_MS = 60 * 1000;
export const SDK_LIMITS = Object.freeze({ perEnvironment: 600, invalidKeyPerIp: 30 });

/**
 * SDK limits (SPEC section 9). `perEnvironment` counts requests that carry a valid key, keyed by the
 * environment, so one noisy service cannot starve another project. `invalidKey` is consumed only when
 * a key fails, keyed by IP, so guessing keys is slow while valid callers are never counted against it.
 */
export function createSdkLimiters(config) {
  if (!config.rateLimitEnabled) return { perEnvironment: passThrough, invalidKey: passThrough };

  const sdkLimiter = (options) =>
    limiter({
      windowMs: SDK_WINDOW_MS,
      handler: (_req, _res, next) =>
        next(
          new AppError(429, 'RATE_LIMITED', 'Too many requests. Slow down and try again shortly.'),
        ),
      ...options,
    });

  return {
    perEnvironment: sdkLimiter({
      limit: SDK_LIMITS.perEnvironment,
      keyGenerator: (req) => req.sdk.environment.id,
    }),
    invalidKey: sdkLimiter({ limit: SDK_LIMITS.invalidKeyPerIp }),
  };
}
