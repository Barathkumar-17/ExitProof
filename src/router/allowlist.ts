import type { Provider } from "../core/contracts";
import type { AllowedRoute, HttpMethod, RouteName } from "./types";

const ROUTES: readonly AllowedRoute[] = [
  // GitHub
  { name: "github.repo.list", provider: "github", method: "GET", pathShape: "/orgs/{}/repos", pathTemplate: "/orgs/{org}/repos", searchQuery: "list organization repositories", write: false },
  { name: "github.outside.list", provider: "github", method: "GET", pathShape: "/orgs/{}/outside_collaborators", pathTemplate: "/orgs/{org}/outside_collaborators", searchQuery: "list outside collaborators for an organization", write: false },
  { name: "github.me", provider: "github", method: "GET", pathShape: "/user", pathTemplate: "/user", searchQuery: "users get authenticated", write: false },
  { name: "github.repo.get", provider: "github", method: "GET", pathShape: "/repos/{}/{}", pathTemplate: "/repos/{owner}/{repo}", searchQuery: "repos/get", write: false },
  { name: "github.member.list", provider: "github", method: "GET", pathShape: "/orgs/{}/members", pathTemplate: "/orgs/{org}/members", searchQuery: "list organization members", write: false },
  { name: "github.invitation.list", provider: "github", method: "GET", pathShape: "/orgs/{}/invitations", pathTemplate: "/orgs/{org}/invitations", searchQuery: "list pending organization invitations", write: false },
  { name: "github.member.get", provider: "github", method: "GET", pathShape: "/orgs/{}/memberships/{}", pathTemplate: "/orgs/{org}/memberships/{username}", searchQuery: "orgs get membership for user", write: false },
  { name: "github.member.remove", provider: "github", method: "DELETE", pathShape: "/orgs/{}/memberships/{}", pathTemplate: "/orgs/{org}/memberships/{username}", searchQuery: "orgs remove membership for user", write: true },
  { name: "github.key.list", provider: "github", method: "GET", pathShape: "/repos/{}/{}/keys", pathTemplate: "/repos/{owner}/{repo}/keys", searchQuery: "repos list deploy keys", write: false },
  { name: "github.key.add", provider: "github", method: "POST", pathShape: "/repos/{}/{}/keys", pathTemplate: "/repos/{owner}/{repo}/keys", searchQuery: "repos create deploy key", write: true },
  { name: "github.key.get", provider: "github", method: "GET", pathShape: "/repos/{}/{}/keys/{}", pathTemplate: "/repos/{owner}/{repo}/keys/{key_id}", searchQuery: "repos get deploy key", write: false },
  { name: "github.key.delete", provider: "github", method: "DELETE", pathShape: "/repos/{}/{}/keys/{}", pathTemplate: "/repos/{owner}/{repo}/keys/{key_id}", searchQuery: "repos delete deploy key", write: true },
  { name: "github.issue.list", provider: "github", method: "GET", pathShape: "/repos/{}/{}/issues", pathTemplate: "/repos/{owner}/{repo}/issues", searchQuery: "issues list for repo", write: false },
  { name: "github.issue.get", provider: "github", method: "GET", pathShape: "/repos/{}/{}/issues/{}", pathTemplate: "/repos/{owner}/{repo}/issues/{issue_number}", searchQuery: "issues get", write: false },
  { name: "github.issue.assign", provider: "github", method: "POST", pathShape: "/repos/{}/{}/issues/{}/assignees", pathTemplate: "/repos/{owner}/{repo}/issues/{issue_number}/assignees", searchQuery: "issues add assignees", write: true },
  { name: "github.issue.unassign", provider: "github", method: "DELETE", pathShape: "/repos/{}/{}/issues/{}/assignees", pathTemplate: "/repos/{owner}/{repo}/issues/{issue_number}/assignees", searchQuery: "issues remove assignees", write: true },
  { name: "github.assignee.check", provider: "github", method: "GET", pathShape: "/repos/{}/{}/assignees/{}", pathTemplate: "/repos/{owner}/{repo}/assignees/{assignee}", searchQuery: "issues check user can be assigned", write: false },
  // Clerk (target instance only)
  { name: "clerk.user.list", provider: "clerk", method: "GET", pathShape: "/users", pathTemplate: "/users", searchQuery: "list users", write: false },
  { name: "clerk.user.get", provider: "clerk", method: "GET", pathShape: "/users/{}", pathTemplate: "/users/{user_id}", searchQuery: "get user", write: false },
  { name: "clerk.session.list", provider: "clerk", method: "GET", pathShape: "/sessions", pathTemplate: "/sessions", searchQuery: "list sessions", write: false },
  { name: "clerk.user.ban", provider: "clerk", method: "POST", pathShape: "/users/{}/ban", pathTemplate: "/users/{user_id}/ban", searchQuery: "ban user", write: true },
  { name: "clerk.user.unban", provider: "clerk", method: "POST", pathShape: "/users/{}/unban", pathTemplate: "/users/{user_id}/unban", searchQuery: "unban user", write: true },
  // Asana
  { name: "asana.workspace.members", provider: "asana", method: "GET", pathShape: "/workspaces/{}/workspace_memberships", pathTemplate: "/workspaces/{workspace_gid}/workspace_memberships", searchQuery: "workspace memberships for workspace", write: false },
  { name: "asana.user.get", provider: "asana", method: "GET", pathShape: "/users/{}", pathTemplate: "/users/{user_gid}", searchQuery: "get a user", write: false },
  { name: "asana.task.list", provider: "asana", method: "GET", pathShape: "/tasks", pathTemplate: "/tasks", searchQuery: "get multiple tasks", write: false },
  { name: "asana.task.get", provider: "asana", method: "GET", pathShape: "/tasks/{}", pathTemplate: "/tasks/{task_gid}", searchQuery: "get task", write: false },
  { name: "asana.task.update", provider: "asana", method: "PUT", pathShape: "/tasks/{}", pathTemplate: "/tasks/{task_gid}", searchQuery: "update task", write: true },
  { name: "asana.workspace.remove", provider: "asana", method: "POST", pathShape: "/workspaces/{}/removeUser", pathTemplate: "/workspaces/{workspace_gid}/removeUser", searchQuery: "remove user from workspace", write: true },
  { name: "asana.project.get", provider: "asana", method: "GET", pathShape: "/projects/{}", pathTemplate: "/projects/{project_gid}", searchQuery: "get a project", write: false },
  { name: "asana.project.remove", provider: "asana", method: "POST", pathShape: "/projects/{}/removeMembers", pathTemplate: "/projects/{project_gid}/removeMembers", searchQuery: "remove members from project", write: true },
];

