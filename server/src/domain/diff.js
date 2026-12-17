import { isDeepStrictEqual } from 'node:util';

const isPlainObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Lists what changed between two states as readable paths, for the audit log and revert previews.
 * Paths use dots for both keys and positions: `rules.0.clauses.1.values.0`, `fallthrough.rollout.1.weight`.
 * Arrays are compared by position, so removing the first rule shows every later rule as changed;
 * that is accurate, because a rule's position decides which one wins. A value that exists on one side
 * only is reported with `null` on the other.
 *
 * @param {unknown} before
 * @param {unknown} after
 * @returns {{ path: string, before: unknown, after: unknown }[]}
 */
export function diffStates(before, after) {
  const changes = [];
  collect(before, after, '', changes);
  return changes;
}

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
  if (!isDeepStrictEqual(before, after)) {
    changes.push({ path, before: before ?? null, after: after ?? null });
  }
}
