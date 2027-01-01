# Produck call trace

Compiled on **1 January 2027 (IST)** from [docs/PROBE-RESULTS.md](../../docs/PROBE-RESULTS.md), [evidence/live/README.md](README.md) (including commit `40fbf07` on `bowsi/asana-task-list-fix`), local `probe-report.json` metadata, and read-only timestamps from the local `exitproof_live` PostgreSQL database. No keys, tokens, emails, account IDs, or raw service replies are recorded here.

## Account, credits, and plugin status

- **Produck account:** Connected GitHub account is **`bowsii`**; connected Asana account label is **`asana_steek-icing`** (Produck dashboard account display name is not recorded in the repository; the same Produck account holds the connected GitHub, Clerk test instance, and Asana accounts shown in [produck-connections.png](../screenshots/produck-connections.png)).
- **Credits used:** Starting balance observed in UI was **`500`** credits. At **`15:16 IST`** (1 Jan 2027), the dashboard showed **`495 credits left`** (`5` used). At **`19:04 IST`** (1 Jan 2027, after the 6-route retest, `live-check.ts`, and the `18:19–18:50 IST` live case attempt), the dashboard showed **`490 credits left`** (**`10` credits used total**).
- **Produck plugin / `/find-workflow` / `produck check`:** **plugin not installed, not run.** Although `npx --allow-git=all github:tryproduck/produck-plugin` registered the marketplace entry (`produck@produck 0.2.0-932.1`, scoped to this folder), neither the `claude` CLI nor `~/.produck/bin/produck` is installed or paired on this machine, so no session was paired, `/find-workflow` could not be executed, and no `produck check` run exists.
- **Usage record:** [Produck's credit history](../screenshots/produck-credit-history.png) shows **306** runs of our connected apps: 176 on 1 January and 130 on 31 December (UTC days). It does not say which runs were MCP or REST, or list single calls. Its two rounded entries (5 and 4) differ by 1 from the 10 credits the balance shows.

## Workflow traced

ExitProof runs all live provider calls through Produck's hosted MCP server (`src/router/produck-mcp.ts`):

1. **Find** — MCP `search` (`produck.search` + `produck.getRoute`) resolves only routes listed in `src/router/allowlist.ts`, then MCP `execute` (`produck.call`) runs read-only `GET` calls to match accounts and list access/work. No writes occur.
2. **Approve** — A human reviews the exact discovered plan and holds the approve button (`plan.approved` recorded in PostgreSQL at `18:36:34 IST` for plan `v1`). Zero Produck calls occur during approval.
3. **Cut** — MCP `execute` runs only the approved writes in order (access before handover within each service; services independent). A `403 permission` on GitHub org removal (`GH1`) paused GitHub cleanly without blocking Clerk (`CL1`) or Asana (`AS1`), and held back `GH4`.
4. **Prove** — MCP `execute` runs independent read-only checks after writes finish. On the paused case below, Prove has **not** run yet because `GH1` remains paused.

## 1. REST probe calls (`probe-report.json`, `2027-01-01 00:12:13 IST` / `2026-12-31T18:42:13.582Z`)

Base URL: `https://agentic.tryproduck.com/api/v1` (`wrote: false`).

### Route searches (`POST /api/v1/search`) — 24/24 passed

| Service | Route | Channel | Type | Result | Time (IST) |
| --- | --- | --- | --- | --- | --- |
| GitHub | `GET /repos/{}/{}` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| GitHub | `GET /orgs/{}/memberships/{}` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| GitHub | `DELETE /orgs/{}/memberships/{}` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |
| GitHub | `GET /repos/{}/{}/keys` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| GitHub | `GET /repos/{}/{}/keys/{}` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| GitHub | `DELETE /repos/{}/{}/keys/{}` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |
| GitHub | `POST /repos/{}/{}/issues/{}/assignees` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |
| GitHub | `DELETE /repos/{}/{}/issues/{}/assignees` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |
| GitHub | `GET /repos/{}/{}/issues/{}` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| GitHub | `GET /repos/{}/{}/issues` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| GitHub | `GET /user` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Clerk | `GET /users` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Clerk | `GET /users/{}` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Clerk | `GET /sessions` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Clerk | `POST /users/{}/ban` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |
| Clerk | `POST /users/{}/unban` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |
| Asana | `GET /workspaces/{}/workspace_memberships` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Asana | `GET /users/{}` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Asana | `GET /tasks` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Asana | `GET /tasks/{}` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Asana | `PUT /tasks/{}` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |
| Asana | `POST /workspaces/{}/removeUser` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |
| Asana | `GET /projects/{}` | REST `/api/v1/search` | Read | Pass (`200`, matched) | `00:12:13` |
| Asana | `POST /projects/{}/removeMembers` | REST `/api/v1/search` | Read (metadata) | Pass (`200`, matched) | `00:12:13` |

### Probe reads (`POST /api/v1/call`) — 7/7 passed

| Route / probe | Channel | Type | Result | Latency / Time (IST) |
| --- | --- | --- | --- | --- |
| `github:get:/repos/{owner}/{repo}` | REST `/api/v1/call` | Read | Pass (`router=200`, `provider=200`) | `1825 ms` (`00:12:13`) |
| `github:get:/orgs/{org}/memberships/{username}` | REST `/api/v1/call` | Read | Pass (`router=200`, `provider=200`) | `1860 ms` (`00:12:13`) |
| `github:get:/repos/{owner}/{repo}/keys` | REST `/api/v1/call` | Read | Pass (`router=200`, `provider=200`) | `1451 ms` (`00:12:13`) |
| `clerk:get:/users/{user_id}` | REST `/api/v1/call` | Read | Pass (`router=200`, `provider=200`) | `478 ms` (`00:12:13`) |
| `asana:get:/workspaces/{workspace_gid}/workspace_memberships` | REST `/api/v1/call` | Read | Pass (`router=200`, `provider=200`) | `1537 ms` (`00:12:13`) |
| `asana:get:/projects/{project_gid}` | REST `/api/v1/call` | Read | Pass (`router=200`, `provider=200`) | `1591 ms` (`00:12:13`) |
| `asana:get:/tasks/{task_gid}` | REST `/api/v1/call` | Read | Pass (`router=200`, `provider=200`) | `1701 ms` (`00:12:13`) |

### Earlier throwaway write probe (`npm run probe:write`, 31 Dec 2026)

Exact timestamps were not persisted after the later read-only `probe-report.json` overwrote the file; outcomes are recorded in [docs/PROBE-RESULTS.md](../../docs/PROBE-RESULTS.md):

| Route | Channel | Type | Result | Notes |
| --- | --- | --- | --- | --- |
| `github:delete:/repos/{owner}/{repo}/keys/{key_id}` | REST `/api/v1/call` | Write | Pass (`router=200`, `provider=200`) | Deleted throwaway deploy key |
| `github:get:/repos/{owner}/{repo}/keys/{key_id}` | REST `/api/v1/call` | Read | Fail (`router=200`, `provider=502`) | `composio_tool_failed` instead of `404` |
| `clerk:post:/users/{user_id}/ban` | REST `/api/v1/call` | Write | Pass (`200`) | Throwaway test user |
| `clerk:get:/users/{user_id}` | REST `/api/v1/call` | Read | Pass (`200`) | Confirmed `banned: true` |
| `clerk:post:/users/{user_id}/unban` | REST `/api/v1/call` | Write | Pass (`200`) | Restored test user |
| `asana:put:/tasks/{task_gid}` | REST `/api/v1/call` | Write | Pass (`200`) | Throwaway task rename |
| `asana:get:/tasks/{task_gid}` | REST `/api/v1/call` | Read | Pass (`200`) | Response snippet truncated in probe report |

## 2. MCP read checks, Part 2 verification, and route retests (1 Jan 2027, IST)

| Route | Channel | Type | Result | Time (IST) |
| --- | --- | --- | --- | --- |
| `github:get:/repos/{owner}/{repo}/keys` | MCP `execute` | Read | Pass (`200`, not truncated; `old-laptop` present, `added_by` stayed) | `14:40` |
| `github:get:/orgs/{org}/members` | MCP `execute` | Read | Pass (`200`, managed auth, `count: 1`, leaver absent) | `14:40` |
| `github:get:/orgs/{org}/invitations` | MCP `execute` | Read | Fail (`transport_error`, `connect_required` prior to Produck fix) | `14:40` |
| `github:get:/orgs/{org}/memberships/{username}` | MCP `execute` | Read | Fail (`502` on removed member instead of `404`) | `14:40` |
| `github:get:/orgs/{org}/members` | MCP `execute` | Read | Pass (`200`, `count: 2`, leaver rejoined) | `15:13` |
| 6 GitHub routes (`repos`, `issues`, `outside_collaborators`, `invitations`, `issue.get`, `assignee.check`) | MCP `search` (`getRoute`) | Read | Pass (all 6 `auth_policy: managed, auth_status: ready`) | `17:52` |
| `github:get:/orgs/{org}/repos` | MCP `execute` | Read | Pass (`200`, `{ details: [...] }`, len `1`) | `17:52` |
| `github:get:/repos/{owner}/{repo}/issues` | MCP `execute` | Read | Pass (`200`, `{ issues: [...] }`, 4 open issues) | `17:52` |
| `github:get:/repos/{owner}/{repo}/issues/{issue_number}` (`#1`, `#2`) | MCP `execute` | Read | Pass (`200`, flat issue object) | `17:52` |
| `github:get:/orgs/{org}/invitations` | MCP `execute` | Read | Pass (`200`, `{ details: [] }`) | `17:52` |
| `github:get:/orgs/{org}/outside_collaborators` | MCP `execute` | Read | Pass (`200`, `{ collaborators: [] }`) | `17:52` |
| `github:get:/repos/{owner}/{repo}/assignees/{assignee}` | MCP `execute` | Read | Pass (`200`, `{ details }`) | `17:52` |
| `scripts/live-check.ts` (GitHub, Clerk, Asana) | MCP `search` + `execute` | Read | Pass (`3/3` `admin=true`) | `17:55` |
| `connectorRouter().search` (`github`, `clerk`, `asana`) | MCP `search` (`search` + `getRoute`) | Read | Pass (no errors; `0` compatible static-GET/page-paginated routes) | `17:55` |

## 3. First full live case trace (1 Jan 2027, IST — currently `paused`)

Case created at `18:19:34 IST` (`exitproof_live`, local database), plan `v1` approved at `18:36:34 IST`. Recorded as read-only snapshot from `exitproof_live` (no changes made while collecting this trace).

| Stage / Step | Route | Channel | Type | Result | Time (IST) |
| --- | --- | --- | --- | --- | --- |
| Find (attempt 1) | GitHub, Clerk, Asana reads | MCP `search` + `execute` | Read | Fail (`asana.task.list` double-wrapped response) | `18:19:36–18:20:12` |
| Find (attempt 2, after `b337c0a`) | GitHub, Clerk, Asana reads | MCP `search` + `execute` | Read | Pass (`5/5` identities, `11` items, `0` blockers) | `18:23:39–18:24:16` |
| Approve | — (local PostgreSQL only) | None | None | Plan `v1` approved | `18:36:34` |
| Cut — step 1 (`GH3`) | `github:delete:/repos/{owner}/{repo}/keys/{key_id}` | MCP `execute` | Write | Pass (`accepted`, attempt 1) | `18:36:38–18:36:40` |
| Cut — step 2 (`GH1`, att 1–6) | `github:delete:/orgs/{org}/memberships/{username}` | MCP `execute` | Write | Fail (`needs_person` / `permission`, 6 attempts; Composio OAuth lacks `admin:org`) | `18:36:45–18:50:05` |
| Cut — step 3 (`CL1`) | `clerk:post:/users/{user_id}/ban` | MCP `execute` | Write | Pass (`accepted`, attempt 1) | `18:36:52–18:36:53` |
| Cut — step 4 (`AS1`) | `asana:post:/projects/{project_gid}/removeMembers` | MCP `execute` | Write | Pass (`accepted`, attempt 1) | `18:36:56–18:36:59` |
| Cut — step 9 (`AS2` task 1, att 1–5) | `asana:put:/tasks/{task_gid}` + `asana:get:/tasks/{task_gid}` | MCP `execute` | Write + read-back | Fail (`uncertain` × 5 → `retry_limit`; `opt_fields` stripped on read-back) | `18:37:02–18:39:36` |
| Cut — step 10 (`AS2` task 2, att 1–5) | `asana:put:/tasks/{task_gid}` + `asana:get:/tasks/{task_gid}` | MCP `execute` | Write + read-back | Fail (`uncertain` × 5 → `retry_limit`; `opt_fields` stripped on read-back) | `18:37:09–18:39:47` |
| Cut — step 11 (`AS2` task 3, att 1–5) | `asana:put:/tasks/{task_gid}` + `asana:get:/tasks/{task_gid}` | MCP `execute` | Write + read-back | Fail (`uncertain` × 5 → `retry_limit`; `opt_fields` stripped on read-back) | `18:37:16–18:39:55` |
| Cut — steps 5–8 (`GH4`, 4 issues) | `github:post/delete:/repos/{owner}/{repo}/issues/{issue_number}/assignees` | MCP `execute` | Write | Not run (`pending` behind paused `GH1`) | — |
| Post-run read-back (`GH3`) | `github:get:/repos/{owner}/{repo}/keys` | MCP `execute` | Read | Pass (`200`, `old-laptop` absent, other key kept) | `18:43` |
| Post-run read-back (`GH1`) | `github:get:/orgs/{org}/members` | MCP `execute` | Read | Pass (`200`, `count: 2`, leaver still member) | `18:43` |
| Post-run read-back (`CL1`) | `clerk:get:/users/{user_id}` | MCP `execute` | Read | Pass (`200`, `banned: true`) | `18:43` |
| Post-run read-back (`AS1`) | `asana:get:/projects/{project_gid}` | MCP `execute` | Read | Pass (`200`, `private`, `membersCount: 1`, leaver absent, owner retained) | `18:43` |
| Post-run read-back (`AS2`, with `opt_fields`) | `asana:get:/tasks/{task_gid}` | MCP `execute` | Read | Pass (`200`, `assignee.gid` stripped by Composio) | `18:43` |
| Post-run read-back (`AS2`, no `opt_fields`) | `asana:get:/tasks/{task_gid}` | MCP `execute` | Read | Pass (`200`, configured test task assigned to successor) | `18:43` |
| Prove (case verifier) | — | — | — | Not run yet (case remains `paused` on `GH1`) | — |
