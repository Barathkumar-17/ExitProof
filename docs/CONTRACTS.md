# How the parts connect

The TypeScript files are exact. This page explains the behaviour they cannot show.

```text
Screens and API  ->  CaseService      <-  Database service
Worker           ->  ProviderAdapter  <-  Live adapters
Live adapters    ->  Produck          ->  GitHub, Clerk and Asana
```

| Contract | Provided by | Used by |
| --- | --- | --- |
| `CaseService` in `src/core/api.ts` | `src/services/` | Screens and API |
| `ProviderAdapter` in `src/core/contracts.ts` | `src/providers/` and `src/simulator/` | Worker and verifier |
| `createLiveAdapters()` in `src/providers/index.ts` | `src/providers/` | Worker |
| Database tables in `src/db/schema.sql` | `src/db/` | Services and worker |

## Modes

| Setting | Values | Meaning |
| --- | --- | --- |
| `DATA_MODE` | `fixture`, `database` | Sample service or real case service |
| `PROVIDER_MODE` | `simulated`, `live` | Fake services or Produck |
| `AUTH_MODE` | `dev`, `clerk` | Local test admin or Clerk sign-in |
| `FAULT` | Empty or `<fault>:<action>` | One test fault, used by the worker |

Simulated services keep each case's state in `simulator_worlds`, so a restarted worker sees earlier changes.

`AUTH_MODE=dev` must refuse to run when `NODE_ENV=production`. Fault names are in `src/simulator/faults.ts`.

## Provider adapter behaviour

- `discover` reads all pages, never writes, and returns only items for its own service.
- IDs sent in `Target.params` are strings, including GitHub issue and key numbers.
- `observe` and `apply` return outcomes. They do not throw for expected failures.
- `checkConnection`, `findPerson` and `discover` throw `ProviderReadError` if they fail.
- `ConnectionCheck.isAdmin` means the account can perform the required removals. For Asana it is true only for an active connected user who owns the configured project. Workspace admin status does not grant this capability.
- Clerk has no user behind its key. It returns `connectedUserId: "instance"` and `isAdmin: true` after a successful read.
- If the successor cannot receive an item, set its `blocker`. The planner adds the text to `warnings`, creates no step and still verifies the item.
- GitHub matches the entered username. Clerk and Asana match the exact email.

| Service response | Read returns | Write returns |
| --- | --- | --- |
| 429, or 403 caused by a rate limit | `inconclusive` with `afterMs` | `retry_later` with `afterMs` |
| 401 | `needs_person: reconnect` | `needs_person: reconnect` |
| Other 403 | `needs_person: permission` | `needs_person: permission` |
| 404 with a readable parent (excluding GH1, GH3 and AS1) | The target's absent state | `uncertain` |
| 404 without a readable parent | `inconclusive` | `uncertain` |
| Timeout or 5xx | `inconclusive` | `uncertain` |
| 409 or 422 | `inconclusive` | `conflict` |
| Other permanent 4xx | `inconclusive` | `rejected` |

GH3 uses the paginated repository key list for verification and recovery. Only a complete, valid, untruncated list proves absence. GH1 reads membership directly. On 404 or 5xx, it must confirm absence from both organization members and pending invitations. Compare GitHub usernames case-insensitively. An invitation without a usable login cannot exclude the leaver. A 5xx alone is never evidence.

GH4 adds the successor before removing the leaver. If only the first call worked, return `uncertain`.

## AS1 project membership

Discovery lists only the leaver's open tasks that belong to the configured project. If the list does not say which projects a task is in, discovery fails. The connected account comes from Asana's own answer; a configured admin ID stands in only when that read fails.

AS1 takes `{ projectGid, userGid }`. Remove only that user from the configured private project. Workspace membership and access as a task collaborator are outside the check.

Use `asana.project.get` (GET `/projects/{project_gid}`) to read the project ID, name, privacy setting, owner ID and all member IDs. Only a trusted read of the same project with `privacy_setting === "private"` and the user absent from the complete member list is `at_target`. A private project with the user present is `not_at_target`. A non-private project can never be closed. Failed, missing, mismatched or incomplete evidence gives no proof of removal, including a project 404. A successful removal response alone is never proof.

Old AS1 targets containing only `workspaceGid` are invalid. Create fresh demo cases after resetting the isolated demo volume. Never reinterpret an approved workspace ID as a project ID.

## Case behaviour

