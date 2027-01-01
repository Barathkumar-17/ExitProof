// The live path with every outside part replaced: Bowsi's real router, the real AI client and the real service.
import assert from "node:assert/strict";
import { test } from "node:test";
import { draftConnector } from "../../src/ai/connector";
import { ATLAS_EXAMPLE_DRAFT } from "../../src/providers";
import { connectorRouter } from "../../src/router";
import { Connectors } from "../../src/services/connectors";

const list = (name: string, fields: string[]) => ({
  parameters: [{ name: "page", in: "query", schema: { type: "integer" } }],
  responses: { "200": { content: { "application/json": { schema: { type: "object", properties: {
    [name]: { type: "array", items: { type: "object", properties: Object.fromEntries(fields.map(f => [f, { type: "string" }])) } },
    nextPage: { type: "integer", nullable: true },
  } } } } } },
});
const meta = (path: string, permission: string, schema: unknown, method = "GET") =>
  ({ routeId: `atlas:${method.toLowerCase()}:${path}`, providerId: "atlas", method, path, permission, schema });

test("router, AI client and service work together, send only GET reads, and stop when a permission changes", async () => {
  const catalog = [
    meta("/accounts", "atlas:accounts:read", list("accounts", ["id"])),
    meta("/grants", "atlas:grants:read", list("grants", ["id", "accountId"])),
    meta("/grants", "atlas:grants:write", list("grants", ["id"]), "DELETE"),
  ];
  const pages: Record<string, unknown> = {
    "atlas:get:/accounts": { accounts: [{ id: "a1" }, { id: "a2" }], nextPage: null },
    "atlas:get:/grants": { grants: [{ id: "g1", accountId: "a1" }], nextPage: null },
  };
  const executed: string[] = [], closed: string[] = [];
  const caller = {
    async callTool(name: string, { code }: { code: string }) {
      const routeId = Object.keys(pages).find(id => code.includes(`"${id}"`));
      if (name === "execute") executed.push(code);
      const result = name === "execute" ? { status: 200, body: pages[routeId!] }
        : routeId ? catalog.find(route => route.routeId === routeId) : { routes: catalog };
      return { structuredContent: { result, error: null, logs: [], latency_ms: 1 } };
    },
    async close() { closed.push("closed"); },
  };
  const env = { AI_BASE_URL: "https://ai.invalid/v1", AI_MODEL: "test-model" };
  const fetcher = async () => Response.json({ choices: [{ message: { content: JSON.stringify(ATLAS_EXAMPLE_DRAFT) } }] });
  const service = new Connectors({ db: null, simulated: false, open: () => {
    const router = connectorRouter({ createCaller: async () => caller });
    return { search: router.search, reader: router, close: router.close, draft: (name, routes) => draftConnector(name, routes, { env, fetcher }) };
  } });

  const draft = await service.draft("atlas");
  assert.deepEqual(draft.routes.map(route => route.routeId), ["atlas:get:/accounts", "atlas:get:/grants"], "the DELETE route is never offered");
  assert.equal(draft.simulated, false);
  assert.ok(!draft.gaps.some(gap => gap.startsWith("Simulated")));
  await service.approve(draft, { email: "admin@example.com" });
  assert.equal(executed.length, 0);
  const { result } = await service.scan(draft);
  assert.deepEqual([result?.complete, result?.accounts, result?.access], [true, ["a1", "a2"], [{ id: "g1", account: "a1" }]]);
  assert.equal(executed.length, 2);
  assert.equal(closed.length, 3);

  catalog[1]!.permission = "atlas:grants:admin";
  await assert.rejects(service.scan(draft), { code: "PLAN_CHANGED" });
  assert.equal(executed.length, 2, "nothing is read after the change");
});
