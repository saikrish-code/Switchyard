import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Environment } from '../../src/models/Environment.js';
import { Project } from '../../src/models/Project.js';
import { createTestApp } from '../helpers/app.js';
import { addMember, createProjectAs, sha256, signUp } from '../helpers/auth.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';

const connection = useTestDb();
const app = createTestApp({ connection });

afterEach(() => vi.restoreAllMocks());

const createProject = (user, body) =>
  request(app).post('/api/v1/projects').set('Cookie', user.cookie).send(body);
const listProjects = (user) => request(app).get('/api/v1/projects').set('Cookie', user.cookie);
const listEnvironments = (user, projectId) =>
  request(app).get(`/api/v1/projects/${projectId}/environments`).set('Cookie', user.cookie);

describe('POST /api/v1/projects', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app).post('/api/v1/projects').send({ name: 'Checkout' });

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });

  it('creates the project and both environments, and returns each SDK key once', async () => {
    const owner = await signUp(app);

    const res = await createProject(owner, { name: 'Checkout' });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.project).toEqual({
      id: expect.any(String),
      name: 'Checkout',
      role: 'owner',
      createdAt: expect.any(String),
    });
    const [development, production] = res.body.data.environments;
    expect(development).toMatchObject({
      key: 'development',
      sdkKey: expect.stringMatching(/^sy_dev_/),
    });
    expect(production).toMatchObject({
      key: 'production',
      sdkKey: expect.stringMatching(/^sy_prod_/),
    });
    expect(development.sdkKeyPrefix).toBe(development.sdkKey.slice(0, 11));
    expect(production.sdkKeyPrefix).toBe(production.sdkKey.slice(0, 12));
  });

  it('makes the creator the only member, as owner', async () => {
    const owner = await signUp(app);

    const { project } = (await createProject(owner, { name: 'Checkout' })).body.data;

    const stored = await Project.findById(project.id).lean();
    expect(stored.members).toEqual([{ userId: expect.anything(), role: 'owner' }]);
    expect(String(stored.members[0].userId)).toBe(owner.id);
  });

  it('stores the SHA-256 hash and a short prefix, never the key', async () => {
    const owner = await signUp(app);
    const { project, environments } = (await createProject(owner, { name: 'Checkout' })).body.data;

    const stored = await Environment.find({ projectId: project.id })
      .select('+sdkKeyHash')
      .sort({ key: 1 })
      .lean();

    expect(stored).toHaveLength(2);
    stored.forEach((doc, index) => {
      const rawKey = environments[index].sdkKey;
      expect(doc.sdkKeyHash).toBe(sha256(rawKey));
      expect(doc.sdkKeyPrefix).toBe(rawKey.slice(0, doc.sdkKeyPrefix.length));
      expect(doc.sdkKeyPrefix.length).toBeLessThan(rawKey.length / 3);
      expect(doc.sdkKeyRotatedAt).toBeInstanceOf(Date);
      expect(JSON.stringify(doc)).not.toContain(rawKey);
    });
  });

  it('gives every environment of every project a different key', async () => {
    const owner = await signUp(app);

    const first = (await createProject(owner, { name: 'One' })).body.data.environments;
    const second = (await createProject(owner, { name: 'Two' })).body.data.environments;

    const keys = [...first, ...second].map((environment) => environment.sdkKey);
    expect(new Set(keys).size).toBe(4);
  });

  it('is atomic: when creating the environments fails, no project remains', async () => {
    const owner = await signUp(app);
    vi.spyOn(Environment, 'create').mockRejectedValueOnce(
      new Error('simulated environment failure'),
    );

    const res = await createProject(owner, { name: 'Doomed' });

    expectErrorEnvelope(res, 500, 'INTERNAL_ERROR');
    expect(await Project.countDocuments()).toBe(0);
    expect(await Environment.countDocuments()).toBe(0);
    // The failed attempt must not break the next one.
    expect((await createProject(owner, { name: 'Fine' })).status).toBe(201);
    expect(await Project.countDocuments()).toBe(1);
  });

  it('is atomic when the database rejects the environments after the project was written', async () => {
    const owner = await signUp(app);
    // A real duplicate-hash violation, raised by MongoDB itself in the middle of the transaction.
    const first = await createProject(owner, { name: 'First' });
    const takenHash = sha256(first.body.data.environments[0].sdkKey);
    vi.spyOn(Environment, 'create').mockImplementationOnce(async (docs, options) => {
      const [development] = docs;
      return Environment.insertMany([{ ...development, sdkKeyHash: takenHash }], options);
    });

    const res = await createProject(owner, { name: 'Second' });

    expectErrorEnvelope(res, 409, 'DUPLICATE_KEY');
    expect(await Project.countDocuments()).toBe(1);
    expect(await Environment.countDocuments()).toBe(2);
  });

  it('trims the name and allows two projects with the same name', async () => {
    const owner = await signUp(app);

    const first = await createProject(owner, { name: '  Checkout  ' });
    const second = await createProject(owner, { name: 'Checkout' });

    expect(first.body.data.project.name).toBe('Checkout');
    expect(second.status).toBe(201);
  });

  it.each([
    ['an empty name', { name: '' }, 'name'],
    ['a blank name', { name: '   ' }, 'name'],
    ['a name over 100 characters', { name: 'x'.repeat(101) }, 'name'],
    ['a missing name', {}, 'name'],
    ['a non-string name', { name: { $ne: null } }, 'name'],
    ['a client-supplied members list', { name: 'X', members: [{ role: 'owner' }] }, 'members'],
  ])('rejects %s with 400 VALIDATION_FAILED', async (_label, body, path) => {
    const owner = await signUp(app);

    const res = await createProject(owner, body);

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details.map((detail) => detail.path)).toContain(path);
    expect(await Project.countDocuments()).toBe(0);
  });
});

