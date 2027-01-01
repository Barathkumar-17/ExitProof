# Proof for ExitProof

This folder maps the [judging criteria](https://hack.produck.dev/quack) to what the repository can show today. Anything we have not recorded says **not yet recorded**.

Most runs here used **simulated services**. They do not show behavior against live GitHub, Clerk or Asana. **A full live case has not been run yet**, though the [live old deploy-key test passed](live/README.md) on 1 January 2027 (the same key still cloned the private repo after its creator was removed from the GitHub org and received `404`).

## 01 Product quality

> Does it work, is it useful and is it well built.

### Does it work

Recorded on 1 January 2027 (IST) at commit `4c4eedb`.

| Check | Result in the output | Output |
| --- | --- | --- |
| Type check and tests | 416 of 416 tests passed | [check.txt](runs/check.txt) |
| Production build | Exit code 0 | [build.txt](runs/build.txt) |
| Full-system fault cases | 24 of 24 passed | [full-system.txt](runs/full-system.txt) |
| In-memory fault seeds | 10,000 of 10,000 passed | [faults-memory.txt](runs/faults-memory.txt) |
| PostgreSQL 17 fault seeds | 12 of 12 passed | [faults-postgres.txt](runs/faults-postgres.txt) |
| PostgreSQL 17 connector locking | 50 of 50 rounds passed | [connector-locking.txt](runs/connector-locking.txt) |
| Docker demo, normal | 8 closed, 1 unknown, 1 delete attempt for the key, 0 worker restarts | [docker-normal.txt](runs/docker-normal.txt) |
| Docker demo, crash after deleting a key | 8 closed, 1 unknown, 1 delete attempt for the key, 1 worker restart | [docker-crash.txt](runs/docker-crash.txt) |

**One run failed.** The first normal Docker run ended with `ECONNRESET` while calling the web server, before any provider write: [docker-normal-attempt-1-failed.txt](runs/docker-normal-attempt-1-failed.txt). Its last line says `exit code: 0`, but that is not a pass. The script recorded the status of its final summary command, not of the failed demo. The run in the table was repeated after waiting for the web server to answer.

The Docker runs drove the sample flow over the HTTP API, not through browser clicks.

An upgrade of a database created by `v1-safe` kept its saved report and added no provider write. That result is recorded in [the reliability report](../docs/RELIABILITY.md#release-with-connectors). The same report describes an earlier failed test and its fix, and the test boundaries.

### Is it useful

[Why the product is needed](problem.md).

### Is it well built

- [Specification](../docs/SPEC.md), [contracts](../docs/CONTRACTS.md) and [design decisions](../docs/DECISIONS.md).
- [Offline verification of exported case evidence](../docs/EVIDENCE.md).

### Screenshots

Both are from the real app with simulated services.

- [Start screen: name who is leaving and who takes over](../docs/images/start.png)
- [Finished case: everything closed except one kept deploy key, marked unconfirmed](../docs/images/proof.png)

### Produck connections

The Produck account used for the live checks, with GitHub, Asana and a Clerk test instance connected. It shows that the connections exist. It does not show any call, run or build trace.

![Produck connections page showing GitHub, Asana and a Clerk test instance connected](screenshots/produck-connections.png)

## 02 Verified build trace

> A paired harness and passing produck check runs.

**Not yet recorded.** The repository has no `produck check` output and no record of a paired harness.

Related, but not a substitute: [the probe results](../docs/PROBE-RESULTS.md) record single Produck calls against our own test accounts, including which live calls passed and which were not tested.

## 03 Reuse lift

> A cold run against a Produck replay: pass rate, turns and time.

**Not yet recorded.** There is no cold run against a Produck replay, so there is no pass rate, turn count or time to report. The test timings above are not a measure of reuse.

## Submission requirements

| Item | Status |
| --- | --- |
| Public repository | [github.com/Barathkumar-17/ExitProof](https://github.com/Barathkumar-17/ExitProof) |
| Demo video, 3 minutes or less | Pending |
| Short write-up with how Produck was used | [Draft](../docs/SUBMISSION.md), with lines still marked pending |
| Deployed URL (optional) | Not deployed |
