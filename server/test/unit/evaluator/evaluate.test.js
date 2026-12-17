import { describe, expect, it } from 'vitest';
import { bucket, ERROR_CODE, evaluate, REASON } from '../../../src/evaluator/index.js';
import {
  clause,
  deepFreeze,
  keyInBucket,
  makeConfig,
  makeFlag,
  rolloutConfig,
  rule,
  split,
} from './fixtures.js';

const ana = { targetingKey: 'ana', country: 'IN', age: 31, plan: 'pro' };
const inIndia = clause('country', 'equals', ['IN']);

/** value and variation come from the flag; errorCode must be absent unless the test names one. */
function expectResult(result, { value, variation, reason, errorCode }) {
  expect(result).toMatchObject({ value, variation, reason });
  expect(result.errorCode).toBe(errorCode);
  expect('errorCode' in result).toBe(errorCode !== undefined);
  expect(result.trace.length).toBeGreaterThan(0);
  result.trace.forEach((line) => expect(line).toEqual(expect.any(String)));
}

describe('reasons and precedence (target > rule > fallthrough)', () => {
  const RED = { value: '#f00', variation: 'red' };
  const GREEN = { value: '#0f0', variation: 'green' };
  const BLUE = { value: '#00f', variation: 'blue' };
  const NOT_FOUND = {
    value: null,
    variation: null,
    reason: REASON.ERROR,
    errorCode: ERROR_CODE.FLAG_NOT_FOUND,
  };

  // [label, flag, config, context, expected]
  it.each([
    [
      'a missing flag (undefined) is ERROR / FLAG_NOT_FOUND',
      undefined,
      makeConfig(),
      ana,
      NOT_FOUND,
    ],
    ['a missing flag (null) is ERROR / FLAG_NOT_FOUND', null, makeConfig(), ana, NOT_FOUND],
    ['a missing flag is reported even without a config', undefined, undefined, ana, NOT_FOUND],
    [
      'a disabled config serves the off variation: DISABLED',
      makeFlag(),
      makeConfig({ enabled: false, offVariation: 'red' }),
      ana,
      { ...RED, reason: REASON.DISABLED },
    ],
    [
      'an archived flag serves the off variation even when enabled',
      makeFlag({ archived: true }),
      makeConfig({ enabled: true, offVariation: 'blue' }),
      ana,
      { ...BLUE, reason: REASON.DISABLED },
    ],
    [
      'disabled beats a matching target',
      makeFlag(),
      makeConfig({ enabled: false, targets: [{ variation: 'blue', values: ['ana'] }] }),
      ana,
      { ...RED, reason: REASON.DISABLED },
    ],
    [
      'disabled beats a matching rule',
      makeFlag(),
      makeConfig({ enabled: false, rules: [rule([inIndia], { variation: 'blue' })] }),
      ana,
      { ...RED, reason: REASON.DISABLED },
    ],
    [
      'only a real true enables: the string "true" does not (fail safe)',
      makeFlag(),
      makeConfig({ enabled: 'true' }),
      ana,
      { ...RED, reason: REASON.DISABLED },
    ],
    [
      'a config without "enabled" is disabled',
      makeFlag(),
      makeConfig({ enabled: undefined }),
      ana,
      { ...RED, reason: REASON.DISABLED },
    ],
    [
      'a flag without an "archived" field is not archived',
      makeFlag({ archived: undefined }),
      makeConfig(),
      ana,
      { ...GREEN, reason: REASON.DEFAULT },
    ],
    [
      'an individual target is TARGETING_MATCH',
      makeFlag(),
      makeConfig({ targets: [{ variation: 'blue', values: ['ana'] }] }),
      ana,
      { ...BLUE, reason: REASON.TARGETING_MATCH },
    ],
    [
      'a target beats a matching rule and the fallthrough',
      makeFlag(),
      makeConfig({
        targets: [{ variation: 'blue', values: ['ana'] }],
        rules: [rule([inIndia], { variation: 'red' })],
        fallthrough: { variation: 'green' },
      }),
      ana,
      { ...BLUE, reason: REASON.TARGETING_MATCH },
    ],
    [
      'a target for someone else does not apply',
      makeFlag(),
      makeConfig({ targets: [{ variation: 'blue', values: ['bob', 'carol'] }] }),
      ana,
      { ...GREEN, reason: REASON.DEFAULT },
    ],
    [
      'a matching rule serving a fixed variation is TARGETING_MATCH',
      makeFlag(),
      makeConfig({ rules: [rule([inIndia], { variation: 'blue' })] }),
      ana,
      { ...BLUE, reason: REASON.TARGETING_MATCH },
    ],
    [
      'a matching rule beats the fallthrough',
      makeFlag(),
      makeConfig({
        rules: [rule([inIndia], { variation: 'blue' })],
        fallthrough: { variation: 'red' },
      }),
      ana,
      { ...BLUE, reason: REASON.TARGETING_MATCH },
    ],
    [
      'a matching rule serving a rollout is SPLIT',
      makeFlag(),
      makeConfig({ rules: [rule([inIndia], split(['blue', 10000]))] }),
      ana,
      { ...BLUE, reason: REASON.SPLIT },
    ],
    [
      'a fixed fallthrough is DEFAULT',
      makeFlag(),
      makeConfig({ fallthrough: { variation: 'blue' } }),
      ana,
      { ...BLUE, reason: REASON.DEFAULT },
    ],
    [
      'a fallthrough rollout is SPLIT',
      makeFlag(),
      makeConfig({ fallthrough: split(['blue', 10000]) }),
      ana,
      { ...BLUE, reason: REASON.SPLIT },
    ],
    [
      'a rule that does not match falls through to DEFAULT',
      makeFlag(),
      makeConfig({ rules: [rule([clause('country', 'equals', ['US'])], { variation: 'blue' })] }),
      ana,
      { ...GREEN, reason: REASON.DEFAULT },
    ],
    [
      'with no targets, no rules and a fixed fallthrough: DEFAULT',
      makeFlag(),
      makeConfig({ targets: [], rules: [] }),
      ana,
      { ...GREEN, reason: REASON.DEFAULT },
    ],
    [
      'missing targets and rules lists are treated as empty',
      makeFlag(),
      makeConfig({ targets: undefined, rules: undefined }),
      ana,
      { ...GREEN, reason: REASON.DEFAULT },
    ],
  ])('%s', (_label, flag, config, context, expected) => {
    expectResult(evaluate(flag, config, context), expected);
  });

  it('serves falsy values as they are, not as "missing"', () => {
    const flag = makeFlag({
      variations: [
        { key: 'off', value: false },
        { key: 'zero', value: 0 },
        { key: 'empty', value: '' },
      ],
    });

    expect(evaluate(flag, makeConfig({ offVariation: 'off', enabled: false }), ana).value).toBe(
      false,
    );
    expect(evaluate(flag, makeConfig({ fallthrough: { variation: 'zero' } }), ana).value).toBe(0);
    expect(evaluate(flag, makeConfig({ fallthrough: { variation: 'empty' } }), ana).value).toBe('');
  });
});

