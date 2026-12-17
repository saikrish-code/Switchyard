import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor } from '../../src/lib/cursor.js';
import { listAuditQuery } from '../../src/schemas/audit.js';
import { putConfigBody, toggleBody } from '../../src/schemas/configs.js';
import {
  playgroundEvaluateBody,
  sdkEvaluateBody,
  simulateBody,
} from '../../src/schemas/evaluation.js';
import { createFlagBody, listFlagsQuery, patchFlagBody } from '../../src/schemas/flags.js';

/** Runs a schema and returns { ok, paths, data } so tests can assert on the path-level details. */
function run(schema, input) {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data, paths: [] };
  return {
    ok: false,
    paths: result.error.issues.flatMap((issue) =>
      issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => [...issue.path, key].join('.'))
        : [issue.path.join('.')],
    ),
    messages: result.error.issues.map((issue) => issue.message),
  };
}

const validConfig = (overrides = {}) => ({
  expectedVersion: 1,
  enabled: true,
  offVariation: 'false',
  targets: [],
  rules: [],
  fallthrough: { variation: 'true' },
  ...overrides,
});
const clause = (overrides = {}) => ({
  attribute: 'country',
  operator: 'equals',
  values: ['IN'],
  negate: false,
  ...overrides,
});
const rule = (overrides = {}) => ({
  clauses: [clause()],
  serve: { variation: 'true' },
  ...overrides,
});

