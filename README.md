# Switchyard

A small, self-hostable feature-flag and gradual-rollout service. Teams define flags per project, target them per environment, ramp
them by percentage, and can see and revert every production change.

- **Live demo:** https://switchyard-eosin.vercel.app (API: https://switchyard-api.vercel.app). The first request after a quiet
  period can take a few seconds while the serverless function starts.
- **Demo account** (created by `npm run seed`): `demo@switchyard.dev` / `demo-password-123`. The password is public by design: use
  it to look around, never for anything real.

| Dashboard | Flag targeting | Playground trace |
| --- | --- | --- |
| _screenshot placeholder_ | _screenshot placeholder_ | _screenshot placeholder_ |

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

Node 20+, Express 5, Mongoose, MongoDB (Atlas), Zod · React 18, Vite, React Router, TanStack Query, react-hook-form, Tailwind,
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

Needs Node 20+ and a MongoDB **replica set** (Atlas works; a plain `mongod` does not, because of transactions).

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

> **Placeholder: to be written by the project owner** from [docs/CODE0_LOG.md](docs/CODE0_LOG.md), using real sessions only.
> Suggested content: which phases used Code0, the prompts that worked, what it got wrong and how it was caught, and what you
> changed by hand.
