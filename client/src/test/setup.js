import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './server.js';

// 'error' makes a forgotten handler fail the test instead of silently hitting the network.
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  // The theme and the chosen environment are remembered in localStorage: one test must not set the other's.
  localStorage.clear();
});
afterAll(() => server.close());
