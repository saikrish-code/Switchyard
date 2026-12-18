// The whole app for the browser tests, started the way a person would run it locally:
//   an empty in-memory MongoDB replica set  ->  seeded like `npm run seed`  ->  the Express API  ->  the Vite dev server.
// Playwright starts this file once and waits for the Vite URL, so everything before it is ready by then.
// Every run starts from a fresh database, and nothing here touches a database the developer owns.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { parseEnv } from '../../server/src/config/env.js';
import { seedDemo } from '../../server/src/seed/demoData.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const API_PORT = 4000;
const DB_PORT = 27118;

const env = {
  NODE_ENV: 'development',
  PORT: String(API_PORT),
  // Not a secret: it only signs cookies for a database that is deleted when this process exits.
  JWT_SECRET: 'e2e-only-signing-key-0123456789-0123456789',
  BCRYPT_ROUNDS: '4',
  // The suite signs in and registers many times from one address.
  RATE_LIMIT_ENABLED: 'false',
};

const children = [];
let replSet;

async function shutdown(code = 0) {
  children.forEach((child) => child.kill());
  await replSet?.stop().catch(() => {});
  process.exit(code);
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());

async function waitFor(url, what) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${what} did not become ready at ${url}`);
}

function start(name, args, extraEnv = {}) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, ...extraEnv },
    // The API writes one JSON line per request to stdout: far too much for a test run. Its errors still show.
    stdio: ['ignore', name === 'api' ? 'ignore' : 'inherit', 'inherit'],
  });
  child.on('exit', (code) => {
    if (code) {
      process.stderr.write(`e2e: ${name} stopped with code ${code}\n`);
      shutdown(1);
    }
  });
  children.push(child);
}

try {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    instanceOpts: [{ port: DB_PORT }],
  });
  const uri = replSet.getUri('switchyard-e2e');

  const parsed = parseEnv({ ...env, MONGODB_URI: uri });
  if (!parsed.ok) throw new Error(`Invalid e2e config: ${parsed.errors.join('; ')}`);
  await mongoose.connect(uri);
  await mongoose.syncIndexes(); // the unique indexes the API relies on, before anything is written
  await seedDemo({ config: parsed.config });
  await mongoose.disconnect();

  start('api', ['server/src/server.js'], { ...env, MONGODB_URI: uri });
  await waitFor(`http://localhost:${API_PORT}/healthz`, 'the API');

  start('vite', ['node_modules/vite/bin/vite.js', 'client', '--strictPort', '--port', '5173'], {
    ...env,
  });
  process.stdout.write('e2e: stack is starting; Playwright waits for http://localhost:5173\n');
} catch (err) {
  process.stderr.write(`e2e: could not start the stack: ${err.message}\n`);
  await shutdown(1);
}
