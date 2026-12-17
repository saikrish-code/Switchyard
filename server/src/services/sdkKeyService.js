import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const KEY_BYTES = 32; // 256 bits of randomness
const DISPLAY_RANDOM_CHARS = 4; // how much of the random part the stored prefix reveals
const SDK_KEY_PREFIX = { development: 'sy_dev_', production: 'sy_prod_' };

/** SHA-256, hex. A fast hash is fine here: the key has 256 bits of entropy, unlike a password. */
export function hashSdkKey(key) {
  return createHash('sha256').update(key).digest('hex');
}

/**
 * Makes a new key for an environment. The caller must show `sdkKey` once and store only `hash` and `prefix`.
 * @param {'development' | 'production'} environmentKey
 * @returns {{ sdkKey: string, hash: string, prefix: string }}
 */
export function generateSdkKey(environmentKey) {
  const typePrefix = SDK_KEY_PREFIX[environmentKey];
  if (!typePrefix) throw new Error(`No SDK key prefix for environment "${environmentKey}"`);

  const sdkKey = typePrefix + randomBytes(KEY_BYTES).toString('base64url');
  return {
    sdkKey,
    hash: hashSdkKey(sdkKey),
    prefix: sdkKey.slice(0, typePrefix.length + DISPLAY_RANDOM_CHARS),
  };
}

/**
 * Checks a presented key against a stored hash in constant time, so response time does not reveal
 * how many leading characters were right. Never throws: anything malformed is simply "false".
 */
export function verifySdkKey(key, storedHash) {
  if (typeof key !== 'string' || typeof storedHash !== 'string') return false;
  const presented = Buffer.from(hashSdkKey(key), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return presented.length === stored.length && timingSafeEqual(presented, stored);
}

/** Cheap shape check, so obvious garbage never reaches the database. */
export function looksLikeSdkKey(key) {
  return (
    typeof key === 'string' &&
    Object.values(SDK_KEY_PREFIX).some((prefix) => key.startsWith(prefix)) &&
    key.length < 100
  );
}
