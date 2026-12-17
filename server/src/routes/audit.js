import { Router } from 'express';
import * as controller from '../controllers/auditController.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { projectParams } from '../schemas/common.js';
import { revertBody } from '../schemas/configs.js';
import { auditEventParams, listAuditQuery } from '../schemas/audit.js';

// Mounted at /projects/:projectId/audit.
export function auditRouter() {
  const router = Router({ mergeParams: true });

  router.get(
    '/',
    validate({ params: projectParams, query: listAuditQuery }),
    requireRole('viewer'),
    controller.listAudit,
  );
  router.post(
    '/:eventId/revert',
    validate({ params: auditEventParams, body: revertBody }),
    requireRole('editor'),
    controller.revertEvent,
  );

  return router;
}
