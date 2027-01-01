import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { GET, POST } from "../../app/api/connectors/route";
import { connectorSchema } from "../../src/core/connector";

const url = "http://localhost/api/connectors";
const post = (body: unknown, site = "same-origin") => POST(new Request(url, {
  method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "sec-fetch-site": site },
}));
const list = async () => z.strictObject({ items: connectorSchema.array(), simulated: z.boolean() }).parse(await (await GET(new Request(url))).json());
const code = async (response: Response) => (await response.json()).error.code;
Object.assign(process.env, { DATA_MODE: "fixture", PROVIDER_MODE: "simulated", AUTH_MODE: "dev", ADMIN_EMAILS: "admin@example.com" });

test("only an admin on this site can list, draft, approve or scan", async () => {
  const version = { id: crypto.randomUUID(), hash: "a".repeat(64) };
  const commands = [{ action: "draft", service: "atlas" }, { action: "approve", ...version }, { action: "scan", ...version }];
  for (const command of commands) assert.equal((await post(command, "cross-site")).status, 403);
  process.env.ADMIN_EMAILS = "";
  assert.equal((await GET(new Request(url))).status, 403);
  for (const command of commands) assert.equal((await post(command)).status, 403);
  process.env.ADMIN_EMAILS = "admin@example.com";
  assert.deepEqual((await list()).items, []);
});

test("unknown commands and extra fields are refused", async () => {
  for (const body of ["not json", {}, { action: "delete" }, { action: "draft", service: "https://x.test" }, { action: "draft", service: "atlas", approved: true },
    { action: "approve", id: "1", hash: "x" }, { action: "approve", service: "atlas" }]) {
    const response = await post(body);
    assert.equal(response.status, 400);
    assert.equal(await code(response), "INVALID_INPUT");
  }
  assert.equal(await code(await post({ action: "draft", service: "miro" })), "INVALID_INPUT");
});

test("the simulated flow drafts, approves and scans through the API", async () => {
  const act = (action: string, { id, hash }: { id: string; hash: string }) => post({ action, id, hash });
  const response = await post({ action: "draft", service: "atlas" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const draft = connectorSchema.parse(await response.json());
  assert.deepEqual([draft.simulated, draft.approved, draft.result], [true, false, null]);
  assert.equal(await code(await act("scan", draft)), "INVALID_STATE");
  const stale = await act("approve", { id: draft.id, hash: "0".repeat(64) });
  assert.equal(stale.status, 409);
  assert.equal(await code(stale), "PLAN_CHANGED");
  assert.equal(connectorSchema.parse(await (await act("approve", draft)).json()).approved, true);
  const scanned = connectorSchema.parse(await (await act("scan", draft)).json());
  assert.deepEqual([scanned.result?.complete, scanned.result?.accounts.length, scanned.result?.access.length], [true, 3, 2]);
  assert.deepEqual(await list(), { items: [scanned], simulated: true });
  const next = connectorSchema.parse(await (await post({ action: "draft", service: "atlas" })).json());
  assert.equal(await code(await act("scan", draft)), "PLAN_CHANGED");
  assert.deepEqual((await list()).items, [next]);
});

test("sample data is refused for live services", async () => {
  process.env.PROVIDER_MODE = "live";
  const response = await GET(new Request(url));
  process.env.PROVIDER_MODE = "simulated";
  assert.equal(response.status, 409);
});
