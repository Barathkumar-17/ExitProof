# How the three parts connect

The TypeScript files are exact. This page explains the behaviour they cannot show.

```text
Navin: screens and API  ->  CaseService  <-  Barath: database service
Barath: worker          ->  ProviderAdapter  <-  Bowsi: live adapters
Bowsi: live adapters    ->  Produck  ->  GitHub, Clerk and Asana
```

| Contract | Provided by | Used by | Works today through |
| --- | --- | --- | --- |
| `CaseService` in `src/core/api.ts` | Barath, B5 | Navin | `FixtureCaseService` |
| `ProviderAdapter` in `src/core/contracts.ts` | Bowsi, P4 to P6 | Barath | `createSimulatedAdapters()` |
| `createLiveAdapters()` in `src/providers/index.ts` | Bowsi | Barath | A clear "not ready" error |
| Database tables in `src/db/schema.sql` | Barath | Barath only | Recovery tests |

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
- Clerk has no user behind its key. It returns `connectedUserId: "instance"` and `isAdmin: true` after a successful read.
- If the successor cannot receive an item, set its `blocker`. The planner adds the text to `warnings`, creates no step and still verifies the item.
- GitHub matches the entered username. Clerk and Asana match the exact email.

| Service response | Read returns | Write returns |
| --- | --- | --- |
| 429, or 403 caused by a rate limit | `inconclusive` with `afterMs` | `retry_later` with `afterMs` |
| 401 | `needs_person: reconnect` | `needs_person: reconnect` |
| Other 403 | `needs_person: permission` | `needs_person: permission` |
| 404 with a readable parent | The target's absent state | `uncertain` |
| 404 without a readable parent | `inconclusive` | `uncertain` |
| Timeout or 5xx | `inconclusive` | `uncertain` |
| 409 or 422 | `inconclusive` | `conflict` |
| Other permanent 4xx | `inconclusive` | `rejected` |

GH4 adds the successor before removing the leaver. If only the first call worked, return `uncertain`.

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
