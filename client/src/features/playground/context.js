// What the playground sends as the evaluation context, and the checks the API would make (SPEC
// section 4: a flat object of strings, numbers, booleans or null, at most 8192 bytes of JSON).

export const MAX_CONTEXT_BYTES = 8192;

/** Contexts to start from. Each is plain JSON the person can then edit. */
export const PRESETS = [
  {
    id: 'internal',
    label: 'Internal user',
    context: { targetingKey: 'internal-1', email: 'dev@switchyard.dev', internal: true },
  },
  {
    id: 'indian',
    label: 'Indian user',
    context: { targetingKey: 'user-in-42', country: 'IN', plan: 'free' },
  },
  {
    id: 'anonymous',
    label: 'No userId',
    // Without a targetingKey, individual targets are skipped and a percentage rollout cannot bucket anyone.
    context: { country: 'IN' },
  },
];

export const toText = (context) => JSON.stringify(context, null, 2);

/**
 * Checks the text of the context editor.
 * @returns {{ context: object } | { problem: string }}
 */
export function readContext(text) {
  if (text.trim() === '')
    return { problem: 'Enter a JSON object, for example {"targetingKey": "user-1"}.' };

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { problem: `Not valid JSON: ${error.message}` };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { problem: 'The context must be a JSON object, like {"country": "IN"}.' };
  }
  if (new TextEncoder().encode(JSON.stringify(parsed)).length > MAX_CONTEXT_BYTES) {
    return { problem: `The context must be at most ${MAX_CONTEXT_BYTES} bytes of JSON.` };
  }
  for (const [name, value] of Object.entries(parsed)) {
    if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) {
      return {
        problem: `"${name}" must be a string, number, boolean or null. Nested values are not allowed.`,
      };
    }
  }
  // A targetingKey that is not a string is allowed: the evaluator treats it as missing, which is worth seeing in the trace.
  return { context: parsed };
}
