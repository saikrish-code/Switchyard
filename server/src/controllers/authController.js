/**
 * Thin on purpose: read validated input, call the service, set or clear the cookie, send the
 * envelope. Rules belong in the service.
 */
export function createAuthController({ authService, tokens, sessionCookie }) {
  function startSession(res, user) {
    sessionCookie.set(res, tokens.sign(user.id));
  }

  return {
    async register(req, res) {
      const user = await authService.register(req.validated.body);
      startSession(res, user);
      res.status(201).json({ data: { user } });
    },

    async login(req, res) {
      const user = await authService.login(req.validated.body);
      startSession(res, user);
      res.json({ data: { user } });
    },

    logout(_req, res) {
      sessionCookie.clear(res);
      res.status(204).end();
    },

    me(req, res) {
      res.json({ data: { user: req.user } });
    },
  };
}
