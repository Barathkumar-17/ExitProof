import assert from "node:assert/strict";
import { test } from "node:test";
import type { Moment } from "../../src/core/timeline";
import { FixtureCaseService } from "../../src/services/fixture-service";
import { momentsFrom } from "../../src/services/timeline";

type Event = Parameters<typeof momentsFrom>[0][number];
/** One event a second, in order. */
const log = (...events: [type: string, details?: Event["details"]][]): Event[] =>
  events.map(([type, details = {}], n) => ({ type, at: `2026-12-31T08:00:${String(n).padStart(2, "0")}.000Z`, details }));
const read = (...events: Parameters<typeof log>) => momentsFrom(log(...events), new Set(["s1", "s2"]));
const kinds = (moments: Moment[]) => moments.map((m) => (m.kind === "moved" ? `${m.to}${m.wrote ? " wrote" : ""}` : m.kind));
const s1 = { stepId: "s1" };

test("a claim after a write with no saved answer is a recovery, and a read alone settles it", () => {
  assert.deepEqual(kinds(read(["step.claimed", s1], ["attempt.started", s1], ["step.claimed", s1], ["step.moved", { ...s1, to: "done" }])), ["started", "recovering", "done"]);
});

test("a claim after a saved answer, or before any write, is not a recovery", () => {
  const moments = read(["step.claimed", s1], ["attempt.started", s1], ["step.moved", { ...s1, to: "needs_check", outcome: "uncertain" }], ["step.claimed", s1], ["step.moved", { ...s1, to: "done" }]);
  assert.deepEqual(kinds(moments), ["started", "needs_check wrote", "done"]);
  assert.deepEqual(kinds(read(["attempt.started", s1], ["step.claimed", { stepId: "s2" }])), ["started"], "another step's claim says nothing about this one");
});

test("each retry is its own moment", () => {
  const moments = read(["attempt.started", s1], ["step.moved", { ...s1, to: "retry_wait", outcome: "retry_later" }], ["step.claimed", s1], ["attempt.started", s1], ["step.moved", { ...s1, to: "done", outcome: "accepted" }]);
  assert.deepEqual(kinds(moments), ["started", "retry_wait wrote", "started", "done wrote"]);
});

test("a skip is a failure with its reason", () => {
  const [moment] = read(["step.skipped", s1]);
  assert.deepEqual(moment, { kind: "moved", at: "2026-12-31T08:00:00.000Z", stepId: "s1", to: "failed", reason: "skipped", wrote: false });
});

test("steps of a replaced plan are left out", () => {
  const old = { stepId: "old" };
  assert.deepEqual(kinds(read(["found"], ["plan.approved", { planId: "p" }], ["attempt.started", old], ["step.claimed", old], ["step.moved", { ...old, to: "done" }], ["step.skipped", old], ["attempt.started", s1])), ["found", "approved", "started"]);
});

test("malformed details and unknown events are ignored, never guessed", () => {
  assert.deepEqual(read(
    ["attempt.started"], ["attempt.started", { stepId: 7 }], ["step.claimed"], ["step.skipped", { stepId: null }], ["step.moved", { to: "done" }],
    ["step.moved", s1], ["step.moved", { ...s1, to: "closed" }], ["step.moved", { ...s1, to: "pending" }],
    ["checked"], ["checked", { results: "all closed" }], ["checked", { results: [{ itemId: "i1", verdict: "fine" }] }], ["job.claimed", { kind: "discover" }], ["case.moved", { status: "complete" }],
  ), []);
  assert.deepEqual(momentsFrom([{ type: "checked", at: "yesterday", details: { results: [] } }], new Set()), []);
});

test("a second check follows the first", () => {
  const check = (verdict: string): Parameters<typeof log> => [["job.claimed", { kind: "verify" }], ["checked", { results: [{ itemId: "i1", verdict }] }]];
  const moments = read(...check("still_open"), ...check("closed"));
  assert.deepEqual(kinds(moments), ["checking", "checked", "checking", "checked"]);
  assert.deepEqual(moments.flatMap((m) => (m.kind === "checked" ? m.results.map((r) => r.verdict) : [])), ["still_open", "closed"]);
});

test("the timeline route needs an admin, and sample mode has no events", async () => {
  Object.assign(process.env, { DATA_MODE: "fixture", AUTH_MODE: "dev", ADMIN_EMAILS: "" });
  const { GET } = await import("../../app/api/cases/[id]/timeline/route");
  const get = (id: string) => GET(new Request("http://localhost/api"), { params: Promise.resolve({ id }) });
  assert.equal((await get("case-1")).status, 403);
  process.env.ADMIN_EMAILS = "admin@example.com";
  const response = await get("case-1");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), []);
  assert.equal((await get("nope")).status, 404);
});

test("reading the timeline does not move a sample case forward", async () => {
  Object.assign(process.env, { DATA_MODE: "fixture", AUTH_MODE: "dev", ADMIN_EMAILS: "admin@example.com" });
  const { getCaseService } = await import("../../src/services");
  const { GET } = await import("../../app/api/cases/[id]/timeline/route");
  const service = getCaseService();
  assert.ok(service instanceof FixtureCaseService);
  const { id } = await service.create(await service.get("case-1"));
  await service.discover(id);
  await GET(new Request("http://localhost/api"), { params: Promise.resolve({ id }) });
  assert.equal((await service.report(id)).status, "discovering");
});
