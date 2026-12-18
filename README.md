# Switchyard

A small, self-hostable feature-flag and gradual-rollout service. Teams define flags per project, target them per environment, ramp
them by percentage, and can see and revert every production change.

- **Live demo:** https://switchyard-eosin.vercel.app (API: https://switchyard-api.vercel.app). The first request after a quiet
  period can take a few seconds while the serverless function starts.
- **Demo account** (created by `npm run seed`): `demo@switchyard.dev` / `demo-password-123`. The password is public by design: use
  it to look around, never for anything real.

![Sign in screen](docs/images/login.png)

| Dashboard | Flag targeting |
| --- | --- |
| ![Dashboard with flag table, per-environment status and recent changes](docs/images/dashboard.png) | ![Targeting editor for a flag with a rule and a default rule](docs/images/targeting.png) |
| **Playground: why a flag answered as it did** | **Rollout simulator** |
| ![Playground showing the step-by-step trace and the bucket bar for a percentage rollout](docs/images/playground.png) | ![Target against actual split, with chi-square and a plain-English verdict](docs/images/simulator.png) |

## The problem

Shipping code and releasing a feature are different events. Without flags, a risky change goes to everyone at once and the only
undo is a redeploy. Switchyard separates the two: code ships dark, a flag turns it on for a few users, then more, and a kill
switch turns it off in one click. Every change is recorded, and any change can be reverted.

## What it does

- **Projects, environments, roles.** A project has `development` and `production`. Members are owner, editor or viewer. Anyone who
  is not a member gets a 404, so project IDs cannot be probed.
- **Flags** of type boolean, string, number or JSON, with tags and a lifecycle (release, experiment, ops, kill-switch). Flags are
  archived, never deleted. Stale ones are flagged.
- **Targeting per environment:** individual targets, ordered rules whose clauses must all match (eleven operators, no regex), and a
  fallthrough. Any of them can serve a fixed variation or a percentage rollout.
- **Deterministic rollouts.** A user's bucket is `fnv1a32(salt:flagKey:targetingKey) % 10000`, so a user stays in the same bucket,
  and raising 10% to 25% only adds users.
- **Safe writes.** Every config write carries the version it was based on. A stale write gets `409 VERSION_CONFLICT` with the
  current config, and the editor offers to reapply the user's edits on top. Production changes require a comment.
- **Audit and revert.** Every write records who, what, before and after, in the same transaction as the change. Revert re-applies an
  event's earlier state as a new, audited change.
- **Playground and simulator.** Try a context against saved config and read, step by step, why each flag answered as it did. Simulate
  a rollout over up to 50,000 synthetic users and compare target against actual with a chi-square test.
- **SDK API.** `GET /sdk/v1/flags` (with ETag and 304) and `POST /sdk/v1/evaluate`, authenticated by a per-environment SDK key that
  is stored hashed and shown once.

## Stack

Node 22.22+ or 24, Express 5, Mongoose, MongoDB (Atlas), Zod · React 18, Vite, React Router, TanStack Query, react-hook-form, Tailwind,
motion, Recharts, lucide-react · Vitest, Supertest, mongodb-memory-server, React Testing Library, MSW, Playwright · Vercel.

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|same origin| C[Client project<br/>static files + rewrites]
  C -->|/api /sdk /healthz| S[Server project<br/>Express as one function]
  SDK[Your app + SDK key] -->|/sdk/v1| S
  S --> M[(MongoDB Atlas<br/>replica set)]
```

The server is layered so dependencies point one way: routes → controllers → services → models, domain and evaluator. The evaluator
is a pure module with no Express, Mongoose or I/O; a lint rule and a test enforce it ([ADR 001](docs/decisions/001-pure-evaluator.md)).

```mermaid
sequenceDiagram
  participant U as Editor
  participant API as Express
  participant DB as MongoDB
  U->>API: PUT config (expectedVersion = 3)
  API->>DB: start transaction
  API->>DB: findOneAndUpdate({_id, version: 3}, {$set, $inc version})
  alt version still 3
    API->>DB: insert auditEvent (same transaction)
    API->>DB: commit
    API-->>U: 200 config (version 4)
  else someone else saved first
    API->>DB: abort
    API-->>U: 409 VERSION_CONFLICT + current config
  end
