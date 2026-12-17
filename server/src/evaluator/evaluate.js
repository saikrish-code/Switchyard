import { bucket, pickRolloutEntry, rolloutProblem } from './bucketing.js';
import { matchClause } from './operators.js';
import { ERROR_CODE, REASON, reasonForServe } from './reasons.js';
import { isObject, show } from './util.js';

// The evaluator is pure (ADR 001): the same inputs always give the same result, nothing is read
// from outside, and the arguments are never changed. Every decision step appends one line to `trace`.
// It never throws: stored data is treated as untrusted and a problem becomes ERROR / INVALID_CONFIG.

const MAX_LABEL_CHARS = 60;

const cloneValue = (value) =>
  isObject(value) || Array.isArray(value) ? structuredClone(value) : value;

/** Everything one evaluation needs, so the step functions take a single argument. */
function createRun(flag, config, context, trace) {
  const attributes = isObject(context) ? context : {};
  if (attributes !== context)
    trace.push('The context is not an object, so it is treated as empty.');

  const key = Object.hasOwn(attributes, 'targetingKey') ? attributes.targetingKey : undefined;
  const variations = Array.isArray(flag.variations) ? flag.variations.filter(isObject) : [];
  return {
    flag,
    config,
    trace,
    attributes,
    targetingKey: typeof key === 'string' && key !== '' ? key : null,
    variations: new Map(variations.map((variation) => [variation.key, variation])),
  };
}

function failure(trace, errorCode) {
  return { value: null, variation: null, reason: REASON.ERROR, errorCode, trace };
}

function invalidConfig(run, problem) {
  run.trace.push(`Invalid configuration: ${problem}.`);
  return failure(run.trace, ERROR_CODE.INVALID_CONFIG);
}

/** Looks the variation up and builds the result. A key the flag does not define is a config error. */
function serveVariation(run, variationKey, reason, errorCode) {
  const variation = run.variations.get(variationKey);
  if (!variation)
    return invalidConfig(run, `variation ${show(variationKey)} does not exist on this flag`);

  run.trace.push(`Result: variation ${show(variationKey)} (${errorCode ?? reason}).`);
  return {
    value: cloneValue(variation.value),
    variation: variationKey,
    reason,
    ...(errorCode && { errorCode }),
    trace: run.trace,
  };
}

const serveOff = (run, reason, errorCode) =>
  serveVariation(run, run.config.offVariation, reason, errorCode);

// Step 2: an archived or disabled flag serves its off variation and nothing else is looked at.
function serveWhenOff(run) {
  if (run.flag.archived === true) {
    run.trace.push('The flag is archived, so it serves its off variation.');
    return serveOff(run, REASON.DISABLED);
  }
  if (run.config.enabled !== true) {
    run.trace.push('The flag is disabled in this environment, so it serves its off variation.');
    return serveOff(run, REASON.DISABLED);
  }
  run.trace.push('The flag is enabled.');
  return null;
}

// Step 3: individual targets beat every rule.
function matchTarget(run) {
  const { trace, targetingKey, config } = run;
  if (!targetingKey) {
    trace.push('Individual targets are skipped because the context has no targetingKey.');
    return null;
  }

  const targets = Array.isArray(config.targets) ? config.targets : [];
  const hit = targets.find(
    (target) =>
      isObject(target) && Array.isArray(target.values) && target.values.includes(targetingKey),
  );
  if (!hit) {
    trace.push(`targetingKey ${show(targetingKey)} is not in any individual target.`);
    return null;
  }

  trace.push(
    `targetingKey ${show(targetingKey)} is an individual target for variation ${show(hit.variation)}.`,
  );
  return serveVariation(run, hit.variation, REASON.TARGETING_MATCH);
}

function ruleLabel(rule, index) {
  const description =
    isObject(rule) && typeof rule.description === 'string' ? rule.description.trim() : '';
  return description
    ? `Rule ${index + 1} (${show(description.slice(0, MAX_LABEL_CHARS))})`
    : `Rule ${index + 1}`;
}

