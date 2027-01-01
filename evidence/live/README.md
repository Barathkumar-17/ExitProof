# Live test results (routes fixed; full live case pending run)

Recorded on **1 January 2027 (IST)** against our disposable test organization, private demo repository, Clerk dev instance, and private Asana project. No account names, emails, account IDs, tokens, or raw service replies are included here.

Full details and route observations are in [docs/PROBE-RESULTS.md](../../docs/PROBE-RESULTS.md).

> **Update, 1 January 2027 (`17:55 IST`).** Retested all six previously blocked GitHub routes through Produck MCP: **all 6/6 now report `auth_policy: managed, auth_status: ready`** and return `200` (bringing all `30/30` allowlisted routes to `ready`). No full live case has been started yet (`0` rows in `exitproof_live`).

## Old deploy-key test (Part 2 — passed)

Tests ExitProof's core claim: removing a departing member from a GitHub organization does **not** revoke a repository deploy key that person added.

| Check | Time (IST) | Result |
| --- | --- | --- |
| Read-only `old-laptop` key clones private repo (leaver still a member) | `14:32` | **Cloned** |
| Leaver removed from GitHub organization (key left untouched) | before `14:36` | Done on GitHub website (exact minute not recorded) |
| Leaver tries to open private repo (browser + GitHub API) | `14:37` | **`404`** in both browser and API |
| Same `old-laptop` key clones private repo (leaver removed) | `14:36` & `14:37` | **Still cloned** |
| `github:get:/repos/{owner}/{repo}/keys` after removal | `14:40` | `200`, not truncated; `old-laptop` still listed, `added_by` still set to the leaver |
| `github:get:/orgs/{org}/members` after removal | `14:40` | `200`, not truncated, managed auth; `count: 1`, leaver absent |
| Pending organization invitations | `14:43` | Empty on GitHub website *(Produck `invitations` route still blocked)* |
| `github:get:/orgs/{org}/memberships/{username}` after removal | `14:40` | Returned **`502`** instead of `404` *(matches deleted-key `502` quirk)* |
| Test issues `#1` and `#2` assignees after removal | `14:43` | **Cleared / unassigned** on GitHub website *(Produck issue routes still blocked)* |

An earlier run labelled "after" at `14:32:40` was ignored because the leaver was still an organization member at that time.

## Router fix during live setup (`bowsi/live-results`)

- **`aafcb91` / `248734c`:** `extractEnvelope` in `src/router/produck-mcp.ts` previously turned HTTP `404` responses wrapped in `isError` into `RouterError("invalid_route")` because `"route_id"` + `"Not Found"` matched `/route.*not found/i`. It now preserves non-2xx HTTP call envelopes inside `isError` and still throws on `isError` with `200` or `204`.

## Retest after Produck fix (`17:52–17:55 IST`, `bowsi/final-live-run`)

- **All 6 previously blocked GitHub routes now return `auth_policy: managed, auth_status: ready` and HTTP `200`:**
  - `github:get:/orgs/{org}/repos` → `{ details: [...] }` (len `1`)
  - `github:get:/repos/{owner}/{repo}/issues` → `{ issues: [...] }` (4 open issues, all 4 assigned to the test leaver)
  - `github:get:/orgs/{org}/outside_collaborators` → `{ collaborators: [...] }` (len `0`)
  - `github:get:/orgs/{org}/invitations` → `{ details: [...] }` (len `0`)
  - `github:get:/repos/{owner}/{repo}/issues/{issue_number}` → flat issue object (`#1` and `#2` verified `200`)
  - `github:get:/repos/{owner}/{repo}/assignees/{assignee}` → `{ details }` (`200`)
- **Live wrapper bug fixed (`36aac00`):** Updated `src/providers/github-pages.ts` (+ regression test in `test/providers/github-absence.test.ts`, `22/22` tests passed) to accept `details` (`repo.list`, `invitation.list`) and `collaborators` (`outside.list`) while still rejecting ambiguous multi-key envelopes.
- **Starting state ready:** `scripts/live-check.ts` exited `0` (`3/3` `admin=true`), test leaver is back in `/orgs/{org}/members` (`count: 2`), `old-laptop` (`read_only: true`) is still attributed to the leaver, and `http://localhost:3000` serves `Live services`.
- **Upgrade 8 connector check:** `connectorRouter().search(...)` returned `0` compatible routes on `github`, `clerk`, and `asana` (none expose two static `GET` routes with integer `?page=<n>` pagination and a nullable integer `next` field).

## Not tested yet

- **Part 3 — Full live case** (end-to-end run from discovery to report, plus post-deletion clone check): **unblocked, not yet run** (`0` cases in `exitproof_live`).
- **Part 4 — Live crash recovery recording** (`crash_after_write:GH3`): **not tested**.
- **Part 6 — Produck `produck check` and replay comparison**: plugin installed (`produck@produck 0.2.0-932.1`, scoped to this folder), but `claude` and `~/.produck/bin/produck` are not installed on this machine; **not tested**.
- **Part 7 — Optional live upgrade checks** (ghost scan inventory, monitoring cycle, key replacement, third-party connector): **not tested** (`0` compatible connector routes found across the 3 connected services).
