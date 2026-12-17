import { z } from 'zod';
import { FLAG_TYPES } from '../models/Flag.js';
import { LIFECYCLES } from '../domain/lifecycle.js';
import { variationValueProblem } from '../domain/variationValue.js';
import { comment, expectedVersion } from './common.js';
import { FLAG_KEY, LIMITS, TAG, VARIATION_KEY } from './limits.js';

const name = z.string().trim().min(1, 'Name is required.').max(LIMITS.flagNameChars);
const description = z.string().trim().max(LIMITS.flagDescriptionChars);
const lifecycle = z.enum(LIFECYCLES, `Must be one of: ${LIFECYCLES.join(', ')}.`);

// Lower-cased and de-duplicated before the pattern is checked, so "Beta" and "beta" are one tag.
const tags = z
  .array(
    z
      .string()
      .trim()
      .toLowerCase()
      .regex(TAG, 'Use lowercase letters, digits and hyphens, up to 32 characters.'),
  )
  .max(LIMITS.tagsPerFlag)
  .transform((list) => [...new Set(list)]);

const variationSchema = z.strictObject({
  key: z
    .string()
    .regex(VARIATION_KEY, 'Use lowercase letters, digits, dots, dashes or underscores.'),
  value: z.json(),
});

function checkUniqueKeys(variations, ctx) {
  const seen = new Set();
  variations.forEach((variation, index) => {
    if (seen.has(variation.key)) {
      ctx.addIssue({
        code: 'custom',
        path: [index, 'key'],
        message: 'Variation keys must be unique.',
      });
    }
    seen.add(variation.key);
  });
}

/** Shape only. Whether the values fit the flag's type is checked where the type is known. */
const variationList = z
  .array(variationSchema)
  .min(LIMITS.variationsMin, `A flag needs at least ${LIMITS.variationsMin} variations.`)
  .max(LIMITS.variationsPerFlag)
  .superRefine(checkUniqueKeys);

export const createFlagBody = z
  .strictObject({
    key: z
      .string()
      .regex(
        FLAG_KEY,
        'Use 2 to 64 lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit.',
      ),
    name,
    description: description.default(''),
    type: z.enum(FLAG_TYPES, `Must be one of: ${FLAG_TYPES.join(', ')}.`),
    variations: variationList.optional(),
    tags: tags.default([]),
    lifecycle,
  })
  .superRefine((body, ctx) => {
    if (body.type === 'boolean') {
      if (body.variations !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['variations'],
          message: 'Boolean flags get true and false automatically.',
        });
      }
      return;
    }
    if (body.variations === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['variations'],
        message: 'Variations are required for this type.',
      });
      return;
    }
    body.variations.forEach((variation, index) => {
      const problem = variationValueProblem(body.type, variation.value);
      if (problem)
        ctx.addIssue({ code: 'custom', path: ['variations', index, 'value'], message: problem });
    });
  });

// key and type are rejected earlier by rejectFields with IMMUTABLE_FIELD. Everything else a client
// might try to set (version, projectId, createdBy, archivedAt, ...) is an unknown field here.
export const patchFlagBody = z.strictObject({
  expectedVersion,
  comment,
  name: name.optional(),
  description: description.optional(),
  tags: tags.optional(),
  lifecycle: lifecycle.optional(),
  variations: variationList.optional(),
});

// Archive and restore need a comment, but a missing one is a 422 from the service, not a 400.
export const flagTransitionBody = z.strictObject({ expectedVersion, comment });

export const listFlagsQuery = z.strictObject({
  search: z.string().trim().max(LIMITS.searchChars).optional(),
  tag: z.string().trim().toLowerCase().max(32).optional(),
  status: z.enum(['active', 'stale', 'archived', 'all']).default('active'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
