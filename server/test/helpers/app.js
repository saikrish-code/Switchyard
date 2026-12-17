import pino from 'pino';
import { createApp } from '../../src/app.js';
import { testConfig } from './config.js';

// Always silent: a test that overrides NODE_ENV (for example to production) would otherwise
// switch request logging on and bury the test output.
export function createTestApp({ connection, config = testConfig() }) {
  return createApp({ config, connection, logger: pino({ level: 'silent' }) });
}