describe('putConfigBody: shape and limits', () => {
  it('accepts a full valid config and fills in defaults', () => {
    const { ok, data } = run(
      putConfigBody,
      validConfig({
        rules: [
          {
            clauses: [{ attribute: 'a', operator: 'equals', values: [1] }],
            serve: { variation: 'true' },
          },
        ],
      }),
    );

    expect(ok).toBe(true);
    expect(data.rules[0].description).toBe('');
    expect(data.rules[0].clauses[0].negate).toBe(false);
    expect(data.rules[0].id).toBeUndefined();
  });

  it.each([
    ['expectedVersion', { expectedVersion: undefined }],
    ['enabled', { enabled: undefined }],
    ['offVariation', { offVariation: undefined }],
    ['targets', { targets: undefined }],
    ['rules', { rules: undefined }],
    ['fallthrough', { fallthrough: undefined }],
  ])('requires %s: a config is a full replacement', (path, overrides) => {
    const result = run(putConfigBody, validConfig(overrides));

    expect(result.ok).toBe(false);
    expect(result.paths).toContain(path);
  });

  describe('an allow-list: server-owned fields are rejected, not ignored', () => {
    it.each([
      ['version'],
      ['salt'],
      ['projectId'],
      ['flagId'],
      ['environmentId'],
      ['updatedBy'],
      ['createdBy'],
      ['_id'],
      ['id'],
    ])('rejects %s', (field) => {
      const result = run(putConfigBody, validConfig({ [field]: 'x' }));

      expect(result.ok).toBe(false);
      expect(result.paths).toEqual([field]);
    });

    it('rejects unknown fields nested in rules, clauses and serves', () => {
      const result = run(
        putConfigBody,
        validConfig({
          rules: [
            rule({
              extra: 1,
              clauses: [clause({ regex: '.*' })],
              serve: { variation: 'true', weight: 5 },
            }),
          ],
        }),
      );

      expect(result.paths.sort()).toEqual([
        'rules.0.clauses.0.regex',
        'rules.0.extra',
        'rules.0.serve.weight',
      ]);
    });
  });

  describe('rollout weights', () => {
    const rollout = (...weights) => ({
      rollout: weights.map((weight, index) => ({ variation: `v${index}`, weight })),
    });

    it.each([
      ['add up to 10000', [5000, 5000], true],
      ['are a single 10000', [10000], true],
      ['include a zero', [0, 10000], true],
      ['add up to 9999', [5000, 4999], false],
      ['add up to 10001', [5000, 5001], false],
      ['add up to 0', [0, 0], false],
    ])('weights that %s', (_label, weights, ok) => {
      const result = run(putConfigBody, validConfig({ fallthrough: rollout(...weights) }));

      expect(result.ok).toBe(ok);
      if (!ok) expect(result.paths).toEqual(['fallthrough.rollout']);
    });

    it('says what the weights add up to', () => {
      expect(
        run(putConfigBody, validConfig({ fallthrough: rollout(5000, 4999) })).messages,
      ).toEqual(['Weights must add up to 10000 (they add up to 9999).']);
    });

    it.each([
      ['a negative weight', -1],
      ['a weight over 10000', 10001],
      ['a fractional weight', 5000.5],
      ['a string weight', '5000'],
      ['null', null],
    ])('rejects %s', (_label, weight) => {
      const result = run(
        putConfigBody,
        validConfig({
          fallthrough: {
            rollout: [
              { variation: 'a', weight },
              { variation: 'b', weight: 5000 },
            ],
          },
        }),
      );

      expect(result.ok).toBe(false);
      expect(result.paths[0]).toBe('fallthrough.rollout.0.weight');
    });

    it('rejects a variation that appears twice in a rollout', () => {
      const result = run(
        putConfigBody,
        validConfig({
          fallthrough: {
            rollout: [
              { variation: 'a', weight: 5000 },
              { variation: 'a', weight: 5000 },
            ],
          },
        }),
      );

      expect(result.paths).toEqual(['fallthrough.rollout.1.variation']);
    });

    it('rejects an empty rollout', () => {
      expect(run(putConfigBody, validConfig({ fallthrough: { rollout: [] } })).ok).toBe(false);
    });
  });

  describe('a serve is one variation or one rollout', () => {
    it.each([
      ['both', { variation: 'a', rollout: [{ variation: 'a', weight: 10000 }] }],
      ['neither', {}],
    ])('rejects %s', (_label, serve) => {
      const result = run(putConfigBody, validConfig({ fallthrough: serve }));

      expect(result.ok).toBe(false);
      expect(result.messages).toContain('Serve exactly one of "variation" or "rollout".');
    });
  });

  describe('clause values match the operator', () => {
    it.each([
      ['equals', ['IN'], true],
      ['equals', [5], true],
      ['equals', [true], true],
      ['equals', ['a', 'b'], false],
      ['equals', [{}], false],
      ['equals', [null], false],
      ['notEquals', ['IN', 'US'], false],
      ['in', ['a', 'b', 5, true], true],
      ['in', [['a']], false],
      ['notIn', ['a'], true],
      ['contains', ['abc', 'def'], true],
      ['contains', [5], false],
      ['startsWith', [true], false],
      ['endsWith', ['x'], true],
      ['gt', [5], true],
      ['gt', ['5'], false],
      ['gt', [1, 2], false],
      ['gte', [-1.5], true],
      ['lt', [true], false],
      ['lte', [Number.NaN], false],
    ])('%s with %j: valid = %s', (operator, values, valid) => {
      const result = run(
        putConfigBody,
        validConfig({ rules: [rule({ clauses: [clause({ operator, values })] })] }),
      );

      expect(result.ok).toBe(valid);
      if (!valid) expect(result.paths[0]).toMatch(/^rules\.0\.clauses\.0\.values/);
    });

    it('rejects an unknown operator, including regex', () => {
      expect(
        run(
          putConfigBody,
          validConfig({ rules: [rule({ clauses: [clause({ operator: 'regex' })] })] }),
        ).paths,
      ).toEqual(['rules.0.clauses.0.operator']);
    });

    it('rejects a clause with no values', () => {
      expect(
        run(putConfigBody, validConfig({ rules: [rule({ clauses: [clause({ values: [] })] })] }))
          .paths,
      ).toEqual(['rules.0.clauses.0.values']);
    });
  });

  describe('SPEC section 8 limits', () => {
    const many = (count, make) => Array.from({ length: count }, (_, index) => make(index));

    it.each([
      ['50 rules', 50, true],
      ['51 rules', 51, false],
    ])('%s', (_label, count, ok) => {
      expect(run(putConfigBody, validConfig({ rules: many(count, () => rule()) })).ok).toBe(ok);
    });

    it.each([
      ['20 clauses', 20, true],
      ['21 clauses', 21, false],
      ['no clauses', 0, false],
    ])('a rule with %s', (_label, count, ok) => {
      expect(
        run(putConfigBody, validConfig({ rules: [rule({ clauses: many(count, () => clause()) })] }))
          .ok,
      ).toBe(ok);
    });

    it.each([
      ['100 values', 100, true],
      ['101 values', 101, false],
    ])('a clause with %s', (_label, count, ok) => {
      const values = many(count, (index) => `v${index}`);

      expect(
        run(
          putConfigBody,
          validConfig({ rules: [rule({ clauses: [clause({ operator: 'in', values })] })] }),
        ).ok,
      ).toBe(ok);
    });

    it.each([
      ['a 256 character value', 'x'.repeat(256), true],
      ['a 257 character value', 'x'.repeat(257), false],
    ])('%s', (_label, value, ok) => {
      expect(
        run(
          putConfigBody,
          validConfig({ rules: [rule({ clauses: [clause({ values: [value] })] })] }),
        ).ok,
      ).toBe(ok);
    });

    it.each([
      ['a 100 character attribute name', 'a'.repeat(100), true],
      ['a 101 character attribute name', 'a'.repeat(101), false],
      ['an empty attribute name', '', false],
    ])('%s', (_label, attribute, ok) => {
      expect(
        run(putConfigBody, validConfig({ rules: [rule({ clauses: [clause({ attribute })] })] })).ok,
      ).toBe(ok);
    });

    it('allows 5000 targeting keys in total and rejects 5001', () => {
      const keys = (from, to) => many(to - from, (index) => `user-${from + index}`);
      const targets = (count) => [
        { variation: 'true', values: keys(0, Math.min(count, 2500)) },
        { variation: 'false', values: keys(2500, count) },
      ];

      expect(run(putConfigBody, validConfig({ targets: targets(5000) })).ok).toBe(true);
      expect(run(putConfigBody, validConfig({ targets: targets(5001) })).paths).toEqual([
        'targets',
      ]);
    });

    it('rejects a targeting key over 256 characters', () => {
      expect(
        run(
          putConfigBody,
          validConfig({ targets: [{ variation: 'true', values: ['k'.repeat(257)] }] }),
        ).ok,
      ).toBe(false);
    });

    it('trims a comment and limits it to 500 characters after trimming', () => {
      expect(
        run(putConfigBody, validConfig({ comment: `  ${'c'.repeat(500)}  ` })).data.comment,
      ).toBe('c'.repeat(500));
      expect(run(putConfigBody, validConfig({ comment: 'c'.repeat(501) })).paths).toEqual([
        'comment',
      ]);
    });
  });

  describe('targets', () => {
    it('rejects a targeting key listed in two targets, naming the second place', () => {
      const result = run(
        putConfigBody,
        validConfig({
          targets: [
            { variation: 'true', values: ['ana'] },
            { variation: 'false', values: ['bob', 'ana'] },
          ],
        }),
      );

      expect(result.paths).toEqual(['targets.1.values.1']);
    });

    it('rejects a key listed twice in one target', () => {
      expect(
        run(
          putConfigBody,
          validConfig({ targets: [{ variation: 'true', values: ['ana', 'ana'] }] }),
        ).paths,
      ).toEqual(['targets.0.values.1']);
    });

    it('rejects two target lists for one variation', () => {
      const result = run(
        putConfigBody,
        validConfig({
          targets: [
            { variation: 'true', values: ['a'] },
            { variation: 'true', values: ['b'] },
          ],
        }),
      );

      expect(result.paths).toEqual(['targets.1.variation']);
    });

    it('rejects an empty targeting key', () => {
      expect(
        run(putConfigBody, validConfig({ targets: [{ variation: 'true', values: [''] }] })).ok,
      ).toBe(false);
    });
  });

  describe('rule ids', () => {
    const uuid = (n) => `00000000-0000-4000-8000-00000000000${n}`;

    it('accepts UUIDs and rejects anything else', () => {
      expect(run(putConfigBody, validConfig({ rules: [rule({ id: uuid(1) })] })).ok).toBe(true);
      expect(run(putConfigBody, validConfig({ rules: [rule({ id: 'rule-1' })] })).paths).toEqual([
        'rules.0.id',
      ]);
    });

    it('rejects a repeated id', () => {
      expect(
        run(putConfigBody, validConfig({ rules: [rule({ id: uuid(1) }), rule({ id: uuid(1) })] }))
          .paths,
      ).toEqual(['rules.1.id']);
    });

    it('allows several rules without ids', () => {
      expect(run(putConfigBody, validConfig({ rules: [rule(), rule()] })).ok).toBe(true);
    });
  });
});

