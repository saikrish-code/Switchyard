import { Router } from 'express';
import * as controller from '../controllers/flagController.js';
import * as playground from '../controllers/playgroundController.js';
import { rejectFields } from '../middleware/rejectFields.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { configParams, flagParams, projectParams } from '../schemas/common.js';
import { putConfigBody, toggleBody } from '../schemas/configs.js';
import { simulateBody } from '../schemas/evaluation.js';
import {
  createFlagBody,
  flagTransitionBody,
  listFlagsQuery,
  patchFlagBody,
} from '../schemas/flags.js';

// Mounted at /projects/:projectId/flags. Check order follows SPEC section 4: schema, membership
// (404), role (403). Viewers read; editors write, in both environments (SPEC section 9).
export function flagsRouter() {
  const router = Router({ mergeParams: true });

  router.get(
    '/',
    validate({ params: projectParams, query: listFlagsQuery }),
    requireRole('viewer'),
    controller.listFlags,
  );
  router.post(
    '/',
    validate({ params: projectParams, body: createFlagBody }),
    requireRole('editor'),
    controller.createFlag,
  );

  router.get(
    '/:flagKey',
    validate({ params: flagParams }),
    requireRole('viewer'),
    controller.getFlag,
  );
  router.patch(
    '/:flagKey',
    rejectFields(['key', 'type']),
    validate({ params: flagParams, body: patchFlagBody }),
    requireRole('editor'),
    controller.patchFlag,
  );
  router.post(
    '/:flagKey/archive',
    validate({ params: flagParams, body: flagTransitionBody }),
    requireRole('editor'),
    controller.archiveFlag,
  );
  router.post(
    '/:flagKey/restore',
    validate({ params: flagParams, body: flagTransitionBody }),
    requireRole('editor'),
    controller.restoreFlag,
  );

  router.get(
    '/:flagKey/configs/:envKey',
    validate({ params: configParams }),
    requireRole('viewer'),
    controller.getConfig,
  );
  router.put(
    '/:flagKey/configs/:envKey',
    validate({ params: configParams, body: putConfigBody }),
    requireRole('editor'),
    controller.putConfig,
  );
  router.post(
    '/:flagKey/configs/:envKey/toggle',
    validate({ params: configParams, body: toggleBody }),
    requireRole('editor'),
    controller.toggleConfig,
  );

  // Read-only, so a viewer can try rollout weights before an editor saves them.
  router.post(
    '/:flagKey/simulate',
    validate({ params: flagParams, body: simulateBody }),
    requireRole('viewer'),
    playground.simulate,
  );

  return router;
}
