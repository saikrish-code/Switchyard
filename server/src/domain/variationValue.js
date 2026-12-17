import { LIMITS } from '../schemas/limits.js';

const isPlainObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Keys starting with "$" are operators in MongoDB queries, so a stored one is an injection risk later.
function hasDollarKey(value) {
  if (Array.isArray(value)) return value.some(hasDollarKey);
  if (!isPlainObject(value)) return false;
  return Object.entries(value).some(([key, inner]) => key.startsWith('$') || hasDollarKey(inner));
}

/**
 * Checks a variation value against its flag's type (SPEC section 8).
 * @returns {string | null} what is wrong, or null when the value is fine
 */
export function variationValueProblem(type, value) {
  switch (type) {
    case 'boolean':
      return typeof value === 'boolean' ? null : 'Must be true or false.';
    case 'string':
      if (typeof value !== 'string') return 'Must be a string.';
      return value.length <= LIMITS.variationStringChars
        ? null
        : `Must be at most ${LIMITS.variationStringChars} characters.`;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        ? null
        : 'Must be a finite number.';
    case 'json':
      if (typeof value !== 'object' || value === null) return 'Must be a JSON object or array.';
      if (Buffer.byteLength(JSON.stringify(value), 'utf8') > LIMITS.variationJsonBytes) {
        return `Must be at most ${LIMITS.variationJsonBytes} bytes of JSON.`;
      }
      return hasDollarKey(value) ? 'Keys starting with "$" are not allowed.' : null;
    default:
      return 'Unknown flag type.';
  }
}
