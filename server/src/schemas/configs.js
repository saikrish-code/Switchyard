import { z } from 'zod';
import { OPERATOR_NAMES, OPERATOR_SHAPES } from '../evaluator/index.js';
import { comment, expectedVersion } from './common.js';
import { LIMITS, VARIATION_KEY } from './limits.js';

// Everything that can be checked without loading the flag. Whether the variations named here exist
// on the flag is checked by the service, which answers 422 INVALID_CONFIG (SPEC section 6, step 5).

const variationRef = z.string().regex(VARIATION_KEY, 'Must be a valid variation key.');
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

const VALUE_CHECKS = {
  scalar: (value) =>
    (typeof value === 'string' && value.length <= LIMITS.clauseTextChars) ||
    isNumber(value) ||
    typeof value === 'boolean'
      ? null
      : `Must be a string up to ${LIMITS.clauseTextChars} characters, a number or a boolean.`,
  text: (value) =>
    typeof value === 'string' && value.length <= LIMITS.clauseTextChars
      ? null
      : `Must be a string up to ${LIMITS.clauseTextChars} characters.`,
  number: (value) => (isNumber(value) ? null : 'Must be a number.'),
};

// "Clause values match the operator": equals takes one value, contains takes text, gt takes a number.
// An empty list is already reported by min(1) on the values field, so only too many values is checked here.
function checkClauseValues(clause, ctx) {
  const shape = OPERATOR_SHAPES[clause.operator];
  if (shape.count === 'one' && clause.values.length > 1) {
    ctx.addIssue({
      code: 'custom',
      path: ['values'],
      message: `${clause.operator} needs exactly one value.`,
    });
  }
  clause.values.forEach((value, index) => {
    const problem = VALUE_CHECKS[shape.valueType](value);
    if (problem) ctx.addIssue({ code: 'custom', path: ['values', index], message: problem });
  });
}

const clauseSchema = z
  .strictObject({
    attribute: z.string().min(1, 'Attribute is required.').max(LIMITS.attributeNameChars),
    operator: z.enum(OPERATOR_NAMES, 'Unknown operator.'),
    values: z
      .array(z.unknown())
      .min(1, 'At least one value is required.')
      .max(LIMITS.valuesPerClause),
    negate: z.boolean().default(false),
  })
  .superRefine(checkClauseValues);

const rolloutEntrySchema = z.strictObject({
  variation: variationRef,
  weight: z.number().int('Weight must be a whole number.').min(0).max(LIMITS.totalWeight),
});

// Paths are relative to the rollout list, so the same check works inside a serve and on its own (simulation).
function checkRollout(rollout, ctx) {
  const total = rollout.reduce((sum, entry) => sum + entry.weight, 0);
  if (total !== LIMITS.totalWeight) {
    ctx.addIssue({
      code: 'custom',
      message: `Weights must add up to ${LIMITS.totalWeight} (they add up to ${total}).`,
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

export const rolloutSchema = z
  .array(rolloutEntrySchema)
  .min(1)
  .max(LIMITS.variationsPerFlag)
  .superRefine(checkRollout);

function checkServe(serve, ctx) {
  if ((serve.variation !== undefined) === (serve.rollout !== undefined)) {
    ctx.addIssue({ code: 'custom', message: 'Serve exactly one of "variation" or "rollout".' });
  }
}

export const serveSchema = z
  .strictObject({
    variation: variationRef.optional(),
    rollout: rolloutSchema.optional(),
  })
  .superRefine(checkServe);

const targetSchema = z.strictObject({
  variation: variationRef,
  values: z.array(
    z.string().min(1, 'Targeting keys cannot be empty.').max(LIMITS.targetValueChars),
  ),
});

const ruleSchema = z.strictObject({
  // The server assigns an id when the client omits one. A client that sends it back keeps the rule's identity.
  id: z.uuid('Must be a UUID.').optional(),
  description: z.string().trim().max(LIMITS.ruleDescriptionChars).default(''),
  clauses: z
    .array(clauseSchema)
    .min(1, 'A rule needs at least one clause.')
    .max(LIMITS.clausesPerRule),
  serve: serveSchema,
});

function checkTargets(targets, ctx) {
  const variations = new Set();
  const owners = new Map();
  let total = 0;

  targets.forEach((target, index) => {
    if (variations.has(target.variation)) {
      ctx.addIssue({
        code: 'custom',
        path: ['targets', index, 'variation'],
        message: 'Each variation can have one target list.',
      });
    }
    variations.add(target.variation);

    target.values.forEach((key, valueIndex) => {
      total += 1;
      if (owners.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['targets', index, 'values', valueIndex],
          message: 'A targeting key can appear in only one target.',
        });
      }
      owners.set(key, index);
    });
  });

  if (total > LIMITS.targetValuesTotal) {
    ctx.addIssue({
      code: 'custom',
      path: ['targets'],
      message: `At most ${LIMITS.targetValuesTotal} targeting keys in total (there are ${total}).`,
    });
  }
}

function checkRuleIds(rules, ctx) {
  const seen = new Set();
  rules.forEach((rule, index) => {
    if (rule.id === undefined) return;
    if (seen.has(rule.id))
      ctx.addIssue({
        code: 'custom',
        path: ['rules', index, 'id'],
        message: 'Rule ids must be unique.',
      });
    seen.add(rule.id);
  });
}

// The fields a client may set on a config. Anything else (version, salt, projectId, flagId,
// updatedBy) is rejected as an unknown field by the strict object: an allow-list, not a block-list.
const editableFields = {
  enabled: z.boolean(),
  offVariation: variationRef,
  targets: z.array(targetSchema).max(LIMITS.variationsPerFlag),
  rules: z.array(ruleSchema).max(LIMITS.rulesPerConfig),
  fallthrough: serveSchema,
};

export const putConfigBody = z
  .strictObject({ expectedVersion, comment, ...editableFields })
  .superRefine((body, ctx) => {
    checkTargets(body.targets, ctx);
    checkRuleIds(body.rules, ctx);
  });

export const toggleBody = z.strictObject({ expectedVersion, enabled: z.boolean(), comment });

export const revertBody = z.strictObject({ expectedVersion, comment });