describe('individual targets', () => {
  it('uses the first target that lists the key when two do', () => {
    const config = makeConfig({
      targets: [
        { variation: 'blue', values: ['ana'] },
        { variation: 'red', values: ['ana'] },
      ],
    });

    expect(evaluate(makeFlag(), config, ana).variation).toBe('blue');
  });

  it('matches the targeting key exactly: case and surrounding spaces matter', () => {
    const config = makeConfig({ targets: [{ variation: 'blue', values: ['ana'] }] });

    expect(evaluate(makeFlag(), config, { targetingKey: 'Ana' }).reason).toBe(REASON.DEFAULT);
    expect(evaluate(makeFlag(), config, { targetingKey: 'ana ' }).reason).toBe(REASON.DEFAULT);
    expect(evaluate(makeFlag(), config, { targetingKey: 'ana' }).reason).toBe(
      REASON.TARGETING_MATCH,
    );
  });

  it('is skipped without a targeting key, and says so in the trace', () => {
    const config = makeConfig({ targets: [{ variation: 'blue', values: [''] }] });

    const result = evaluate(makeFlag(), config, { targetingKey: '' });

    expect(result.reason).toBe(REASON.DEFAULT);
    expect(result.trace).toContain(
      'Individual targets are skipped because the context has no targetingKey.',
    );
  });

  it('ignores malformed target entries instead of failing', () => {
    const config = makeConfig({
      targets: [null, 'ana', { variation: 'blue', values: 'ana' }, { variation: 'blue' }],
    });

    expectResult(evaluate(makeFlag(), config, ana), {
      value: '#0f0',
      variation: 'green',
      reason: REASON.DEFAULT,
    });
  });
});

