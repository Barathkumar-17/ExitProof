import assert from "node:assert/strict";
import { test } from "node:test";
import { ProviderReadError } from "../../src/core/contracts";
import { createAsanaAdapter } from "../../src/providers/asana";
import { createAvailableLiveAdapters, validateProduckMcpUrl } from "../../src/providers";
import type { RouterClient, RouterRequest, RouterResponse } from "../../src/router";
import { adapterContract } from "../core/adapter-contract";

type FakeMember = { gid: string; is_active: boolean; is_admin: boolean; user: { gid: string; name: string; email: string } };
type FakeTask = { gid: string; name: string; completed: boolean; assignee: string | null; project?: string };
type FakeProject = {
  gid: string;
  name: string;
  privacy_setting?: string;
  owner?: { gid: string } | null;
  members?: Array<{ gid: string }>;
};

function makeFakeAsanaRouter(over: {
  members?: FakeMember[];
  tasks?: FakeTask[];
  project?: FakeProject;
  ignoreTaskUpdate?: boolean;
  failProjectReadStatus?: number;
  truncatedProject?: boolean;
} = {}) {
  const members: FakeMember[] = over.members ?? [
    { gid: "m1", is_active: true, is_admin: false, user: { gid: "u_admin", name: "Admin", email: "admin@example.com" } },
    { gid: "m2", is_active: true, is_admin: false, user: { gid: "u_leaver", name: "Leaver", email: "leaver@example.com" } },
  ];
  const tasks: FakeTask[] = over.tasks ?? [
    { gid: "t1", name: "Launch list", completed: false, assignee: "u_leaver" },
    { gid: "t2", name: "Vendor call", completed: false, assignee: "u_leaver" },
  ];
  const project: FakeProject = over.project ?? {
    gid: "p_1",
    name: "ExitProof Private",
    privacy_setting: "private",
    owner: { gid: "u_admin" },
    members: [{ gid: "u_admin" }, { gid: "u_leaver" }],
  };
  const calls: RouterRequest[] = [];

  const router: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      calls.push(req);
      const p = req.pathParams ?? {};
      switch (req.route) {
        case "asana.user.get":
          return { status: 200, data: { data: { gid: "u_admin", name: "Admin", email: "admin@example.com" } } as T };
        case "asana.workspace.members": {
          const limit = Number(req.query?.limit ?? 100);
          const start = Number(req.query?.offset ?? 0);
          const slice = members.slice(start, start + limit);
          const nextOffset = start + limit < members.length ? String(start + limit) : null;
          return {
            status: 200,
            data: { data: slice, next_page: nextOffset ? { offset: nextOffset } : null } as T,
          };
        }
        case "asana.project.get": {
          if (over.failProjectReadStatus) return { status: over.failProjectReadStatus, data: null as T };
          if (over.truncatedProject) return { status: 200, data: { data: project } as T, truncated: true };
          return { status: 200, data: { data: project } as T };
        }
        case "asana.project.remove": {
          const body = req.body as { data?: { members?: string } } | undefined;
          const memberGids = (body?.data?.members ?? "").split(",").map((s) => s.trim()).filter(Boolean);
          project.members = (project.members ?? []).filter((m) => !memberGids.includes(m.gid));
          return { status: 200, data: { data: project } as T };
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
            projects: [{ gid: t.project ?? "p_1" }],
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
        default:
          throw new Error(`Unexpected route: ${req.route}`);
      }
    },
  };
  return { router, members, tasks, project, calls };
}

adapterContract(
  "Asana adapter",
  () => createAsanaAdapter(makeFakeAsanaRouter().router, { workspaceGid: "ws_1", projectGid: "p_1" }),
  { leaverId: "u_leaver", successorId: "u_admin" },
);

