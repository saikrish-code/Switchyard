import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Project } from '../../src/models/Project.js';
import { createTestApp } from '../helpers/app.js';
import { addMember, createProjectAs, signUp } from '../helpers/auth.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';

const connection = useTestDb();
const app = createTestApp({ connection });

const base = (projectId) => `/api/v1/projects/${projectId}`;
const as = (user, method, path) => request(app)[method](path).set('Cookie', user.cookie);

async function setup() {
  const owner = await signUp(app, 'owner@example.com');
  const other = await signUp(app, 'other@example.com');
  const { project } = await createProjectAs(app, owner);
  return { owner, other, projectId: project.id };
}

describe('GET /api/v1/projects/:projectId', () => {
  it('returns the project with its members and emails to any member', async () => {
    const { owner, other, projectId } = await setup();
    await addMember(projectId, other, 'viewer');

    const res = await as(other, 'get', base(projectId));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      id: projectId,
      name: 'Checkout',
      role: 'viewer',
      members: [
        { userId: owner.id, email: 'owner@example.com', role: 'owner' },
        { userId: other.id, email: 'other@example.com', role: 'viewer' },
      ],
      createdAt: expect.any(String),
    });
  });

  it('answers a non-member with 404, like a project that does not exist', async () => {
    const { other, projectId } = await setup();

    const real = await as(other, 'get', base(projectId));
    const missing = await as(other, 'get', base('0'.repeat(24)));

    expectErrorEnvelope(real, 404, 'NOT_FOUND');
    expect(real.body.error.message).toBe(missing.body.error.message);
  });

  it('requires a signed-in user', async () => {
    const { projectId } = await setup();
    expectErrorEnvelope(await request(app).get(base(projectId)), 401, 'UNAUTHENTICATED');
  });

  it('rejects a malformed id with 400', async () => {
    const { owner } = await setup();
    expectErrorEnvelope(await as(owner, 'get', base('nope')), 400, 'VALIDATION_FAILED');
  });
});

describe('PATCH /api/v1/projects/:projectId', () => {
  it('lets an owner rename the project', async () => {
    const { owner, projectId } = await setup();

    const res = await as(owner, 'patch', base(projectId)).send({ name: '  Renamed ' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: projectId, name: 'Renamed', role: 'owner' });
    expect((await Project.findById(projectId).lean()).name).toBe('Renamed');
  });

  it.each(['viewer', 'editor'])('forbids a %s with 403', async (role) => {
    const { other, projectId } = await setup();
    await addMember(projectId, other, role);

    expectErrorEnvelope(
      await as(other, 'patch', base(projectId)).send({ name: 'X' }),
      403,
      'FORBIDDEN',
    );
  });

  it('answers a non-member with 404', async () => {
    const { other, projectId } = await setup();
    expectErrorEnvelope(
      await as(other, 'patch', base(projectId)).send({ name: 'X' }),
      404,
      'NOT_FOUND',
    );
  });

  it.each([
    ['an empty name', { name: '' }],
    ['a missing name', {}],
    ['members', { name: 'X', members: [] }],
  ])('rejects %s with 400', async (_label, body) => {
    const { owner, projectId } = await setup();
    expectErrorEnvelope(
      await as(owner, 'patch', base(projectId)).send(body),
      400,
      'VALIDATION_FAILED',
    );
  });
});

describe('POST /api/v1/projects/:projectId/members', () => {
  it('lets an owner add a registered user with a role', async () => {
    const { owner, other, projectId } = await setup();

    const res = await as(owner, 'post', `${base(projectId)}/members`).send({
      email: ' OTHER@example.com ',
      role: 'editor',
    });

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ userId: other.id, email: 'other@example.com', role: 'editor' });
    expect((await as(other, 'get', base(projectId))).body.data.role).toBe('editor');
  });

  it('answers 404 USER_NOT_FOUND for an email nobody registered', async () => {
    const { owner, projectId } = await setup();
    const res = await as(owner, 'post', `${base(projectId)}/members`).send({
      email: 'ghost@example.com',
      role: 'viewer',
    });
    expectErrorEnvelope(res, 404, 'USER_NOT_FOUND');
  });

  it('answers 409 ALREADY_MEMBER and keeps the existing role', async () => {
    const { owner, other, projectId } = await setup();
    await addMember(projectId, other, 'viewer');

    const res = await as(owner, 'post', `${base(projectId)}/members`).send({
      email: 'other@example.com',
      role: 'owner',
    });

    expectErrorEnvelope(res, 409, 'ALREADY_MEMBER');
    expect((await Project.findById(projectId).lean()).members).toHaveLength(2);
    expect((await as(other, 'get', base(projectId))).body.data.role).toBe('viewer');
  });

  it.each([
    ['an unknown role', { email: 'other@example.com', role: 'admin' }],
    ['a missing role', { email: 'other@example.com' }],
    ['a bad email', { email: 'nope', role: 'viewer' }],
    ['an extra field', { email: 'other@example.com', role: 'viewer', userId: 'x' }],
  ])('rejects %s with 400', async (_label, body) => {
    const { owner, projectId } = await setup();
    expectErrorEnvelope(
      await as(owner, 'post', `${base(projectId)}/members`).send(body),
      400,
      'VALIDATION_FAILED',
    );
  });

  it('forbids an editor and hides the project from a non-member', async () => {
    const { owner, other, projectId } = await setup();
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(projectId, other, 'editor');
    const body = { email: 'stranger@example.com', role: 'viewer' };

    expectErrorEnvelope(
      await as(other, 'post', `${base(projectId)}/members`).send(body),
      403,
      'FORBIDDEN',
    );
    expectErrorEnvelope(
      await as(stranger, 'post', `${base(projectId)}/members`).send(body),
      404,
      'NOT_FOUND',
    );
    expect(owner.id).toBeTruthy();
  });
});

