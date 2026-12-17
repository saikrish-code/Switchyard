import { expect } from 'vitest';

/** Asserts the SPEC section 4 error envelope, so each test only states status and code. */
export function expectErrorEnvelope(res, status, code) {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  expect(res.body).toEqual({
    error: {
      code,
      message: expect.any(String),
      details: expect.any(Array),
      requestId: res.headers['x-request-id'],
    },
  });
  expect(res.body.error.requestId).toMatch(/^[0-9a-f-]{36}$/);
}