| Method | Allowed status | Next status |
| --- | --- | --- |
| `create` | None | `draft` |
| `discover` | `draft` or `awaiting_approval` | `discovering`, then `awaiting_approval` |
| `confirmIdentity` | `awaiting_approval` | `discovering`, then `awaiting_approval` |
| `createPlan` | `awaiting_approval` | Unchanged; replaces the current plan |
| `approvePlan` | `awaiting_approval` | `running` |
| `resume` | `running` or `paused` | `running` |
| `skip` | `running` or `paused` | `running`, or `verifying` if no steps remain |
| `verify` | `complete` or `complete_with_gaps` | `verifying` |

- Starting discovery clears the current unapproved plan. If discovery fails, the case returns to `awaiting_approval` with a clear entry in `blockers`.
- `createPlan` returns `PLAN_BLOCKED` while `blockers` is not empty.
- `selectedKeyIds` contains `items[].id` values for deploy keys, not GitHub key IDs.
- `paused` means at least one step is paused and no other step can continue.
- `resume` clears `reason`, `attempts` and `check_failures`, then uses `needs_check`.
- `skip` changes a paused step to `failed` with reason `skipped`.
- Ending the last step and starting verification happen in one database transaction.
- `lastCheckedAt` is the newest check time. `openGaps` counts `still_open` and `unknown`.

The plan hash is SHA-256 of stable JSON containing case ID, version, sorted key choices, and ordered targets with dependencies.

## HTTP API

| Request | JSON body | Calls | Success |
| --- | --- | --- | --- |
| `GET /api/cases` | None | `list` | 200, `CaseSummary[]` |
| `POST /api/cases` | `createCaseSchema` | `create` | 201, `CaseView` |
| `GET /api/cases/{id}` | None | `get` | 200, `CaseView` |
| `POST /api/cases/{id}/discover` | None | `discover` | 202, `CaseView` |
| `POST /api/identities/{id}/confirm` | None | `confirmIdentity` | 200, `CaseView` |
| `POST /api/cases/{id}/plans` | `createPlanSchema` | `createPlan` | 201, `CaseView` |
| `POST /api/plans/{id}/approve` | `approvePlanSchema` | `approvePlan` | 202, `CaseView` |
| `POST /api/cases/{id}/resume` | `resumeSchema` | `resume` | 202, `CaseView` |
| `POST /api/steps/{id}/skip` | None | `skip` | 200, `CaseView` |
| `POST /api/cases/{id}/verify` | None | `verify` | 202, `CaseView` |
| `GET /api/cases/{id}/report` | None | `report` | 200, `ReportView` |

- Create and approve require an `Idempotency-Key` header. The database service returns the saved response for a repeated key and body. The same key with a different body is `INVALID_INPUT`.
- Every API route checks the admin on the server.
- Failures use `ErrorBody` and the status in `errorStatus`. Unexpected errors return `INTERNAL` with no private details.
- The case page polls every two seconds during `discovering`, `running`, `paused` and `verifying`.

## Connectors

`src/core/connector.ts` holds the exact schemas. `src/services/connectors.ts` holds the rules.

| Request | JSON body | Success |
| --- | --- | --- |
| `GET /api/connectors` | None | 200, `{ items: Connector[], simulated }` |
| `POST /api/connectors` | `{ action: "draft", service }` | 200, `Connector` |
| `POST /api/connectors` | `{ action: "approve", id, hash }` | 200, `Connector` |
| `POST /api/connectors` | `{ action: "scan", id, hash }` | 200, `Connector` |

- `items` holds the latest version of each service. Older versions stay in `scan_connectors` but cannot be approved or scanned.
- `hash` is SHA-256 of JSON with sorted keys containing service, mode, both routes with their fields and permissions, the mapping and the interpreter version.
- `approve` and `scan` return `PLAN_CHANGED` if the version is not the latest, the hash differs, the saved record was altered, or the service now offers different routes, fields or permissions.
- `scan` before approval, or a draft with a failed check, returns `INVALID_STATE`. An ID from the other mode returns `NOT_FOUND`.
- Repeating `approve` keeps the first approver and time. A new draft always needs a new approval.
- If the interpreter version changes, a saved connector is shown as unapproved with a failed check.
- Rows are separated by the `simulated` column. Fixture data stays in memory and is refused with `PROVIDER_MODE=live`.
- Routes are checked before each scan and again by the router before each page.
- When two scans of one version overlap, the result of the scan that began later is kept. The earlier one returns that saved result.
- A route's fields are the sorted names in its reply. A changed field type, with the same names and permission, does not change `hash`. The interpreter still refuses values it cannot read.
- `npx tsx test/core/connectors-postgres.ts` checks the lock on a disposable PostgreSQL 17 container. It needs Docker and is not part of `npm test`.
