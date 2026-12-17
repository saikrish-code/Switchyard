import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditEvent } from '../../src/models/AuditEvent.js';
import { Flag } from '../../src/models/Flag.js';
import { FlagConfig } from '../../src/models/FlagConfig.js';
import { createTestApp } from '../helpers/app.js';
import { addMember, signUp } from '../helpers/auth.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';
import { configUrl, createFlagAs, flagsUrl, setupProject } from '../helpers/flags.js';

const connection = useTestDb();
const app = createTestApp({ connection });

afterEach(() => vi.restoreAllMocks());

const api = (method, user, path) => request(app)[method](path).set('Cookie', user.cookie);

async function setup() {
  const { owner, project } = await setupProject(app);
  await createFlagAs(app, owner, project.id);
  return {
    owner,
    project,
    dev: configUrl(project.id, 'new-checkout', 'development'),
    prod: configUrl(project.id, 'new-checkout', 'production'),
  };
}

const body = (overrides = {}) => ({
  expectedVersion: 1,
  enabled: true,
  offVariation: 'false',
  targets: [],
  rules: [],
  fallthrough: { variation: 'true' },
  ...overrides,
});
const put = (user, url, payload) => api('put', user, url).send(payload);
async function storedConfig(projectId, envKey) {
  const configs = await FlagConfig.find({ projectId }).populate('environmentId').lean();
  return configs.find((config) => config.environmentId.key === envKey);
}

describe('GET config', () => {
  it('returns the config with its salt and version', async () => {
    const { owner, dev } = await setup();

    const res = await api('get', owner, dev);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      flagKey: 'new-checkout',
      environmentKey: 'development',
      enabled: false,
      offVariation: 'false',
      fallthrough: { variation: 'true' },
      targets: [],
      rules: [],
      version: 1,
    });
    expect(res.body.data.salt).toMatch(/^[0-9a-f]{32}$/);
  });

  it('is open to viewers, hidden from non-members, 404 for unknown flag or environment', async () => {
    const { owner, project, dev } = await setup();
    const viewer = await signUp(app, 'viewer@example.com');
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(project.id, viewer, 'viewer');

    expect((await api('get', viewer, dev)).status).toBe(200);
    expectErrorEnvelope(await api('get', stranger, dev), 404, 'NOT_FOUND');
    expectErrorEnvelope(
      await api('get', owner, configUrl(project.id, 'nope', 'development')),
      404,
      'NOT_FOUND',
    );
    expectErrorEnvelope(
      await api('get', owner, configUrl(project.id, 'new-checkout', 'staging')),
      404,
      'NOT_FOUND',
    );
  });
});

