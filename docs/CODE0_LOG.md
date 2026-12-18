# Code0 log

A record of how the Code0 VS Code extension was used on this project. **Fill this in from your own sessions.** Nothing here is
filled in on your behalf, and the README's "AI development with Code0" section is written from this file.

One entry per session or prompt. Copy the block below.

## Entry template

- **Date:**
- **Task / phase:**
- **Prompt given to Code0:** (paste it, or link the saved prompt)
- **What it produced:** (files, tests, or analysis)
- **What I changed or rejected, and why:**
- **How I verified it:** (commands run and what they showed, or what I checked by hand)
- **What I learned:**

## Entries

### 1. Server review and seed (2026-12-18)

- **Task / phase:** server review (phase 7) and the seed script.
- **Prompt given to Code0:** "Strict review of the whole server against docs/SPEC.md and CLAUDE.md (endpoints, indexes, errors, mass-assignment, stack-trace leaks, non-member existence leaks, naming, dead code); findings table; fix each real issue with a regression test first; run full suite + lint; add a seed script (npm run seed) creating demo user, "Demo Shop" project, 6 flags with varied rules/rollouts, and audit history." (from `.code0/tasks/6b242cf786ad9a17e2922e72.md`)
- **What it produced:** project detail, rename and member endpoints; cleanups; pinning tests for non-member leaks, mass assignment and stack traces; `npm run seed` with demo data and a test. Commit `9880655`.
- **What I changed or rejected, and why:** _owner to add._ Recorded in git: its full test run failed because several in-memory MongoDB replica sets started at once and missed the election window; commit `6184035` raised the launch timeout and capped test workers at 4.
- **How I verified it:** `npm test -w server`, coverage and lint, run again after the fix.
- **What I learned:** _owner to add._

### 2. Client tests and end-to-end suite (2026-12-18)

- **Task / phase:** client and e2e tests (phase 10).
- **Prompt given to Code0:** "Add RTL+MSW client tests (RolloutEditor sums to 100%, RuleBuilder blocks invalid clauses, production save needs comment, 409 shows ConflictBanner, ExplainTrace, Login server field error) and a Playwright e2e suite against local dev with fresh seeded DB (register/project/keys once; flag+rule+10% rollout; playground SPLIT/TARGETING_MATCH; ramp 10->25; kill switch comment->audit->revert; two-tab conflict; SDK evaluate). Run everything, fix real app bugs, report each, write docs/TESTING.md with run instructions, coverage and manual QA checklist." (from `.code0/tasks/6b24b18cad5632a24160053a.md`)
- **What it produced:** the component tests, a Playwright suite (8 tests, own in-memory database and seed), `docs/TESTING.md`, one app fix in `ClauseRow.jsx`. Commits `ffc4231`, `6171815`.
- **What I changed or rejected, and why:** _owner to add._ Recorded: Code0 corrected its own e2e failures (non-exact label, ambiguous "Environment" label, a step that does not navigate) without weakening assertions, and had the e2e config use the installed Chrome because Playwright's Chromium is blocked on this machine.
- **How I verified it:** re-ran lint, both unit suites, the build and the 8 e2e tests; all passed. One e2e run in an automated check failed on Playwright artifact files and a timeout; it did not reproduce and 8/8 passed on rerun.
- **What I learned:** _owner to add._
