import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { evaluate } from '../../src/evaluator/index.js';
import { createTestApp } from '../helpers/app.js';
import { testConfig } from '../helpers/config.js';
import { signUp } from '../helpers/auth.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';
import { configUrl, createFlagAs, flagsUrl, setupProject } from '../helpers/flags.js';

const connection = useTestDb();
const app = createTestApp({ connection });

const api = (method, user, path) => request(app)[method](path).set('Cookie', user.cookie);
const sdk = (key, path = '/sdk/v1/flags', target = app) =>
  request(target).get(path).set('Authorization', `Bearer ${key}`);
const sdkEvaluate = (key, body, target = app) =>
  request(target).post('/sdk/v1/evaluate').set('Authorization', `Bearer ${key}`).send(body);

async function setup() {
  const project = await setupProject(app);
  await createFlagAs(app, project.owner, project.project.id);
  return project;
}

const richConfig = (overrides = {}) => ({
  expectedVersion: 1,
  enabled: true,
  offVariation: 'false',
  targets: [{ variation: 'true', values: ['vip'] }],
  rules: [
    {
      description: 'India',
      clauses: [{ attribute: 'country', operator: 'equals', values: ['IN'] }],
      serve: {
        rollout: [
          { variation: 'true', weight: 5000 },
          { variation: 'false', weight: 5000 },
        ],
      },
    },
    {
      description: 'paid plans',
      clauses: [{ attribute: 'plan', operator: 'in', values: ['pro', 'team'] }],
      serve: { variation: 'true' },
    },
  ],
  fallthrough: {
    rollout: [
      { variation: 'true', weight: 2000 },
      { variation: 'false', weight: 8000 },
    ],
  },
  ...overrides,
});

describe('SDK authentication', () => {
  it.each([
    ['no Authorization header', {}],
    ['a non-Bearer scheme', { Authorization: 'Basic c3lfcHJvZF94' }],
    ['an empty token', { Authorization: 'Bearer ' }],
    ['a token that is not an SDK key', { Authorization: 'Bearer not-a-key' }],
    ['a well-formed key nobody holds', { Authorization: `Bearer sy_prod_${'A'.repeat(43)}` }],
  ])('returns 401 INVALID_SDK_KEY for %s', async (_label, headers) => {
    await setup();

    const flags = await request(app).get('/sdk/v1/flags').set(headers);
    const evaluation = await request(app)
      .post('/sdk/v1/evaluate')
      .set(headers)
      .send({ context: {} });

    for (const res of [flags, evaluation]) {
      expectErrorEnvelope(res, 401, 'INVALID_SDK_KEY');
      expect(res.headers['www-authenticate']).toBe('Bearer');
    }
  });

  it('does not accept a dashboard session cookie in place of a key', async () => {
    const { owner } = await setup();

    const res = await api('get', owner, '/sdk/v1/flags');

    expectErrorEnvelope(res, 401, 'INVALID_SDK_KEY');
  });

  it('does not accept a key in the query string or the body', async () => {
    const { sdkKeys } = await setup();

    expectErrorEnvelope(
      await request(app).get(`/sdk/v1/flags?sdkKey=${sdkKeys.production}`),
      401,
      'INVALID_SDK_KEY',
    );
    expectErrorEnvelope(
      await request(app).post('/sdk/v1/evaluate').send({ sdkKey: sdkKeys.production, context: {} }),
      401,
      'INVALID_SDK_KEY',
    );
  });

  it('gives every failure the same answer, so a caller cannot tell which part was wrong', async () => {
    const { sdkKeys } = await setup();
    const tampered = `${sdkKeys.production.slice(0, -1)}${sdkKeys.production.endsWith('A') ? 'B' : 'A'}`;

    const wrong = await sdk(tampered);
    const missing = await request(app).get('/sdk/v1/flags');

    expect(wrong.status).toBe(missing.status);
    expect(wrong.body.error.code).toBe(missing.body.error.code);
    expect(wrong.body.error.message).toBe(missing.body.error.message);
  });

  it('stops accepting the old key the moment it is rotated, and accepts the new one', async () => {
    const { owner, project, sdkKeys } = await setup();
    expect((await sdk(sdkKeys.production)).status).toBe(200);

    const rotated = await api(
      'post',
      owner,
      `/api/v1/projects/${project.id}/environments/production/sdk-key/rotate`,
    );

    expectErrorEnvelope(await sdk(sdkKeys.production), 401, 'INVALID_SDK_KEY');
    expect((await sdk(rotated.body.data.sdkKey)).status).toBe(200);
  });

  it('serves each key its own environment', async () => {
    const { sdkKeys } = await setup();

    expect((await sdk(sdkKeys.development)).body.data.environment).toBe('development');
    expect((await sdk(sdkKeys.production)).body.data.environment).toBe('production');
  });
});

