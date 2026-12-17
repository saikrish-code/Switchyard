// Small helpers shared by the evaluator files. Pure: no imports, no I/O.

const MAX_SHOWN_CHARS = 40;
const MAX_SHOWN_ITEMS = 5;

export const isObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Short JSON for trace lines, so one huge value cannot flood a trace. */
export function show(value) {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > MAX_SHOWN_CHARS ? `${text.slice(0, MAX_SHOWN_CHARS - 1)}…` : text;
}

/** Only called with a clause's values after the clause was checked, so it is always a list. */
export function showList(values) {
  const shown = values.slice(0, MAX_SHOWN_ITEMS).map(show).join(', ');
  const hidden = values.length - MAX_SHOWN_ITEMS;
  return `[${shown}${hidden > 0 ? `, … ${hidden} more` : ''}]`;
}
