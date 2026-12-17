// Result reasons and error codes from SPEC section 5. Plain strings, so they serialise as they are.

export const REASON = Object.freeze({
  ERROR: 'ERROR',
  DISABLED: 'DISABLED',
  TARGETING_MATCH: 'TARGETING_MATCH',
  SPLIT: 'SPLIT',
  DEFAULT: 'DEFAULT',
});

export const ERROR_CODE = Object.freeze({
  FLAG_NOT_FOUND: 'FLAG_NOT_FOUND',
  TARGETING_KEY_MISSING: 'TARGETING_KEY_MISSING',
  INVALID_CONFIG: 'INVALID_CONFIG',
});

/**
 * The reason for serving a rule or the fallthrough (SPEC section 5, steps 4 and 5).
 * A rollout is always SPLIT. A fixed serve is TARGETING_MATCH from a rule and DEFAULT from the fallthrough.
 * @param {'rule' | 'fallthrough'} source
 * @param {'fixed' | 'rollout'} kind
 */
export function reasonForServe(source, kind) {
  if (kind === 'rollout') return REASON.SPLIT;
  return source === 'rule' ? REASON.TARGETING_MATCH : REASON.DEFAULT;
}
