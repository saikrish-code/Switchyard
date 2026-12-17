import { describe, expect, it } from 'vitest';
import {
  generateSdkKey,
  hashSdkKey,
  looksLikeSdkKey,
  verifySdkKey,
} from '../../src/services/sdkKeyService.js';

const base64url = /^[A-Za-z0-9_-]+$/;

describe('generateSdkKey', () => {
  it('uses the sy_dev_ prefix for development and sy_prod_ for production', () => {
    expect(generateSdkKey('development').sdkKey).toMatch(/^sy_dev_/);
    expect(generateSdkKey('production').sdkKey).toMatch(/^sy_prod_/);
  });

  it('encodes 32 random bytes: 43 base64url characters after the prefix', () => {
    const { sdkKey: key } = generateSdkKey('production');

    const random = key.slice('sy_prod_'.length);
    expect(random).toHaveLength(43);
    expect(random).toMatch(base64url);
  });

  it('returns the SHA-256 hex digest of the key as its hash', () => {
    const { sdkKey: key, hash } = generateSdkKey('development');

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashSdkKey(key));
  });

  it('returns a display prefix of the type prefix plus 4 random characters, which is not enough to use the key', () => {
    const { sdkKey: key, prefix } = generateSdkKey('production');

    expect(prefix).toBe(key.slice(0, 'sy_prod_'.length + 4));
    expect(prefix).toHaveLength(12);
    expect(key).not.toBe(prefix);
  });

  it('never repeats a key', () => {
    const keys = new Set(Array.from({ length: 500 }, () => generateSdkKey('production').sdkKey));

    expect(keys.size).toBe(500);
  });

  it('rejects an environment it has no prefix for', () => {
    expect(() => generateSdkKey('staging')).toThrow(/staging/);
  });
});

describe('hashSdkKey', () => {
  it('is deterministic and matches a known SHA-256 vector', () => {
    expect(hashSdkKey('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hashSdkKey('abc')).toBe(hashSdkKey('abc'));
  });

  it('gives different hashes for keys that differ by one character', () => {
    expect(hashSdkKey('sy_dev_aaaa')).not.toBe(hashSdkKey('sy_dev_aaab'));
  });
});

describe('verifySdkKey', () => {
  const { sdkKey: key, hash } = generateSdkKey('production');

  it('accepts the key that produced the hash', () => {
    expect(verifySdkKey(key, hash)).toBe(true);
  });

  it('rejects another key, a truncated key and a key with extra characters', () => {
    expect(verifySdkKey(generateSdkKey('production').sdkKey, hash)).toBe(false);
    expect(verifySdkKey(key.slice(0, -1), hash)).toBe(false);
    expect(verifySdkKey(`${key}x`, hash)).toBe(false);
  });

  it('rejects the hash itself presented as if it were the key', () => {
    expect(verifySdkKey(hash, hash)).toBe(false);
  });

  it.each([[undefined], [null], [42], [{}], [['a']]])(
    'returns false, not an exception, for the key %j',
    (bad) => {
      expect(verifySdkKey(bad, hash)).toBe(false);
    },
  );

  it.each([[undefined], [null], [''], ['not-hex'], ['abcd']])(
    'returns false, not an exception, for the stored hash %j',
    (bad) => {
      expect(verifySdkKey(key, bad)).toBe(false);
    },
  );
});

describe('looksLikeSdkKey', () => {
  it('accepts generated keys and rejects other shapes', () => {
    expect(looksLikeSdkKey(generateSdkKey('development').sdkKey)).toBe(true);
    expect(looksLikeSdkKey('Bearer sy_dev_x')).toBe(false);
    expect(looksLikeSdkKey('sk_live_123')).toBe(false);
    expect(looksLikeSdkKey(undefined)).toBe(false);
    expect(looksLikeSdkKey(`sy_dev_${'a'.repeat(200)}`)).toBe(false);
  });
});
