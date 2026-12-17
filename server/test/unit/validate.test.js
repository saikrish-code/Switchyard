import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createErrorHandler } from '../../src/middleware/errorHandler.js';
import { requestLogger } from '../../src/middleware/requestLogger.js';
import { validate } from '../../src/middleware/validate.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';

const schemas = {
  body: z.strictObject({ name: z.string().min(2, 'Name is too short.') }),
  query: z.object({ limit: z.coerce.number().int().max(100).default(20) }),
  params: z.object({ id: z.string().regex(/^[a-z]+$/, 'Id must be letters.') }),
};

function buildApp(routeSchemas) {
  const app = express();
  app.use(requestLogger(pino({ level: 'silent' })));
  app.use(express.json());
  app.post('/items/:id', validate(routeSchemas), (req, res) => res.json(req.validated));
  app.use(createErrorHandler({ exposeStack: false }));
  return app;
}

describe('validate middleware', () => {
  it('passes parsed and coerced values to the handler on req.validated', async () => {
    const res = await request(buildApp(schemas))
      .post('/items/abc?limit=5')
      .send({ name: 'Widget' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      body: { name: 'Widget' },
      query: { limit: 5 },
      params: { id: 'abc' },
    });
  });

  it('applies schema defaults and strips nothing it was not asked to', async () => {
    const res = await request(buildApp({ query: schemas.query }))
      .post('/items/abc')
      .send({});

    expect(res.body).toEqual({ query: { limit: 20 } });
  });

  it('answers 400 VALIDATION_FAILED with one path-level detail per problem across body, query and params', async () => {
    const res = await request(buildApp(schemas)).post('/items/ABC?limit=500').send({ name: 'x' });

    expectErrorEnvelope(res, 400, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        { path: 'name', message: 'Name is too short.' },
        { path: 'query.limit', message: expect.any(String) },
        { path: 'params.id', message: 'Id must be letters.' },
      ]),
    );
    expect(res.body.error.details).toHaveLength(3);
  });

  it('reports each unknown body field separately', async () => {
    const res = await request(buildApp(schemas))
      .post('/items/abc')
      .send({ name: 'Widget', role: 'owner', admin: true });

    expect(res.body.error.details).toEqual([
      { path: 'role', message: 'Unknown field.' },
      { path: 'admin', message: 'Unknown field.' },
    ]);
  });

  it('uses nested dotted paths for body fields', async () => {
    const nested = { body: z.object({ rules: z.array(z.object({ id: z.string() })) }) };

    const res = await request(buildApp(nested))
      .post('/items/abc')
      .send({ rules: [{ id: 5 }] });

    expect(res.body.error.details[0].path).toBe('rules.0.id');
  });

  it('rejects a missing body with a root-level detail', async () => {
    const res = await request(buildApp(schemas)).post('/items/abc');

    expect(res.body.error.details[0].path).toBe('body');
  });

  it('does not echo the submitted value in messages', async () => {
    const res = await request(buildApp(schemas)).post('/items/abc').send({ name: 12345678 });

    expect(JSON.stringify(res.body)).not.toContain('12345678');
  });
});
