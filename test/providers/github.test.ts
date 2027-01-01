import assert from "node:assert/strict";
import { test } from "node:test";
import { ProviderReadError } from "../../src/core/contracts";
import { createGitHubAdapter } from "../../src/providers/github";
import type { RouterClient, RouterRequest, RouterResponse } from "../../src/router";
import { adapterContract } from "../core/adapter-contract";

type FakeGitHubState = {
  repoReadable: boolean;
  members: Record<string, { role: string; state: string }>;
  keys: Record<string, { title: string; added_by: string | null; last_used: string | null }>;
  assignable: Set<string>;
  issues: Record<string, { title: string; assignees: string[] }>;
  ignoreAssign?: boolean;
  failUnassignStatus?: number;
};

function makeFakeGitHubRouter(over: Partial<FakeGitHubState> = {}) {
  const state: FakeGitHubState = {
    repoReadable: true,
    members: {
      "admin-gh": { role: "admin", state: "active" },
      "leaver-gh": { role: "member", state: "active" },
    },
    keys: {
      "101": { title: "leaver-key", added_by: "leaver-gh", last_used: "2026-12-30T09:00:00.000Z" },
      "102": { title: "legacy-key", added_by: null, last_used: null },
      "103": { title: "other-key", added_by: "admin-gh", last_used: null },
    },
    assignable: new Set(["admin-gh", "leaver-gh"]),
    issues: {
      "1": { title: "Fix login", assignees: ["leaver-gh"] },
      "2": { title: "Update docs", assignees: ["leaver-gh"] },
    },
    ...over,
  };

  const calls: RouterRequest[] = [];
  const router: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      calls.push(req);
      const p = req.pathParams ?? {};
      switch (req.route) {
        case "github.me":
          return { status: 200, data: { login: "admin-gh" } as T };
        case "github.repo.get":
          return { status: state.repoReadable ? 200 : 403, data: (state.repoReadable ? { full_name: "acme/app" } : null) as T };
        case "github.member.get": {
          const user = p.username ?? "";
          const m = state.members[user];
          return m
            ? { status: 200, data: { state: m.state, role: m.role, user: { login: user } } as T }
            : { status: 404, data: null as T };
        }
        case "github.member.list":
        case "github.invitation.list": {
          const wanted = req.route === "github.member.list" ? "active" : "pending";
          const people = Object.entries(state.members).filter(([, m]) => m.state === wanted)
            .map(([login], index) => ({ id: index + 1, login }));
          const size = Number(req.query?.per_page ?? 100);
          const page = Number(req.query?.page ?? 1);
          return { status: 200, data: people.slice((page - 1) * size, page * size) as T };
        }
        case "github.member.remove": {
          delete state.members[p.username ?? ""];
          return { status: 204, data: null as T };
        }
        case "github.key.list": {
          if (!state.repoReadable) return { status: 404, data: null as T };
          const perPage = Number(req.query?.per_page ?? 100);
          const page = Number(req.query?.page ?? 1);
          const list = Object.entries(state.keys).map(([id, k]) => ({ id: Number(id), ...k }));
          const slice = list.slice((page - 1) * perPage, page * perPage);
          return { status: 200, data: slice as T };
        }
        case "github.key.get": {
          const k = state.keys[p.key_id ?? ""];
          return k ? { status: 200, data: { id: Number(p.key_id), ...k } as T } : { status: 404, data: null as T };
        }
        case "github.key.delete": {
          delete state.keys[p.key_id ?? ""];
          return { status: 204, data: null as T };
        }
        case "github.assignee.check": {
          return { status: state.assignable.has(p.assignee ?? "") ? 204 : 404, data: null as T };
        }
        case "github.issue.list": {
          const assignee = String(req.query?.assignee ?? "").toLowerCase();
          const perPage = Number(req.query?.per_page ?? 100);
          const page = Number(req.query?.page ?? 1);
          const list = Object.entries(state.issues)
            .filter(([, i]) => i.assignees.some((a) => a.toLowerCase() === assignee))
            .map(([num, i]) => ({ number: Number(num), title: i.title, assignees: i.assignees.map((login) => ({ login })) }));
          return { status: 200, data: list.slice((page - 1) * perPage, page * perPage) as T };
        }
        case "github.issue.get": {
          const issue = state.issues[p.issue_number ?? ""];
          return issue
            ? { status: 200, data: { number: Number(p.issue_number), title: issue.title, assignees: issue.assignees.map((login) => ({ login })) } as T }
            : { status: 404, data: null as T };
        }
        case "github.issue.assign": {
          const issue = state.issues[p.issue_number ?? ""];
          const body = req.body as { assignees?: string[] } | undefined;
          if (!state.ignoreAssign && issue && body?.assignees) {
            for (const login of body.assignees) {
              if (!issue.assignees.includes(login)) issue.assignees.push(login);
            }
          }
          return { status: 201, data: {} as T };
        }
        case "github.issue.unassign": {
          if (state.failUnassignStatus) return { status: state.failUnassignStatus, data: null as T };
          const issue = state.issues[p.issue_number ?? ""];
          const body = req.body as { assignees?: string[] } | undefined;
          if (issue && body?.assignees) {
            issue.assignees = issue.assignees.filter((a) => !body.assignees?.includes(a));
          }
          return { status: 200, data: {} as T };
        }
        default:
          throw new Error(`Unexpected route: ${req.route}`);
      }
    },
  };
  return { router, state, calls };
}

