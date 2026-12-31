import assert from "node:assert/strict";
import { test } from "node:test";
import { FixtureCaseService, sampleCase } from "../../src/services/fixture-service";
import { createApi } from "../../src/web/api";
import { ApiError, createClient } from "../../src/web/client/api-client";

/** Sends the browser client's requests straight to the real API handlers. */
function inProcessFetch(service = new FixtureCaseService()) {
  const api = createApi({ service: () => service, authenticate: async () => ({ email: "admin@example.com" }), log: () => {} });
  const seen: { method: string; path: string; key: string | null; body: string | null }[] = [];
  const routes: [string, RegExp, (request: Request, id: string) => Promise<Response>][] = [
    ["GET", /^\/api\/cases$/, (r) => api.list(r)],
    ["POST", /^\/api\/cases$/, (r) => api.create(r)],
    ["GET", /^\/api\/cases\/([^/]+)$/, api.get],
    ["GET", /^\/api\/cases\/([^/]+)\/report$/, api.report],
    ["POST", /^\/api\/cases\/([^/]+)\/discover$/, api.discover],
    ["POST", /^\/api\/cases\/([^/]+)\/plans$/, api.createPlan],
    ["POST", /^\/api\/cases\/([^/]+)\/resume$/, api.resume],
    ["POST", /^\/api\/cases\/([^/]+)\/verify$/, api.verify],
    ["POST", /^\/api\/identities\/([^/]+)\/confirm$/, api.confirmIdentity],
    ["POST", /^\/api\/plans\/([^/]+)\/approve$/, api.approve],
    ["POST", /^\/api\/steps\/([^/]+)\/skip$/, api.skip],
  ];
  const fetcher = async (path: string, init?: RequestInit) => {
    const request = new Request(`http://localhost${path}`, init);
    seen.push({ method: request.method, path, key: request.headers.get("idempotency-key"), body: typeof init?.body === "string" ? init.body : null });
    for (const [method, pattern, handler] of routes) {
      const match = method === request.method && pattern.exec(path);
      if (match) return handler(request, decodeURIComponent(match[1] ?? ""));
    }
    throw new Error(`No route for ${request.method} ${path}`);
  };
  return { fetcher, seen };
}

test("the whole sample flow works from a new case to a report", async () => {
  const { fetcher, seen } = inProcessFetch();
  const client = createClient(fetcher);
  const { leaver, successor } = sampleCase();

  let view = await client.create({ leaver, successor }, "create-1");
  assert.equal(view.status, "draft");
  await client.discover(view.id);
  view = await client.get(view.id);
  assert.equal(view.status, "awaiting_approval");

  view = await client.createPlan(view.id, []);
  const first = view.plan!;
  view = await client.createPlan(view.id, ["i2"]);
  const shown = view.plan!;
  assert.notEqual(shown.hash, first.hash, "a key change makes a new plan");

  view = await client.approve(shown.id, shown.hash);
  assert.equal(view.status, "running");
  const approval = seen.find((r) => r.path.endsWith("/approve"))!;
  assert.deepEqual(JSON.parse(approval.body!), { planHash: shown.hash });
  assert.ok(approval.key);

  for (let i = 0; i < 40 && !view.status.startsWith("complete"); i++) view = await client.get(view.id);
  const report = await client.report(view.id);
  assert.deepEqual(report.counts, { closed: 6, still_open: 0, unknown: 1 });
  assert.equal((await client.verify(view.id)).status, "verifying");
});

test("approving the same plan twice sends the same Idempotency-Key", async () => {
  const { fetcher, seen } = inProcessFetch();
  const client = createClient(fetcher);
  const view = await client.createPlan("case-1", []);
  await client.approve(view.plan!.id, view.plan!.hash);
  await assert.rejects(client.approve(view.plan!.id, view.plan!.hash), { code: "INVALID_STATE" });
  const keys = seen.filter((r) => r.path.endsWith("/approve")).map((r) => r.key);
  assert.equal(keys[0], keys[1]);
});

test("an expired login sends the admin to sign in", async () => {
  let redirected = 0;
  const client = createClient(
    async () => Response.json({ error: { code: "UNAUTHENTICATED", message: "Sign in to continue.", requestId: "r" } }, { status: 401 }),
    () => { redirected++; },
  );
  await assert.rejects(client.get("case-1"), ApiError);
  assert.equal(redirected, 1);
});

test("network failures and unreadable replies become clear errors", async () => {
  const offline = createClient(async () => { throw new TypeError("fetch failed"); });
  await assert.rejects(offline.get("case-1"), { message: /reach ExitProof/ });
  const broken = createClient(async () => new Response("<html>", { status: 502 }));
  await assert.rejects(broken.get("case-1"), { code: "INTERNAL" });
  const wrongShape = createClient(async () => Response.json({ nope: true }));
  await assert.rejects(wrongShape.get("case-1"), { code: "INTERNAL" });
});
