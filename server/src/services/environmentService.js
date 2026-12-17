import { runInTransaction } from '../db/transaction.js';
import { AppError } from '../lib/appError.js';
import { Environment } from '../models/Environment.js';
import { recordAuditEvent } from './auditService.js';
import { generateSdkKey, hashSdkKey, looksLikeSdkKey } from './sdkKeyService.js';

const toPublic = (environment) => ({
  id: String(environment._id),
  key: environment.key,
  sdkKeyPrefix: environment.sdkKeyPrefix,
  sdkKeyRotatedAt: environment.sdkKeyRotatedAt,
});

/** Never includes the key or its hash: neither is ever readable after creation. */
export async function listEnvironments(projectId) {
  // 'development' sorts before 'production', which is also the order people expect.
  const environments = await Environment.find({ projectId }).sort({ key: 1 }).lean();
  return environments.map(toPublic);
}

/**
 * Replaces an environment's SDK key. The old key stops working the moment the transaction commits,
 * because authentication looks the hash up. The audit event records who and when, never any key.
 */
export function rotateSdkKey({ projectId, environmentKey, actor }) {
  return runInTransaction(async (session) => {
    const environment = await Environment.findOne({ projectId, key: environmentKey }).session(
      session,
    );
    if (!environment) throw new AppError(404, 'NOT_FOUND', 'Environment not found.');

    const { sdkKey, hash, prefix } = generateSdkKey(environment.key);
    environment.sdkKeyHash = hash;
    environment.sdkKeyPrefix = prefix;
    environment.sdkKeyRotatedAt = new Date();
    await environment.save({ session });

    await recordAuditEvent(
      {
        projectId,
        environmentId: environment._id,
        environmentKey: environment.key,
        actor: { userId: actor.id, email: actor.email },
        action: 'environment.sdk_key_rotated',
      },
      session,
    );

    return { ...toPublic(environment), sdkKey };
  });
}

/**
 * Finds the environment a presented SDK key belongs to, or null. The SDK middleware will call this.
 * @returns {Promise<{ id: string, projectId: string, key: string } | null>}
 */
export async function findEnvironmentBySdkKey(key) {
  if (!looksLikeSdkKey(key)) return null;
  const environment = await Environment.findOne({ sdkKeyHash: hashSdkKey(key) }).lean();
  if (!environment) return null;
  return {
    id: String(environment._id),
    projectId: String(environment.projectId),
    key: environment.key,
  };
}
