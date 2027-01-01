# Live test results (first full live case paused on GitHub org permission)

Recorded on **1 January 2027 (IST)** against our disposable test organization, private demo repository, Clerk dev instance, and private Asana project. No emails, account IDs, tokens or raw service replies are included here. The screenshot shows teammates' names and the test organization's name.

Full details and route observations are in [docs/PROBE-RESULTS.md](../../docs/PROBE-RESULTS.md).

## First full live case (`18:19–18:43 IST`, `1c133d1` + `b337c0a`, currently `paused`)

- **Approved by Bowsi at `18:36:34 IST`** (plan `v1`, `11` steps: `4` access cuts + `7` task handovers).
- **Why GitHub returned `403`:** Produck's default GitHub connection does not request the `admin:org` permission, and the test organization had already approved the connection. We reported it, and Produck replied that they are looking into it.

![The live plan before approval: four ways in to cut and seven tasks to hand over, across GitHub, Clerk and Asana. Emails are blacked out.](live-plan.png)

*The live plan just before approval, with emails blacked out. The app hid its "Live services" label at this window width, which we have since fixed.*

- **Earlier discovery bug caught & fixed (`b337c0a`):** Produck/Composio double-wraps `asana.task.list` as `{ data: { data: [...], next_page }, next_page }` and strips dotted `opt_fields` (`gid`, `assignee.gid`, `projects.gid`).
- **Second live bug caught & fixed:** `asana.task.get` also stripped dotted `opt_fields: "gid,assignee.gid"`, causing `AS2` read-back to return `uncertain` even after `PUT /tasks/{task_gid}` succeeded. Fixed by omitting `opt_fields` on `asana.task.get`.
- **Per-action result (case state vs independent read-back at `18:43 IST`):**

| Action | Case state | Independent read-back (`18:43 IST`) |
| --- | --- | --- |
| `GH3` — Delete `old-laptop` deploy key | **`done`** (1 attempt, `18:36:40`) | **Deleted** (`throwaway-probe-2` kept) |
| `GH1` — Remove GitHub org membership | **`paused`** (`permission`, `needs_person`) | **Still a member** (`count: 2`) — the connection lacks `admin:org` |
| `GH4` — Reassign 4 GitHub issues (`#1`–`#4`) | **`pending`** (`0` attempts) | Waited behind paused `GH1` (as designed) |
| `CL1` — Ban Clerk test account | **`done`** (1 attempt, `18:36:53`) | **`banned: true`** (`200`) |
| `AS1` — Remove from private Asana project | **`done`** (1 attempt, `18:36:59`) | **`private`, `membersCount: 1`, leaver absent, owner retained** |
| `AS2` — Reassign 3 Asana tasks | **`failed`** (`retry_limit`, 5 `uncertain`) | Configured test task already assigned to successor when read without `opt_fields` |

- **Case status:** `paused` at the `18:40:23 IST` snapshot. Later GitHub attempts, up to `18:50`, were refused too ([call trace](produck-calls.md)). Final verifier verdicts have **not** run yet because `GH1` is still paused — no item is reported as `closed` yet.
- **Note on isolation:** GitHub pausing on `403 permission` did **not** stop Clerk (`CL1`) or Asana (`AS1`), and `GH4` did **not** run before `GH1`.

## The deleted key no longer clones (`19:21 IST`)

| Time (IST) | What happened with the old deploy key |
| --- | --- |
| `14:36` and `14:37` | Leaver already removed from the organization by hand: the key **still cloned** the private repository |
| `18:36` | ExitProof deleted the key in the live case |
| `19:21` | Clone refused: **`Permission denied (publickey)`** |

![Terminal at 19:21 IST: git clone with the exitproof-test key fails with Permission denied (publickey)](deleted-key-clone.png)

*The computer name is hidden. The key carries the label `exitproof-test`, which the leaver was told to use for the one test key. We did not record its fingerprint during the earlier clones, so the match rests on that label.*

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
| Pending organization invitations | `14:43` | Empty on GitHub website *(Produck `invitations` route blocked at that time)* |
| `github:get:/orgs/{org}/memberships/{username}` after removal | `14:40` | Returned **`502`** instead of `404` *(matches deleted-key `502` quirk)* |
| Test issues `#1` and `#2` assignees after removal | `14:43` | **Cleared / unassigned** on GitHub website *(Produck issue routes blocked at that time)* |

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

- **Part 3 — Full live case:** run in part (see above). Not finished: no verifier verdicts.
- **Part 4 — Live crash recovery recording** (`crash_after_write:GH3`): **not tested**.
- **Part 6 — Produck `produck check` and replay comparison**: marketplace entry registered (`produck@produck 0.2.0-932.1`), but the plugin is not installed or paired, but `claude` and `~/.produck/bin/produck` are not installed on this machine; **not tested**.
- **Part 7 — Optional live upgrade checks** (ghost scan inventory, monitoring cycle, key replacement, third-party connector): **not tested** (`0` compatible connector routes found across the 3 connected services).