describe('toggleBody', () => {
  it('needs the desired state, not a flip', () => {
    expect(run(toggleBody, { expectedVersion: 1 }).paths).toEqual(['enabled']);
    expect(run(toggleBody, { expectedVersion: 1, enabled: true }).ok).toBe(true);
    expect(run(toggleBody, { expectedVersion: 1, enabled: 'yes' }).ok).toBe(false);
  });

  it.each([[0], [-1], [1.5], ['1'], [null], [undefined]])(
    'rejects expectedVersion %j',
    (expectedVersion) => {
      expect(run(toggleBody, { expectedVersion, enabled: true }).paths).toEqual([
        'expectedVersion',
      ]);
    },
  );
});

describe('createFlagBody', () => {
  const body = (overrides = {}) => ({
    key: 'new-checkout',
    name: 'New checkout',
    type: 'boolean',
    lifecycle: 'release',
    ...overrides,
  });
  const two = (a, b) => [
    { key: 'a', value: a },
    { key: 'b', value: b },
  ];

  it('accepts a boolean flag and fills defaults', () => {
    const { ok, data } = run(createFlagBody, body());

    expect(ok).toBe(true);
    expect(data).toMatchObject({ description: '', tags: [] });
  });

  it.each([
    ['ab', true],
    ['a1', true],
    ['new-checkout', true],
    ['a.b_c-d', true],
    ['x'.repeat(64), true],
    ['x'.repeat(65), false],
    ['a', false],
    ['', false],
    ['Upper', false],
    ['-lead', false],
    ['.lead', false],
    ['has space', false],
    ['semi;colon', false],
    ['über', false],
  ])('flag key %j: valid = %s', (key, valid) => {
    expect(run(createFlagBody, body({ key })).ok).toBe(valid);
  });

  it('rejects variations on a boolean flag: they come automatically', () => {
    expect(run(createFlagBody, body({ variations: two(true, false) })).paths).toEqual([
      'variations',
    ]);
  });

  it.each([['string'], ['number'], ['json']])('requires variations for a %s flag', (type) => {
    expect(run(createFlagBody, body({ type })).paths).toEqual(['variations']);
  });

  it.each([
    ['string', two('a', 'b'), true],
    ['string', two('a', 5), false],
    ['number', two(1, 2.5), true],
    ['number', two(1, '2'), false],
    ['json', two({ a: 1 }, [1]), true],
    ['json', two({ a: 1 }, 'text'), false],
    ['json', two({ $bad: 1 }, {}), false],
  ])('a %s flag with values %j: valid = %s', (type, variations, valid) => {
    const result = run(createFlagBody, body({ type, variations }));

    expect(result.ok).toBe(valid);
    if (!valid) expect(result.paths[0]).toMatch(/^variations\.\d\.value$/);
  });

  it.each([
    ['one variation', [{ key: 'a', value: 'x' }], false],
    ['two', two('x', 'y'), true],
    ['20', Array.from({ length: 20 }, (_, i) => ({ key: `v${i}`, value: `x${i}` })), true],
    ['21', Array.from({ length: 21 }, (_, i) => ({ key: `v${i}`, value: `x${i}` })), false],
  ])('%s variations: valid = %s', (_label, variations, valid) => {
    expect(run(createFlagBody, body({ type: 'string', variations })).ok).toBe(valid);
  });

  it('rejects duplicate variation keys', () => {
    const variations = [
      { key: 'a', value: 'x' },
      { key: 'a', value: 'y' },
    ];

    expect(run(createFlagBody, body({ type: 'string', variations })).paths).toEqual([
      'variations.1.key',
    ]);
  });

  it.each([
    ['a', true],
    ['0', true],
    ['A', false],
    ['-a', false],
    ['a'.repeat(65), false],
  ])('variation key %j: valid = %s', (key, valid) => {
    expect(
      run(
        createFlagBody,
        body({
          type: 'string',
          variations: [
            { key, value: 'x' },
            { key: 'z', value: 'y' },
          ],
        }),
      ).ok,
    ).toBe(valid);
  });

  it('lower-cases and de-duplicates tags, and limits them', () => {
    expect(run(createFlagBody, body({ tags: [' Beta ', 'beta', 'checkout'] })).data.tags).toEqual([
      'beta',
      'checkout',
    ]);
    expect(run(createFlagBody, body({ tags: ['has space'] })).ok).toBe(false);
    expect(
      run(createFlagBody, body({ tags: Array.from({ length: 21 }, (_, i) => `t${i}`) })).ok,
    ).toBe(false);
    expect(run(createFlagBody, body({ tags: ['t'.repeat(33)] })).ok).toBe(false);
  });

  it('limits name and description and rejects an unknown lifecycle or type', () => {
    expect(run(createFlagBody, body({ name: '  ' })).paths).toEqual(['name']);
    expect(run(createFlagBody, body({ name: 'n'.repeat(101) })).ok).toBe(false);
    expect(run(createFlagBody, body({ description: 'd'.repeat(501) })).ok).toBe(false);
    expect(run(createFlagBody, body({ lifecycle: 'forever' })).paths).toEqual(['lifecycle']);
    expect(run(createFlagBody, body({ type: 'date' })).paths).toEqual(['type']);
  });

  it.each([
    ['projectId'],
    ['version'],
    ['createdBy'],
    ['archivedAt'],
    ['lastConfigChangeAt'],
    ['id'],
    ['configs'],
  ])('rejects the server-owned field %s', (field) => {
    expect(run(createFlagBody, body({ [field]: 'x' })).paths).toEqual([field]);
  });
});

