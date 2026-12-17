import request from 'supertest';
import { describe, expect, it } from 'vitest';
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
const auditUrl = (projectId) => `/api/v1/projects/${projectId}/audit`;
const revertUrl = (projectId, eventId) => `${auditUrl(projectId)}/${eventId}/revert`;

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

const toggle = (user, url, expectedVersion, enabled, comment = 'change') =>
  api('post', user, `${url}/toggle`).send({ expectedVersion, enabled, comment });
const list = (user, projectId, query = '') => api('get', user, `${auditUrl(projectId)}${query}`);
const configOf = async (projectId) => {
  const configs = await FlagConfig.find({ projectId }).populate('environmentId').lean();
  return Object.fromEntries(configs.map((config) => [config.environmentId.key, config]));
};

describe('GET audit', () => {
  it('lists events newest first with the actor, diff and versions', async () => {
    const { owner, project, dev } = await setup();
    await toggle(owner, dev, 1, true, 'on');
    await toggle(owner, dev, 2, false, 'off');

    const res = await list(owner, project.id);

    expect(res.status).toBe(200);
    expect(res.body.data.map((e) => [e.action, e.versionFrom, e.versionTo, e.comment])).toEqual([
      ['config.toggled', 2, 3, 'off'],
      ['config.toggled', 1, 2, 'on'],
    ]);
    expect(res.body.data[0]).toMatchObject({
      flagKey: 'new-checkout',
      environmentKey: 'development',
      actor: { userId: owner.id, email: owner.email },
      diff: [{ path: 'enabled', before: true, after: false }],
      revertedEventId: null,
    });
    expect(res.body.meta).toEqual({ nextCursor: null });
  });

  it('paginates with an opaque cursor, without gaps or repeats, even as new events arrive', async () => {
    const { owner, project, dev } = await setup();
    for (let version = 1; version <= 5; version += 1)
      await toggle(owner, dev, version, version % 2 === 1, `c${version}`);

    const first = await list(owner, project.id, '?limit=2');
    await toggle(owner, dev, 6, true, 'late');
    const second = await list(owner, project.id, `?limit=2&cursor=${first.body.meta.nextCursor}`);
    const third = await list(owner, project.id, `?limit=2&cursor=${second.body.meta.nextCursor}`);

    expect(first.body.data.map((e) => e.comment)).toEqual(['c5', 'c4']);
    expect(second.body.data.map((e) => e.comment)).toEqual(['c3', 'c2']);
    expect(third.body.data.map((e) => e.comment)).toEqual(['c1']);
    expect(first.body.meta.nextCursor).toEqual(expect.any(String));
    expect(third.body.meta.nextCursor).toBeNull();
  });

  it('returns a null cursor when the last page is exactly full', async () => {
    const { owner, project, dev } = await setup();
    await toggle(owner, dev, 1, true);
    await toggle(owner, dev, 2, false);

    expect((await list(owner, project.id, '?limit=2')).body.meta.nextCursor).toBeNull();
  });

  it('filters by flag and by environment, keeping flag-level events in every environment', async () => {
    const { owner, project, dev, prod } = await setup();
    await createFlagAs(app, owner, project.id, { key: 'other' });
    await toggle(owner, dev, 1, true, 'dev change');
    await toggle(owner, prod, 1, true, 'prod change');
    await api('post', owner, `${flagsUrl(project.id)}/other/archive`).send({
      expectedVersion: 1,
      comment: 'bye',
    });

    const comments = async (query) =>
      (await list(owner, project.id, query)).body.data.map((e) => e.comment).sort();

    expect(await comments('?flagKey=new-checkout')).toEqual(['dev change', 'prod change']);
    expect(await comments('?environment=production')).toEqual(['bye', 'prod change']);
    expect(await comments('?environment=production&flagKey=new-checkout')).toEqual(['prod change']);
    expect(await comments('?flagKey=missing')).toEqual([]);
  });

  it.each([['?limit=101'], ['?limit=0'], ['?cursor=garbage'], ['?cursor='], ['?extra=1']])(
    'rejects the query %s with 400',
    async (query) => {
      const { owner, project } = await setup();

      expectErrorEnvelope(await list(owner, project.id, query), 400, 'VALIDATION_FAILED');
    },
  );

  it("never shows another project's events", async () => {
    const { owner, project, dev } = await setup();
    const other = await createProjectAs(app, owner, 'Other');
    await toggle(owner, dev, 1, true);

    expect((await list(owner, other.project.id)).body.data).toEqual([]);
    expect((await list(owner, project.id)).body.data).toHaveLength(1);
  });

  it('is open to viewers and hidden from non-members', async () => {
    const { project } = await setup();
    const viewer = await signUp(app, 'viewer@example.com');
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(project.id, viewer, 'viewer');

    expect((await list(viewer, project.id)).status).toBe(200);
    expectErrorEnvelope(await list(stranger, project.id), 404, 'NOT_FOUND');
  });

  it('requires sign-in', async () => {
    const { project } = await setup();

    expectErrorEnvelope(await request(app).get(auditUrl(project.id)), 401, 'UNAUTHENTICATED');
  });
});