describe('rules', () => {
  it('serves the first matching rule when several would match', () => {
    const config = makeConfig({
      rules: [
        rule([clause('country', 'equals', ['US'])], { variation: 'red' }, 'US only'),
        rule([inIndia], { variation: 'blue' }, 'India'),
        rule([clause('age', 'gte', [18])], { variation: 'red' }, 'Adults'),
      ],
    });

    const result = evaluate(makeFlag(), config, ana);

    expect(result.variation).toBe('blue');
    expect(result.trace).toContain('Rule 1 ("US only") does not match.');
    expect(result.trace).toContain('Rule 2 ("India") matches: all 1 clause(s) matched.');
    expect(result.trace.join('\n')).not.toMatch(/Rule 3/);
  });

  it('needs every clause to match (AND), not just one', () => {
    const clauses = [inIndia, clause('age', 'gte', [18]), clause('plan', 'equals', ['pro'])];
    const serveBlue = { variation: 'blue' };

    const allMatch = makeConfig({ rules: [rule(clauses, serveBlue)] });
    const lastFails = makeConfig({
      rules: [rule([...clauses.slice(0, 2), clause('plan', 'equals', ['free'])], serveBlue)],
    });
    const firstFails = makeConfig({
      rules: [rule([clause('country', 'equals', ['US']), ...clauses.slice(1)], serveBlue)],
    });

    expect(evaluate(makeFlag(), allMatch, ana).variation).toBe('blue');
    expect(evaluate(makeFlag(), lastFails, ana).variation).toBe('green');
    expect(evaluate(makeFlag(), firstFails, ana).variation).toBe('green');
  });

  it('stops at the first clause that fails', () => {
    const config = makeConfig({
      rules: [
        rule([clause('country', 'equals', ['US']), clause('age', 'gte', [18])], {
          variation: 'blue',
        }),
      ],
    });

    const trace = evaluate(makeFlag(), config, ana).trace.join('\n');

    expect(trace).toContain('Rule 1, clause 1');
    expect(trace).not.toContain('Rule 1, clause 2');
  });

  it('tries the next rule after one fails', () => {
    const config = makeConfig({
      rules: [
        rule([clause('country', 'equals', ['US'])], { variation: 'red' }),
        rule([clause('country', 'equals', ['IN'])], { variation: 'blue' }),
      ],
    });

    expect(evaluate(makeFlag(), config, ana).variation).toBe('blue');
  });

  it('honours negate inside a rule', () => {
    const notUs = clause('country', 'equals', ['US'], true);
    const config = makeConfig({ rules: [rule([notUs], { variation: 'blue' })] });

    expect(evaluate(makeFlag(), config, { country: 'IN' }).variation).toBe('blue');
    expect(evaluate(makeFlag(), config, { country: 'US' }).variation).toBe('green');
  });

  it('does not let a negated clause match a user whose attribute is missing', () => {
    const config = makeConfig({
      rules: [rule([clause('country', 'equals', ['US'], true)], { variation: 'blue' })],
    });

    const result = evaluate(makeFlag(), config, { targetingKey: 'ana' });

    expect(result.reason).toBe(REASON.DEFAULT);
    expect(result.variation).toBe('green');
  });

  it('evaluates a rule on attributes alone, without a targeting key', () => {
    const config = makeConfig({ rules: [rule([inIndia], { variation: 'blue' })] });

    expectResult(evaluate(makeFlag(), config, { country: 'IN' }), {
      value: '#00f',
      variation: 'blue',
      reason: REASON.TARGETING_MATCH,
    });
  });

  it('lets a clause read targetingKey like any other attribute', () => {
    const config = makeConfig({
      rules: [rule([clause('targetingKey', 'startsWith', ['beta-'])], { variation: 'blue' })],
    });

    expect(evaluate(makeFlag(), config, { targetingKey: 'beta-7' }).variation).toBe('blue');
    expect(evaluate(makeFlag(), config, { targetingKey: 'prod-7' }).variation).toBe('green');
  });

  it('does not match a rule on an inherited property name', () => {
    const config = makeConfig({
      rules: [rule([clause('constructor', 'notEquals', ['x'], true)], { variation: 'blue' })],
    });

    expect(evaluate(makeFlag(), config, ana).variation).toBe('green');
  });

  it('never looks past a matching rule, but stops at a malformed one it reaches', () => {
    const broken = { id: 'broken', clauses: [] };
    const goodThenBad = makeConfig({ rules: [rule([inIndia], { variation: 'blue' }), broken] });
    const badThenGood = makeConfig({ rules: [broken, rule([inIndia], { variation: 'blue' })] });

    expect(evaluate(makeFlag(), goodThenBad, ana).variation).toBe('blue');
    expect(evaluate(makeFlag(), badThenGood, ana).errorCode).toBe(ERROR_CODE.INVALID_CONFIG);
  });
});