test("asana checkConnection grants isAdmin only to active project owner", async () => {
  const owner = makeFakeAsanaRouter();
  assert.equal((await createAsanaAdapter(owner.router, { workspaceGid: "ws_1", projectGid: "p_1" }).checkConnection()).isAdmin, true);

  const nonOwnerWorkspaceAdmin = makeFakeAsanaRouter({
    members: [{ gid: "m1", is_active: true, is_admin: true, user: { gid: "u_admin", name: "Admin", email: "admin@example.com" } }],
    project: { gid: "p_1", name: "Proj", privacy_setting: "private", owner: { gid: "u_leaver" }, members: [{ gid: "u_leaver" }] },
  });
  assert.equal((await createAsanaAdapter(nonOwnerWorkspaceAdmin.router, { workspaceGid: "ws_1", projectGid: "p_1" }).checkConnection()).isAdmin, false);

  const inactiveOwner = makeFakeAsanaRouter({
    members: [{ gid: "m1", is_active: false, is_admin: true, user: { gid: "u_admin", name: "Admin", email: "admin@example.com" } }],
  });
  assert.equal((await createAsanaAdapter(inactiveOwner.router, { workspaceGid: "ws_1", projectGid: "p_1" }).checkConnection()).isAdmin, false);
});

test("asana discover lists AS1 only for project members and blocks non-private projects", async () => {
  const notMember = makeFakeAsanaRouter({
    project: { gid: "p_1", name: "Private", privacy_setting: "private", owner: { gid: "u_admin" }, members: [{ gid: "u_admin" }] },
  });
  const items1 = await createAsanaAdapter(notMember.router, { workspaceGid: "ws_1", projectGid: "p_1" }).discover({
    leaverId: "u_leaver",
    successorId: "u_admin",
  });
  assert.equal(items1.some((i) => i.target.actionId === "AS1"), false);

  const notPrivate = makeFakeAsanaRouter({
    project: { gid: "p_1", name: "Shared", privacy_setting: "public_to_workspace", owner: { gid: "u_admin" }, members: [{ gid: "u_admin" }, { gid: "u_leaver" }] },
  });
  const items2 = await createAsanaAdapter(notPrivate.router, { workspaceGid: "ws_1", projectGid: "p_1" }).discover({
    leaverId: "u_leaver",
    successorId: "u_admin",
  });
  const as1 = items2.find((i) => i.target.actionId === "AS1");
  assert.ok(as1);
  assert.ok(as1.blocker?.includes("private"));
});

test("asana observe AS1 fails closed on non-private, missing fields, 404, mismatch, and truncation", async () => {
  const target = { actionId: "AS1" as const, params: { projectGid: "p_1", userGid: "u_leaver" } };

  const publicProj = makeFakeAsanaRouter({
    project: { gid: "p_1", name: "Shared", privacy_setting: "private_to_team", owner: { gid: "u_admin" }, members: [{ gid: "u_admin" }] },
  });
  assert.equal((await createAsanaAdapter(publicProj.router, { workspaceGid: "ws_1", projectGid: "p_1" }).observe(target)).kind, "inconclusive");

  const missingMembers = makeFakeAsanaRouter({
    project: { gid: "p_1", name: "Proj", privacy_setting: "private", owner: { gid: "u_admin" } },
  });
  assert.equal((await createAsanaAdapter(missingMembers.router, { workspaceGid: "ws_1", projectGid: "p_1" }).observe(target)).kind, "inconclusive");

  const notFound = makeFakeAsanaRouter({ failProjectReadStatus: 404 });
  assert.equal((await createAsanaAdapter(notFound.router, { workspaceGid: "ws_1", projectGid: "p_1" }).observe(target)).kind, "inconclusive");

  const truncated = makeFakeAsanaRouter({ truncatedProject: true });
  assert.equal((await createAsanaAdapter(truncated.router, { workspaceGid: "ws_1", projectGid: "p_1" }).observe(target)).kind, "inconclusive");

  const wrongGid = makeFakeAsanaRouter({
    project: { gid: "p_other", name: "Other", privacy_setting: "private", owner: { gid: "u_admin" }, members: [] },
  });
  assert.equal((await createAsanaAdapter(wrongGid.router, { workspaceGid: "ws_1", projectGid: "p_1" }).observe(target)).kind, "inconclusive");
});

