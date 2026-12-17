import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../../src/models/User.js';
import { createTestApp } from '../helpers/app.js';
import { testConfig } from '../helpers/config.js';
import { useTestDb } from '../helpers/db.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';

const connection = useTestDb();
const config = testConfig();
const app = createTestApp({ connection, config });

const credentials = { email: 'ana@example.com', password: 'correct horse battery' };
const post = (path, body) => request(app).post(`/api/v1/auth/${path}`).send(body);
const register = (body = credentials) => post('register', body);

const setCookieHeader = (res) =>
  res.headers['set-cookie']?.find((c) => c.startsWith('sy_session='));
// "sy_session=abc; Path=/; ..." -> "sy_session=abc", the part a browser sends back.
const asRequestCookie = (res) => setCookieHeader(res).split(';')[0];

describe('POST /api/v1/auth/register', () => {
  it('creates the account, returns the public user and starts a session', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      data: { user: { id: expect.any(String), email: 'ana@example.com' } },
    });
    expect(setCookieHeader(res)).toBeDefined();
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('never returns or stores the plaintext password', async () => {
    const res = await register();

    const stored = await User.findOne({ email: credentials.email }).select('+passwordHash').lean();
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|correct horse/);
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$04\$/); // bcrypt, at the test cost of 4
    expect(stored.passwordHash).not.toContain('correct horse');
  });

  it('trims and lowercases the email before storing it', async () => {
    const res = await register({ email: '  Ana@Example.COM ', password: credentials.password });

    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('ana@example.com');
  });

  it('sets a cookie that is HttpOnly, SameSite=Lax, path /, with the session lifetime, and not Secure in tests', async () => {
    const cookie = setCookieHeader(await register());

    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; SameSite=Lax/);
    expect(cookie).toMatch(/; Path=\//);
    expect(cookie).toMatch(/; Max-Age=86400/);
    expect(cookie).not.toMatch(/; Secure/);
  });

  it('marks the cookie Secure in production', async () => {
    const productionApp = createTestApp({
      connection,
      config: testConfig({ NODE_ENV: 'production', BCRYPT_ROUNDS: '10' }),
    });

    const res = await request(productionApp).post('/api/v1/auth/register').send(credentials);

    expect(setCookieHeader(res)).toMatch(/; Secure/);
  });

  it('rejects a duplicate email with 409 EMAIL_TAKEN', async () => {
    await register();

    const res = await register();

    expectErrorEnvelope(res, 409, 'EMAIL_TAKEN');
    expect(res.body.error.details).toEqual([{ path: 'email', message: 'Already registered.' }]);
    expect(setCookieHeader(res)).toBeUndefined();
  });

  it('treats a different capitalisation of the same email as a duplicate', async () => {
    await register();

    const res = await register({ email: 'ANA@example.com', password: credentials.password });

    expectErrorEnvelope(res, 409, 'EMAIL_TAKEN');
    expect(await User.countDocuments()).toBe(1);
  });

  it('creates exactly one account when two sign-ups race', async () => {
    const results = await Promise.all([register(), register(), register()]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await User.countDocuments()).toBe(1);
  });

  it('rejects a weak password with 400 VALIDATION_FAILED and does not echo it', async () => {
    const res = await register({ email: credentials.email, password: '1234567' });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([
      { path: 'password', message: 'Password must be at least 8 characters.' },
    ]);
    expect(JSON.stringify(res.body)).not.toContain('1234567');
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects a password longer than 72 bytes, which bcrypt would silently truncate', async () => {
    const res = await register({ email: credentials.email, password: 'é'.repeat(37) }); // 74 bytes

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details[0].path).toBe('password');
  });

  it('accepts a password of exactly 72 bytes', async () => {
    const res = await register({ email: credentials.email, password: 'a'.repeat(72) });

    expect(res.status).toBe(201);
  });

  it('reports every invalid field at once', async () => {
    const res = await register({ email: 'not-an-email', password: 'short' });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details.map((d) => d.path).sort()).toEqual(['email', 'password']);
  });

  it('rejects unknown fields so nobody can smuggle in extra data', async () => {
    const res = await register({ ...credentials, role: 'owner' });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([{ path: 'role', message: 'Unknown field.' }]);
  });

  it('rejects MongoDB operators in place of an email string', async () => {
    const res = await register({ email: { $ne: null }, password: credentials.password });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details[0].path).toBe('email');
  });

  it('rejects a request without a JSON body', async () => {
    const res = await request(app).post('/api/v1/auth/register');

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
  });

  it('rejects malformed JSON with 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"email": "ana@example.com", ');

    expectErrorEnvelope(res, 400, 'INVALID_JSON');
  });
});

