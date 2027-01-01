# Live upgrade checks (pending human approval)

Status: **Not run as a set.** The GitHub list routes in step 1 returned `200` when retested on 1 January 2027 ([live notes](../evidence/live/README.md)). Upgrades 1–8 have been built and tested with simulated data and injected clients only. Do not run any live write, key rotation, removal, or connector scan against real accounts without Bowsi's explicit approval for that exact action.

## New built-in allowlisted routes (since `v0.1.0`)

| Route name | Method | Path template | Mode | Required permission | Introduced |
| --- | --- | --- | --- | --- | --- |
| `github.member.list` | `GET` | `/orgs/{org}/members` | Read-only | GitHub org member read (`members:read` / org token) | Inventory / Ghost scan |
| `github.invitation.list` | `GET` | `/orgs/{org}/invitations` | Read-only | GitHub org admin read (pending invitations) | Inventory / Ghost scan |
| `github.repo.list` | `GET` | `/orgs/{org}/repos` | Read-only | GitHub org repo read (`metadata:read` / repo scope) | Upgrade 1 |
| `github.outside.list` | `GET` | `/orgs/{org}/outside_collaborators` | Read-only | GitHub org admin read (`members:read` / org admin) | Upgrade 1 |
| `github.key.add` | `POST` | `/repos/{owner}/{repo}/keys` | **Write** | GitHub repo admin (`administration:write`) | Upgrade 5 |

No new Clerk or Asana routes were added to `src/router/allowlist.ts`.

## Upgrade 8 dynamic connector routes (read-only only)

`connectorRouter()` (`src/router/connector.ts`) never executes arbitrary code or AI-generated URLs. Every connector route must pass all checks during both `search(service)` and immediately before `read(route, page)`:

- Method must be `GET` (no writes permitted).
- `service` must match `serviceSchema` (`/^[a-z][a-z0-9-]{0,39}$/`).
- `path` must be strictly static (`/^(?:\/[A-Za-z0-9_-]+)+$/`). Dynamic paths (`{id}`, `:id`, `*`), query strings, fragments, and `..` are rejected.
- `routeId` must equal `${service}:get:${path}` and match Produck `getRoute` verbatim.
- `deprecated` must not be `true`.
- OpenAPI/JSON schema must define an integer query parameter `page`, no other required parameters, a `200` JSON object response with at least one array property whose `items` defines valid row fields, and at least one nullable integer top-level pagination field (for explicit terminal `null`).
- An explicit non-empty `permission` (from `permission`, `scopes`, or `auth_policy`) must be present and must still match the approved `Route` binding before reading.
- Only `query: { page }` is sent to `produck.call`.

## Required permissions by service

- **GitHub:** Organization owner/admin connection in Produck covering member list, invitation list, outside collaborators, repo list, deploy key list/read/delete, and (only for human-approved Upgrade 5 rotation tests) deploy key add (`administration:write`).
- **Clerk:** Connected via Produck **Indexed service** (`clerk`) to the disposable test dev instance only.
- **Asana:** Active owner of the configured private test project (`ASANA_PROJECT_GID`). `asana.project.get` must omit `opt_fields` to avoid Produck `502 composio_tool_failed`.
- **Custom connectors (Upgrade 8):** Read-only credentials scoped to the single target test service only; no write scopes.

## Future human-approved live check checklist

Run only after team sign-off, on disposable test resources, outside CI, with a person approving each write explicitly:

1. **Read-only inventory check (Upgrades 1–2):** Confirm `github.repo.list`, `github.outside.list`, `github.member.list`, `github.invitation.list`, `github.key.list`, `clerk.user.list`, and `asana.project.get` return `200` without truncation and match the test workspace state.
2. **Scheduled monitoring check (Upgrade 6):** Run one read-only cycle via `liveMonitor` against the test org/project/instance; confirm zero writes and correct `429` backoff handling if rate-limited.
3. **Key rotation check (Upgrade 5 — explicit write approval required):** On the disposable test repo only, confirm separate approval before calling `github.key.add` with a throwaway `ssh-ed25519` public key, verify read-back, confirm deployment separately, and remove the throwaway key cleanly after confirming the rollback constraint.
4. **Connector read check (Upgrade 8 — read-only):** Against one real read-only service exposing static `GET` routes with integer `page` pagination and explicit terminal `null`:
   - Confirm `connectorRouter().search(service)` returns only valid `GET` routes with complete schemas and explicit permissions.
   - Verify synthetic checks (`runConnectorChecks`) pass before approval.
   - Confirm `read(route, page)` re-checks `getRoute` binding and returns `{ status, truncated, body }`.
   - Confirm any missing `next`, duplicate ID, `truncated: true`, timeout, or `5xx` produces `complete: false` with empty rows for the affected source and a clear entry in `gaps`.
## Verification boundaries

- The checks behind this checklist used simulated and injected clients only.
- **Untested live:** Produck `getRoute` schemas for third-party connector services, live Upgrade 5 `github.key.add` rotation and rollback, live Upgrade 6 scheduled monitoring, and live Upgrade 7 production signer keys.
