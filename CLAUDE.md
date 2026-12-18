# Switchyard

A small, self-hostable feature-flag and gradual-rollout service. Teams define flags per project, target them per
environment, ramp them by percentage, and can see and revert every production change. Built as a MERN take-home for an SDE
intern role, so **correctness, clean structure and tests come before feature count**.

- Behaviour: [docs/SPEC.md](docs/SPEC.md) is the source of truth.
- Reasons behind the main decisions: [docs/decisions/](docs/decisions/).

## Standing rules

1. Read `docs/SPEC.md` before any change. If we change a decision, update `SPEC.md` in the same task.
2. Every backend feature ships with tests. Run them and show the output before saying a task is done.
3. Never finish with failing tests, lint errors, console errors, or TODO stubs.
4. No secrets in the repo. All config comes from env vars validated at startup (fail fast).
5. `server/src/evaluator` must stay pure: no Express, Mongoose, or I/O imports.
6. Small readable functions, consistent naming, comments explain "why" not "what".
7. Commit-sized changes. Say which files changed and why.

Also: anything that adds scope needs the owner's approval first. Record the decision in SPEC section 12.

## Stack

- **Language:** JavaScript (no TypeScript), with JSDoc types on the evaluator and service boundaries
- **Server:** Node 22.22+ or 24 (the API itself needs only 20.19+), Express 5 (ESM), MongoDB Atlas with Mongoose, Zod
- **Client:** React 18, Vite, React Router, TanStack Query, react-hook-form, Tailwind, motion, Recharts, lucide-react
- **Tests:** Vitest, Supertest, mongodb-memory-server (`MongoMemoryReplSet`), React Testing Library, MSW, Playwright

## Folder layout

This is the target structure. Create folders when they are first needed.

```text
client/
  src/
    api/            fetch wrapper (ApiError, 401 handling), query keys and TanStack Query hooks, one file per resource
    app/            providers and view-wide state that is not server data (active environment)
    components/     shared UI used by more than one feature
    features/       auth, projects, flags, targeting, simulator, playground, audit, settings
    pages/          one component per route; composes features, holds no business logic
    test/           MSW handlers and render helpers
server/
  src/
    config/         env parsing and validation; the only place that reads process.env
    db/             connection and transaction helper
    models/         Mongoose schemas and indexes
    schemas/        Zod schemas for body, query and params
    routes/         method, path, middleware and handler wiring
    controllers/    read the validated request, call a service, send the envelope
    services/       business rules, database access, transactions
    domain/         other pure logic: staleness, diff, simulation
    evaluator/      pure evaluate(), operators, bucketing (ADR 001)
    middleware/     auth, membership and role, validation, rate limits, error handler
    lib/            small helpers such as AppError
    app.js          builds the Express app without listening, so Supertest can import it
    server.js       loads env, connects to MongoDB, listens, shuts down cleanly on SIGINT/SIGTERM
  test/
    unit/           evaluator, domain
    integration/    API tests against MongoMemoryReplSet
e2e/                Playwright suite
docs/
  SPEC.md
  decisions/
```

Dependencies point one way: routes, controllers, services, then models, domain and evaluator.

## Commands

npm workspaces, run from the repo root. Keep this table in step with `package.json`.

| Command | Purpose |
| --- | --- |
| `npm install` | install all workspaces |
| `npm run dev` | API and Vite dev server together |
| `npm run seed` | fill the configured database with a demo user, a "Demo Shop" project, 6 flags and audit history (refuses to run in production) |
| `npm test` | all server and client tests |
| `npm test -w server` | server tests only |
| `npm test -w client` | client tests only |
| `npm run test:e2e` | Playwright end-to-end suite (starts its own database, API and dev server; needs ports 4000, 5173, 27118 free) |
| `npm run coverage` | server tests with coverage of `server/src/evaluator` (thresholds: 100% lines, statements and functions) |
| `npm run lint` | ESLint, then a Prettier check (Markdown is excluded: docs are hand-formatted) |
| `npm run format` | Prettier write |
| `npm run build` | production client build |
| `node scripts/smoke.mjs <url>` | register, project, flag and SDK checks against a running deployment |
| `node scripts/gen-api-doc.mjs` | regenerate docs/API.md from SPEC section 4 |

`npm run test:e2e` runs the Playwright suite in `e2e/` against a fresh in-memory database, the API and the Vite dev server,
all started by the command itself. See [docs/TESTING.md](docs/TESTING.md). CI (`.github/workflows/ci.yml`) runs install, lint,
both test suites and the build; it does not run the end-to-end suite yet.

Local setup copies `server/.env.example` to `server/.env`. `MONGODB_URI` must point to a replica set (Atlas works; a
standalone `mongod` does not, because we use transactions).

## Conventions

**General**

- ES modules, named exports, `async/await`. Files are `camelCase.js`, or `PascalCase.jsx` for React components.
- Use the spec's names everywhere: `fallthrough`, `offVariation`, `targetingKey`, `expectedVersion`. No synonyms.

**Server**

- Responses use the envelopes in SPEC section 4. Services throw `AppError(status, code, message, details)`, and only the
  error middleware writes error responses.
- Express 5 forwards rejected promises, so handlers need no `try/catch` wrapper. `req.query` is read-only in Express 5, so
  the validation middleware puts parsed input on `req.validated`.
- Request flow: route, `validate()`, controller (thin: read `req.validated`, call a service, send the envelope), service (rules and
  database access), model. Controllers never touch models.
- Membership is checked before role. Non-members get 404, never 403.
- GET requests never change state, because CSRF protection depends on it (ADR 004).
- Config and flag writes go through the service functions that check `expectedVersion` and write the audit event (ADRs 002,
  003). Never call `save()` on an existing `flagConfig` or `flag`.
- Pass `session` to every query inside a transaction. Transaction callbacks can be retried, so they do only database work.
- Use `.lean()` for reads, and always pass plain objects to the evaluator.
- Never log passwords, cookies, SDK keys or evaluation contexts.

**Client**

- Server data lives in TanStack Query, not in component state or context. Forms use react-hook-form, except the targeting editor, whose nested, reorderable draft lives in a reducer (SPEC section 10).
- Every data view handles loading, empty, error and success.
- Query elements by role or label in tests, not by class or test ID.

**Tests**

- Name tests by behaviour: "returns 409 with the current config when the version is stale".
- Integration tests use the real database layer. Do not mock Mongoose.
- Each endpoint covers success, validation failure, non-member (404) and insufficient role (403) where they apply.
- The evaluator has a test for every operator, reason and error code, plus the hash vectors in SPEC section 5.
