import { runInTransaction } from '../db/transaction.js';
import { AppError } from '../lib/appError.js';
import { Environment, ENVIRONMENT_KEYS } from '../models/Environment.js';
import { Project } from '../models/Project.js';
import { User } from '../models/User.js';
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

const toMember = (member, email) => ({
  userId: String(member.userId),
  email,
  role: member.role,
});

/** The project with its members (and their emails), as seen by a member whose role is `role`. */
export async function getProjectDetail(projectId, role) {
  const project = await Project.findById(projectId).lean();
  const users = await User.find({ _id: { $in: project.members.map((m) => m.userId) } }).lean();
  const emails = new Map(users.map((user) => [String(user._id), user.email]));
  return {
    ...toSummary(project, role),
    members: project.members.map((member) => toMember(member, emails.get(String(member.userId)))),
  };
}

export async function renameProject(projectId, name) {
  await Project.updateOne({ _id: projectId }, { $set: { name } });
}

const alreadyMember = () =>
  new AppError(409, 'ALREADY_MEMBER', 'This user is already a member of the project.', [
    { path: 'email', message: 'Already a member.' },
  ]);

/** Only registered users can be added: there are no invitations (SPEC Q1). */
export async function addMember(projectId, { email, role }) {
  const user = await User.findOne({ email }).lean();
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'No registered user has this email.', [
      { path: 'email', message: 'Not registered.' },
    ]);
  }
  // The filter makes the duplicate check part of the write, so two simultaneous adds cannot both pass.
  const result = await Project.updateOne(
    { _id: projectId, 'members.userId': { $ne: user._id } },
    { $push: { members: { userId: user._id, role } } },
  );
  if (result.modifiedCount === 0) throw alreadyMember();
  return toMember({ userId: user._id, role }, user.email);
}

// A member change that must leave another owner behind. The condition sits in the update filter, so
// two owners demoting each other at once cannot both succeed: the second filter no longer matches.
const hasOtherOwner = (userId) => ({
  members: { $elemMatch: { userId: { $ne: userId }, role: 'owner' } },
});

async function diagnoseRefusedChange(projectId, userId) {
  const project = await Project.findById(projectId).lean();
  const isMember = project.members.some((member) => String(member.userId) === String(userId));
  if (!isMember) return new AppError(404, 'NOT_FOUND', 'Member not found.');
  return new AppError(409, 'LAST_OWNER', 'A project must keep at least one owner.');
}

export async function changeMemberRole(projectId, userId, role) {
  const filter = { _id: projectId, 'members.userId': userId };
  // Promoting never removes an owner, so only a change away from owner needs another one.
  if (role !== 'owner') Object.assign(filter, hasOtherOwner(userId));

  const result = await Project.updateOne(
    filter,
    { $set: { 'members.$[target].role': role } },
    { arrayFilters: [{ 'target.userId': userId }] },
  );
  if (result.matchedCount === 0) throw await diagnoseRefusedChange(projectId, userId);

  const user = await User.findById(userId).lean();
  return toMember({ userId, role }, user.email);
}

export async function removeMember(projectId, userId) {
  const result = await Project.updateOne(
    { _id: projectId, 'members.userId': userId, ...hasOtherOwner(userId) },
    { $pull: { members: { userId } } },
  );
  if (result.matchedCount === 0) throw await diagnoseRefusedChange(projectId, userId);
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
