import { AppError } from '../lib/appError.js';
import { hasRole } from '../lib/roles.js';
import { findMembership } from '../services/projectService.js';

/**
 * Guards a /projects/:projectId route. Run after requireAuth and validate({ params }).
 * Non-members get 404, never 403: a 403 would confirm the project exists (SPEC section 4).
 * Sets `req.project` ({ id, name }) and `req.role` for the handler.
 * @param {'viewer' | 'editor' | 'owner'} minimum
 */
export function requireRole(minimum) {
  return async function checkRole(req, _res, next) {
    const membership = await findMembership(req.validated.params.projectId, req.user.id);
    if (!membership) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
    if (!hasRole(membership.role, minimum)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');
    }

    req.project = membership.project;
    req.role = membership.role;
    next();
  };
}