```

### Folder structure

```text
client/src/   api/ app/ components/ features/ pages/ lib/ test/
server/src/   config/ db/ models/ schemas/ routes/ controllers/ services/ domain/ evaluator/ middleware/ lib/
              app.js (createApp, no listen) · server.js (local dev) · index.js (Vercel handler)
server/test/  unit/ integration/
e2e/          Playwright suite
scripts/      smoke.mjs (live smoke test) · gen-api-doc.mjs
docs/         SPEC.md (source of truth) · API.md · DEPLOY.md · TESTING.md · CODE0_LOG.md · decisions/
```

### Data model

Six collections: `users`, `projects` (members embedded with a role), `environments` (SDK key hash and prefix), `flags`, `flagConfigs`
(one per flag per environment, with `version` and a per-config `salt`) and `auditEvents`. Fields and indexes are in
[SPEC section 3](docs/SPEC.md#3-data-model).

## API

Full reference: [docs/API.md](docs/API.md), generated from the spec.

| Area | Endpoints under `/api/v1` |
| --- | --- |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/logout`, `GET /auth/me` |
| Projects | `GET/POST /projects`, `GET/PATCH /projects/:id`, members `POST/PATCH/DELETE`, `GET /environments`, `POST /environments/:env/sdk-key/rotate` |
| Flags | `GET/POST /projects/:id/flags`, `GET/PATCH /flags/:key`, `POST /flags/:key/archive`, `/restore` |
| Configs | `GET/PUT /flags/:key/configs/:env`, `POST .../toggle` |
| Audit | `GET /projects/:id/audit`, `POST /audit/:eventId/revert` |
| Tools | `POST /projects/:id/playground/evaluate`, `POST /flags/:key/simulate` |
| SDK (Bearer key) | `GET /sdk/v1/flags`, `POST /sdk/v1/evaluate` |
| Health | `GET /healthz` |

Errors always look like `{ "error": { "code", "message", "details": [{ "path", "message" }], "requestId" } }`.

## Run it locally

Needs Node 22.22+ or 24.15+ (the test toolchain requires it; the API alone runs on 20.19+) and a MongoDB **replica set** (Atlas works; a plain `mongod` does not, because of transactions).

```bash
npm install
cp server/.env.example server/.env     # then fill in MONGODB_URI and JWT_SECRET (32+ characters)
npm run seed                            # optional: demo user, project, six flags, audit history
npm run dev                             # API on :4000, client on :5173
```

## Test it

```bash
npm run lint
npm test                 # server and client suites
npm run coverage         # evaluator coverage thresholds
npm run test:e2e         # Playwright, on a fresh in-memory database (see docs/TESTING.md)
npm run build
```

What each layer covers, and a manual QA checklist: [docs/TESTING.md](docs/TESTING.md).

## Deployment

Two Vercel projects (client and server) plus MongoDB Atlas. Steps, environment variables and a smoke test are in
[docs/DEPLOY.md](docs/DEPLOY.md).

## Decisions

- [ADR 001: a pure evaluator](docs/decisions/001-pure-evaluator.md)
- [ADR 002: optimistic concurrency with a conditional update](docs/decisions/002-optimistic-concurrency.md)
- [ADR 003: audit written in the same transaction](docs/decisions/003-transactional-audit.md)
- [ADR 004: the browser reaches the API on the same origin](docs/decisions/004-same-origin-api.md)

