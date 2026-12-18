# Testing

Switchyard has four layers of checks. Each answers a different question, and none replaces another.

| Layer | Tool | Question it answers | Command |
| --- | --- | --- | --- |
| Lint | ESLint, Prettier | Is the code consistent, and is the evaluator still pure? | `npm run lint` |
| Server | Vitest, Supertest, MongoMemoryReplSet | Does the API do what SPEC section 4 says? | `npm test -w server` |
| Client | Vitest, React Testing Library, MSW | Does each screen and component behave, given the API's answers? | `npm test -w client` |
| End to end | Playwright | Do the real app and the real API work together in a browser? | `npm run test:e2e` |

`npm test` runs the server and client suites. CI runs lint, both suites and the build. **CI does not run the end-to-end
suite yet**: it needs a browser, and adding it to the pipeline is a separate decision.

## Server (`server/test`)

```text
npm test -w server          # everything (about 1,350 tests, around 25 seconds)
npm test -w server -- audit # only files whose name contains "audit"
npm run coverage            # same, with coverage of server/src/evaluator
```

- `unit/` has the pure code: the evaluator (every operator, reason and error code, plus the hash vectors in SPEC section 5),
  domain rules (staleness, diff, simulation), config parsing, tokens and the error handler.
- `integration/` calls the real Express app through Supertest against an in-memory MongoDB **replica set** (transactions
  need one). Mongoose is never mocked. Each file covers, per endpoint, success, validation failure, non-member (404) and
  insufficient role (403) where they apply.
- `accessControl.test.js` is the cross-cutting check: for every project route, a non-member gets the same answer as for a
  project that does not exist, and server-owned fields (`version`, `salt`, `createdBy`, `projectId`, ...) are rejected on
  every write endpoint.
- `seed.test.js` runs the demo seed and checks it through the API.
- Coverage thresholds apply to the evaluator only: 100% lines, statements and functions.

The first run downloads a `mongod` binary, which is then cached.

## Client (`client/src`, files named `*.test.js(x)`)

```text
npm test -w client
npm test -w client -- RolloutEditor
```

Tests sit next to the code they test. Server behaviour is faked with MSW. `src/test/fakeApi.js` keeps the promises of the real
API that the screens rely on (a stale `expectedVersion` is a 409 with the current config, production writes need a comment, every
write bumps the version and adds an audit event). Elements are found by role or label, never by class or test ID.

What is covered:

| Area | Where | What it checks |
| --- | --- | --- |
| Rollout editor | `RolloutEditor.test.jsx` | The percentages always add up to exactly 100% (10,000 basis points) for any box or slider, including 0, 100, fractions, values out of range and an empty box. Order of variations is kept. Read only. |
| Rule builder | `RuleBuilder.test.jsx` | Empty attribute, no values, several values for a one-value operator, text under a number operator, a value the operator cannot compare, an unknown variation and a rollout not at 100% are each reported. A bad number is refused with its own message. |
| Conflicts | `ConflictBanner.test.jsx`, `FlagDetailPage.test.jsx` | The banner says who saved, which versions, what changed, and that nothing of the user's was saved. A 409 from the server shows it. Reload and reapply do only their own thing. |
| Comment rule | `CommentDialog.test.jsx`, `FlagDetailPage.test.jsx` | Saving in production needs a comment (spaces do not count). Other environments do not. Over 500 characters is refused. Server messages appear on the comment field. |
| Explain trace | `ExplainTrace.test.jsx`, `parseTrace.test.js`, `PlaygroundPage.test.jsx` | Every reason badge, passed and failed steps, the bucket bar with the slice that decided, errors with their code, and unknown lines kept instead of dropped. |
| Sign in and sign up | `auth.test.jsx` | Browser-side checks, the server's field error under the field it names, banner for errors that name no field, redirect back to the requested page, no off-site redirect, session ending mid-use. |
| Everything else | `pages/*.test.jsx`, `features/**`, `components/**` | Dashboard, flag detail tabs, history and revert, variations, simulator, audit log, project settings and members, design system, motion and reduced motion. |

## End to end (`e2e`)

```text
npm install                   # installs @playwright/test
npx playwright install chromium   # only if you use E2E_BROWSER_CHANNEL=chromium
npm run test:e2e
```

`npm run test:e2e` starts the whole app by itself (`e2e/support/stack.js`) and needs nothing configured:

1. an empty in-memory MongoDB replica set on port 27118,
2. the same seed as `npm run seed` (demo user `demo@switchyard.dev`, "Demo Shop", six flags, audit history),
3. the API on port 4000 (rate limits off, a throwaway signing key),
4. the Vite dev server on port 5173.

Every run starts from a fresh database and throws it away at the end. Ports 4000, 5173 and 27118 must be free: an
already-running dev server is **not** reused, so the suite can never run against a database you care about.

**Browser.** The default is the installed Google Chrome. Playwright's own downloaded Chromium cannot start on some managed
Windows machines (an Application Control policy blocks it, and the error is `spawn UNKNOWN`). To choose another:

```text
E2E_BROWSER_CHANNEL=msedge npm run test:e2e
E2E_BROWSER_CHANNEL=chromium npm run test:e2e     # the browser installed by "playwright install"
```

The specs run in order, one worker, because they share the seeded database and the rollout specs are one story.

