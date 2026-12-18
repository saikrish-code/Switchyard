import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createHandler } from '../../src/index.js';
import { useTestDb } from '../helpers/db.js';

const connection = useTestDb();
const silent = pino({ level: 'silent' });

const ENV = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://localhost:27017/switchyard-test',
  JWT_SECRET: 'test-only-secret-0123456789-0123456789',
  BCRYPT_ROUNDS: '4',
  RATE_LIMIT_ENABLED: 'false',
};

describe('serverless handler (the Vercel entry)', () => {
  it('serves requests, and reuses one connection and one app across them', async () => {
    const connect = vi.fn().mockResolvedValue(connection);
    const handler = createHandler({ source: ENV, connect, logger: silent });

    const first = await request(handler).get('/healthz');
    const second = await request(handler).get('/healthz');
    const api = await request(handler).get('/api/v1/auth/me');

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(api.status).toBe(401); // the real router is mounted, not just the health route
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('answers 503 in the error envelope, without detail, when the database is unreachable, then recovers', async () => {
    const connect = vi
      .fn()
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED secret-host.example:27017'))
      .mockResolvedValue(connection);
    const handler = createHandler({ source: ENV, connect, logger: silent });

    const down = await request(handler).get('/healthz');
    const up = await request(handler).get('/healthz');

    expect(down.status).toBe(503);
    expect(down.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(JSON.stringify(down.body)).not.toContain('secret-host');
    expect(up.status).toBe(200);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('answers 503 and never connects when the environment is invalid', async () => {
    const connect = vi.fn();
    const handler = createHandler({
      source: { ...ENV, JWT_SECRET: 'short' },
      connect,
      logger: silent,
    });

    const res = await request(handler).get('/healthz');

    expect(res.status).toBe(503);
    expect(connect).not.toHaveBeenCalled();
  });
});
