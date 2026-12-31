# Produck probe results

Bowsi owns this file. Do not paste keys, emails or full responses.

| Check | Result | Notes |
| --- | --- | --- |
| Produck key works | Working | New rotated `pk_live_` key accepted across REST `/api/v1/search`, `/api/v1/call`, and MCP `/mcp`. `23/23` routes resolve cleanly. |
| GitHub reads | Passing (REST + MCP, 3/3) | REST `/api/v1/call`: `repo.get` (`200`, private repo now authenticated!), `member.get` (`200`, wrapped in `{ membership }`), and `key.list` (`200`, wrapped in `{ deploy_keys }`, `added_by` returned as login string) all pass. MCP `execute` (`scripts/live-check.ts`) passes `OK github admin=true`. |
| GitHub writes | Not tested | Waiting on throwaway deploy key ID (`GITHUB_TEST_KEY_ID`) and explicit write confirmation. |
| Clerk reads | Auth fixed (Indexed Service); `404` on stale ID | Reconnecting Clerk via **Connections → Custom Connections → Indexed service** bound the built-in `clerk:` catalog routes: `clerk.user.list` passed live via MCP `execute` (`OK clerk connected=Clerk target instance admin=true`) and REST `clerk:get:/users/{user_id}` now reaches the real Clerk API (`router=200 provider=404` only because `CLERK_TEST_USER_ID` still pointed at an old/missing ID). Update `CLERK_TEST_USER_ID` and re-run probe to confirm `200`. |
| Clerk writes | Not tested | Waiting on Clerk reads passing. |
| Asana reads | Passing (MCP + REST); `is_admin: false` | `scripts/live-check.ts` passes cleanly end-to-end through Produck MCP `execute` (`OK asana`, discovering the test leaver's membership `1221937488210614:1221946285002359` after `ASANA_ADMIN_GID` and the MCP session-reset fix `d594f61`). Direct Asana API confirms both users have `is_active: true, is_admin: false` on the free personal workspace (`My workspace`), so ExitProof's admin check accurately blocks planning until an admin workspace is used or C1 switches AS1 to project removal. |
| Asana writes | Not tested | Waiting on explicit throwaway write confirmation (`probe:write`). |
| Asana workspace removal | Not tested | Route `asana:post:/workspaces/{workspace_gid}/removeUser` resolved; pending live P2 test. |
| Deploy key clones before removal | Not tested | Waiting for Navin's test deploy key and P2. |
| Same key clones after member removal | Not tested | Waiting for P2. |
| `added_by` remains after removal | Not tested | Waiting for P2. |
| Assignees after removal | Not tested | Waiting for P2. |
| MCP `execute` example works | Passing for connections (3/3) | `scripts/describe-router.mjs` succeeded and saved `docs/PRODUCK-TOOLS.md`. `scripts/live-check.ts` passes `checkConnection()` for **all 3 services** (GitHub `admin=true`, Clerk `admin=true`, Asana `admin=false` on the free personal workspace) and discovers both GitHub and Asana leaver memberships through MCP `execute`. Clerk user discovery awaits updating `CLERK_TEST_USER_ID` privately. |
| Status and `Retry-After` are visible | Confirmed (REST envelope) | REST `/api/v1/call` wraps provider responses in HTTP `200` with `{ route_id, status, headers, body, body_truncated, validation_warnings, latency_ms }`. `Retry-After` header propagation not yet triggered by a `429`. |
| Credits used per search and call | Not measured | Starting balance observed in UI: `500` credits. Check final balance after live tests complete. |

## Produck response fields observed

- **REST `/api/v1/search`:** matches all 23 routes across `github` (11), `clerk` (5), and `asana` (7).
- **REST `/api/v1/call`:** HTTP `200` envelope with `{ route_id, status, headers, body, body_truncated, validation_warnings, latency_ms }`.
- **GitHub wrapped bodies:**
  - `github:get:/orgs/{org}/memberships/{username}` returns `{ membership: { state, role, user, direct_membership, ... } }`.
  - `github:get:/repos/{owner}/{repo}/keys` returns `{ deploy_keys: [...] }`.
- **Asana bodies:**
  - `asana:get:/workspaces/{workspace_gid}/workspace_memberships` returns `{ data: [...] }`.
  - `asana:get:/tasks/{task_gid}` returns `{ data: { gid, name, assignee, completed, ... } }`.
- **REST `/api/v1/routes/{id}`:** returns `{ routeId, providerId, providerType, method, path, urlTemplate, summary, contentType, card, sourceAnchor, verified2xxCount, auth_policy, auth_status, learned_quirks, schema, deprecated }`.
- **MCP `search`:** input `{ code: "async () => { ... }" }`. Returns `structuredContent: { result, error, logs, latency_ms }`.
- **MCP `execute`:** input `{ code: "async () => { ... }" }` with `produck.call({ route_id, path_params?, query?, headers?, body? })`.

## Decision at C1, 16:30

Reconciled with the latest live read results (still pending final write probe and team sign-off):
- **GitHub:** REST (`repo.get`, `member.get`, `key.list`) and MCP `execute` (`OK admin=true`, membership discovery) pass. Deploy-key `added_by` is returned as a login string; mixed-case `added_by` now normalizes `originalOwner` to the matched `leaverId`.
- **Clerk:** Auth fixed via **Connections → Custom Connections → Indexed service** (`OK admin=true` via MCP `execute`, REST reaches real Clerk API). Remaining item: update `CLERK_TEST_USER_ID` privately to the active test user created in the target development instance before running `probe:write` and P7.
- **Asana:** REST (`workspace.members`, `task.get`) and MCP `execute` discovery pass with explicit `ASANA_ADMIN_GID` (skipping `users/me` `401`). Both members report `is_active: true, is_admin: false` on the free personal workspace, which intentionally blocks planning until an admin workspace is used or the team agrees to switch `AS1` to project removal.