adapterContract(
  "GitHub adapter",
  () => createGitHubAdapter(makeFakeGitHubRouter().router, { org: "acme", repo: "app" }),
  { leaverId: "leaver-gh", successorId: "admin-gh" },
);

test("github discovers all pages, flags missing added_by as unknown, and ignores other owners", async () => {
  const { router } = makeFakeGitHubRouter();
  const adapter = createGitHubAdapter(router, { org: "acme", repo: "app", pageSize: 1 });
  const items = await adapter.discover({ leaverId: "leaver-gh", successorId: "admin-gh" });

  assert.ok(items.some((i) => i.kind === "membership" && i.externalId === "acme:leaver-gh"));
  assert.ok(items.some((i) => i.kind === "deploy_key" && i.externalId === "101" && i.ownership === "leaver"));
  assert.ok(items.some((i) => i.kind === "deploy_key" && i.externalId === "102" && i.ownership === "unknown" && i.originalOwner === null));
  assert.equal(items.some((i) => i.kind === "deploy_key" && i.externalId === "103"), false);
  assert.equal(items.filter((i) => i.kind === "issue").length, 2);
});

test("github sets blocker when successor cannot be assigned", async () => {
  const { router } = makeFakeGitHubRouter({ assignable: new Set(["leaver-gh"]) });
  const adapter = createGitHubAdapter(router, { org: "acme", repo: "app" });
  const items = await adapter.discover({ leaverId: "leaver-gh", successorId: "admin-gh" });
  const issues = items.filter((i) => i.kind === "issue");
  assert.equal(issues.length, 2);
  assert.ok(issues.every((i) => i.blocker !== null && i.blocker.includes("admin-gh")));
});

test("github GH4 returns uncertain if assignee add was ignored or unassign fails", async () => {
  const ignored = makeFakeGitHubRouter({ ignoreAssign: true });
  const adapter1 = createGitHubAdapter(ignored.router, { org: "acme", repo: "app" });
  const target = { actionId: "GH4" as const, params: { owner: "acme", repo: "app", issueNumber: "1", leaver: "leaver-gh", successor: "admin-gh" } };
  assert.deepEqual(await adapter1.apply(target), { kind: "uncertain" });
  assert.equal(ignored.calls.some((c) => c.route === "github.issue.unassign"), false);

  const partial = makeFakeGitHubRouter({ failUnassignStatus: 503 });
  const adapter2 = createGitHubAdapter(partial.router, { org: "acme", repo: "app" });
  assert.deepEqual(await adapter2.apply(target), { kind: "uncertain" });
});

