import { Router } from 'express';
import * as controller from '../controllers/projectController.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { projectParams } from '../schemas/common.js';
import {
  addMemberBody,
  changeRoleBody,
  createProjectBody,
  environmentParams,
  memberParams,
  renameProjectBody,
} from '../schemas/projects.js';
import { auditRouter } from './audit.js';
import { flagsRouter } from './flags.js';
import { playgroundRouter } from './playground.js';

// Check order follows SPEC section 4: authentication, schema, membership (404), role (403).
export function projectsRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', controller.listProjects);
  router.post('/', validate({ body: createProjectBody }), controller.createProject);

  router.get(
    '/:projectId',
    validate({ params: projectParams }),
    requireRole('viewer'),
    controller.getProject,
  );
  router.patch(
    '/:projectId',
    validate({ params: projectParams, body: renameProjectBody }),
    requireRole('owner'),
    controller.renameProject,
  );

  router.post(
    '/:projectId/members',
    validate({ params: projectParams, body: addMemberBody }),
    requireRole('owner'),
    controller.addMember,
  );
  router.patch(
    '/:projectId/members/:userId',
    validate({ params: memberParams, body: changeRoleBody }),
    requireRole('owner'),
    controller.changeMemberRole,
  );
  router.delete(
    '/:projectId/members/:userId',
    validate({ params: memberParams }),
    requireRole('owner'),
    controller.removeMember,
  );

  router.get(
    '/:projectId/environments',
    validate({ params: projectParams }),
    requireRole('viewer'),
    controller.listEnvironments,
  );
  router.post(
    '/:projectId/environments/:envKey/sdk-key/rotate',
    validate({ params: environmentParams }),
    requireRole('owner'),
    controller.rotateSdkKey,
  );

  router.use('/:projectId/flags', flagsRouter());
  router.use('/:projectId/audit', auditRouter());
  router.use('/:projectId/playground', playgroundRouter());

  return router;
}
