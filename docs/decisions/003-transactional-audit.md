# ADR 003: The audit event is written in the same transaction as the change

- Status: accepted
- Date: 2026-12-17

## Context

The audit log answers "who changed production, when and why", and revert depends on its `before` state. If a change can exist
without its event, or an event without its change, neither can be trusted.

## Decision

Each of these changes and its `auditEvent` are written in one MongoDB transaction. If any step fails, nothing is saved.

- Config writes (save, toggle, revert), which also update `flag.lastConfigChangeAt`.
- Flag writes (PATCH, archive, restore), because they change what production serves.
- SDK key rotation. The event never contains any part of a key.

Creating a project with its environments, and a flag with its configs, also uses a transaction but is not audited.

`before` is read inside the transaction, so it is exactly the state the write replaced.

## Consequences

- MongoDB must run as a replica set. Atlas always does. A standalone local `mongod` does not work, and tests use
  `MongoMemoryReplSet`, not `MongoMemoryServer`.
- Every query in the transaction must be passed the `session`. A missed one runs outside the transaction without an error,
  so there must be a test that forces the audit insert to fail and checks that the config is unchanged.
- The callback can be retried (see [ADR 002](002-optimistic-concurrency.md)), so it contains only database work.
- Storing full `before` and `after` states costs space but makes revert a simple read. The request body limit keeps events
  far below the 16 MB document limit.
- Audit events are append-only. The API has no endpoint to edit or delete them.

## Alternatives considered

- **Write the event after the change.** A crash between the two loses the event.
- **Mongoose middleware.** Hides an important write, and query middleware does not have the actor or comment.
- **Change streams.** Run after the commit, need a separate worker, and do not know the actor or comment.
- **Embed history in the config.** Atomic without a transaction, but the document grows without limit and a project-wide log
  would be slow.
