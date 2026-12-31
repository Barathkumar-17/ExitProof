# Produck probe results

Bowsi owns this file. Do not paste keys, emails or full responses.

| Check | Result | Notes |
| --- | --- | --- |
| Produck key works | Working | Rotated `pk_live_` key accepted across REST `/api/v1/search`, `/api/v1/call`, and MCP `/mcp`. `24/24` routes resolve cleanly (`0` issues on `npm run probe`). |
| GitHub reads | Passing (REST + MCP, 4/4) | REST `/api/v1/call`: `repo.get` (`200`, private repo), `member.get` (`200`, `{ membership }`), and `key.list` (`200`, `{ deploy_keys }`, `added_by` returned as login string) all pass (`0` issues). MCP `execute` passes `OK github admin=true` and discovers 1 leaver org membership (with `produck.getRoute` fallback for `github.me` search misses, `9183293`). |
| GitHub writes | Passing (with `502` read quirk) | `npm run probe:write` deleted throwaway deploy key (`router=200 provider=200`). Follow-up `github:get:/repos/{owner}/{repo}/keys/{key_id}` returned `router=200 provider=502` (`{"error":"composio_tool_failed"}`) instead of `404`. ExitProof treats `502` as `inconclusive` / `unknown` (never `closed`). |
| Clerk reads | Passing (REST + MCP) | Connected via **Indexed service** with updated test user ID (kept out of repo). REST `clerk:get:/users/{user_id}` passes (`200`). MCP `execute` passes `OK clerk admin=true` and discovers 1 leaver account. |
| Clerk writes | Passing (verified) | `npm run probe:write`: `ban` (`200`) → fresh `get` confirmed `banned: true` (`200`) → `unban` (`200`). |
| Asana reads | Passing (REST + MCP, `admin=true`) | REST `workspace.members` (`200`), `project.get` (`200`), and `task.get` (`200`) pass. MCP `execute` passes `OK asana admin=true` (active owner of private project) and discovers 1 leaver project membership with no privacy blocker. Passing `opt_fields` on `asana:get:/projects/{project_gid}` caused `502 composio_tool_failed` in Produck/Composio; fixed by omitting `opt_fields` (`80915ac`). |
| Asana writes | `200` returned (verify name in UI) | `npm run probe:write`: `task.update` returned `router=200 provider=200` and follow-up `task.get` returned `200`. Response snippet truncated at 1,500 chars before confirming the new name — check the throwaway task title directly in Asana UI. |
| Asana private project removal (`AS1`) | Not tested | Route `asana:post:/projects/{project_gid}/removeMembers` resolved; live OpenAPI schema confirms `data.members` is a comma-separated string. Pending single approved live removal, read-back verification, and re-add. Workspace removal is outside the agreed AS1 scope. |
| Deploy key clones before removal | Not tested | Waiting for manual P1/P2 test with Navin. |
| Same key clones after member removal | Not tested | Waiting for manual P1/P2 test with Navin. |
| `added_by` remains after removal | Not tested | Waiting for manual P1/P2 test with Navin. |
| Assignees after removal | Not tested | Waiting for manual P1/P2 test with Navin. |
| MCP `execute` example works | Passing (3/3, `admin=true`) | `scripts/describe-router.mjs` succeeded and saved `docs/PRODUCK-TOOLS.md`. `scripts/live-check.ts` exits `0` with `admin=true` and `1` discovered leaver item on **all 3 services** (GitHub, Clerk, Asana) through MCP `execute`. |
| Status and `Retry-After` are visible | Confirmed (REST envelope) | REST `/api/v1/call` wraps provider responses in HTTP `200` with `{ route_id, status, headers, body, body_truncated, validation_warnings, latency_ms }`. `Retry-After` header propagation not yet triggered by a `429`. |
| Credits used per search and call | Not measured | Starting balance observed in UI: `500` credits. Check final balance after live tests complete. |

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

## Decision at C1 (updated with private project switch)

Reconciled with `24/24` routes + `7/7` reads passing on `npm run probe`, `3/3` `admin=true` + discovery passing on `scripts/live-check.ts`, and earlier `npm run probe:write` results:
- **GitHub:** Reads (`4/4`) and deploy-key delete (`200`) pass. Follow-up single-key `GET` on a deleted key returned `502 composio_tool_failed` instead of `404` — ExitProof never trusts `502` as `closed`. Mixed-case `added_by` fixed in `def66b1`. `github.me` deterministic `getRoute` fallback added in `9183293`.
- **Clerk:** Reads (`200`), discovery (`1` item), and full write cycle (`ban` → `banned: true` verified → `unban`) pass.
- **Asana:** Team agreed on December 31 to scope `AS1` to membership in **one private project** owned by an active connected user (`docs/DECISIONS.md`). Omitting `opt_fields` fixed `asana.project.get` `502` (`80915ac`); `scripts/live-check.ts` now passes `OK asana admin=true` and discovers `1` leaver membership with no privacy blocker. Pending: single approved live `asana.project.remove` test + read-back + re-add.
