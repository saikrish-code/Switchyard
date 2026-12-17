import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditEvent } from '../../src/models/AuditEvent.js';
import { Environment } from '../../src/models/Environment.js';
import { findEnvironmentBySdkKey } from '../../src/services/environmentService.js';
import { createTestApp } from '../helpers/app.js';
import { addMember, createProjectAs, sha256, signUp } from '../helpers/auth.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';

const connection = useTestDb();
const app = createTestApp({ connection });

afterEach(() => vi.restoreAllMocks());

const rotate = (user, projectId, envKey = 'production') => {
  const req = request(app).post(
    `/api/v1/projects/${projectId}/environments/${envKey}/sdk-key/rotate`,
  );
  return user ? req.set('Cookie', user.cookie) : req;
};

/** A project with an owner, plus one extra member per role. */
async function setUp() {
  const owner = await signUp(app, 'owner@example.com');
  const editor = await signUp(app, 'editor@example.com');
  const viewer = await signUp(app, 'viewer@example.com');
  const stranger = await signUp(app, 'stranger@example.com');
  const created = await createProjectAs(app, owner);
  await addMember(created.project.id, editor, 'editor');
  await addMember(created.project.id, viewer, 'viewer');
  const keyOf = (name) =>
    created.environments.find((environment) => environment.key === name).sdkKey;
  return { owner, editor, viewer, stranger, projectId: created.project.id, keyOf };
}