describe('GET /sdk/v1/flags', () => {
  it("returns the compiled payload for the key's environment, flags sorted by key", async () => {
    const { owner, project, sdkKeys } = await setup();
    await createFlagAs(app, owner, project.id, { key: 'alpha', name: 'Alpha' });

    const res = await sdk(sdkKeys.production);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-cache');
    expect(res.body.data.environment).toBe('production');
    expect(res.body.data.flags.map((flag) => flag.key)).toEqual(['alpha', 'new-checkout']);
    expect(res.body.data.flags[1]).toEqual({
      key: 'new-checkout',
      type: 'boolean',
      archived: false,
      variations: [
        { key: 'true', value: true },
        { key: 'false', value: false },
      ],
      config: {
        enabled: false,
        offVariation: 'false',
        targets: [],
        rules: [],
        fallthrough: { variation: 'true' },
        salt: expect.stringMatching(/^[0-9a-f]{32}$/),
        version: 1,
      },
    });
  });

  it('returns an empty list for a project without flags', async () => {
    const { sdkKeys } = await setupProject(app);

    const res = await sdk(sdkKeys.production);

    expect(res.body.data).toEqual({ environment: 'production', flags: [] });
  });

  it('keeps archived flags, marked archived, so local evaluation can answer DISABLED', async () => {
    const { owner, project, sdkKeys } = await setup();
    await api('post', owner, `${flagsUrl(project.id)}/new-checkout/archive`).send({
      expectedVersion: 1,
      comment: 'done',
    });

    const [flag] = (await sdk(sdkKeys.production)).body.data.flags;

    expect(flag).toMatchObject({ key: 'new-checkout', archived: true });
  });

  it('leaves out names, descriptions, tags, actors and timestamps', async () => {
    const { owner, project, sdkKeys } = await setupProject(app);
    await createFlagAs(app, owner, project.id, {
      description: 'secret plan',
      name: 'Hidden name',
      tags: ['internal-tag'],
    });
    await api('put', owner, configUrl(project.id, 'new-checkout', 'development')).send(
      richConfig(),
    );

    const text = (await sdk(sdkKeys.development)).text;

    expect(text).not.toMatch(
      /secret plan|Hidden name|internal-tag|India|paid plans|owner@example|createdAt|updatedAt/,
    );
  });

  describe('ETag', () => {
    it('sends a strong ETag, and answers 304 with no body when If-None-Match matches', async () => {
      const { sdkKeys } = await setup();
      const first = await sdk(sdkKeys.production);

      const second = await sdk(sdkKeys.production).set('If-None-Match', first.headers.etag);

      expect(first.headers.etag).toMatch(/^"[0-9a-f]{64}"$/);
      expect(second.status).toBe(304);
      expect(second.text).toBe('');
      expect(second.headers.etag).toBe(first.headers.etag);
      expect(second.headers['cache-control']).toBe('private, no-cache');
    });

    it('is stable: the same state gives the same ETag on every request', async () => {
      const { sdkKeys } = await setup();

      const [a, b] = [await sdk(sdkKeys.production), await sdk(sdkKeys.production)];

      expect(a.headers.etag).toBe(b.headers.etag);
    });

    it.each([
      ['a weakened copy', (etag) => `W/${etag}`],
      ['a list holding it', (etag) => `"other", ${etag}`],
      ['a wildcard', () => '*'],
    ])('answers 304 for %s', async (_label, header) => {
      const { sdkKeys } = await setup();
      const { headers } = await sdk(sdkKeys.production);

      expect(
        (await sdk(sdkKeys.production).set('If-None-Match', header(headers.etag))).status,
      ).toBe(304);
    });

    it('answers 200 with the full payload for a stale or unrelated ETag', async () => {
      const { sdkKeys } = await setup();

      const res = await sdk(sdkKeys.production).set('If-None-Match', '"0000"');

      expect(res.status).toBe(200);
      expect(res.body.data.flags).toHaveLength(1);
    });

    it('changes after a config write, so a client that polls gets the new payload', async () => {
      const { owner, project, sdkKeys } = await setup();
      const before = await sdk(sdkKeys.development);

      await api(
        'post',
        owner,
        `${configUrl(project.id, 'new-checkout', 'development')}/toggle`,
      ).send({
        expectedVersion: 1,
        enabled: true,
      });
      const after = await sdk(sdkKeys.development).set('If-None-Match', before.headers.etag);

      expect(after.status).toBe(200);
      expect(after.headers.etag).not.toBe(before.headers.etag);
      expect(after.body.data.flags[0].config).toMatchObject({ enabled: true, version: 2 });
      expect((await sdk(sdkKeys.development).set('If-None-Match', after.headers.etag)).status).toBe(
        304,
      );
    });

    it("does not change for another environment's write", async () => {
      const { owner, project, sdkKeys } = await setup();
      const production = await sdk(sdkKeys.production);

      await api(
        'post',
        owner,
        `${configUrl(project.id, 'new-checkout', 'development')}/toggle`,
      ).send({
        expectedVersion: 1,
        enabled: true,
      });

      expect(
        (await sdk(sdkKeys.production).set('If-None-Match', production.headers.etag)).status,
      ).toBe(304);
    });

    it('differs between environments', async () => {
      const { sdkKeys } = await setup();

      expect((await sdk(sdkKeys.development)).headers.etag).not.toBe(
        (await sdk(sdkKeys.production)).headers.etag,
      );
    });

    it('changes after a variation edit, an archive and a new flag, and returns to the earlier value on restore', async () => {
      const { owner, project, sdkKeys } = await setupProject(app);
      await createFlagAs(app, owner, project.id, {
        key: 'copy',
        type: 'string',
        variations: [
          { key: 'a', value: 'A' },
          { key: 'b', value: 'B' },
        ],
      });
      const etags = [(await sdk(sdkKeys.production)).headers.etag];
      const next = async () => etags.push((await sdk(sdkKeys.production)).headers.etag);
      const flagUrl = `${flagsUrl(project.id)}/copy`;

      await api('patch', owner, flagUrl).send({
        expectedVersion: 1,
        comment: 'new value',
        variations: [
          { key: 'a', value: 'A2' },
          { key: 'b', value: 'B' },
        ],
      });
      await next();
      await api('post', owner, `${flagUrl}/archive`).send({ expectedVersion: 2, comment: 'old' });
      await next();
      await api('post', owner, `${flagUrl}/restore`).send({ expectedVersion: 3, comment: 'back' });
      await next();
      await createFlagAs(app, owner, project.id, { key: 'another', name: 'Another' });
      await next();

      const [initial, edited, archived, restored, withNewFlag] = etags;
      expect(new Set([initial, edited, archived, withNewFlag]).size).toBe(4);
      // Restoring brings back exactly the payload the edit produced: same content, same ETag.
      expect(restored).toBe(edited);
    });

    it('does not change for edits that cannot change any result: a description or tags', async () => {
      const { owner, project, sdkKeys } = await setup();
      const before = await sdk(sdkKeys.production);

      await api('patch', owner, `${flagsUrl(project.id)}/new-checkout`).send({
        expectedVersion: 1,
        description: 'now with words',
        tags: ['checkout'],
        name: 'Renamed',
      });

      expect((await sdk(sdkKeys.production).set('If-None-Match', before.headers.etag)).status).toBe(
        304,
      );
    });
  });
});