describe('GET /api/v1/projects', () => {
  it('requires a signed-in user', async () => {
    expectErrorEnvelope(await request(app).get('/api/v1/projects'), 401, 'UNAUTHENTICATED');
  });

  it('is empty for a user with no projects', async () => {
    const res = await listProjects(await signUp(app));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [] });
  });

  it("lists only the caller's projects, newest first, each with the caller's role", async () => {
    const ana = await signUp(app, 'ana@example.com');
    const bob = await signUp(app, 'bob@example.com');
    const older = await createProjectAs(app, ana, 'Older');
    await createProjectAs(app, ana, 'Newer');
    const bobs = await createProjectAs(app, bob, 'Bobs');
    await addMember(bobs.project.id, ana, 'viewer');

    const res = await listProjects(ana);

    expect(res.body.data.map((p) => [p.name, p.role])).toEqual([
      ['Bobs', 'viewer'],
      ['Newer', 'owner'],
      ['Older', 'owner'],
    ]);
    expect(res.body.data.find((p) => p.name === 'Older').id).toBe(older.project.id);
    expect((await listProjects(bob)).body.data.map((p) => p.name)).toEqual(['Bobs']);
  });

  it('never includes SDK keys, hashes or member lists', async () => {
    const owner = await signUp(app);
    const { environments } = await createProjectAs(app, owner);

    const res = await listProjects(owner);

    const text = JSON.stringify(res.body);
    environments.forEach((environment) => {
      expect(text).not.toContain(environment.sdkKey);
      expect(text).not.toContain(sha256(environment.sdkKey));
    });
    expect(res.body.data[0]).toEqual({
      id: expect.any(String),
      name: 'Checkout',
      role: 'owner',
      createdAt: expect.any(String),
    });
  });
});

describe('GET /api/v1/projects/:projectId/environments', () => {
  it('lists development then production with prefix and rotation time, but never the key', async () => {
    const owner = await signUp(app);
    const { project, environments } = await createProjectAs(app, owner);

    const res = await listEnvironments(owner, project.id);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      {
        id: environments[0].id,
        key: 'development',
        sdkKeyPrefix: environments[0].sdkKeyPrefix,
        sdkKeyRotatedAt: expect.any(String),
      },
      {
        id: environments[1].id,
        key: 'production',
        sdkKeyPrefix: environments[1].sdkKeyPrefix,
        sdkKeyRotatedAt: expect.any(String),
      },
    ]);
    const text = JSON.stringify(res.body);
    environments.forEach(({ sdkKey }) => {
      expect(text).not.toContain(sdkKey);
      expect(text).not.toContain(sha256(sdkKey));
    });
    expect(text).not.toMatch(/sdkKey"|sdkKeyHash/);
  });

  it('is open to a viewer', async () => {
    const owner = await signUp(app, 'owner@example.com');
    const viewer = await signUp(app, 'viewer@example.com');
    const { project } = await createProjectAs(app, owner);
    await addMember(project.id, viewer, 'viewer');

    const res = await listEnvironments(viewer, project.id);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });

  it('only lists the environments of the requested project', async () => {
    const owner = await signUp(app);
    const first = await createProjectAs(app, owner, 'One');
    await createProjectAs(app, owner, 'Two');

    const res = await listEnvironments(owner, first.project.id);

    expect(res.body.data.map((environment) => environment.id).sort()).toEqual(
      first.environments.map((environment) => environment.id).sort(),
    );
  });

  it('answers a non-member with 404, exactly like a project that does not exist', async () => {
    const owner = await signUp(app, 'owner@example.com');
    const stranger = await signUp(app, 'stranger@example.com');
    const { project } = await createProjectAs(app, owner);

    const asStranger = await listEnvironments(stranger, project.id);
    const missing = await listEnvironments(stranger, '0'.repeat(24));

    expectErrorEnvelope(asStranger, 404, 'NOT_FOUND');
    expectErrorEnvelope(missing, 404, 'NOT_FOUND');
    expect(asStranger.body.error.message).toBe(missing.body.error.message);
    expect(asStranger.body.error.details).toEqual(missing.body.error.details);
  });

  it('rejects a malformed project id with 400 before looking anything up', async () => {
    const res = await listEnvironments(await signUp(app), 'not-an-id');

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details[0].path).toBe('params.projectId');
  });

  it('requires a signed-in user', async () => {
    const owner = await signUp(app);
    const { project } = await createProjectAs(app, owner);

    const res = await request(app).get(`/api/v1/projects/${project.id}/environments`);

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });
});
