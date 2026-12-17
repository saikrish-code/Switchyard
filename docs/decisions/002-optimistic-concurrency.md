# ADR 002: Optimistic concurrency with a conditional findOneAndUpdate

- Status: accepted
- Date: 2026-12-17

## Context

Two editors can open the same flag config. If the second save silently replaces the first, a production targeting change
disappears without anyone noticing. Edits take minutes, so holding a lock for that long is not practical.

## Decision

Each `flagConfig` has an integer `version`. Every write must send the `expectedVersion` that the user was looking at, and the
check is part of the write:

```js
FlagConfig.findOneAndUpdate(
  { _id: configId, version: expectedVersion },
  { $set: changes, $inc: { version: 1 } },
  { returnDocument: 'after', session },
);
```

On a mismatch the API returns `409 VERSION_CONFLICT` with the current config (or flag) in `error.current`, so the UI can show what
changed and let the user decide.

Flags have a separate `version` and follow the same rule for PATCH, archive and restore, because those also change what
production serves. Config writes do not raise the flag version, so a toggle in development cannot make an unrelated flag
edit fail.

We do **not** use Mongoose `save()` with `optimisticConcurrency`.

## Why not `optimisticConcurrency`

- It protects the gap between *our* load and *our* save, which is milliseconds. The conflict we care about spans the time
  from the user loading the page to pressing Save. We would still need to compare the client's version by hand, which
  leaves two version mechanisms to keep consistent.
- The check is hidden in the library. With `findOneAndUpdate` the condition is visible in one query and easy to test.
- It only works through `save()`. Any later `updateOne` would bypass it without warning.

## Consequences

- Inside a transaction, a concurrent commit usually shows up as a MongoDB write conflict, not as a null result.
  `withTransaction` retries the callback, which re-reads the config, sees the new version and returns 409. The callback may
  therefore run more than once and must not have side effects outside the transaction.
- The service must tell "not found" (404) apart from "version changed" (409), so it loads the config first.
- `error.current` is read after the transaction has aborted.
- Every config or flag write must go through the service function that applies this rule. Other code must not update
  `flagConfigs` or `flags` directly.
- Required test: two parallel writes with the same `expectedVersion` give exactly one 200 and one 409, one version increment
  and one audit event.

## Alternatives considered

- **Last write wins.** Simplest, but loses changes.
- **Pessimistic locks.** Need timeouts and an unlock path, and a closed browser tab leaves a stuck lock.
- **`If-Match` headers.** Standard HTTP, but a body field is easier to validate with Zod and to read in the audit flow.
