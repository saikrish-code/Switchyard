import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditEvent } from '../../src/models/AuditEvent.js';
import { Flag } from '../../src/models/Flag.js';
import { FlagConfig } from '../../src/models/FlagConfig.js';
import { createTestApp } from '../helpers/app.js';
import { addMember, createProjectAs, signUp } from '../helpers/auth.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';
import { createFlagAs, flagsUrl, setupProject } from '../helpers/flags.js';

const connection = useTestDb();
afterEach(() => vi.restoreAllMocks());
const app = createTestApp({ connection });

const api = (method, user, path) => request(app)[method](path).set('Cookie', user.cookie);
const flagUrl = (projectId, key = 'new-checkout') => `${flagsUrl(projectId)}/${key}`;

describe('POST /projects/:projectId/flags', () => {
  it('creates the flag and one disabled config per environment', async () => {
    const { owner, project } = await setupProject(app);

    const res = await createFlagAs(app, owner, project.id);

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      key: 'new-checkout',
      type: 'boolean',
      variations: [
        { key: 'true', value: true },
        { key: 'false', value: false },
      ],
      version: 1,
      archived: false,
      createdBy: owner.id,
      expectedLifetimeDays: 40,
    });
    expect(res.body.data.environments.map((e) => [e.key, e.enabled, e.version])).toEqual([
      ['development', false, 1],
      ['production', false, 1],
    ]);

    const configs = await FlagConfig.find({ projectId: project.id }).lean();
    expect(configs).toHaveLength(2);
    for (const config of configs) {
      expect(config).toMatchObject({
        enabled: false,
        offVariation: 'false',
        fallthrough: { variation: 'true' },
        targets: [],
        rules: [],
        version: 1,
      });
      expect(config.fallthrough).not.toHaveProperty('rollout');
      expect(config.salt).toMatch(/^[0-9a-f]{32}$/);
    }
    expect(new Set(configs.map((config) => config.salt)).size).toBe(2);
  });

  it('starts non-boolean flags on their first variation', async () => {
    const { owner, project } = await setupProject(app);

    const res = await createFlagAs(app, owner, project.id, {
      key: 'checkout-copy',
      type: 'string',
      variations: [
        { key: 'short', value: 'Buy' },
        { key: 'long', value: 'Buy it now' },
      ],
    });

    expect(res.status).toBe(201);
    const config = await FlagConfig.findOne({ projectId: project.id }).lean();
    expect(config).toMatchObject({ offVariation: 'short', fallthrough: { variation: 'short' } });
  });

  it('is atomic: when a config cannot be created, no flag is left behind', async () => {
    const { owner, project } = await setupProject(app);
    // The flag insert has already happened inside the transaction when the config insert fails.
    vi.spyOn(FlagConfig, 'create').mockRejectedValue(new Error('disk full'));

    const res = await createFlagAs(app, owner, project.id);

    expectErrorEnvelope(res, 500, 'INTERNAL_ERROR');
    expect(await Flag.countDocuments()).toBe(0);
    expect(await FlagConfig.countDocuments()).toBe(0);
  });

  it('returns 409 FLAG_KEY_TAKEN for a duplicate key, and leaves the first flag alone', async () => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id);

    const res = await createFlagAs(app, owner, project.id, { name: 'Other' });

    expectErrorEnvelope(res, 409, 'FLAG_KEY_TAKEN');
    expect(res.body.error.details).toEqual([{ path: 'key', message: expect.any(String) }]);
    expect(await Flag.countDocuments()).toBe(1);
    expect(await FlagConfig.countDocuments()).toBe(2);
  });

  it('allows the same key in another project', async () => {
    const { owner, project } = await setupProject(app);
    const other = await createProjectAs(app, owner, 'Other');
    await createFlagAs(app, owner, project.id);

    const res = await createFlagAs(app, owner, other.project.id);

    expect(res.status).toBe(201);
  });

  it('keeps the key of an archived flag reserved', async () => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id);
    await api('post', owner, `${flagUrl(project.id)}/archive`).send({
      expectedVersion: 1,
      comment: 'done',
    });

    const res = await createFlagAs(app, owner, project.id);

    expectErrorEnvelope(res, 409, 'FLAG_KEY_TAKEN');
  });

  it('returns 400 VALIDATION_FAILED with path-level details', async () => {
    const { owner, project } = await setupProject(app);

    const res = await createFlagAs(app, owner, project.id, {
      key: 'Bad Key',
      lifecycle: 'forever',
    });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details.map((d) => d.path).sort()).toEqual(['key', 'lifecycle']);
  });

  it.each([
    ['version', 5],
    ['projectId', '000000000000000000000000'],
    ['createdBy', '000000000000000000000000'],
    ['archivedAt', '2020-01-01'],
  ])('does not let the client set %s', async (field, value) => {
    const { owner, project } = await setupProject(app);

    const res = await createFlagAs(app, owner, project.id, { [field]: value });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([{ path: field, message: expect.any(String) }]);
    expect(await Flag.countDocuments()).toBe(0);
  });

  it('returns 404 to a non-member and 403 to a viewer', async () => {
    const { owner, project } = await setupProject(app);
    const stranger = await signUp(app, 'stranger@example.com');
    const viewer = await signUp(app, 'viewer@example.com');
    await addMember(project.id, viewer, 'viewer');

    expectErrorEnvelope(await createFlagAs(app, stranger, project.id), 404, 'NOT_FOUND');
    expectErrorEnvelope(await createFlagAs(app, viewer, project.id), 403, 'FORBIDDEN');
    expect(await Flag.countDocuments()).toBe(0);
    expect(owner.id).toBeDefined();
  });

  it('requires a signed-in user', async () => {
    const { project } = await setupProject(app);

    const res = await request(app).post(flagsUrl(project.id)).send({});

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });
});

