import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { syntheticTargetingKey } from '../../src/domain/simulation.js';
import { bucket } from '../../src/evaluator/index.js';
import { AuditEvent } from '../../src/models/AuditEvent.js';
import { FlagConfig } from '../../src/models/FlagConfig.js';
import { createTestApp } from '../helpers/app.js';
import { addMember, createProjectAs, signUp } from '../helpers/auth.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';
import { configUrl, createFlagAs, flagsUrl, setupProject } from '../helpers/flags.js';

const connection = useTestDb();
const app = createTestApp({ connection });

const api = (method, user, path) => request(app)[method](path).set('Cookie', user.cookie);
const playgroundUrl = (projectId) => `/api/v1/projects/${projectId}/playground/evaluate`;
const simulateUrl = (projectId, flagKey = 'new-checkout') =>
  `${flagsUrl(projectId)}/${flagKey}/simulate`;

async function setup() {
  const project = await setupProject(app);
  await createFlagAs(app, project.owner, project.project.id);
  return project;
}

const enableWithRules = (owner, projectId, environment = 'development') =>
  api('put', owner, configUrl(projectId, 'new-checkout', environment)).send({
    expectedVersion: 1,
    comment: 'try',
    enabled: true,
    offVariation: 'false',
    targets: [{ variation: 'true', values: ['vip'] }],
    rules: [
      {
        description: 'India',
        clauses: [{ attribute: 'country', operator: 'equals', values: ['IN'] }],
        serve: { variation: 'true' },
      },
    ],
    fallthrough: {
      rollout: [
        { variation: 'true', weight: 5000 },
        { variation: 'false', weight: 5000 },
      ],
    },
  });

const roles = async (projectId) => {
  const viewer = await signUp(app, 'viewer@example.com');
  const stranger = await signUp(app, 'stranger@example.com');
  await addMember(projectId, viewer, 'viewer');
  return { viewer, stranger };
};

