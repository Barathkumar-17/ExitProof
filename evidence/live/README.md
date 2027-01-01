# Live test results (partial — full live case blocked on Produck)

Recorded on **1 January 2027 (IST)** against our disposable test organization, private demo repository, Clerk dev instance, and private Asana project. No account names, emails, account IDs, tokens, or raw service replies are included here.

Full details and route observations are in [docs/PROBE-RESULTS.md](../../docs/PROBE-RESULTS.md).

> **Update, 1 January 2027.** Produck told us later on 1 January that it had fixed all six routes and the `502` on removed members. We have not rerun the live case since. The notes below record what we saw at the time.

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

## Current blocker for Part 3 (full live case)

Clerk (`5/5`) and Asana (`8/8`) routes all report `auth_policy: managed, auth_status: ready`. Six GitHub routes in Produck are not wired to the managed GitHub connection:

- `github:get:/orgs/{org}/repos` (`public`)
- `github:get:/repos/{owner}/{repo}/issues` (`public` — `404` on private repo with 2 open issues)
- `github:get:/orgs/{org}/outside_collaborators` (`connect_required`)
- `github:get:/orgs/{org}/invitations` (`connect_required`)
- `github:get:/repos/{owner}/{repo}/issues/{issue_number}` (`connect_required`)
- `github:get:/repos/{owner}/{repo}/assignees/{assignee}` (`connect_required`)

## Not tested yet

- **Part 3 — Full live case** (end-to-end run from discovery to report, plus post-deletion clone check): **blocked** on the Produck GitHub routes above.
- **Part 4 — Live crash recovery recording** (`crash_after_write:GH3`): **not tested**.
- **Part 6 — Produck `produck check` and replay comparison**: plugin installed (`produck@produck 0.2.0-932.1`, scoped to this folder); check and replay **not yet run**.
- **Part 7 — Optional live upgrade checks** (ghost scan inventory, monitoring cycle, key replacement, third-party connector): **not tested**.
