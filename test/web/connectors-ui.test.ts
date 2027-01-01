import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { connectorSchema, type Connector } from "../../src/core/connector";
import { ApiError } from "../../src/web/client/api-client";
import { connectorClient, NotConnected } from "../../src/web/client/connectors";
import { Connectors, ConnectorsView, problemFor, serviceFrom } from "../../src/web/ui/connectors";

const route = (path: string, list: string, extra: string[] = []) => ({ service: "atlas", routeId: `atlas:get:${path}`, method: "GET", path, fields: [list, "id", "next", ...extra], permission: `${list}:read` });
const mapping = (path: string, list: string) => ({ routeId: `atlas:get:${path}`, list, id: "id", next: "next" });
const draft: Connector = connectorSchema.parse({
  id: "690e5f1e-d30e-4517-a550-bd9cae2cae83", hash: "a".repeat(64), service: "atlas", simulated: true, approved: false,
  routes: [route("/users", "users"), route("/members", "members", ["userId"])],
  draft: { accounts: mapping("/users", "users"), access: { ...mapping("/members", "members"), account: "userId" }, pagination: "page", absence: "complete_only" },
  tests: [{ name: "Refuses a cut-off list", passed: true }], gaps: ["<script>gap</script>"], result: null,
});
const approved = { ...draft, approved: true };
const result = { time: "2027-01-01T01:00:00Z", complete: true, accounts: ["u1", "u2"], access: [{ id: "design", account: "u1" }], gaps: [] as string[] };

const fail = () => assert.fail("nothing may be sent while rendering");
const render = (open?: Connector, more = {}) => renderToStaticMarkup(createElement(ConnectorsView, {
  data: { items: open ? [open] : [], simulated: true }, open, work: undefined, problem: "", draft: fail, act: fail, ...more,
}));

test("the first load claims nothing, and an empty list asks for one service", () => {
  assert.match(renderToStaticMarkup(createElement(Connectors)), /Looking for your services/);
  const html = render();
  assert.match(html, /What else do they use\?/);
  assert.match(html, /<label[^>]*>Service name<input/);
  assert.match(html, /AI drafts.*Fixed checks.*You approve/);
  assert.match(html, /Simulated/);
  assert.doesNotMatch(html, /Your services/);
});

test("a draft shows its reads, permissions, checks and gaps, and offers approval but no scan", () => {
  const html = render(draft);
  for (const text of ["GET /users", "GET /members", "users:read", "members:read", "userId", "Hold to allow reading", "never cuts anything", "You</strong> decide", "drafted it (simulated)", "&lt;script&gt;gap"]) assert.ok(html.includes(text), text);
  assert.match(html, /stroke-dasharray/);
  assert.doesNotMatch(html, /Scan Atlas|approved it/);
});

test("a failed check or an unknown route blocks both approval and scanning, even when approved", () => {
  const failed = { ...approved, tests: [...draft.tests, { name: "Refuses duplicates", passed: false }] };
  const invented = { ...approved, draft: { ...draft.draft, access: { ...draft.draft.access, routeId: "atlas:get:/other" } } };
  for (const open of [failed, invented]) {
    const html = render(open);
    assert.match(html, /draft failed.*Draft it again/);
    assert.doesNotMatch(html, /Hold to allow|Scan Atlas|Scan again/);
  }
  assert.match(render(failed), /1 of 2 failed/);
  assert.match(render(invented), /was not offered/);
});

test("an approved draft can be scanned and its string is solid", () => {
  const html = render(approved);
  assert.match(html, /Scan Atlas/);
  assert.doesNotMatch(html, /Hold to allow|stroke-dasharray/);
});

test("a full read lists access; a partial one never says access is absent", () => {
  const full = render({ ...approved, result });
  assert.match(full, /2 accounts found in Atlas/);
  assert.match(full, /Can reach design.*No access listed/);
  for (const partial of [{ ...result, complete: false }, { ...result, gaps: ["Page 2 timed out."] }]) {
    const html = render({ ...approved, result: { ...partial, access: [{ id: "ops", account: "u9" }] } });
    assert.match(html, /Only part of Atlas was read/);
    assert.match(html, /may still exist/);
    assert.match(html, /Not in the account list/);
    assert.doesNotMatch(html, /No access listed|accounts found/);
  }
});

