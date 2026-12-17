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

export async function getProject(req, res) {
  res.json({ data: await projectService.getProjectDetail(req.project.id, req.role) });
}

export async function renameProject(req, res) {
  await projectService.renameProject(req.project.id, req.validated.body.name);
  res.json({ data: await projectService.getProjectDetail(req.project.id, req.role) });
}

export async function addMember(req, res) {
  const member = await projectService.addMember(req.project.id, req.validated.body);
  res.status(201).json({ data: member });
}

export async function changeMemberRole(req, res) {
  const { userId } = req.validated.params;
  const member = await projectService.changeMemberRole(
    req.project.id,
    userId,
    req.validated.body.role,
  );
  res.json({ data: member });
}

export async function removeMember(req, res) {
  await projectService.removeMember(req.project.id, req.validated.params.userId);
  res.status(204).end();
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
