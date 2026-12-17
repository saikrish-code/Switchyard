import { createApp } from '../../src/app.js';
import { testConfig } from './config.js';

export function createTestApp({ connection, config = testConfig() }) {
  return createApp({ config, connection });
}