describe('rollouts', () => {
  const ids = Array.from({ length: 300 }, (_, i) => `user-${i}`);
  const variationsFor = (config) =>
    ids.map((id) => evaluate(makeFlag(), config, { targetingKey: id }).variation);

  it('at 0% for the first variation, nobody gets it', () => {
    const served = variationsFor(rolloutConfig(['green', 0], ['blue', 10000]));

    expect(new Set(served)).toEqual(new Set(['blue']));
  });

  it('at 100% for the first variation, everybody gets it', () => {
    const served = variationsFor(rolloutConfig(['green', 10000], ['blue', 0]));

    expect(new Set(served)).toEqual(new Set(['green']));
  });

  it('holds at 0% and 100% for a rollout inside a rule too', () => {
    const config = makeConfig({ rules: [rule([inIndia], split(['blue', 0], ['red', 10000]))] });

    const served = ids.map(
      (id) => evaluate(makeFlag(), config, { targetingKey: id, country: 'IN' }).variation,
    );

    expect(new Set(served)).toEqual(new Set(['red']));
  });

  it('serves both variations of a 50/50 split', () => {
    const served = variationsFor(rolloutConfig(['green', 5000], ['blue', 5000]));

    expect(new Set(served)).toEqual(new Set(['green', 'blue']));
  });

  describe('at a bucket boundary (first variation weighted 1000)', () => {
    const config = rolloutConfig(['green', 1000], ['blue', 9000]);
    const serve = (slot) => {
      const key = keyInBucket('salt-1', 'color', slot);
      expect(bucket('salt-1', 'color', key)).toBe(slot);
      return evaluate(makeFlag(), config, { targetingKey: key });
    };

    it.each([
      [0, 'green'],
      [999, 'green'],
      [1000, 'blue'],
      [9999, 'blue'],
    ])('bucket %i serves %s', (slot, expected) => {
      expect(serve(slot).variation).toBe(expected);
    });
  });

  it('reports the bucket and its range in the trace', () => {
    const slot = bucket('salt-1', 'color', 'ana');

    const { trace } = evaluate(makeFlag(), rolloutConfig(['green', 5000], ['blue', 5000]), ana);

    const line = trace.find((entry) => entry.startsWith('Rollout:'));
    expect(line).toContain(`bucket ${slot} of 10000`);
    expect(line).toMatch(/variation "(green|blue)" \(buckets \d+ to \d+\)/);
  });

  it('uses the config salt: a different salt moves users', () => {
    const base = rolloutConfig(['green', 5000], ['blue', 5000]);
    const resalted = { ...base, salt: 'salt-2' };

    const moved = ids.filter(
      (id) =>
        evaluate(makeFlag(), base, { targetingKey: id }).variation !==
        evaluate(makeFlag(), resalted, { targetingKey: id }).variation,
    );

    expect(moved.length).toBeGreaterThan(ids.length * 0.3);
  });

  it('uses the flag key: another flag with the same config splits users differently', () => {
    const config = rolloutConfig(['green', 5000], ['blue', 5000]);

    const different = ids.filter(
      (id) =>
        evaluate(makeFlag({ key: 'color' }), config, { targetingKey: id }).variation !==
        evaluate(makeFlag({ key: 'shade' }), config, { targetingKey: id }).variation,
    );

    expect(different.length).toBeGreaterThan(ids.length * 0.3);
  });
});

