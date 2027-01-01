# ExitProof upgrade handoff

The baseline is v0.1.0. Only Part 0 is approved for main. Merge each later part into upgrades and wait for explicit release approval. Use simulated providers and synthetic identities. Never load local secrets or run a live removal.

## 0. GitHub absence

Verified on upgrade/0-absence for v1-safe. All 255 tests and the production build passed on January 1, 2027. GH3 reads repository keys. GH1 reads membership directly and on 404 or 5xx checks both organization members and pending invitations. A failed request never proves absence. Unknown invitation logins, invalid rows, pagination gaps, duplicates, truncation or exceeding 50 pages prevent closure. The API and report use the existing observation and verdict contracts. Stored targets and database schema are unchanged.

Tests cover page two, incomplete data, ambiguous membership, case-insensitive logins and a worker that loses its lease after a successful delete. The new organization list routes have only fake-transport coverage. An administrator must verify list permissions and completeness on the configured organization before live use. Paginated reads cannot guarantee a single instant in time during concurrent provider changes.

## 1. Ghost access scan

Verified on upgrade/1-ghost. All 267 tests and production build passed. Open /scans as an admin. Import name,github,clerk,asana CSV (up to 5,000 current people) with preview and replace. GitHub IDs ignore case. Simulated mode seeds the successor. Live mode requires an explicit roster. PostgreSQL stores roster snapshots and reports. Fixture storage lasts for the process. GET /api/scans lists 100 latest reports. POST supports preview, import and scan. GET /api/scans/{id} loads one.

Every provider call is read-only. Coverage includes visible organization repositories and keys, members, invitations, outside collaborators, Clerk accounts and one private Asana project. A ghost means unmatched, not proof a person left. Scores add 50 for an unmatched owner or 25 for unknown, 30 for write permission and 20 for use within 30 days. Coverage gaps are unscored. A missing repository or incomplete provider cannot resolve an old key. Resolved means absent from the next complete inventory, not verified removal. Only fresh ghost findings link to normal case entry. The normal case still covers one repository and requires identity matching and approval.

Tested with simulated providers, fake transport and PGlite, including repeat migration and administrator API checks. No live inventory calls. Visibility depends on credentials. Clerk account presence does not establish active sessions. Inventory runs synchronously. Browser checks pending.

## 2. Access path engine

Verified on upgrade/2-paths. All 274 tests and build passed. /scans/{id}/paths and /cases/{id}/paths provide search, filters, path selection, an evidence panel and a keyboard table. Authenticated GET endpoints use the same paths under /api. The graph is derived from saved roster and discovery data. Credentials bypass the account. Creator attribution is an inference. Work assignments are visible on cases. Enumeration follows simple paths and flags missing sources and limits (20 edges, 2,000 paths or 50,000 visits). No live or browser check yet.

## 3. Offboarding simulation

Verified on upgrade/3-simulation. 281 tests and build passed. Creating a plan returns four simulated choices under plan.simulation. Simulation uses copied discovery paths and the selected steps. Known independent keys each need one removal in addition to mandatory access actions. Unidentified ownership remains a gap. Suggestions never alter choices. Approval rechecks a digest of active resource metadata and latest snapshots, the current hash, persisted simulation and steps. Replan legacy unapproved cases. Approved plans stay intact. The report compares actual checks with the selected prediction. Tests use simulated data only.

## 4. Random failure testing

Verified on upgrade/4-faults. All 284 tests and build passed. Normal checks include 200 seeds. npm run faults:long passed 10,000 seeds in 485 ms using a virtual clock, in-memory lease and queue model, real planner, StepExecutor, Backoff, simulator and verdict code. Replay with npm run faults:replay -- --seed 47. Failure reduction exhausts shorter subsequences of the ten events. Stale reads are bounded to one old observation per step. Deliberately double-sending a write and trusting a failed read in an isolated build both failed seed 47 even with zero injected events. Both mutations were removed and the replay passed. npm run faults:postgres passed 12/12 different PostgreSQL 17 seeds in 6,557 ms. Each exercised process exit, expired lease, stale save, transaction rollback and another fault. Replay with npm run faults:postgres -- 1. No live services.

## 5. Safe deploy key replacement

Verified on upgrade/5-replacement. 294 tests and build passed. Replace is available during review in database mode. GET and POST /api/cases/{id}/replacement persist a separate case-bound approval, supersede an offboarding draft and block competing plans. Only single-line Ed25519 public keys are accepted. Comments are discarded. Permission defaults to read-only. Every recovery lists keys before changing anything. A human confirms the deployment before old-key removal. Rollback separately authorizes removal of the exact acknowledged new ID only. An uncertain add can be recognized by its unique title, key and permissions but cannot be rolled back without its creation receipt. Use Check to resume after interruption. Rediscover after success. Tests cover simulated persistence, loss of replies and rollback of the local transaction after provider effects, never live GitHub.

## 6. Continuous monitoring

Verified on upgrade/6-monitoring. 300 tests and build passed. An idle worker leases rechecks after a closed verification, including a new verification on legacy cases. The first check is spread across the second half of the interval. A shared 500-read UTC daily budget and provider cooldowns gate polling. The monitoring dashboard shows returned or unknown results and supports rescheduling and pausing. Starting a follow-up copies contact details only and requires fresh discovery and approval. No automatic removal. Simulated tests cover concurrent claims, stale leases, rate limits, failed reads and returning access. Live scheduling and browser interaction untested.

