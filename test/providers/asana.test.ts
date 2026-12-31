import assert from "node:assert/strict";
import { test } from "node:test";
import { createAsanaAdapter } from "../../src/providers/asana";
import { createAvailableLiveAdapters, validateProduckMcpUrl } from "../../src/providers";
import type { RouterClient, RouterRequest, RouterResponse } from "../../src/router";
import { adapterContract } from "../core/adapter-contract";

type FakeMember = { gid: string; is_active: boolean; is_admin: boolean; user: { gid: string; name: string; email: string } };
type FakeTask = { gid: string; name: string; completed: boolean; assignee: string | null };

function makeFakeAsanaRouter(over: {
  members?: FakeMember[];
  tasks?: FakeTask[];
  ignoreTaskUpdate?: boolean;
  failMembershipReadStatus?: number;
} = {}) {
  const members: FakeMember[] = over.members ?? [
    { gid: "m1", is_active: true, is_admin: true, user: { gid: "u_admin", name: "Admin", email: "admin@example.com" } },
    { gid: "m2", is_active: true, is_admin: false, user: { gid: "u_leaver", name: "Leaver", email: "leaver@example.com" } },
  ];
  const tasks: FakeTask[] = over.tasks ?? [
    { gid: "t1", name: "Launch list", completed: false, assignee: "u_leaver" },
    { gid: "t2", name: "Vendor call", completed: false, assignee: "u_leaver" },
  ];

  const router: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      const p = req.pathParams ?? {};
      switch (req.route) {
        case "asana.user.get":
          return { status: 200, data: { data: { gid: "u_admin", name: "Admin", email: "admin@example.com" } } as T };
        case "asana.workspace.members": {
          if (over.failMembershipReadStatus) return { status: over.failMembershipReadStatus, data: null as T };
          const limit = Number(req.query?.limit ?? 100);
          const start = Number(req.query?.offset ?? 0);
          const slice = members.slice(start, start + limit);
          const nextOffset = start + limit < members.length ? String(start + limit) : null;
          return {
            status: 200,
            data: { data: slice, next_page: nextOffset ? { offset: nextOffset } : null } as T,
          };
        }
        case "asana.task.list": {
          const assignee = String(req.query?.assignee ?? "");
          const limit = Number(req.query?.limit ?? 100);
          const start = Number(req.query?.offset ?? 0);
          const filtered = tasks.filter((t) => !t.completed && t.assignee === assignee);
          const slice = filtered.slice(start, start + limit).map((t) => ({
            gid: t.gid,
            name: t.name,
            completed: t.completed,
            assignee: t.assignee ? { gid: t.assignee } : null,
          }));
          const nextOffset = start + limit < filtered.length ? String(start + limit) : null;
          return {
            status: 200,
            data: { data: slice, next_page: nextOffset ? { offset: nextOffset } : null } as T,
          };
        }
        case "asana.task.get": {
          const t = tasks.find((x) => x.gid === p.task_gid);
          return t
            ? { status: 200, data: { data: { gid: t.gid, name: t.name, completed: t.completed, assignee: t.assignee ? { gid: t.assignee } : null } } as T }
            : { status: 404, data: null as T };
        }
        case "asana.task.update": {
          const t = tasks.find((x) => x.gid === p.task_gid);
          const body = req.body as { data?: { assignee?: string } } | undefined;
          if (!over.ignoreTaskUpdate && t && body?.data?.assignee) {
            t.assignee = body.data.assignee;
          }
          return { status: 200, data: { data: t } as T };
        }
        case "asana.workspace.remove": {
          const body = req.body as { data?: { user?: string } } | undefined;
          const idx = members.findIndex((m) => m.user.gid === body?.data?.user);
          if (idx >= 0) members.splice(idx, 1);
          return { status: 200, data: { data: {} } as T };
        }
        default:
          throw new Error(`Unexpected route: ${req.route}`);
      }
    },
  };
  return { router, members, tasks };
}

adapterContract(
  "Asana adapter",
  () => createAsanaAdapter(makeFakeAsanaRouter().router, { workspaceGid: "ws_1" }),
  { leaverId: "u_leaver", successorId: "u_admin" },
);

test("asana checkConnection reports isAdmin accurately", async () => {
  const adminRouter = makeFakeAsanaRouter();
  assert.equal((await createAsanaAdapter(adminRouter.router, { workspaceGid: "ws_1" }).checkConnection()).isAdmin, true);

  const nonAdminRouter = makeFakeAsanaRouter({
    members: [{ gid: "m1", is_active: true, is_admin: false, user: { gid: "u_admin", name: "Admin", email: "admin@example.com" } }],
  });
  assert.equal((await createAsanaAdapter(nonAdminRouter.router, { workspaceGid: "ws_1" }).checkConnection()).isAdmin, false);
});

test("asana paginates memberships and tasks and matches exact email", async () => {
  const { router } = makeFakeAsanaRouter();
  const adapter = createAsanaAdapter(router, { workspaceGid: "ws_1", pageSize: 1 });
  const matches = await adapter.findPerson({ name: "Leaver", email: "LEAVER@example.com" });
  assert.deepEqual(matches, [{ providerUserId: "u_leaver", label: "leaver@example.com", confidence: "exact", method: "email" }]);

  const items = await adapter.discover({ leaverId: "u_leaver", successorId: "u_admin" });
  assert.equal(items.filter((i) => i.kind === "membership").length, 1);
  assert.equal(items.filter((i) => i.kind === "task").length, 2);
});