describe('PATCH /api/v1/projects/:projectId/members/:userId', () => {
  it('changes a role and applies it on the next request', async () => {
    const { owner, other, projectId } = await setup();
    await addMember(projectId, other, 'viewer');

    const res = await as(owner, 'patch', `${base(projectId)}/members/${other.id}`).send({
      role: 'editor',
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ userId: other.id, email: 'other@example.com', role: 'editor' });
    expect((await as(other, 'get', base(projectId))).body.data.role).toBe('editor');
  });

  it('answers 404 when the user is not a member', async () => {
    const { owner, other, projectId } = await setup();
    const res = await as(owner, 'patch', `${base(projectId)}/members/${other.id}`).send({
      role: 'editor',
    });
    expectErrorEnvelope(res, 404, 'NOT_FOUND');
  });

  it('refuses to demote the last owner with 409 LAST_OWNER', async () => {
    const { owner, projectId } = await setup();
    const res = await as(owner, 'patch', `${base(projectId)}/members/${owner.id}`).send({
      role: 'viewer',
    });
    expectErrorEnvelope(res, 409, 'LAST_OWNER');
    expect((await Project.findById(projectId).lean()).members[0].role).toBe('owner');
  });

  it('lets an owner demote themselves when another owner exists', async () => {
    const { owner, other, projectId } = await setup();
    await addMember(projectId, other, 'owner');
    const res = await as(owner, 'patch', `${base(projectId)}/members/${owner.id}`).send({
      role: 'viewer',
    });
    expect(res.status).toBe(200);
  });

  it('never leaves a project without an owner when two owners demote each other at once', async () => {
    const { owner, other, projectId } = await setup();
    await addMember(projectId, other, 'owner');

    const results = await Promise.all([
      as(owner, 'patch', `${base(projectId)}/members/${other.id}`).send({ role: 'viewer' }),
      as(other, 'patch', `${base(projectId)}/members/${owner.id}`).send({ role: 'viewer' }),
    ]);

    const stored = await Project.findById(projectId).lean();
    expect(stored.members.filter((member) => member.role === 'owner')).toHaveLength(1);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
  });

  it('rejects an unknown role, forbids an editor, hides from a non-member', async () => {
    const { owner, other, projectId } = await setup();
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(projectId, other, 'editor');
    const url = `${base(projectId)}/members/${other.id}`;

    expectErrorEnvelope(
      await as(owner, 'patch', url).send({ role: 'admin' }),
      400,
      'VALIDATION_FAILED',
    );
    expectErrorEnvelope(await as(other, 'patch', url).send({ role: 'owner' }), 403, 'FORBIDDEN');
    expectErrorEnvelope(await as(stranger, 'patch', url).send({ role: 'owner' }), 404, 'NOT_FOUND');
  });
});

describe('DELETE /api/v1/projects/:projectId/members/:userId', () => {
  it('removes a member, who then gets 404 on the next request', async () => {
    const { owner, other, projectId } = await setup();
    await addMember(projectId, other, 'editor');

    const res = await as(owner, 'delete', `${base(projectId)}/members/${other.id}`);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expectErrorEnvelope(await as(other, 'get', base(projectId)), 404, 'NOT_FOUND');
  });

  it('refuses to remove the last owner with 409 LAST_OWNER', async () => {
    const { owner, projectId } = await setup();
    const res = await as(owner, 'delete', `${base(projectId)}/members/${owner.id}`);
    expectErrorEnvelope(res, 409, 'LAST_OWNER');
  });

  it('answers 404 for a user who is not a member', async () => {
    const { owner, other, projectId } = await setup();
    expectErrorEnvelope(
      await as(owner, 'delete', `${base(projectId)}/members/${other.id}`),
      404,
      'NOT_FOUND',
    );
  });

  it('forbids an editor and hides the project from a non-member', async () => {
    const { owner, other, projectId } = await setup();
    const stranger = await signUp(app, 'stranger@example.com');
    await addMember(projectId, other, 'editor');
    const url = `${base(projectId)}/members/${owner.id}`;

    expectErrorEnvelope(await as(other, 'delete', url), 403, 'FORBIDDEN');
    expectErrorEnvelope(await as(stranger, 'delete', url), 404, 'NOT_FOUND');
  });

  it('rejects a malformed user id with 400', async () => {
    const { owner, projectId } = await setup();
    expectErrorEnvelope(
      await as(owner, 'delete', `${base(projectId)}/members/nope`),
      400,
      'VALIDATION_FAILED',
    );
  });
});
