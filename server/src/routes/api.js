import { Router } from 'express';
import { createSessionCookie } from '../lib/sessionCookie.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { createAuthService } from '../services/authService.js';
import { createTokenService } from '../services/tokenService.js';
import { authRouter } from './auth.js';
import { projectsRouter } from './projects.js';

/** Everything under /api/v1. Builds the shared pieces once and hands them to each feature router. */
export function apiRouter({ config }) {
  const router = Router();
  const tokens = createTokenService(config);
  const authService = createAuthService({ config });
  const sessionCookie = createSessionCookie(config);
  const requireAuth = createRequireAuth({ tokens, authService });

  // SPEC section 4: dashboard responses are per-user and must never sit in a shared cache.
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use('/auth', authRouter({ config, authService, tokens, sessionCookie, requireAuth }));
  router.use('/projects', projectsRouter({ requireAuth }));
  return router;
}
