# Switchyard specification

Switchyard is a small, self-hostable feature-flag and gradual-rollout service. This document is the source of truth for
behaviour. If code and this document disagree, one of them is a bug: fix it in the same task.

**How to read the markers**

- `[Dn]` points to a clarification in [section 11](#11-clarifications). The original brief was silent or ambiguous there,
  and the listed reading is what we build.
- `[Qn]` points to a scope decision in [section 12](#12-scope-decisions) that the owner has approved. New scope needs the same
  approval before anyone builds it.

## Contents

1. [Stack](#1-stack)
2. [User workflows](#2-user-workflows)
3. [Data model](#3-data-model)
4. [REST API](#4-rest-api)
5. [Evaluation algorithm](#5-evaluation-algorithm)
6. [Versioned writes, audit and revert](#6-versioned-writes-audit-and-revert)
7. [Stale flags and rollout simulation](#7-stale-flags-and-rollout-simulation)
8. [Validation limits](#8-validation-limits)
9. [Security model](#9-security-model)
10. [UI pages](#10-ui-pages)
11. [Clarifications](#11-clarifications)
12. [Scope decisions](#12-scope-decisions)
13. [Deployment](#13-deployment)

## 1. Stack

| Area | Choice |
| --- | --- |
| Runtime | Node 22.22+ or 24 (tests and tooling; the API alone runs on 20.19+), JavaScript ES modules, JSDoc types on the evaluator and service boundaries `[Q3]` |
| API | Express 5, Zod, Mongoose |
| Database | MongoDB Atlas, or any MongoDB replica set (transactions do not work on a standalone server) |
| Client | React 18, Vite, React Router, TanStack Query, react-hook-form, Tailwind, motion, Recharts, lucide-react |
| Server tests | Vitest, Supertest, mongodb-memory-server (`MongoMemoryReplSet`) |
| Client tests | Vitest, React Testing Library, MSW |
| End to end | Playwright, one suite |
| Hosting | Two Vercel projects from one repository (client, server), MongoDB Atlas `[Q4]` |

Out of scope: a published client SDK package, custom environments, project deletion, flag deletion (flags are archived),
email delivery (invitations, password reset), percentage rollouts by attributes other than the targeting key, and
evaluation analytics.

## 2. User workflows

**W1. Get started.** A visitor registers with email and password and is signed in. They create a project and become its
owner. Switchyard creates the `development` and `production` environments and shows both SDK keys once, with a warning that
they cannot be shown again.

**W2. Create a flag.** An editor opens the project dashboard and creates a flag: key, name, type, variations, tags and
lifecycle. The flag starts disabled in both environments, so creating it changes nothing for users `[D5]`.

**W3. Target and roll out.** On the flag's Targeting tab the editor picks an environment, then edits individual targets,
ordered rules and the fallthrough. Saving sends the version they loaded. In production, a dialog asks for a comment first.

**W4. Resolve a conflict.** Someone else saved first, so the save returns 409 with the current config. The UI keeps the
user's draft, shows what changed on the server, and offers "reload current" or "re-apply my changes on top". It never
overwrites silently.

**W5. Kill switch.** During an incident an editor toggles a flag off in production with a comment. The next SDK request
receives `offVariation`.

**W6. Understand an evaluation.** In the Playground a member enters a context, picks an environment and sees the value,
variation, reason and step-by-step trace for one flag or all flags.

**W7. Check a rollout before shipping it.** On the Simulator tab a member enters weights and a sample size, and sees target
against actual percentages and a chi-square result.

**W8. Review and revert.** A member browses the flag's History tab or the project audit log, opens an event and sees its
diff. An editor can revert a config change, which restores the state from just before that event as a new version.

**W9. Clean up.** A member filters the dashboard to stale flags. An editor removes the flag from their own code, then
archives it here with a comment. Archived flags can be restored, also with a comment.

**W10. Integrate an application.** A backend service sends its SDK key and either polls `GET /sdk/v1/flags` with
`If-None-Match`, or calls `POST /sdk/v1/evaluate` for each context.

**W11. Rotate an SDK key.** An owner rotates an environment's key. The old key stops working immediately and the new one is
shown once `[D9]`. The rotation appears in the audit log.

**W12. Manage members.** An owner adds a registered user by email with a role, changes a member's role, or removes a member.
A project always keeps at least one owner `[Q1]`.

## 3. Data model

All collections have `createdAt` and `updatedAt` unless noted. All IDs are `ObjectId` unless noted.

```mermaid
erDiagram
  USER }o--o{ PROJECT : "member of (embedded role)"
  PROJECT ||--|{ ENVIRONMENT : "has development, production"
  PROJECT ||--o{ FLAG : has
  FLAG ||--|{ FLAG_CONFIG : "one per environment"
  ENVIRONMENT ||--o{ FLAG_CONFIG : scopes
  PROJECT ||--o{ AUDIT_EVENT : records
  FLAG ||--o{ AUDIT_EVENT : "changed by"
```

### users

| Field | Type | Notes |
| --- | --- | --- |
| email | string | required, trimmed and lower-cased before storage |
| passwordHash | string | bcrypt; excluded from queries by default (`select: false`) |

Indexes: `{ email: 1 }` unique.

### projects

| Field | Type | Notes |
| --- | --- | --- |
| name | string | required, 1-100 characters |
| members | `[{ userId, role }]` | role is `owner`, `editor` or `viewer`; at least one owner; embedded because it is always read with the project |

Indexes: `{ "members.userId": 1 }` for "my projects".

### environments

| Field | Type | Notes |
| --- | --- | --- |
| projectId | ObjectId | ref projects |
| key | string | `development` or `production`, fixed set `[D4]` |
| sdkKeyHash | string | SHA-256 hex of the full SDK key |
| sdkKeyPrefix | string | `sy_dev_` or `sy_prod_` plus the first 4 random characters, for recognising a key in the UI |
| sdkKeyRotatedAt | date | set at creation and on rotation |

Indexes: `{ projectId: 1, key: 1 }` unique; `{ sdkKeyHash: 1 }` unique, used to authenticate SDK requests.

### flags

| Field | Type | Notes |
| --- | --- | --- |
| projectId | ObjectId | ref projects |
| key | string | immutable, `^[a-z0-9][a-z0-9._-]{1,63}$` (2-64 characters) |
| name | string | required `[D5]` |
| description | string | optional `[D5]` |
| type | string | `boolean`, `string`, `number` or `json`; immutable |
| variations | `[{ key, value }]` | `value` matches `type`; keys unique in the flag; schema uses `minimize: false` so `{}` survives as a JSON value |
| tags | `[string]` | lower-cased, unique |
| lifecycle | string | `release`, `experiment`, `ops` or `kill-switch` |
| archivedAt | date or null | null means active |
| version | integer | starts at 1, incremented by 1 on every PATCH, archive or restore that changes something; config writes do not touch it `[Q2]` |
| lastConfigChangeAt | date | updated in the same transaction as every config write `[D13]` |
| createdBy | ObjectId | ref users; set by the server on creation, never accepted from the client `[D17]` |

Indexes: `{ projectId: 1, key: 1 }` unique (archived flags keep their key reserved); `{ projectId: 1, tags: 1 }`.

`expectedLifetimeDays` is returned by the API but not stored. It is derived from `lifecycle`, so the two cannot drift:

| lifecycle | expectedLifetimeDays |
| --- | --- |
| release | 40 |
| experiment | 90 |
| ops | 7 |
| kill-switch | null (permanent) |

### flagConfigs

Exactly one per flag per environment, created in the same transaction as the flag.

| Field | Type | Notes |
| --- | --- | --- |
| projectId, flagId, environmentId | ObjectId | refs |
| enabled | boolean | starts `false` |
| offVariation | string | variation key |
| targets | `[{ variation, values: [string] }]` | `values` are targeting keys; a key may appear in only one target |
| rules | `[Rule]` | ordered, first match wins |
| fallthrough | `Serve` | used when nothing else matches |
| salt | string | random 16 bytes as hex; set at creation, read-only through the API `[D6]` |
| version | integer | starts at 1, incremented by 1 on every change |
| updatedBy | ObjectId | ref users |
| updatedAt | date | time of the last change |

```text
Rule   = { id, description, clauses: [Clause], serve: Serve }
Clause = { attribute, operator, values: [string | number | boolean], negate }
Serve  = { variation: <key> }  |  { rollout: [{ variation: <key>, weight: <integer basis points> }] }
```

- `Serve` has exactly one of `variation` or `rollout`.
- Rollout weights are integers from 0 to 10000 that sum to exactly 10000. Each variation appears at most once. Array order
  is preserved because it determines which users move when weights change.
- `rule.id` is a UUID, unique within the config. The server assigns one when the client omits it.

Indexes: `{ flagId: 1, environmentId: 1 }` unique; `{ environmentId: 1 }` for the SDK payload.

### auditEvents

Append-only: there is no update or delete endpoint. Has `createdAt` but no `updatedAt`.

| Field | Type | Notes |
| --- | --- | --- |
| projectId | ObjectId | ref projects |
| environmentId, environmentKey | ObjectId, string | null on flag events, which affect every environment |
| flagId, flagKey | ObjectId, string | null on key rotation; keys are copied so the log reads without joins |
| actor | `{ userId, email }` | email copied at the time of the change |
| action | string | see the table below |
| before, after | object or null | the editable state, see the table below |
| diff | `[{ path, before, after }]` | changed paths, computed by a pure function |
| versionFrom, versionTo | integer or null | config version on config events, flag version on flag events; `versionTo = versionFrom + 1` |
| comment | string or null | required where [section 6](#6-versioned-writes-audit-and-revert) says so |
| revertedEventId | ObjectId or null | set on `config.reverted` |

| action | `before` and `after` contain | Versions | Can be reverted |
| --- | --- | --- | --- |
| `config.updated`, `config.toggled`, `config.reverted` | `enabled`, `offVariation`, `targets`, `rules`, `fallthrough` | config | yes |
| `flag.updated`, `flag.archived`, `flag.restored` | `name`, `description`, `tags`, `lifecycle`, `variations`, `archived` | flag | no |
| `environment.sdk_key_rotated` | null, so no key material (not even the prefix) is stored | null | no |

Creating a flag is not audited, because it starts disabled and the creation date is on the flag. Project and membership
changes are not audited either.

Indexes: `{ projectId: 1, _id: -1 }` for the audit log; `{ flagId: 1, _id: -1 }` for flag history.

## 4. REST API

### Conventions

- Success: `{ "data": ..., "meta"?: ... }`. `204` and `304` have no body.
- Error: `{ "error": { "code", "message", "details": [{ "path", "message" }], "requestId" } }`. `details` is `[]` when there
  is nothing field-specific. `VERSION_CONFLICT` also carries `error.current`, the current config or flag `[D1]`.
- `requestId` is generated per request, logged, and returned in the `X-Request-Id` header on every response.
- `details[].path` names the offending field. Body fields use their plain name (`email`, `rules.0.serve`); query and path
  parameters are prefixed (`query.limit`, `params.flagKey`). Messages never repeat the submitted value.
- Outside production, a 500 also carries `error.stack` to help debugging. Production never sends stack traces or causes.
- Request bodies must be `application/json`. Unknown body fields are rejected.
- Dashboard responses send `Cache-Control: no-store`.

Authentication column: **none**; **cookie** (signed-in user); **viewer / editor / owner** (signed-in project member with at
least that role, where owner > editor > viewer); **SDK key** (`Authorization: Bearer sy_...`).

### Errors that apply widely

These are not repeated in the tables.

| Status | Code | When |
| --- | --- | --- |
| 400 | VALIDATION_FAILED | the body, query or path parameters fail the schema; `details` has one entry per problem |
| 400 | INVALID_JSON | the body is not parseable JSON |
| 400 | IMMUTABLE_FIELD | the body sets a field that can never change after creation (a flag's `key` or `type`); `details` names each field |
| 400 | INVALID_ID | an identifier that MongoDB cannot cast (for example a malformed ObjectId) |
| 401 | UNAUTHENTICATED | cookie missing, invalid or expired (every cookie and role endpoint) |
| 403 | FORBIDDEN | member without the required role |
| 404 | NOT_FOUND | unknown route or resource, **or the caller is not a member of the project** |
| 409 | DUPLICATE_KEY | a unique index rejected the write and no endpoint-specific code applies (for example EMAIL_TAKEN) |
| 413 | PAYLOAD_TOO_LARGE | body exceeds the size limit |
| 429 | RATE_LIMITED | limit exceeded; sends `Retry-After` |
| 500 | INTERNAL_ERROR | unexpected failure; the message is generic and the cause is only logged |

When several errors apply, the first in this order wins, so responses are predictable and testable: rate limit,
authentication, schema validation, membership (404), role (403), resource lookup (404), not revertable (422), archived
(409), comment (422), semantics (422 INVALID_CONFIG, 409 VARIATION_IN_USE), version (409). Two limits run later because of what they are keyed by: the per-key SDK limit runs
after authentication, and the per-email login limit runs after schema validation.

### Auth

| Method and path | Auth | Request body | Success | Specific errors |
| --- | --- | --- | --- | --- |
| POST `/api/v1/auth/register` | none | `{ email, password }` | 201 `{ user: { id, email } }`, sets cookie | 409 EMAIL_TAKEN, 429 RATE_LIMITED |
| POST `/api/v1/auth/login` | none | `{ email, password }` | 200 `{ user }`, sets cookie | 401 INVALID_CREDENTIALS (same response for unknown email and wrong password), 429 RATE_LIMITED |
| POST `/api/v1/auth/logout` | none | - | 204, clears cookie | - |
| GET `/api/v1/auth/me` | cookie | - | 200 `{ user }` | - |

### Projects, members and environments

| Method and path | Auth | Request body | Success | Specific errors |
| --- | --- | --- | --- | --- |
| GET `/api/v1/projects` | cookie | - | 200 `[{ id, name, role, createdAt }]`, only the caller's projects | - |
| POST `/api/v1/projects` | cookie | `{ name }` | 201 `{ project, environments: [{ id, key, sdkKeyPrefix, sdkKey }] }`; plaintext `sdkKey` appears only here | - |
| GET `/api/v1/projects/:projectId` | viewer | - | 200 `{ id, name, role, members: [{ userId, email, role }], createdAt }` | - |
| PATCH `/api/v1/projects/:projectId` | owner | `{ name }` | 200 project | - |
| POST `/api/v1/projects/:projectId/members` | owner | `{ email, role }` | 201 `{ userId, email, role }` | 404 USER_NOT_FOUND, 409 ALREADY_MEMBER |
| PATCH `/api/v1/projects/:projectId/members/:userId` | owner | `{ role }` | 200 `{ userId, email, role }` | 409 LAST_OWNER |
| DELETE `/api/v1/projects/:projectId/members/:userId` | owner | - | 204 | 409 LAST_OWNER |
| GET `/api/v1/projects/:projectId/environments` | viewer | - | 200 `[{ id, key, sdkKeyPrefix, sdkKeyRotatedAt }]` | - |
| POST `/api/v1/projects/:projectId/environments/:envKey/sdk-key/rotate` | owner | - | 200 `{ id, key, sdkKeyPrefix, sdkKey, sdkKeyRotatedAt }`; plaintext appears only here | - |

- Only an already registered user can be added. There are no email invitations.
- The last owner cannot be removed or demoted. The check is part of the update filter (another member must be an owner), so
  two owners demoting each other at the same time cannot leave the project without one.
- Removing a member takes effect on their next request, because membership is read from the database every time.

### Flags

| Method and path | Auth | Request body | Success | Specific errors |
| --- | --- | --- | --- | --- |
| GET `/api/v1/projects/:projectId/flags` | viewer | query: `search`, `tag`, `status=active\|stale\|archived\|all` (default `active`), `page` (default 1), `limit` (default 20, max 100) | 200 `[FlagSummary]`, `meta: { page, limit, total }` | - |
| POST `/api/v1/projects/:projectId/flags` | editor | `{ key, name, description?, type, variations?, tags?, lifecycle }` | 201 flag with both configs | 409 FLAG_KEY_TAKEN |
| GET `/api/v1/projects/:projectId/flags/:flagKey` | viewer | - | 200 flag, with environment summaries and staleness | - |
| PATCH `/api/v1/projects/:projectId/flags/:flagKey` | editor | `{ expectedVersion, comment? }` and any of `{ name, description, tags, lifecycle, variations }` | 200 flag, `meta: { changed }` | 409 VERSION_CONFLICT, 409 FLAG_ARCHIVED, 409 VARIATION_IN_USE, 422 COMMENT_REQUIRED (when `variations` is sent) |
| POST `/api/v1/projects/:projectId/flags/:flagKey/archive` | editor | `{ expectedVersion, comment }` | 200 flag, `meta: { changed }` | 409 VERSION_CONFLICT, 422 COMMENT_REQUIRED |
| POST `/api/v1/projects/:projectId/flags/:flagKey/restore` | editor | `{ expectedVersion, comment }` | 200 flag, `meta: { changed }` | 409 VERSION_CONFLICT, 422 COMMENT_REQUIRED |

- `FlagSummary` is the flag without variation values, plus
  `environments: [{ key, enabled, rolloutPercent, version, updatedAt }]` and `staleness: { stale, reasons: [string] }`.
- `rolloutPercent` is the share of fallthrough traffic served something other than the off variation, from 0 to 100 with two
  decimals. It is `null` when the config is disabled. Targets and rules are exceptions and are not counted `[Q6]`.
- `search` is a case-insensitive substring match on key and name. Input is escaped before it reaches MongoDB. `tag` is an
  exact match. Results are sorted newest first, then by `_id`.
- `status=active` means "not archived", so it includes stale flags. `stale` excludes archived flags.
- `type` and `key` cannot be patched. Sending either is a 400 `IMMUTABLE_FIELD` (the same code even when the value is unchanged), checked before the rest of the body `[D17]`. Every other field the client does not own (`version`, `projectId`, `createdBy`, `archivedAt`) is an unknown field: 400 `VALIDATION_FAILED`. Request schemas are strict allow-lists, never block-lists.
- `variations` in a PATCH replaces the whole array. Boolean variations cannot be changed. Removing or renaming a variation
  that any config references is rejected with `VARIATION_IN_USE`, and `details` lists each reference.

### Configs

| Method and path | Auth | Request body | Success | Specific errors |
| --- | --- | --- | --- | --- |
| GET `/api/v1/projects/:projectId/flags/:flagKey/configs/:envKey` | viewer | - | 200 config | - |
| PUT `/api/v1/projects/:projectId/flags/:flagKey/configs/:envKey` | editor | `{ expectedVersion, enabled, offVariation, targets, rules, fallthrough, comment? }` (full replacement) | 200 config, `meta: { changed }` | 409 VERSION_CONFLICT, 409 FLAG_ARCHIVED, 422 COMMENT_REQUIRED, 422 INVALID_CONFIG |
| POST `/api/v1/projects/:projectId/flags/:flagKey/configs/:envKey/toggle` | editor | `{ expectedVersion, enabled, comment? }` | 200 config, `meta: { changed }` | 409 VERSION_CONFLICT, 409 FLAG_ARCHIVED, 422 COMMENT_REQUIRED |

`toggle` takes the desired `enabled` value instead of flipping the current one, so a retried request cannot undo itself.

### Audit

| Method and path | Auth | Request body | Success | Specific errors |
| --- | --- | --- | --- | --- |
| GET `/api/v1/projects/:projectId/audit` | viewer | query: `flagKey`, `environment`, `cursor`, `limit` (default 20, max 100) | 200 `[AuditEvent]` newest first, `meta: { nextCursor }` (null on the last page) | - |
| POST `/api/v1/projects/:projectId/audit/:eventId/revert` | editor | `{ expectedVersion, comment? }` | 200 config, `meta: { changed }` | 409 VERSION_CONFLICT, 409 FLAG_ARCHIVED, 422 NOT_REVERTABLE, 422 COMMENT_REQUIRED, 422 INVALID_CONFIG |

Filtering by `environment` also returns flag events, because archiving a flag or editing a variation affects every
environment. Hiding them would make the production log incomplete.

The cursor is opaque to clients. It encodes the `_id` of the last event returned.

### Playground and simulation

| Method and path | Auth | Request body | Success | Specific errors |
| --- | --- | --- | --- | --- |
| POST `/api/v1/projects/:projectId/playground/evaluate` | viewer | `{ environmentKey, context, flagKeys? }` | 200 `[{ flagKey, value, variation, reason, errorCode?, trace }]` | - |
| POST `/api/v1/projects/:projectId/flags/:flagKey/simulate` | viewer | `{ environmentKey, rollout: [{ variation, weight }], sampleSize }` | 200 simulation result ([section 7](#rollout-simulation)) | 422 INVALID_CONFIG |

Both are read-only. Playground runs the saved config of the chosen environment, through the same compiled payload the SDK
receives, so the two cannot disagree. A context must be a flat object of strings, numbers, booleans or null, at most 8192 bytes
of JSON (400 otherwise). Simulation takes the rollout in the body, so a user can test weights
before saving them, and uses the saved config's salt so the result matches what production would do.

### SDK API

| Method and path | Auth | Request body | Success | Specific errors |
| --- | --- | --- | --- | --- |
| GET `/sdk/v1/flags` | SDK key | header `If-None-Match` (optional) | 200 compiled payload with `ETag`; 304 when unchanged | 401 INVALID_SDK_KEY |
| POST `/sdk/v1/evaluate` | SDK key | `{ context, flagKeys? }` | 200 `[{ flagKey, value, variation, reason, errorCode? }]` | 401 INVALID_SDK_KEY |

The SDK key alone identifies the project and environment. There is no project ID to send or mismatch.

A compiled config is exactly what `evaluate` needs and nothing else (no descriptions, actors or timestamps):

```json
{
  "data": {
    "environment": "production",
    "flags": [
      {
        "key": "new-checkout",
        "type": "boolean",
        "archived": false,
        "variations": [{ "key": "true", "value": true }, { "key": "false", "value": false }],
        "config": {
          "enabled": true,
          "offVariation": "false",
          "targets": [],
          "rules": [],
          "fallthrough": { "rollout": [{ "variation": "true", "weight": 1000 }, { "variation": "false", "weight": 9000 }] },
          "salt": "9f2c...",
          "version": 7
        }
      }
    ]
  }
}
```

- The ETag is a hash of the whole body, with flags sorted by key and nothing request-specific inside. A hash of config
  versions would miss archive and variation changes. `If-None-Match` uses weak comparison, since proxies may weaken ETags.
- The response sends `Cache-Control: private, no-cache` so shared caches never store it.
- Archived flags stay in the payload with `archived: true`. Otherwise local evaluation would report `FLAG_NOT_FOUND`
  instead of the `DISABLED` result the algorithm requires.
- With `flagKeys` omitted, `evaluate` covers every flag in the project. Unknown keys return 200 with an
  `ERROR / FLAG_NOT_FOUND` entry, so one bad key does not fail the batch.
- A failed SDK key gets `401 INVALID_SDK_KEY` with `WWW-Authenticate: Bearer`, whatever was wrong with it (missing, malformed,
  unknown or rotated), so a caller cannot tell which. The key is accepted only in the `Authorization` header, never in a
  query string or body.
- The compiled payload leaves out rule ids and descriptions, because evaluation does not use them. An edit that cannot change a
  result (a flag's name, description or tags) therefore does not change the ETag. The playground builds the same payload but
  keeps rule descriptions, so its trace can say "Rule 2 (India)".
- SDK responses omit `trace`. It is a debugging aid, and it would expose rule contents to whatever logs the response.
- Results are arrays, not objects keyed by flag, because valid keys such as `constructor` collide with object prototypes.

### Health

| Method and path | Auth | Success | Errors |
| --- | --- | --- | --- |
| GET `/healthz` (root, not under `/api/v1`) | none | 200 `{ "status": "ok", "db": "up" }` when MongoDB answers a ping | 503 `{ "status": "degraded", "db": "down" }` |

`/healthz` is not wrapped in the `{ data }` envelope, so load balancers and uptime checks can read it without parsing. It sends
`Cache-Control: no-store`, is not request-logged, and never reports error details.

## 5. Evaluation algorithm

`evaluate(flag, config, context) -> { value, variation, reason, errorCode?, trace[] }`

The function is pure: same input, same output, no I/O, clock, randomness or mutation of its arguments. It never throws.
See [ADR 001](decisions/001-pure-evaluator.md).

### Context

A context is a flat object. `targetingKey` is an optional string that identifies the subject. Every other property is an
attribute, for example `{ "targetingKey": "user-42", "country": "IN", "age": 31 }`. Clauses can also use `targetingKey` as
an attribute. Attribute names are matched literally (a dot has no special meaning) and only own properties are read, so
`constructor` is simply a missing attribute.

### Steps

Each step appends a human-readable string to `trace`.

| # | Condition | Result | reason | errorCode |
| --- | --- | --- | --- | --- |
| 1 | flag is missing | value and variation `null` | ERROR | FLAG_NOT_FOUND |
| 2 | flag is archived, or `enabled` is false | `offVariation` | DISABLED | - |
| 3 | `targetingKey` is in a target's `values` | that target's variation | TARGETING_MATCH | - |
| 4 | first rule, in order, whose clauses **all** match | the rule's serve | TARGETING_MATCH if fixed, SPLIT if rollout | - |
| 5 | otherwise | the fallthrough serve | DEFAULT if fixed, SPLIT if rollout | - |

- Steps 4 and 5 with a rollout but no usable `targetingKey` (absent, not a string, or empty) return `offVariation` with
  `ERROR / TARGETING_KEY_MISSING`. Evaluation stops there and does not try later rules.
- Step 3 is skipped when there is no usable `targetingKey`.
- If stored data is inconsistent (config missing, a variation key that does not exist, weights that do not reach 10000, a
  rule with no clauses, an unknown operator or a clause value of the wrong type), the
  result is `value: null, variation: null`, `ERROR / INVALID_CONFIG`. Write validation should make this unreachable, but
  the evaluator must not throw `[D7]`.

### Operators

| Operator | Attribute type | Matches when | `values` count |
| --- | --- | --- | --- |
| equals | string, number, boolean | strictly equal to the value | exactly 1 |
| notEquals | string, number, boolean | not strictly equal to the value | exactly 1 |
| in | string, number, boolean | strictly equal to any value | 1-100 |
| notIn | string, number, boolean | strictly equal to none of the values | 1-100 |
| contains, startsWith, endsWith | string | true for any value | 1-100 |
| gt, gte, lt, lte | finite number | comparison with the value is true | exactly 1 |

Clause result, in order `[D8]`:

1. The attribute is missing, null, an object or an array: the clause **does not match**, whatever `operator` and `negate`
   say.
2. The operator does not support the attribute's type (for example `gt` on a string): the clause **does not match**,
   whatever `negate` says.
3. Otherwise compute the operator's result and invert it if `negate` is true.

This is fail-safe: "country is not IN" does not silently include users whose country is unknown. Comparison is strict and
case-sensitive with no coercion, so `"5"` does not equal `5`. There is no regex operator, because user-supplied patterns
would allow ReDoS.

### Rollout bucketing

```text
bucket = fnv1a32(`${salt}:${flagKey}:${targetingKey}`) % 10000      // 0..9999
walk the rollout in order, adding weights; serve the first variation where bucket < cumulative weight
```

- FNV-1a, 32-bit, over UTF-8 bytes. Use `Math.imul` and `>>> 0`, because plain multiplication loses precision above 2^53.
- Reference vectors for unit tests:

| Input | fnv1a32 | bucket |
| --- | --- | --- |
| (empty string) | `0x811c9dc5` | - |
| `a` | `0xe40c292c` | - |
| `foobar` | `0xbf9cf968` | - |
| `s1:new-checkout:user-1` | 630335459 | 5459 |
| `s1:new-checkout:user-2` | 647113078 | 3078 |
| `s1:new-checkout:usér-1` (checks UTF-8) | 196594374 | 4374 |

Consequences worth knowing:

- **Sticky.** The same user gets the same bucket on every request and every server.
- **Ramps are monotonic for the first entry.** Going from 10% to 20% on the first listed variation keeps the original 10%.
  Reordering entries moves users, so the UI keeps the order stable.
- **Environments differ.** Each config has its own salt, so a user can land differently in development and production.
- **Rules in one config share buckets.** A user at bucket 500 is in the first 10% of every rollout in that config. This is
  intended: a user whose attributes change stays in the same slice.

## 6. Versioned writes, audit and revert

### Config writes

Applies to PUT, toggle and revert. See [ADR 002](decisions/002-optimistic-concurrency.md) and
[ADR 003](decisions/003-transactional-audit.md).

1. Validate the request schema, then membership and role. The schema covers everything that can be checked without the
   flag, including weights that sum to 10000 and duplicate target values (400 VALIDATION_FAILED).
2. Start a transaction. Load the environment, flag and current config.
3. Reject if the flag is archived (409 FLAG_ARCHIVED) `[D16]`.
4. If the environment is `production`, reject when the trimmed comment is empty (422 COMMENT_REQUIRED). Development comments
   are optional.
5. Check semantics against the flag: every referenced variation key must exist (422 INVALID_CONFIG) `[D15]`.
6. Reject if `expectedVersion` is not the current version (409 VERSION_CONFLICT with `error.current`).
7. If nothing would change, return 200 with `meta.changed: false`. The version does not move and no event is written
   `[D10]`.
8. `findOneAndUpdate({ _id, version: expectedVersion }, { $set: ..., $inc: { version: 1 } })`. A null result is also a 409.
9. Set `flag.lastConfigChangeAt`, insert the audit event and commit.

If another writer commits between steps 2 and 8, MongoDB fails this transaction with a write conflict. The driver retries
the whole callback, step 6 then sees the new version, and the caller gets a 409. The version filter in step 8 stays because
it keeps the guard inside the write itself, so correctness does not depend on the transaction's isolation level.

Step 9 writes the flag document on purpose. It forces a write conflict between a config save and a concurrent archive or
variation removal, which would otherwise each pass their own checks and leave a config pointing at a missing variation
`[D13]`.

### Revert

Only config events can be reverted (422 NOT_REVERTABLE otherwise). Archiving is undone with restore. `expectedVersion` is the
current config version, not a version from the event.

Revert takes the event's `before` state and runs it through steps 2-9 as a new change with action `config.reverted`.

- It restores the whole state from before that event. Later changes are replaced too, so the UI shows a diff against the
  current config before confirming.
- Salt and version are never rolled back. The version always goes up.
- If the old state references a variation that has since been removed, step 5 returns 422 INVALID_CONFIG.

### Flag writes

PATCH, archive and restore change what every environment serves, production included, so they get the same protection
`[Q2]`. The steps match config writes, with these differences:

- `expectedVersion` is checked against `flag.version`, and `error.current` is the current flag.
- A comment is required for archive, for restore, and for a PATCH that sends `variations`. It is optional for a PATCH of
  name, description, tags or lifecycle only.
- Archived flags reject PATCH (409 FLAG_ARCHIVED). Archiving an archived flag, or restoring an active one, returns 200 with
  `meta.changed: false`.
- The semantic check is `VARIATION_IN_USE`: every config of the flag is read in the transaction.
- The audit event is `flag.updated`, `flag.archived` or `flag.restored`.
- `lastConfigChangeAt` does not move, because no config changed.

Flag and config versions are separate. If config saves raised the flag version, a colleague toggling development would make
someone else's description edit fail.

### SDK key rotation

Replaces the hash and prefix and inserts `environment.sdk_key_rotated` in one transaction. The event records who and when,
never any part of a key.

## 7. Stale flags and rollout simulation

### Stale flags

Staleness is computed when flags are read. A non-archived flag is stale if either condition holds. `kill-switch` flags are
never stale, because serving one value for a long time is their normal state `[D2]`.

| Reason | Condition |
| --- | --- |
| `LIFETIME_EXCEEDED` | more than `expectedLifetimeDays` since `lastConfigChangeAt` (the creation date if never changed) |
| `SINGLE_VARIATION` | every environment always serves the same single variation, and no config has changed for 14 days or more |

"Always serves one variation" is worked out from the config, not from traffic. A disabled config serves `offVariation`. An
enabled config qualifies when every target, rule and fallthrough leads to the same variation, counting a rollout with a
single non-zero weight as fixed. If development always serves `true` and production always serves `false`, the flag is
doing something, so it does not qualify.

`status=stale` filters in application code after loading the project's active flags and configs, then paginates. That keeps
one tested definition of "stale" and is fast enough for hundreds of flags. At thousands it would need a stored field.

### Rollout simulation

Generates `sampleSize` synthetic targeting keys, buckets each with the same code the evaluator uses, and returns:

```json
{
  "sampleSize": 10000,
  "results": [
    { "variation": "true", "targetPercent": 10, "actualPercent": 10.14, "count": 1014 },
    { "variation": "false", "targetPercent": 90, "actualPercent": 89.86, "count": 8986 }
  ],
  "chiSquare": { "statistic": 0.218, "degreesOfFreedom": 1, "criticalValue": 3.841, "withinExpected": true, "reliable": true }
}
```

- `statistic = sum((observed - expected)^2 / expected)` over variations with non-zero weight. Degrees of freedom are the
  number of those variations minus 1. With only one, `chiSquare` is `null`.
- `criticalValue` is for p = 0.05, from a small constant table. A perfectly fair hash still exceeds it about 5% of the
  time, and the UI says so.
- `reliable` is false when any expected count is below 5, where the test is not meaningful.
- Synthetic keys are UUID-shaped strings derived from SHA-256 of the index. They are **not** `user-1, user-2, ...` `[D11]`.
  They are deterministic, so the same request always returns the same answer.

## 8. Validation limits

Limits marked * are from the brief. The others are ours, added because the input would otherwise be unbounded `[D12]`.

| Input | Limit |
| --- | --- |
| Rules per config * | 50 |
| Clauses per rule * | 20, minimum 1 (an empty list would match everyone) |
| Values per clause * | 100, minimum 1 |
| Evaluation context * | 8192 bytes, measured as UTF-8 JSON |
| Simulation sample size * | 50000, minimum 100 |
| Flag key * | `^[a-z0-9][a-z0-9._-]{1,63}$` |
| Rollout weights * | integers 0-10000, sum 10000 |
| Request body, dashboard API | 512 KB |
| Request body, SDK API | 32 KB |
| Individual target values per config | 5000 in total, 256 characters each |
| Clause string value, attribute name | 256 characters, 100 characters |
| Variations per flag | 2-20 |
| Rule description | 200 characters `[D17]` |
| Targets | one target list per variation; a targeting key appears in only one target; rule ids are unique `[D17]` |
| Variation key | `^[a-z0-9][a-z0-9._-]{0,63}$` (one character allowed, so A/B tests can use `a` and `b`) |
| Variation value | string 4096 characters; number finite; json an object or array up to 8192 bytes with no key starting with `$` |
| Tags per flag | 20, each `^[a-z0-9][a-z0-9-]{0,31}$` |
| Project name, flag name, description | 100, 100, 500 characters |
| Comment | 500 characters after trimming |
| `flagKeys` per evaluate request | 100 |
| `search` | 100 characters |
| Email | 254 characters |
| Password | at least 8 characters, at most 72 **bytes** (bcrypt ignores everything past byte 72); no other composition rules |

The dashboard API (`/api/v1`) parses JSON up to 512 KB. The SDK API (`/sdk/v1`) has its own 32 KB parser, and it runs after
SDK authentication, so a caller without a valid key never gets a body parsed.

The body limit is also a data-integrity limit. The per-item limits alone allow 100,000 clause values, about 24 MB, which
is above MongoDB's 16 MB document limit. Audit events store the state twice plus a diff.

## 9. Security model

**Passwords.** bcrypt, cost from `BCRYPT_ROUNDS` (default 12). Login compares against a dummy hash when the email is unknown,
so response time does not reveal whether an account exists. Registration does reveal it (409 EMAIL_TAKEN), which we accept
because hiding it requires email delivery.

**Sessions.** A JWT (HS256, `sub` = user ID only) in a cookie named `sy_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production,
no `Domain`. Default lifetime is 24 hours (`JWT_EXPIRES_IN`), with no refresh token. Logout clears the cookie but cannot
invalidate a copied token before it expires. Roles are read from the database on every request and never stored in the
token, so a role change applies immediately.

**CSRF.** The API is same-origin ([ADR 004](decisions/004-same-origin-api.md)). `SameSite=Lax` keeps the cookie off
cross-site POST, PUT and PATCH requests, every state change uses one of those methods, and bodies must be JSON. CORS is
not enabled.

**Authorisation.** Every project route resolves membership first. Non-members get 404 so project IDs cannot be probed. `[D14]`

| Action | viewer | editor | owner |
| --- | --- | --- | --- |
| Read projects, flags, configs, audit; playground; simulate | yes | yes | yes |
| Create, patch, archive and restore flags | no | yes | yes |
| Write configs and revert, in both environments | no | yes | yes |
| Rename the project, manage members, rotate SDK keys | no | no | yes |

**SDK keys.** 32 random bytes, base64url, with prefix `sy_dev_` or `sy_prod_`. Only the SHA-256 hash is stored. A fast hash is
fine here because the key has 256 bits of entropy, unlike a password. Keys are for server-side use: the compiled payload
contains targeting rules and user identifiers, so a key must never ship in a browser or mobile app.

**Rate limits.** In memory, so they apply per server instance and reset on restart. This is correct because the API runs as
one long-running instance `[Q4]`. Running several, or serverless functions, would need a shared store.

| Scope | Limit | Keyed by |
| --- | --- | --- |
| `/auth/register` and `/auth/login` | 20 per 15 minutes | IP |
| `/auth/login` | 10 failed attempts per 15 minutes; successful logins are not counted | normalised email, so spreading attempts across IPs does not help |
| `/sdk/v1/*` with a valid key | 600 per minute | environment |
| `/sdk/v1/*` with an invalid key | 30 per minute | IP |

`/auth/me` and `/auth/logout` are exempt from the strict limit. The client calls `/auth/me` on every page load, so a normal
user would lock themselves out `[D3]`.

Behind a proxy, `req.ip` is correct only if Express trusts the right number of hops (`TRUST_PROXY_HOPS`). Too few and all
users share one limit. Too many and a client can forge its IP.

**Input.** Every body, query and path parameter goes through Zod before use, which also blocks MongoDB operator injection
such as `{ "email": { "$ne": null } }`.

**Configuration.** All config comes from environment variables, parsed with Zod at startup. The process exits with a list of
the invalid names (never the values) if any check fails.

| Variable | Required | Notes |
| --- | --- | --- |
| NODE_ENV | no | `development` (default), `test` or `production` |
| PORT | no | default 4000 |
| MONGODB_URI | yes | must point to a replica set |
| JWT_SECRET | yes | at least 32 characters |
| JWT_EXPIRES_IN | no | default `24h` |
| BCRYPT_ROUNDS | no | default 12, minimum 10 in production |
| TRUST_PROXY_HOPS | no | default 0; set it for the chosen API host at deployment `[Q4]` |
| RATE_LIMIT_ENABLED | no | `true` (default) or `false`; tests turn it off, nothing else should |

**Logging.** Passwords, cookies, SDK keys and evaluation contexts are never logged.

## 10. UI pages

| Page | Route | Purpose |
| --- | --- | --- |
| Login | `/login` | sign in, then return to the requested page |
| Register | `/register` | create an account |
| Projects | `/projects` | list and create projects; shows new SDK keys once, in a dialog that Escape and clicks outside cannot dismiss |
| ProjectDashboard | `/projects/:projectId` | five summary cards, flag table (per-environment state with rollout percentage, last change, stale badge), search, tag and status filters kept in the URL, pagination, create flag, and a "Recent changes" rail |
| FlagDetail | `/projects/:projectId/flags/:flagKey` | header with metadata, archive and restore (both ask for a comment), plus four tabs |
| - Targeting tab | `?tab=targeting&env=development` | kill switch, individual targets, rules, default rule and off variation for the environment chosen in the header; `?env=` picks it on arrival |
| - Variations tab | `?tab=variations` | view and edit variations (not for boolean flags); saving asks for a comment |
| - History tab | `?tab=history` | this flag's config and flag events with diff and "load more"; revert (with confirmation) on config events |
| - Simulator tab | `?tab=simulator` | weights and sample size, Recharts bar chart of target against actual, chi-square and a plain-words verdict |
| Playground | `/projects/:projectId/playground` | environment, JSON context with presets, all or chosen flags, and an expandable step-by-step trace per result |
| AuditLog | `/projects/:projectId/audit` | project-wide events, flag and environment filters kept in the URL, load more, diffs, revert |
| ProjectSettings | `/projects/:projectId/settings` | rename, environments and key rotation, add, change and remove members (owner only) |
| NotFound | `*` | unknown routes, and projects the user cannot see |

Rules for every page:

- Loading, empty, error and success states are all designed. Errors show the API message and the `requestId`.
- Controls the user's role does not allow are hidden or disabled with a reason. The server still enforces the role.
- Production is visually distinct from development wherever an environment is shown.
- Leaving the Targeting tab, or the page, with unsaved changes asks for confirmation (in-app navigation and closing the browser tab).
- Clause inputs keep the value's type (string, number or boolean), because comparison is strict.
- Forms have labels, dialogs trap focus, everything works by keyboard, and motion respects `prefers-reduced-motion`.

### App shell, data layer and the dashboard

- **Shell.** Every signed-in page sits in one frame: a header, a sidebar with a project switcher, and the page. Signed-out
  visitors are sent to `/login?next=<page>` and come back to it after signing in. `next` must be a path on this site.
- **Environment switcher.** The header chooses the environment the UI is about (development by default, remembered in
  `localStorage`). Whenever production is chosen on a project page there is a 3 px red strip across the top of the window
  and a PRODUCTION badge in the header. The project list is not about an environment, so it shows neither.
- **API client.** `client/src/api/client.js` is the only code that calls `fetch`. It sends the session cookie, parses the
  error envelope into an `ApiError` (`status`, `code`, `message`, `details`, `requestId`, and `current` for a version
  conflict), and turns a network failure or a non-JSON answer into an `ApiError` too. A 401 `UNAUTHENTICATED` ends the session
  in the cache, and the route guard redirects to `/login`. Wrong credentials are also a 401, with another code, and do not.
- **Queries.** One hook per resource in `client/src/api` (`useAuth`, `useProjects`, `useFlags`, `useFlagConfig`, `useAudit`).
  Keys are nested under the project, so a flag write invalidates the list, the totals and every config with one call.
  Lists keep the previous page on screen while the next loads. Signing in or out drops everything cached except the session.
- **Forms.** React Hook Form with a Zod schema that repeats the server's rules, so mistakes show before a request is sent. What
  the server still rejects is shown under the field named by `details[].path`, or above the button when it names none.
- **Summary cards.** Total flags is the number of non-archived flags. On in production counts flags enabled there, partial
  rollouts included. Partial rollouts are enabled in production at less than 100%. Stale uses the API's `staleness`. Changes in
  24h counts audit events in the last 24 hours among the newest 100; it shows "100+" when all 100 are that recent and more exist.
- **Shortcuts.** `/` focuses search and `c` opens Create flag (editors and owners only). Neither fires while typing in a field
  or while a dialog is open.

### Flag detail

- **Environment.** The Targeting and Simulator tabs show the environment chosen in the header, so there is one idea of "the
  environment I am looking at". `?env=development|production` sets it once when the page opens, which makes a link shareable.
- **Kill switch.** On or off is its own request (`POST .../toggle`) and takes effect at once, so it always asks first, and in
  production it also needs a comment. It works while there are unsaved edits and is not part of them.
- **Draft and save.** Edits to targets, rules, the default rule and the off variation go into a draft, kept per environment.
  Nothing is sent until Review & save, which shows the diff and a comment field (required in production). The save is the full
  `PUT` with `expectedVersion` set to the version the draft started from, never the latest the page has seen, so a newer
  version made by someone else cannot be overwritten silently. A sticky bar says there are unsaved changes, with Discard.
- **Conflicts.** On a 409 the page takes the server's current config from the error and shows a banner: who saved, when, and
  their diff against the version the draft started from. *Reload theirs* drops the draft. *Reapply mine on top* rebuilds the draft
  on their version field by field: a field only I changed keeps my value, a field only they changed takes theirs, and a field we
  both changed keeps mine and is named in a notice. Review & save then shows exactly what saving would overwrite. If only the
  on/off switch changed, the draft moves to the newer version without a banner, because the draft cannot touch that field.
- **Validation.** The editor checks a draft with a Zod schema that repeats the server's rules (section 3: operators and value
  counts and types, limits, one list per target key, rollout totals, variation names). Problems appear after the first
  Review & save and then stay live; focus moves to the first. Errors are keyed by the server's `details[].path`
  (`rules.0.clauses.1.values`), so a message from the server lands on the same field as one from the browser.
- **Rollout editor.** Each variation has a slider and a number box. They are linked: changing one rescales the others in
  proportion (largest remainder, whole basis points), so the total is exactly 100%. A stacked bar shows the result. Entries at 0%
  are not sent.
- **Rules.** One card per rule, with clauses (attribute, operator, typed value chips) and a serve (one variation or a
  rollout). Reordering uses move up and down buttons, because order decides which rule wins, and the cards animate into place.
  The editor holds its draft in a reducer rather than React Hook Form: nested lists, reordering and linked sliders fit a reducer.
  The comment dialogs and the Variations form use React Hook Form.
- **History and revert.** Revert shows the diff between the config as it is now and the state before the chosen event, asks for a
  comment in production, and sends the current version. It is disabled for viewers and archived flags.
- **Simulator.** Starts from the environment's current rollout. Runs the server's simulation (nothing is saved) and shows target
  against actual per variation, with the chi-square verdict in words.

### Playground, audit log, settings and the simulator chart

- **Playground.** Chooses an environment (the same one the header shows), a context and either all flags or chosen ones, then
  calls `POST /playground/evaluate`. The context editor checks the text first, with the API's rules (a JSON object, flat values,
  at most 8192 bytes); a `targetingKey` that is not a string is allowed, because the evaluator treats it as missing and the
  trace says so. Presets: internal user, Indian user, no userId.
- **Explaining a result.** Expanding a result draws its trace as steps: a check or cross for the flag state, each target, each
  clause and each rule, a bar that places the user's bucket inside the slice a variation owns, and the final reason badge. The
  trace is the evaluator's own list of sentences, matched by wording in `client/src/features/playground/parseTrace.js`. A line it
  does not recognise still shows, as a plain note. If the evaluator's wording changes, that file and its test change with it.
- **Audit log.** Project-wide events, newest first, filtered by flag and environment (both in the URL), "load more" with the API's
  cursor, the diff of each event, and Revert on config events. The card and the revert dialog are the ones the flag History tab
  uses.
- **Simulator chart.** Target against actual per variation as grouped Recharts bars, with the same numbers in a table (the chart is
  hidden from assistive technology) and a verdict in plain words: looks fair, looks off, too few users, or nothing to compare.
- **Settings.** Rename, the environments with their SDK key prefix, and members. Only owners can change anything; others see the
  page read-only. Rotating a key asks first, warns that the old key stops working at once, and shows the new key once in a dialog
  only its button can close. The key is kept out of the query cache, and the mutation result is dropped when the dialog closes.
  Members are added by email (only registered users), given a role, or removed; the API's refusal to leave a project without an
  owner is shown as it is.

### Responsive and keyboard behaviour

- **Widths.** Every page is checked at 375, 768 and 1440 px with no sideways page scroll. Wide tables scroll inside their own box
  (which is `relative`, so visually hidden cells cannot widen the page). On a phone the project nav becomes a scrolling row, and
  inside a project the header drops the wordmark and shows the production badge to screen readers only (the red strip and the
  selected switcher still show it).
- **Keyboard.** A "Skip to content" link comes first. After a page change focus moves to the page (`main`), so a keyboard or
  screen-reader user is not left on the link they used. A dialog hands focus back to what opened it as soon as it starts closing.
- **Titles.** Each page sets "Page · Switchyard" as the tab title; the flag page uses the flag's name.

### Design system

Calm, dense, dark-first. A light theme is a toggle, remembered in `localStorage` and applied before first paint.

- **Tokens** are CSS variables in `client/src/index.css`, exposed as Tailwind colours. Dark: bg `#0B1120`, surface `#111827`, border
  `#1F2937`, text `#E5E7EB`, muted `#94A3B8`, primary `#6366F1`, on `#22C55E`, partial `#F59E0B`, off `#EF4444`, stale `#64748B`.
  Each status colour has an `-fg` shade for text, and `primary-solid` sits behind white text (white on `#6366F1` is 4.47:1, just
  under AA). A test reads the stylesheet and fails if any pair drops below 4.5:1 (text) or 3:1 (control outlines, focus ring).
- **Fonts** are Inter (UI) and JetBrains Mono (keys, JSON), self-hosted with the build, so no third-party request is made.
- **Primitives** live in `client/src/components/ui`: Button, Input, Select, Switch, Badge and StatusPill, Card, Tabs, Dialog,
  Tooltip, Toast, Skeleton, EmptyState, CodeBlock, Kbd (and ThemeToggle). Motion pieces live in `components/motion`: PageTransition,
  CountUp, Stagger, AnimatedList. Pages use these and write no one-off controls.
- **Motion** is 150-250 ms ease-out, with a spring only for the Switch thumb. Timings come from `lib/motion.js`. With
  `prefers-reduced-motion` every transition is instant and the skeleton shimmer stops.
- `/dev/ui` shows every primitive in every state. It exists in development builds only.

## 11. Clarifications

Points where the brief was silent, ambiguous or self-contradictory, and the reading we build. None adds a feature. The
owner can overturn any of them.

| # | Issue in the brief | Reading |
| --- | --- | --- |
| D1 | A 409 must return the current config, but the error envelope has no field for it. | Add `error.current`, only for `VERSION_CONFLICT`. Flag conflicts return the current flag the same way. |
| D2 | "Serving one variation for 14+ days" is stale, but that is the normal state of a permanent kill switch. "Serving" could also mean measured traffic, which we do not collect. | Exempt `kill-switch`. Work it out from configs. "Everywhere" means all environments serve the same variation. |
| D3 | "Rate-limited /auth" would include `/auth/me`, called on every page load. | Limit only register and login. |
| D4 | Environments are listed as an API resource, but only two are ever created and SDK prefixes exist only for those two. | Fixed set. The API lists them and rotates keys. |
| D5 | Flags have no display name, and initial config values are not given. | Add `name` and optional `description`. Configs start disabled. Boolean flags start with off = `false` and fallthrough = `true`. Other types start with the first variation for both. |
| D6 | `salt` is a config field, and configs are replaced by PUT. A changed salt would reshuffle every user. | Server-generated and read-only. Sending it is a 400. |
| D7 | Evaluator behaviour for inconsistent data is undefined. | `ERROR / INVALID_CONFIG`, never an exception. |
| D8 | `notEquals` and `notIn` overlap with `negate`, and missing attributes, type mismatches and multi-value semantics are undefined. | Keep both forms. A missing or wrongly typed attribute never matches. Value counts are per operator. |
| D9 | Rotation could allow a grace period for the old key. | No grace period. The old key stops at once. |
| D10 | A save that changes nothing could still create a version. | No new version and no event. |
| D11 | "Synthetic IDs" is unspecified. FNV-1a gives correlated buckets for sequential IDs, which breaks the independence chi-square assumes. Over 200 random salts with a 10/90 split and 1,000 IDs, `user-N` failed the 5% test 16.5% of the time, while random UUIDs failed 6%. | Use UUID-shaped IDs derived from SHA-256. |
| D12 | The stated limits still allow a config above MongoDB's 16 MB limit. | Add the unmarked limits in section 8. |
| D13 | Optimistic concurrency covers one config document, not the flag it depends on. | Every config write also updates `flag.lastConfigChangeAt`. |
| D14 | Role permissions are not defined. | The matrix in section 9. Editors can change production, guarded by the required comment. |
| D15 | Status codes for semantic errors are not given. | 400 for shape, 422 for a well-formed config that does not fit the flag. |
| D16 | Archived flags and their configs could stay editable. | Rejected with 409 FLAG_ARCHIVED. Restore first. |

| D17 | Implementation details the brief left open: who created a flag, how an immutable field is reported, how big a rule description is, and duplicate targets. | Flags store `createdBy`. `key` and `type` in a PATCH answer `IMMUTABLE_FIELD`. Rule descriptions are limited to 200 characters. A targeting key can sit in one target only, and each variation has one target list. Rule `id` is a UUID the server assigns when the client omits it. |

| D18 | The playground and simulation paths were not fixed, and "flat object" did not say whether `null` or nested values are allowed. | Playground is `POST /projects/:projectId/playground/evaluate` with `environmentKey` in the body, and simulation is `POST /projects/:projectId/flags/:flagKey/simulate`. A context attribute is a string, number, boolean or null; nested values are a 400. Staleness is `staleness: { stale, reasons }` on every flag in the list and detail views, and `status=stale` filters on it. |

## 12. Scope decisions

The brief left these open. The owner approved Q1 to Q4 on 2026-12-17. Q5 came with the seed script. Q6 and Q7 were added while building the dashboard, and Q8 while building the flag detail page. They wait for the owner.

| # | Problem | Decision |
| --- | --- | --- |
| Q1 | Projects have roles, but the API had no way to add a member, so the editor and viewer roles could not be used. | Owner-only endpoints to add a registered user by email, change a role and remove a member. The last owner is protected. No invitations. |
| Q2 | Version checks, comments and audit applied only to configs. Archive, restore and variation edits also change production but skipped all three, and key rotation left no trace. | Flags have their own `version`. PATCH, archive and restore are versioned and audited. Archive, restore and variation edits require a comment. Key rotation is audited without key material. Only config events can be reverted. |
| Q3 | The brief named tools but no language. | JavaScript with JSDoc types on the evaluator and service boundaries. Zod validates input at runtime, and the server needs no build step. |
| Q4 | The Vercel rewrite implies a separate API host, which was not named. | Two Vercel projects from this repository: `client/` and `server/`. The client project rewrites `/api`, `/sdk` and `/healthz` to the server project, so the browser stays on one origin. The owner chose this on 2026-12-18, replacing the earlier plan of a long-running host. Section 13. |
| Q5 | A reviewer needs realistic data to try the app. | `npm run seed` creates a demo user (`demo@switchyard.dev`), a "Demo Shop" project, six flags and audit history through the normal services. Development only: it refuses to run when `NODE_ENV=production`, and re-running replaces the previous demo project. |
| Q6 | The dashboard shows each flag's rollout percentage per environment, but the flag list exposed only on or off. | Added `rolloutPercent` to each entry of `FlagSummary.environments`, worked out by a pure function from the config. No new endpoint and no stored field. Pending owner approval. |
| Q7 | The client had no form validation library. | Added `zod` and `@hookform/resolvers` to the client, next to React Hook Form from the stack. Zod is already the server's validator, so the browser and the API share one vocabulary. Pending owner approval. |
| Q8 | The flag detail page must save edits made on a version that someone else has since replaced. | Two client-side behaviours, no API change: a draft keeps the version it started from and sends that as `expectedVersion`, and after a 409 the user can reapply their edits field by field on top of the server's current config. Pending owner approval. |
| Q9 | A serverless function has no long-lived process, so `server.js` (connect, then listen) cannot be the entry, and a cold start can take seconds. | `server/src/index.js` default-exports a request handler that builds the app and connects on the first request and reuses both afterwards (a failed attempt is retried, not cached). The client pings `/healthz` once at load and says so if the server is slow to answer. Section 13. |

## 13. Deployment

Two Vercel projects from one repository (Q4, Q9). Step by step: [DEPLOY.md](DEPLOY.md).

- **Server project** (root directory `server/`). `api/index.js` re-exports the default export of `src/index.js`, and `vercel.json` sends
  every path to it. Express does its own routing. `server.js` stays for local development and long-running hosts.
- **Connection reuse.** `connectDbOnce` caches the connection promise at module level, so a warm instance connects once.
- **Client project** (root directory `client/`). `vercel.json` rewrites `/api/*`, `/sdk/*` and `/healthz` to the server project and
  serves `index.html` for every other path. The cookie therefore belongs to the client's origin (ADR 004).
- **Environment.** The server needs `MONGODB_URI`, `JWT_SECRET`, `NODE_ENV=production` and `TRUST_PROXY_HOPS=1` (one proxy in front).
  The client needs none. There is no CORS setting, because the browser never calls the server's own origin.
- **Failure.** If the environment is invalid or MongoDB is unreachable, every request answers 503 `SERVICE_UNAVAILABLE` in the error
  envelope, with the cause in the logs only.
- **Known limitation.** Rate limits live in memory (section 9), so each warm instance counts separately. Treat them as a brake,
  not a guarantee.