describe('POST audit/:eventId/revert', () => {
  const rules = [
    {
      description: 'India',
      clauses: [{ attribute: 'country', operator: 'equals', values: ['IN'] }],
      serve: {
        rollout: [
          { variation: 'true', weight: 1000 },
          { variation: 'false', weight: 9000 },
        ],
      },
    },
  ];
  const full = (expectedVersion, overrides = {}) => ({
    expectedVersion,
    enabled: true,
    offVariation: 'false',
    targets: [{ variation: 'true', values: ['ana'] }],
    rules,
    fallthrough: { variation: 'true' },
    ...overrides,
  });

  it('restores the state from before the event as a new version, and audits it as config.reverted', async () => {
    const { owner, project, dev } = await setup();
    await api('put', owner, dev).send(full(1, { comment: 'big change' })); // v1 -> v2
    const before = (await configOf(project.id)).development;
    const [bigChange] = await AuditEvent.find({ projectId: project.id }).lean();
    expect(before.version).toBe(2);

    const res = await api('post', owner, revertUrl(project.id, bigChange._id)).send({
      expectedVersion: 2,
      comment: 'undo',
    });

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ changed: true });
    expect(res.body.data).toMatchObject({
      enabled: false,
      offVariation: 'false',
      targets: [],
      rules: [],
      fallthrough: { variation: 'true' },
      version: 3,
    });
    const stored = (await configOf(project.id)).development;
    expect(stored).toMatchObject({ enabled: false, targets: [], rules: [], version: 3 });
    expect(stored.salt).toBe(before.salt);

    const events = await AuditEvent.find({ projectId: project.id }).sort({ _id: 1 }).lean();
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({
      action: 'config.reverted',
      versionFrom: 2,
      versionTo: 3,
      comment: 'undo',
    });
    expect(String(events[1].revertedEventId)).toBe(String(bigChange._id));
    expect(events[1].after).toEqual(bigChange.before);
    expect(events[1].before).toEqual(bigChange.after);
    expect(events[0]).toEqual(bigChange);
  });

  it('never reduces the version: a revert after other changes still goes forward', async () => {
    const { owner, project, dev } = await setup();
    await toggle(owner, dev, 1, true, 'on');
    await toggle(owner, dev, 2, false, 'off');
    await toggle(owner, dev, 3, true, 'on again');
    const [, , firstOn] = await AuditEvent.find({ projectId: project.id }).sort({ _id: -1 }).lean();

    const res = await api('post', owner, revertUrl(project.id, firstOn._id)).send({
      expectedVersion: 4,
      comment: 'back to off',
    });

    expect(res.body.data).toMatchObject({ enabled: false, version: 5 });
  });

  it('can revert a revert', async () => {
    const { owner, project, dev } = await setup();
    await toggle(owner, dev, 1, true, 'on');
    const [on] = await AuditEvent.find({ projectId: project.id }).lean();
    await api('post', owner, revertUrl(project.id, on._id)).send({
      expectedVersion: 2,
      comment: 'undo',
    });
    const reverted = await AuditEvent.findOne({ action: 'config.reverted' }).lean();

    const res = await api('post', owner, revertUrl(project.id, reverted._id)).send({
      expectedVersion: 3,
      comment: 'redo',
    });

    expect(res.body.data).toMatchObject({ enabled: true, version: 4 });
  });

  it('reports changed:false when the config already matches', async () => {
    const { owner, project, dev } = await setup();
    await toggle(owner, dev, 1, true, 'on');
    await toggle(owner, dev, 2, false, 'off');
    const [, on] = await AuditEvent.find({ projectId: project.id }).sort({ _id: -1 }).lean();
    // The state before "on" is "off", which is where the config is now.

    const res = await api('post', owner, revertUrl(project.id, on._id)).send({
      expectedVersion: 3,
      comment: 'x',
    });

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ changed: false });
    expect(await AuditEvent.countDocuments({ action: 'config.reverted' })).toBe(0);
  });

  it('needs a comment in production (422), and the version to be current (409 with the current config)', async () => {
    const { owner, project, prod } = await setup();
    await toggle(owner, prod, 1, true, 'on');
    const [event] = await AuditEvent.find({ projectId: project.id }).lean();

    expectErrorEnvelope(
      await api('post', owner, revertUrl(project.id, event._id)).send({ expectedVersion: 2 }),
      422,
      'COMMENT_REQUIRED',
    );
    const stale = await api('post', owner, revertUrl(project.id, event._id)).send({
      expectedVersion: 1,
      comment: 'x',
    });

    expectErrorEnvelope(stale, 409, 'VERSION_CONFLICT');
    expect(stale.body.error.current).toMatchObject({
      enabled: true,
      version: 2,
      environmentKey: 'production',
    });
  });

  it("applies to the event's own flag and environment, whatever the URL context", async () => {
    const { owner, project, dev, prod } = await setup();
    await toggle(owner, dev, 1, true, 'dev on');
    await toggle(owner, prod, 1, true, 'prod on');
    const devEvent = await AuditEvent.findOne({ environmentKey: 'development' }).lean();

    await api('post', owner, revertUrl(project.id, devEvent._id)).send({
      expectedVersion: 2,
      comment: 'x',
    });

    const configs = await configOf(project.id);
    expect(configs.development.enabled).toBe(false);
    expect(configs.production.enabled).toBe(true);
  });

  it('returns 422 INVALID_CONFIG when the old state names a variation the flag no longer has', async () => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id, {
      key: 'copy',
      type: 'string',
      variations: [
        { key: 'a', value: 'A' },
        { key: 'b', value: 'B' },
      ],
    });
    const url = configUrl(project.id, 'copy', 'development');
    await api('put', owner, url).send({
      expectedVersion: 1,
      enabled: true,
      offVariation: 'b',
      targets: [],
      rules: [],
      fallthrough: { variation: 'a' },
    });
    await api('put', owner, url).send({
      expectedVersion: 2,
      enabled: true,
      offVariation: 'a',
      targets: [],
      rules: [],
      fallthrough: { variation: 'a' },
    });
    await api('patch', owner, `${flagsUrl(project.id)}/copy`).send({
      expectedVersion: 1,
      comment: 'drop b',
      variations: [
        { key: 'a', value: 'A' },
        { key: 'c', value: 'C' },
      ],
    });
    // The first event's "before" is the initial config (a/a). The second event's "before" uses b.
    const second = (
      await AuditEvent.find({ flagKey: 'copy', action: 'config.updated' }).sort({ _id: 1 }).lean()
    )[1];

    const res = await api('post', owner, revertUrl(project.id, second._id)).send({
      expectedVersion: 3,
      comment: 'x',
    });

    expectErrorEnvelope(res, 422, 'INVALID_CONFIG');
    expect(res.body.error.details[0]).toMatchObject({ path: 'offVariation' });
  });

  it('returns 409 FLAG_ARCHIVED for an archived flag', async () => {
    const { owner, project, dev } = await setup();
    await toggle(owner, dev, 1, true, 'on');
    const [event] = await AuditEvent.find({ projectId: project.id }).lean();
    await api('post', owner, `${flagsUrl(project.id)}/new-checkout/archive`).send({
      expectedVersion: 1,
      comment: 'x',
    });

    expectErrorEnvelope(
      await api('post', owner, revertUrl(project.id, event._id)).send({ expectedVersion: 2 }),
      409,
      'FLAG_ARCHIVED',
    );
  });

  it('returns 422 NOT_REVERTABLE for flag events', async () => {
    const { owner, project } = await setup();
    await api('patch', owner, `${flagsUrl(project.id)}/new-checkout`).send({
      expectedVersion: 1,
      name: 'Renamed',
    });
    const [event] = await AuditEvent.find({ projectId: project.id }).lean();

    const res = await api('post', owner, revertUrl(project.id, event._id)).send({
      expectedVersion: 1,
      comment: 'x',
    });

    expectErrorEnvelope(res, 422, 'NOT_REVERTABLE');
  });

  it("returns 404 for an unknown event and for another project's event", async () => {
    const { owner, project, dev } = await setup();
    const other = await createProjectAs(app, owner, 'Other');
    await toggle(owner, dev, 1, true);
    const [event] = await AuditEvent.find({ projectId: project.id }).lean();

    expectErrorEnvelope(
      await api('post', owner, revertUrl(project.id, '000000000000000000000000')).send({
        expectedVersion: 1,
        comment: 'x',
      }),
      404,
      'NOT_FOUND',
    );
    expectErrorEnvelope(
      await api('post', owner, revertUrl(other.project.id, event._id)).send({
        expectedVersion: 1,
        comment: 'x',
      }),
      404,
      'NOT_FOUND',
    );
  });

  it('returns 400 for a bad id or body, 403 to a viewer, 404 to a non-member', async () => {
    const { owner, project, dev } = await setup();
    const viewer = await signUp(app, 'viewer@example.com');
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(project.id, viewer, 'viewer');
    await toggle(owner, dev, 1, true);
    const [event] = await AuditEvent.find({ projectId: project.id }).lean();
    const send = (user, id, payload) => api('post', user, revertUrl(project.id, id)).send(payload);

    expectErrorEnvelope(
      await send(owner, 'not-an-id', { expectedVersion: 1 }),
      400,
      'VALIDATION_FAILED',
    );
    expectErrorEnvelope(await send(owner, event._id, {}), 400, 'VALIDATION_FAILED');
    expectErrorEnvelope(await send(viewer, event._id, { expectedVersion: 2 }), 403, 'FORBIDDEN');
    expectErrorEnvelope(await send(stranger, event._id, { expectedVersion: 2 }), 404, 'NOT_FOUND');
    expect((await configOf(project.id)).development.version).toBe(2);
  });
});
