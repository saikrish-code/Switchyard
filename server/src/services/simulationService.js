import { simulateRollout } from '../domain/simulation.js';
import { AppError } from '../lib/appError.js';
import { FlagConfig } from '../models/FlagConfig.js';
import { findEnvironment, findFlag } from './lookups.js';
import { notFound } from './writeSupport.js';

/**
 * Read-only. The rollout comes from the request, so weights can be tried before they are saved, but
 * the salt is the saved config's, so users land in the same buckets production would put them in.
 */
export async function simulateFlag({ project, flagKey, body }) {
  const flag = await findFlag(project.id, flagKey);
  const environment = await findEnvironment(project.id, body.environmentKey);
  const config = await FlagConfig.findOne({
    flagId: flag._id,
    environmentId: environment._id,
  }).lean();
  if (!config) throw notFound('Config');

  const known = new Set(flag.variations.map((variation) => variation.key));
  const unknown = body.rollout.flatMap((entry, index) =>
    known.has(entry.variation)
      ? []
      : [
          {
            path: `rollout.${index}.variation`,
            message: `Variation "${entry.variation}" does not exist on this flag.`,
          },
        ],
  );
  if (unknown.length > 0) {
    throw new AppError(
      422,
      'INVALID_CONFIG',
      'The rollout refers to variations that do not exist on this flag.',
      unknown,
    );
  }

  return simulateRollout({
    flag,
    salt: config.salt,
    rollout: body.rollout,
    sampleSize: body.sampleSize,
  });
}
