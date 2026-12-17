import { runInTransaction } from '../db/transaction.js';
import { Environment, ENVIRONMENT_KEYS } from '../models/Environment.js';
import { Project } from '../models/Project.js';
import { generateSdkKey } from './sdkKeyService.js';

const roleOf = (project, userId) =>
  project.members.find((member) => String(member.userId) === String(userId))?.role ?? null;

const toSummary = (project, role) => ({
  id: String(project._id),
  name: project.name,
  role,
  createdAt: project.createdAt,
});

/**
 * Creates the project, its two environments and their SDK keys in one transaction: a project
 * without environments is unusable, so either all three exist or nothing does (ADR 003).
 * The raw keys are in the result because this is the only time they exist.
 */
export function createProject({ user, name }) {
  return runInTransaction(async (session) => {
    const [project] = await Project.create(
      [{ name, members: [{ userId: user.id, role: 'owner' }] }],
      {
        session,
      },
    );

    const keys = ENVIRONMENT_KEYS.map((key) => ({ environmentKey: key, ...generateSdkKey(key) }));
    const environments = await Environment.create(
      keys.map(({ environmentKey, hash, prefix }) => ({
        projectId: project._id,
        key: environmentKey,
        sdkKeyHash: hash,
        sdkKeyPrefix: prefix,
        sdkKeyRotatedAt: new Date(),
      })),
      { session, ordered: true },
    );

    return {
      project: toSummary(project, 'owner'),
      environments: environments.map((environment, index) => ({
        id: String(environment._id),
        key: environment.key,
        sdkKeyPrefix: environment.sdkKeyPrefix,
        sdkKey: keys[index].sdkKey,
      })),
    };
  });
}

/** Projects the user belongs to, newest first, each with the user's own role. */
export async function listProjectsForUser(userId) {
  const projects = await Project.find({ 'members.userId': userId })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  return projects.map((project) => toSummary(project, roleOf(project, userId)));
}

/**
 * @returns {Promise<{ project: { id: string, name: string }, role: string } | null>}
 *   null when the project does not exist or the user is not a member. Callers must treat both
 *   the same, so a non-member cannot tell which project ids exist.
 */
export async function findMembership(projectId, userId) {
  const project = await Project.findOne({ _id: projectId, 'members.userId': userId }).lean();
  if (!project) return null;
  return {
    project: { id: String(project._id), name: project.name },
    role: roleOf(project, userId),
  };
}
