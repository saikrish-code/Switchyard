import express from 'express';
import mongoose from 'mongoose';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/appError.js';
import { createErrorHandler, toAppError } from '../../src/middleware/errorHandler.js';
import { requestLogger } from '../../src/middleware/requestLogger.js';
import { expectErrorEnvelope } from '../helpers/envelope.js';

// A tiny app that throws on demand, so the handler is tested without any real route.
function appThatThrows(error, { exposeStack = false } = {}) {
  const app = express();
  app.use(requestLogger(pino({ level: 'silent' })));
  app.get('/boom', () => {
    throw error;
  });
  app.use(createErrorHandler({ exposeStack }));
  return app;
}

const duplicateKeyError = () =>
  Object.assign(
    new Error('E11000 duplicate key error collection: users dup key: { email: "ana@example.com" }'),
    {
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: 'ana@example.com' },
    },
  );

describe('error handler responses', () => {
  it('renders an AppError in the SPEC envelope with its details', async () => {
    const details = [{ path: 'email', message: 'Invalid email' }];
    const app = appThatThrows(new AppError(409, 'EMAIL_TAKEN', 'Email is taken.', details));

    const res = await request(app).get('/boom');

    expectErrorEnvelope(res, 409, 'EMAIL_TAKEN');
    expect(res.body.error.details).toEqual(details);
  });

  it('maps a Mongo E11000 error to 409 DUPLICATE_KEY naming the field but not the value', async () => {
    const res = await request(appThatThrows(duplicateKeyError())).get('/boom');

    expectErrorEnvelope(res, 409, 'DUPLICATE_KEY');
    expect(res.body.error.details).toEqual([{ path: 'email', message: 'Already exists.' }]);
    expect(JSON.stringify(res.body)).not.toContain('ana@example.com');
  });

  it('maps a Mongoose CastError to 400 INVALID_ID without echoing the value', async () => {
    const castError = new mongoose.Error.CastError('ObjectId', 'not-an-id', '_id');

    const res = await request(appThatThrows(castError)).get('/boom');

    expectErrorEnvelope(res, 400, 'INVALID_ID');
    expect(res.body.error.details).toEqual([{ path: '_id', message: 'Invalid value.' }]);
    expect(JSON.stringify(res.body)).not.toContain('not-an-id');
  });

  it('hides the cause of an unexpected error behind a generic 500', async () => {
    const app = appThatThrows(new Error('connect ECONNREFUSED 10.0.0.5:27017 password=hunter2'));

    const res = await request(app).get('/boom');

    expectErrorEnvelope(res, 500, 'INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|hunter2/);
  });
});

describe('stack traces', () => {
  const failure = () => new Error('boom for stack test');

  it('are included for server errors outside production', async () => {
    const res = await request(appThatThrows(failure(), { exposeStack: true })).get('/boom');

    expect(res.body.error.stack).toContain('boom for stack test');
  });

  it('are never included in production', async () => {
    const res = await request(appThatThrows(failure(), { exposeStack: false })).get('/boom');

    expect(res.body.error).not.toHaveProperty('stack');
    expect(JSON.stringify(res.body)).not.toContain('boom for stack test');
  });

  it('are not added to client errors even outside production', async () => {
    const app = appThatThrows(new AppError(404, 'NOT_FOUND', 'Nope.'), { exposeStack: true });

    const res = await request(app).get('/boom');

    expect(res.body.error).not.toHaveProperty('stack');
  });
});

describe('toAppError', () => {
  it('keeps an AppError unchanged', () => {
    const error = new AppError(404, 'NOT_FOUND', 'x');

    expect(toAppError(error)).toBe(error);
  });

  it('maps an oversized body to 413 PAYLOAD_TOO_LARGE', () => {
    const error = Object.assign(new Error('too large'), { type: 'entity.too.large', status: 413 });

    expect(toAppError(error)).toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
  });

  it('maps a JSON parse failure to 400 INVALID_JSON', () => {
    const error = Object.assign(new SyntaxError('bad'), {
      type: 'entity.parse.failed',
      status: 400,
    });

    expect(toAppError(error)).toMatchObject({ status: 400, code: 'INVALID_JSON' });
  });

  it('maps other exposed 4xx errors to 400 VALIDATION_FAILED', () => {
    const error = Object.assign(new Error('aborted'), { status: 400, expose: true });

    expect(toAppError(error)).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
  });

  it('treats a 4xx without expose as unexpected', () => {
    const error = Object.assign(new Error('internal'), { status: 400, expose: false });

    expect(toAppError(error)).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
  });

  it('gives a duplicate-key error with no keyPattern an empty details list', () => {
    expect(toAppError(Object.assign(new Error('dup'), { code: 11000 })).details).toEqual([]);
  });
});