describe('POST /api/v1/projects/:projectId/environments/:envKey/sdk-key/rotate', () => {
  it('requires a signed-in user', async () => {
    const { projectId } = await setUp();

    expectErrorEnvelope(await rotate(null, projectId), 401, 'UNAUTHENTICATED');
  });

  it('answers a non-member with 404 and rotates nothing', async () => {
    const { stranger, projectId, keyOf } = await setUp();

    const res = await rotate(stranger, projectId);

    expectErrorEnvelope(res, 404, 'NOT_FOUND');
    expect(await findEnvironmentBySdkKey(keyOf('production'))).not.toBeNull();
  });

  it('answers a non-member with 404 even for an environment that does not exist', async () => {
    const { stranger, projectId } = await setUp();

    expectErrorEnvelope(await rotate(stranger, projectId, 'staging'), 404, 'NOT_FOUND');
  });

  it('refuses a viewer with 403 and leaves the key working', async () => {
    const { viewer, projectId, keyOf } = await setUp();

    const res = await rotate(viewer, projectId);

    expectErrorEnvelope(res, 403, 'FORBIDDEN');
    expect(await findEnvironmentBySdkKey(keyOf('production'))).not.toBeNull();
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('refuses an editor with 403: rotation is owner-only', async () => {
    const { editor, projectId, keyOf } = await setUp();

    const res = await rotate(editor, projectId);

    expectErrorEnvelope(res, 403, 'FORBIDDEN');
    expect(await findEnvironmentBySdkKey(keyOf('production'))).not.toBeNull();
  });

  it('lets the owner rotate and returns the new key once, with its prefix and rotation time', async () => {
    const { owner, projectId, keyOf } = await setUp();

    const res = await rotate(owner, projectId);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toEqual({
      id: expect.any(String),
      key: 'production',
      sdkKeyPrefix: expect.stringMatching(/^sy_prod_/),
      sdkKeyRotatedAt: expect.any(String),
      sdkKey: expect.stringMatching(/^sy_prod_/),
    });
    expect(res.body.data.sdkKey).not.toBe(keyOf('production'));
    expect(res.body.data.sdkKeyPrefix).toBe(res.body.data.sdkKey.slice(0, 12));
  });

  it('stops the old key working at once and starts the new one', async () => {
    const { owner, projectId, keyOf } = await setUp();
    const oldKey = keyOf('production');
    expect(await findEnvironmentBySdkKey(oldKey)).toMatchObject({ projectId, key: 'production' });

    const { body } = await rotate(owner, projectId);

    expect(await findEnvironmentBySdkKey(oldKey)).toBeNull();
    expect(await findEnvironmentBySdkKey(body.data.sdkKey)).toMatchObject({
      projectId,
      key: 'production',
    });
  });

  it('stores only the new hash and prefix', async () => {
    const { owner, projectId, keyOf } = await setUp();
    const before = await Environment.findOne({ projectId, key: 'production' })
      .select('+sdkKeyHash')
      .lean();

    const { body } = await rotate(owner, projectId);

    const after = await Environment.findOne({ projectId, key: 'production' })
      .select('+sdkKeyHash')
      .lean();
    expect(after.sdkKeyHash).toBe(sha256(body.data.sdkKey));
    expect(after.sdkKeyHash).not.toBe(before.sdkKeyHash);
    expect(after.sdkKeyPrefix).toBe(body.data.sdkKeyPrefix);
    expect(after.sdkKeyRotatedAt.getTime()).toBeGreaterThanOrEqual(
      before.sdkKeyRotatedAt.getTime(),
    );
    expect(JSON.stringify(after)).not.toContain(body.data.sdkKey);
    expect(JSON.stringify(after)).not.toContain(keyOf('production'));
  });

  it("leaves the other environment's key alone", async () => {
    const { owner, projectId, keyOf } = await setUp();

    await rotate(owner, projectId, 'production');

    expect(await findEnvironmentBySdkKey(keyOf('development'))).toMatchObject({
      key: 'development',
    });
  });

  it("leaves other projects' keys alone", async () => {
    const { owner, projectId } = await setUp();
    const other = await createProjectAs(app, owner, 'Other project');

    await rotate(owner, projectId);

    const otherKey = other.environments.find(
      (environment) => environment.key === 'production',
    ).sdkKey;
    expect(await findEnvironmentBySdkKey(otherKey)).toMatchObject({ projectId: other.project.id });
  });

  it('never shows the new key again on later reads', async () => {
    const { owner, projectId } = await setUp();
    const { body } = await rotate(owner, projectId);

    const list = await request(app)
      .get(`/api/v1/projects/${projectId}/environments`)
      .set('Cookie', owner.cookie);

    expect(JSON.stringify(list.body)).not.toContain(body.data.sdkKey);
    expect(JSON.stringify(list.body)).not.toContain(sha256(body.data.sdkKey));
    expect(
      list.body.data.find((environment) => environment.key === 'production').sdkKeyPrefix,
    ).toBe(body.data.sdkKeyPrefix);
  });

  it('keeps only the latest key valid after two rotations', async () => {
    const { owner, projectId, keyOf } = await setUp();

    const first = (await rotate(owner, projectId)).body.data.sdkKey;
    const second = (await rotate(owner, projectId)).body.data.sdkKey;

    expect(await findEnvironmentBySdkKey(keyOf('production'))).toBeNull();
    expect(await findEnvironmentBySdkKey(first)).toBeNull();
    expect(await findEnvironmentBySdkKey(second)).not.toBeNull();
  });

  it('answers 404 for an environment that does not exist', async () => {
    const { owner, projectId } = await setUp();

    expectErrorEnvelope(await rotate(owner, projectId, 'staging'), 404, 'NOT_FOUND');
  });

  it('rejects a malformed project id with 400', async () => {
    const { owner } = await setUp();

    expectErrorEnvelope(await rotate(owner, 'nope'), 400, 'VALIDATION_FAILED');
  });
});

describe('SDK key rotation audit trail', () => {
  it('records who rotated which environment, with no key material', async () => {
    const { owner, projectId, keyOf } = await setUp();
    const { body } = await rotate(owner, projectId);

    const events = await AuditEvent.find().lean();

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: 'environment.sdk_key_rotated',
      environmentKey: 'production',
      flagId: null,
      flagKey: null,
      before: null,
      after: null,
      diff: [],
      versionFrom: null,
      versionTo: null,
      comment: null,
    });
    expect(String(events[0].projectId)).toBe(projectId);
    expect(String(events[0].environmentId)).toBe(body.data.id);
    expect(String(events[0].actor.userId)).toBe(owner.id);
    expect(events[0].actor.email).toBe('owner@example.com');
    expect(events[0].createdAt).toBeInstanceOf(Date);
    const text = JSON.stringify(events);
    [
      body.data.sdkKey,
      keyOf('production'),
      sha256(body.data.sdkKey),
      body.data.sdkKeyPrefix,
    ].forEach((secret) => expect(text).not.toContain(secret));
  });

  it('writes no event when the rotation is refused', async () => {
    const { viewer, stranger, projectId } = await setUp();

    await rotate(viewer, projectId);
    await rotate(stranger, projectId);

    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it('rolls the rotation back when the audit event cannot be written', async () => {
    const { owner, projectId, keyOf } = await setUp();
    const before = await Environment.findOne({ projectId, key: 'production' })
      .select('+sdkKeyHash')
      .lean();
    vi.spyOn(AuditEvent, 'create').mockRejectedValueOnce(new Error('simulated audit failure'));

    const res = await rotate(owner, projectId);

    expectErrorEnvelope(res, 500, 'INTERNAL_ERROR');
    const after = await Environment.findOne({ projectId, key: 'production' })
      .select('+sdkKeyHash')
      .lean();
    expect(after.sdkKeyHash).toBe(before.sdkKeyHash);
    expect(after.sdkKeyPrefix).toBe(before.sdkKeyPrefix);
    expect(await findEnvironmentBySdkKey(keyOf('production'))).not.toBeNull();
    expect(await AuditEvent.countDocuments()).toBe(0);
  });
});

describe('findEnvironmentBySdkKey', () => {
  it.each([[undefined], [null], [''], ['garbage'], ['sy_prod_unknownkey'], [{ $ne: null }]])(
    'returns null for %j',
    async (bad) => {
      await setUp();

      expect(await findEnvironmentBySdkKey(bad)).toBeNull();
    },
  );
});
