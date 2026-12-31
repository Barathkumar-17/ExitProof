# Produck probe results

Bowsi owns this file. Do not paste keys, emails or full responses.

| Check | Result | Notes |
| --- | --- | --- |
| Produck key works | Partial | `POST /api/v1/search`, `GET /api/v1/routes/{id}`, MCP `listTools` and MCP `search` succeed; REST `/api/v1/call` and MCP `execute` return HTTP `401` (`access denied, not authenticated`) on managed calls. Brief `503 no_healthy_upstream` / `504` observed once during testing. |
| GitHub reads | Blocked | All 11 routes resolved (`github:...`). `github:get:/user` reports `auth_policy: "managed"`, `auth_status: "ready"` in MCP `search`, but REST `/api/v1/call` returned `provider=404` on the private repo (later `provider=403` unauthenticated shared-IP rate limit) and `router=401` on `member.get` and `key.list`. MCP `execute` also returned HTTP `401` (`access denied, not authenticated`). |
| GitHub writes | Not tested | Waiting on authenticated `execute` / `/call` and throwaway deploy key ID (`GITHUB_TEST_KEY_ID`). |
| Clerk reads | Blocked | All 5 routes resolved to Produck's built-in OpenAPI catalog (`clerk:...`). `clerk:get:/users` reports `auth_policy: "managed"`, `auth_status: "connect_required"`. A Custom Service connection does not satisfy the built-in `clerk:` catalog routes. REST `/call` returned `router=401`. |
| Clerk writes | Not tested | Waiting on Clerk connection showing `auth_status: "ready"` and working authenticated `execute`. |
| Asana reads | Blocked | All 7 routes resolved (`asana:...`). `asana:get:/workspaces/{workspace_gid}/workspace_memberships` reports `auth_policy: "managed"`, `auth_status: "connect_required"` (`auth_mode: "credential_popup"`). REST `/call` returned `router=401`. |
| Asana writes | Not tested | Waiting on Asana connection showing `auth_status: "ready"` and working authenticated `execute`. |
| Asana workspace removal | Not tested | Route `asana:post:/workspaces/{workspace_gid}/removeUser` resolved; live test blocked by `connect_required` / `401`. |
| Deploy key clones before removal | Not tested | Waiting for Navin's test deploy key and P2. |
| Same key clones after member removal | Not tested | Waiting for P2. |
| `added_by` remains after removal | Not tested | Waiting for P2. |
| Assignees after removal | Not tested | Waiting for P2. |
| MCP `execute` example works | Failed (`401`) | `scripts/describe-router.mjs` succeeded and saved `search` and `execute` to `docs/PRODUCK-TOOLS.md`. MCP `search` returned `200` with `structuredContent: { result, error, logs, latency_ms }`. MCP `execute` returned HTTP `401` (`jsonrpc` error `-32000`, `"access denied, not authenticated"`), even when calling only `github:get:/user` (`auth_status: "ready"`). |
| Status and `Retry-After` are visible | Confirmed (REST envelope) | REST `/api/v1/call` wraps provider responses in HTTP `200` with keys `route_id`, `status`, `headers`, `body`, `body_truncated`, `validation_warnings`, `latency_ms`. `status` and `headers` (observed `content-type`) are returned. `Retry-After` header propagation not yet triggered by a `429`. |
| Credits used per search and call | Not measured | Starting balance observed in UI: `500` credits. Check final balance after resolving `401`. |

## Produck response fields observed

- **REST `/api/v1/search`:** matches all 23 routes across `github` (11), `clerk` (5), and `asana` (7).
- **REST `/api/v1/call`:** HTTP `200` envelope with `{ route_id, status, headers, body, body_truncated, validation_warnings, latency_ms }`. Unauthenticated managed errors return HTTP `401` with `{ error: "unauthenticated_access", message: "access denied, not authenticated" }`.
- **REST `/api/v1/routes/{id}`:** returns `{ routeId, providerId, providerType, method, path, urlTemplate, summary, contentType, card, sourceAnchor, verified2xxCount, auth_policy, auth_status, learned_quirks, schema, deprecated }`.
- **MCP `search`:** input `{ code: "async () => { ... }" }` with preloaded `services`, `produck.search(query, { provider, limit? })`, and `produck.getRoute(routeId)`. Returns `structuredContent: { result, error, logs, latency_ms }`.
- **MCP `execute`:** input `{ code: "async () => { ... }" }` with `produck.call({ route_id, path_params?, query?, headers?, body? })`.
- **Service catalog summary (`services`):**
  - `github` (`GitHub REST`): `auth_mode: "mixed"` (`9` public, `0` instant, `1260` managed).
  - `clerk` (`Clerk Backend`): `auth_mode: "mixed"` (`1` public, `0` instant, `254` managed).
  - `asana` (`Asana`): `auth_mode: "credential_popup"` (`0` public, `0` instant, `310` managed).

## Decision at C1, 16:30

Not decided. Open blocker to resolve with organisers/team:
- Why MCP `execute` and REST `/api/v1/call` return HTTP `401` (`access denied, not authenticated`) even when `github:get:/user` reports `auth_status: "ready"`.
- How to connect `clerk` and `asana` so Produck reports `auth_status: "ready"` instead of `connect_required`.
