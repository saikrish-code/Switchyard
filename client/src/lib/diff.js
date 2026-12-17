import { deepEqual } from './deepEqual.js';

const isPlainObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const join = (base, part) => (base === '' ? String(part) : `${base}.${part}`);

function collect(before, after, path, changes) {
  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) collect(before[key], after[key], join(path, key), changes);
    return;
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    const length = Math.max(before.length, after.length);
    for (let index = 0; index < length; index += 1) {
      collect(before[index], after[index], join(path, index), changes);
    }
    return;
  }
  if (!deepEqual(before, after))
    changes.push({ path, before: before ?? null, after: after ?? null });
}

/**
 * What changed between two config states, as `[{ path, before, after }]`. The same rules as the
 * server's diff (arrays by position, dots for keys and positions, `null` for "absent"), so a diff
 * made here before saving reads the same as the one the audit log stores afterwards.
 */
export function diffStates(before, after) {
  const changes = [];
  collect(before, after, '', changes);
  return changes;
}

const ordinal = (index) => Number(index) + 1;

function ruleLabel(index, states) {
  const description = states.map((state) => state?.rules?.[index]?.description).find(Boolean);
  return description ? `Rule ${ordinal(index)} (${description})` : `Rule ${ordinal(index)}`;
}

function targetLabel(index, states) {
  const variation = states.map((state) => state?.targets?.[index]?.variation).find(Boolean);
  return variation ? `Targets for ${variation}` : `Targets list ${ordinal(index)}`;
}

const SERVE_PARTS = {
  variation: 'serves',
  rollout: 'rollout',
};

// "rollout.1.weight" -> "rollout, entry 2, weight"
function describeServe(parts) {
  const words = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (/^\d+$/.test(part)) words.push(`entry ${ordinal(part)}`);
    else words.push(SERVE_PARTS[part] ?? part);
  }
  return words.join(', ');
}

/**
 * A readable name for a diff path: `rules.1.clauses.0.values.2` becomes "Rule 2, clause 1, value 3".
 * `states` are the before and after states, used to name a rule by its description and a target
 * list by its variation when those are known.
 */
export function describePath(path, states = []) {
  const parts = path.split('.');
  const [head, index, ...rest] = parts;

  if (head === 'enabled') return 'Enabled';
  if (head === 'offVariation') return 'Off variation';
  if (head === 'fallthrough')
    return ['Default rule', describeServe(parts.slice(1))].filter(Boolean).join(': ');

  if (head === 'targets' && index !== undefined) {
    const [field, valueIndex] = rest;
    const label = targetLabel(index, states);
    if (field === 'values')
      return valueIndex === undefined ? label : `${label}, key ${ordinal(valueIndex)}`;
    return rest.length === 0 ? label : `${label}, ${field}`;
  }

  if (head === 'rules' && index !== undefined) {
    const label = ruleLabel(index, states);
    const [field, ...tail] = rest;
    if (field === undefined) return label;
    if (field === 'description') return `${label}: description`;
    if (field === 'clauses') {
      const [clauseIndex, clauseField, valueIndex] = tail;
      if (clauseIndex === undefined) return `${label}: clauses`;
      const clause = `${label}, clause ${ordinal(clauseIndex)}`;
      if (clauseField === undefined) return clause;
      if (clauseField === 'values')
        return valueIndex === undefined
          ? `${clause}: values`
          : `${clause}: value ${ordinal(valueIndex)}`;
      return `${clause}: ${clauseField}`;
    }
    if (field === 'serve') return `${label}: ${describeServe(tail) || 'serve'}`;
    return `${label}: ${field}`;
  }
  return path;
}

/** How a diff value reads on screen. Weights are stored in basis points and shown as percentages. */
export function formatDiffValue(path, value) {
  if (value === null || value === undefined) return null;
  if (path.endsWith('.weight') && typeof value === 'number') return `${value / 100}%`;
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
