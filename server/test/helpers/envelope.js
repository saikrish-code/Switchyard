import { expect } from 'vitest';

/**
 * Asserts the SPEC section 4 error envelope, so each test only states status and code.
 * VERSION_CONFLICT may also carry `current`. Outside production a 500 may also carry `error.stack` (SPEC section 4); nothing else extra is allowed.
 */
export function expectErrorEnvelope(res, status, code) {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/json/);

  const { stack, current, ...error } = res.body.error;
  // VERSION_CONFLICT carries the current state of the thing that changed (SPEC section 6).
  if (current !== undefined) expect(code).toBe('VERSION_CONFLICT');
  if (stack !== undefined) {
    expect(status).toBeGreaterThanOrEqual(500);
    expect(stack).toEqual(expect.any(String));
  }
  expect({ error }).toEqual({
    error: {
      code,
      message: expect.any(String),
      details: expect.any(Array),
      requestId: res.headers['x-request-id'],
    },
  });
  expect(error.requestId).toMatch(/^[0-9a-f-]{36}$/);
}
