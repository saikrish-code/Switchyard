# ADR 001: The evaluator is a pure module

- Status: accepted
- Date: 2026-12-17

## Context

Flag evaluation is the core of Switchyard. Three features need the same answer for the same input: the SDK API, the
Playground and the rollout simulator. Evaluation also has many edge cases (missing attributes, negation, bucketing), so it
needs many fast tests.

## Decision

`server/src/evaluator` is a pure module. It exports `evaluate(flag, config, context)` and the bucketing helpers.

- It takes plain objects and returns a plain object. It does not read a clock, use randomness, log, or mutate its input.
- It does not import Express, Mongoose, Node I/O modules, or anything else from `server/src`.
- It never throws. Problems are returned as `reason: "ERROR"` with an `errorCode`.
- Services load the data, call the evaluator and shape the response.

An ESLint `no-restricted-imports` rule on that folder enforces the import limits, so a mistake fails lint instead of relying
on review.

## Consequences

- Evaluator tests are plain function calls with no database or server.
- The Playground and the simulator cannot drift from what SDK clients receive.
- The module could later be published as a local-evaluation SDK without changes.
- Callers must convert Mongoose documents to plain objects first (`.lean()`).

## Alternatives considered

- **Methods on the Mongoose model.** Less mapping code, but every test would need a model, and the logic would be tied to
  the storage layer.
- **MongoDB aggregation.** Cannot produce a readable trace and is hard to test.