test("asana apply AS1 sends data.members as string per live OpenAPI schema and AS2 verifies read-back", async () => {
  const fake = makeFakeAsanaRouter();
  const adapter = createAsanaAdapter(fake.router, { workspaceGid: "ws_1", projectGid: "p_1" });
  assert.deepEqual(await adapter.apply({ actionId: "AS1", params: { projectGid: "p_1", userGid: "u_leaver" } }), { kind: "accepted" });
  const removeCall = fake.calls.find((c) => c.route === "asana.project.remove");
  assert.deepEqual(removeCall?.body, { data: { members: "u_leaver" } });
  assert.equal((await adapter.observe({ actionId: "AS1", params: { projectGid: "p_1", userGid: "u_leaver" } })).kind, "at_target");

  const ignoredUpdate = makeFakeAsanaRouter({ ignoreTaskUpdate: true });
  assert.deepEqual(
    await createAsanaAdapter(ignoredUpdate.router, { workspaceGid: "ws_1", projectGid: "p_1" }).apply({
      actionId: "AS2",
      params: { taskGid: "t1", successorGid: "u_admin" },
    }),
    { kind: "uncertain" },
  );
});

test("asana registry requires both ASANA_WORKSPACE_GID and ASANA_PROJECT_GID", () => {
  assert.throws(() => createAsanaAdapter(makeFakeAsanaRouter().router, { workspaceGid: "ws_1", projectGid: "  " }));
  const dummyRouter: RouterClient = { async call<T = unknown>(): Promise<RouterResponse<T>> { return { status: 200, data: null as T }; } };
  assert.equal(createAvailableLiveAdapters({ ASANA_WORKSPACE_GID: "ws_1" }, dummyRouter).asana, undefined);
  assert.ok(createAvailableLiveAdapters({ ASANA_WORKSPACE_GID: "ws_1", ASANA_PROJECT_GID: "p_1" }, dummyRouter).asana);
});

test("validateProduckMcpUrl allows https and local http only", () => {
  assert.equal(validateProduckMcpUrl("https://agentic.tryproduck.com/mcp"), "https://agentic.tryproduck.com/mcp");
  assert.equal(validateProduckMcpUrl("http://127.0.0.1:4000/mcp"), "http://127.0.0.1:4000/mcp");
  assert.throws(() => validateProduckMcpUrl("http://agentic.tryproduck.com/mcp"));
  assert.throws(() => validateProduckMcpUrl("file:///etc/passwd"));
});

test("asana.project.get omits opt_fields to avoid Produck 502 composio_tool_failed", async () => {
  const fake = makeFakeAsanaRouter();
  const adapter = createAsanaAdapter(fake.router, { workspaceGid: "ws_1", projectGid: "p_1" });
  await adapter.checkConnection();
  await adapter.discover({ leaverId: "u_leaver", successorId: "u_admin" });
  await adapter.observe({ actionId: "AS1", params: { projectGid: "p_1", userGid: "u_leaver" } });
  const projectCalls = fake.calls.filter((c) => c.route === "asana.project.get");
  assert.equal(projectCalls.length, 3);
  for (const call of projectCalls) {
    assert.equal(call.query?.opt_fields, undefined);
  }
});

test("asana task discovery unwraps double-nested Produck/Composio data envelope and omits invalid opt_fields", async () => {
  const fake = makeFakeAsanaRouter();
  let seenOptFields: unknown;
  const wrappedRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      if (req.route === "asana.task.list") {
        seenOptFields = req.query?.opt_fields;
        return {
          status: 200,
          data: {
            data: {
              data: [
                {
                  gid: "t9",
                  name: "Double wrapped task",
                  completed: false,
                  assignee: { gid: "u_leaver" },
                  projects: [{ gid: "p_1" }],
                },
              ],
              next_page: null,
            },
            next_page: null,
          } as T,
        };
      }
      return fake.router.call<T>(req);
    },
  };
  const items = await createAsanaAdapter(wrappedRouter, { workspaceGid: "ws_1", projectGid: "p_1" }).discover({
    leaverId: "u_leaver",
    successorId: "u_admin",
  });
  assert.equal(seenOptFields, "name,completed,assignee,projects");
  assert.ok(items.some((i) => i.target.actionId === "AS2" && i.externalId === "t9"));
});

