import { Router } from 'express';
import { isDbUp } from '../db/ping.js';

// Mounted at the root, not under /api/v1: load balancers and uptime checks expect a stable path.
export function healthRouter({ connection }) {
  const router = Router();

  router.get('/healthz', async (_req, res) => {
    const dbUp = await isDbUp(connection);
    res
      .status(dbUp ? 200 : 503)
      .set('Cache-Control', 'no-store')
      .json({ status: dbUp ? 'ok' : 'degraded', db: dbUp ? 'up' : 'down' });
  });

  return router;
}
