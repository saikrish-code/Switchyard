import { z } from 'zod';
import { LIMITS, OPERATORS, OPERATOR_NAMES } from './operators.js';
import { formatPercent } from './rollout.js';

// The server's config rules (SPEC sections 3, 6 and 8), written again for the browser so a mistake
// shows beside the field before anything is sent. Error paths are the server's paths
// (`rules.0.clauses.1.values.0`, `fallthrough.rollout`, `targets.0.values.2`), so a message from this
// schema and a message from the API's details[] land on the same field.

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const tooLong = (n) => `Must be at most ${n} characters.`;

const VALUE_CHECKS = {
  scalar: (value) =>
    (typeof value === 'string' && value.length <= LIMITS.textChars) ||
    isNumber(value) ||
    typeof value === 'boolean'
      ? null
      : `Must be text up to ${LIMITS.textChars} characters, a number or true/false.`,
  text: (value) =>
    typeof value === 'string' && value.length <= LIMITS.textChars
      ? null
      : `Must be text up to ${LIMITS.textChars} characters.`,
  number: (value) => (isNumber(value) ? null : 'Must be a number.'),
};

function checkClauseValues(clause, ctx) {
  const shape = OPERATORS[clause.operator];
  if (shape.count === 'one' && clause.values.length > 1) {
    ctx.addIssue({
      code: 'custom',
      path: ['values'],
      message: `${OPERATORS[clause.operator].label} needs exactly one value.`,
    });
  }
  clause.values.forEach((value, index) => {
    const problem = VALUE_CHECKS[shape.valueType](value);
    if (problem) ctx.addIssue({ code: 'custom', path: ['values', index], message: problem });
  });
}

const clauseSchema = z
  .object({
    attribute: z
      .string()
      .min(1, 'Attribute is required.')
      .max(LIMITS.attributeChars, tooLong(LIMITS.attributeChars)),
    operator: z.enum(OPERATOR_NAMES, 'Unknown operator.'),
    values: z
      .array(z.unknown())
      .min(1, 'Add at least one value.')
      .max(LIMITS.valuesPerClause, `At most ${LIMITS.valuesPerClause} values.`),
    negate: z.boolean(),
  })
  .superRefine(checkClauseValues);

function checkRollout(rollout, ctx) {
  const total = rollout.reduce((sum, entry) => sum + entry.weight, 0);
  if (total !== LIMITS.totalWeight) {
    ctx.addIssue({
      code: 'custom',
      message: `Percentages must add up to 100% (they add up to ${formatPercent(total)}).`,
    });
  }
  const seen = new Set();
  rollout.forEach((entry, index) => {
    if (seen.has(entry.variation)) {
      ctx.addIssue({
        code: 'custom',
        path: [index, 'variation'],
        message: 'Each variation can appear once.',
      });
    }
    seen.add(entry.variation);
  });
}

const rolloutSchema = z
  .array(
    z.object({
      variation: z.string().min(1),
      weight: z
        .number()
        .int('Percentages must be whole basis points.')
        .min(0)
        .max(LIMITS.totalWeight),
    }),
  )
  .min(1, 'A rollout needs at least one variation.')
  .superRefine(checkRollout);

const serveSchema = z
  .object({
    variation: z.string().min(1, 'Choose a variation.').optional(),
    rollout: rolloutSchema.optional(),
  })
  .superRefine((serve, ctx) => {
    if ((serve.variation !== undefined) === (serve.rollout !== undefined)) {
      ctx.addIssue({ code: 'custom', message: 'Serve one variation or a rollout.' });
    }
  });

const ruleSchema = z.object({
  id: z.string().optional(),
  description: z.string().max(LIMITS.ruleDescriptionChars, tooLong(LIMITS.ruleDescriptionChars)),
  clauses: z
    .array(clauseSchema)
    .min(1, 'A rule needs at least one clause.')
    .max(LIMITS.clausesPerRule, `At most ${LIMITS.clausesPerRule} clauses.`),
  serve: serveSchema,
});

const configSchema = z
  .object({
    offVariation: z.string().min(1, 'Choose a variation.'),
    targets: z.array(
      z.object({
        variation: z.string().min(1),
        values: z.array(
          z
            .string()
            .min(1, 'Targeting keys cannot be empty.')
            .max(LIMITS.textChars, tooLong(LIMITS.textChars)),
        ),
      }),
    ),
    rules: z.array(ruleSchema).max(LIMITS.rules, `At most ${LIMITS.rules} rules.`),
    fallthrough: serveSchema,
  })
  .superRefine((state, ctx) => {
    const lists = new Set();
    const owners = new Set();
    let total = 0;
    state.targets.forEach((target, index) => {
      if (lists.has(target.variation)) {
        ctx.addIssue({
          code: 'custom',
          path: ['targets', index, 'variation'],
          message: 'Each variation can have one target list.',
        });
      }
      lists.add(target.variation);
      target.values.forEach((key, valueIndex) => {
        total += 1;
        if (owners.has(key)) {
          ctx.addIssue({
            code: 'custom',
            path: ['targets', index, 'values', valueIndex],
            message: 'A targeting key can appear in only one target.',
          });
        }
        owners.add(key);
      });
    });
    if (total > LIMITS.targetValuesTotal) {
      ctx.addIssue({
        code: 'custom',
        path: ['targets'],
        message: `At most ${LIMITS.targetValuesTotal} targeting keys in total (there are ${total}).`,
      });
    }
  });

// Where a config names a variation: the same list the server walks (domain/configState.js).
function variationReferences(state) {
  const serve = (value, path) =>
    value.rollout
      ? value.rollout.map((entry, index) => ({
          path: `${path}.rollout.${index}.variation`,
          variation: entry.variation,
        }))
      : [{ path: `${path}.variation`, variation: value.variation }];
  return [
    { path: 'offVariation', variation: state.offVariation },
    ...state.targets.map((target, index) => ({
      path: `targets.${index}.variation`,
      variation: target.variation,
    })),
    ...state.rules.flatMap((rule, index) => serve(rule.serve, `rules.${index}.serve`)),
    ...serve(state.fallthrough, 'fallthrough'),
  ];
}

/**
 * Checks a normalised config state.
 * @param {object} state from normalize()
 * @param {string[]} variationKeys the flag's variations: a config can only name these
 * @returns {Record<string, string>} message by path; empty when the state is valid
 */
export function validateConfig(state, variationKeys) {
  const errors = {};
  const known = new Set(variationKeys);
  const parsed = configSchema.safeParse(state);

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.');
      errors[path] ??= issue.message;
    }
  }
  for (const { path, variation } of variationReferences(state)) {
    if (variation && !known.has(variation))
      errors[path] ??= `Variation "${variation}" does not exist on this flag.`;
  }
  return errors;
}

/** The first path that has an error in document order, for moving focus to it. */
export const firstErrorPath = (errors) => Object.keys(errors)[0];
