import { describe, expect, it } from 'vitest';
import {
  changedFields,
  draftReducer,
  isDirty,
  moveRule,
  normalize,
  reapplyOnto,
  serveAsRollout,
  serveAsVariation,
  setTargetValues,
  toDraft,
  toRequestFields,
} from './configModel.js';

const VARIATIONS = ['on', 'off'];

const config = (overrides = {}) => ({
  enabled: true,
  offVariation: 'off',
  targets: [],
  rules: [
    {
      id: 'r1',
      description: 'India',
      clauses: [{ attribute: 'country', operator: 'in', values: ['IN'], negate: false }],
      serve: { variation: 'on' },
    },
  ],
  fallthrough: {
    rollout: [
      { variation: 'on', weight: 1000 },
      { variation: 'off', weight: 9000 },
    ],
  },
  version: 3,
  ...overrides,
});

describe('toDraft and normalize', () => {
  it('round-trips a config: a draft built from it is not dirty', () => {
    const base = config();
    expect(isDirty(base, toDraft(base, VARIATIONS))).toBe(false);
  });

  it('adds UI keys to the draft but never sends them', () => {
    const draft = toDraft(config(), VARIATIONS);
    expect(draft.rules[0].uiKey).toBeTruthy();
    expect(JSON.stringify(toRequestFields(draft))).not.toContain('uiKey');
  });

  it('leaves out 0% rollout entries and empty target lists, and sorts targets', () => {
    const base = config({ fallthrough: { rollout: [{ variation: 'on', weight: 10000 }] } });
    const draft = toDraft(base, VARIATIONS);
    expect(draft.fallthrough.rollout).toHaveLength(2); // the 0% slider exists on screen...
    const sent = normalize({
      ...draft,
      targets: [
        { variation: 'on', values: ['b'] },
        { variation: 'off', values: [] },
        { variation: 'a-first', values: ['x'] },
      ],
    });
    expect(sent.fallthrough).toEqual({ rollout: [{ variation: 'on', weight: 10000 }] }); // ...but is not sent
    expect(sent.targets.map((target) => target.variation)).toEqual(['a-first', 'on']);
  });

  it('keeps the server rule id so the rule keeps its identity', () => {
    expect(toRequestFields(toDraft(config(), VARIATIONS)).rules[0].id).toBe('r1');
  });
});

describe('draft edits', () => {
  it('marks the draft dirty after an edit and clean again when it is undone', () => {
    const base = config();
    const draft = toDraft(base, VARIATIONS);
    const edited = draftReducer(draft, { type: 'setOffVariation', variation: 'on' });
    expect(isDirty(base, edited)).toBe(true);
    expect(isDirty(base, draftReducer(edited, { type: 'setOffVariation', variation: 'off' }))).toBe(
      false,
    );
  });

  it('moves a rule up and down and ignores moves past either end', () => {
    const draft = toDraft(
      config({
        rules: [
          { id: 'a', description: 'A', clauses: [], serve: { variation: 'on' } },
          { id: 'b', description: 'B', clauses: [], serve: { variation: 'on' } },
        ],
      }),
      VARIATIONS,
    );
    const [first, second] = draft.rules;
    const moved = moveRule(draft, first.uiKey, 1);
    expect(moved.rules.map((rule) => rule.id)).toEqual(['b', 'a']);
    expect(moveRule(draft, first.uiKey, -1)).toBe(draft);
    expect(moveRule(draft, second.uiKey, 1)).toBe(draft);
  });

  it('adds a rule with one empty clause serving the first variation, and removes it again', () => {
    const draft = toDraft(config(), VARIATIONS);
    const added = draftReducer(draft, { type: 'addRule', variationKeys: VARIATIONS });
    const fresh = added.rules.at(-1);
    expect(fresh.clauses).toHaveLength(1);
    expect(fresh.serve).toEqual({ variation: 'on' });
    const removed = draftReducer(added, { type: 'removeRule', ruleKey: fresh.uiKey });
    expect(removed.rules).toHaveLength(1);
  });

  it('removes a target when its list is emptied', () => {
    const draft = setTargetValues(toDraft(config(), VARIATIONS), 'on', ['u1']);
    expect(draft.targets).toEqual([{ variation: 'on', values: ['u1'] }]);
    expect(setTargetValues(draft, 'on', []).targets).toEqual([]);
  });

  it('switches a serve to a rollout giving everyone what it served, and back to the top variation', () => {
    const asRollout = serveAsRollout({ variation: 'off' }, VARIATIONS);
    expect(asRollout).toEqual({
      rollout: [
        { variation: 'on', weight: 0 },
        { variation: 'off', weight: 10000 },
      ],
    });
    expect(serveAsVariation(asRollout)).toEqual({ variation: 'off' });
  });
});

describe('changedFields', () => {
  it('ignores the kill switch and the version: they are not editable fields', () => {
    expect(changedFields(config(), config({ enabled: false, version: 9 }))).toEqual([]);
  });

  it('names the fields that differ', () => {
    expect(changedFields(config(), config({ offVariation: 'on' }))).toEqual(['offVariation']);
  });
});

describe('reapplyOnto', () => {
  const base = config();
  const mineDraft = (patch) => ({ ...toDraft(base, VARIATIONS), ...patch });

  it('keeps my changes on top of their unrelated changes', () => {
    const theirs = config({ version: 4, offVariation: 'on' });
    const mine = mineDraft({ targets: [{ variation: 'on', values: ['u1'] }] });
    const result = reapplyOnto({ base, mine, theirs, variationKeys: VARIATIONS });
    expect(result.draft.offVariation).toBe('on'); // theirs
    expect(result.draft.targets).toEqual([{ variation: 'on', values: ['u1'] }]); // mine
    expect(result.collisions).toEqual([]);
  });

  it('keeps mine and reports a collision when we both changed the same field differently', () => {
    const theirs = config({ version: 4, offVariation: 'on' });
    const mine = mineDraft({ offVariation: 'weird' });
    const result = reapplyOnto({ base, mine, theirs, variationKeys: VARIATIONS });
    expect(result.draft.offVariation).toBe('weird');
    expect(result.collisions).toEqual(['offVariation']);
  });

  it('reports no collision when we both made the same change', () => {
    const theirs = config({ version: 4, offVariation: 'on' });
    const mine = mineDraft({ offVariation: 'on' });
    expect(reapplyOnto({ base, mine, theirs, variationKeys: VARIATIONS }).collisions).toEqual([]);
  });
});
