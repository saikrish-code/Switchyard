import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';

const connection = useTestDb();

describe('GET /healthz', () => {
  it('reports ok and db up when MongoDB answers', async () => {
    const res = await request(createTestApp({ connection })).get('/healthz');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns 503 with db down when there is no database connection', async () => {
    const disconnected = { readyState: 0 };

    const res = await request(createTestApp({ connection: disconnected })).get('/healthz');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', db: 'down' });
  });

  it('returns 503 when the ping itself fails', async () => {
    const failing = {
      readyState: 1,
      db: { command: () => Promise.reject(new Error('socket closed')) },
    };

    const res = await request(createTestApp({ connection: failing })).get('/healthz');

    expect(res.status).toBe(503);
    expect(res.body.db).toBe('down');
  });

  it('sets security headers and does not advertise Express', async () => {
    const res = await request(createTestApp({ connection })).get('/healthz');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
