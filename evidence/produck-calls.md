# Produck MCP calls and workflow

ExitProof reaches GitHub, Clerk and Asana through Produck's hosted MCP server. This page lists the calls the product makes and what we have seen run.

## The two MCP tools

| Tool | What ExitProof sends | Where |
| --- | --- | --- |
| `search` | A fixed code template that calls `produck.search`, then `produck.getRoute` if needed. The result is accepted only if service, method and path match the allowlist. | [produck-mcp.ts](../src/router/produck-mcp.ts) |
| `execute` | A fixed code template that calls `produck.call` with the resolved route ID and checked parameters. | [produck-mcp.ts](../src/router/produck-mcp.ts) |

Values are written into the code with [one escaping helper](../src/router/literal.ts). AI never writes this code or picks a route for a case.

## Workflow of one exit

1. **Find:** `search` resolves each route, then `execute` reads accounts, keys, issues, sessions, project members and tasks.
2. **Approve:** no Produck call writes anything. The plan is fixed in ExitProof.
3. **Cut:** `execute` runs only the approved writes. After an unclear result it reads before trying again.
4. **Prove:** a separate read-only path calls `execute` again and decides `closed`, `still_open` or `unknown`.

## Allowed routes (30, of which 10 write)

| Name | Route | Kind |
| --- | --- | --- |
| `github.repo.list` | GET `/orgs/{org}/repos` | read |
| `github.outside.list` | GET `/orgs/{org}/outside_collaborators` | read |
| `github.me` | GET `/user` | read |
| `github.repo.get` | GET `/repos/{owner}/{repo}` | read |
| `github.member.list` | GET `/orgs/{org}/members` | read |
| `github.invitation.list` | GET `/orgs/{org}/invitations` | read |
| `github.member.get` | GET `/orgs/{org}/memberships/{username}` | read |
| `github.member.remove` | DELETE `/orgs/{org}/memberships/{username}` | write |
| `github.key.list` | GET `/repos/{owner}/{repo}/keys` | read |
| `github.key.add` | POST `/repos/{owner}/{repo}/keys` | write |
| `github.key.get` | GET `/repos/{owner}/{repo}/keys/{key_id}` | read |
| `github.key.delete` | DELETE `/repos/{owner}/{repo}/keys/{key_id}` | write |
| `github.issue.list` | GET `/repos/{owner}/{repo}/issues` | read |
| `github.issue.get` | GET `/repos/{owner}/{repo}/issues/{issue_number}` | read |
| `github.issue.assign` | POST `/repos/{owner}/{repo}/issues/{issue_number}/assignees` | write |
| `github.issue.unassign` | DELETE `/repos/{owner}/{repo}/issues/{issue_number}/assignees` | write |
| `github.assignee.check` | GET `/repos/{owner}/{repo}/assignees/{assignee}` | read |
| `clerk.user.list` | GET `/users` | read |
| `clerk.user.get` | GET `/users/{user_id}` | read |
| `clerk.session.list` | GET `/sessions` | read |
| `clerk.user.ban` | POST `/users/{user_id}/ban` | write |
| `clerk.user.unban` | POST `/users/{user_id}/unban` | write |
| `asana.workspace.members` | GET `/workspaces/{workspace_gid}/workspace_memberships` | read |
| `asana.user.get` | GET `/users/{user_gid}` | read |
| `asana.task.list` | GET `/tasks` | read |
| `asana.task.get` | GET `/tasks/{task_gid}` | read |
| `asana.task.update` | PUT `/tasks/{task_gid}` | write |
| `asana.workspace.remove` | POST `/workspaces/{workspace_gid}/removeUser` | write |
| `asana.project.get` | GET `/projects/{project_gid}` | read |
| `asana.project.remove` | POST `/projects/{project_gid}/removeMembers` | write |

Read-only connectors add `GET` routes found by `search`, only after an admin approves an exact mapping ([connector.ts](../src/router/connector.ts)).

## Seen running, 1 January 2027

| Through | What passed | Source |
| --- | --- | --- |
| MCP `execute` | `live-check.ts` on GitHub, Clerk and Asana: connection checks and finding the leaver's items. Reads only. | [Probe results](../docs/PROBE-RESULTS.md) |
| MCP | All six previously blocked GitHub reads returned `200` at 17:52 to 17:55 IST. | [Live notes](live/README.md) |
| MCP `search` | The connector search over GitHub, Clerk and Asana found no compatible route. | [Live notes](live/README.md) |
| REST API, not MCP | Early probe writes: delete a throwaway deploy key, ban and unban a Clerk test user. | [Probe results](../docs/PROBE-RESULTS.md) |

Produck showed 5 of 500 credits used at 15:16 IST.

## Not recorded

- No write has run through MCP `execute` on a real service.
- No full live case.
- No `produck check` run and no cold run against a replay.