describe('a rollout without a usable targeting key', () => {
  // Each entry builds a context carrying the extra attributes a rule needs.
  const objectContexts = [
    ['an empty context', (extra) => ({ ...extra })],
    ['an empty string', (extra) => ({ ...extra, targetingKey: '' })],
    ['null', (extra) => ({ ...extra, targetingKey: null })],
    ['a number', (extra) => ({ ...extra, targetingKey: 42 })],
    ['a boolean', (extra) => ({ ...extra, targetingKey: true })],
    ['an object', (extra) => ({ ...extra, targetingKey: { id: 'ana' } })],
    ['an array', (extra) => ({ ...extra, targetingKey: ['ana'] })],
    [
      'an inherited property',
      (extra) => Object.assign(Object.create({ targetingKey: 'ana' }), extra),
    ],
  ];
  const expected = {
    value: '#f00',
    variation: 'red',
    reason: REASON.ERROR,
    errorCode: ERROR_CODE.TARGETING_KEY_MISSING,
  };
  const fiftyFifty = split(['green', 5000], ['blue', 5000]);

  it.each(objectContexts)(
    'serves the off variation as ERROR / TARGETING_KEY_MISSING for %s (fallthrough)',
    (_label, build) => {
      expectResult(
        evaluate(makeFlag(), makeConfig({ fallthrough: fiftyFifty }), build({})),
        expected,
      );
    },
  );

  it.each(objectContexts)('does the same for %s (rule)', (_label, build) => {
    const config = makeConfig({
      rules: [rule([clause('plan', 'equals', ['pro'])], fiftyFifty)],
    });

    expectResult(evaluate(makeFlag(), config, build({ plan: 'pro' })), expected);
  });

  it.each([[undefined], [null]])('does the same when the whole context is %s', (context) => {
    expectResult(evaluate(makeFlag(), makeConfig({ fallthrough: fiftyFifty }), context), expected);
  });

  it('stops there: a later rule that would match is not tried', () => {
    const config = makeConfig({
      rules: [
        rule([inIndia], fiftyFifty, 'rollout first'),
        rule([inIndia], { variation: 'blue' }, 'fixed second'),
      ],
    });

    const result = evaluate(makeFlag(), config, { country: 'IN' });

    expect(result.errorCode).toBe(ERROR_CODE.TARGETING_KEY_MISSING);
    expect(result.trace.join('\n')).not.toContain('Rule 2');
  });

  it('uses the off variation from the config, whichever it is', () => {
    const config = makeConfig({ fallthrough: fiftyFifty, offVariation: 'blue' });

    expect(evaluate(makeFlag(), config, {}).variation).toBe('blue');
  });

  it('only applies when the rollout is actually reached', () => {
    const config = makeConfig({
      rules: [rule([clause('country', 'equals', ['US'])], fiftyFifty)],
      fallthrough: { variation: 'blue' },
    });

    expectResult(evaluate(makeFlag(), config, { country: 'IN' }), {
      value: '#00f',
      variation: 'blue',
      reason: REASON.DEFAULT,
    });
  });

  it('does not affect a fixed serve', () => {
    expect(evaluate(makeFlag(), makeConfig(), {}).reason).toBe(REASON.DEFAULT);
  });

  it('reports a broken rollout as INVALID_CONFIG even when the key is missing', () => {
    expect(evaluate(makeFlag(), rolloutConfig(['green', 5000]), {}).errorCode).toBe(
      ERROR_CODE.INVALID_CONFIG,
    );
  });

  it('reports a missing off variation as INVALID_CONFIG', () => {
    const config = makeConfig({ fallthrough: fiftyFifty, offVariation: 'ghost' });

    expect(evaluate(makeFlag(), config, {}).errorCode).toBe(ERROR_CODE.INVALID_CONFIG);
  });
});

describe('contexts that are not objects', () => {
  it.each([[null], [undefined], ['ana'], [42], [true], [[]], [['ana']]])(
    'treats %j as an empty context and still answers',
    (context) => {
      const result = evaluate(makeFlag(), makeConfig(), context);

      expectResult(result, { value: '#0f0', variation: 'green', reason: REASON.DEFAULT });
      expect(result.trace).toContain('The context is not an object, so it is treated as empty.');
    },
  );
});