describe('POST /sdk/v1/evaluate', () => {
  it('gives the same result as calling the evaluator directly on the compiled payload', async () => {
    const { owner, project, sdkKeys } = await setup();
    await api('put', owner, configUrl(project.id, 'new-checkout', 'development')).send(
      richConfig(),
    );
    const [flag] = (await sdk(sdkKeys.development)).body.data.flags;
    const contexts = [
      { targetingKey: 'vip' },
      { targetingKey: 'vip', country: 'IN', plan: 'pro' },
      { targetingKey: 'ana', country: 'IN' },
      { targetingKey: 'ben', plan: 'team' },
      { targetingKey: 'cy', plan: 'free' },
      { country: 'IN' },
      { plan: 'pro' },
      {},
      { targetingKey: '' },
      ...Array.from({ length: 40 }, (_, i) => ({
        targetingKey: `user-${i}`,
        country: i % 2 ? 'IN' : 'US',
      })),
    ];

    for (const context of contexts) {
      const res = await sdkEvaluate(sdkKeys.development, { context });
      const { trace, ...expected } = evaluate(flag, flag.config, context);

      expect(trace.length).toBeGreaterThan(0);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([{ flagKey: 'new-checkout', ...expected }]);
    }
  });

  it('serves the reasons the SPEC describes for the saved config', async () => {
    const { owner, project, sdkKeys } = await setup();
    await api('put', owner, configUrl(project.id, 'new-checkout', 'development')).send(
      richConfig(),
    );
    const one = async (context) =>
      (await sdkEvaluate(sdkKeys.development, { context })).body.data[0];

    expect(await one({ targetingKey: 'vip' })).toMatchObject({
      variation: 'true',
      value: true,
      reason: 'TARGETING_MATCH',
    });
    expect(await one({ plan: 'pro' })).toMatchObject({
      variation: 'true',
      reason: 'TARGETING_MATCH',
    });
    expect(await one({ targetingKey: 'a', country: 'IN' })).toMatchObject({ reason: 'SPLIT' });
    expect(await one({ country: 'IN' })).toMatchObject({
      variation: 'false',
      reason: 'ERROR',
      errorCode: 'TARGETING_KEY_MISSING',
    });
  });

  it('serves the off variation as DISABLED while the flag is off, and in an archived flag', async () => {
    const { owner, project, sdkKeys } = await setup();

    const off = (await sdkEvaluate(sdkKeys.production, { context: { targetingKey: 'u' } })).body
      .data[0];
    await api('post', owner, `${flagsUrl(project.id)}/new-checkout/archive`).send({
      expectedVersion: 1,
      comment: 'x',
    });
    const archived = (await sdkEvaluate(sdkKeys.production, { context: { targetingKey: 'u' } }))
      .body.data[0];

    expect(off).toMatchObject({ variation: 'false', value: false, reason: 'DISABLED' });
    expect(archived).toMatchObject({ variation: 'false', value: false, reason: 'DISABLED' });
  });

  it('is not an HTTP error for an unknown flag: ERROR / FLAG_NOT_FOUND in a 200', async () => {
    const { sdkKeys } = await setup();

    const res = await sdkEvaluate(sdkKeys.production, { context: {}, flagKeys: ['nope'] });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      {
        flagKey: 'nope',
        value: null,
        variation: null,
        reason: 'ERROR',
        errorCode: 'FLAG_NOT_FOUND',
      },
    ]);
  });

  it('answers a mixed batch in the order asked, so one bad key does not fail the others', async () => {
    const { sdkKeys } = await setup();

    const res = await sdkEvaluate(sdkKeys.production, {
      context: { targetingKey: 'u' },
      flagKeys: ['nope', 'new-checkout', 'also-missing'],
    });

    expect(res.body.data.map((result) => [result.flagKey, result.reason])).toEqual([
      ['nope', 'ERROR'],
      ['new-checkout', 'DISABLED'],
      ['also-missing', 'ERROR'],
    ]);
  });

  it('evaluates every flag, sorted by key, when flagKeys is omitted', async () => {
    const { owner, project, sdkKeys } = await setup();
    await createFlagAs(app, owner, project.id, { key: 'alpha', name: 'Alpha' });

    const res = await sdkEvaluate(sdkKeys.production, { context: {} });

    expect(res.body.data.map((result) => result.flagKey)).toEqual(['alpha', 'new-checkout']);
  });

  it('answers repeated keys once, and keys that collide with object prototypes as unknown flags', async () => {
    const { sdkKeys } = await setup();

    const res = await sdkEvaluate(sdkKeys.production, {
      context: {},
      flagKeys: ['new-checkout', 'new-checkout', 'constructor', '__proto__', 'toString'],
    });

    expect(res.body.data.map((result) => [result.flagKey, result.errorCode ?? null])).toEqual([
      ['new-checkout', null],
      ['constructor', 'FLAG_NOT_FOUND'],
      ['__proto__', 'FLAG_NOT_FOUND'],
      ['toString', 'FLAG_NOT_FOUND'],
    ]);
  });

  it('answers a flag whose key is "constructor" like any other', async () => {
    const { owner, project, sdkKeys } = await setupProject(app);
    await createFlagAs(app, owner, project.id, { key: 'constructor', name: 'Odd key' });

    const res = await sdkEvaluate(sdkKeys.production, { context: {}, flagKeys: ['constructor'] });

    expect(res.body.data[0]).toMatchObject({ flagKey: 'constructor', reason: 'DISABLED' });
  });

  it('never includes the trace', async () => {
    const { sdkKeys } = await setup();

    const res = await sdkEvaluate(sdkKeys.production, { context: {} });

    expect(res.body.data[0]).not.toHaveProperty('trace');
    expect(res.text).not.toMatch(/trace/);
  });

  it('sends no-store, since results are per context', async () => {
    const { sdkKeys } = await setup();

    expect((await sdkEvaluate(sdkKeys.production, { context: {} })).headers['cache-control']).toBe(
      'no-store',
    );
  });

  describe('input validation: 400 VALIDATION_FAILED', () => {
    it('rejects a context over 8192 bytes, and accepts one at the limit', async () => {
      const { sdkKeys } = await setup();
      const sized = (bytes) => ({ context: { blob: 'x'.repeat(bytes - '{"blob":""}'.length) } });

      const over = await sdkEvaluate(sdkKeys.production, sized(8193));
      const atLimit = await sdkEvaluate(sdkKeys.production, sized(8192));

      expectErrorEnvelope(over, 400, 'VALIDATION_FAILED');
      expect(over.body.error.details).toEqual([
        { path: 'context', message: expect.stringMatching(/8192 bytes/) },
      ]);
      expect(atLimit.status).toBe(200);
    });

    it.each([
      ['a missing context', {}, 'context'],
      ['a context that is a list', { context: [1] }, 'context'],
      ['a nested attribute', { context: { user: { id: 1 } } }, 'context.user'],
      [
        'more than 100 flag keys',
        { context: {}, flagKeys: Array.from({ length: 101 }, (_, i) => `f${i}`) },
        'flagKeys',
      ],
      ['an unknown field', { context: {}, environmentKey: 'production' }, 'environmentKey'],
    ])('rejects %s', async (_label, body, path) => {
      const { sdkKeys } = await setup();

      const res = await sdkEvaluate(sdkKeys.production, body);

      expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
      expect(res.body.error.details[0].path).toBe(path);
    });

    it('rejects malformed JSON with INVALID_JSON', async () => {
      const { sdkKeys } = await setup();

      const res = await request(app)
        .post('/sdk/v1/evaluate')
        .set('Authorization', `Bearer ${sdkKeys.production}`)
        .set('Content-Type', 'application/json')
        .send('{"context": ');

      expectErrorEnvelope(res, 400, 'INVALID_JSON');
    });

    it('rejects a body over the 32 KB SDK limit with 413, but answers a bad key first', async () => {
      const { sdkKeys } = await setup();
      const body = { context: { blob: 'x'.repeat(40 * 1024) } };

      expectErrorEnvelope(await sdkEvaluate(sdkKeys.production, body), 413, 'PAYLOAD_TOO_LARGE');
      expectErrorEnvelope(await sdkEvaluate('sy_prod_wrong', body), 401, 'INVALID_SDK_KEY');
    });
  });
});