describe('GET /projects/:projectId/flags', () => {
  async function seed() {
    const { owner, project } = await setupProject(app);
    for (let i = 1; i <= 5; i += 1) {
      await createFlagAs(app, owner, project.id, {
        key: `flag-${i}`,
        name: `Flag number ${i}`,
        tags: i % 2 ? ['odd', 'all'] : ['even', 'all'],
      });
    }
    return { owner, project };
  }
  const list = (user, projectId, query = '') => api('get', user, `${flagsUrl(projectId)}${query}`);

  it('paginates newest first and reports the total', async () => {
    const { owner, project } = await seed();

    const first = await list(owner, project.id, '?limit=2');
    const second = await list(owner, project.id, '?limit=2&page=2');
    const third = await list(owner, project.id, '?limit=2&page=3');

    expect(first.body.meta).toEqual({ page: 1, limit: 2, total: 5 });
    expect(first.body.data.map((f) => f.key)).toEqual(['flag-5', 'flag-4']);
    expect(second.body.data.map((f) => f.key)).toEqual(['flag-3', 'flag-2']);
    expect(third.body.data.map((f) => f.key)).toEqual(['flag-1']);
  });

  it('rejects a limit over 100', async () => {
    const { owner, project } = await seed();

    expectErrorEnvelope(await list(owner, project.id, '?limit=101'), 400, 'VALIDATION_FAILED');
    expect((await list(owner, project.id, '?limit=100')).status).toBe(200);
  });

  it('includes a per-environment summary and staleness on every item', async () => {
    const { owner, project } = await seed();

    const [item] = (await list(owner, project.id)).body.data;

    expect(item.environments).toEqual([
      {
        key: 'development',
        enabled: false,
        rolloutPercent: null,
        version: 1,
        updatedAt: expect.any(String),
      },
      {
        key: 'production',
        enabled: false,
        rolloutPercent: null,
        version: 1,
        updatedAt: expect.any(String),
      },
    ]);
    expect(item.staleness).toEqual({ stale: false, reasons: [] });
    expect(item.variations).toEqual([{ key: 'true' }, { key: 'false' }]);
  });

  it('reports how far each environment is rolled out', async () => {
    const { owner, project } = await seed();
    const config = {
      expectedVersion: 1,
      comment: 'ramp',
      enabled: true,
      offVariation: 'false',
      targets: [],
      rules: [],
      fallthrough: {
        rollout: [
          { variation: 'true', weight: 2500 },
          { variation: 'false', weight: 7500 },
        ],
      },
    };
    await api('put', owner, `${flagsUrl(project.id)}/flag-1/configs/production`).send(config);

    const flag = (await list(owner, project.id, '?search=flag-1')).body.data[0];

    expect(flag.environments.map((e) => [e.key, e.enabled, e.rolloutPercent])).toEqual([
      ['development', false, null],
      ['production', true, 25],
    ]);
  });

  it('filters by tag and by search on key or name, treating search as plain text', async () => {
    const { owner, project } = await seed();

    expect((await list(owner, project.id, '?tag=even')).body.data.map((f) => f.key).sort()).toEqual(
      ['flag-2', 'flag-4'],
    );
    expect((await list(owner, project.id, '?search=NUMBER 3')).body.data.map((f) => f.key)).toEqual(
      ['flag-3'],
    );
    expect((await list(owner, project.id, '?search=flag-1')).body.data.map((f) => f.key)).toEqual([
      'flag-1',
    ]);
    expect((await list(owner, project.id, '?search=.*')).body.data).toEqual([]);
  });

  it('filters by status: active by default, archived, stale and all', async () => {
    const { owner, project } = await seed();
    await api('post', owner, `${flagUrl(project.id, 'flag-1')}/archive`).send({
      expectedVersion: 1,
      comment: 'old',
    });
    await Flag.updateOne(
      { projectId: project.id, key: 'flag-2' },
      { lastConfigChangeAt: new Date(Date.now() - 50 * 86400000) },
    );

    const keys = async (status) =>
      (await list(owner, project.id, `?status=${status}`)).body.data.map((f) => f.key).sort();

    expect(await keys('active')).toEqual(['flag-2', 'flag-3', 'flag-4', 'flag-5']);
    expect(await keys('archived')).toEqual(['flag-1']);
    expect(await keys('stale')).toEqual(['flag-2']);
    expect(await keys('all')).toHaveLength(5);
    const stale = (await list(owner, project.id, '?status=stale')).body;
    expect(stale.data[0].staleness).toEqual({
      stale: true,
      reasons: ['LIFETIME_EXCEEDED', 'SINGLE_VARIATION'],
    });
    expect(stale.meta.total).toBe(1);
  });

  it('is open to viewers, hidden from non-members', async () => {
    const { project } = await seed();
    const viewer = await signUp(app, 'viewer@example.com');
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(project.id, viewer, 'viewer');

    expect((await list(viewer, project.id)).status).toBe(200);
    expectErrorEnvelope(await list(stranger, project.id), 404, 'NOT_FOUND');
  });
});

