import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import type { CaseView } from "../../src/core/api";
import { timelineSchema, type Moment } from "../../src/core/timeline";
import { checkDue } from "../../src/execution/monitor";
import { Worker } from "../../src/execution/worker";
import { DatabaseCaseService } from "../../src/services/database-service";
import { sampleCase } from "../../src/services/fixture-service";
import { readTimeline } from "../../src/services/timeline";
import type { Fault } from "../../src/simulator/faults";
import { allClosed, momentWords, progressOf, replayTo } from "../../src/web/scene";
import { crashWorker } from "./crash-worker";
import { createTestDb } from "./test-db";

const { db, pool } = await createTestDb();
after(() => db.close());
const service = new DatabaseCaseService(pool);
const actor = { email: "admin@example.com" };
const options = () => ({ actor, idempotencyKey: randomUUID() });
const { leaver, successor } = sampleCase();

async function timeline(id: string) {
  const client = await pool.connect();
  try { return timelineSchema.parse(await readTimeline(client, id)); } finally { client.release(false); }
}
/** An approved case. The key with a known owner is cut and the other is kept. */
async function approved() {
  const { id } = await service.create({ leaver, successor }, options());
  await service.discover(id, { actor });
  await new Worker(pool, { mode: "simulated" }).tick();
  await service.createPlan(id, [], { actor });
  const found = await service.get(id), key = found.items.find((i) => i.kind === "deploy_key" && i.ownership === "leaver")!;
  const { plan } = await service.createPlan(id, [key.id], { actor });
  return service.approvePlan(plan!.id, plan!.hash, options());
}
/** Runs until nothing is due, without waiting for timers. */
async function drain(id: string, worker: Worker) {
  for (let n = 0; n < 40; n++) {
    await db.query("UPDATE steps SET next_run_at=now() WHERE next_run_at>now() AND plan_id IN (SELECT id FROM plans WHERE case_id=$1)", [id]);
    if (["complete", "complete_with_gaps", "paused"].includes((await service.get(id)).status) || !await worker.tick()) return;
  }
  assert.fail("the run did not settle");
}
function agrees(view: CaseView, moments: Moment[]) {
  const { recovered: _, ...end } = replayTo(view, moments, moments.length), { recovered: __, ...saved } = progressOf(view);
  assert.deepEqual(end, saved);
}
function neverEarly(view: CaseView, moments: Moment[]) {
  const first = moments.findIndex((m) => m.kind === "checked");
  for (let n = 0; n <= moments.length; n++) {
    const at = replayTo(view, moments, n);
    if (first === -1 || n <= first) assert.equal(at.verdicts, null, `a verdict after ${n} moments`);
    assert.equal(allClosed(at), false, "a kept key is never proven closed");
  }
  assert.deepEqual(moments.map((m) => m.at), moments.map((m) => m.at).sort(), "oldest first");
}

