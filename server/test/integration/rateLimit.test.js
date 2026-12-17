import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { testConfig } from '../helpers/config.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';

const connection = useTestDb();

// A fresh app per test gives fresh in-memory counters, so tests cannot affect each other.
const limitedApp = () =>
  createTestApp({ connection, config: testConfig({ RATE_LIMIT_ENABLED: 'true' }) });

const credentials = { email: 'ana@example.com', password: 'correct horse battery' };
const login = (app, body) => request(app).post('/api/v1/auth/login').send(body);
const wrongPasswordFor = (email) => ({ email, password: 'wrong password!' });

describe('auth rate limiting', () => {
  it('is off in the default test config', async () => {
    const app = createTestApp({ connection });

    const statuses = [];
    for (let i = 0; i < 25; i += 1) {
      statuses.push((await login(app, wrongPasswordFor('ana@example.com'))).status);
    }

    expect(new Set(statuses)).toEqual(new Set([401]));
  });

  it('blocks the 21st register or login attempt from one IP with 429 RATE_LIMITED', async () => {
    const app = limitedApp();

    for (let i = 0; i < 20; i += 1) {
      // Different emails each time, so only the per-IP limit can trigger.
      expect((await login(app, wrongPasswordFor(`user${i}@example.com`))).status).toBe(401);
    }
    const blocked = await login(app, wrongPasswordFor('user21@example.com'));

    expectErrorEnvelope(blocked, 429, 'RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts register and login together against the per-IP limit', async () => {
    const app = limitedApp();

    for (let i = 0; i < 20; i += 1) {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ ...credentials, email: `u${i}@example.com` });
    }
    const blocked = await login(app, credentials);

    expectErrorEnvelope(blocked, 429, 'RATE_LIMITED');
  });

  it('blocks the 11th failed login for one email, but not other emails', async () => {
    const app = limitedApp();

    for (let i = 0; i < 10; i += 1) {
      expect((await login(app, wrongPasswordFor('ana@example.com'))).status).toBe(401);
    }
    const blocked = await login(app, wrongPasswordFor('ana@example.com'));
    const otherEmail = await login(app, wrongPasswordFor('bob@example.com'));

    expectErrorEnvelope(blocked, 429, 'RATE_LIMITED');
    expect(otherEmail.status).toBe(401);
  });

  it('applies the per-email limit to the normalised email, so capitals do not bypass it', async () => {
    const app = limitedApp();

    for (let i = 0; i < 10; i += 1) {
      await login(app, wrongPasswordFor(i % 2 ? 'ANA@example.com' : ' ana@example.com'));
    }
    const blocked = await login(app, wrongPasswordFor('Ana@Example.com'));

    expectErrorEnvelope(blocked, 429, 'RATE_LIMITED');
  });

  it('does not count successful logins against the per-email limit', async () => {
    const app = limitedApp();
    await request(app).post('/api/v1/auth/register').send(credentials);

    const statuses = [];
    for (let i = 0; i < 12; i += 1) statuses.push((await login(app, credentials)).status);

    expect(new Set(statuses)).toEqual(new Set([200]));
  });

  it('never limits /me or /logout', async () => {
    const app = limitedApp();

    const statuses = [];
    for (let i = 0; i < 30; i += 1) {
      statuses.push((await request(app).get('/api/v1/auth/me')).status);
      statuses.push((await request(app).post('/api/v1/auth/logout')).status);
    }

    expect(new Set(statuses)).toEqual(new Set([401, 204]));
  });
});
