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

## Remaining sequence

8. AI connector builder

No later part has been released to main.