describe('INVALID_CONFIG: stored data is never trusted and never throws', () => {
  const rollout = (...entries) => ({ fallthrough: split(...entries) });
  const halves = rollout(['green', 5000], ['blue', 5000]);

  // [label, flag, config]
  it.each([
    ['a missing config (undefined)', makeFlag(), undefined],
    ['a null config', makeFlag(), null],
    ['a config that is a string', makeFlag(), 'enabled'],
    ['a config that is a list', makeFlag(), []],
    ['an empty config', makeFlag(), {}],
    [
      'a disabled flag whose off variation does not exist',
      makeFlag(),
      makeConfig({ enabled: false, offVariation: 'ghost' }),
    ],
    [
      'an off variation that is not set',
      makeFlag(),
      makeConfig({ enabled: false, offVariation: undefined }),
    ],
    [
      'an archived flag whose off variation does not exist',
      makeFlag({ archived: true }),
      makeConfig({ offVariation: 'ghost' }),
    ],
    [
      'a flag whose variations is not a list',
      makeFlag({ variations: 'red,green' }),
      makeConfig({ enabled: false }),
    ],
    ['a flag with no variations', makeFlag({ variations: [] }), makeConfig()],
    [
      'a flag with junk in its variations',
      makeFlag({ variations: [null, 7, 'red'] }),
      makeConfig(),
    ],
    [
      'a target for a variation that does not exist',
      makeFlag(),
      makeConfig({ targets: [{ variation: 'ghost', values: ['ana'] }] }),
    ],
    [
      'a fixed fallthrough for a variation that does not exist',
      makeFlag(),
      makeConfig({ fallthrough: { variation: 'ghost' } }),
    ],
    [
      'a rule serving a variation that does not exist',
      makeFlag(),
      makeConfig({ rules: [rule([inIndia], { variation: 'ghost' })] }),
    ],
    ['a missing fallthrough', makeFlag(), makeConfig({ fallthrough: undefined })],
    ['a null fallthrough', makeFlag(), makeConfig({ fallthrough: null })],
    ['a fallthrough that is a string', makeFlag(), makeConfig({ fallthrough: 'green' })],
    [
      'a fallthrough with neither variation nor rollout',
      makeFlag(),
      makeConfig({ fallthrough: {} }),
    ],
    [
      'a fallthrough with both a variation and a rollout',
      makeFlag(),
      makeConfig({
        fallthrough: { variation: 'green', rollout: [{ variation: 'green', weight: 10000 }] },
      }),
    ],
    ['a rule that serves nothing', makeFlag(), makeConfig({ rules: [rule([inIndia], undefined)] })],
    ['an empty rollout', makeFlag(), makeConfig(rollout())],
    [
      'rollout weights adding up to 9999',
      makeFlag(),
      makeConfig(rollout(['green', 5000], ['blue', 4999])),
    ],
    [
      'rollout weights adding up to 10001',
      makeFlag(),
      makeConfig(rollout(['green', 5000], ['blue', 5001])),
    ],
    ['a negative rollout weight', makeFlag(), makeConfig(rollout(['green', -1], ['blue', 10001]))],
    [
      'a fractional rollout weight',
      makeFlag(),
      makeConfig(rollout(['green', 5000.5], ['blue', 4999.5])),
    ],
    ['a rollout weight given as a string', makeFlag(), makeConfig(rollout(['green', '10000']))],
    [
      'a rollout naming a variation that does not exist, even at weight 0',
      makeFlag(),
      makeConfig(rollout(['green', 10000], ['ghost', 0])),
    ],
    ['a rollout with no salt', makeFlag(), makeConfig({ ...halves, salt: undefined })],
    ['a rollout with an empty salt', makeFlag(), makeConfig({ ...halves, salt: '' })],
    ['a rollout with a numeric salt', makeFlag(), makeConfig({ ...halves, salt: 12345 })],
    [
      'a rule with no clauses (it would match everyone)',
      makeFlag(),
      makeConfig({ rules: [rule([], { variation: 'blue' })] }),
    ],
    [
      'a rule whose clauses is not a list',
      makeFlag(),
      makeConfig({ rules: [{ id: 'r', clauses: 'x', serve: { variation: 'blue' } }] }),
    ],
    ['a null rule', makeFlag(), makeConfig({ rules: [null] })],
    [
      'a rule with an unknown operator',
      makeFlag(),
      makeConfig({ rules: [rule([clause('country', 'regex', ['.*'])], { variation: 'blue' })] }),
    ],
    [
      'a rule with a malformed clause after a matching one',
      makeFlag(),
      makeConfig({ rules: [rule([inIndia, clause('age', 'gt', ['18'])], { variation: 'blue' })] }),
    ],
  ])('%s', (_label, flag, config) => {
    const result = evaluate(flag, config, ana);

    expect(result).toMatchObject({
      value: null,
      variation: null,
      reason: REASON.ERROR,
      errorCode: ERROR_CODE.INVALID_CONFIG,
    });
    expect(result.trace.at(-1)).toMatch(/^Invalid configuration: .+\.$/);
  });

  it('names the broken rule and clause in the trace', () => {
    const config = makeConfig({
      rules: [
        rule([inIndia, clause('age', 'gt', ['18'])], { variation: 'blue' }, 'Adults in India'),
      ],
    });

    const { trace } = evaluate(makeFlag(), config, ana);

    expect(trace.at(-1)).toBe(
      'Invalid configuration: Rule 1 ("Adults in India"), clause 2: gt was given a value of the wrong type.',
    );
  });
});

