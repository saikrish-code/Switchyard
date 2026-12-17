import { Router } from 'express';
import { createAuthController } from '../controllers/authController.js';
import { createAuthLimiters } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { loginBody, registerBody } from '../schemas/auth.js';

// Only register and login are limited. /me runs on every page load and /logout is harmless (SPEC D3).
export function authRouter({ config, authService, tokens, sessionCookie, requireAuth }) {
  const router = Router();
  const controller = createAuthController({ authService, tokens, sessionCookie });
  const limit = createAuthLimiters(config);

  router.post('/register', limit.byIp, validate({ body: registerBody }), controller.register);
  router.post('/login', limit.byIp, validate({ body: loginBody }), limit.byEmail, controller.login);
  router.post('/logout', controller.logout);
  router.get('/me', requireAuth, controller.me);

  return router;
}
