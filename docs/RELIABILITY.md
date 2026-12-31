# Simulated reliability results

On 31 December 2026 (IST), **24 of 24 runs passed** on commit
`03d422e054874c9555a40739c45fc5955125280a` in each of three consecutive runs.
Zero failed or skipped on that revision.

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
the expected state. Both memberships were removed, the account was banned,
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

## Docker cross-check

On 31 December 2026 (IST), the merged code at `f1c81f0` passed 33 of 33
tests against PostgreSQL 17.12 in a disposable `postgres:17` container.
Temporary copies of the case-service, identity, worker and full-system suites
used a local test helper backed by a real `pg.Pool` in place of PGlite.
Each suite used its own schema and ran the migration twice. All 24 fault
scenarios passed again, including the four worker process exits. Providers
remained simulated. The database continued running during worker recovery.