## 7. Signed evidence

Verified on upgrade/7-evidence. The check passed with 309 tests and the build passed. All ten evidence tests passed separately, including CLI and HTTP download. See [EVIDENCE.md](EVIDENCE.md) for the chain format, trust model and offline command. The migration backfills older events, and export checks the stored head and chain before signing. Simulated cases and temporary test keys only. No production signer tested.

## 8. AI connector builder ? backend handoff

Start from upgrade/8-connectors based on upgrades at e1cbafe. Use separate branches and target upgrade/8-connectors for both PRs. Do not merge to main. Barath owns the UI and UI verification. Use simulated data and injected clients only. No live actions, real credentials or environment files.

The checkpoint contains the connector schemas in src/core/connector.ts, an initial model client in src/ai/connector.ts, migration 006 and two exported MCP helpers. Status: the router, interpreter, AI client, service and API are built. With simulated data, a connector can be drafted, approved and scanned through the API. No real service was read.

Status on 1 January 2027: built on navin/u8-connectors. After merging main and the new frontend, TypeScript, all 410 tests and the production build passed. In Chrome at 1280 and 375 px wide, the Connect screen drafted, approved and scanned the Atlas sample using the keyboard, kept the result after a reload, and refused an unknown service. Automated accessibility checks found no problems.

Simulated or injected: authentication, drafting, approval, scanning, stale and altered versions, changed permissions, mode separation, repeated migrations and installing 006 on a database without it. One test joins the real router code, AI client and service, with a fake Produck caller and a fake AI reply. A separate one-off check raced parallel drafts, approvals and scans for 25 rounds on PostgreSQL 15.4. Each round kept one approval and refused late scans.

Not tested: a real AI model, a real Produck catalog, a real service, and hosted Clerk sign-in on this route. Known limits: a live search looks at up to 25 candidates, so an approved route missing from the results is treated as changed. The fix is a new draft and approval. Checks cannot prove that the AI chose the right lists or fields.

`npm run check:owners` fails on this branch because this handoff assigns Navin a service file and docs owned by Barath.

### Bowsi ? router, interpreter and reliability

- Implement connectorRouter() in src/router with search(service) and read(route,page). Use Produck search and getRoute. Bind reads to exact service-specific GET routes, schemas and permissions. Reject dynamic paths, incomplete schemas and unsupported pagination. Return status, truncated and body.
- Build one interpreter in src/providers. Validate mappings against schemas. Require complete valid lists with explicit terminal null before inferring absence. Bound pages, report gaps and reject duplicates, missing fields, timeouts, 5xx and truncation. Provide reusable synthetic checks and a two-page atlas example without AI.
- Document all new routes, permissions and future human-approved checks in docs/LIVE-UPGRADE-CHECKS.md. After integration run the 24 full-system cases, faults:long and faults:postgres separately. Record commit, date, duration, failures and counts in RELIABILITY. Verify fresh Docker normally, crash_after_write:GH3 and migration twice from populated v1-safe using isolated volumes and API/SQL. Local v1-safe baseline had 8 closed and 1 unknown. Upgrade and crash tests remain pending for this version.

### Navin ? AI, API and integration

- Test the AI client with timeouts, bad JSON, invented routes and injection. Validate exact service membership and fields. Use Bowsi's atlas mapping in simulation. Never execute AI output.
- Implement src/services/connectors.ts and authenticated /api/connectors via adminRoute and commandSchema. GET returns {items, simulated}. POST draft takes service. POST approve or scan takes id and hash. Each POST returns a Connector. Persist versions and approvals in scan_connectors. Isolate fixture memory from live data.
- Bind approval to a digest of service, mode, schemas, permissions, routes, mapping and interpreter version. Run synthetic checks before approval and revalidate before scanning. Reject stale versions with PLAN_CHANGED. Only an admin can approve. Only a passing approved version can scan. No provider writes or case verdicts.
- Test authentication, persistence, migration replay, stale approval and simulated API flow. Coordinate integration with Bowsi. Update README, SPEC, CONTRACTS, DECISIONS, SUBMISSION and this handoff with real results and limits. Label simulated and untested live behavior separately.

## Frontend release verification

On 1 January 2027 (IST), the frontend candidate `77c28fe` and the merge into upgrades at `d208436` each passed TypeScript, all 387 tests, and the production build. All tests and Docker cases used simulated services. The 18 commits from `65fdf6c` are retained. See [RELIABILITY.md](RELIABILITY.md) for the fault runs and Docker outcomes.

Chrome passed the mouse exit at 1440?900, the keyboard-only exit at 1366?650 and the emulated touch exit at 390?844. The checks included early release, sliding away, replan after changing a key, refresh, proof and replay. With the legacy key kept, 8 items were closed and 1 remained unknown. Cutting both keys produced 9 closed and shut the door. Additional checks covered swap and undo, simulation, paths, Ghost scan, Watch, unsigned evidence and a two-page PDF, invalid input, an unknown route and connection recovery. Sound started on interaction, remembered mute, defaulted to off with reduced motion, and suspended in a hidden Chrome tab. The laptop's desktop bridge was unavailable. Browser verification used separate Chrome profiles and a synthetic touch viewport.

The Connect screen shows ?Not connected yet.? Bowsi's read-only router, interpreter and Atlas example are included. Navin's approval and scan API was pending at that point. It was added afterwards, and /connectors now shows the working screen. No live providers, production signing or hosted Clerk sign-in were tested.
