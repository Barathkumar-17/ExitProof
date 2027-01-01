# Produck probe results

Bowsi owns this file. Do not paste keys, emails or full responses.

| Check | Result | Notes |
| --- | --- | --- |
| Produck key works | Working | Rotated `pk_live_` key accepted across REST `/api/v1/search`, `/api/v1/call`, and MCP `/mcp`. `24/24` routes resolve cleanly (`0` issues on `npm run probe`). |
| GitHub reads | Passing (REST + MCP, 100% routes `ready`) | REST `/api/v1/call`: `repo.get` (`200`, private repo), `member.get` (`200`, `{ membership }`), and `key.list` (`200`, `{ deploy_keys }`, `added_by` returned as login string) all pass (`0` issues). MCP `execute` passes `OK github admin=true` and discovers the leaver org membership and `old-laptop` deploy key (with `produck.getRoute` fallback for `github.me` search misses, `9183293`). On 1 Jan 2027 (`17:52 IST`), all 6 previously blocked GitHub routes were retested and confirmed **`auth_policy: managed, auth_status: ready`** with `200` responses: `orgs/{org}/repos` (`{ details: [...] }`, len `1`), `repos/{owner}/{repo}/issues` (`{ issues: [...] }`, 4 open issues assigned to the test leaver), `orgs/{org}/outside_collaborators` (`{ collaborators: [] }`), `orgs/{org}/invitations` (`{ details: [] }`), `repos/{owner}/{repo}/issues/{issue_number}` (flat issue object, `#1` & `#2` verified), and `repos/{owner}/{repo}/assignees/{assignee}` (`200`, `{ details }`). `github-pages.ts` updated (`36aac00`) to accept the live `details` and `collaborators` wrappers without allowing ambiguous envelopes. |
| GitHub writes | Passing (with `502` read quirk) | `npm run probe:write` deleted a throwaway deploy key (`router=200 provider=200`). Follow-up `github:get:/repos/{owner}/{repo}/keys/{key_id}` returned `router=200 provider=502` (`{"error":"composio_tool_failed"}`) instead of `404`. `github:get:/orgs/{org}/memberships/{username}` also returned `502` for a removed member (1 Jan 2027, `14:40 IST`). ExitProof treats `502` as `inconclusive` / `unknown` (never `closed`). |
| Clerk reads | Passing (REST + MCP) | Connected via **Indexed service** with updated test user ID (kept out of repo). REST `clerk:get:/users/{user_id}` passes (`200`). MCP `execute` passes `OK clerk admin=true` and discovers 1 leaver account. All 5 Clerk routes report `auth_policy: managed, auth_status: ready`. |
| Clerk writes | Passing (verified) | `npm run probe:write`: `ban` (`200`) → fresh `get` confirmed `banned: true` (`200`) → `unban` (`200`). |
| Asana reads | Passing (REST + MCP, `admin=true`) | REST `workspace.members` (`200`), `project.get` (`200`), and `task.get` (`200`) pass. MCP `execute` passes `OK asana admin=true` (active owner of private project) and discovers 1 leaver project membership with no privacy blocker. All 8 Asana routes report `auth_policy: managed, auth_status: ready`. Passing `opt_fields` on `asana:get:/projects/{project_gid}` caused `502 composio_tool_failed` in Produck/Composio; fixed by omitting `opt_fields` (`80915ac`). |
| Asana writes | `200` returned (verify name in UI) | `npm run probe:write`: `task.update` returned `router=200 provider=200` and follow-up `task.get` returned `200`. Response snippet truncated at 1,500 chars before confirming the new name — check the throwaway task title directly in Asana UI. |
| Asana private project removal (`AS1`) | **Passed** (1 Jan 2027, `18:36:59 IST`) | Executed inside the first full live case (`accepted`, 1 attempt). Fresh `asana.project.get` (`200`, `18:43 IST`) confirmed `privacy_setting: "private"`, `membersCount: 1`, leaver absent, and owner retained. Workspace removal is outside the agreed AS1 scope. |
| Deploy key clones before removal | **Passed** (1 Jan 2027, `14:32 IST`) | Read-only `old-laptop` deploy key (attributed to the test leaver) cloned the private demo repository while the leaver was still an organization member. |
| Same key clones after member removal | **Passed — still clones** (1 Jan 2027, `14:36` & `14:37 IST`) | After removing the leaver from the GitHub organization (before `14:36 IST`), the private repo returned `404` to the leaver in both the browser and the GitHub API (`14:37 IST`). Pending invitations were empty (GitHub UI), and `/orgs/{org}/members` confirmed the leaver absent (`200`, `count: 1`, `14:40 IST`). The same `old-laptop` key still cloned the private repo at `14:36` and `14:37 IST`. *(An earlier mislabelled run at `14:32:40` was ignored because the leaver was still a member.)* |
| `added_by` remains after removal | **Yes** (1 Jan 2027, `14:40 IST`) | Fresh `github:get:/repos/{owner}/{repo}/keys` (`200`, `truncated: false`) after org removal still listed `old-laptop` (`read_only: true`), and `added_by` remained set to the test leaver. |
| Assignees after removal | **Cleared / unassigned** (1 Jan 2027, `14:43 IST`) | Checked on the GitHub website after org removal: test issues `#1` and `#2` were unassigned (Produck issue routes were blocked at that time). |
| MCP `execute` example works | Passing (3/3, `admin=true`) | `scripts/describe-router.mjs` succeeded and saved `docs/PRODUCK-TOOLS.md`. `scripts/live-check.ts` exits `0` with `admin=true` and `1` discovered leaver item on **all 3 services** (GitHub, Clerk, Asana) through MCP `execute`. |
| Status and `Retry-After` are visible | Confirmed (REST envelope) | REST `/api/v1/call` wraps provider responses in HTTP `200` with `{ route_id, status, headers, body, body_truncated, validation_warnings, latency_ms }`. `Retry-After` header propagation not yet triggered by a `429`. |
| Credits used per search and call | `10` used (`490` left) | Starting balance observed in UI: `500` credits. Produck Connections screenshot at `15:16 IST` (1 Jan 2027) showed `495 credits left` after probes, read checks, and Part 2. After the live case the balance was `490`. |