test("green is never used here: reading a service proves nothing closed", () => {
  for (const open of [draft, approved, { ...approved, result }]) assert.doesNotMatch(render(open), /text-closed|bg-closed|text-proof|bg-proof|proven|#1B7A43/i);
});

test("work in progress offers no second action, and problems are announced", () => {
  const busy = render(approved, { work: { kind: "scan", service: "atlas" } });
  assert.match(busy, /aria-busy="true".*Reading Atlas/);
  assert.match(busy, /<button[^>]*disabled=""[^>]*>Reading Atlas/);
  assert.doesNotMatch(busy, /Scan Atlas/);
  assert.match(render(undefined, { problem: "Configure an AI model." }), /role="alert">Configure an AI model/);
});

test("a typed name becomes one service, or nothing", () => {
  assert.equal(serviceFrom(" Google  Drive "), "google-drive");
  for (const bad of ["", "4shared", "atlas, miro", "https://x.test"]) assert.equal(serviceFrom(bad), null, bad);
});

function client(reply: () => Response | Promise<Response>) {
  const sent: { path: string; init?: RequestInit }[] = [];
  let signIns = 0;
  const api = connectorClient(async (path, init) => { sent.push({ path, init }); return reply(); }, () => { signIns++; });
  return { api, sent, signIns: () => signIns };
}

test("the client sends the exact version and checks every reply", async () => {
  const list = client(() => Response.json({ items: [draft], simulated: true }));
  assert.deepEqual(await list.api.list(), { items: [draft], simulated: true });
  assert.equal(list.sent[0]!.init?.method, undefined);
  const act = client(() => Response.json(approved));
  assert.equal((await act.api.act("approve", draft)).approved, true);
  await act.api.act("scan", draft);
  await act.api.draft("atlas");
  assert.deepEqual(act.sent.map(({ path, init }) => [path, JSON.parse(String(init?.body))]), [
    ["/api/connectors", { action: "approve", id: draft.id, hash: draft.hash }],
    ["/api/connectors", { action: "scan", id: draft.id, hash: draft.hash }],
    ["/api/connectors", { action: "draft", service: "atlas" }],
  ]);
  const wrong = { ...draft, routes: draft.routes.map((r) => ({ ...r, method: "DELETE" })) };
  await assert.rejects(client(() => Response.json(wrong)).api.draft("atlas"), /cannot read/);
});

test("a missing API, a refusal, a sign-out and a lost connection stay distinct", async () => {
  const html = (status: number) => () => new Response("<html></html>", { status });
  await assert.rejects(client(html(404)).api.list(), NotConnected);
  await assert.rejects(client(html(200)).api.list(), NotConnected);
  await assert.rejects(client(html(502)).api.list(), { code: "INTERNAL" });
  const refused = (code: string, status: number) => () => Response.json({ error: { code, message: "No.", requestId: "r" } }, { status });
  await assert.rejects(client(refused("PLAN_CHANGED", 409)).api.act("approve", draft), { code: "PLAN_CHANGED", message: "No." });
  await assert.rejects(client(refused("NOT_FOUND", 404)).api.act("scan", draft), { code: "NOT_FOUND" });
  const out = client(refused("UNAUTHENTICATED", 401));
  await assert.rejects(out.api.list(), { code: "UNAUTHENTICATED" });
  assert.equal(out.signIns(), 1);
  await assert.rejects(client(() => Promise.reject(new Error("offline"))).api.list(), /Could not reach/);
});

test("a version replaced during a scan says no result was saved, not that nothing was read", () => {
  const stale = new ApiError("PLAN_CHANGED", "The atlas connector changed.");
  assert.match(problemFor("scan", "atlas", stale), /^Atlas changed.*no result was saved/);
  assert.doesNotMatch(problemFor("scan", "atlas", stale), /nothing was read/);
  assert.match(problemFor("approve", "atlas", stale), /nothing was approved/);
  assert.equal(problemFor("scan", "atlas", new ApiError("INVALID_STATE", "Not approved.")), "Not approved.");
});
