import { createHash } from 'node:crypto';
import { canonicalJson } from './canonicalJson.js';

// The compiled payload (SPEC section 4, "SDK API"): exactly what evaluate() needs and nothing else.
// No descriptions, actors or timestamps, so an edit that cannot change any result cannot change the ETag.

const compareKeys = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

const compileClause = ({ attribute, operator, values, negate }) => ({
  attribute,
  operator,
  values,
  negate: negate === true,
});

const compileServe = (serve) =>
  serve.rollout
    ? { rollout: serve.rollout.map(({ variation, weight }) => ({ variation, weight })) }
    : { variation: serve.variation };

// Rule descriptions are not needed to evaluate. The playground asks for them, so its trace can say
// "Rule 2 (India)" instead of "Rule 2"; the SDK payload never includes them.
function compileConfig(config, withDescriptions) {
  return {
    enabled: config.enabled,
    offVariation: config.offVariation,
    targets: config.targets.map(({ variation, values }) => ({ variation, values })),
    rules: config.rules.map((rule) => ({
      ...(withDescriptions && { description: rule.description }),
      clauses: rule.clauses.map(compileClause),
      serve: compileServe(rule.serve),
    })),
    fallthrough: compileServe(config.fallthrough),
    salt: config.salt,
    version: config.version,
  };
}

/**
 * @param {string} environmentKey
 * @param {object[]} flags every flag in the project, archived ones included (lean documents)
 * @param {object[]} configs the configs of that one environment (lean documents)
 * @param {{ withDescriptions?: boolean }} [options]
 */
export function compileEnvironment(
  environmentKey,
  flags,
  configs,
  { withDescriptions = false } = {},
) {
  const configByFlag = new Map(configs.map((config) => [String(config.flagId), config]));

  const compiled = flags.map((flag) => {
    const config = configByFlag.get(String(flag._id));
    return {
      key: flag.key,
      type: flag.type,
      archived: Boolean(flag.archivedAt),
      variations: flag.variations.map(({ key, value }) => ({ key, value })),
      // A flag with no config here cannot be evaluated. null makes the evaluator say INVALID_CONFIG
      // instead of hiding the problem behind FLAG_NOT_FOUND.
      config: config ? compileConfig(config, withDescriptions) : null,
    };
  });

  return { environment: environmentKey, flags: compiled.sort(compareKeys) };
}

/**
 * A strong ETag: a SHA-256 of the canonical payload. The `{ data }` wrapper around the payload never
 * changes, so hashing the payload is the same as hashing the response body.
 */
export function payloadEtag(payload) {
  return `"${createHash('sha256').update(canonicalJson(payload)).digest('hex')}"`;
}