## Produck response fields observed

- **REST `/api/v1/search`:** matches all 24 routes across `github` (11), `clerk` (5), and `asana` (8).
- **REST `/api/v1/call`:** HTTP `200` envelope with `{ route_id, status, headers, body, body_truncated, validation_warnings, latency_ms }`.
- **GitHub wrapped bodies:**
  - `github:get:/orgs/{org}/memberships/{username}` returns `{ membership: { state, role, user, direct_membership, ... } }`.
  - `github:get:/repos/{owner}/{repo}/keys` returns `{ deploy_keys: [...] }`.
- **Asana bodies:**
  - `asana:get:/workspaces/{workspace_gid}/workspace_memberships` returns `{ data: [...] }`.
  - `asana:get:/projects/{project_gid}` returns `{ data: { gid, name, privacy_setting, owner, members, ... } }` (`opt_fields` triggers `502 composio_tool_failed`, so omit it).
  - `asana:get:/tasks/{task_gid}` returns `{ data: { gid, name, assignee, completed, ... } }`.
  - `asana:post:/projects/{project_gid}/removeMembers` OpenAPI schema defines `requestBody.data.members` as a comma-separated string (not an array).
- **REST `/api/v1/routes/{id}`:** returns `{ routeId, providerId, providerType, method, path, urlTemplate, summary, contentType, card, sourceAnchor, verified2xxCount, auth_policy, auth_status, learned_quirks, schema, deprecated }`.
- **MCP `search`:** input `{ code: "async () => { ... }" }`. Returns `structuredContent: { result, error, logs, latency_ms }`.
- **MCP `execute`:** input `{ code: "async () => { ... }" }` with `produck.call({ route_id, path_params?, query?, headers?, body? })`.

## First full live case (1 Jan 2027, `18:19–18:43 IST`, partial — paused on `GH1` permission)

Started from `main` at `1c133d1` (with `asana.ts` double-envelope fix `b337c0a`). Case approved by Bowsi at `18:36:34 IST` (`v1`, `11` steps: `4` access cuts + `7` task handovers). No keys, emails, account IDs, or raw replies are recorded here.

| Action | Case state | Real service read-back (`18:43 IST`) | Notes |
| --- | --- | --- | --- |
| `GH3` — Delete `old-laptop` deploy key | **`done`** (1 attempt, `18:36:40`) | **Deleted** (`throwaway-probe-2` kept) | Matched real state. |
| `GH1` — Remove GitHub org membership | **`paused`** (`permission`, `needs_person`) | **Still a member** (`count: 2`) | `DELETE /orgs/{org}/memberships/{username}` returned `403 permission`. Later attempts, up to `18:50`, were refused too ([call trace](../evidence/live/produck-calls.md)). Needs **`admin:org`** OAuth scope (or fine-grained `Members: Read and write`) + org OAuth app approval. |
| `GH4` — Reassign 4 GitHub issues (`#1`–`#4`) | **`pending`** (`0` attempts) | Not changed yet | Correctly waited behind paused `GH1` (access before handover). |
| `CL1` — Ban Clerk test account | **`done`** (1 attempt, `18:36:53`) | **`banned: true`** (`200`) | Matched real state. |
| `AS1` — Remove from private Asana project | **`done`** (1 attempt, `18:36:59`) | **`private`, `membersCount: 1`, leaver absent, owner retained** | Matched real state. |
| `AS2` — Reassign 3 Asana tasks | **`failed`** (`retry_limit`, 5 `uncertain`) | Configured test task read **assigned to successor** (`assigneeIsAdmin: true`) when queried without `opt_fields` | `asana.task.get` passed `opt_fields: "gid,assignee.gid"`, which Produck/Composio stripped (`composio_execution_message`), causing false `uncertain` read-backs. Fixed by omitting `opt_fields` on `asana.task.get`. |

**Case status at `18:40:23 IST`:** `paused` (verifications have not run yet because `GH1` is still paused, so no item has a final report verdict yet). Do not treat any item as `closed` until ExitProof's verifier completes.

## Decision at C1 (updated with private project switch)

Reconciled with `24/24` routes + `7/7` reads passing on `npm run probe`, `3/3` `admin=true` + discovery passing on `scripts/live-check.ts`, and earlier `npm run probe:write` results:
- **GitHub:** Reads (`4/4`) and deploy-key delete (`200`) pass. Follow-up single-key `GET` on a deleted key returned `502 composio_tool_failed` instead of `404` — ExitProof never trusts `502` as `closed`. Mixed-case `added_by` fixed in `def66b1`. `github.me` deterministic `getRoute` fallback added in `9183293`.
- **Clerk:** Reads (`200`), discovery (`1` item), and full write cycle (`ban` → `banned: true` verified → `unban`) pass.
- **Asana:** Team agreed on December 31 to scope `AS1` to membership in **one private project** owned by an active connected user (`docs/DECISIONS.md`). Omitting `opt_fields` fixed `asana.project.get` `502` (`80915ac`); `scripts/live-check.ts` now passes `OK asana admin=true` and discovers `1` leaver membership with no privacy blocker. The live `asana.project.remove` and its read-back passed on 1 January (see `AS1` above).