describe('GET /projects/:projectId/flags/:flagKey', () => {
  it('returns the flag with variations, environments and staleness', async () => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id);

    const res = await api('get', owner, flagUrl(project.id));

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ key: 'new-checkout', version: 1 });
    expect(res.body.data.variations).toHaveLength(2);
    expect(res.body.data.environments).toHaveLength(2);
  });

  it("returns 404 for an unknown flag and for another project's flag", async () => {
    const { owner, project } = await setupProject(app);
    const other = await createProjectAs(app, owner, 'Other');
    await createFlagAs(app, owner, project.id);

    expectErrorEnvelope(await api('get', owner, flagUrl(project.id, 'nope')), 404, 'NOT_FOUND');
    expectErrorEnvelope(await api('get', owner, flagUrl(other.project.id)), 404, 'NOT_FOUND');
  });

  it('returns 404 to a non-member', async () => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id);
    const stranger = await signUp(app, 'stranger@example.com');

    expectErrorEnvelope(await api('get', stranger, flagUrl(project.id)), 404, 'NOT_FOUND');
  });
});

describe('PATCH /projects/:projectId/flags/:flagKey', () => {
  async function setup() {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id);
    return { owner, project, url: flagUrl(project.id) };
  }
  const patch = (user, url, body) => api('patch', user, url).send(body);

  it('answers 400 for boolean variations before asking for the comment', async () => {
    const { owner, url } = await setup();

    const res = await patch(owner, url, {
      expectedVersion: 1,
      variations: [
        { key: 'true', value: true },
        { key: 'false', value: false },
      ],
    });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
  });

  it('updates metadata, bumps the flag version and writes a flag.updated audit event', async () => {
    const { owner, project, url } = await setup();

    const res = await patch(owner, url, {
      expectedVersion: 1,
      name: 'Renamed',
      tags: ['Beta', 'beta'],
      comment: 'tidy',
    });

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ changed: true });
    expect(res.body.data).toMatchObject({ name: 'Renamed', tags: ['beta'], version: 2 });
    const [event] = await AuditEvent.find({ flagKey: 'new-checkout' }).lean();
    expect(event).toMatchObject({
      action: 'flag.updated',
      versionFrom: 1,
      versionTo: 2,
      comment: 'tidy',
      environmentKey: null,
    });
    expect(event.diff.map((d) => d.path).sort()).toEqual(['name', 'tags.0']);
    expect(String(event.actor.userId)).toBe(owner.id);
    expect(project.id).toBeDefined();
  });

  it.each([
    ['key', 'other-key'],
    ['type', 'string'],
  ])('rejects a change to %s with 400 IMMUTABLE_FIELD', async (field, value) => {
    const { owner, url } = await setup();

    const res = await patch(owner, url, { expectedVersion: 1, [field]: value });

    expectErrorEnvelope(res, 400, 'IMMUTABLE_FIELD');
    expect(res.body.error.details).toEqual([{ path: field, message: expect.any(String) }]);
    expect(await Flag.findOne({ key: 'new-checkout' })).toMatchObject({
      key: 'new-checkout',
      type: 'boolean',
      version: 1,
    });
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('answers IMMUTABLE_FIELD even to a client that sent the same key back unchanged', async () => {
    const { owner, url } = await setup();

    const res = await patch(owner, url, { expectedVersion: 1, key: 'new-checkout', name: 'x' });

    expectErrorEnvelope(res, 400, 'IMMUTABLE_FIELD');
  });

  it.each([
    ['version', 9],
    ['projectId', '000000000000000000000000'],
    ['createdBy', '000000000000000000000000'],
    ['archivedAt', null],
  ])('does not let the client set %s', async (field, value) => {
    const { owner, url } = await setup();

    const res = await patch(owner, url, { expectedVersion: 1, name: 'x', [field]: value });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([{ path: field, message: expect.any(String) }]);
  });

  it('returns 409 VERSION_CONFLICT with the current flag when the version is stale', async () => {
    const { owner, url } = await setup();
    await patch(owner, url, { expectedVersion: 1, name: 'First' });

    const res = await patch(owner, url, { expectedVersion: 1, name: 'Second' });

    expectErrorEnvelope(res, 409, 'VERSION_CONFLICT');
    expect(res.body.error.current).toMatchObject({
      key: 'new-checkout',
      name: 'First',
      version: 2,
    });
    expect((await Flag.findOne({ key: 'new-checkout' })).name).toBe('First');
  });

  it('reports changed:false and writes nothing when nothing differs', async () => {
    const { owner, url } = await setup();

    const res = await patch(owner, url, { expectedVersion: 1, name: 'New checkout' });

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ changed: false });
    expect(res.body.data.version).toBe(1);
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('requires a comment to change variations, and rejects a removed variation that is still in use', async () => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id, {
      key: 'copy',
      type: 'string',
      variations: [
        { key: 'a', value: 'A' },
        { key: 'b', value: 'B' },
      ],
    });
    const url = flagUrl(project.id, 'copy');
    // New configs only use the first variation, so point one environment at 'b'.
    await FlagConfig.updateOne({ projectId: project.id }, { offVariation: 'b' });
    const variations = [
      { key: 'a', value: 'A2' },
      { key: 'c', value: 'C' },
    ];

    expectErrorEnvelope(
      await patch(owner, url, { expectedVersion: 1, variations }),
      422,
      'COMMENT_REQUIRED',
    );
    const res = await patch(owner, url, {
      expectedVersion: 1,
      variations,
      comment: 'swap b for c',
    });

    expectErrorEnvelope(res, 409, 'VARIATION_IN_USE');
    expect(res.body.error.details.length).toBeGreaterThan(0);
    expect((await Flag.findOne({ key: 'copy' })).variations.map((v) => v.key)).toEqual(['a', 'b']);
  });

  it('accepts new values and extra variations when nothing in use is removed', async () => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id, {
      key: 'copy',
      type: 'string',
      variations: [
        { key: 'a', value: 'A' },
        { key: 'b', value: 'B' },
      ],
    });

    const res = await patch(owner, flagUrl(project.id, 'copy'), {
      expectedVersion: 1,
      comment: 'add c',
      variations: [
        { key: 'a', value: 'A2' },
        { key: 'b', value: 'B' },
        { key: 'c', value: 'C' },
      ],
    });

    expect(res.status).toBe(200);
    expect(res.body.data.variations.map((v) => v.key)).toEqual(['a', 'b', 'c']);
  });

  it("rejects values that do not fit the flag type, and any change to a boolean flag's variations", async () => {
    const { owner, project, url } = await setup();
    await createFlagAs(app, owner, project.id, {
      key: 'num',
      type: 'number',
      variations: [
        { key: 'one', value: 1 },
        { key: 'two', value: 2 },
      ],
    });

    const wrong = await patch(owner, flagUrl(project.id, 'num'), {
      expectedVersion: 1,
      comment: 'x',
      variations: [
        { key: 'one', value: 'text' },
        { key: 'two', value: 2 },
      ],
    });
    const boolean = await patch(owner, url, {
      expectedVersion: 1,
      comment: 'x',
      variations: [
        { key: 'true', value: true },
        { key: 'false', value: false },
      ],
    });

    expectErrorEnvelope(wrong, 400, 'VALIDATION_FAILED');
    expect(wrong.body.error.details[0].path).toBe('variations.0.value');
    expectErrorEnvelope(boolean, 400, 'VALIDATION_FAILED');
  });

  it('returns 409 FLAG_ARCHIVED for an archived flag', async () => {
    const { owner, url } = await setup();
    await api('post', owner, `${url}/archive`).send({ expectedVersion: 1, comment: 'done' });

    expectErrorEnvelope(
      await patch(owner, url, { expectedVersion: 2, name: 'x' }),
      409,
      'FLAG_ARCHIVED',
    );
  });

  it('returns 403 to a viewer, 404 to a non-member and 404 for an unknown flag', async () => {
    const { owner, project, url } = await setup();
    const viewer = await signUp(app, 'viewer@example.com');
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(project.id, viewer, 'viewer');

    expectErrorEnvelope(
      await patch(viewer, url, { expectedVersion: 1, name: 'x' }),
      403,
      'FORBIDDEN',
    );
    expectErrorEnvelope(
      await patch(stranger, url, { expectedVersion: 1, name: 'x' }),
      404,
      'NOT_FOUND',
    );
    expectErrorEnvelope(
      await patch(owner, flagUrl(project.id, 'nope'), { expectedVersion: 1, name: 'x' }),
      404,
      'NOT_FOUND',
    );
  });
});

