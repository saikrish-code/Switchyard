import { deepEqual } from '../../lib/deepEqual.js';
import { completeRollout, rolloutServing } from './rollout.js';

// The editable part of a flag config and the pure functions that change it. The targeting editor
// holds a draft in this shape. `enabled` is not part of it: the kill switch applies at once and is
// its own request, so a draft never contains a stale on/off value.
//
//   draft = { offVariation, targets: [{ variation, values }], rules: [Rule], fallthrough: Serve }
//   Rule  = { uiKey, id?, description, clauses: [{ uiKey, attribute, operator, values, negate }], serve: Serve }
//   Serve = { variation } | { rollout: [{ variation, weight }] }
//
// `uiKey` identifies a rule or clause on screen (it is the React key, so reordering animates instead
// of re-rendering) and never leaves the browser. `id` is the server's rule id and is sent back.

export const EDITABLE_FIELDS = ['offVariation', 'targets', 'rules', 'fallthrough'];

let counter = 0;
const nextKey = () => `k${(counter += 1)}`;

const withRollout = (serve, variationKeys) =>
  serve.rollout
    ? { rollout: completeRollout(serve.rollout, variationKeys) }
    : { variation: serve.variation };

/** A draft from a config as the API returns it. Rollouts list every variation so each gets a slider. */
export function toDraft(config, variationKeys) {
  const state = structuredClone(config);
  return {
    offVariation: state.offVariation,
    targets: state.targets,
    rules: state.rules.map((rule) => ({
      uiKey: nextKey(),
      id: rule.id,
      description: rule.description ?? '',
      clauses: rule.clauses.map((clause) => ({
        uiKey: nextKey(),
        ...clause,
        negate: Boolean(clause.negate),
      })),
      serve: withRollout(rule.serve, variationKeys),
    })),
    fallthrough: withRollout(state.fallthrough, variationKeys),
  };
}

// A rollout entry at 0% serves nobody and moves nobody, so it is left out of what is compared and sent.
const normalizeServe = (serve) =>
  serve.rollout
    ? {
        rollout: serve.rollout
          .filter((entry) => entry.weight > 0)
          .map(({ variation, weight }) => ({ variation, weight })),
      }
    : { variation: serve.variation };

/**
 * The comparable, sendable form of a draft or of a config from the API: no UI keys, no empty target
 * lists, no 0% rollout entries, target lists in a fixed order. Two states that mean the same thing
 * normalise to equal values, so "has anything changed" is a plain deepEqual.
 */
export function normalize(state) {
  return {
    offVariation: state.offVariation,
    targets: state.targets
      .filter((target) => target.values.length > 0)
      .map(({ variation, values }) => ({ variation, values: [...values] }))
      .sort((a, b) => a.variation.localeCompare(b.variation)),
    rules: state.rules.map((rule) => ({
      ...(rule.id ? { id: rule.id } : {}),
      description: (rule.description ?? '').trim(),
      clauses: rule.clauses.map(({ attribute, operator, values, negate }) => ({
        attribute,
        operator,
        values: [...values],
        negate: Boolean(negate),
      })),
      serve: normalizeServe(rule.serve),
    })),
    fallthrough: normalizeServe(state.fallthrough),
  };
}

/** The body fields for a PUT: the normalised draft. The caller adds `enabled`, `expectedVersion` and `comment`. */
export const toRequestFields = (draft) => normalize(draft);

export const isDirty = (config, draft) => !deepEqual(normalize(config), normalize(draft));

/** Which top-level fields differ between two states. */
export const changedFields = (a, b) => {
  const [na, nb] = [normalize(a), normalize(b)];
  return EDITABLE_FIELDS.filter((field) => !deepEqual(na[field], nb[field]));
};

/**
 * Someone else saved while the draft was open. Brings the draft up to their version without losing
 * the draft's changes: a field only the draft changed keeps the draft's value, a field only they
 * changed takes theirs, and a field both changed differently keeps the draft's value and is reported
 * as a collision, so the review shows exactly what saving would overwrite.
 * @returns {{ draft: object, applied: string[], collisions: string[] }}
 */
export function reapplyOnto({ base, mine, theirs, variationKeys }) {
  const mineChanged = changedFields(base, mine);
  const theirsChanged = changedFields(base, theirs);
  const fresh = toDraft(theirs, variationKeys);

  const next = { ...fresh };
  for (const field of mineChanged) next[field] = mine[field];

  return {
    draft: next,
    applied: mineChanged,
    collisions: mineChanged.filter(
      (field) =>
        theirsChanged.includes(field) &&
        !deepEqual(normalize(theirs)[field], normalize(mine)[field]),
    ),
  };
}

