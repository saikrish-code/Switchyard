import { setupServer } from 'msw/node';

// No default handlers: each test states the API behaviour it depends on.
export const server = setupServer();
