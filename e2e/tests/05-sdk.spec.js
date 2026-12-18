import { expect, test } from '@playwright/test';
import { API_ORIGIN, uniqueEmail } from '../support/helpers.js';

// No browser: this is what a backend service does. The dashboard API sets the flag up with a session
// cookie, then the SDK API answers to the environment's key alone.
test('an SDK key evaluates a flag, and a wrong key is refused', async ({ request }) => {
  const registered = await request.post('/api/v1/auth/register', {
    data: { email: uniqueEmail('sdk'), password: 'a-long-password' },
  });
  expect(registered.status()).toBe(201);

  const created = await request.post('/api/v1/projects', { data: { name: 'SDK Co' } });
  const { project, environments } = (await created.json()).data;
  const { sdkKey } = environments.find((environment) => environment.key === 'development');
  const flagBase = `/api/v1/projects/${project.id}/flags`;

  const flag = await request.post(flagBase, {
    data: { key: 'sdk-flag', name: 'SDK flag', type: 'boolean', lifecycle: 'release' },
  });
  expect(flag.status()).toBe(201);

  const sdk = (key) => ({ headers: { Authorization: `Bearer ${key}` } });
  const evaluate = (key, body) =>
    request.post(`${API_ORIGIN}/sdk/v1/evaluate`, { ...sdk(key), data: body });
  const context = { targetingKey: 'user-1' };

  // New flags are disabled, so the off variation is served.
  const off = (await (await evaluate(sdkKey, { context, flagKeys: ['sdk-flag'] })).json()).data;
  expect(off).toEqual([
    expect.objectContaining({ flagKey: 'sdk-flag', value: false, reason: 'DISABLED' }),
  ]);

  // Turn it on, and the same key now gets the default.
  const toggled = await request.post(`${flagBase}/sdk-flag/configs/development/toggle`, {
    data: { expectedVersion: 1, enabled: true },
  });
  expect(toggled.status()).toBe(200);
  const on = (await (await evaluate(sdkKey, { context, flagKeys: ['sdk-flag'] })).json()).data;
  expect(on).toEqual([
    expect.objectContaining({
      flagKey: 'sdk-flag',
      value: true,
      variation: 'true',
      reason: 'DEFAULT',
    }),
  ]);
  expect(on[0]).not.toHaveProperty('trace');

  // The payload for local evaluation carries an ETag, and answers 304 when nothing changed.
  const payload = await request.get(`${API_ORIGIN}/sdk/v1/flags`, sdk(sdkKey));
  expect(payload.status()).toBe(200);
  const etag = payload.headers().etag;
  expect(etag).toBeTruthy();
  const unchanged = await request.get(`${API_ORIGIN}/sdk/v1/flags`, {
    headers: { Authorization: `Bearer ${sdkKey}`, 'If-None-Match': etag },
  });
  expect(unchanged.status()).toBe(304);

  // A key that is wrong, missing, or sent in the query string is turned away the same way.
  const wrong = await evaluate('sy_dev_not-a-real-key', { context });
  expect(wrong.status()).toBe(401);
  expect((await wrong.json()).error.code).toBe('INVALID_SDK_KEY');
  const missing = await request.post(`${API_ORIGIN}/sdk/v1/evaluate`, { data: { context } });
  expect(missing.status()).toBe(401);
  const inQuery = await request.post(`${API_ORIGIN}/sdk/v1/evaluate?key=${sdkKey}`, {
    data: { context },
  });
  expect(inQuery.status()).toBe(401);
});
