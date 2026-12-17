import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    // The first run downloads a mongod binary; later runs start in a few seconds.
    hookTimeout: 120_000,
    testTimeout: 20_000,
    // Every integration file starts its own in-memory replica set. Starting a dozen at once on a busy or
    // slow machine makes mongod miss the 30 s primary-election window, so cap the workers.
    maxWorkers: 4,
    coverage: {
      provider: 'v8',
      // The evaluator is the core of the product and has no I/O, so it is held to full coverage.
      include: ['src/evaluator/**/*.js'],
      reporter: ['text'],
      skipFull: false, // list every file, even at 100%
      thresholds: { lines: 100, statements: 100, functions: 100, branches: 95 },
    },
  },
});
