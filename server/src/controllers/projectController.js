import * as environmentService from '../services/environmentService.js';
import * as projectService from '../services/projectService.js';

// Thin on purpose: read validated input, call a service, send the envelope.
export async function listProjects(req, res) {
  res.json({ data: await projectService.listProjectsForUser(req.user.id) });
}

export async function createProject(req, res) {
  const result = await projectService.createProject({
    user: req.user,
    name: req.validated.body.name,
  });
  res.status(201).json({ data: result });
}

export async function listEnvironments(req, res) {
  res.json({ data: await environmentService.listEnvironments(req.project.id) });
}

export async function rotateSdkKey(req, res) {
  const environment = await environmentService.rotateSdkKey({
    projectId: req.project.id,
    environmentKey: req.validated.params.envKey,
    actor: req.user,
  });
  res.json({ data: environment });
}
