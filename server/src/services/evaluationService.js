import { compileEnvironment } from '../domain/compile.js';
import { evaluate } from '../evaluator/index.js';
import { Flag } from '../models/Flag.js';
import { FlagConfig } from '../models/FlagConfig.js';
import { findEnvironment } from './lookups.js';

/**
 * Loads one environment's compiled payload: every flag in the project (archived ones included, so
 * evaluation can answer DISABLED) with its config in that environment.
 * @param {{ id: string, projectId: string, key: string }} environment
 * @param {{ withDescriptions?: boolean }} [options]
 */
export async function compileForEnvironment(environment, options) {
  const [flags, configs] = await Promise.all([
    Flag.find({ projectId: environment.projectId }).lean(),
    FlagConfig.find({ environmentId: environment.id }).lean(),
  ]);
  return compileEnvironment(environment.key, flags, configs, options);
}

/**
 * Evaluates against a compiled payload, which is what a client with a local copy of the payload
 * would do, so the API and a local SDK cannot disagree. A key that is not in the payload is an
 * ERROR / FLAG_NOT_FOUND result, not an HTTP error: one bad key must not fail the batch.
 * Results are arrays because valid flag keys such as "constructor" collide with object prototypes.
 *
 * @param {{ flags: object[] }} payload
 * @param {{ context: unknown, flagKeys?: string[], withTrace: boolean }} request
 */
export function evaluateCompiled(payload, { context, flagKeys, withTrace }) {
  const flagsByKey = new Map(payload.flags.map((flag) => [flag.key, flag]));
  const keys = flagKeys ?? payload.flags.map((flag) => flag.key);

  return keys.map((flagKey) => {
    const flag = flagsByKey.get(flagKey);
    const { trace, ...result } = evaluate(flag, flag?.config, context);
    return { flagKey, ...result, ...(withTrace && { trace }) };
  });
}

/** SDK: the key identifies the environment. No trace in the response (SPEC section 4). */
export async function sdkEvaluate(environment, { context, flagKeys }) {
  const payload = await compileForEnvironment(environment);
  return evaluateCompiled(payload, { context, flagKeys, withTrace: false });
}

/** Playground: a signed-in user picks the environment and wants the reasoning, so the trace is included. */
export async function playgroundEvaluate({ project, body }) {
  const environment = await findEnvironment(project.id, body.environmentKey);
  const payload = await compileForEnvironment(
    { id: String(environment._id), projectId: project.id, key: environment.key },
    { withDescriptions: true },
  );
  return evaluateCompiled(payload, {
    context: body.context,
    flagKeys: body.flagKeys,
    withTrace: true,
  });
}