describe('POST /projects/:projectId/playground/evaluate', () => {
  const evaluate = (user, projectId, body) =>
    api('post', user, playgroundUrl(projectId)).send(body);

  it('returns value, variation, reason and a trace for each flag', async () => {
    const { owner, project } = await setup();
    await enableWithRules(owner, project.id);

    const res = await evaluate(owner, project.id, {
      environmentKey: 'development',
      context: { targetingKey: 'vip' },
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      {
        flagKey: 'new-checkout',
        value: true,
        variation: 'true',
        reason: 'TARGETING_MATCH',
        trace: expect.arrayContaining([expect.any(String)]),
      },
    ]);
    expect(res.body.data[0].trace.join(' ')).toMatch(/individual target/i);
  });

  it('runs the saved config of the chosen environment', async () => {
    const { owner, project } = await setup();
    await enableWithRules(owner, project.id, 'development');
    const context = { targetingKey: 'vip' };

    const development = await evaluate(owner, project.id, {
      environmentKey: 'development',
      context,
    });
    const production = await evaluate(owner, project.id, { environmentKey: 'production', context });

    expect(development.body.data[0].reason).toBe('TARGETING_MATCH');
    expect(production.body.data[0].reason).toBe('DISABLED');
  });

  it('names a rule by its description in the trace, which the SDK payload does not carry', async () => {
    const { owner, project } = await setup();
    await enableWithRules(owner, project.id);

    const res = await evaluate(owner, project.id, {
      environmentKey: 'development',
      context: { targetingKey: 'ana', country: 'IN' },
    });

    expect(res.body.data[0].reason).toBe('TARGETING_MATCH');
    expect(res.body.data[0].trace.join('\n')).toContain('India');
  });

  it('agrees with the SDK on every result, apart from the trace', async () => {
    const { owner, project, sdkKeys } = await setup();
    await enableWithRules(owner, project.id);

    for (const context of [
      { targetingKey: 'vip' },
      { targetingKey: 'u1' },
      { country: 'IN' },
      {},
    ]) {
      const playground = await evaluate(owner, project.id, {
        environmentKey: 'development',
        context,
      });
      const sdk = await request(app)
        .post('/sdk/v1/evaluate')
        .set('Authorization', `Bearer ${sdkKeys.development}`)
        .send({ context });

      const withoutTrace = playground.body.data.map((result) => ({ ...result, trace: undefined }));
      expect(withoutTrace).toEqual(sdk.body.data);
      expect(playground.body.data[0].trace).toBeInstanceOf(Array);
    }
  });

  it('answers an unknown flag key as ERROR / FLAG_NOT_FOUND with a trace, not an HTTP error', async () => {
    const { owner, project } = await setup();

    const res = await evaluate(owner, project.id, {
      environmentKey: 'production',
      context: {},
      flagKeys: ['nope'],
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      {
        flagKey: 'nope',
        value: null,
        variation: null,
        reason: 'ERROR',
        errorCode: 'FLAG_NOT_FOUND',
        trace: [expect.any(String)],
      },
    ]);
  });

  it('can evaluate an archived flag, which serves its off variation', async () => {
    const { owner, project } = await setup();
    await api('post', owner, `${flagsUrl(project.id)}/new-checkout/archive`).send({
      expectedVersion: 1,
      comment: 'x',
    });

    const res = await evaluate(owner, project.id, { environmentKey: 'production', context: {} });

    expect(res.body.data[0]).toMatchObject({ reason: 'DISABLED', variation: 'false' });
  });

  it('is open to a viewer', async () => {
    const { project } = await setup();
    const { viewer } = await roles(project.id);

    const res = await evaluate(viewer, project.id, { environmentKey: 'production', context: {} });

    expect(res.status).toBe(200);
  });

  it('changes nothing', async () => {
    const { owner, project } = await setup();
    const before = await FlagConfig.find().lean();

    await evaluate(owner, project.id, {
      environmentKey: 'production',
      context: { targetingKey: 'u' },
    });

    expect(await FlagConfig.find().lean()).toEqual(before);
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('returns 404 for an unknown environment, and 404 to a non-member', async () => {
    const { owner, project } = await setup();
    const { stranger } = await roles(project.id);

    expectErrorEnvelope(
      await evaluate(owner, project.id, { environmentKey: 'staging', context: {} }),
      404,
      'NOT_FOUND',
    );
    expectErrorEnvelope(
      await evaluate(stranger, project.id, { environmentKey: 'production', context: {} }),
      404,
      'NOT_FOUND',
    );
  });

  it('only evaluates the flags of the project in the URL', async () => {
    const { owner } = await setup();
    const other = await createProjectAs(app, owner, 'Other');

    const res = await evaluate(owner, other.project.id, {
      environmentKey: 'production',
      context: {},
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it('requires sign-in', async () => {
    const { project } = await setup();

    const res = await request(app)
      .post(playgroundUrl(project.id))
      .send({ environmentKey: 'production', context: {} });

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });

  it.each([
    ['a missing environmentKey', { context: {} }, 'environmentKey'],
    ['a missing context', { environmentKey: 'production' }, 'context'],
    [
      'a context over 8192 bytes',
      { environmentKey: 'production', context: { blob: 'x'.repeat(9000) } },
      'context',
    ],
    ['a nested attribute', { environmentKey: 'production', context: { a: { b: 1 } } }, 'context.a'],
    ['an unknown field', { environmentKey: 'production', context: {}, extra: 1 }, 'extra'],
  ])('returns 400 for %s', async (_label, body, path) => {
    const { owner, project } = await setup();

    const res = await evaluate(owner, project.id, body);

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details[0].path).toBe(path);
  });
});

describe('POST /projects/:projectId/flags/:flagKey/simulate', () => {
  const rollout = (on, off = 10000 - on) => [
    { variation: 'true', weight: on },
    { variation: 'false', weight: off },
  ];
  const simulate = (user, projectId, body, flagKey) =>
    api('post', user, simulateUrl(projectId, flagKey)).send({
      environmentKey: 'production',
      sampleSize: 10000,
      rollout: rollout(1000),
      ...body,
    });

  it('returns target and actual percent per variation, and a chi-square result', async () => {
    const { owner, project } = await setup();

    const res = await simulate(owner, project.id, {});

    expect(res.status).toBe(200);
    const { sampleSize, results, chiSquare } = res.body.data;
    expect(sampleSize).toBe(10000);
    expect(results.map((entry) => [entry.variation, entry.targetPercent])).toEqual([
      ['true', 10],
      ['false', 90],
    ]);
    expect(results.reduce((sum, entry) => sum + entry.count, 0)).toBe(10000);
    expect(chiSquare).toEqual({
      statistic: expect.any(Number),
      degreesOfFreedom: 1,
      criticalValue: 3.841,
      withinExpected: expect.any(Boolean),
      reliable: true,
    });
  });

  it.each([
    [1000, 10000],
    [2500, 10000],
    [5000, 10000],
    [9000, 10000],
    [1000, 50000],
    [100, 50000],
  ])(
    'lands within 1.5 percentage points of a %i basis point rollout at %i samples',
    async (weight, sampleSize) => {
      const { owner, project } = await setup();

      const { results } = (
        await simulate(owner, project.id, { rollout: rollout(weight), sampleSize })
      ).body.data;

      expect(Math.abs(results[0].actualPercent - weight / 100)).toBeLessThan(1.5);
      expect(results[0].actualPercent + results[1].actualPercent).toBeCloseTo(100, 1);
    },
  );

  it('passes the chi-square test at 50,000 samples', async () => {
    const { owner, project } = await setup();
    // Salts are random, and a fair hash still fails this 5% test about 1 run in 20 (SPEC D11).
    // A fixed salt keeps the test deterministic.
    await FlagConfig.updateMany({}, { $set: { salt: 'fixed-test-salt' } });

    const { chiSquare } = (await simulate(owner, project.id, { sampleSize: 50000 })).body.data;

    expect(chiSquare.withinExpected).toBe(true);
  });

  it('is deterministic: the same request gives the same answer', async () => {
    const { owner, project } = await setup();

    const [first, second] = [
      await simulate(owner, project.id, {}),
      await simulate(owner, project.id, {}),
    ];

    expect(second.body).toEqual(first.body);
  });

  it("uses the saved config's salt, so the counts match what production would do", async () => {
    const { owner, project } = await setup();
    const { salt } = (await api('get', owner, configUrl(project.id, 'new-checkout', 'production')))
      .body.data;
    let expected = 0;
    for (let i = 0; i < 5000; i += 1) {
      if (bucket(salt, 'new-checkout', syntheticTargetingKey(i)) < 1000) expected += 1;
    }

    const res = await simulate(owner, project.id, { sampleSize: 5000 });

    expect(res.body.data.results[0].count).toBe(expected);
  });

  it('gives each environment its own buckets, because their salts differ', async () => {
    const { owner, project } = await setup();

    const dev = await simulate(owner, project.id, { environmentKey: 'development' });
    const prod = await simulate(owner, project.id, { environmentKey: 'production' });

    expect(dev.body.data.results[0].count).not.toBe(prod.body.data.results[0].count);
  });

  it('simulates weights that are not saved, and changes nothing', async () => {
    const { owner, project } = await setup();
    const before = await FlagConfig.find().lean();

    const res = await simulate(owner, project.id, { rollout: rollout(7500) });

    expect(res.body.data.results[0].targetPercent).toBe(75);
    expect(await FlagConfig.find().lean()).toEqual(before);
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('returns a null chiSquare when only one variation can be served', async () => {
    const { owner, project } = await setup();

    const { results, chiSquare } = (
      await simulate(owner, project.id, { rollout: rollout(10000, 0) })
    ).body.data;

    expect(results.map((entry) => entry.count)).toEqual([10000, 0]);
    expect(chiSquare).toBeNull();
  });

  it('marks the test unreliable when an expected count is under 5', async () => {
    const { owner, project } = await setup();

    const { chiSquare } = (
      await simulate(owner, project.id, { rollout: rollout(100), sampleSize: 100 })
    ).body.data;

    expect(chiSquare.reliable).toBe(false);
  });

  it('works for an archived flag and a string flag with three variations', async () => {
    const { owner, project } = await setup();
    await createFlagAs(app, owner, project.id, {
      key: 'copy',
      type: 'string',
      variations: [
        { key: 'a', value: 'A' },
        { key: 'b', value: 'B' },
        { key: 'c', value: 'C' },
      ],
    });
    await api('post', owner, `${flagsUrl(project.id)}/copy/archive`).send({
      expectedVersion: 1,
      comment: 'x',
    });

    const res = await simulate(
      owner,
      project.id,
      {
        rollout: [
          { variation: 'a', weight: 2000 },
          { variation: 'b', weight: 3000 },
          { variation: 'c', weight: 5000 },
        ],
      },
      'copy',
    );

    expect(res.status).toBe(200);
    expect(res.body.data.chiSquare.degreesOfFreedom).toBe(2);
  });

  it('is open to a viewer', async () => {
    const { project } = await setup();
    const { viewer } = await roles(project.id);

    expect((await simulate(viewer, project.id, {})).status).toBe(200);
  });

  describe('errors', () => {
    it.each([
      ['weights that do not add up to 10000', { rollout: rollout(1000, 8000) }, 'rollout'],
      [
        'a repeated variation',
        {
          rollout: [
            { variation: 'true', weight: 5000 },
            { variation: 'true', weight: 5000 },
          ],
        },
        'rollout.1.variation',
      ],
      ['an empty rollout', { rollout: [] }, 'rollout'],
      ['a sample size under 100', { sampleSize: 99 }, 'sampleSize'],
      ['a sample size over 50000', { sampleSize: 50001 }, 'sampleSize'],
      ['a missing sample size', { sampleSize: undefined }, 'sampleSize'],
      ['an unknown field', { seed: 1 }, 'seed'],
    ])('returns 400 for %s', async (_label, body, path) => {
      const { owner, project } = await setup();

      const res = await simulate(owner, project.id, body);

      expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
      expect(res.body.error.details[0].path).toBe(path);
    });

    it('returns 422 INVALID_CONFIG for a variation the flag does not have', async () => {
      const { owner, project } = await setup();

      const res = await simulate(owner, project.id, {
        rollout: [
          { variation: 'true', weight: 5000 },
          { variation: 'maybe', weight: 5000 },
        ],
      });

      expectErrorEnvelope(res, 422, 'INVALID_CONFIG');
      expect(res.body.error.details).toEqual([
        { path: 'rollout.1.variation', message: expect.stringContaining('maybe') },
      ]);
    });

    it('returns 404 for an unknown flag or environment, and for a non-member', async () => {
      const { owner, project } = await setup();
      const { stranger } = await roles(project.id);

      expectErrorEnvelope(await simulate(owner, project.id, {}, 'nope'), 404, 'NOT_FOUND');
      expectErrorEnvelope(
        await simulate(owner, project.id, { environmentKey: 'staging' }),
        404,
        'NOT_FOUND',
      );
      expectErrorEnvelope(await simulate(stranger, project.id, {}), 404, 'NOT_FOUND');
    });

    it('requires sign-in', async () => {
      const { project } = await setup();

      expectErrorEnvelope(
        await request(app).post(simulateUrl(project.id)).send({}),
        401,
        'UNAUTHENTICATED',
      );
    });
  });
});