test("github cannot prove absence from a 404 on an unreadable key list", async () => {
  const { router, calls } = makeFakeGitHubRouter({ keys: {}, repoReadable: false });
  const adapter = createGitHubAdapter(router, { org: "acme", repo: "app" });
  const obs = await adapter.observe({ actionId: "GH3", params: { owner: "acme", repo: "app", keyId: "101" } });
  assert.equal(obs.kind, "inconclusive");
  assert.deepEqual(calls.map(c => c.route), ["github.key.list"]);
});

test("github checkConnection reports admin flag and throws ProviderReadError on 401", async () => {
  const { router } = makeFakeGitHubRouter();
  const adapter = createGitHubAdapter(router, { org: "acme", repo: "app" });
  assert.deepEqual(await adapter.checkConnection(), {
    connectedUserId: "admin-gh",
    connectedLabel: "admin-gh",
    isAdmin: true,
  });

  const authFailRouter: RouterClient = {
    async call<T = unknown>(): Promise<RouterResponse<T>> {
      return { status: 401, data: null as T };
    },
  };
  await assert.rejects(
    () => createGitHubAdapter(authFailRouter, { org: "acme", repo: "app" }).checkConnection(),
    (err: unknown) => err instanceof ProviderReadError && err.provider === "github" && err.reason === "reconnect",
  );
});

test("github rejects empty config, self-handover, and fails closed on truncated responses", async () => {
  assert.throws(() => createGitHubAdapter(makeFakeGitHubRouter().router, { org: " ", repo: "app" }));
  assert.throws(() => createGitHubAdapter(makeFakeGitHubRouter().router, { org: "acme", repo: "" }));

  const adapter = createGitHubAdapter(makeFakeGitHubRouter().router, { org: "acme", repo: "app" });
  assert.deepEqual(
    await adapter.apply({ actionId: "GH4", params: { owner: "acme", repo: "app", issueNumber: "1", leaver: "same", successor: "SAME" } }),
    { kind: "rejected" },
  );

  const truncRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      if (req.route === "github.member.get") return { status: 200, data: { state: "active" } as T };
      return { status: 200, data: [] as T, truncated: true };
    },
  };
  await assert.rejects(
    () => createGitHubAdapter(truncRouter, { org: "acme", repo: "app" }).discover({ leaverId: "leaver-gh", successorId: "admin-gh" }),
    (err: unknown) => err instanceof ProviderReadError && err.reason === "unavailable",
  );
  assert.equal(
    (await createGitHubAdapter(truncRouter, { org: "acme", repo: "app" }).observe({ actionId: "GH4", params: { owner: "acme", repo: "app", issueNumber: "1", leaver: "leaver-gh", successor: "admin-gh" } })).kind,
    "inconclusive",
  );
});

test("github unwraps Produck/Composio membership and deploy_keys envelopes", async () => {
  const wrappedRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      switch (req.route) {
        case "github.me":
          return { status: 200, data: { user: { login: "admin-gh" } } as T };
        case "github.member.get":
          return {
            status: 200,
            data: {
              membership: {
                state: "active",
                role: req.pathParams?.username === "admin-gh" ? "admin" : "member",
                user: { login: req.pathParams?.username },
                direct_membership: true,
              },
            } as T,
          };
        case "github.key.list":
          return {
            status: 200,
            data: { deploy_keys: [{ id: 77, title: "wrapped-key", added_by: "leaver-gh" }] } as T,
          };
        default:
          return { status: 200, data: [] as T };
      }
    },
  };
  const adapter = createGitHubAdapter(wrappedRouter, { org: "acme", repo: "app" });
  const conn = await adapter.checkConnection();
  assert.deepEqual(conn, { connectedUserId: "admin-gh", connectedLabel: "admin-gh", isAdmin: true });
  const items = await adapter.discover({ leaverId: "leaver-gh", successorId: null });
  assert.ok(items.some((i) => i.kind === "membership"));
  assert.ok(items.some((i) => i.kind === "deploy_key" && i.externalId === "77"));
});

