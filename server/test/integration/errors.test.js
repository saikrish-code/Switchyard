import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';

// None of these paths touch the database, so a stub connection keeps the file fast.
const app = createTestApp({ connection: { readyState: 0 } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('error envelope', () => {
  it('answers an unknown route with a JSON 404 in the SPEC envelope', async () => {
    const res = await request(app).get('/api/v1/nope');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found.',
        details: [],
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('gives each request a fresh UUID request id, ignoring one sent by the client', async () => {
    const first = await request(app).get('/nope').set('X-Request-Id', 'forged');
    const second = await request(app).get('/nope');

    expect(first.body.error.requestId).toMatch(UUID);
    expect(second.body.error.requestId).toMatch(UUID);
    expect(first.body.error.requestId).not.toBe(second.body.error.requestId);
  });

  it('returns 400 VALIDATION_ERROR for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/v1/anything')
      .set('Content-Type', 'application/json')
      .send('{"email": ');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: [] });
  });

  it('returns 413 PAYLOAD_TOO_LARGE for a body over the 16 KB limit', async () => {
    const res = await request(app)
      .post('/api/v1/anything')
      .send({ blob: 'x'.repeat(20 * 1024) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
