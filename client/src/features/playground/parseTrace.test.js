import { describe, expect, it } from 'vitest';
import { parseTrace } from './parseTrace.js';

// These are the evaluator's own sentences (server/src/evaluator/evaluate.js and operators.js).
const kinds = (trace) => parseTrace(trace).map((step) => step.kind);

describe('parseTrace', () => {
  it('marks a passing and a failing target check', () => {
    expect(
      kinds([
        'The flag is enabled.',
        'targetingKey "u1" is an individual target for variation "on".',
        'Result: variation "on" (TARGETING_MATCH).',
      ]),
    ).toEqual(['pass', 'pass']);
    expect(kinds(['targetingKey "u9" is not in any individual target.'])).toEqual(['fail']);
  });

  it('marks a disabled or archived flag as a cross', () => {
    expect(
      kinds(['The flag is disabled in this environment, so it serves its off variation.']),
    ).toEqual(['fail']);
    expect(kinds(['The flag is archived, so it serves its off variation.'])).toEqual(['fail']);
  });

  it('nests clauses under their rule with a check or a cross each, then the rule result', () => {
    const steps = parseTrace([
      'Rule 1 (India), clause 1: attribute "country" is "IN"; in ["IN","US"]: matches.',
      'Rule 1 (India), clause 2: attribute "plan" is "free"; equals ["pro"]: does not match.',
      'Rule 1 (India) does not match.',
    ]);
    expect(steps.map((step) => [step.kind, step.depth])).toEqual([
      ['pass', 1],
      ['fail', 1],
      ['fail', 0],
    ]);
    expect(steps[0].rule).toBe('Rule 1 (India)');
    expect(steps[1].text).toBe(
      'Clause 2: attribute "plan" is "free"; equals ["pro"]: does not match',
    );
  });

  it('treats a missing attribute as a failed clause', () => {
    expect(
      kinds(['Rule 2, clause 1: attribute "age" is missing, so the clause does not match.']),
    ).toEqual(['fail']);
  });

  it('marks a rule whose clauses all matched as a check', () => {
    expect(kinds(['Rule 3 matches: all 2 clause(s) matched.'])).toEqual(['pass']);
  });

  it('reads the rollout bucket and the range it fell in', () => {
    const [step] = parseTrace([
      'Rollout: targetingKey "user-1" is in bucket 5752 of 10000, which belongs to variation "bold" (buckets 3400 to 6698).',
    ]);
    expect(step.kind).toBe('rollout');
    expect(step.rollout).toEqual({
      bucket: 5752,
      total: 10000,
      variation: '"bold"',
      start: 3400,
      end: 6699, // exclusive: the sentence says the last bucket is 6698
    });
  });

  it('marks a rollout with no targetingKey and an invalid config as crosses', () => {
    expect(
      kinds([
        'The serve is a percentage rollout but the context has no targetingKey, so it serves the off variation.',
        'Invalid configuration: the config has no salt.',
        'The flag does not exist.',
      ]),
    ).toEqual(['fail', 'fail', 'fail']);
  });

  it('leaves out the final Result line, which the result row shows', () => {
    expect(parseTrace(['Result: variation "on" (DEFAULT).'])).toEqual([]);
  });

  it('keeps a line it does not recognise as a plain note', () => {
    expect(parseTrace(['Something new the evaluator says.'])).toEqual([
      { kind: 'note', text: 'Something new the evaluator says', depth: 0 },
    ]);
  });
});
