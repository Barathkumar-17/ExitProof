import { z } from "zod";
import type { LiveAdaptersEnv } from "../../src/providers";
import { createRouterClient, getAllowedRoute, type RouteName } from "../../src/router";

// Exercise the normal route allowlist and parameter mapping, replacing only
// the transport. Changes are visible to later reads through all three adapters.
export function createFakeRouter({ ownerGid = "u_successor", active = true, workspaceAdmin = false } = {}) {
  const projectRead = getAllowedRoute("asana.project.get");
  if (!projectRead || projectRead.method !== "GET" || projectRead.pathTemplate !== "/projects/{project_gid}" || projectRead.write) {
    throw new Error("Expected asana.project.get to allow GET /projects/{project_gid}");
  }
  const project = {
    gid: "p_1", name: "Launch", privacy_setting: "private", owner: { gid: ownerGid },
    members: [{ gid: "u_leaver" }, { gid: "u_successor" }],
  };
  const env: LiveAdaptersEnv = {
    GITHUB_OWNER: "demo", GITHUB_REPO: "app", ASANA_WORKSPACE_GID: "ws_1", ASANA_PROJECT_GID: project.gid,
  };
  const calls: string[] = [];
  const failures = new Map<RouteName, number>();
  const members = new Set(["leaver-gh", "successor-gh"]);
  const key = { id: 101, title: "old-laptop", added_by: "leaver-gh" };
  let keyExists = true;
  const assignees = new Set(["leaver-gh"]);
  const issue = () => ({ number: 1, title: "Fix login", assignees: [...assignees].map(login => ({ login })) });
  const users = ["leaver", "successor"].map(name => ({
    id: "user_" + name, banned: false, email_addresses: [{ email_address: name + "@example.com" }],
  }));
  const memberships = ["leaver", "successor"].map(name => ({
    gid: "m_" + name, is_active: name !== "successor" || active, is_admin: workspaceAdmin && name === "successor",
    user: { gid: "u_" + name, name, email: name + "@example.com" },
  }));
  const task = { gid: "t1", name: "Launch list", completed: false, assignee: { gid: "u_leaver" } };
  const ok = (data: unknown, status = 200) => ({ status, data: structuredClone(data) });
  const missing = { status: 404, data: null };
  const router = createRouterClient({
    async search(spec) {
      return { id: spec.name, path: spec.pathTemplate, provider: spec.provider, method: spec.method };
    },
    async execute({ spec, pathParams: p, query, body }) {
      calls.push(spec.name);
      const failure = failures.get(spec.name);
      if (failure !== undefined) return { status: failure, data: null };
      switch (spec.name) {
        case "github.me": return ok({ login: "successor-gh" });
        case "github.repo.get": return ok({ full_name: "demo/app" });
        case "github.member.get": {
          const login = p.username;
          if (!login || !members.has(login)) return missing;
          return ok({ user: { login }, role: login === "successor-gh" ? "admin" : "member", state: "active" });
        }
        case "github.member.remove": return members.delete(p.username ?? "") ? ok(null, 204) : missing;
        case "github.member.list": return ok([...members].map(login => ({ login })));
        case "github.invitation.list": return ok([]);
        case "github.key.list": return ok(keyExists ? [key] : []);
        case "github.key.get": return keyExists && p.key_id === String(key.id) ? ok(key) : missing;
        case "github.key.delete":
          if (!keyExists || p.key_id !== String(key.id)) return missing;
          keyExists = false;
          return ok(null, 204);
        case "github.assignee.check": return members.has(p.assignee ?? "") ? ok(null, 204) : missing;
        case "github.issue.list": return ok(assignees.has(String(query?.assignee)) ? [issue()] : []);
        case "github.issue.get": return p.issue_number === "1" ? ok(issue()) : missing;
        case "github.issue.assign":
        case "github.issue.unassign": {
          if (p.issue_number !== "1") return missing;
          const { assignees: names } = z.object({ assignees: z.array(z.string()) }).parse(body);
          for (const name of names) {
            if (spec.name === "github.issue.assign") assignees.add(name);
            else assignees.delete(name);
          }
          return ok(issue());
        }
        case "clerk.user.list": return ok(users.filter(user => !query?.email_address ||
          user.email_addresses.some(entry => entry.email_address === query.email_address)));
        case "clerk.user.get":
        case "clerk.user.ban": {
          const user = users.find(u => u.id === p.user_id);
          if (!user) return missing;
          if (spec.name === "clerk.user.ban") user.banned = true;
          return ok(user);
        }
        case "clerk.session.list":
          return ok(users.some(user => user.id === query?.user_id && !user.banned)
            ? [{ id: "session_1", status: "active" }] : []);
        case "asana.user.get": return ok({ data: memberships.find(m => m.user.gid === "u_successor")?.user });
        case "asana.workspace.members": return ok({ data: memberships, next_page: null });
        case projectRead.name: return p.project_gid === project.gid ? ok({ data: project }) : missing;
        case "asana.project.remove": {
          if (p.project_gid !== project.gid) return missing;
          const { data } = z.object({ data: z.object({ members: z.string().min(1).regex(/^[^,]+$/) }) }).parse(body);
          const index = project.members.findIndex(m => m.gid === data.members);
          if (index < 0) return missing;
          project.members.splice(index, 1);
          return ok({ data: project });
        }
        case "asana.task.list": return ok({ data: query?.assignee === task.assignee.gid ? [{ ...task, projects: [{ gid: project.gid }] }] : [], next_page: null });
        case "asana.task.get": return p.task_gid === task.gid ? ok({ data: task }) : missing;
        case "asana.task.update": {
          if (p.task_gid !== task.gid) return missing;
          const { data } = z.object({ data: z.object({ assignee: z.string() }) }).parse(body);
          task.assignee = { gid: data.assignee };
          return ok({ data: task });
        }
        default: throw new Error("Unexpected route: " + spec.name);
      }
    },
  });
  return { router, env, calls, failures, project, projectRead, memberships };
}
