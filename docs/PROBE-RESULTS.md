# Produck probe results

Bowsi owns this file. Do not paste keys, emails or full responses.

| Check | Result | Notes |
| --- | --- | --- |
| Produck key works | Working | New rotated `pk_live_` key accepted across REST `/api/v1/search`, `/api/v1/call`, and MCP `/mcp`. `23/23` routes resolve cleanly. |
| GitHub reads | Passing (REST + MCP, 3/3) | REST `/api/v1/call`: `repo.get` (`200`, private repo), `member.get` (`200`, `{ membership }`), and `key.list` (`200`, `{ deploy_keys }`, `added_by` returned as login string) all pass (`0` issues on `npm run probe`). MCP `execute` passes `OK github admin=true`. |
| GitHub writes | Passing (with `502` read quirk) | `npm run probe:write` deleted throwaway deploy key (`router=200 provider=200`). Follow-up `github:get:/repos/{owner}/{repo}/keys/{key_id}` returned `router=200 provider=502` (`{"error":"composio_tool_failed"}`) instead of `404`. ExitProof treats `502` as `inconclusive` / `unknown` (never `closed`). |
| Clerk reads | Passing (REST + MCP) | After reconnecting via **Indexed service** and updating `CLERK_TEST_USER_ID` privately, REST `clerk:get:/users/{user_id}` passed (`router=200 provider=200`) and MCP `execute` passed `OK clerk admin=true`. |
| Clerk writes | Passing (verified) | `npm run probe:write`: `ban` (`200`) → fresh `get` confirmed `banned: true` (`200`) → `unban` (`200`). |
| Asana reads | Passing (REST + MCP); `is_admin: false` | REST `workspace.members` (`200`) and `task.get` (`200`) pass. MCP `execute` discovery passes with `ASANA_ADMIN_GID`. Direct Asana API confirms both users have `is_active: true, is_admin: false` on the free personal workspace (`My workspace`), intentionally blocking planning until an admin workspace is used or C1 switches AS1 to project removal. |
| Asana writes | `200` returned (verify name in UI) | `npm run probe:write`: `task.update` returned `router=200 provider=200` and follow-up `task.get` returned `200`. Response snippet truncated at 1,500 chars before confirming the new name — check the throwaway task title directly in Asana UI. |
| Asana workspace removal | Not tested | Route `asana:post:/workspaces/{workspace_gid}/removeUser` resolved; pending live P2 test. |
| Deploy key clones before removal | Not tested | Waiting for Navin's test deploy key and P2. |
| Same key clones after member removal | Not tested | Waiting for P2. |
| `added_by` remains after removal | Not tested | Waiting for P2. |
| Assignees after removal | Not tested | Waiting for P2. |
| MCP `execute` example works | Passing for connections (3/3) | `scripts/describe-router.mjs` succeeded and saved `docs/PRODUCK-TOOLS.md`. `scripts/live-check.ts` passes `checkConnection()` for **all 3 services** (GitHub `admin=true`, Clerk `admin=true`, Asana `admin=false` on the free personal workspace) and discovers both GitHub and Asana leaver memberships through MCP `execute`. Re-run `scripts/live-check.ts` to confirm Clerk user discovery with the updated ID. |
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

Reconciled with the full `23/23` route + `6/6` read pass and `npm run probe:write`:
- **GitHub:** Reads (`3/3`) and deploy-key delete (`200`) pass. Follow-up single-key `GET` on a deleted key returned `502 composio_tool_failed` instead of `404` — flag to Produck and verify deleted keys cleanly via `key.list` (`200`) if needed (never trust `502` as `closed`). Mixed-case `added_by` fixed in `def66b1`.
- **Clerk:** Reads (`200`) and full write cycle (`ban` → `banned: true` verified → `unban`) pass.
- **Asana:** Reads (`2/2`) and `task.update` (`200`) pass (confirm renamed task title in UI). Both members report `is_active: true, is_admin: false` on the free personal workspace, which intentionally blocks planning until an admin workspace is used or the team agrees to switch `AS1` to project removal.
