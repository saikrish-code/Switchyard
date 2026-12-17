// Variation values are typed as text in forms; each flag type says what text is acceptable and how it
// becomes the stored value. Shared by Create flag and the Variations tab.

const STRING_MAX = 4096;
const JSON_MAX_BYTES = 8192;

/** What is wrong with the text for a variation of this type, or null when it is fine. */
export function valueProblem(type, text) {
  if (type === 'string')
    return text.length > STRING_MAX ? `Must be at most ${STRING_MAX} characters.` : null;
  if (type === 'number')
    return text.trim() !== '' && Number.isFinite(Number(text)) ? null : 'Enter a number.';
  if (type === 'json') {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null) return 'Must be a JSON object or array.';
      if (new TextEncoder().encode(JSON.stringify(parsed)).length > JSON_MAX_BYTES)
        return `Must be at most ${JSON_MAX_BYTES} bytes of JSON.`;
      return null;
    } catch {
      return 'Not valid JSON.';
    }
  }
  return null;
}

/** The value to send for text that passed valueProblem(). */
export const parseValue = (type, text) =>
  type === 'number' ? Number(text) : type === 'json' ? JSON.parse(text) : text;

/** A stored value as editable text. */
export const valueToText = (type, value) =>
  type === 'json' ? JSON.stringify(value) : String(value);