describe('purity', () => {
  const flag = () => makeFlag();
  const config = () => rolloutConfig(['green', 3000], ['blue', 7000]);

  it('gives the same result for the same input, every time', () => {
    const first = evaluate(flag(), config(), ana);

    for (let i = 0; i < 100; i += 1) expect(evaluate(flag(), config(), ana)).toStrictEqual(first);
  });

  it('gives the same result for a copy that went through JSON (what the SDK payload does)', () => {
    const viaJson = (value) => JSON.parse(JSON.stringify(value));

    expect(evaluate(viaJson(flag()), viaJson(config()), viaJson(ana))).toStrictEqual(
      evaluate(flag(), config(), ana),
    );
  });

  it('does not depend on the order of the context properties', () => {
    const reordered = { plan: 'pro', age: 31, country: 'IN', targetingKey: 'ana' };

    expect(evaluate(flag(), config(), reordered)).toStrictEqual(evaluate(flag(), config(), ana));
  });

  it('does not change its arguments (they may be frozen)', () => {
    const frozenFlag = deepFreeze(flag());
    const frozenConfig = deepFreeze(
      makeConfig({
        targets: [{ variation: 'blue', values: ['bob'] }],
        rules: [rule([inIndia], split(['green', 3000], ['blue', 7000]), 'India')],
      }),
    );
    const frozenContext = deepFreeze({ ...ana });

    expect(() => evaluate(frozenFlag, frozenConfig, frozenContext)).not.toThrow();
    expect(() =>
      evaluate(frozenFlag, deepFreeze(makeConfig({ enabled: false })), frozenContext),
    ).not.toThrow();
  });

  it('returns a copy of a JSON value, so changing the result cannot change the flag', () => {
    const jsonFlag = makeFlag({
      variations: [{ key: 'on', value: { limits: { max: 5 }, tags: ['a'] } }],
    });
    const jsonConfig = makeConfig({ offVariation: 'on', fallthrough: { variation: 'on' } });

    const result = evaluate(jsonFlag, jsonConfig, ana);
    result.value.limits.max = 999;
    result.value.tags.push('b');

    expect(jsonFlag.variations[0].value).toEqual({ limits: { max: 5 }, tags: ['a'] });
    expect(evaluate(jsonFlag, jsonConfig, ana).value).toEqual({ limits: { max: 5 }, tags: ['a'] });
  });

  it('returns a copy of a list value too', () => {
    const listFlag = makeFlag({ variations: [{ key: 'on', value: [1, 2] }] });
    const listConfig = makeConfig({ offVariation: 'on', fallthrough: { variation: 'on' } });

    evaluate(listFlag, listConfig, ana).value.push(3);

    expect(listFlag.variations[0].value).toEqual([1, 2]);
  });

  it('gives each call its own trace', () => {
    const first = evaluate(flag(), config(), ana);
    const second = evaluate(flag(), config(), ana);

    first.trace.push('tampered');

    expect(second.trace).not.toContain('tampered');
    expect(second.trace).not.toBe(first.trace);
  });

  it('is not affected by evaluating other flags in between', () => {
    const before = evaluate(flag(), config(), ana);
    evaluate(makeFlag({ key: 'other' }), makeConfig({ salt: 'other-salt' }), {
      targetingKey: 'bob',
    });

    expect(evaluate(flag(), config(), ana)).toStrictEqual(before);
  });
});

