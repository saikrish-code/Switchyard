import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/appError.js';
import { errorHandler, toAppError } from '../../src/middleware/errorHandler.js';
import { requestLogger } from '../../src/middleware/requestLogger.js';

// A tiny app that throws on demand, so the handler is tested without any real route.
function appThatThrows(error) {
  const app = express();
  app.use(requestLogger(pino({ level: 'silent' })));
  app.get('/boom', () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('renders an AppError in the SPEC envelope with its details', async () => {
    const details = [{ path: 'email', message: 'Invalid email' }];
    const app = appThatThrows(new AppError(409, 'EMAIL_TAKEN', 'Email is taken.', details));

    const res = await request(app).get('/boom');

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: {
        code: 'EMAIL_TAKEN',
        message: 'Email is taken.',
        details,
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('hides the cause of an unexpected error behind a generic 500', async () => {
    const app = appThatThrows(new Error('connect ECONNREFUSED 10.0.0.5:27017 password=hunter2'));

    const res = await request(app).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body.error).toMatchObject({ code: 'INTERNAL_ERROR', details: [] });
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|hunter2/);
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

  it('maps other exposed 4xx errors to 400 VALIDATION_ERROR', () => {
    const error = Object.assign(new Error('aborted'), { status: 400, expose: true });

    expect(toAppError(error)).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });

  it('treats a 4xx without expose as unexpected', () => {
    const error = Object.assign(new Error('internal'), { status: 400, expose: false });

    expect(toAppError(error)).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
  });
});
