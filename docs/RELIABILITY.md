# Simulated reliability results

## Release 1.0.2

On 1 January 2027 (IST), [CI on `f8cd1a4`](https://github.com/Barathkumar-17/ExitProof/actions/runs/53147781884) passed 430 of 430 tests, the production build, 10,000 of 10,000 in-memory seeds, 12 of 12 PostgreSQL 17 seeds, 50 of 50 connector locking rounds and a Docker start-up check, all with simulated services. The two full Docker demo cases were last recorded for 1.0.1. Since then only the live adapters, the connected-account check and the display of report times changed.

## Release 1.0.1

On 1 January 2027 (IST), `5997eb6` passed 425 of 425 tests, the production build, 24 of 24 full-system fault cases, 10,000 of 10,000 in-memory seeds, 12 of 12 PostgreSQL 17 seeds, 50 of 50 connector locking rounds and both Docker demos, all with simulated services. The output is in [evidence/runs](../evidence/runs/).

## Release 1.0.0

On 1 January 2027 (IST), `48e3b56` passed 421 of 421 tests, the production build, 24 of 24 full-system fault cases, 10,000 of 10,000 in-memory seeds, 12 of 12 PostgreSQL 17 seeds, 50 of 50 connector locking rounds and both Docker demos, all with simulated services. 
## Release with connectors

On 1 January 2027 (IST), a fresh clone of `718e5dd` passed all of the following with simulated services.

| Check | Result |
| --- | --- |
| `npm run check` | 415 of 415 tests in 14.2 s, TypeScript passed |
| `npm run build` | Passed |
| Full-system fault cases | 24 of 24 in 6.1 s |
| `npm run faults:long` | 10,000 of 10,000 seeds in 474 ms |
| `npm run faults:postgres` | 12 of 12 seeds in 9.9 s |
| `npx tsx test/core/connectors-postgres.ts` | 50 of 50 rounds in 3.8 s |
| Docker demo, normal | 8 closed, 1 unknown, 0 worker restarts |
| Docker demo, `crash_after_write:GH3` | 8 closed, 1 unknown, 1 worker restart, 1 GH3 attempt and deletion |

A database created and filled by `v1-safe` (`9c0dcad`) was then upgraded to `b818e1b`. The saved report kept 8 closed and 1 unknown, all six migrations were recorded, a second migration run succeeded and no write was added.

The Docker runs drove the sample flow over the HTTP API in separate Compose projects with disposable volumes, on ports other than 3000. They did not exercise browser clicks.

## Frontend release candidate

On 1 January 2027 (IST), `77c28fe` passed all 387 tests in 15.55 s and `d208436` passed all 387 in 12.50 s. TypeScript and the production build passed on each. The separately timed simulated checks on `77c28fe` passed 24 of 24 full-system fault cases in 6.30 s, 10,000 of 10,000 in-memory fault seeds in 480 ms and 12 of 12 PostgreSQL 17 seeds in 10.30 s. No test failed or was skipped in those runs.

| Docker run | Worker restarts | GH3 deletion effects | Closed | Unknown |
| --- | ---: | ---: | ---: | ---: |
| Frontend, normal | 0 | 1 | 8 | 1 |
| Frontend, crash after GH3 write | 1 | 1 | 8 | 1 |
| Upgrades, normal | 0 | 1 | 8 | 1 |

On the fresh frontend database, all six upgrade migrations were recorded and the same six were present after rerunning migration. In each case the retained legacy key stayed unknown. The Docker and browser runs used simulated data, disposable Compose volumes and no real provider credentials. The prepared live checks are documented in [LIVE-UPGRADE-CHECKS.md](LIVE-UPGRADE-CHECKS.md).

On 1 January 2027 (IST), **24 of 24 runs passed** on commit
`5109e4a38cb6777f18cb59637fa515e698e97cd7`. Zero failed or skipped.
The previous run on 31 December 2026 at `76b66e5` also passed all 24.
This run covers the revised AS1 private project contract. The table below
records this run. The earlier workspace version at `03d422e` passed all 24
in each of three consecutive runs.

An earlier run at `6209848` passed all 24, but the full suite at `adcb8ef`
failed one of 110 tests. The GH3 stale-read case scheduled zero rechecks
instead of one when the verifier read the unselected key first. The worker
now scopes each injected fault to the affected target. The regression test
orders the unselected key first to exercise this case every time.

Run from the repository root in PowerShell with dependencies installed.

```powershell
$env:PROVIDER_MODE = "simulated"
node --import tsx --test test/core/full-system.test.ts
```

Each cell shows the number of persisted changes for the affected action.
Every affected item had a final verdict of `closed` with independent evidence.

| Fault | GH1 | GH3 | CL1 | AS1 | Observed recovery |
| --- | ---: | ---: | ---: | ---: | --- |
| rate_limit | 1 | 1 | 1 | 1 | A delayed retry succeeded after throttling. |
| timeout_before | 1 | 1 | 1 | 1 | An uncertain attempt was followed by a read and successful retry. |
| lost_response | 1 | 1 | 1 | 1 | A read found the target state after one uncertain attempt. |
| crash_after_write | 1 | 1 | 1 | 1 | The replacement worker recovered the unfinished attempt without writing again. |
| expired_login | 1 | 1 | 1 | 1 | The case paused before the affected write and resumed for that service. |
| stale_read | 1 | 1 | 1 | 1 | One scheduled recheck resolved the stale observation before publication. |

Each run created a fresh case through the database service, discovered resources,
selected key 101, approved the current plan, ran the worker and read the report.
The test compared the persisted simulator state and complete write history with
the expected state. The leaver lost GitHub organization membership and membership in the private
Asana project. The project owner remained a member. The account was banned,
key 101 was deleted, and two issues and two tasks changed owners. Keys 102
and 103 remained. Key 103 belonged to another person and was outside the plan.

All 24 reports showed eight closed items, zero still open and one unknown.
Key 102 had no known creator and was unselected. Its unknown result made
`complete_with_gaps` the expected case status. There were no extra writes
and no false closures in these runs.

## Test boundaries

The suite uses PGlite, an embedded PostgreSQL database, and simulated adapters.
For each crash a child process runs the worker and exits with code 86 after the
write commits. The parent retains the database, expires the lease, then starts
a new worker instance. The suite advances retry deadlines in SQL. Separate
verifier tests check the 5, 15 and 60 second schedule. These runs do not measure
wall-clock delays, Docker recovery, live provider behavior or screen interactions.
The 24 in-memory executor tests are excluded from this count.

## Clean-clone Docker demo

On 1 January 2027 (IST), a fresh clone of `5109e4a` passed both README
scenarios with the same results as `76b66e5` on 31 December 2026.
The January run used a separate Compose project on loopback port 31987
to preserve the existing demo. The normal run started with a new volume.
Before the crash run, `docker compose down -v` cleared that test volume.
The checks used the sample people and localhost API, selected only
`old-laptop`, and checked the report, worker restart count and PostgreSQL
write history. The home, new case and case pages returned HTTP 200.
These checks did not exercise browser clicks.

| Scenario | Worker restarts | GH3 attempts | GH3 deletions | Closed | Still open | Unknown |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Normal | 0 | 1 | 1 | 8 | 0 | 1 |
| `DEMO_FAULT=crash_after_write:GH3` | 1 | 1 | 1 | 8 | 0 | 1 |

Both cases closed AS1 and left only `legacy-server` unknown. The crash
interrupted the attempt before its outcome was recorded. Recovery completed
without another deletion. The temporary Compose project was removed after the January run.

## Earlier Docker cross-check

On 31 December 2026 (IST), the merged code at `f1c81f0` passed 33 of 33
tests against PostgreSQL 17.12 in a disposable `postgres:17` container.
Temporary copies of the case-service, identity, worker and full-system suites
used a local test helper backed by a real `pg.Pool` in place of PGlite.
Each suite used its own schema and ran the migration twice. All 24 fault
scenarios passed again, including the four worker process exits. Providers
remained simulated. The database continued running during worker recovery.