describe('trace', () => {
  it.each([
    ['a missing flag', () => evaluate(undefined, makeConfig(), ana), ['The flag does not exist.']],
    [
      'a disabled flag',
      () => evaluate(makeFlag(), makeConfig({ enabled: false }), ana),
      [
        'Evaluating flag "color".',
        'The flag is disabled in this environment, so it serves its off variation.',
        'Result: variation "red" (DISABLED).',
      ],
    ],
    [
      'an archived flag',
      () => evaluate(makeFlag({ archived: true }), makeConfig(), ana),
      [
        'Evaluating flag "color".',
        'The flag is archived, so it serves its off variation.',
        'Result: variation "red" (DISABLED).',
      ],
    ],
    [
      'an individual target',
      () =>
        evaluate(
          makeFlag(),
          makeConfig({ targets: [{ variation: 'blue', values: ['ana'] }] }),
          ana,
        ),
      [
        'Evaluating flag "color".',
        'The flag is enabled.',
        'targetingKey "ana" is an individual target for variation "blue".',
        'Result: variation "blue" (TARGETING_MATCH).',
      ],
    ],
    [
      'a fallthrough with no rules',
      () => evaluate(makeFlag(), makeConfig(), ana),
      [
        'Evaluating flag "color".',
        'The flag is enabled.',
        'targetingKey "ana" is not in any individual target.',
        'There are no rules.',
        'No target or rule applies, so the fallthrough is used.',
        'Result: variation "green" (DEFAULT).',
      ],
    ],
    [
      'a rule that matches after one that does not',
      () =>
        evaluate(
          makeFlag(),
          makeConfig({
            rules: [
              rule([clause('country', 'equals', ['US'])], { variation: 'red' }, 'US'),
              rule([inIndia, clause('age', 'gte', [18])], { variation: 'blue' }, 'Adults in India'),
            ],
          }),
          ana,
        ),
      [
        'Evaluating flag "color".',
        'The flag is enabled.',
        'targetingKey "ana" is not in any individual target.',
        'Rule 1 ("US"), clause 1: attribute "country" is "IN"; equals ["US"]: does not match.',
        'Rule 1 ("US") does not match.',
        'Rule 2 ("Adults in India"), clause 1: attribute "country" is "IN"; equals ["IN"]: matches.',
        'Rule 2 ("Adults in India"), clause 2: attribute "age" is 31; gte [18]: matches.',
        'Rule 2 ("Adults in India") matches: all 2 clause(s) matched.',
        'Result: variation "blue" (TARGETING_MATCH).',
      ],
    ],
    [
      'rules that all fail',
      () =>
        evaluate(
          makeFlag(),
          makeConfig({ rules: [rule([clause('age', 'lt', [18])], { variation: 'red' })] }),
          ana,
        ),
      [
        'Evaluating flag "color".',
        'The flag is enabled.',
        'targetingKey "ana" is not in any individual target.',
        'Rule 1, clause 1: attribute "age" is 31; lt [18]: does not match.',
        'Rule 1 does not match.',
        'No rule matched.',
        'No target or rule applies, so the fallthrough is used.',
        'Result: variation "green" (DEFAULT).',
      ],
    ],
    [
      'a missing targeting key on a rollout',
      () => evaluate(makeFlag(), rolloutConfig(['green', 5000], ['blue', 5000]), {}),
      [
        'Evaluating flag "color".',
        'The flag is enabled.',
        'Individual targets are skipped because the context has no targetingKey.',
        'There are no rules.',
        'No target or rule applies, so the fallthrough is used.',
        'The serve is a percentage rollout but the context has no targetingKey, so it serves the off variation.',
        'Result: variation "red" (TARGETING_KEY_MISSING).',
      ],
    ],
    [
      'an invalid config',
      () => evaluate(makeFlag(), undefined, ana),
      [
        'Evaluating flag "color".',
        'Invalid configuration: the flag has no config for this environment.',
      ],
    ],
  ])('records every step for %s', (_label, run, expected) => {
    expect(run().trace).toEqual(expected);
  });

  it('truncates a very long rule description so one rule cannot flood the trace', () => {
    const config = makeConfig({ rules: [rule([inIndia], { variation: 'blue' }, 'x'.repeat(500))] });

    const line = evaluate(makeFlag(), config, ana).trace.find((entry) =>
      entry.includes('matches: all'),
    );

    expect(line.length).toBeLessThan(100);
  });

  it('ignores a description that is only spaces', () => {
    const config = makeConfig({ rules: [rule([inIndia], { variation: 'blue' }, '   ')] });

    expect(evaluate(makeFlag(), config, ana).trace).toContain(
      'Rule 1 matches: all 1 clause(s) matched.',
    );
  });
});
