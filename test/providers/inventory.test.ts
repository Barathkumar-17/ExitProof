import assert from "node:assert/strict";
import { test } from "node:test";
import { inventorySchema } from "../../src/core/scan";
import { inventory, readInventory } from "../../src/providers/inventory";
import { createRouterClient, type ExecuteInput, type RouterResponse } from "../../src/router";

const scope = { org: "demo", projectGid: "project" };
const ok = (data: unknown) => ({ status: 200, data });
function fake(override?: (request: ExecuteInput) => RouterResponse | undefined) {
  const calls: ExecuteInput[] = [];
  const router = createRouterClient({
    async search(spec) {
      return { id: spec.name, method: spec.method, path: spec.pathTemplate, provider: spec.provider };
    },
    async execute(request) {
      calls.push(request);
      const response = override?.(request);
      if (response) return response;
      const { spec, query, pathParams } = request;
      const page = Number(query?.page);
      switch (spec.name) {
        case "github.repo.list": return ok({ repositories: page === 1 ? [{ name: "one" }, { name: "two" }] : [{ name: "three" }] });
        case "github.member.list": return ok({ members: [{ login: "Example" }] });
        case "github.invitation.list": return ok([{ id: 5, login: null, email: "ignored@example.com" }]);
        case "github.outside.list": return ok([{ login: "vendor" }]);
        case "github.key.list": return ok({ deploy_keys: pathParams.repo === "one" ? [] : [
          { id: 4, added_by: { login: "EXAMPLE" }, read_only: false, last_used: "2026-12-31T12:01:00Z" },
        ] });
        case "clerk.user.list": return ok({ total_count: 3, data: query?.offset === 0
          ? [{ id: "a", banned: false }, { id: "b", banned: true }] : [{ id: "c", banned: false }] });
        case "asana.project.get": return ok({ data: { gid: "project", members: [{ gid: "a" }], privacy_setting: "private" } });
        default: throw new Error("Unexpected route");
      }
    },
  });
  return { router, calls };
}

test("inventory reads every visible repository and all user pages without provider writes or invitation emails", async () => {
  const { router, calls } = fake();
  const rows = inventorySchema.array().parse(await readInventory(router, scope, 2));
  assert.ok(calls.every(c => !c.spec.write && c.spec.method === "GET" && c.body === undefined));
  assert.deepEqual(calls.filter(c => c.spec.name === "github.key.list").map(c => c.pathParams.repo), ["one", "two", "three"]);
  assert.deepEqual(calls.filter(c => c.spec.name === "clerk.user.list").map(c => c.query?.offset), [0, 2]);
  assert.deepEqual(rows.map(r => r.kind), ["member", "outside", "invitation", "key", "key", "account", "account", "account", "project"]);
  const key = rows.find(r => r.kind === "key")!;
  assert.equal(key.write, true);
  assert.equal(key.accountId, "EXAMPLE");
  assert.equal(key.resource, "demo/two");
  assert.equal(key.lastUsedAt, "2026-12-31T12:01:00.000Z");
  assert.equal(rows.find(r => r.kind === "invitation")?.accountId, null);
  assert.ok(!JSON.stringify(rows).includes("ignored@example.com"));
  assert.match(rows.find(r => r.externalId === "b")!.evidence, /Banned/);
});

test("partial access creates gaps and keeps trusted results from other sources", async () => {
  const { router } = fake(({ spec, pathParams, query }) => {
    if (spec.name === "github.key.list" && pathParams.repo === "two") return { status: 403, data: [] };
    if (spec.name === "github.member.list") return { ...ok([]), truncated: true };
    if (spec.name === "clerk.user.list" && query?.offset === 2) return { status: 502, data: [] };
    if (spec.name === "asana.project.get") return ok({ data: { gid: "project", members: [], privacy_setting: "public_to_workspace" } });
  });
  const rows = await readInventory(router, scope, 2);
  assert.deepEqual(rows.filter(r => r.kind === "gap").map(r => r.resource), ["demo", "demo/two", "Target instance", "project"]);
  assert.equal(rows.some(r => r.kind === "account" || r.kind === "project"), false);
  assert.ok(rows.some(r => r.kind === "key" && r.resource === "demo/three"));
});

test("inventory refuses mismatched projects, repeated users and unsafe repository names", async () => {
  const { router, calls } = fake(({ spec }) => {
    if (spec.name === "github.repo.list") return ok([{ name: "../other" }]);
    if (spec.name === "clerk.user.list") return ok([{ id: "a", banned: false }, { id: "a", banned: true }]);
    if (spec.name === "asana.project.get") return ok({ data: { gid: "other", members: [{ gid: "x" }], privacy_setting: "private" } });
  });
  const rows = await readInventory(router, scope, 2);
  assert.equal(rows.filter(r => r.kind === "gap").length, 3);
  assert.ok(!calls.some(c => c.spec.name === "github.key.list"));
});

test("simulated inventory uses the sample identities, includes unknown ownership and is repeatable", async () => {
  const rows = inventorySchema.array().parse(await inventory("simulated"));
  assert.deepEqual(await inventory("simulated"), rows);
  assert.ok(rows.some(r => r.accountId === "leaver-gh" && r.kind === "key" && r.write));
  assert.ok(rows.some(r => r.accountId === null && r.kind === "key"));
  assert.ok(rows.some(r => r.accountId === "user-successor"));
  assert.ok(rows.some(r => r.accountId === "as-successor"));
  assert.ok(!rows.some(r => r.kind === "gap"));
});
