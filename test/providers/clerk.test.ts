import assert from "node:assert/strict";
import { test } from "node:test";
import { ProviderReadError } from "../../src/core/contracts";
import { createClerkAdapter } from "../../src/providers/clerk";
import type { RouterClient, RouterRequest, RouterResponse } from "../../src/router";
import { adapterContract } from "../core/adapter-contract";

type FakeClerkUser = { id: string; banned: boolean; email_addresses: Array<{ email_address: string }> };

function makeFakeClerkRouter(over: { users?: FakeClerkUser[]; sessions?: Record<string, Array<{ id: string; status: string }>> } = {}) {
  const users: FakeClerkUser[] = over.users ?? [
    { id: "user_leaver", banned: false, email_addresses: [{ email_address: "leaver@example.com" }] },
    { id: "user_other", banned: false, email_addresses: [{ email_address: "leaver@example.com.evil.test" }] },
  ];
  const sessions: Record<string, Array<{ id: string; status: string }>> = over.sessions ?? {
    user_leaver: [{ id: "sess_1", status: "active" }],
  };

  const router: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      const p = req.pathParams ?? {};
      switch (req.route) {
        case "clerk.user.list": {
          const email = req.query?.email_address ? String(req.query.email_address) : undefined;
          const result = email ? users : users.slice(0, Number(req.query?.limit ?? 10));
          return { status: 200, data: result as T };
        }
        case "clerk.user.get": {
          const user = users.find((u) => u.id === p.user_id);
          return user ? { status: 200, data: user as T } : { status: 404, data: null as T };
        }
        case "clerk.session.list": {
          const userId = String(req.query?.user_id ?? "");
          const status = req.query?.status ? String(req.query.status) : undefined;
          const list = (sessions[userId] ?? []).filter((s) => !status || s.status === status);
          return { status: 200, data: list as T };
        }
        case "clerk.user.ban": {
          const user = users.find((u) => u.id === p.user_id);
          if (!user) return { status: 404, data: null as T };
          user.banned = true;
          sessions[user.id] = [];
          return { status: 200, data: user as T };
        }
        default:
          throw new Error(`Unexpected route: ${req.route}`);
      }
    },
  };
  return { router, users, sessions };
}

adapterContract(
  "Clerk adapter",
  () => createClerkAdapter(makeFakeClerkRouter().router),
  { leaverId: "user_leaver", successorId: "user_admin" },
);

test("clerk checkConnection returns instance admin after successful read and throws on 401", async () => {
  const { router } = makeFakeClerkRouter();
  const adapter = createClerkAdapter(router);
  assert.deepEqual(await adapter.checkConnection(), {
    connectedUserId: "instance",
    connectedLabel: "Clerk target instance",
    isAdmin: true,
  });

  const failRouter: RouterClient = {
    async call<T = unknown>(): Promise<RouterResponse<T>> {
      return { status: 401, data: null as T };
    },
  };
  await assert.rejects(
    () => createClerkAdapter(failRouter).checkConnection(),
    (err: unknown) => err instanceof ProviderReadError && err.provider === "clerk" && err.reason === "reconnect",
  );
});

test("clerk findPerson matches one exact email only", async () => {
  const { router } = makeFakeClerkRouter();
  const adapter = createClerkAdapter(router);
  const matches = await adapter.findPerson({ name: "Leaver", email: "LEAVER@example.com" });
  assert.deepEqual(matches, [
    { providerUserId: "user_leaver", label: "leaver@example.com", confidence: "exact", method: "email" },
  ]);
});

test("clerk reports at_target only when banned AND zero active sessions", async () => {
  const bannedWithSession = makeFakeClerkRouter({
    users: [{ id: "user_leaver", banned: true, email_addresses: [{ email_address: "leaver@example.com" }] }],
    sessions: { user_leaver: [{ id: "sess_live", status: "active" }] },
  });
  const adapter1 = createClerkAdapter(bannedWithSession.router);
  const obs1 = await adapter1.observe({ actionId: "CL1", params: { userId: "user_leaver" } });
  assert.equal(obs1.kind, "not_at_target");

  const unbannedNoSession = makeFakeClerkRouter({
    users: [{ id: "user_leaver", banned: false, email_addresses: [{ email_address: "leaver@example.com" }] }],
    sessions: { user_leaver: [] },
  });
  const adapter2 = createClerkAdapter(unbannedNoSession.router);
  const obs2 = await adapter2.observe({ actionId: "CL1", params: { userId: "user_leaver" } });
  assert.equal(obs2.kind, "not_at_target");

  const closed = makeFakeClerkRouter({
    users: [{ id: "user_leaver", banned: true, email_addresses: [{ email_address: "leaver@example.com" }] }],
    sessions: { user_leaver: [] },
  });
  const adapter3 = createClerkAdapter(closed.router);
  const obs3 = await adapter3.observe({ actionId: "CL1", params: { userId: "user_leaver" } });
  assert.equal(obs3.kind, "at_target");
});

test("clerk rejects missing banned flag and truncated session lists", async () => {
  const missingBannedRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      if (req.route === "clerk.user.get") return { status: 200, data: { id: "user_leaver" } as T };
      return { status: 200, data: [] as T };
    },
  };
  assert.deepEqual(
    await createClerkAdapter(missingBannedRouter).observe({ actionId: "CL1", params: { userId: "user_leaver" } }),
    { kind: "inconclusive", reason: "invalid_user_response" },
  );

  const truncSessionRouter: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      if (req.route === "clerk.user.get") return { status: 200, data: { id: "user_leaver", banned: true } as T };
      return { status: 200, data: [] as T, truncated: true };
    },
  };
  assert.deepEqual(
    await createClerkAdapter(truncSessionRouter).observe({ actionId: "CL1", params: { userId: "user_leaver" } }),
    { kind: "inconclusive", reason: "response_truncated" },
  );

  const dupUserRouter: RouterClient = {
    async call<T = unknown>(): Promise<RouterResponse<T>> {
      return {
        status: 200,
        data: [
          { id: "user_1", banned: false, email_addresses: [{ email_address: "a@example.com" }] },
          { id: "user_1", banned: false, email_addresses: [{ email_address: "a@example.com" }] },
        ] as T,
      };
    },
  };
  assert.equal((await createClerkAdapter(dupUserRouter).findPerson({ name: "A", email: "a@example.com" })).length, 1);
});
