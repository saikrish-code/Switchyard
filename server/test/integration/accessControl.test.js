import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { signUp } from '../helpers/auth.js';
import { useTestDb } from '../helpers/db.js';
import { createFlagAs, setupProject } from '../helpers/flags.js';

const connection = useTestDb();
const app = createTestApp({ connection });

const MISSING_ID = '0'.repeat(24);
const config = {
  expectedVersion: 1,
  enabled: false,
  offVariation: 'false',
  targets: [],
  rules: [],
  fallthrough: { variation: 'true' },
};

// Every endpoint under /projects/:projectId, with a body that passes validation: validation runs
// before membership (SPEC section 4), so only a valid request reaches the membership check.
const FLAG = '/flags/new-checkout';
const PROJECT_ENDPOINTS = [
  ['get', ''],
  ['patch', '', { name: 'X' }],
  ['post', '/members', { email: 'a@example.com', role: 'viewer' }],
  ['patch', `/members/${MISSING_ID}`, { role: 'viewer' }],
  ['delete', `/members/${MISSING_ID}`],
  ['get', '/environments'],
  ['post', '/environments/production/sdk-key/rotate'],
  ['get', '/flags'],
  ['post', '/flags', { key: 'other-flag', name: 'Other', type: 'boolean', lifecycle: 'release' }],
  ['get', FLAG],
  ['patch', FLAG, { expectedVersion: 1, name: 'X' }],
  ['post', `${FLAG}/archive`, { expectedVersion: 1, comment: 'x' }],
  ['post', `${FLAG}/restore`, { expectedVersion: 1, comment: 'x' }],
  ['get', `${FLAG}/configs/development`],
  ['put', `${FLAG}/configs/development`, config],
  ['post', `${FLAG}/configs/development/toggle`, { expectedVersion: 1, enabled: true }],
  [
    'post',
    `${FLAG}/simulate`,
    {
      environmentKey: 'development',
      rollout: [{ variation: 'true', weight: 10000 }],
      sampleSize: 100,
    },
  ],
  ['get', '/audit'],
  ['post', `/audit/${MISSING_ID}/revert`, { expectedVersion: 1 }],
  ['post', '/playground/evaluate', { environmentKey: 'development', context: {} }],
];

describe('a non-member cannot learn that a project exists', () => {
  it.each(PROJECT_ENDPOINTS)('%s /projects/:projectId%s', async (method, path, body) => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id);
    const stranger = await signUp(app, 'stranger@example.com');

    const send = (projectId) => {
      const req = request(app)
        [method](`/api/v1/projects/${projectId}${path}`)
        .set('Cookie', stranger.cookie);
      return body ? req.send(body) : req;
    };
    const real = await send(project.id);
    const missing = await send(MISSING_ID);

    expect(real.status).toBe(404);
    expect(missing.status).toBe(404);
    const { requestId: _a, ...realError } = real.body.error;
    const { requestId: _b, ...missingError } = missing.body.error;
    expect(realError).toEqual(missingError);
  });
});

describe('clients cannot set fields the server owns', () => {
  const owned = {
    version: 99,
    projectId: MISSING_ID,
    createdBy: MISSING_ID,
    updatedBy: MISSING_ID,
  };

  it.each([
    ['post', '', '/projects', { name: 'X', members: [] }],
    ['patch', '', '', { name: 'X', members: [] }],
    ['post', '/members', '', { email: 'a@example.com', role: 'viewer', userId: MISSING_ID }],
    [
      'post',
      '/flags',
      '',
      { key: 'f-two', name: 'F', type: 'boolean', lifecycle: 'ops', ...owned },
    ],
    ['patch', FLAG, '', { expectedVersion: 1, name: 'X', ...owned, archivedAt: null }],
    ['post', `${FLAG}/archive`, '', { expectedVersion: 1, comment: 'x', archivedAt: null }],
    ['put', `${FLAG}/configs/development`, '', { ...config, ...owned, salt: 'mine' }],
    [
      'post',
      `${FLAG}/configs/development/toggle`,
      '',
      { expectedVersion: 1, enabled: true, salt: 'x' },
    ],
    ['post', `/audit/${MISSING_ID}/revert`, '', { expectedVersion: 1, before: {} }],
  ])('%s %s%s rejects server-owned fields with 400', async (method, path, root, body) => {
    const { owner, project } = await setupProject(app);
    await createFlagAs(app, owner, project.id);
    const url = root ? `/api/v1${root}` : `/api/v1/projects/${project.id}${path}`;

    const res = await request(app)[method](url).set('Cookie', owner.cookie).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('rejects an extra field on register', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'a@example.com', password: 'correct horse battery', isAdmin: true });

    expect(res.status).toBe(400);
  });
});
