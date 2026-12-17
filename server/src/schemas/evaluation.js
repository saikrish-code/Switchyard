import { z } from 'zod';
import { rolloutSchema } from './configs.js';
import { EVALUATION_LIMITS } from './limits.js';

const isPlainObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isAttribute = (value) =>
  value === null ||
  typeof value === 'string' ||
  typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value));

// The evaluation context is a flat object (SPEC section 5). The parsed value is the caller's own
// object, untouched: copying it key by key could turn an own "__proto__" property into a prototype.
export const contextSchema = z.unknown().superRefine((context, ctx) => {
  if (!isPlainObject(context)) {
    ctx.addIssue({ code: 'custom', message: 'Context must be an object.' });
    return;
  }
  for (const [name, value] of Object.entries(context)) {
    if (!isAttribute(value)) {
      ctx.addIssue({
        code: 'custom',
        path: [name],
        message: 'Attributes must be strings, numbers, booleans or null.',
      });
    }
  }
  const bytes = Buffer.byteLength(JSON.stringify(context), 'utf8');
  if (bytes > EVALUATION_LIMITS.contextBytes) {
    ctx.addIssue({
      code: 'custom',
      message: `Context must be at most ${EVALUATION_LIMITS.contextBytes} bytes of JSON (it is ${bytes}).`,
    });
  }
});

// Repeated keys are answered once, in the order first given.
const flagKeys = z
  .array(z.string().min(1).max(64))
  .max(EVALUATION_LIMITS.flagKeysPerRequest)
  .transform((keys) => [...new Set(keys)])
  .optional();

export const sdkEvaluateBody = z.strictObject({ context: contextSchema, flagKeys });

export const playgroundEvaluateBody = z.strictObject({
  environmentKey: z.string().min(1).max(32),
  context: contextSchema,
  flagKeys,
});

export const simulateBody = z.strictObject({
  environmentKey: z.string().min(1).max(32),
  rollout: rolloutSchema,
  sampleSize: z
    .number('sampleSize is required.')
    .int('sampleSize must be a whole number.')
    .min(EVALUATION_LIMITS.simulationSampleMin)
    .max(EVALUATION_LIMITS.simulationSampleMax),
});