describe('patchFlagBody', () => {
  it('needs expectedVersion and accepts any subset of the editable fields', () => {
    expect(run(patchFlagBody, { name: 'x' }).paths).toEqual(['expectedVersion']);
    expect(run(patchFlagBody, { expectedVersion: 1 }).ok).toBe(true);
    expect(
      run(patchFlagBody, {
        expectedVersion: 1,
        name: 'x',
        description: '',
        tags: ['a'],
        lifecycle: 'ops',
        comment: 'why',
      }).ok,
    ).toBe(true);
  });

  it.each([
    ['projectId'],
    ['version'],
    ['createdBy'],
    ['archivedAt'],
    ['archived'],
    ['key'],
    ['type'],
  ])(
    'rejects %s (the route answers IMMUTABLE_FIELD for key and type before this runs)',
    (field) => {
      expect(run(patchFlagBody, { expectedVersion: 1, [field]: 'x' }).paths).toEqual([field]);
    },
  );
});

describe('listFlagsQuery', () => {
  it('applies defaults', () => {
    expect(run(listFlagsQuery, {}).data).toEqual({ status: 'active', page: 1, limit: 20 });
  });

  it('coerces numbers from the query string and trims search', () => {
    expect(
      run(listFlagsQuery, { page: '3', limit: '50', search: '  cart ', tag: ' Beta ' }).data,
    ).toMatchObject({
      page: 3,
      limit: 50,
      search: 'cart',
      tag: 'beta',
    });
  });

  it.each([
    [{ limit: '100' }, true],
    [{ limit: '101' }, false],
    [{ limit: '0' }, false],
    [{ page: '0' }, false],
    [{ page: 'x' }, false],
    [{ status: 'all' }, true],
    [{ status: 'stale' }, true],
    [{ status: 'deleted' }, false],
    [{ search: 'x'.repeat(100) }, true],
    [{ search: 'x'.repeat(101) }, false],
    [{ colour: 'red' }, false],
  ])('%j: valid = %s', (query, valid) => {
    expect(run(listFlagsQuery, query).ok).toBe(valid);
  });
});

