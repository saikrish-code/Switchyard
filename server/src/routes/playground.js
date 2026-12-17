import { Router } from 'express';
import * as controller from '../controllers/playgroundController.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { projectParams } from '../schemas/common.js';
import { playgroundEvaluateBody } from '../schemas/evaluation.js';

// Mounted at /projects/:projectId/playground. Read-only, so viewers may use it (SPEC section 9).
export function playgroundRouter() {
  const router = Router({ mergeParams: true });

  router.post(
    '/evaluate',
    validate({ params: projectParams, body: playgroundEvaluateBody }),
    requireRole('viewer'),
    controller.evaluate,
  );

  return router;
}