// ---- edits: each returns a new draft ----

const mapRule = (draft, ruleKey, change) => ({
  ...draft,
  rules: draft.rules.map((rule) => (rule.uiKey === ruleKey ? change(rule) : rule)),
});

export const emptyClause = () => ({
  uiKey: nextKey(),
  attribute: '',
  operator: 'equals',
  values: [],
  negate: false,
});

export const emptyRule = (variationKeys) => ({
  uiKey: nextKey(),
  description: '',
  clauses: [emptyClause()],
  serve: { variation: variationKeys[0] },
});

export const addRule = (draft, variationKeys) => ({
  ...draft,
  rules: [...draft.rules, emptyRule(variationKeys)],
});
export const removeRule = (draft, ruleKey) => ({
  ...draft,
  rules: draft.rules.filter((rule) => rule.uiKey !== ruleKey),
});

/** Moves a rule one place up (-1) or down (1). Order is meaning: the first matching rule wins. */
export function moveRule(draft, ruleKey, direction) {
  const from = draft.rules.findIndex((rule) => rule.uiKey === ruleKey);
  const to = from + direction;
  if (from === -1 || to < 0 || to >= draft.rules.length) return draft;
  const rules = [...draft.rules];
  [rules[from], rules[to]] = [rules[to], rules[from]];
  return { ...draft, rules };
}

export const updateRule = (draft, ruleKey, patch) =>
  mapRule(draft, ruleKey, (rule) => ({ ...rule, ...patch }));

export const addClause = (draft, ruleKey) =>
  mapRule(draft, ruleKey, (rule) => ({ ...rule, clauses: [...rule.clauses, emptyClause()] }));

export const removeClause = (draft, ruleKey, clauseKey) =>
  mapRule(draft, ruleKey, (rule) => ({
    ...rule,
    clauses: rule.clauses.filter((clause) => clause.uiKey !== clauseKey),
  }));

export const updateClause = (draft, ruleKey, clauseKey, patch) =>
  mapRule(draft, ruleKey, (rule) => ({
    ...rule,
    clauses: rule.clauses.map((clause) =>
      clause.uiKey === clauseKey ? { ...clause, ...patch } : clause,
    ),
  }));

/** Replaces one variation's list of targeting keys. An empty list removes the target. */
export function setTargetValues(draft, variation, values) {
  const others = draft.targets.filter((target) => target.variation !== variation);
  return { ...draft, targets: values.length === 0 ? others : [...others, { variation, values }] };
}

export const targetValuesFor = (draft, variation) =>
  draft.targets.find((target) => target.variation === variation)?.values ?? [];

/** The serve to use when someone switches a serve to "rollout": everyone gets what it served before. */
export function serveAsRollout(serve, variationKeys) {
  if (serve.rollout) return serve;
  return { rollout: rolloutServing(serve.variation, variationKeys) };
}

/** The serve to use when someone switches a rollout back to one variation: the one with the most traffic. */
export function serveAsVariation(serve) {
  if (!serve.rollout) return serve;
  const top = serve.rollout.reduce((best, entry) => (entry.weight > best.weight ? entry : best));
  return { variation: top.variation };
}

/**
 * Applies one action to a draft. A reducer so the editor's state changes are named and testable.
 * `set` replaces the whole draft (initial load, discard, reload theirs).
 */
export function draftReducer(draft, action) {
  switch (action.type) {
    case 'set':
      return action.draft;
    case 'setOffVariation':
      return { ...draft, offVariation: action.variation };
    case 'setFallthrough':
      return { ...draft, fallthrough: action.serve };
    case 'addRule':
      return addRule(draft, action.variationKeys);
    case 'removeRule':
      return removeRule(draft, action.ruleKey);
    case 'moveRule':
      return moveRule(draft, action.ruleKey, action.direction);
    case 'updateRule':
      return updateRule(draft, action.ruleKey, action.patch);
    case 'addClause':
      return addClause(draft, action.ruleKey);
    case 'removeClause':
      return removeClause(draft, action.ruleKey, action.clauseKey);
    case 'updateClause':
      return updateClause(draft, action.ruleKey, action.clauseKey, action.patch);
    case 'setTargetValues':
      return setTargetValues(draft, action.variation, action.values);
    default:
      throw new Error(`Unknown draft action: ${action.type}`);
  }
}