| Spec | Flow |
| --- | --- |
| `00-stack` | The app, the API behind the proxy and the seeded demo account are up. If this fails, nothing else means anything. |
| `01-onboarding` | Register, create a project, see both SDK keys once. After a reload and on the settings page the full keys are gone. |
| `02-rollout` | Create a flag, add a rule (`country` is `IN`) and a 10% rollout, save, switch on. The Playground shows `Targeting match` for India and `Rollout split` with the bucket for everyone else. Ramp 10% to 25% and the new split is what is stored. |
| `03-kill-switch` | Turn `payments-kill-switch` off in production. The comment is required. The audit log shows it. Revert it (comment required) and the switch is on again. |
| `04-conflict` | Two tabs open at the same version. The second save gets the conflict banner, keeps its draft, and "Reapply mine" keeps both changes. |
| `05-sdk` | With Playwright's request API only: set up a flag through the dashboard API, evaluate with the SDK key (disabled, then on), check the ETag and 304, and see a wrong, missing or query-string key refused with `INVALID_SDK_KEY`. |

When a test fails, `e2e/test-results/` has a screenshot and a trace (`npx playwright show-trace <trace.zip>`), and
`e2e/playwright-report/` has the HTML report (`npx playwright show-report e2e/playwright-report`).

## What is not automated

- Visual design, spacing, dark and light themes, and how motion feels.
- Screen readers. Roles and names are tested, the experience is not.
- Real MongoDB Atlas and a real deployment (cookies with `Secure`, `TRUST_PROXY_HOPS`, the Vercel rewrite).
- Load: the rate limits are tested for correctness, not for throughput.
- Firefox and Safari. The end-to-end suite runs one Chromium-family browser.

## Manual QA checklist

Run it against `npm run dev` after `npm run seed`, signed in as `demo@switchyard.dev` / `demo-password-123`, with a second
browser profile (or private window) for the two-user items. Tick each line.

**Accounts**

- [ ] Register with a new email: you land on the projects page, signed in.
- [ ] Register with the same email again: the error appears under Email.
- [ ] A 7 character password is refused in the browser. A wrong password at sign in gives one generic message.
- [ ] Sign out, then open a project URL: you are sent to sign in and come back to that URL afterwards.
- [ ] Open a project URL that does not exist, and one that belongs to someone else: both show "not found", nothing more.

**Projects and keys**

- [ ] Create a project: both SDK keys are shown once with a copy button and a warning. Close it: the keys cannot be found again.
- [ ] Settings shows only key prefixes. Rotate the production key (owner): the new key is shown once, the old one stops working
      (`curl -H "Authorization: Bearer <old key>" localhost:4000/sdk/v1/flags` gives 401).
- [ ] Add a registered user as viewer: they see the project but every edit control is disabled or hidden, with a reason.
- [ ] Change that user to editor, then remove them: each change applies on their next click, without signing in again.
- [ ] Try to demote or remove the only owner: refused with a clear message.

**Flags**

- [ ] Create a flag of each type. A boolean gets true and false by itself. Duplicate key shows the error under Key.
- [ ] Search, tag filter, status filter (including Stale) and paging change the list and the URL, and survive a reload.
- [ ] Seeded `legacy-search` is listed as stale with a reason.
- [ ] Archive a flag (comment required), see it disappear from "active", find it under "archived", restore it.

**Targeting**

- [ ] Add a rule with two clauses, reorder it with the arrows, remove it. Numbers stay numbers (`age is greater than 18` shows `18`, not `"18"`).
- [ ] Switch a rule to a percentage rollout and drag each slider and type in each box: the total stays 100%.
- [ ] Leave a clause with no value and press Review & save: the problem is shown, focus moves to it, nothing is sent.
- [ ] Edit, then switch tab or close the page: you are asked before losing the edit.
- [ ] Production looks different from development everywhere an environment is shown (header, banners, dialogs).
- [ ] Saving in production without a comment is refused. With one, the History tab and the audit log show it.

**Conflicts, history and revert**

- [ ] In two tabs, change the same flag and save in each: the second gets the conflict banner with the first change, and both
      "Reload theirs" and "Reapply mine on top" work. Nothing is overwritten silently.
- [ ] History tab: each event shows who, when, why and the diff. Revert a change (comment required in production) and check the
      version went up instead of back.
- [ ] Audit log: filters by flag and environment, "load more" continues where the list ended.

**Playground and simulator**

- [ ] Evaluate the starting context: every flag shows a value and a reason. Open one: the steps show passes and failures, and a
      rollout shows the bucket and which slice decided.
- [ ] Remove `targetingKey` from the context and evaluate a rollout flag: you get the targeting-key error, not a crash.
- [ ] Simulator: run 10,000 samples, target and actual percentages are close, the chi-square verdict is shown. 99 or 50,001
      samples are refused.

**SDK**

- [ ] `GET /sdk/v1/flags` with a key returns the payload and an ETag. Send it back as `If-None-Match`: 304.
- [ ] `POST /sdk/v1/evaluate` with `{ "context": { "targetingKey": "user-1" } }` returns one result per flag, with no `trace`.
- [ ] Put the key in the query string instead of the header: 401.

**Everything**

- [ ] Tab through each page with the keyboard only: every control is reachable, dialogs keep focus inside and close with Escape.
- [ ] Turn on "reduce motion" in the operating system: animations become instant.
- [ ] Toggle dark and light: text stays readable, and production stays visibly different.
- [ ] Narrow the window to a phone width: nothing is cut off or overlaps.
- [ ] Stop the API while the page is open: screens show an error with a retry, never a blank page or an endless spinner.
