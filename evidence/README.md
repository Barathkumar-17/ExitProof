# Proof for ExitProof

This folder maps the [judging criteria](https://hack.produck.dev/quack) to what the repository can show today. Anything we have not recorded says **not yet recorded**.

Most runs here used **simulated services**. They do not show behavior against live GitHub, Clerk or Asana. **The first full live case is partly complete** ([live notes](live/README.md)): it paused before the verifier ran. Separately, the [live old deploy-key test passed](live/README.md) on 1 January 2027 (the same key still cloned the private repo after its creator was removed from the GitHub org and received `404`).

## 01 Product quality

> Does it work, is it useful and is it well built.

### Does it work

Recorded on 1 January 2027 (IST) at commit `5997eb6`.

| Check | Result in the output | Output |
| --- | --- | --- |
| Type check and tests | 425 of 425 tests passed | [check.txt](runs/check.txt) |
| Production build | Exit code 0 | [build.txt](runs/build.txt) |
| Full-system fault cases | 24 of 24 passed | [full-system.txt](runs/full-system.txt) |
| In-memory fault seeds | 10,000 of 10,000 passed | [faults-memory.txt](runs/faults-memory.txt) |
| PostgreSQL 17 fault seeds | 12 of 12 passed | [faults-postgres.txt](runs/faults-postgres.txt) |
| PostgreSQL 17 connector locking | 50 of 50 rounds passed | [connector-locking.txt](runs/connector-locking.txt) |
| Docker demo, normal | 8 closed, 1 unknown, 1 delete attempt for the key, 0 worker restarts | [docker-normal.txt](runs/docker-normal.txt) |
| Docker demo, crash after deleting a key | 8 closed, 1 unknown, 1 delete attempt for the key, 1 worker restart | [docker-crash.txt](runs/docker-crash.txt) |

Later changes are covered by CI, which passed 430 tests for 1.0.2 ([reliability report](../docs/RELIABILITY.md)).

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

### Before and after

The old deploy key [cloned the private repository](live/README.md) after its owner had been removed. After ExitProof deleted it, [the clone was refused](live/deleted-key-clone.png).

### Live plan

[The plan of the first live case](live/live-plan.png), just before approval: four ways in and seven tasks across GitHub, Clerk and Asana.

### Produck connections

The Produck account used for the live checks, with GitHub, Asana and a Clerk test instance connected. It shows that the connections exist. It does not show any call, run or build trace.

![Produck connections page showing GitHub, Asana and a Clerk test instance connected](screenshots/produck-connections.png)

## 02 Verified build trace

The organisers told teams on the hosted MCP router that their Produck MCP calls and workflows are what is looked at for build trace and reuse, where applicable. ExitProof is such a team. The calls are made by [the router](../src/router/produck-mcp.ts), and what ran live is in [the probe results](../docs/PROBE-RESULTS.md) and [live notes](live/README.md). The quotes below are from the official event page.

> A paired harness and passing produck check runs.

- **MCP call trace recorded:** [evidence/live/produck-calls.md](live/produck-calls.md) lists all recorded Produck REST `/api/v1/search`, REST `/api/v1/call`, MCP `search`, and MCP `execute` calls (route, channel, read/write, pass/fail, time/latency), describes the Find → Approve → Cut → Prove workflow, and records **`10` credits used total** (`500` → `495` at `15:16 IST` → **`490 credits left`** at `19:04 IST`).
- **`/find-workflow` and `produck check`:** **plugin not installed, not run.** The marketplace plugin entry (`produck@produck 0.2.0-932.1`) was registered via `npx`, but neither the `claude` CLI nor `~/.produck/bin/produck` is installed or paired on this machine.
- **Produck's own usage record:** **306** runs of our connected apps: 176 on 1 January and 130 on 31 December (UTC days), with 490 of 500 credits left. It does not say which runs were MCP or REST, or list single calls.

![Produck credit history: 176 runs today, 130 yesterday, balance 490](screenshots/produck-credit-history.png)

Related: [probe results](../docs/PROBE-RESULTS.md) and [live notes](live/README.md).

## 03 Reuse lift

> A cold run against a Produck replay: pass rate, turns and time.

**Not recorded.** The Produck plugin is not installed or paired on this machine (no `claude` CLI and no `~/.produck/bin/produck`), so Produck cannot save or load a workflow here. No cold run or replay timing was run, and no numbers were estimated.

## Submission requirements

| Item | Status |
| --- | --- |
| Public repository | [github.com/Barathkumar-17/ExitProof](https://github.com/Barathkumar-17/ExitProof) |
| Demo video, 3 minutes or less | Uploaded with the submission |
| Short write-up with how Produck was used | [Write-up](../docs/SUBMISSION.md) |
| Deployed URL (optional) | [Live demo](https://exitproof-xdun.onrender.com), simulated services |
