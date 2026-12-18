> Generated from [SPEC.md](SPEC.md) section 4 by `node scripts/gen-api-doc.mjs`. Edit the spec, not this file.

# Switchyard API reference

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
