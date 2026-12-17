import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    // The first run downloads a mongod binary; later runs start in a few seconds.
    hookTimeout: 120_000,
    testTimeout: 20_000,
  },
});