const runs: { name: string; crash?: "GH1"; fault: Fault | null; actionId: "GH1" | "GH3" | "CL1" | "AS1"; kinds: string[]; recovered: boolean }[] = [
  { name: "a clean run", fault: null, actionId: "GH1", kinds: ["started", "done"], recovered: false },
  { name: "a worker that stops after the write", crash: "GH1", fault: null, actionId: "GH1", kinds: ["started", "recovering", "done"], recovered: true },
  { name: "a lost answer", fault: { name: "lost_response", actionId: "GH3" }, actionId: "GH3", kinds: ["started", "needs_check", "done"], recovered: true },
  { name: "a busy service", fault: { name: "rate_limit", actionId: "CL1" }, actionId: "CL1", kinds: ["retry_wait", "started", "retry_wait", "started", "done"], recovered: false },
];
for (const run of runs) {
  test(`the saved timeline of ${run.name} replays to the saved state`, async () => {
    const { id, steps } = await approved(), step = steps.find((s) => s.actionId === run.actionId)!;
    if (run.crash) {
      await crashWorker(pool, run.crash);
      const during = await timeline(id);
      assert.deepEqual(during.at(-1), { kind: "started", at: during.at(-1)!.at, stepId: step.id });
      await db.query("UPDATE steps SET lease_until=now()-interval '1 second' WHERE id=$1", [step.id]);
    }
    await drain(id, new Worker(pool, { mode: "simulated", fault: run.fault }));

    const view = await service.get(id), moments = await timeline(id);
    assert.equal(view.status, "complete_with_gaps");
    assert.deepEqual(moments.slice(0, 2).map((m) => m.kind), ["found", "approved"]);
    assert.deepEqual(moments.slice(-2).map((m) => m.kind), ["checking", "checked"]);
    const mine = moments.filter((m) => "stepId" in m && m.stepId === step.id);
    assert.deepEqual(mine.map((m) => (m.kind === "moved" ? m.to : m.kind)), run.kinds);
    assert.equal(replayTo(view, moments, moments.length).recovered.includes(step.id), run.recovered);
    agrees(view, moments);
    neverEarly(view, moments);
  });
}

test("a pause and a skip are both in the timeline, and a second check is added to the first", async () => {
  const { id, steps } = await approved(), step = steps.find((s) => s.actionId === "AS1")!;
  const worker = new Worker(pool, { mode: "simulated", fault: { name: "expired_login", actionId: "AS1" } });
  await drain(id, worker);
  const paused = await service.get(id);
  assert.equal(paused.status, "paused");
  agrees(paused, await timeline(id));
  await service.skip(step.id, { actor });
  await drain(id, worker);
  const view = await service.get(id), moments = await timeline(id);
  assert.deepEqual(moments.flatMap((m) => (m.kind === "moved" && m.stepId === step.id ? [[m.to, m.reason]] : [])), [["paused", "reconnect"], ["failed", "skipped"]]);
  agrees(view, moments);
  neverEarly(view, moments);

  await service.verify(id, { actor });
  await worker.tick();
  const again = await timeline(id);
  assert.deepEqual(again.slice(0, moments.length), moments);
  assert.deepEqual(again.slice(moments.length).map((m) => m.kind), ["checking", "checked"]);
  assert.equal(replayTo(view, again, again.length - 1).verdicts, null, "the old result is not shown while checking again");
  agrees(await service.get(id), again);
});

test("monitoring one item keeps the other results, and only a changed result is a moment", async () => {
  const { id } = await approved();
  await drain(id, new Worker(pool, { mode: "simulated" }));
  const before = await timeline(id), view = await service.get(id), item = view.items.find((i) => i.actionId === "CL1")!;
  const watch = async (kind: "at_target" | "not_at_target") => {
    await db.query("UPDATE monitor_checks SET due=CASE WHEN resource_id=$1 THEN now() ELSE now()+interval '1 day' END", [item.id]);
    assert.ok(await checkDue(pool, "simulated", { async observe() { return { kind, evidence: "read" }; } }));
  };
  await watch("at_target");
  assert.deepEqual(await timeline(id), before, "an unchanged read adds nothing");
  for (const [kind, verdict] of [["not_at_target", "still_open"], ["at_target", "closed"]] as const) {
    await watch(kind);
    const now = await service.get(id), moments = await timeline(id), last = moments.at(-1)!;
    assert.deepEqual(last, { kind: "checked", at: last.at, results: [{ itemId: item.id, verdict }] });
    assert.doesNotMatch(momentWords(last, now), /Everything/);
    agrees(now, moments);
    neverEarly(now, moments);
  }
});

test("an unknown case is not found", async () => {
  const empty = await service.create({ leaver, successor }, options());
  assert.deepEqual(await timeline(empty.id), []);
  await assert.rejects(timeline("case-1"), { code: "NOT_FOUND" });
  await assert.rejects(timeline("37e31732-8077-4ee6-be28-a24f696a6aa5"), { code: "NOT_FOUND" });
});