Choices the brief left open, and who approved them, are in [SPEC section 12](docs/SPEC.md#12-scope-decisions).

## Prior art

Switchyard is a lean implementation of patterns that [Unleash](https://www.getunleash.io/), [GrowthBook](https://www.growthbook.io/)
and [LaunchDarkly](https://launchdarkly.com/) established: per-environment targeting, hash-based percentage rollouts, SDK keys, audit
trails. It does not try to compete with them. Use one of them for production at scale; read this one to see how the pieces fit
together.

## Known limitations

- No streaming updates: SDKs poll `GET /sdk/v1/flags` (cheap with ETag), they are not pushed changes.
- Single region, and no SSO or invitations: members are added by email and must already have an account.
- No regex operators, by design (ReDoS).
- Rate limits are in memory, so on serverless each warm instance counts separately. They slow password guessing; they are not an
  exact quota.
- Only the targeting key is used for bucketing, and there is no evaluation analytics or published SDK package.
- The cold start of a serverless function adds seconds to the first request after a quiet period; the client says so while it waits.
- CI does not run the Playwright suite yet.

## AI development with Code0

Code0 (the VS Code extension) was used on two planned tasks. Each one has a record in [`.code0/tasks/`](.code0/tasks/), written by
Code0 when the plan was approved, and its commits carry a `Co-authored-by: Code-Zero` trailer. Entries in full:
[docs/CODE0_LOG.md](docs/CODE0_LOG.md).

| Task | Prompt (short) | What Code0 produced | How it was checked |
| --- | --- | --- | --- |
| Server review and seed | Review the whole server against SPEC.md and CLAUDE.md, fix each real issue with a regression test first, add `npm run seed` | Project detail, rename and member endpoints; cleanups (duplicate environment query, stale comments, check order, shutdown handling); tests pinning non-member leaks, mass assignment and stack traces; the seed script and its test (`9880655`) | `npm test -w server`, coverage and lint. The first full run failed on slow in-memory MongoDB startups, fixed in `6184035` (longer launch timeout, at most 4 test workers) |
| Client tests and e2e | RTL + MSW tests for the risky UI, a Playwright suite for seven flows on a fresh seeded database, run everything, fix real bugs, write `docs/TESTING.md` | Component tests (rollout sums to 100%, invalid clauses, production comment, 409 banner, ExplainTrace, login field errors), 8 Playwright tests, `docs/TESTING.md` (`ffc4231`, `6171815`) | Suites re-run after Code0's report: lint, 1,362 server tests, 449 client tests, build, and the 8 e2e tests all passed |

What Code0's run found, in its own report: one real app bug (in `ClauseRow.jsx`, typing a non-number into a number clause with an
empty value list hid the useful "is not a number" message behind "Add at least one value"), fixed in the app. The e2e failures were
wrong tests (a non-exact label, an ambiguous "Environment" label, a step that does not navigate), and the tests were corrected
without weakening any assertion.

### How Code0's output was reviewed

Code0's work was not accepted on its word. After each run it was re-checked in a separate Claude Code session, which re-ran
lint, both test suites, the build and the e2e suite, and compared the numbers with what Code0 reported.

- **Server run:** the full suite failed when run as delivered. Each integration file starts its own in-memory MongoDB replica set,
  and starting many at once on a slow machine missed MongoDB's primary-election window. The fix (commit `6184035`) raised the
  launch timeout to 120 seconds and capped Vitest at 4 workers. No test was weakened.
- **Client and e2e run:** the numbers matched on re-run (8 e2e tests passing). One automated run of the e2e suite later failed on
  Playwright artifact files and a 60-second timeout; it passed 8 of 8 on rerun in 20 seconds, so it is treated as an unproven
  flake rather than an app bug. The server test count had also risen from 1,346 to 1,356 without Code0 adding server tests, which
  was noted and left unexplained.
- **Ownership of the fixes:** where Code0's output had to change, the change was made in the code and its own test, never by
  loosening an assertion.

### Everything else

Scaffolding, auth, the evaluator, flags and configs, the SDK API, the design system, the pages, the polish pass, the Vercel
deployment and the docs were built in Claude Code sessions, guided by [CLAUDE.md](CLAUDE.md) and [docs/SPEC.md](docs/SPEC.md) as the
source of truth. Code0 was used for the server review and seed, and for the client and end-to-end tests described above.

### What this showed

- A review task finds real defects only when it is told what to compare against: pointing Code0 at SPEC.md and CLAUDE.md gave it
  concrete rules (non-member 404s, mass assignment, stack-trace leaks) to turn into tests.
- "All tests pass" from an AI run is a claim to re-run, not a result. The server failure above was invisible in Code0's summary.
- When an AI-written test fails, decide first whether the app or the test is wrong. Code0 found one real app bug and several wrong
  tests, and fixing each at its true cause kept the suite honest.