describe('PUT config', () => {
  it('replaces the config, bumps the version, assigns rule ids and writes an audit event', async () => {
    const { owner, project, dev } = await setup();
    const rules = [
      {
        description: 'India',
        clauses: [{ attribute: 'country', operator: 'equals', values: ['IN'] }],
        serve: {
          rollout: [
            { variation: 'true', weight: 2500 },
            { variation: 'false', weight: 7500 },
          ],
        },
      },
    ];

    const res = await put(
      owner,
      dev,
      body({ rules, targets: [{ variation: 'true', values: ['ana'] }], comment: 'try it' }),
    );

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ changed: true });
    expect(res.body.data).toMatchObject({ enabled: true, version: 2, updatedBy: owner.id });
    expect(res.body.data.rules[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.data.rules[0].serve.rollout).toHaveLength(2);

    const [event] = await AuditEvent.find({ projectId: project.id }).lean();
    expect(event).toMatchObject({
      action: 'config.updated',
      flagKey: 'new-checkout',
      environmentKey: 'development',
      versionFrom: 1,
      versionTo: 2,
      comment: 'try it',
    });
    expect(event.before.enabled).toBe(false);
    expect(event.after.enabled).toBe(true);
    expect(event.diff.map((d) => d.path)).toEqual(
      expect.arrayContaining(['enabled', 'targets.0', 'rules.0']),
    );
    expect(event.after).not.toHaveProperty('salt');
  });

  it('keeps the salt, and a fixed serve stores no rollout field', async () => {
    const { owner, project, dev } = await setup();
    const before = await storedConfig(project.id, 'development');

    await put(owner, dev, body());

    const after = await storedConfig(project.id, 'development');
    expect(after.salt).toBe(before.salt);
    expect(after.fallthrough).toEqual({ variation: 'true' });
  });

  it('keeps client-supplied rule ids', async () => {
    const { owner, dev } = await setup();
    const id = '00000000-0000-4000-8000-000000000001';
    const rules = [
      {
        id,
        clauses: [{ attribute: 'a', operator: 'equals', values: [1] }],
        serve: { variation: 'true' },
      },
    ];

    const res = await put(owner, dev, body({ rules }));

    expect(res.body.data.rules[0].id).toBe(id);
  });

  it('reports changed:false and writes nothing when the config is identical', async () => {
    const { owner, project, dev } = await setup();

    const res = await put(owner, dev, body({ enabled: false }));

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ changed: false });
    expect(res.body.data.version).toBe(1);
    expect(await AuditEvent.countDocuments({ projectId: project.id })).toBe(0);
  });

  it('touches the flag lastConfigChangeAt', async () => {
    const { owner, project, dev } = await setup();
    const before = (await Flag.findOne({ projectId: project.id }).lean()).lastConfigChangeAt;
    await new Promise((resolve) => setTimeout(resolve, 5));

    await put(owner, dev, body());

    expect(
      (await Flag.findOne({ projectId: project.id }).lean()).lastConfigChangeAt.getTime(),
    ).toBeGreaterThan(before.getTime());
  });

  describe('validation: 400 VALIDATION_FAILED with path-level details', () => {
    it('rejects rollout weights that do not add up to 10000', async () => {
      const { owner, dev } = await setup();

      const res = await put(
        owner,
        dev,
        body({
          fallthrough: {
            rollout: [
              { variation: 'true', weight: 5000 },
              { variation: 'false', weight: 4000 },
            ],
          },
        }),
      );

      expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
      expect(res.body.error.details).toEqual([
        {
          path: 'fallthrough.rollout',
          message: 'Weights must add up to 10000 (they add up to 9000).',
        },
      ]);
    });

    it('rejects clause values that do not fit the operator', async () => {
      const { owner, dev } = await setup();
      const rules = [
        {
          clauses: [{ attribute: 'age', operator: 'gt', values: ['old'] }],
          serve: { variation: 'true' },
        },
      ];

      const res = await put(owner, dev, body({ rules }));

      expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
      expect(res.body.error.details[0].path).toBe('rules.0.clauses.0.values.0');
    });

    it('rejects a missing expectedVersion', async () => {
      const { owner, dev } = await setup();

      const res = await put(owner, dev, body({ expectedVersion: undefined }));

      expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
      expect(res.body.error.details[0].path).toBe('expectedVersion');
    });

    it.each([
      ['version'],
      ['salt'],
      ['projectId'],
      ['flagId'],
      ['environmentId'],
      ['updatedBy'],
      ['createdBy'],
    ])('does not let the client set %s', async (field) => {
      const { owner, project, dev } = await setup();
      const before = await storedConfig(project.id, 'development');

      const res = await put(owner, dev, body({ [field]: field === 'version' ? 99 : 'x' }));

      expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
      expect(res.body.error.details).toEqual([{ path: field, message: expect.any(String) }]);
      expect(await storedConfig(project.id, 'development')).toEqual(before);
    });
  });

  it('returns 422 INVALID_CONFIG when a served variation does not exist on the flag', async () => {
    const { owner, project, dev } = await setup();

    const res = await put(
      owner,
      dev,
      body({ offVariation: 'maybe', fallthrough: { variation: 'nope' } }),
    );

    expectErrorEnvelope(res, 422, 'INVALID_CONFIG');
    expect(res.body.error.details.map((d) => d.path)).toEqual([
      'offVariation',
      'fallthrough.variation',
    ]);
    expect((await storedConfig(project.id, 'development')).version).toBe(1);
  });

  describe('production needs a comment (422 COMMENT_REQUIRED)', () => {
    it.each([[undefined], [''], ['   ']])('rejects the comment %j', async (comment) => {
      const { owner, project, prod } = await setup();

      const res = await put(owner, prod, body({ comment }));

      expectErrorEnvelope(res, 422, 'COMMENT_REQUIRED');
      expect(res.body.error.details).toEqual([{ path: 'comment', message: expect.any(String) }]);
      expect((await storedConfig(project.id, 'production')).version).toBe(1);
      expect(await AuditEvent.countDocuments()).toBe(0);
    });

    it('accepts a comment, and development needs none', async () => {
      const { owner, dev, prod } = await setup();

      expect((await put(owner, prod, body({ comment: 'ship it' }))).status).toBe(200);
      expect((await put(owner, dev, body())).status).toBe(200);
    });

    it('checks the comment before the version, so a stale production write without one is 422', async () => {
      const { owner, prod } = await setup();

      expectErrorEnvelope(
        await put(owner, prod, body({ expectedVersion: 42 })),
        422,
        'COMMENT_REQUIRED',
      );
    });
  });

  it('returns 409 with the current config when the version is stale', async () => {
    const { owner, project, dev } = await setup();
    await put(owner, dev, body({ comment: 'first' }));

    const res = await put(owner, dev, body({ enabled: false, expectedVersion: 1 }));

    expectErrorEnvelope(res, 409, 'VERSION_CONFLICT');
    expect(res.body.error.current).toMatchObject({
      enabled: true,
      version: 2,
      environmentKey: 'development',
    });
    expect((await storedConfig(project.id, 'development')).enabled).toBe(true);
    expect(await AuditEvent.countDocuments()).toBe(1);
  });

  it('returns 409 FLAG_ARCHIVED for an archived flag', async () => {
    const { owner, project, dev } = await setup();
    await api('post', owner, `${flagsUrl(project.id)}/new-checkout/archive`).send({
      expectedVersion: 1,
      comment: 'done',
    });

    expectErrorEnvelope(await put(owner, dev, body()), 409, 'FLAG_ARCHIVED');
  });

  it('returns 403 to a viewer without changing anything, and 404 to a non-member', async () => {
    const { project, dev } = await setup();
    const viewer = await signUp(app, 'viewer@example.com');
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(project.id, viewer, 'viewer');

    expectErrorEnvelope(await put(viewer, dev, body()), 403, 'FORBIDDEN');
    expectErrorEnvelope(await put(stranger, dev, body()), 404, 'NOT_FOUND');
    expect((await storedConfig(project.id, 'development')).version).toBe(1);
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('lets an editor write', async () => {
    const { project, dev } = await setup();
    const editor = await signUp(app, 'editor@example.com');
    await addMember(project.id, editor, 'editor');

    expect((await put(editor, dev, body())).status).toBe(200);
  });
});