describe('listAuditQuery and cursors', () => {
  it('applies defaults and limits', () => {
    expect(run(listAuditQuery, {}).data).toEqual({ limit: 20 });
    expect(run(listAuditQuery, { limit: '100' }).ok).toBe(true);
    expect(run(listAuditQuery, { limit: '101' }).ok).toBe(false);
  });

  it('round-trips a cursor and turns it into the event id', () => {
    const id = '65f1a2b3c4d5e6f708192a3b';

    expect(decodeCursor(encodeCursor(id))).toBe(id);
    expect(run(listAuditQuery, { cursor: encodeCursor(id) }).data.cursor).toBe(id);
  });

  it.each([
    [''],
    ['not-a-cursor'],
    [encodeCursor('xyz')],
    [encodeCursor('{"$gt":""}')],
    [encodeCursor('65f1a2b3c4d5e6f708192a3b0')],
  ])('rejects the cursor %j', (cursor) => {
    expect(decodeCursor(cursor)).toBeNull();
    expect(run(listAuditQuery, { cursor }).paths).toEqual(['cursor']);
  });
});

describe('evaluation schemas', () => {
  const sdk = (body) => run(sdkEvaluateBody, body);

  it('accepts a flat context of strings, numbers, booleans and null', () => {
    expect(sdk({ context: { targetingKey: 'u1', age: 31, beta: true, plan: null } }).ok).toBe(true);
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['an array', ['a']],
    ['a string', 'x'],
  ])('rejects a context that is %s', (_label, context) => {
    expect(sdk({ context }).paths).toEqual(['context']);
  });

  it.each([
    ['an object', { a: {} }],
    ['an array', { a: [1] }],
  ])('rejects a nested attribute that is %s, naming it', (_label, context) => {
    expect(sdk({ context }).paths).toEqual(['context.a']);
  });

  it('limits the context to 8192 bytes of JSON, counted in UTF-8 bytes', () => {
    const sized = (bytes) => ({ context: { v: 'x'.repeat(bytes - '{"v":""}'.length) } });

    expect(sdk(sized(8192)).ok).toBe(true);
    expect(sdk(sized(8193)).paths).toEqual(['context']);
    // 'é' is two bytes, so 4100 of them are 8200 bytes but only 4100 characters.
    expect(sdk({ context: { v: 'é'.repeat(4100) } }).ok).toBe(false);
  });

  it('keeps an own __proto__ attribute as plain data and does not change the prototype', () => {
    const context = JSON.parse('{"__proto__": "x", "targetingKey": "u1"}');

    const result = sdk({ context });

    expect(result.ok).toBe(true);
    expect(result.data.context).toBe(context);
    expect(Object.getPrototypeOf(result.data.context)).toBe(Object.prototype);
  });

  it('limits flagKeys to 100 and removes repeats', () => {
    const keys = (count) => Array.from({ length: count }, (_, i) => `flag-${i}`);

    expect(sdk({ context: {}, flagKeys: keys(100) }).ok).toBe(true);
    expect(sdk({ context: {}, flagKeys: keys(101) }).paths).toEqual(['flagKeys']);
    expect(sdk({ context: {}, flagKeys: ['a', 'b', 'a'] }).data.flagKeys).toEqual(['a', 'b']);
    expect(sdk({ context: {}, flagKeys: [''] }).ok).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(sdk({ context: {}, environmentKey: 'production' }).paths).toEqual(['environmentKey']);
  });

  it('requires environmentKey in the playground body', () => {
    expect(run(playgroundEvaluateBody, { context: {} }).paths).toEqual(['environmentKey']);
    expect(run(playgroundEvaluateBody, { environmentKey: 'production', context: {} }).ok).toBe(
      true,
    );
  });

  describe('simulateBody', () => {
    const rollout = [
      { variation: 'on', weight: 1000 },
      { variation: 'off', weight: 9000 },
    ];
    const simulate = (overrides) =>
      run(simulateBody, { environmentKey: 'production', rollout, sampleSize: 1000, ...overrides });

    it('accepts a valid body', () => {
      expect(simulate({}).ok).toBe(true);
    });

    it.each([
      [100, true],
      [99, false],
      [50000, true],
      [50001, false],
      [1000.5, false],
      ['1000', false],
      [undefined, false],
    ])('sampleSize %j: valid = %s', (sampleSize, valid) => {
      expect(simulate({ sampleSize }).ok).toBe(valid);
    });

    it('applies the rollout rules: weights add up to 10000, each variation once', () => {
      expect(
        simulate({
          rollout: [
            { variation: 'on', weight: 1000 },
            { variation: 'off', weight: 8000 },
          ],
        }).paths,
      ).toEqual(['rollout']);
      expect(
        simulate({
          rollout: [
            { variation: 'on', weight: 5000 },
            { variation: 'on', weight: 5000 },
          ],
        }).paths,
      ).toEqual(['rollout.1.variation']);
      expect(simulate({ rollout: [] }).ok).toBe(false);
    });
  });
});