describe('archive and restore', () => {
  async function setup() {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id);
    return { owner, project, url: flagUrl(project.id) };
  }

  it('archives with a comment, audits it, and restores again', async () => {
    const { owner, url } = await setup();

    const archived = await api('post', owner, `${url}/archive`).send({
      expectedVersion: 1,
      comment: 'launched',
    });
    const restored = await api('post', owner, `${url}/restore`).send({
      expectedVersion: 2,
      comment: 'oops',
    });

    expect(archived.status).toBe(200);
    expect(archived.body.data).toMatchObject({ archived: true, version: 2 });
    expect(archived.body.data.archivedAt).toEqual(expect.any(String));
    expect(restored.body.data).toMatchObject({ archived: false, archivedAt: null, version: 3 });
    const events = await AuditEvent.find({ flagKey: 'new-checkout' }).sort({ _id: 1 }).lean();
    expect(events.map((e) => [e.action, e.versionFrom, e.versionTo, e.comment])).toEqual([
      ['flag.archived', 1, 2, 'launched'],
      ['flag.restored', 2, 3, 'oops'],
    ]);
  });

  it('requires a comment (422), after the permission checks', async () => {
    const { owner, url } = await setup();

    expectErrorEnvelope(
      await api('post', owner, `${url}/archive`).send({ expectedVersion: 1 }),
      422,
      'COMMENT_REQUIRED',
    );
    expectErrorEnvelope(
      await api('post', owner, `${url}/archive`).send({ expectedVersion: 1, comment: '   ' }),
      422,
      'COMMENT_REQUIRED',
    );
    expect((await Flag.findOne({ key: 'new-checkout' })).archivedAt).toBeNull();
  });

  it('is idempotent: archiving an archived flag or restoring an active one reports changed:false', async () => {
    const { owner, url } = await setup();
    const restoreActive = await api('post', owner, `${url}/restore`).send({
      expectedVersion: 1,
      comment: 'x',
    });
    await api('post', owner, `${url}/archive`).send({ expectedVersion: 1, comment: 'x' });

    const archiveAgain = await api('post', owner, `${url}/archive`).send({
      expectedVersion: 2,
      comment: 'x',
    });

    expect(restoreActive.body.meta).toEqual({ changed: false });
    expect(archiveAgain.status).toBe(200);
    expect(archiveAgain.body.meta).toEqual({ changed: false });
    expect(await AuditEvent.countDocuments()).toBe(1);
  });

  it('returns 409 VERSION_CONFLICT with the current flag for a stale version', async () => {
    const { owner, url } = await setup();
    await api('post', owner, `${url}/archive`).send({ expectedVersion: 1, comment: 'x' });

    const res = await api('post', owner, `${url}/restore`).send({
      expectedVersion: 1,
      comment: 'x',
    });

    expectErrorEnvelope(res, 409, 'VERSION_CONFLICT');
    expect(res.body.error.current).toMatchObject({ archived: true, version: 2 });
  });

  it('returns 403 to a viewer and 404 to a non-member', async () => {
    const { project, url } = await setup();
    const viewer = await signUp(app, 'viewer@example.com');
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(project.id, viewer, 'viewer');
    const body = { expectedVersion: 1, comment: 'x' };

    expectErrorEnvelope(await api('post', viewer, `${url}/archive`).send(body), 403, 'FORBIDDEN');
    expectErrorEnvelope(await api('post', stranger, `${url}/archive`).send(body), 404, 'NOT_FOUND');
  });
});
