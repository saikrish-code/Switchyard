import express from 'express';
import { Router } from 'express';
import * as controller from '../controllers/sdkController.js';
import { createSdkLimiters } from '../middleware/rateLimit.js';
import { createSdkAuth } from '../middleware/sdkAuth.js';
import { validate } from '../middleware/validate.js';
import { sdkEvaluateBody } from '../schemas/evaluation.js';

// SPEC section 8: the SDK API takes small bodies.
const SDK_JSON_LIMIT = '32kb';

/** Everything under /sdk/v1. Authentication comes first, so an unknown caller never gets a body parsed. */
export function sdkRouter({ config }) {
  const router = Router();
  const sdkAuth = createSdkAuth({ limiters: createSdkLimiters(config) });

  router.use(sdkAuth);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(express.json({ limit: SDK_JSON_LIMIT }));

  router.get('/flags', controller.getFlags);
  router.post('/evaluate', validate({ body: sdkEvaluateBody }), controller.evaluate);
  return router;
}