describe('SDK rate limits', () => {
  const limited = () =>
    createTestApp({ connection, config: testConfig({ RATE_LIMIT_ENABLED: 'true' }) });

  it('is off in the default test config', async () => {
    for (let i = 0; i < 35; i += 1) {
      expect((await sdk('sy_prod_wrong')).status).toBe(401);
    }
  });

  it('blocks the 31st request with an invalid key from one IP, with Retry-After', async () => {
    const target = limited();

    for (let i = 0; i < 30; i += 1) {
      expect((await sdk('sy_prod_wrong', '/sdk/v1/flags', target)).status).toBe(401);
    }
    const blocked = await sdk('sy_prod_wrong', '/sdk/v1/flags', target);

    expectErrorEnvelope(blocked, 429, 'RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('does not count valid requests against the invalid-key limit', async () => {
    const target = limited();
    const { sdkKeys } = await setupProject(target);
    for (let i = 0; i < 31; i += 1) await sdk('sy_prod_wrong', '/sdk/v1/flags', target);

    // The same IP has used up its invalid-key allowance, but a valid key is still served.
    expect((await sdk(sdkKeys.production, '/sdk/v1/flags', target)).status).toBe(200);
  });

  it('allows 600 requests a minute per environment, then 429s that environment only', async () => {
    const target = limited();
    const { sdkKeys } = await setupProject(target);

    for (let i = 0; i < 600; i += 1) {
      const res = await sdk(sdkKeys.production, '/sdk/v1/flags', target);
      if (res.status !== 200) throw new Error(`request ${i + 1} got ${res.status}`);
    }
    const blocked = await sdk(sdkKeys.production, '/sdk/v1/flags', target);
    const otherEnvironment = await sdk(sdkKeys.development, '/sdk/v1/flags', target);

    expectErrorEnvelope(blocked, 429, 'RATE_LIMITED');
    expect(otherEnvironment.status).toBe(200);
  }, 60000);

  it('counts evaluate and flags requests together, per key', async () => {
    const target = limited();
    const { sdkKeys } = await setupProject(target);

    for (let i = 0; i < 300; i += 1) {
      await sdk(sdkKeys.production, '/sdk/v1/flags', target);
      await sdkEvaluate(sdkKeys.production, { context: {} }, target);
    }

    expectErrorEnvelope(
      await sdkEvaluate(sdkKeys.production, { context: {} }, target),
      429,
      'RATE_LIMITED',
    );
  }, 60000);
});

describe('another owner', () => {
  it("cannot read a project's flags with their own key", async () => {
    const { sdkKeys } = await setup();
    const stranger = await signUp(app, 'stranger@example.com');
    const created = await api('post', stranger, '/api/v1/projects').send({ name: 'Other' });
    const otherKey = created.body.data.environments.find((e) => e.key === 'production').sdkKey;

    const res = await sdk(otherKey);

    expect(res.body.data.flags).toEqual([]);
    expect(sdkKeys.production).not.toBe(otherKey);
  });
});