describe('POST toggle', () => {
  it('sets enabled to the value asked for, bumps the version and audits config.toggled', async () => {
    const { owner, project, dev } = await setup();

    const res = await api('post', owner, `${dev}/toggle`).send({
      expectedVersion: 1,
      enabled: true,
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ enabled: true, version: 2 });
    const [event] = await AuditEvent.find({ projectId: project.id }).lean();
    expect(event).toMatchObject({ action: 'config.toggled', versionFrom: 1, versionTo: 2 });
    expect(event.diff).toEqual([{ path: 'enabled', before: false, after: true }]);
  });

  it('is idempotent: asking for the current state changes nothing', async () => {
    const { owner, dev } = await setup();

    const res = await api('post', owner, `${dev}/toggle`).send({
      expectedVersion: 1,
      enabled: false,
    });

    expect(res.body.meta).toEqual({ changed: false });
    expect(res.body.data.version).toBe(1);
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('needs a comment in production, and stores it trimmed', async () => {
    const { owner, prod } = await setup();

    expectErrorEnvelope(
      await api('post', owner, `${prod}/toggle`).send({ expectedVersion: 1, enabled: true }),
      422,
      'COMMENT_REQUIRED',
    );
    const ok = await api('post', owner, `${prod}/toggle`).send({
      expectedVersion: 1,
      enabled: true,
      comment: '  kill it – now  ',
    });

    expect(ok.status).toBe(200);
    expect((await AuditEvent.findOne().lean()).comment).toBe('kill it – now');
  });

  it('returns 400 for a missing enabled, 409 for a stale version, 403 for a viewer', async () => {
    const { owner, project, dev } = await setup();
    const viewer = await signUp(app, 'viewer@example.com');
    await addMember(project.id, viewer, 'viewer');
    await api('post', owner, `${dev}/toggle`).send({ expectedVersion: 1, enabled: true });

    expectErrorEnvelope(
      await api('post', owner, `${dev}/toggle`).send({ expectedVersion: 2 }),
      400,
      'VALIDATION_FAILED',
    );
    const stale = await api('post', owner, `${dev}/toggle`).send({
      expectedVersion: 1,
      enabled: false,
    });
    expectErrorEnvelope(stale, 409, 'VERSION_CONFLICT');
    expect(stale.body.error.current.version).toBe(2);
    expectErrorEnvelope(
      await api('post', viewer, `${dev}/toggle`).send({ expectedVersion: 2, enabled: false }),
      403,
      'FORBIDDEN',
    );
  });
});

describe('concurrency (ADR 002)', () => {
  it('two PUTs with the same expectedVersion: exactly one 200 and one 409', async () => {
    const { owner, project, dev } = await setup();

    const results = await Promise.all([
      put(owner, dev, body({ enabled: true, comment: 'a' })),
      put(owner, dev, body({ enabled: true, offVariation: 'true', comment: 'b' })),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const loser = results.find((res) => res.status === 409);
    expectErrorEnvelope(loser, 409, 'VERSION_CONFLICT');
    const winner = results.find((res) => res.status === 200);
    expect(loser.body.error.current).toMatchObject({
      version: 2,
      offVariation: winner.body.data.offVariation,
    });

    const stored = await storedConfig(project.id, 'development');
    expect(stored.version).toBe(2);
    expect(await AuditEvent.countDocuments({ projectId: project.id })).toBe(1);
  });

  it('holds with many writers: one winner, the rest 409, version +1, one audit event', async () => {
    const { owner, project, dev } = await setup();

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        put(
          owner,
          dev,
          body({ offVariation: i % 2 ? 'true' : 'false', enabled: true, comment: `w${i}` }),
        ),
      ),
    );

    const statuses = results.map((res) => res.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(5);
    expect((await storedConfig(project.id, 'development')).version).toBe(2);
    expect(await AuditEvent.countDocuments({ projectId: project.id })).toBe(1);
  });

  it('concurrent toggles of different environments both succeed: versions are per config', async () => {
    const { owner, dev, prod } = await setup();

    const results = await Promise.all([
      api('post', owner, `${dev}/toggle`).send({ expectedVersion: 1, enabled: true }),
      api('post', owner, `${prod}/toggle`).send({
        expectedVersion: 1,
        enabled: true,
        comment: 'go',
      }),
    ]);

    expect(results.map((res) => res.status)).toEqual([200, 200]);
  });

  it('a config write racing an archive never lands after the archive', async () => {
    const { owner, project, dev } = await setup();

    const [configWrite, archive] = await Promise.all([
      put(owner, dev, body({ comment: 'x' })),
      api('post', owner, `${flagsUrl(project.id)}/new-checkout/archive`).send({
        expectedVersion: 1,
        comment: 'x',
      }),
    ]);

    // Config writes touch flag.lastConfigChangeAt, so the two writes conflict and one is retried.
    // A config write that loses sees the archive and fails; one that wins is logged before it.
    expect(archive.status).toBe(200);
    const actions = (await AuditEvent.find({ projectId: project.id }).sort({ _id: 1 }).lean()).map(
      (event) => event.action,
    );
    if (configWrite.status === 200) expect(actions).toEqual(['config.updated', 'flag.archived']);
    else {
      expectErrorEnvelope(configWrite, 409, 'FLAG_ARCHIVED');
      expect(actions).toEqual(['flag.archived']);
    }
  });
});

describe('atomicity (ADR 003)', () => {
  it('rolls the config change back when the audit insert fails', async () => {
    const { owner, project, dev } = await setup();
    const flagBefore = await Flag.findOne({ projectId: project.id }).lean();
    const configBefore = await storedConfig(project.id, 'development');
    vi.spyOn(AuditEvent, 'create').mockRejectedValue(new Error('audit store down'));

    const res = await put(owner, dev, body({ enabled: true }));

    expectErrorEnvelope(res, 500, 'INTERNAL_ERROR');
    expect(await storedConfig(project.id, 'development')).toEqual(configBefore);
    expect(await Flag.findOne({ projectId: project.id }).lean()).toEqual(flagBefore);
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('rolls a flag change back when the audit insert fails', async () => {
    const { owner, project } = await setup();
    const flagBefore = await Flag.findOne({ projectId: project.id }).lean();
    vi.spyOn(AuditEvent, 'create').mockRejectedValue(new Error('audit store down'));

    const res = await api('patch', owner, `${flagsUrl(project.id)}/new-checkout`).send({
      expectedVersion: 1,
      name: 'Renamed',
    });

    expectErrorEnvelope(res, 500, 'INTERNAL_ERROR');
    expect(await Flag.findOne({ projectId: project.id }).lean()).toEqual(flagBefore);
  });

  it('the same write works once the audit store is back', async () => {
    const { owner, project, dev } = await setup();
    const spy = vi.spyOn(AuditEvent, 'create').mockRejectedValueOnce(new Error('blip'));

    expect((await put(owner, dev, body({ enabled: true }))).status).toBe(500);
    spy.mockRestore();
    const retry = await put(owner, dev, body({ enabled: true }));

    expect(retry.status).toBe(200);
    expect(retry.body.data.version).toBe(2);
    expect(await AuditEvent.countDocuments({ projectId: project.id })).toBe(1);
  });
});