describe('POST /api/v1/auth/login', () => {
  it('returns the user and sets the session cookie for correct credentials', async () => {
    await register();

    const res = await post('login', credentials);

    expect(res.status).toBe(200);
    expect(res.body.data.user).toEqual({ id: expect.any(String), email: 'ana@example.com' });
    expect(setCookieHeader(res)).toMatch(/; HttpOnly/);
  });

  it('matches the email regardless of capitalisation or surrounding spaces', async () => {
    await register();

    const res = await post('login', { email: ' ANA@example.com ', password: credentials.password });

    expect(res.status).toBe(200);
  });

  it('returns 401 INVALID_CREDENTIALS for a wrong password, without a cookie', async () => {
    await register();

    const res = await post('login', { ...credentials, password: 'wrong password!' });

    expectErrorEnvelope(res, 401, 'INVALID_CREDENTIALS');
    expect(setCookieHeader(res)).toBeUndefined();
  });

  it('answers an unknown email exactly like a wrong password', async () => {
    await register();

    const wrongPassword = await post('login', { ...credentials, password: 'wrong password!' });
    const unknownEmail = await post('login', {
      email: 'nobody@example.com',
      password: 'wrong password!',
    });

    expectErrorEnvelope(unknownEmail, 401, 'INVALID_CREDENTIALS');
    expect(unknownEmail.body.error.message).toBe(wrongPassword.body.error.message);
    expect(unknownEmail.body.error.details).toEqual(wrongPassword.body.error.details);
  });

  it('does not mention which part was wrong', async () => {
    const res = await post('login', { email: 'nobody@example.com', password: 'whatever123' });

    expect(res.body.error.message).toBe('Invalid email or password.');
  });

  it('validates the body before touching the database', async () => {
    const res = await post('login', { email: 'ana@example.com' });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details[0].path).toBe('password');
  });

  it('does not apply the registration length rule: a short wrong password is a 401, not a 400', async () => {
    await User.create({
      email: 'legacy@example.com',
      passwordHash: '$2b$04$' + 'a'.repeat(53), // not a real hash: it must simply fail with 401, not 400
    });

    const res = await post('login', { email: 'legacy@example.com', password: 'abc' });

    expectErrorEnvelope(res, 401, 'INVALID_CREDENTIALS');
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns the signed-in user when the session cookie is sent', async () => {
    const cookie = asRequestCookie(await register());

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: { user: { id: expect.any(String), email: 'ana@example.com' } },
    });
  });

  it('works with the cookie from login, not only from register', async () => {
    await register();
    const cookie = asRequestCookie(await post('login', credentials));

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);

    expect(res.status).toBe(200);
  });

  it('returns 401 UNAUTHENTICATED without a cookie', async () => {
    const res = await request(app).get('/api/v1/auth/me');

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });

  it('returns 401 for a garbage token', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', 'sy_session=not-a-jwt');

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });

  it('returns 401 for a token signed with a different secret', async () => {
    const { body } = await register();
    const forged = jwt.sign({}, 'another-secret-that-is-long-enough-0123', {
      subject: body.data.user.id,
    });

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `sy_session=${forged}`);

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });

  it('returns 401 for an expired token', async () => {
    const { body } = await register();
    const expired = jwt.sign({}, config.jwtSecret, { subject: body.data.user.id, expiresIn: -10 });

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `sy_session=${expired}`);

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });

  it('returns 401 once the account no longer exists, even with a valid token', async () => {
    const cookie = asRequestCookie(await register());
    await User.deleteMany({});

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });

  it('returns 401, not a server error, for a token whose subject is not an ObjectId', async () => {
    const odd = jwt.sign({}, config.jwtSecret, { subject: 'not-an-object-id', expiresIn: 60 });

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `sy_session=${odd}`);

    expectErrorEnvelope(res, 401, 'UNAUTHENTICATED');
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('answers 204 and expires the session cookie with the same flags it was set with', async () => {
    const res = await request(app).post('/api/v1/auth/logout');

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    const cookie = setCookieHeader(res);
    expect(cookie).toMatch(/^sy_session=;/);
    expect(cookie).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(cookie).toMatch(/; Path=\//);
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; SameSite=Lax/);
  });

  it('succeeds even when nobody is signed in', async () => {
    const res = await request(app).post('/api/v1/auth/logout');

    expect(res.status).toBe(204);
  });
});
