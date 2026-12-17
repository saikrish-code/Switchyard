import { describe, expect, it, vi } from 'vitest';
import { loadEnv, parseEnv } from '../../src/config/env.js';

const VALID = {
  MONGODB_URI: 'mongodb://localhost:27017/switchyard',
  JWT_SECRET: 'a-secret-that-is-at-least-32-chars-long',
};

describe('parseEnv', () => {
  it('applies defaults when only the required variables are set', () => {
    const result = parseEnv(VALID);

    expect(result.ok).toBe(true);
    expect(result.config).toMatchObject({
      nodeEnv: 'development',
      port: 4000,
      sessionTtlSeconds: 86400,
      rateLimitEnabled: true,
      bcryptRounds: 12,
      trustProxyHops: 0,
      isProduction: false,
    });
  });

  it('coerces numeric strings and treats empty strings as unset', () => {
    const result = parseEnv({ ...VALID, PORT: '8080', TRUST_PROXY_HOPS: '2', BCRYPT_ROUNDS: '' });

    expect(result.config).toMatchObject({ port: 8080, trustProxyHops: 2, bcryptRounds: 12 });
  });

  it('lists every missing required variable at once', () => {
    const result = parseEnv({});

    expect(result.ok).toBe(false);
    expect(result.errors.map((line) => line.split(':')[0])).toEqual(['MONGODB_URI', 'JWT_SECRET']);
  });

  it('rejects a JWT secret shorter than 32 characters', () => {
    const result = parseEnv({ ...VALID, JWT_SECRET: 'too-short' });

    expect(result.errors).toEqual(['JWT_SECRET: must be at least 32 characters']);
  });

  it('rejects a connection string that is not a MongoDB URI', () => {
    const result = parseEnv({ ...VALID, MONGODB_URI: 'postgres://localhost/db' });

    expect(result.errors[0]).toMatch(/^MONGODB_URI: must start with mongodb/);
  });

  it.each([
    ['PORT', '0'],
    ['PORT', '70000'],
    ['PORT', 'abc'],
    ['NODE_ENV', 'staging'],
    ['TRUST_PROXY_HOPS', '-1'],
    ['JWT_EXPIRES_IN', 'forever'],
  ])('rejects %s=%s', (name, value) => {
    const result = parseEnv({ ...VALID, [name]: value });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatch(new RegExp(`^${name}:`));
  });

  it('requires at least 10 bcrypt rounds in production only', () => {
    const production = parseEnv({ ...VALID, NODE_ENV: 'production', BCRYPT_ROUNDS: '8' });
    const development = parseEnv({ ...VALID, NODE_ENV: 'development', BCRYPT_ROUNDS: '8' });

    expect(production.errors).toEqual(['BCRYPT_ROUNDS: must be at least 10 in production']);
    expect(development.ok).toBe(true);
  });

  it('never puts a value in an error message', () => {
    const secretLookingValue = 'super-secret-but-short';
    const result = parseEnv({ ...VALID, JWT_SECRET: secretLookingValue, PORT: 'not-a-port' });

    expect(result.errors.join('\n')).not.toContain(secretLookingValue);
    expect(result.errors.join('\n')).not.toContain('not-a-port');
  });

  it('returns a frozen config', () => {
    expect(Object.isFrozen(parseEnv(VALID).config)).toBe(true);
  });
});

describe('loadEnv', () => {
  it('returns the config when the environment is valid', () => {
    const exit = vi.fn();

    expect(loadEnv({ source: VALID, exit, write: vi.fn() }).port).toBe(4000);
    expect(exit).not.toHaveBeenCalled();
  });

  it('prints a clear message and exits with code 1 when invalid', () => {
    const exit = vi.fn();
    const write = vi.fn();

    loadEnv({ source: {}, exit, write });

    expect(exit).toHaveBeenCalledWith(1);
    expect(write.mock.calls[0][0]).toContain('Invalid environment configuration:');
    expect(write.mock.calls[0][0]).toContain('MONGODB_URI');
    expect(write.mock.calls[0][0]).toContain('JWT_SECRET');
  });
});

describe('session lifetime and rate limiting', () => {
  it.each([
    ['30m', 1800],
    ['24h', 86400],
    ['7d', 604800],
    ['90s', 90],
  ])('turns JWT_EXPIRES_IN=%s into %i seconds', (duration, seconds) => {
    expect(parseEnv({ ...VALID, JWT_EXPIRES_IN: duration }).config.sessionTtlSeconds).toBe(seconds);
  });

  it('rejects a zero-length session', () => {
    expect(parseEnv({ ...VALID, JWT_EXPIRES_IN: '0h' }).errors[0]).toMatch(/^JWT_EXPIRES_IN:/);
  });

  it('reads RATE_LIMIT_ENABLED as a boolean and rejects other words', () => {
    expect(parseEnv({ ...VALID, RATE_LIMIT_ENABLED: 'false' }).config.rateLimitEnabled).toBe(false);
    expect(parseEnv({ ...VALID, RATE_LIMIT_ENABLED: 'yes' }).errors[0]).toMatch(
      /^RATE_LIMIT_ENABLED:/,
    );
  });
});