test("asana treats inactive membership as removed only on trusted read, and returns uncertain if AS2 read-back mismatches", async () => {
  const inactive = makeFakeAsanaRouter({
    members: [{ gid: "m2", is_active: false, is_admin: false, user: { gid: "u_leaver", name: "Leaver", email: "leaver@example.com" } }],
  });
  assert.equal(
    (await createAsanaAdapter(inactive.router, { workspaceGid: "ws_1" }).observe({ actionId: "AS1", params: { workspaceGid: "ws_1", userGid: "u_leaver" } })).kind,
    "at_target",
  );

  const failedRead = makeFakeAsanaRouter({ failMembershipReadStatus: 503 });
  assert.equal(
    (await createAsanaAdapter(failedRead.router, { workspaceGid: "ws_1" }).observe({ actionId: "AS1", params: { workspaceGid: "ws_1", userGid: "u_leaver" } })).kind,
    "inconclusive",
  );

  const ignoredUpdate = makeFakeAsanaRouter({ ignoreTaskUpdate: true });
  assert.deepEqual(
    await createAsanaAdapter(ignoredUpdate.router, { workspaceGid: "ws_1" }).apply({ actionId: "AS2", params: { taskGid: "t1", successorGid: "u_admin" } }),
    { kind: "uncertain" },
  );
});

test("createAvailableLiveAdapters returns all three adapters when configured", () => {
  const dummyRouter: RouterClient = { async call<T = unknown>(): Promise<RouterResponse<T>> { return { status: 200, data: null as T }; } };
  const adapters = createAvailableLiveAdapters(
    { GITHUB_OWNER: "acme", GITHUB_REPO: "app", ASANA_WORKSPACE_GID: "ws_1" },
    dummyRouter,
  );
  assert.ok(adapters.github);
  assert.ok(adapters.clerk);
  assert.ok(adapters.asana);
});

test("asana rejects empty workspaceGid and fails closed on pagination cap or truncation", async () => {
  assert.throws(() => createAsanaAdapter(makeFakeAsanaRouter().router, { workspaceGid: "  " }));

  const endlessRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      const next = String(Number(req.query?.offset ?? 0) + 1);
      return {
        status: 200,
        data: { data: [], next_page: { offset: next } } as T,
      };
    },
  };
  assert.deepEqual(
    await createAsanaAdapter(endlessRouter, { workspaceGid: "ws_1" }).observe({
      actionId: "AS1",
      params: { workspaceGid: "ws_1", userGid: "u_leaver" },
    }),
    { kind: "inconclusive", reason: "pagination_limit_reached" },
  );

  const truncRouter: RouterClient = {
    async call<T = unknown>(): Promise<RouterResponse<T>> {
      return { status: 200, data: { data: [] } as T, truncated: true };
    },
  };
  assert.deepEqual(
    await createAsanaAdapter(truncRouter, { workspaceGid: "ws_1" }).observe({
      actionId: "AS1",
      params: { workspaceGid: "ws_1", userGid: "u_leaver" },
    }),
    { kind: "inconclusive", reason: "response_truncated" },
  );
});

test("validateProduckMcpUrl allows https and local http only", () => {
  assert.equal(validateProduckMcpUrl("https://agentic.tryproduck.com/mcp"), "https://agentic.tryproduck.com/mcp");
  assert.equal(validateProduckMcpUrl("http://127.0.0.1:4000/mcp"), "http://127.0.0.1:4000/mcp");
  assert.throws(() => validateProduckMcpUrl("http://agentic.tryproduck.com/mcp"));
  assert.throws(() => validateProduckMcpUrl("file:///etc/passwd"));
});

test("asana skips users/me when explicit adminUserGid is configured and still enforces is_admin", async () => {
  let calledMe = 0;
  const meBlockedRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      if (req.route === "asana.user.get") {
        calledMe++;
        return { status: 401, data: null as T };
      }
      return {
        status: 200,
        data: {
          data: [
            { gid: "m1", is_active: true, is_admin: true, user: { gid: "u_admin", name: "Admin", email: "admin@example.com" } },
            { gid: "m2", is_active: true, is_admin: false, user: { gid: "u_member", name: "Member", email: "member@example.com" } },
          ],
          next_page: null,
        } as T,
      };
    },
  };
  await assert.rejects(() => createAsanaAdapter(meBlockedRouter, { workspaceGid: "ws_1" }).checkConnection());
  assert.equal(calledMe, 1);
  const ok = await createAsanaAdapter(meBlockedRouter, { workspaceGid: "ws_1", adminUserGid: "u_admin" }).checkConnection();
  assert.deepEqual(ok, { connectedUserId: "u_admin", connectedLabel: "Admin", isAdmin: true });
  assert.equal(calledMe, 1);
  const nonAdmin = await createAsanaAdapter(meBlockedRouter, { workspaceGid: "ws_1", adminUserGid: "u_member" }).checkConnection();
  assert.equal(nonAdmin.isAdmin, false);
});