test("github proves private-repo key absence only from the authenticated key list", async () => {
  const privateFallbackRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      switch (req.route) {
        case "github.repo.get":
          return { status: 404, data: null as T };
        case "github.key.get":
          return { status: 404, data: null as T };
        case "github.key.list":
          return { status: 200, data: { deploy_keys: [] } as T };
        default:
          return { status: 404, data: null as T };
      }
    },
  };
  const adapter = createGitHubAdapter(privateFallbackRouter, { org: "acme", repo: "private-app" });
  const obs = await adapter.observe({ actionId: "GH3", params: { owner: "acme", repo: "private-app", keyId: "99" } });
  assert.equal(obs.kind, "at_target");

  const unreadableRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      if (req.route === "github.key.list") return { status: 401, data: null as T };
      return { status: 404, data: null as T };
    },
  };
  const obs2 = await createGitHubAdapter(unreadableRouter, { org: "acme", repo: "private-app" }).observe({
    actionId: "GH3",
    params: { owner: "acme", repo: "private-app", keyId: "99" },
  });
  assert.equal(obs2.kind, "inconclusive");
});

test("github uses matched leaverId as originalOwner when deploy key added_by differs in case", async () => {
  const mixedCaseRouter = makeFakeGitHubRouter({
    keys: {
      "201": { title: "mixed-case-key", added_by: "Leaver-GH", last_used: null },
      "202": { title: "unknown-key", added_by: null, last_used: null },
      "203": { title: "other-person-key", added_by: "Admin-GH", last_used: null },
    },
  });
  const items = await createGitHubAdapter(mixedCaseRouter.router, { org: "acme", repo: "app" }).discover({
    leaverId: "leaver-gh",
    successorId: "admin-gh",
  });
  const mixed = items.find((i) => i.externalId === "201");
  const unknown = items.find((i) => i.externalId === "202");
  assert.ok(mixed);
  assert.equal(mixed.ownership, "leaver");
  assert.equal(mixed.originalOwner, "leaver-gh");
  assert.ok(unknown);
  assert.equal(unknown.ownership, "unknown");
  assert.equal(unknown.originalOwner, null);
  assert.equal(items.some((i) => i.externalId === "203"), false);
});

test("discovery keeps access removal and records an unread handover as unknown", async () => {
  for (const broken of ["github.assignee.check", "github.issue.list"]) {
    const { router } = makeFakeGitHubRouter();
    const failing: RouterClient = {
      async call<T>(req: RouterRequest): Promise<RouterResponse<T>> {
        return req.route === broken ? { status: 502, data: null as T } : router.call<T>(req);
      },
    };
    const adapter = createGitHubAdapter(failing, { org: "acme", repo: "app" });
    const items = await adapter.discover({ leaverId: "leaver-gh", successorId: "admin-gh" });

    assert.ok(items.some(i => i.target.actionId === "GH1"), `${broken}: membership removal stays`);
    assert.ok(items.some(i => i.target.actionId === "GH3"), `${broken}: keys stay`);
    const handover = items.filter(i => i.target.actionId === "GH4");
    assert.equal(handover.length, 1, broken);
    assert.equal(handover[0]!.ownership, "unknown");
    assert.match(handover[0]!.blocker ?? "", /by hand/);
    // A case must never read this as done: the check is inconclusive and nothing is sent to GitHub.
    assert.equal((await adapter.observe(handover[0]!.target)).kind, "inconclusive");
  }
});