test("asana.task.get omits opt_fields in AS2 apply and observe", async () => {
  const fake = makeFakeAsanaRouter();
  const adapter = createAsanaAdapter(fake.router, { workspaceGid: "ws_1", projectGid: "p_1" });
  assert.deepEqual(
    await adapter.apply({ actionId: "AS2", params: { taskGid: "t1", successorGid: "u_admin" } }),
    { kind: "accepted" },
  );
  assert.equal(
    (await adapter.observe({ actionId: "AS2", params: { taskGid: "t1", successorGid: "u_admin" } })).kind,
    "at_target",
  );
  const taskGetCalls = fake.calls.filter((c) => c.route === "asana.task.get");
  assert.equal(taskGetCalls.length, 2);
  for (const call of taskGetCalls) {
    assert.equal(call.query?.opt_fields, undefined);
  }
});

test("asana uses a configured adminUserGid only when users/me is blocked", async () => {
  let calledMe = 0;
  const fake = makeFakeAsanaRouter();
  const wrapped: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      if (req.route === "asana.user.get") {
        calledMe++;
        return { status: 401, data: null as T };
      }
      return fake.router.call<T>(req);
    },
  };
  await assert.rejects(() => createAsanaAdapter(wrapped, { workspaceGid: "ws_1", projectGid: "p_1" }).checkConnection());
  assert.equal(calledMe, 1);
  const ok = await createAsanaAdapter(wrapped, { workspaceGid: "ws_1", projectGid: "p_1", adminUserGid: "u_admin" }).checkConnection();
  assert.deepEqual(ok, { connectedUserId: "u_admin", connectedLabel: "Admin", isAdmin: true });
  assert.equal(calledMe, 2, "users/me is still asked first");

  // When users/me answers, it wins: a wrong configured ID cannot pass itself off as the connected account.
  const answered = await createAsanaAdapter(fake.router, { workspaceGid: "ws_1", projectGid: "p_1", adminUserGid: "u_leaver" }).checkConnection();
  assert.equal(answered.connectedUserId, "u_admin");
});

test("asana discovery moves only the tasks in the configured project, and refuses a list without projects", async () => {
  const { router } = makeFakeAsanaRouter({ tasks: [
    { gid: "t1", name: "In project", completed: false, assignee: "u_leaver" },
    { gid: "t9", name: "Somewhere else", completed: false, assignee: "u_leaver", project: "p_other" },
  ] });
  const config = { workspaceGid: "ws_1", projectGid: "p_1" };
  const input = { leaverId: "u_leaver", successorId: "u_admin" };
  const items = await createAsanaAdapter(router, config).discover(input);
  assert.deepEqual(items.filter((i) => i.kind === "task").map((i) => i.externalId), ["t1"]);

  const silent: RouterClient = { async call<T>(req: RouterRequest): Promise<RouterResponse<T>> {
    if (req.route !== "asana.task.list") return router.call<T>(req);
    return { status: 200, data: { data: [{ gid: "t1", name: "Unplaced", completed: false }], next_page: null } as T };
  } };
  await assert.rejects(createAsanaAdapter(silent, config).discover(input), ProviderReadError);
});

test("asana task discovery follows the page offset wherever Produck puts it, and refuses two that disagree", async () => {
  const fake = makeFakeAsanaRouter();
  const task = (gid: string) => ({ gid, name: gid, completed: false, assignee: { gid: "u_leaver" }, projects: [{ gid: "p_1" }] });
  const discover = (inner: unknown, outer: unknown) => createAsanaAdapter({
    async call<T>(req: RouterRequest): Promise<RouterResponse<T>> {
      if (req.route !== "asana.task.list") return fake.router.call<T>(req);
      const first = !req.query?.offset;
      return { status: 200, data: { data: { data: [task(first ? "t1" : "t2")], next_page: first ? inner : null }, next_page: first ? outer : null } as T };
    },
  }, { workspaceGid: "ws_1", projectGid: "p_1" }).discover({ leaverId: "u_leaver", successorId: "u_admin" });
  for (const [inner, outer] of [[{ offset: "a" }, null], [null, { offset: "a" }], [undefined, { offset: "a" }], [{ offset: "a" }, { offset: "a" }]]) {
    const tasks = (await discover(inner, outer)).filter((i) => i.kind === "task").map((i) => i.externalId);
    assert.deepEqual(tasks, ["t1", "t2"], JSON.stringify([inner, outer]));
  }
  await assert.rejects(discover({ offset: "a" }, { offset: "b" }), ProviderReadError);
});
