// End-to-end smoke test against a running deployment: node scripts/smoke.mjs <base-url>
// Uses only the public API, so it works the same on localhost and on the live site. It leaves one
// throwaway user, project and flag behind (names start with "smoke").
import { randomBytes } from 'node:crypto';

const base = (process.argv[2] ?? process.env.BASE_URL ?? '').replace(/\/$/, '');
if (!base) {
  console.error('Usage: node scripts/smoke.mjs <base-url>');
  process.exit(2);
}

const suffix = randomBytes(4).toString('hex');
const email = `smoke-${suffix}@example.com`;
// Generated per run and never printed.
const password = randomBytes(18).toString('base64url');
let cookie = '';
let failures = 0;

async function call(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function step(name, run) {
  try {
    const detail = await run();
    console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`);
    return true;
  } catch (err) {
    failures += 1;
    console.log(`FAIL  ${name}  (${err.message})`);
    return false;
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

let projectId;
let sdkKey;
const flagKey = `smoke-${suffix}`;

await step('GET /healthz', async () => {
  const { status, json } = await call('/healthz');
  expect(status === 200 && json?.db === 'up', `status ${status}, body ${JSON.stringify(json)}`);
});

await step('register', async () => {
  const { status } = await call('/api/v1/auth/register', {
    method: 'POST',
    body: { email, password },
  });
  expect(status === 201, `status ${status}`);
  expect(cookie !== '', 'no session cookie');
});

await step('login', async () => {
  cookie = '';
  const { status } = await call('/api/v1/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  expect(status === 200, `status ${status}`);
  expect(cookie !== '', 'no session cookie');
});

await step('GET /auth/me with the cookie', async () => {
  const { status, json } = await call('/api/v1/auth/me');
  expect(status === 200 && json?.data?.user?.email === email, `status ${status}`);
});

await step('create project (keys shown once)', async () => {
  const { status, json } = await call('/api/v1/projects', {
    method: 'POST',
    body: { name: `Smoke ${suffix}` },
  });
  expect(status === 201, `status ${status}`);
  projectId = json.data.project?.id;
  const development = json.data.environments?.find(
    (environment) => environment.key === 'development',
  );
  sdkKey = development?.sdkKey;
  expect(projectId && sdkKey, 'missing project id or development SDK key');
  return `${json.data.environments.length} environments`;
});

await step('create flag', async () => {
  const { status } = await call(`/api/v1/projects/${projectId}/flags`, {
    method: 'POST',
    body: { key: flagKey, name: 'Smoke flag', type: 'boolean', lifecycle: 'release' },
  });
  expect(status === 201, `status ${status}`);
});

await step('evaluate through the SDK key', async () => {
  const { status, json } = await call('/sdk/v1/evaluate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sdkKey}`, Cookie: '' },
    body: { context: { targetingKey: 'smoke-user' }, flagKeys: [flagKey] },
  });
  expect(status === 200, `status ${status}`);
  const result = json?.data?.[0] ?? json?.data?.results?.[0];
  expect(result?.flagKey === flagKey, `unexpected body ${JSON.stringify(json)}`);
  // The flag exists and is off, so a real answer is DISABLED. ERROR would mean the SDK key and flag do not line up.
  expect(result.reason === 'DISABLED', `reason ${result.reason}`);
  return `${result.reason}`;
});

await step('SDK rejects a wrong key with 401', async () => {
  const { status } = await call('/sdk/v1/flags', {
    headers: { Authorization: 'Bearer sy_dev_not-a-real-key', Cookie: '' },
  });
  expect(status === 401, `status ${status}`);
});

console.log(failures === 0 ? '\nAll smoke checks passed.' : `\n${failures} smoke check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
