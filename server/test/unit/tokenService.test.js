import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { createTokenService } from '../../src/services/tokenService.js';
import { testConfig } from '../helpers/config.js';

const config = testConfig();
const tokens = createTokenService(config);
const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('tokenService', () => {
  it('round-trips a user id', () => {
    expect(tokens.verify(tokens.sign('abc123'))).toBe('abc123');
  });

  it('puts only the user id and timestamps in the token', () => {
    const payload = jwt.decode(tokens.sign('abc123'));

    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'sub']);
    expect(payload.exp - payload.iat).toBe(config.sessionTtlSeconds);
  });

  it.each([[undefined], [''], ['garbage'], ['a.b.c']])('returns null for %j', (token) => {
    expect(tokens.verify(token)).toBeNull();
  });

  it('returns null for a token signed with another secret', () => {
    const forged = jwt.sign({}, 'x'.repeat(40), { subject: 'abc123' });

    expect(tokens.verify(forged)).toBeNull();
  });

  it('returns null for an expired token', () => {
    const expired = jwt.sign({}, config.jwtSecret, { subject: 'abc123', expiresIn: -5 });

    expect(tokens.verify(expired)).toBeNull();
  });

  it('rejects an unsigned token that claims alg "none"', () => {
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: 'abc123' })}.`;

    expect(tokens.verify(unsigned)).toBeNull();
  });

  it('returns null when the token has no subject', () => {
    expect(tokens.verify(jwt.sign({}, config.jwtSecret, { expiresIn: 60 }))).toBeNull();
  });
});
