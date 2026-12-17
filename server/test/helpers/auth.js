import { createHash } from 'node:crypto';
import request from 'supertest';
import { Project } from '../../src/models/Project.js';

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

/** Registers a user through the real API. `cookie` is what a browser would send back. */
export async function signUp(app, email = 'owner@example.com') {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ email, password: 'correct horse battery' });
  return { id: res.body.data.user.id, email, cookie: res.headers['set-cookie'][0].split(';')[0] };
}

/** Creates a project through the real API as `owner`, and returns what the API returned. */
export async function createProjectAs(app, owner, name = 'Checkout') {
  const res = await request(app)
    .post('/api/v1/projects')
    .set('Cookie', owner.cookie)
    .send({ name });
  return res.body.data;
}

/** Adds a member straight to the database, so a test can set up a role without using the members API. */
export async function addMember(projectId, user, role) {
  await Project.updateOne({ _id: projectId }, { $push: { members: { userId: user.id, role } } });
}