// Step 4: the first rule whose clauses ALL match wins. Checking stops at the first clause that fails.
function evaluateRule(run, rule, index) {
  const label = ruleLabel(rule, index);
  if (!isObject(rule) || !Array.isArray(rule.clauses) || rule.clauses.length === 0) {
    return invalidConfig(run, `${label} has no clauses`);
  }

  for (const [position, clause] of rule.clauses.entries()) {
    const outcome = matchClause(clause, run.attributes);
    if (outcome.invalid)
      return invalidConfig(run, `${label}, clause ${position + 1}: ${outcome.explanation}`);

    run.trace.push(`${label}, clause ${position + 1}: ${outcome.explanation}.`);
    if (!outcome.matched) {
      run.trace.push(`${label} does not match.`);
      return null;
    }
  }

  run.trace.push(`${label} matches: all ${rule.clauses.length} clause(s) matched.`);
  return serve(run, rule.serve, 'rule');
}

function matchRule(run) {
  const rules = Array.isArray(run.config.rules) ? run.config.rules : [];
  for (const [index, rule] of rules.entries()) {
    const result = evaluateRule(run, rule, index);
    if (result) return result;
  }
  run.trace.push(rules.length === 0 ? 'There are no rules.' : 'No rule matched.');
  return null;
}

// Checks a serve instruction completely before using it, so a bad one fails the same way for every user.
function serveProblem(run, serveInstruction) {
  if (!isObject(serveInstruction)) return 'there is nothing to serve';

  const hasVariation = Object.hasOwn(serveInstruction, 'variation');
  const hasRollout = Object.hasOwn(serveInstruction, 'rollout');
  if (hasVariation === hasRollout) {
    return hasVariation
      ? 'the serve has both a variation and a rollout'
      : 'the serve has neither a variation nor a rollout';
  }
  if (hasVariation) return null;

  const problem = rolloutProblem(serveInstruction.rollout);
  if (problem) return problem;
  const unknown = serveInstruction.rollout.find((entry) => !run.variations.has(entry.variation));
  if (unknown)
    return `variation ${show(unknown.variation)} in the rollout does not exist on this flag`;
  if (typeof run.config.salt !== 'string' || run.config.salt === '')
    return 'the config has no salt';
  return null;
}

// Steps 4 and 5: serve a fixed variation or a percentage rollout.
function serve(run, serveInstruction, source) {
  const problem = serveProblem(run, serveInstruction);
  if (problem) return invalidConfig(run, problem);

  if (Object.hasOwn(serveInstruction, 'variation')) {
    return serveVariation(run, serveInstruction.variation, reasonForServe(source, 'fixed'));
  }

  if (!run.targetingKey) {
    run.trace.push(
      'The serve is a percentage rollout but the context has no targetingKey, so it serves the off variation.',
    );
    return serveOff(run, REASON.ERROR, ERROR_CODE.TARGETING_KEY_MISSING);
  }

  const slot = bucket(run.config.salt, run.flag.key, run.targetingKey);
  // The walk always finds an entry: the weights were checked to add up to 10000 and a bucket is below 10000.
  const entry = pickRolloutEntry(serveInstruction.rollout, slot);
  run.trace.push(
    `Rollout: targetingKey ${show(run.targetingKey)} is in bucket ${slot} of 10000, which belongs to variation ${show(entry.variation)} (buckets ${entry.start} to ${entry.end - 1}).`,
  );
  return serveVariation(run, entry.variation, reasonForServe(source, 'rollout'));
}

function serveFallthrough(run) {
  run.trace.push('No target or rule applies, so the fallthrough is used.');
  return serve(run, run.config.fallthrough, 'fallthrough');
}

/**
 * Decides which variation of a flag a context gets (SPEC section 5).
 *
 * @param {object | null | undefined} flag { key, archived, variations: [{ key, value }] }; a missing flag is an ERROR result
 * @param {object | null | undefined} config the flag's config for one environment
 * @param {unknown} context { targetingKey?, ...attributes }; anything that is not an object counts as empty
 * @returns {{ value: unknown, variation: string | null, reason: string, errorCode?: string, trace: string[] }}
 */
export function evaluate(flag, config, context) {
  const trace = [];
  if (!isObject(flag)) {
    trace.push('The flag does not exist.');
    return failure(trace, ERROR_CODE.FLAG_NOT_FOUND);
  }

  const run = createRun(flag, config, context, trace);
  trace.push(`Evaluating flag ${show(flag.key)}.`);
  if (!isObject(config)) return invalidConfig(run, 'the flag has no config for this environment');

  return serveWhenOff(run) ?? matchTarget(run) ?? matchRule(run) ?? serveFallthrough(run);
}
