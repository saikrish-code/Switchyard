import { Environment } from '../models/Environment.js';
import { Flag } from '../models/Flag.js';
import { notFound } from './writeSupport.js';

// Lookups shared by services. Pass `session` inside a transaction so the read sees the same snapshot.

export async function findFlag(projectId, flagKey, session = null) {
  const flag = await Flag.findOne({ projectId, key: flagKey }).session(session).lean();
  if (!flag) throw notFound('Flag');
  return flag;
}

export async function findEnvironment(projectId, environmentKey, session = null) {
  const environment = await Environment.findOne({ projectId, key: environmentKey })
    .session(session)
    .lean();
  if (!environment) throw notFound('Environment');
  return environment;
}

export function listEnvironmentDocs(projectId, session = null) {
  // 'development' sorts before 'production'.
  return Environment.find({ projectId }).sort({ key: 1 }).session(session).lean();
}