const BY_NAME: ReadonlyMap<string, AllowedRoute> = new Map(ROUTES.map((route) => [route.name, route]));

export const ALLOWED_ROUTES: readonly AllowedRoute[] = ROUTES;

export function normalizePathShape(path: string): string {
  return path
    .replace(/^https?:\/\/[^/]+/, "")
    .replace(/^\/(v1|api\/1\.0)(?=\/)/, "")
    .replace(/\{[^}]+\}|:[A-Za-z_]+/g, "{}")
    .replace(/\/$/, "");
}

export function extractPathParamNames(pathTemplate: string): string[] {
  const names: string[] = [];
  for (const match of pathTemplate.matchAll(/\{([^}]+)\}|:([A-Za-z_]+)/g)) {
    const name = match[1] ?? match[2];
    if (name) names.push(name);
  }
  return names;
}

export function getAllowedRoute(name: RouteName | string): AllowedRoute | undefined {
  return BY_NAME.get(name);
}

export function isRouteAllowed(provider: Provider, method: string, path: string): boolean {
  const upperMethod = method.toUpperCase() as HttpMethod;
  const shape = normalizePathShape(path);
  return ROUTES.some((route) => route.provider === provider && route.method === upperMethod && route.pathShape === shape);
}

export function matchesAllowedRoute(spec: AllowedRoute, provider: Provider, method: string, path: string): boolean {
  return (
    spec.provider === provider &&
    spec.method === method.toUpperCase() &&
    spec.pathShape === normalizePathShape(path)
  );
}
