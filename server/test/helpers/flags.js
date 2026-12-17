import request from 'supertest';
import { createProjectAs, signUp } from './auth.js';

export const flagsUrl = (projectId) => `/api/v1/projects/${projectId}/flags`;
export const configUrl = (projectId, flagKey, envKey) =>
  `${flagsUrl(projectId)}/${flagKey}/configs/${envKey}`;

/** A signed-in owner with a project that has both environments. */
export async function setupProject(app) {
  const owner = await signUp(app);
  const { project } = await createProjectAs(app, owner);
  return { owner, project };
}

/** Creates a flag through the real API. Defaults to a boolean release flag; `overrides` win. */
export function createFlagAs(app, user, projectId, overrides = {}) {
  return request(app)
    .post(flagsUrl(projectId))
    .set('Cookie', user.cookie)
    .send({
      key: 'new-checkout',
      name: 'New checkout',
      type: 'boolean',
      lifecycle: 'release',
      ...overrides,
    });
}
