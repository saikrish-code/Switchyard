import { parseEnv } from '../../src/config/env.js';

// Dummy values for tests only. Nothing here can reach a real service.
const BASE_ENV = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://localhost:27017/switchyard-test',
  JWT_SECRET: 'test-only-secret-0123456789-0123456789',
  BCRYPT_ROUNDS: '4', // the minimum, so hashing stays fast in tests
  RATE_LIMIT_ENABLED: 'false', // rate-limit tests switch it on explicitly
};

export function testConfig(overrides = {}) {
  const result = parseEnv({ ...BASE_ENV, ...overrides });
  if (!result.ok) throw new Error(`Invalid test config: ${result.errors.join('; ')}`);
  return result.config;
}
